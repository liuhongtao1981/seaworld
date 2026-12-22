#!/usr/bin/env python3
"""把 forks/zhou/ship/ship 的新船只图（三维模型渲染的 16 个朝向，透明底）接进游戏。

输入 ship_<种类>_dNN.png，种类：fish 捕鱼船、energy 发电船、mine 采矿潜艇、
pirate 海盗船、trader 商船、refugee 难民船；d00 朝右，顺时针每 22.5° 一张（和旧素材一样）。
图放在 forks/zhou/ship/ 或者 forks/zhou/ship/ship/ 里；两边都有的话用 forks/zhou/ship/ 里的（后来补发的图放这里）。
同一种船的 16 张共用一块画布，模型的转轴在画布正中，所以只要定一个缩放、一个落脚点。

输出：
  sc/zhou/atlas/ship@2x.webp   图集
  sc/zhou/ship.json            帧表（帧名 = zs_ + 旧帧名）+ 每种船的元数据（落脚点、各朝向的舱灯）
然后重跑 tools/build_assets.py。运行时（js/assets.js）用 zs_ 帧顶掉同名的旧帧；地址加 ?oldart 还是旧图。
新图是整张的：捕鱼船五级渔具、发电船风机、海盗旗这些旧图里的活动部件没有了。

用法：
  python tools/build_zhou_ship.py                打包
  python tools/build_zhou_ship.py --preview 目录  只出检查用的总览图
"""
import argparse, math, os, re, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_zhou as Z

ROOT = Z.ROOT
SRCS = [os.path.join(ROOT, 'forks', 'zhou', 'ship'), os.path.join(ROOT, 'forks', 'zhou', 'ship', 'ship')]
OUT = Z.OUT
S = Z.SCALE
BASE_W = 512        # 画布按这个宽度对齐（采矿船有 8 张是两倍多的分辨率）

# w = 朝右那张（d00）在图集里的宽度（@2x 像素），比旧图略大一点，细节才看得清。
# light = 舱灯：t 沿船身的位置（船头 +0.5、船尾 -0.5），h 离水面多高（逻辑像素），r 半径，c 颜色；都只在夜里亮
# water = 0：不做吃水的渐隐（潜艇整个在水下）；py = 落脚点的纵向位置（占画布高度的比例），不写就按船底往上半个船宽算
SHIPS = {
    'fish': {'w': 170, 'light': {'t': 0.2, 'h': 13, 'r': 7, 'c': '#ffd98a'}},
    'energy': {'w': 200, 'light': {'t': 0, 'h': 36, 'r': 5, 'c': '#7dff6a'}},
    'mine': {'w': 176, 'water': 0, 'py': 0.52},      # 潜艇：探照灯由游戏另画
    'pirate': {'w': 250, 'light': {'t': -0.38, 'h': 14, 'r': 6, 'c': '#ff7a4a'}},
    'trader': {'w': 285, 'light': {'t': -0.38, 'h': 24, 'r': 8, 'c': '#ffd98a'}},
    'refugee': {'w': 180, 'light': {'t': -0.26, 'h': 9, 'r': 5, 'c': '#ffd98a'}},
}
WATER = 5           # 吃水：船底最下面这几个像素渐渐淡掉，船像是坐在水里而不是摆在水面上


def bbox(im):
    return im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()


def waterline(im, n):
    """每一列从最下面的像素往上 n 个像素，透明度从 0.3 渐变到 1"""
    a = np.asarray(im).copy()
    al = a[..., 3].astype(np.float32)
    h, w = al.shape
    solid = al > 40
    ys = np.arange(h)[:, None]
    bottom = np.where(solid.any(0), h - 1 - np.argmax(solid[::-1], 0), -1)
    d = bottom[None, :] - ys                         # 离这一列最下面那个像素有多远
    f = np.clip(0.3 + 0.7 * d / float(n), 0.3, 1)
    f[(d < 0) | (bottom[None, :] < 0)] = 1
    a[..., 3] = (al * f + 0.5).astype(np.uint8)
    return Image.fromarray(a, 'RGBA')


def process(kind, cfg):
    ims = []
    for i in range(16):
        fn = 'ship_%s_d%02d.png' % (kind, i)
        p = next((os.path.join(d, fn) for d in SRCS if os.path.isfile(os.path.join(d, fn))), None)
        if not p:
            sys.exit('缺图：' + fn)
        im = Image.open(p).convert('RGBA')
        n = BASE_W / im.size[0]                      # 归到 512 宽的画布上
        ims.append((im, n, bbox(im)))
    nb = [[v * n for v in bb] for _, n, bb in ims]   # 各朝向的轮廓，按 512 宽的画布算
    k = cfg['w'] / (nb[0][2] - nb[0][0])
    H0 = ims[0][0].size[1] * ims[0][1]
    # 落脚点（船身中心在水面上的投影）：横向是画布正中；纵向 = 侧视图的船底往上半个船宽（船宽在画面上压扁了一半）
    px = BASE_W / 2
    beam = ((nb[4][2] - nb[4][0]) + (nb[12][2] - nb[12][0])) / 2
    py = cfg['py'] * H0 if 'py' in cfg else (nb[0][3] + nb[8][3]) / 2 - beam * 0.25
    ax, ay = px * k, py * k                          # @2x 像素
    L = cfg['w'] / S                                 # 船长（逻辑像素）
    out = {'kind': kind, 'a': [ax, ay], 'cv': [BASE_W * k, H0 * k], 'frames': [], 'L': L}
    for i, (im, n, bb) in enumerate(ims):
        c = im.crop(bb)
        kk = k * n
        spr = Z.resize(c, (max(1, round(c.size[0] * kk)), max(1, round(c.size[1] * kk))))
        if cfg.get('water', 1):
            spr = waterline(spr, WATER)
        th = i * math.pi / 8
        lt = cfg.get('light')
        lights = []
        if lt:
            lights.append({'x': round(ax / S + lt['t'] * L * math.cos(th), 1), 'y': round(ay / S + lt['t'] * L * 0.5 * math.sin(th) - lt['h'], 1), 'r': lt['r'], 'c': lt['c'], 'n': 1})
        out['frames'].append({'fid': 'ship_%s_d%02d' % (kind, i), 'spr': spr, 'trim': [round(bb[0] * kk), round(bb[1] * kk)], 'lights': lights})
    return out


def sheet(ships, outdir):
    """检查用的总览图：每种船一行 16 个朝向，放大两倍摆在海水色上；品红十字是落脚点，黄圈是舱灯"""
    from PIL import ImageDraw
    os.makedirs(outdir, exist_ok=True)
    names = []
    for half in (0, 1):
        part = ships[half * 3:half * 3 + 3]
        if not part:
            continue
        zoom = 1
        cw = int(max(e['cv'][0] for e in part) * zoom) + 8
        rows = [int(e['cv'][1] * zoom) + 8 for e in part]
        sh = Image.new('RGBA', (cw * 8, sum(rows) * 2), (22, 70, 96, 255))
        dr = ImageDraw.Draw(sh)
        y0 = 0
        for e, rh in zip(part, rows):
            for i, f in enumerate(e['frames']):
                x = (i % 8) * cw + 4
                y = y0 + (i // 8) * rh + 4
                sh.alpha_composite(f['spr'], (x + f['trim'][0], y + f['trim'][1]))
                axx, ayy = x + e['a'][0], y + e['a'][1]
                dr.line([axx - 4, ayy, axx + 4, ayy], fill=(255, 0, 255, 255)); dr.line([axx, ayy - 4, axx, ayy + 4], fill=(255, 0, 255, 255))
                for q in f['lights']:
                    dr.ellipse([x + q['x'] * S - 3, y + q['y'] * S - 3, x + q['x'] * S + 3, y + q['y'] * S + 3], outline=(255, 255, 0, 255))
            y0 += rh * 2
        fn = os.path.join(outdir, 'ship_%d.png' % (half + 1))
        sh.convert('RGB').save(fn)
        names.append(fn)
    return names


def main():
    ap = argparse.ArgumentParser(description='把 forks/zhou/ship/ship 的新船只图接进游戏')
    ap.add_argument('--preview', help='只出检查用的总览图到这个目录，不改游戏文件')
    a = ap.parse_args()

    ships = []
    for kind, cfg in SHIPS.items():
        e = process(kind, cfg)
        ships.append(e)
        print('%-8s 画布 %3d×%-3d 落脚点 %5.1f,%5.1f（@%dx 像素）' % (kind, e['cv'][0], e['cv'][1], e['a'][0], e['a'][1], S), flush=True)
    if a.preview:
        for fn in sheet(ships, a.preview):
            print('总览图 →', fn)
        return

    pages, pos = Z.pack([('zs_' + f['fid'], f['spr']) for e in ships for f in e['frames']])
    os.makedirs(os.path.join(OUT, 'atlas'), exist_ok=True)
    names = []
    for i, pg in enumerate(pages):
        rel = 'sc/zhou/atlas/ship%s@%dx.webp' % ('' if i == 0 else '_%02d' % (i + 1), S)
        pg.save(os.path.join(ROOT, rel), 'WEBP', quality=92, method=6, exact=True)
        names.append(rel)
        print('图集 %s  %d×%d  %.0f KB' % (rel, pg.size[0], pg.size[1], os.path.getsize(os.path.join(ROOT, rel)) / 1024))
    frames, meta = {}, {}
    for e in ships:
        dirs = {}
        for i, f in enumerate(e['frames']):
            pi, x, y = pos['zs_' + f['fid']]
            w, h = f['spr'].size
            frames['zs_' + f['fid']] = [pi, x, y, w, h, f['trim'][0], f['trim'][1], round(e['a'][0], 1), round(e['a'][1], 1)]
            dirs['d%02d' % i] = {'lights': f['lights'], 'parts': [], 'anim': None}
        meta[e['kind']] = {'a': [round(e['a'][0] / S, 1), round(e['a'][1] / S, 1)], 'cv': [round(e['cv'][0] / S), round(e['cv'][1] / S)], 'z': 1, 'dirs': dirs}
    Z.dump(os.path.join(OUT, 'ship.json'), {'scale': S, 'pages': names, 'frames': frames, 'ship': meta}, separators=(',', ':'))
    print('船只素材 %d 种、%d 帧 → sc/zhou/ship.json' % (len(meta), len(frames)))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
