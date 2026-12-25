#!/usr/bin/env python3
"""把 forks/zhou/海上世界_影音交付 的配乐、环境声、音效、过场视频接进游戏。

那个文件夹有 1.6 GB（原片、分轨、WAV），不进 git；这里把它们处理、压缩成游戏用的：
  sc/audio/mus_*.mp3、amb_*.mp3   配乐和环境声：截出能循环的一段，响度拉平，播放时首尾交叉淡化
  sc/audio/sfx.mp3                所有音效拼成一个文件，开头有个对时用的短音（各家浏览器解 MP3 的起点差一点点）
  sc/video/*.mp4                  过场视频
  js/audio_data.js                上面这些的索引（时长、交叉淡化、每个音效在哪、多大声）和过场字幕

响度：配乐统一到 MUS、环境声统一到 AMB（近似 LUFS），具体多大声由 js/audio.js 按场景定；
音效照 LOUD 表——那是原来合成音效量出来的响度，换了声音，彼此的轻重不变。

需要 numpy；转码用 Windows 自带的组件（tools/transcode.ps1），不用另外装软件。

用法：
  python tools/build_av.py            全部重做
  python tools/build_av.py audio      只做声音（video 只做视频，data 只重写索引和字幕）
"""
import json, os, re, subprocess, sys, tempfile, wave
from concurrent.futures import ProcessPoolExecutor

import numpy as np

for _st in (sys.stdout, sys.stderr):
    if hasattr(_st, 'reconfigure'):
        _st.reconfigure(errors='replace')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'forks', 'zhou', '海上世界_影音交付')
AUD, VID = os.path.join(ROOT, 'sc', 'audio'), os.path.join(ROOT, 'sc', 'video')
R = 48000
MUS, AMB = -18.0, -20.0
BAR = 4 * 60 / 132                                 # 战斗、追击是 132 拍：循环长度取整数小节，交叉淡化时拍子对得上

# 配乐：(起点秒, 长度秒或 None = 到头, 交叉淡化秒；0 = 只放一遍)
MUSIC = {
    'title': (0, None, 5), 'day': (0, None, 5), 'night': (0, None, 5), 'night_neon': (0, None, 5), 'storm': (0, None, 5), 'void': (0, None, 5), 'victory': (0, None, 5),
    'battle': (0, BAR * 65, BAR),
    'strike': (0, BAR * 31, BAR),                  # 57 秒以后是一段安静的间奏，追击时不能断气，只用前面
    'launch': (1.0, None, 0), 'jump': (0, None, 0), 'gameover': (0, 21, 0),
}
AMBS = ('amb_sea', 'amb_storm_sea', 'amb_wind', 'amb_rain', 'amb_hull', 'amb_radio', 'amb_signal', 'amb_strike_aim', 'loop_furnace', 'loop_crowd')

# 每种音效最响的 50 毫秒有多响（dB）。前面这些是把旧的合成音效逐个渲染出来量的，后面是新加的
LOUD = {'click': -35.6, 'deny': -23.8, 'cast': -31.8, 'splash': -27.1, 'pickup_wood': -28.3, 'pickup_metal': -28, 'pickup_glass': -27.2, 'pickup_data': -24.1, 'catch': -25.7, 'miss': -29.9,
        'place': -15.9, 'tile': -28.2, 'done': -21.3, 'demolish': -18.1, 'craft': -28.7, 'turn': -19, 'research': -21.2, 'relic': -19.4, 'rescue': -21.7, 'trade': -25.9, 'horn': -20.1,
        'warn': -24.3, 'alarm': -21.3, 'bow': -27.9, 'cannon': -11.9, 'missile': -22.1, 'drone': -26.6, 'plasma': -17, 'enemy': -14.5, 'hit': -24.2, 'hurt': -14, 'column': -22,
        'explode': -8.8, 'win': -21.5, 'lose': -14.2, 'thunder': -9.1,
        'pdc': -26, 'rail': -14, 'emp': -18, 'lance': -18, 'cat': -25, 'cut_boom': -9, 'cut_heart': -13, 'amb_buoy_bell': -26}
SYNC, GAP = 0.1, 0.12                              # 对时短音的位置、两个音效之间空多久

# 视频：交付里的哪一个文件、码率。开场和坠落的配音沿用原来的；其余几段的新配音字音有偏差（见交付说明），用没有配音的版本
VIDEO = {'opening': ('opening.mp4', 2.4e6), 'fall': ('fall.mp4', 2.2e6), 'jump': ('无配音/jump.mp4', 2.2e6), 'mem2': ('无配音/mem2.mp4', 2.2e6), 'mem3': ('无配音/mem3.mp4', 2.2e6),
         'mem4': ('无配音/mem4_s01.mp4', 2.2e6), 'mem5': ('无配音/mem5_s02.mp4', 2.2e6), 'mem6': ('无配音/mem6.mp4', 2.2e6)}
SRT = {k: re.sub(r'^.*/|\.mp4$', '', v[0]) + '.srt' for k, v in VIDEO.items()}


# ------------------------------------------------------------------ 声音处理
def rd(p):
    w = wave.open(p, 'rb')
    if (w.getframerate(), w.getsampwidth()) != (R, 2):
        sys.exit('要 48 kHz、16 位的 WAV：' + p)
    return np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()).astype(np.float64) / 32768


def wr(p, a):
    w = wave.open(p, 'wb'); w.setnchannels(a.shape[1]); w.setsampwidth(2); w.setframerate(R)
    w.writeframes((np.clip(a, -1, 1) * 32767).astype('<i2').tobytes()); w.close()


def fast_len(n):
    """不小于 n、只含因子 2 3 5 的长度：变换快得多"""
    best = 1 << int(np.ceil(np.log2(n)))
    for p5 in (1, 5, 25, 125):
        for p3 in (1, 3, 9, 27, 81):
            q = p5 * p3
            while q < n:
                q *= 2
            best = min(best, q)
    return best


def filt(a, fn):
    n = fast_len(len(a) + 2048)
    f = np.fft.rfftfreq(n, 1 / R)
    return np.stack([np.fft.irfft(np.fft.rfft(a[:, c], n) * fn(f), n)[:len(a)] for c in range(a.shape[1])], 1)


def kweight(a):
    """近似人耳的响度加权：砍掉很低的，提一点高频"""
    return filt(a, lambda f: (f ** 2 / (f ** 2 + 38.0 ** 2)) * (1 + 0.585 * (f ** 2 / (f ** 2 + 1500.0 ** 2))))


def windows(a, win, hop):
    e = np.concatenate([[0], np.cumsum((kweight(a) ** 2).sum(1))])
    k, h = int(win * R), int(hop * R)
    i = np.arange(0, max(1, len(a) - k + 1), h)
    return i + k / 2, 10 * np.log10((e[np.minimum(i + k, len(a))] - e[i]) / k + 1e-10)


def loudness(a):
    """整段的响度：比最响处轻 20 dB 以上的不算"""
    _, l = windows(a, 0.4, 0.1)
    l = l[l > l.max() - 20]
    return 10 * np.log10((10 ** (l / 10)).mean()) - 0.7


def ride(a, amount, limit, win=3.0):
    """慢慢推拉音量，把忽大忽小的段落往中间靠"""
    t, l = windows(a, win, win / 6)
    ref = np.median(l)
    g = np.clip((ref - l) * amount, -limit, limit)
    g[l < ref - 25] = 0
    return a * (10 ** (np.interp(np.arange(len(a)), t, g) / 20))[:, None]


def limit(a, ceil=0.8):
    """削掉冒尖的峰值：提前压下去、慢慢放开，不产生破音"""
    b = 64
    n = -(-len(a) // b)
    pk = np.abs(np.pad(a, ((0, n * b - len(a)), (0, 0)))).max(1).reshape(n, b).max(1)
    g = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    q = np.pad(g, 12, mode='edge')
    g = np.min(np.lib.stride_tricks.sliding_window_view(q, 25), axis=1)
    h = np.hanning(27)[1:-1]
    g = np.convolve(np.pad(g, 12, mode='edge'), h / h.sum(), 'valid')
    return a * np.interp(np.arange(len(a)), np.arange(n) * b + b / 2, g)[:, None]


def level(a, target):
    for _ in range(2):                              # 压峰值会让响度掉一点，来回两次就准了
        a = limit(a * 10 ** ((target - loudness(a)) / 20))
    return a


def edges(a, fi, fo):
    a = a.copy(); i, o = int(fi * R), int(fo * R)
    if i: a[:i] *= np.linspace(0, 1, i)[:, None]
    if o: a[-o:] *= np.linspace(1, 0, o)[:, None]
    return a


# ------------------------------------------------------------------ 转码
def transcode(jobs):
    """分两路同时转"""
    procs = []
    for part in (jobs[::2], jobs[1::2]):
        if not part:
            continue
        fd, p = tempfile.mkstemp('.json'); os.close(fd)
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(part, f, ensure_ascii=False)
        procs.append((subprocess.Popen(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(ROOT, 'tools', 'transcode.ps1'), '-Jobs', p]), p))
    bad = [q for q, p in procs if q.wait()]
    for _, p in procs:
        os.remove(p)
    if bad:
        sys.exit('转码失败')


def bed(kind_k, tmp):
    """一首配乐或一条环境声：处理好写进 tmp（在子进程里跑）"""
    kind, k = kind_k
    if kind == 'mus':
        s, n, xf = MUSIC[k]
        a = rd(os.path.join(SRC, 'sound', 'music', 'mus_%s.wav' % k))
        a = a[int(s * R):int((s + n) * R) if n else None]
        l0, name = loudness(a), 'mus_' + k
        a = edges(level(ride(a, 0.45, 6) if xf else a, MUS), 0.02, 0.05 if xf else 1.5)
    else:
        a = rd(os.path.join(SRC, 'sound', 'amb', k + '.wav'))
        l0, name, xf = loudness(a), k, 3 if len(a) > R * 25 else 1.5
        if k == 'amb_radio':                        # 交付的无线电几乎全是低频嗡鸣：滤掉低频，留下沙沙声
            a = filt(a, lambda f: (f / 700) ** 4 / (1 + (f / 700) ** 4))
        a = ride(a, 0.8, 14, 0.6)                   # 突然冒出来的浪头、人声：循环起来会一遍遍听到，压下去
        a = edges(level(a, AMB), 0.02, 0.02)
    wr(os.path.join(tmp, name + '.wav'), a)
    return kind, k, name, len(a), xf, l0, loudness(a)


def do_audio(tmp):
    os.makedirs(AUD, exist_ok=True)
    jobs, D = [], {'music': {}, 'amb': {}, 'sfx': {}}

    def job(name, ch, rate):
        jobs.append({'in': os.path.join(tmp, name + '.wav'), 'out': os.path.join(AUD, name + '.mp3'), 'kind': 'mp3', 'a': rate, 'ch': ch})
        return 'sc/audio/%s.mp3' % name

    with ProcessPoolExecutor(4) as ex:
        beds = list(ex.map(bed, [('mus', k) for k in MUSIC] + [('amb', k) for k in AMBS], [tmp] * (len(MUSIC) + len(AMBS))))
    for kind, k, name, n, xf, l0, l1 in beds:
        D['music' if kind == 'mus' else 'amb'][re.sub(r'^(amb|loop)_', '', k)] = {'src': job(name, 2, 128000 if kind == 'mus' else 96000), 'len': round(n / R, 3), 'xf': round(xf, 3)}
        print('%s %-15s %6.1f 秒  响度 %.1f → %.1f' % ('配乐' if kind == 'mus' else '环境', k, n / R, l0, l1), flush=True)

    # 音效：同名的 _01 _02 … 是可以随机换着放的几个版本；没有编号的同名文件是试听留下的副本，不用
    files = {}
    for d in ('sfx', 'amb'):
        for fn in sorted(os.listdir(os.path.join(SRC, 'sound', d))):
            m = re.match(r'(.+?)(?:_(0\d))?\.wav$', fn)
            if m and m.group(1) in LOUD:
                files.setdefault(m.group(1), []).append((m.group(2), os.path.join(SRC, 'sound', d, fn)))
    lack = [k for k in LOUD if k not in files]
    if lack:
        sys.exit('缺音效：' + '、'.join(lack))
    t = np.arange(int(0.01 * R)) / R
    track = [np.zeros(int(SYNC * R)), 0.8 * np.sin(2 * np.pi * 1000 * t), np.zeros(int(0.2 * R))]
    pos = sum(len(x) for x in track)
    clips = {}
    for k in sorted(files):
        fs = files[k]
        if any(n for n, _ in fs):
            fs = [q for q in fs if q[0]]
        for _, p in fs:
            a = rd(p).mean(1, keepdims=True)
            a = a - a.mean()
            a = edges(a, 0.001, min(0.012, len(a) / R * 0.1))
            a = limit(a * 0.8 / np.abs(a).max())
            _, l = windows(np.pad(a, ((0, R // 10), (0, 0))), 0.05, 0.025)
            clips.setdefault(k, []).append([round(pos / R, 4), round(len(a) / R, 3), round(float(10 ** ((LOUD[k] - l.max()) / 20)), 4)])
            z = np.zeros(int(GAP * R))
            track += [a[:, 0], z]; pos += len(a) + len(z)
    s = np.concatenate(track)[:, None]
    wr(os.path.join(tmp, 'sfx.wav'), s)
    D['sfx'] = {'src': job('sfx', 1, 128000), 'sync': SYNC, 'clips': clips}
    print('音效 %d 种 %d 个，共 %.0f 秒' % (len(clips), sum(map(len, clips.values())), len(s) / R), flush=True)
    transcode(jobs)
    return D


def do_video():
    os.makedirs(VID, exist_ok=True)
    transcode([{'in': os.path.join(SRC, 'video', fn.replace('/', os.sep)), 'out': os.path.join(VID, k + '.mp4'), 'kind': 'mp4', 'v': int(v), 'a': 128000, 'w': 1920, 'h': 1080}
               for k, (fn, v) in sorted(VIDEO.items(), key=lambda q: q[0] not in ('fall', 'opening'))])


def subs():
    """字幕：{片名: [[开始, 结束, 文字, 说话人?]…]}。「潮汐：」「广播：」开头的拆出说话人"""
    sec = lambda t: sum(float(v) * m for v, m in zip(t.replace(',', '.').split(':'), (3600, 60, 1)))
    out = {}
    for k, fn in SRT.items():
        s = open(os.path.join(SRC, 'video', fn), encoding='utf-8-sig').read().replace('\r', '')
        out[k] = []
        for a, b, txt in re.findall(r'(\d\d:\d\d:\d\d,\d+) --> (\d\d:\d\d:\d\d,\d+)\n(.+?)(?:\n\n|\s*$)', s, re.S):
            m = re.match(r'(潮汐|广播)：(.+)', txt.replace('\n', ''))
            out[k].append([round(sec(a), 2), round(sec(b), 2)] + ([m.group(2), m.group(1)] if m else [txt.replace('\n', '')]))
    return out


def main():
    if not os.path.isdir(SRC):
        sys.exit('找不到交付文件夹：' + SRC)
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    js = os.path.join(ROOT, 'js', 'audio_data.js')
    old = {}
    if os.path.isfile(js):
        m = re.search(r'window\.AUDIO_DATA = (\{.*\});', open(js, encoding='utf-8').read())
        old = json.loads(m.group(1)) if m else {}
    if what in ('all', 'audio'):
        with tempfile.TemporaryDirectory() as tmp:
            old = do_audio(tmp)
    if what in ('all', 'video'):
        do_video()
    with open(js, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write('// 由 tools/build_av.py 生成，不要手改：配乐、环境声、音效的索引，和过场字幕\n')
        f.write('window.AUDIO_DATA = %s;\n' % json.dumps(old, ensure_ascii=False, separators=(',', ':')))
        f.write('window.CUT_SUBS = %s;\n' % json.dumps(subs(), ensure_ascii=False, separators=(',', ':')))
    print('→ js/audio_data.js')


if __name__ == '__main__':
    main()
