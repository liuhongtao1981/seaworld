#!/usr/bin/env python3
"""把 forks/zhou/sc 的第三批新图（浮台、人物、漂浮物、树）接进游戏。规格见 forks/zhou/第三批素材要求.md。

输入（透明底 PNG，画布和落脚点都是固定的，所以不用抠图、不用逐张对位）：
  npc/ent_base_{pirate,trader,ruin}_{tile_01..03, blk_low/mid/high, marker}.png
  chr/chr_{hero,worker,soldier,scholar,scientist}_{se,ne}_{idle,walk_a,walk_b}.png，主角的 salvage_1..4、fish，
      chr_refugee_wave_1/2，chr_native_idle，chr_sheep_{se,ne}
  debris/ent_debris_<种类>.png      tree/isl_deco_tree_{round,fir,palm}_01..03.png

另有三维模型渲染的整套人物，四个朝向各自一套、走路 4 帧，文件名就是游戏里的帧名：
  forks/zhou/chr/（工人、战士）、forks/zhou/sc20261227/chr/（学者、科学家、求救者、岛民）、forks/zhou/sc20261228/chr/（主角）
  chr_<职业>_idle_{se,sw,ne,nw}_00.png、chr_<职业>_walk_{se,sw,ne,nw}_00..03.png（00、02 迈步，01、03 并脚）
  求救者没有走路，多一组 chr_refugee_wave_se_00..03.png；岛民是站立两帧 chr_native_idle_<朝向>_00/01.png
  主角站立两帧，另有打捞 chr_hero_salvage_<朝向>_00..05、钓鱼 chr_hero_fish_<朝向>_00..03、制作 chr_hero_craft_se_00..03
  （制作这组文件名写的是 se，画的是朝右上的背面，按 ne 用）。
  哪种人有整套图就用这里的，没有才用 sc/chr 里的（目前只剩羊）。两个文件夹里都有时，用日期新的。

输出：
  sc/zhou/atlas/npc@2x.webp   图集
  sc/zhou/npc.json            帧表（帧名 = zn_ + 旧帧名）+ 新的动画表
  sc/zhou/avatar/avatar_*.png 界面头像（从站立图裁出来）
然后重跑 tools/build_assets.py。运行时（js/assets.js）用 zn_ 帧顶掉同名的旧帧；地址加 ?oldart 还是旧图。

  朝左的人、第二款漂浮物是镜像；走路按「站立 → A → 站立 → B」循环，同一张图在帧表里登记多次，图集里只存一份。
  海盗、商队楼体上发光的窗和灯提取成一层，夜里加亮。

用法：
  python tools/build_zhou_npc.py                打包
  python tools/build_zhou_npc.py --preview 文件  只出检查用的总览图
"""
import argparse, os, subprocess, sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_zhou as Z
from build_zhou_ship import waterline

ROOT = Z.ROOT
SRC = os.path.join(ROOT, 'forks', 'zhou', 'sc')
OUT = Z.OUT
S = Z.SCALE

CELL = 128 / 896          # 浮台：原图里一格宽 896 像素，图集里（@2x）是 128
SEAM = 1.02               # 地块放大一点点，拼起来不露缝
PERSON = 46 / 360         # 居民原图高 360，图集里高 46（游戏里 23 逻辑像素）；主角、羊同一个比例
SRC3 = [os.path.join(ROOT, 'forks', 'zhou', *d) for d in (('sc20261228', 'chr'), ('sc20261227', 'chr'), ('chr',))]     # 三维渲染的整套人物，新的排前面
PERSON3 = 47 / 420        # 这批图里人站直高 420；缩到和其他居民差不多高
FOOT3 = (259, 431)        # 落脚点 = 模型原点：各朝向迈步时两脚的中点
FOOT_WAVE = (260, 455)    # 求救者挥手那组画得低一点，两脚中点在这里
FOOT_HERO = (260, 436)    # 主角的靴子大，两脚中点再低一点；打捞的弓步也绕着同一个原点
ROD_W = (17, 11)          # 主角手里的竿子加粗到多少（原图像素，手这头、竿梢），不加粗缩小后还不到一个像素
# 主角每一帧里竿子露出来的那一段（原图像素）：手这头 x, y, 竿梢 x, y。绳子和鱼线从竿梢接出去
ROD = {
    'fish_ne': [(318, 294, 403, 126), (319, 294, 401, 125), (338, 253, 379, 11), (345, 217, 358, 3)],
    'fish_nw': [(207, 188, 107, 130), (208, 187, 108, 128), (209, 154, 110, 20), (209, 150, 126, 3)],
    'fish_se': [(212, 294, 471, 277), (212, 297, 471, 280), (263, 292, 459, 110), (283, 284, 440, 54)],
    'fish_sw': [(213, 241, 64, 286), (213, 243, 64, 288), (192, 255, 102, 118), (183, 255, 126, 65)],
    'salvage_ne': [(362, 345, 434, 174), (376, 337, 465, 147), (402, 307, 497, 84), (417, 264, 503, 34), (386, 231, 488, 38), (356, 222, 439, 60)],
    'salvage_nw': [(371, 225, 458, 35), (360, 221, 438, 29), (333, 208, 383, 16), (283, 161, 295, 3), (228, 195, 146, 23), (204, 201, 61, 65)],
    'salvage_se': [(138, 335, 11, 147), (154, 338, 9, 141), (203, 337, 31, 140), (285, 321, 136, 138), (350, 310, 420, 102), (365, 303, 510, 96)],
    'salvage_sw': [(163, 216, 125, 17), (146, 214, 125, 12), (113, 216, 103, 11), (98, 237, 43, 19), (128, 282, 17, 80), (155, 297, 131, 173)],
}
DEBRIS = 58 / 400         # 漂浮物原图宽 400，图集里宽 58
TREE = 0.165              # 树：杉树高 640 → 106，比旁边的果树（100）略高
FOES = ('pirate', 'trader', 'ruin')
FOLK = ('hero', 'worker', 'soldier', 'scholar', 'scientist')
DEBS = ('plank', 'junk', 'bottle', 'can', 'barrel', 'crate', 'capsule')
# 商队楼体上会亮的地方（窗、门洞、灯笼、天窗；原图像素）。黄帆布和灯光颜色太像，只能圈出来
TRADER_WIN = {
    'low': [[[598,968], [723,898], [723,968], [598,1034]], [[282,953], [481,1020], [466,1093], [279,983]], [[476,968], [517,968], [517,1064], [476,1064]]],
    'mid': [[[246,733], [441,814], [441,862], [246,777]], [[664,792], [782,745], [782,792], [664,839]], [[260,887], [444,956], [444,1100], [260,1012]], [[176,843], [213,843], [213,927], [176,927]], [[451,968], [486,968], [486,1039], [451,1039]], [[688,943], [717,943], [717,1000], [688,1000]], [[821,877], [848,877], [848,933], [821,933]]],
    'high': [[[212,554], [491,660], [491,726], [212,630]], [[544,660], [819,548], [819,608], [544,718]], [[212,724], [491,829], [491,895], [212,792]], [[544,829], [819,718], [819,777], [544,887]], [[226,921], [275,942], [275,990], [226,968]], [[253,880], [291,880], [291,971], [253,971]], [[397,936], [434,936], [434,1024], [397,1024]], [[323,912], [392,912], [392,961], [323,961]], [[437,1024], [495,1045], [495,1100], [437,1071]], [[544,1018], [682,959], [682,1034], [544,1108]], [[694,950], [819,893], [819,968], [694,1027]], [[392,439], [510,373], [635,439], [510,513]], [[654,211], [680,211], [680,253], [654,253]]],
}


def load(d, name):
    p = os.path.join(SRC, d, name + '.png')
    if not os.path.isfile(p):
        sys.exit('缺图：%s/%s.png' % (d, name))
    return Image.open(p).convert('RGBA')


def full_set(t):
    """这种人有没有三维渲染的整套图：{帧名: 路径}；一张都没有返回 None，缺几张就报错"""
    dirs = ('se', 'sw', 'ne', 'nw')
    want = ['chr_%s_idle_%s_0%d' % (t, d, i) for d in dirs for i in range(2 if t in ('native', 'hero') else 1)]
    if t in FOLK:
        want += ['chr_%s_walk_%s_0%d' % (t, d, i) for d in dirs for i in range(4)]
    if t == 'refugee':
        want += ['chr_refugee_wave_se_0%d' % i for i in range(4)]
    if t == 'hero':
        want += ['chr_hero_%s_0%d' % (a, i) for a in sorted(ROD) for i in range(len(ROD[a]))] + ['chr_hero_craft_se_0%d' % i for i in range(4)]
    for src in SRC3:
        paths = {n: os.path.join(src, n + '.png') for n in want}
        lack = [n for n, q in paths.items() if not os.path.isfile(q)]
        if not lack:
            return paths
        if len(lack) < len(want):
            sys.exit('%s 里的图不全，缺：%s' % (os.path.relpath(src, ROOT), '、'.join(lack)))
    return None


class Pack:
    def __init__(self):
        self.items, self.frames, self.keep = [], {}, {}

    def put(self, fid, im, k, ax, ay, flip=False):
        """原图按 k 缩小；(ax, ay) = 落脚点在原图里的位置。返回缩好的图和它的裁剪位置"""
        bb = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
        c = im.crop(bb)
        spr = Z.resize(c, (max(1, round(c.size[0] * k)), max(1, round(c.size[1] * k))))
        a = [(ax - bb[0]) * spr.size[0] / c.size[0], (ay - bb[1]) * spr.size[1] / c.size[1]]
        if flip:
            spr = ImageOps.mirror(spr); a[0] = spr.size[0] - a[0]
        self.add(fid, spr, a)
        return spr, a

    def add(self, fid, spr, a):
        self.items.append(('zn_' + fid, spr)); self.frames[fid] = (fid, a)

    def same(self, fid, src):
        self.frames[fid] = (src, self.frames[src][1])


def glow(im, kind, areas=None):
    """原图里自己在发光的地方 → 同一块画布上的发光层（夜里加色叠上去）；没有返回 None"""
    a = np.asarray(im).astype(np.float32)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    if kind == 'red':                                    # 红窗、红灯：很亮的纯红，或者红里发白
        m = ((r > 205) & (g < 95) & (b < 85) & (r - g > 135)) | ((r > 235) & (g < 170) & (b < 130) & (r - b > 110))
        m = m.astype(np.float32)
    elif kind == 'cyan':
        m = ((b > 190) & (g > 185) & (r < 185) & (b - r > 50)).astype(np.float32)
    else:                                                # 暖光：圈出来的范围里，越亮越黄的地方越亮
        k = Image.new('L', im.size, 0)
        for q in areas:
            ImageDraw.Draw(k).polygon([tuple(v) for v in q], fill=255)
        m = np.clip((r - 110) / 110, 0, 1) * np.clip((r - b - 35) / 60, 0, 1) * (np.asarray(k) > 0)
    m = Image.fromarray((m * (al > 180) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
    if not m.getbbox():
        return None
    m = m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(5))
    o = a.copy(); o[..., 3] = np.asarray(m).astype(np.float32) * (al / 255)
    return Image.fromarray(o.clip(0, 255).astype(np.uint8), 'RGBA')


def thick_rod(im, rod):
    """把竿子加粗：浅竹色、深色边，在木甲板和海面上都看得清；手这头粗、竿梢细"""
    x0, y0, x1, y1 = rod
    o = im.copy(); dr = ImageDraw.Draw(o)
    for grow, c in ((10, (62, 38, 22, 255)), (0, (238, 196, 122, 255))):
        for t in np.linspace(0, 1, 160):
            r = (ROD_W[0] + (ROD_W[1] - ROD_W[0]) * t + grow) / 2
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            dr.ellipse([x - r, y - r, x + r, y + r], fill=c)
    return o


def main():
    ap = argparse.ArgumentParser(description='把 forks/zhou/sc 的第三批新图接进游戏')
    ap.add_argument('--preview', help='只出检查用的总览图，不改游戏文件')
    a = ap.parse_args()
    P = Pack()

    # ---- 浮台。落脚点 = 这一格的北角（和旧图一样）：菱形中心往上半格（@2x 是 32 像素）
    for f in FOES:
        for i in (1, 2, 3):
            k = CELL * SEAM
            P.put('ent_base_%s_tile_0%d' % (f, i), load('npc', 'ent_base_%s_tile_0%d' % (f, i)), k, 512, 344 - 32 / k)
        for c in ('low', 'mid', 'high'):
            fid = 'ent_base_%s_blk_%s' % (f, c)
            im = load('npc', fid)
            P.put(fid + '_base', im, CELL, 512, 1000 - 32 / CELL)
            if f == 'pirate':
                P.put(fid + '_emis_neon', glow(im, 'red'), CELL, 512, 1000 - 32 / CELL)
            elif f == 'trader':
                P.put(fid + '_emis_win', glow(im, 'warm', TRADER_WIN[c]), CELL, 512, 1000 - 32 / CELL)
        P.put('ent_base_%s_marker_base' % f, load('npc', 'ent_base_%s_marker' % f), CELL, 512, 1000 - 32 / CELL)

    # ---- 人物。落脚点 = 脚底中心 (256, 460)
    foot = (256, 458)
    tips = {}                                                           # 主角每一帧的竿梢离脚下多远（逻辑像素）
    whole = {t: full_set(t) for t in FOLK + ('refugee', 'native')}
    for t, full in whole.items():
        if full:
            for fid, q in full.items():
                im = Image.open(q).convert('RGBA')
                foot3 = FOOT_WAVE if '_wave_' in fid else FOOT_HERO if t == 'hero' else FOOT3
                act = fid[9:-3]
                if t == 'hero' and act in ROD:
                    rod = ROD[act][int(fid[-2:])]
                    im = thick_rod(im, rod)
                    tips[fid] = [round((rod[2 + j] - foot3[j]) * PERSON3 / S, 1) for j in (0, 1)]
                P.put(fid.replace('_craft_se_', '_craft_ne_'), im, PERSON3, *foot3)
            print('%s：用 %s 的整套图' % (t, os.path.relpath(os.path.dirname(q), ROOT)))
    if not whole['hero']:
        sys.exit('缺主角的整套图')
    for t in FOLK:
        if whole[t]:
            continue
        for d, m in (('se', 'sw'), ('ne', 'nw')):
            for pose, n in (('idle', None), ('walk_a', 1), ('walk_b', 3)):
                im = load('chr', 'chr_%s_%s_%s' % (t, d, pose))
                for dd, fl in ((d, False), (m, True)):
                    fid = 'chr_%s_idle_%s_00' % (t, dd) if n is None else 'chr_%s_walk_%s_0%d' % (t, dd, n)
                    P.put(fid, im, PERSON, *foot, flip=fl)
            for dd in (d, m):
                idle = 'chr_%s_idle_%s_00' % (t, dd)
                P.same('chr_%s_walk_%s_00' % (t, dd), idle); P.same('chr_%s_walk_%s_02' % (t, dd), idle)
    waves = 4 if whole['refugee'] else 2
    if not whole['refugee']:
        for i in range(2):
            P.put('chr_refugee_wave_se_0%d' % i, load('chr', 'chr_refugee_wave_%d' % (i + 1)), PERSON, *foot)
        P.same('chr_refugee_idle_se_00', 'chr_refugee_wave_se_00')
    if not whole['native']:
        P.put('chr_native_idle_se_00', load('chr', 'chr_native_idle'), PERSON, *foot); P.same('chr_native_idle_se_01', 'chr_native_idle_se_00')
    for d in ('se', 'ne'):
        P.put('chr_sheep_walk_%s_00' % d, load('chr', 'chr_sheep_' + d), PERSON, *foot); P.same('chr_sheep_walk_%s_01' % d, 'chr_sheep_walk_%s_00' % d)

    # ---- 漂浮物。落脚点 = 画布中心偏下一点（水面的高度）；下沿几个像素渐隐，像是泡在水里
    for t in DEBS:
        im = load('debris', 'ent_debris_' + t)
        for v, fl in ((1, False), (2, True)):
            fid = 'ent_debris_%s_0%d' % (t, v)
            bb = im.getchannel('A').getbbox()
            ay = bb[1] + (bb[3] - bb[1]) * 0.66
            spr, _ = P.put(fid + '_base', im, DEBRIS, 256, ay, flip=fl)
            P.items[-1] = (P.items[-1][0], waterline(spr, 7))
            if t == 'capsule':
                P.put(fid + '_emis_neon', glow(im, 'cyan'), DEBRIS, 256, ay, flip=fl)

    # ---- 树。落脚点 = 树干底部 (256, 720)，往上收一点，根部不悬空
    for t in ('round', 'fir', 'palm'):
        for i in (1, 2, 3):
            n = 'isl_deco_tree_%s_0%d' % (t, i)
            P.put(n, load('tree', n), TREE, 256, 714)

    if a.preview:
        by = dict(P.items); w, x, y, row = 1400, 6, 6, 0
        sh = Image.new('RGBA', (w, 1500), (58, 112, 140, 255))
        for fid, spr in P.items:
            if x + spr.size[0] > w - 6: x = 6; y += row + 6; row = 0
            sh.alpha_composite(spr, (x, y)); x += spr.size[0] + 6; row = max(row, spr.size[1])
        sh.crop((0, 0, w, y + row + 6)).convert('RGB').save(a.preview)
        print('总览图 →', a.preview, len(by), '张')
        return

    pages, pos = Z.pack(P.items)
    names = []
    for i, pg in enumerate(pages):
        rel = 'sc/zhou/atlas/npc%s@%dx.webp' % ('' if i == 0 else '_%02d' % (i + 1), S)
        pg.save(os.path.join(ROOT, rel), 'WEBP', quality=92, method=6, exact=True)
        names.append(rel)
        print('图集 %s  %d×%d  %.0f KB' % (rel, pg.size[0], pg.size[1], os.path.getsize(os.path.join(ROOT, rel)) / 1024))
    size = {fid: spr.size for fid, spr in P.items}
    frames = {}
    for fid, (src, an) in P.frames.items():
        pi, x, y = pos['zn_' + src]; w, h = size['zn_' + src]
        frames['zn_' + fid] = [pi, x, y, w, h, 0, 0, round(an[0], 1), round(an[1], 1)]
    anims = {'chr_refugee_wave_se': {'f': ['chr_refugee_wave_se_0%d' % i for i in range(waves)], 'fps': 6 if waves == 4 else 3, 'loop': 1}}

    # ---- 头像：站立图的头肩，垫一块深青底
    os.makedirs(os.path.join(OUT, 'avatar'), exist_ok=True)
    yy, xx = np.mgrid[0:128, 0:128]
    d = np.clip(np.hypot(xx - 50, yy - 40) / 110, 0, 1)[..., None]
    bg = Image.fromarray((np.array([46, 128, 134]) * (1 - d) + np.array([14, 52, 66]) * d).astype(np.uint8)).convert('RGBA')
    for t in FOLK:
        full = whole[t]
        im = Image.open(full['chr_%s_idle_se_00' % t]).convert('RGBA') if full else load('chr', 'chr_%s_se_idle' % t)
        al = np.asarray(im)[..., 3] > 60
        top = int(np.argmax(al.any(1)))
        xs = np.where(al[top:top + 45].any(0))[0]                       # 头那一段的左右边界
        cx = (xs.min() + xs.max()) / 2
        n = 108 if t != 'hero' else 122                                  # 主角的帽子大，框也大一点
        c = im.crop((round(cx - n / 2), top - 8, round(cx + n / 2), top - 8 + n)).resize((128, 128), Image.LANCZOS)
        o = bg.copy(); o.alpha_composite(c); o.convert('RGB').save(os.path.join(OUT, 'avatar', 'avatar_%s.png' % t))

    Z.dump(os.path.join(OUT, 'npc.json'), {'scale': S, 'pages': names, 'frames': frames, 'anims': anims, 'tips': tips}, separators=(',', ':'))
    print('第三批素材 %d 帧（%d 张图）→ sc/zhou/npc.json' % (len(frames), len(P.items)))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
