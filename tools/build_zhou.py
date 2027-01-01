# -*- coding: utf-8 -*-
"""把 forks/zhou/bld/ 里的新建筑设计图（硬写实科幻）接进游戏。

原图是不透明白底的整张渲染图，一座建筑一张。这个脚本做五件事：

  1. 抠掉白底（从四边连通的近白色，加上被建筑围住的白色空洞），裁到建筑本身。
  2. 按占地缩放、对位：建筑的宽度对到占地菱形的宽度，底边对到菱形最靠前的角。
     长方形占地的建筑原图只有一个朝向，另一个朝向用左右镜像。
  3. 把图里自己会发光的部位（青蓝光、炉火、指示灯）提成一帧「发光层」，再配一帧「熄灭层」，
     给运行动画用（开工时发光层呼吸，停工时盖上熄灭层）。
  4. 拼成图集 sc/zhou/atlas/zhou@2x.webp，索引和每座建筑的元数据写进 sc/zhou/index.json。
  5. 每座建筑另存一张透明底的高清全景图 sc/zhou/art/bld_<键>.webp（建成时闪现用）
     和一张建造列表缩略图 sc/zhou/icons/ico_bld_<键>.png。
  最后重新运行 tools/build_assets.py，把索引并进 js/assets_data.js。

逐座的微调和特效点位写在 tools/zhou_fit.json（见文件开头的说明）。

用法：python tools/build_zhou.py                  （原图或 zhou_fit.json 改动后重新运行）
      python tools/build_zhou.py --preview 目录    只出检查用的总览图，不改游戏文件
      python tools/build_zhou.py --grid 目录 [键…] 给原图打上坐标网格（标特效点位时对照用）
需要 Pillow 和 numpy。
"""
import argparse, json, math, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

for _st in (sys.stdout, sys.stderr):
    try:
        _st.reconfigure(errors='replace')
    except Exception:
        pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'forks', 'zhou', 'bld')
# 后来补画的建筑（第四批）：同名的顶掉 bld/ 里的
SRC2 = [os.path.join(ROOT, 'forks', 'zhou', 'bld2'), os.path.join(ROOT, 'forks', 'zhou', '第4批', 'forks', 'zhou', 'bld2')]
OUT = os.path.join(ROOT, 'sc', 'zhou')
FIT = os.path.join(ROOT, 'tools', 'zhou_fit.json')
SCALE = 2          # 和运行时的 @2x 图集一致
PAGE_W = 4096
PAD = 2
FILL = 0.97        # 建筑宽度占占地菱形宽度的比例（默认）
DROP = 2           # 建筑底边比菱形最靠前的角低多少逻辑像素（底座有厚度）
ART_MAX = 900      # 全景图最长边
ICON = 68          # 缩略图边长

# 原图文件名里的笔误 → data.js 的键
RENAME = {'drycrack': 'dryrack'}
SUFFIX = re.compile(r'_(base1|base|bsae|sase)$')


def read_builds():
    """从 js/data.js 读出每座建筑的名字、分类、占地"""
    with open(os.path.join(ROOT, 'js', 'data.js'), encoding='utf-8') as f:
        src = f.read()
    src = src[src.index('D.BUILD = {'):src.index('// 时代')]
    out = {}
    for m in re.finditer(r"^\s+(\w+): \{ name: '([^']+)', icon: '[^']*', cat: '(\w+)', w: (\d+), h: (\d+), ht: (\d+)", src, re.M):
        out[m.group(1)] = {'name': m.group(2), 'cat': m.group(3), 'w': int(m.group(4)), 'h': int(m.group(5)), 'ht': int(m.group(6))}
    return out


def find_sources(builds):
    """原图文件 → 建筑键"""
    res, where = {}, {}
    for d, fn in [(d, fn) for d in [SRC] + SRC2 if os.path.isdir(d) for fn in sorted(os.listdir(d))]:
        if not fn.lower().endswith('.png'):
            continue
        stem = fn[:-4]
        if stem.startswith('bld_'):
            stem = stem[4:]
        stem = SUFFIX.sub('', stem)
        stem = re.sub(r'_r0$', '', stem)
        key = RENAME.get(stem, stem)
        if key not in builds:
            sys.exit('不认识这张图对应哪座建筑：%s' % fn)
        if where.get(key) == d:
            sys.exit('两张图对应同一座建筑 %s：%s、%s' % (key, res[key], fn))
        res[key], where[key] = os.path.join(d, fn), d
    miss = [k for k in builds if k not in res]
    if miss:
        print('提示：这些建筑没有新图，继续用旧图：' + '、'.join(miss))
    return res


# ------------------------------------------------------------------ 抠底
def _filt(mask, size, mode):
    im = Image.fromarray(mask.astype(np.uint8) * 255)
    im = im.filter(ImageFilter.MinFilter(size) if mode == 'min' else ImageFilter.MaxFilter(size))
    return np.asarray(im) > 127


def erode(mask, size=3):
    return _filt(mask, size, 'min')


def dilate(mask, size=3):
    return _filt(mask, size, 'max')


def _spread(reach, cand):
    """一趟横向传播：每一行里，连着的一段候选像素只要有一个已到达，整段都算到达"""
    h, w = cand.shape
    brk = np.ones((h, w), np.int64)
    brk[:, 1:] = cand[:, 1:] != cand[:, :-1]
    ids = np.cumsum(brk.ravel()).reshape(h, w)
    tot = np.bincount(ids.ravel(), weights=(reach & cand).ravel().astype(np.float64))
    return cand & (tot[ids] > 0)


def flood(seed, cand):
    """从 seed 出发、只在 cand 里走的连通区域（四连通）"""
    reach = seed & cand
    n = -1
    while True:
        reach = _spread(reach, cand)
        reach = _spread(np.ascontiguousarray(reach.T), np.ascontiguousarray(cand.T)).T
        m = int(reach.sum())
        if m == n:
            return reach
        n = m


def local_std(x, k):
    """每个像素周围 (2k+1)² 窗口里的标准差（积分图算，边上用镜像补齐）"""
    x = np.pad(x.astype(np.float64), k, mode='reflect')
    n = 2 * k + 1

    def box(v):
        c = np.cumsum(np.cumsum(v, 0), 1)
        c = np.pad(c, ((1, 0), (1, 0)))
        return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]) / (n * n)
    m = box(x)
    return np.sqrt(np.maximum(box(x * x) - m * m, 0))


def front_fill(obj, white):
    """底座朝前的两条边被抠掉了（白漆挨着白底，看不出边）时用：
    轮廓最左、最右两点连一条线，线以下到轮廓下缘的凸包之间是占地的前半块，里面的白色都算建筑"""
    h, w = obj.shape
    cols = np.where(obj.any(0))[0]
    if len(cols) < 3:
        return obj
    yb = np.array([np.where(obj[:, x])[0].max() for x in cols], np.float64)
    hull = []                                         # 下缘的凸包（屏幕上 y 向下，所以取「上凸」那条链）
    for x, y in zip(cols, yb):
        while len(hull) >= 2 and (hull[-1][0] - hull[-2][0]) * (y - hull[-2][1]) - (hull[-1][1] - hull[-2][1]) * (x - hull[-2][0]) >= 0:
            hull.pop()
        hull.append((x, y))
    hx, hy = zip(*hull)
    low = np.interp(cols, hx, hy)
    chord = np.interp(cols, [cols[0], cols[-1]], [yb[0], yb[-1]])
    out = obj.copy()
    ys = np.arange(h)[:, None]
    zone = np.zeros((h, w), bool)
    zone[:, cols] = (ys >= chord[None, :]) & (ys <= low[None, :])
    out |= zone & white
    return out


def matte(rgb, cfg):
    """返回 alpha（0–255）。rgb: h×w×3 uint8"""
    a = rgb.astype(np.int16)
    mn, mx = a.min(2), a.max(2)
    sat = mx - mn
    h, w = mn.shape
    edge = np.zeros((h, w), bool)
    edge[:3] = edge[-3:] = True
    edge[:, :3] = edge[:, -3:] = True
    bgp = float(np.median(mn[edge]))                  # 白底的亮度（取中位数：有的图建筑顶到了画面边上）
    T = cfg.get('white', bgp - 6)                     # 贴着白底的下限取：建筑上的浅灰（屋顶、底座）只比白底暗几级
    smax = cfg.get('sat', 12)
    cand = (mn >= T) & (sat <= smax)
    # 这批图的白底带一层很淡的块状纹理（亮度上下差两三级），而建筑上的白漆、高光是平的。
    # 所以「近白但很平」的地方算建筑，不算背景 —— 不然白色的屋顶会被一起抠掉
    sd = local_std(a.sum(2) / 3.0, cfg.get('tex_k', 5))
    bsd = float(np.median(sd[edge]))
    tex = np.ones((h, w), bool)
    if cfg.get('tex', bsd >= 1.2):
        tex = sd >= bsd * cfg.get('tex_min', 0.55)
        cand &= tex
    bg = flood(edge, erode(cand))                     # 先收一圈再走，1–2 像素宽的缝钻不进去
    bg = dilate(bg) & (mn >= T - 4) & (sat <= smax)
    if cfg.get('holes', True):                        # 被建筑围住的白底（塔楼之间、栏杆后面）
        strict = (mn >= T - cfg.get('hole_tol', 0)) & (sat <= 8) & ~bg & tex
        k = cfg.get('hole_min', 7)
        seeds = dilate(erode(strict, k), k) & strict
        if seeds.any():
            bg |= flood(seeds, strict)
    # 没被划进背景的零星白点（白底里偏暗的噪点、没有纹理的小块）：整块都是浅色、不和任何「肯定是建筑」的像素相连的，还是算背景
    sure = (mn < T - 14) | (sat > smax + 2)
    bg |= ~bg & ~flood(~bg & sure, ~bg)
    obj = ~bg
    if cfg.get('front_fill', True):
        obj = front_fill(obj, (mn >= T - 14) & (sat <= smax + 2))
    obj = erode(obj)                                  # 向里多吃 1 像素，去掉和白底混色的毛边
    # 白色建筑的轮廓和白底完全融在一起、怎么也分不出来的地方：在 zhou_fit.json 里用 keep 圈出来（多边形，顶点是占原图宽高的比例），圈里的都算建筑
    if cfg.get('keep'):
        km = Image.new('L', (w, h), 0)
        dr = ImageDraw.Draw(km)
        for poly in cfg['keep']:
            dr.polygon([(x * w, y * h) for x, y in poly], fill=255)
        obj |= np.asarray(km) > 127
    alpha = obj.astype(np.float32)
    # 贴着背景的一圈里，浅灰的像素按「白色转透明」变淡。
    # 朝下的那一圈（正下方几像素内就是背景）放宽：那里是地面软影的残留；其余只淡 2 像素，免得白屋顶的边变透明
    lowsat = sat <= 14

    def rim(R, tol, below):
        near = ~obj
        if below:
            acc = np.zeros((h, w), bool)
            for d in range(1, R + 1):
                acc[:-d] |= near[d:]
            near = acc
        else:
            for _ in range(R):
                near = dilate(near)
        m = near & obj & lowsat
        alpha[m] = np.minimum(alpha[m], np.clip((T - mn[m]) / float(tol), 0, 1))
    rim(cfg.get('soft', 2), cfg.get('soft_tol', 14), False)
    if cfg.get('shadow', 8) > 0:
        rim(cfg.get('shadow', 8), cfg.get('shadow_tol', 24), True)
    return (alpha * 255 + 0.5).astype(np.uint8)


def cutout(path, cfg):
    """原图 → 裁好的 RGBA 图 + 它在原图里的位置"""
    im = Image.open(path)
    own = np.asarray(im.convert('RGBA'))[..., 3]
    im = im.convert('RGB')
    rgb = np.asarray(im)
    al = own if (own < 20).mean() > 0.05 else matte(rgb, cfg)      # 本来就是透明底的，直接用
    ys, xs = np.where(al > 20)
    if not len(xs):
        sys.exit('抠完白底什么都不剩：' + path)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    out = np.dstack([rgb, al])[y0:y1, x0:x1]
    return Image.fromarray(out, 'RGBA'), (x0, y0, x1, y1), im.size


def resize(im, size):
    """带透明度的缩放：先预乘再缩，边缘不发白"""
    return im.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')


# ------------------------------------------------------------------ 发光层
def hue_deg(r, g, b):
    mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b)
    d = np.where(mx - mn == 0, 1, mx - mn).astype(np.float32)
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return np.where(mx - mn == 0, -1, h)


# 默认认作「自己在发光」的色相：火光/红灯、绿灯、青蓝光、紫光。黄色（警示漆）和深蓝（蓝漆）不算
GLOW_HUES = [[345, 360], [0, 38], [95, 165], [168, 214], [262, 330]]


def glow_layers(im, cfg, pt):
    """返回 (发光层, 熄灭层, 在图里的位置) 或 None。im: 缩好的 RGBA；pt: 原图里的比例坐标 → im 里的像素"""
    g = cfg.get('glow', {})
    if g is False:
        return None
    a = np.asarray(im).astype(np.float32)
    r, gg, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    mx = np.maximum(np.maximum(r, gg), b); mn = np.minimum(np.minimum(r, gg), b)
    sat = (mx - mn) / np.maximum(mx, 1)
    hue = hue_deg(r, gg, b)
    ok = np.zeros(hue.shape, bool)
    for lo, hi in g.get('hues', GLOW_HUES):
        ok |= (hue >= lo) & (hue <= hi)
    # 真正在发光的地方有两种：发白的高光（青白光、亮着的窗和屏幕，最亮的两个通道都高），
    # 和比周围亮得多的暖色（炉火、红灯）。大片的橙漆、蓝漆两条都不满足
    mid = r + gg + b - mx - mn
    hot = (mid >= g.get('mid', 0.74) * mx) & (mx >= g.get('v', 232))
    around = np.asarray(Image.fromarray(mx.astype(np.uint8)).filter(ImageFilter.GaussianBlur(g.get('r', 7)))).astype(np.float32)
    warm = ((hue <= 40) | (hue >= 345)) & (r >= g.get('warm_r', 228)) & (mx - around >= g.get('contrast', 46)) & bool(g.get('warm'))   # 暖色那条容易把橙漆认进来，要用得在 zhou_fit.json 里开
    core = ok & (sat >= g.get('sat', 0.4)) & (al > 200) & (hot | warm)
    def box(b):                                       # 原图里的一个矩形 [x0, y0, x1, y1]（比例）→ im 里的切片
        (x0, y0), (x1, y1) = pt(b[:2]), pt(b[2:])
        return slice(max(0, int(y0)), max(0, int(y1))), slice(max(0, int(x0)), max(0, int(x1)))
    if g.get('only'):                                 # 只认这些区域
        keep = np.zeros(core.shape, bool)
        for b in g['only']:
            keep[box(b)] = True
        core &= keep
    for b in g.get('skip', []):
        core[box(b)] = False
    if core.sum() < g.get('min', 10):
        return None
    m = Image.fromarray(core.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.6))
    m = np.maximum(np.asarray(m).astype(np.float32) / 255, core * 1.0) * (al / 255)
    ys, xs = np.where(m > 0.04)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    m = m[y0:y1, x0:x1]
    rgb = a[y0:y1, x0:x1, :3]
    glow = np.dstack([rgb, m * 255 * 0.9]).clip(0, 255).astype(np.uint8)
    lum = (rgb[..., 0] * 0.3 + rgb[..., 1] * 0.59 + rgb[..., 2] * 0.11) * 0.3
    dim = np.dstack([lum * 0.85 + 6, lum * 0.92 + 8, lum + 12, m * 255 * 0.92]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(glow, 'RGBA'), Image.fromarray(dim, 'RGBA'), (x0, y0)


# ------------------------------------------------------------------ 一座建筑
def process(key, fn, d, cfg):
    cut, box, src_size = cutout(fn, cfg)
    bw, bh = cut.size
    w, h = d['w'], d['h']
    tw = (w + h) * 32 * SCALE * FILL * cfg.get('scale', 1)
    s = tw / bw
    # 原图的俯角不一定是游戏的 2:1，画的占地长宽比也不一定和游戏里一样。看轮廓最左、最右两列的底端（地面菱形的左右两个角）
    # 和最下面一行（最靠前的角）：
    #   地面菱形的高宽比 rho =（左角到底 + 右角到底）÷ 宽，2:1 时是 0.5 —— 把图竖着拉伸/压扁到 0.5；
    #   左右两个角的中点就是占地的中心 —— 对到占地菱形的中心（比对底边稳，长宽比不一致时也居中）。
    # rho 离谱（炮管、帆伸到外面去了，最左最右不是地面的角）时不拉伸、改成底边对齐；也可以在 zhou_fit.json 里写 ground / squash
    op = np.asarray(cut)[..., 3] > 128
    n = max(2, round(bw * 0.012))
    yl = int(np.where(op[:, :n].any(1))[0].max()) + 1
    yr = int(np.where(op[:, -n:].any(1))[0].max()) + 1
    rho = ((bh - yl) + (bh - yr)) / bw
    ground = cfg.get('ground', 0.38 <= rho <= 0.62)
    sq = cfg.get('squash', min(1.12, max(0.9, 0.5 / rho)) if ground else 1.0)
    size = (max(1, round(bw * s)), max(1, round(bh * s * sq)))
    spr = resize(cut, size)
    Wo, Ho = size[0] / SCALE, size[1] / SCALE                       # 逻辑像素
    left = (w - h) * 16 - Wo / 2 + cfg.get('dx', 0)                 # 相对占地菱形的北角
    if ground:
        top = (w + h) * 8 - (yl + yr) / 2 * s * sq / SCALE + cfg.get('dy', 0)
    else:
        top = (w + h) * 16 + DROP + cfg.get('dy', 0) - Ho

    def pt(at):                                                    # 原图里的比例坐标 → 画布逻辑像素
        return [round((at[0] * src_size[0] - box[0]) * s / SCALE, 2), round((at[1] * src_size[1] - box[1]) * s * sq / SCALE, 2)]

    lights, smoke, fx = [], [], []
    for l in cfg.get('lights', []):
        o = {k: v for k, v in l.items() if k != 'at'}
        o['x'], o['y'] = pt(l['at'])
        lights.append(o)
    for m in cfg.get('smoke', []):
        x, y = pt(m['at'])
        smoke.append({'x': x, 'y': y, 's': m.get('s', 1)})
    for e in cfg.get('fx', []):
        o = {k: v for k, v in e.items() if k not in ('at', 'to')}
        if 'at' in e:
            o['x'], o['y'] = pt(e['at'])
        if 'to' in e:
            o['x2'], o['y2'] = pt(e['to'])
        fx.append(o)
    gl = glow_layers(spr, cfg, lambda at: [v * SCALE for v in pt(at)])
    # 全景图：原图分辨率，不放大
    k = min(1.0, ART_MAX / max(bw, bh))
    art = resize(cut, (max(1, round(bw * k)), max(1, round(bh * k)))) if k < 1 else cut
    return {'key': key, 'spr': spr, 'glow': gl, 'art': art, 'cut': cut, 'fp': [w, h], 'cv': [round(Wo, 2), round(Ho, 2)],
            'a': [round(-left, 2), round(-top, 2)], 'sq': '%.2f（地面高宽比 %.2f%s）' % (sq, rho, '' if ground else '，按底边对齐'), 'lights': lights, 'smoke': smoke, 'fx': fx, 'name': d['name'], 'cat': d['cat']}


def mirrored(e):
    """长方形占地的另一个朝向：左右镜像"""
    Wo = e['cv'][0]
    flip = lambda im: im.transpose(Image.FLIP_LEFT_RIGHT)

    def fx_(o):
        o = dict(o)
        if 'x' in o: o['x'] = round(Wo - o['x'], 2)
        if 'x2' in o: o['x2'] = round(Wo - o['x2'], 2)
        return o
    gl = None
    if e['glow']:
        g, dm, (gx, gy) = e['glow']
        gl = (flip(g), flip(dm), (e['spr'].size[0] - gx - g.size[0], gy))
    return dict(e, spr=flip(e['spr']), glow=gl, fp=[e['fp'][1], e['fp'][0]], a=[round(Wo - e['a'][0], 2), e['a'][1]],
                lights=[fx_(l) for l in e['lights']], smoke=[fx_(m) for m in e['smoke']], fx=[fx_(o) for o in e['fx']])


def variants(key, e):
    """这座建筑要进图集的各个朝向：[(元数据键, 条目)]"""
    if e['fp'][0] == e['fp'][1]:
        return [(key, e)]
    return [(key + '_r0', e), (key + '_r1', mirrored(e))]


# ------------------------------------------------------------------ 图集
def pack(items):
    """货架式装箱。items: [(帧名, 图)] → 每页一张图 + 每帧的位置"""
    order = sorted(items, key=lambda it: -it[1].size[1])
    pages, pos = [], {}
    x = y = PAD
    shelf = 0
    cur = []
    for fid, im in order:
        w, h = im.size
        if x + w + PAD > PAGE_W:
            x = PAD; y += shelf + PAD; shelf = 0
        if y + h + PAD > PAGE_W:
            pages.append((cur, y + shelf + PAD)); cur = []; x = y = PAD; shelf = 0
        cur.append((fid, im, x, y))
        pos[fid] = (len(pages), x, y)
        x += w + PAD
        shelf = max(shelf, h)
    pages.append((cur, y + shelf + PAD))
    out = []
    for cur, hh in pages:
        ww = max(px + im.size[0] for _, im, px, _ in cur) + PAD
        page = Image.new('RGBA', (ww, hh), (0, 0, 0, 0))
        for _, im, px, py in cur:
            page.paste(im, (px, py))
        out.append(page)
    return out, pos


# ------------------------------------------------------------------ 检查用的图
def diamond(dr, ox, oy, w, h, k, **kw):
    pts = [(ox, oy), (ox + w * 32 * k, oy + w * 16 * k), (ox + (w - h) * 32 * k, oy + (w + h) * 16 * k), (ox - h * 32 * k, oy + h * 16 * k)]
    dr.polygon(pts, **kw)


def preview(entries, outdir):
    """把每座建筑摆在自己的占地菱形上，分几张图输出"""
    os.makedirs(outdir, exist_ok=True)
    cells = []
    for mk, e in entries:
        w, h = e['fp']
        W = int(max(e['cv'][0], (w + h) * 32) * SCALE + 40)
        H = int((e['a'][1] + (w + h) * 16) * SCALE + 46)
        cell = Image.new('RGBA', (W, H), (150, 24, 120, 255))
        dr = ImageDraw.Draw(cell)
        ox = 20 + max(e['a'][0], h * 32) * SCALE
        oy = 10 + e['a'][1] * SCALE
        for j in range(h):
            for i in range(w):
                diamond(dr, ox + (i - j) * 32 * SCALE, oy + (i + j) * 16 * SCALE, 1, 1, SCALE, outline=(255, 255, 255, 255))
        cell.alpha_composite(e['spr'], (int(ox - e['a'][0] * SCALE), int(oy - e['a'][1] * SCALE)))
        if e['glow']:
            g, _, (gx, gy) = e['glow']
            mark = Image.new('RGBA', g.size, (255, 0, 255, 0))
            mark.putalpha(g.getchannel('A').point(lambda v: v // 2))
            cell.alpha_composite(mark, (int(ox - e['a'][0] * SCALE) + gx, int(oy - e['a'][1] * SCALE) + gy))
        dr = ImageDraw.Draw(cell)
        px = lambda q: (ox + (q['x'] - e['a'][0]) * SCALE, oy + (q['y'] - e['a'][1]) * SCALE)
        for q in e['lights']:
            x, y = px(q); dr.ellipse([x - 4, y - 4, x + 4, y + 4], outline=(255, 255, 0, 255))
        for q in e['smoke']:
            x, y = px(q); dr.rectangle([x - 4, y - 4, x + 4, y + 4], outline=(255, 255, 255, 255))
        for q in e['fx']:
            if 'x' in q:
                x, y = px(q); dr.line([x - 5, y, x + 5, y], fill=(0, 255, 120, 255)); dr.line([x, y - 5, x, y + 5], fill=(0, 255, 120, 255))
        dr.text((4, H - 14), mk, fill=(255, 255, 255, 255))
        cells.append(cell)
    # 排版：每张总览图不超过 1500×1500
    sheets, row, rows, x, rh, yy = [], [], [], 0, 0, 0
    for c in cells:
        if x + c.size[0] > 1500 and row:
            rows.append((row, rh)); yy += rh; row, x, rh = [], 0, 0
            if yy + c.size[1] > 1500:
                sheets.append(rows); rows, yy = [], 0
        row.append(c); x += c.size[0]; rh = max(rh, c.size[1])
    rows.append((row, rh)); sheets.append(rows)
    names = []
    for i, rows in enumerate(sheets):
        sh = Image.new('RGBA', (1500, sum(rh for _, rh in rows)), (20, 30, 44, 255))
        y = 0
        for row, rh in rows:
            x = 0
            for c in row:
                sh.paste(c, (x, y)); x += c.size[0]
            y += rh
        fn = os.path.join(outdir, 'zhou_%02d.png' % (i + 1))
        sh.convert('RGB').save(fn)
        names.append(fn)
    return names


def grid(srcs, keys, outdir):
    """给原图打上 0–1 的坐标网格（每 0.1 一条线），标特效点位时对照"""
    os.makedirs(outdir, exist_ok=True)
    for key in keys or sorted(srcs):
        im = Image.open(srcs[key]).convert('RGB')
        k = 1000 / max(im.size)
        im = im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS)
        dr = ImageDraw.Draw(im)
        W, H = im.size
        for i in range(1, 10):
            c = (255, 0, 80) if i == 5 else (0, 120, 255)
            dr.line([W * i / 10, 0, W * i / 10, H], fill=c); dr.line([0, H * i / 10, W, H * i / 10], fill=c)
            dr.text((W * i / 10 + 2, 2), '.%d' % i, fill=(0, 0, 0)); dr.text((2, H * i / 10 + 2), '.%d' % i, fill=(0, 0, 0))
        im.save(os.path.join(outdir, 'grid_%s.png' % key))


# ------------------------------------------------------------------ 主流程
def dump(path, obj, **kw):
    with open(path, 'w', encoding='utf-8', newline='\r\n') as f:
        json.dump(obj, f, ensure_ascii=False, **kw)
        f.write('\n')


def main():
    ap = argparse.ArgumentParser(description='把 forks/zhou/bld 的新建筑图接进游戏')
    ap.add_argument('--preview', help='只出检查用的总览图到这个目录，不改游戏文件')
    ap.add_argument('--grid', help='给原图打坐标网格，输出到这个目录')
    ap.add_argument('keys', nargs='*', help='只处理这些建筑（配合 --preview / --grid）')
    a = ap.parse_args()

    builds = read_builds()
    srcs = find_sources(builds)
    if a.grid:
        grid(srcs, a.keys, a.grid)
        return
    with open(FIT, encoding='utf-8') as f:
        fit = json.load(f)
    entries, base = [], {}
    keys = a.keys or [k for k in builds if k in srcs]
    with ProcessPoolExecutor(max(1, min(8, (os.cpu_count() or 2) - 1))) as ex:   # 一座一座抠图最费时间，几座一起做
        done = list(ex.map(process, keys, [srcs[k] for k in keys], [builds[k] for k in keys], [fit.get(k, {}) for k in keys]))
    for key, e in zip(keys, done):
        base[key] = e
        entries += variants(key, e)
        print('%-10s 物体 %4d×%-4d → %3d×%-3d 压扁 %s%s' % (key, e['cut'].size[0], e['cut'].size[1], e['spr'].size[0], e['spr'].size[1], e['sq'], '  发光层' if e['glow'] else ''), flush=True)
    if a.preview:
        for fn in preview(entries, a.preview):
            print('总览图 →', fn)
        return

    items = []
    for mk, e in entries:
        items.append(('zb_%s_base' % mk, e['spr']))
        if e['glow']:
            items.append(('zb_%s_glow' % mk, e['glow'][0]))
            items.append(('zb_%s_dim' % mk, e['glow'][1]))
    pages, pos = pack(items)
    os.makedirs(os.path.join(OUT, 'atlas'), exist_ok=True)
    os.makedirs(os.path.join(OUT, 'art'), exist_ok=True)
    os.makedirs(os.path.join(OUT, 'icons'), exist_ok=True)
    names = []
    for i, pg in enumerate(pages):
        rel = 'sc/zhou/atlas/zhou%s@%dx.webp' % ('' if i == 0 else '_%02d' % (i + 1), SCALE)
        pg.save(os.path.join(ROOT, rel), 'WEBP', quality=92, method=6, exact=True)
        names.append(rel)
        print('图集 %s  %d×%d  %.0f KB' % (rel, pg.size[0], pg.size[1], os.path.getsize(os.path.join(ROOT, rel)) / 1024))
    frames, bld = {}, {}
    for mk, e in entries:
        ax, ay = e['a'][0] * SCALE, e['a'][1] * SCALE
        pi, x, y = pos['zb_%s_base' % mk]
        frames['zb_%s_base' % mk] = [pi, x, y, e['spr'].size[0], e['spr'].size[1], 0, 0, round(ax, 2), round(ay, 2)]
        m = {'base': 'zb_%s_base' % mk, 'fp': e['fp'], 'a': e['a'], 'cv': e['cv'], 'h': round(max(0, e['a'][1]), 1), 'z': 1,
             'lights': e['lights'], 'smoke': e['smoke'], 'parts': [], 'emis': [], 'anims': {}, 'fx': e['fx']}
        if e['glow']:
            g, dm, (gx, gy) = e['glow']
            for suf, im in (('glow', g), ('dim', dm)):
                pi, x, y = pos['zb_%s_%s' % (mk, suf)]
                # 和底图共用同一个锚点：裁剪偏移记在帧里
                frames['zb_%s_%s' % (mk, suf)] = [pi, x, y, im.size[0], im.size[1], gx, gy, round(ax, 2), round(ay, 2)]
            m['glow'] = 'zb_%s_glow' % mk
            m['dim'] = 'zb_%s_dim' % mk
        bld[mk] = m
    for key, e in base.items():
        e['art'].save(os.path.join(OUT, 'art', 'bld_%s.webp' % key), 'WEBP', quality=90, method=6)
        c = e['cut']
        k = (ICON - 4) / max(c.size)
        ic = resize(c, (max(1, round(c.size[0] * k)), max(1, round(c.size[1] * k))))
        cv = Image.new('RGBA', (ICON, ICON), (0, 0, 0, 0))
        cv.alpha_composite(ic, ((ICON - ic.size[0]) // 2, (ICON - ic.size[1]) // 2))
        cv.save(os.path.join(OUT, 'icons', 'ico_bld_%s.png' % key), optimize=True)
    dump(os.path.join(OUT, 'index.json'), {'scale': SCALE, 'pages': names, 'frames': frames, 'bld': bld, 'art': sorted(base)}, separators=(',', ':'))
    print('建筑 %d 座，朝向 %d 个，帧 %d → sc/zhou/index.json' % (len(base), len(entries), len(frames)))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
