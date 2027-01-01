# -*- coding: utf-8 -*-
"""把第四批素材里的主遗迹和整座海岛接进游戏（规格见 forks/zhou/第四批素材要求.md）。

输入（透明底；两处都找，同名的后一处优先）：
  forks/zhou/{landmark,isl2}/            forks/zhou/第4批/forks/zhou/{landmark,isl2}/
  landmark/lm_<文献>.png                 主遗迹，画布 1280×1536，底部中心在 (640, 1400)
  isl2/isl_<种类>_<编号>.png             整座岛（树、石头、矿坑都画好了），岛宽约占画布的 92%
输出：
  sc/zhou/atlas/b4@2x.webp + sc/zhou/b4.json，然后重跑 tools/build_assets.py
  帧名：zl_<文献>；zi_isl_full_<种类>_<编号>_base

建筑（bld2/）不归这里管，由 tools/build_zhou.py 一起打包。

用法：python tools/build_zhou4.py               打包
      python tools/build_zhou4.py --preview 目录  只出检查用的图：岸线（青）、落脚点（紫）、人走的圈（黄）
"""
import argparse, os, re, subprocess, sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_zhou as Z

ROOT, OUT, S = Z.ROOT, Z.OUT, Z.SCALE
BASES = [os.path.join(ROOT, 'forks', 'zhou'), os.path.join(ROOT, 'forks', 'zhou', '第4批', 'forks', 'zhou')]

LM_BASE = (640, 1400)      # 主遗迹的底部中心（原图像素）
LM_K = 0.15                # 原图 1 像素 = 游戏里几个逻辑像素：高 1150 的塔画出来高约 172，是人的六七倍
LM_RES = 1.5               # 图集里多存几倍的分辨率（镜头能放大到 2 倍），画的时候再缩回去
ISL_NOM, ISL_W = 9, 1088   # 整座岛：名义直径（格）和图集里的宽度（@2x 像素），和 build_zhou_isl.py 的大岛一样

# 逐张的微调。
#   back  岛后面的山脊不在海面上，岸线在山脚：岛的左右两端连线以上的部分，竖着压到多少才是山脚的岸线。不写就自动估
#   walk  上岛的人绕着走的圈：圆心在原图里的位置（占宽高的比例）、半径（占图宽的比例）。不写就是岛的正中间
CFG = {
    'coal_01': {'walk': [0.475, 0.705, 0.105]},
}


def sources(sub):
    res = {}
    for b in BASES:
        d = os.path.join(b, sub)
        if os.path.isdir(d):
            for fn in sorted(os.listdir(d)):
                if fn.lower().endswith('.png'):
                    res[fn[:-4]] = os.path.join(d, fn)
    return res


def load(path):
    """裁掉四周的空白；绿底、品红底的顺便抠掉。返回 (图, 左上角在原图里的位置, 原图大小)"""
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im).copy()
    if (a[..., 3] < 20).mean() < 0.02:
        c = a[2, 2, :3].astype(int)
        if not (c[1] > 200 and c[0] < 80 or (c[0] > 200 and c[2] > 200 and c[1] < 80)):
            sys.exit('没有透明底，也不是纯绿 / 纯品红底：' + path)
        d = np.abs(a[..., :3].astype(int) - c).sum(2)
        a[..., 3] = np.clip((d - 90) * 2, 0, 255).astype(np.uint8)
    ys, xs = np.where(a[..., 3] > 20)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    return Image.fromarray(a[y0:y1, x0:x1], 'RGBA'), (x0, y0), im.size


def landmark(key, path):
    c, (ox, oy), _ = load(path)
    k = LM_K * S * LM_RES
    spr = Z.resize(c, (round(c.size[0] * k), round(c.size[1] * k)))
    return {'fid': 'zl_' + key, 'spr': spr, 'a': [(LM_BASE[0] - ox) * k, (LM_BASE[1] - oy) * k], 'q': 1 / LM_RES, 'h': (LM_BASE[1] - oy) * LM_K}


def island(key, path):
    cfg = CFG.get(key, {})
    c, (ox, oy), src = load(path)
    k = ISL_W / c.size[0]
    spr = Z.resize(c, (ISL_W, round(c.size[1] * k)))
    op = np.asarray(spr)[..., 3] > 128
    h, w = op.shape
    n = round(w * 0.02)
    # 最左、最右两端的高度就是海面的中线；中线以上高出来的是山脊
    mid = (np.where(op[:, :n].any(1))[0].mean() + np.where(op[:, -n:].any(1))[0].mean()) / 2
    back = cfg.get('back', min(1.0, max(0.35, (h - mid) * 0.8 / mid)))
    cy = (mid - mid * back + h) / 2                           # 岸线的正中
    e = {'fid': 'zi_isl_full_%s_base' % key, 'name': 'isl_full_' + key, 'sub': key.rsplit('_', 1)[0], 'spr': spr, 'a': [w / 2, cy], 'q': 1,
         'ridge': [round(mid - cy, 1), round(back, 3)]}
    if 'walk' in cfg:
        fx, fy, r = cfg['walk']
        e['wpx'] = [(fx * src[0] - ox) * k, (fy * src[1] - oy) * k, r * src[0] * k]
        u, v = (e['wpx'][0] - w / 2) / S, (e['wpx'][1] - cy) / S   # 屏幕 → 海面，单位是岛的半径
        sc = 2 / ISL_NOM * 0.96
        e['walk'] = [round((u / 32 + v / 16) / 2 * sc, 3), round((v / 16 - u / 32) / 2 * sc, 3), round(e['wpx'][2] / S / 45.25 * sc, 3)]
    return e


def preview(es, out):
    os.makedirs(out, exist_ok=True)
    for e in es:
        im = Image.new('RGBA', e['spr'].size, (34, 92, 122, 255))
        im.alpha_composite(e['spr'])
        dr = ImageDraw.Draw(im)
        ax, ay = e['a']
        if 'ridge' in e:
            op = np.asarray(e['spr'])[..., 3] > 128
            ys, xs = np.nonzero(op)
            v = ys - ay
            m, b = e['ridge']
            v = np.where(v < m, m + (v - m) * b, v)
            u = xs - ax
            i = np.round(np.arctan2(v * 2, u) / (2 * np.pi) * 64).astype(int) % 64
            d = np.zeros(64)
            np.maximum.at(d, i, np.hypot(u, v * 2))
            an = np.arange(64) / 64 * 2 * np.pi
            dr.line([(ax + x * np.cos(t), ay + x * np.sin(t) / 2) for x, t in zip(np.append(d, d[0]), np.append(an, 0))], fill=(0, 255, 255, 255), width=3)
        if 'wpx' in e:
            x, y, r = e['wpx']
            dr.ellipse([x - r, y - r / 2, x + r, y + r / 2], outline=(255, 230, 0, 255), width=3)
        dr.line([ax - 12, ay, ax + 12, ay], fill=(255, 0, 255, 255), width=3)
        dr.line([ax, ay - 12, ax, ay + 12], fill=(255, 0, 255, 255), width=3)
        fn = os.path.join(out, e['fid'] + '.png')
        im.convert('RGB').save(fn)
        print('→', fn)


def main():
    ap = argparse.ArgumentParser(description='把第四批的主遗迹和海岛接进游戏')
    ap.add_argument('--preview')
    a = ap.parse_args()
    with open(os.path.join(ROOT, 'js', 'data.js'), encoding='utf-8') as f:
        js = f.read()
    relics = re.findall(r"^  (\w+): +\{ name: '[^']+', icon: '[^']+', tech: '\w+', site:", js, re.M)
    subs = re.findall(r"^  (\w+): +\{ name: '[^']+岛'", js, re.M)
    es, lm, full = [], {}, {}
    for stem, p in sources('landmark').items():
        k = stem[3:] if stem.startswith('lm_') else stem
        if k not in relics:
            sys.exit('不认识这座主遗迹：%s（应该是 lm_%s）' % (stem, ' / '.join(relics)))
        e = landmark(k, p); es.append(e); lm[k] = round(e['h'])
        print('%-22s %d×%d，游戏里高 %d' % (e['fid'], *e['spr'].size, e['h']))
    for stem, p in sources('isl2').items():
        m = re.match(r'^isl_(\w+)_(\d\d)$', stem)
        if not m or m.group(1) not in subs:
            sys.exit('不认识这座岛：%s（应该是 isl_<%s>_01）' % (stem, ' / '.join(subs)))
        e = island(stem[4:], p); es.append(e); full.setdefault(e['sub'], []).append(e['name'])
        print('%-30s %d×%d，山脊压到 %.2f%s' % (e['fid'], *e['spr'].size, e['ridge'][1], '' if 'walk' in e else '，人绕岛心走'))
    if not es:
        sys.exit('没有找到图')
    if a.preview:
        preview(es, a.preview)
        return
    pages, pos = Z.pack([(e['fid'], e['spr']) for e in es])
    names = []
    for i, pg in enumerate(pages):
        rel = 'sc/zhou/atlas/b4%s@%dx.webp' % ('' if i == 0 else '_%02d' % (i + 1), S)
        pg.save(os.path.join(ROOT, rel), 'WEBP', quality=92, method=6, exact=True)
        names.append(rel)
        print('图集 %s  %d×%d  %.0f KB' % (rel, *pg.size, os.path.getsize(os.path.join(ROOT, rel)) / 1024))
    frames, isl = {}, {}
    for e in es:
        pi, x, y = pos[e['fid']]
        w, h = e['spr'].size
        f = [pi, x, y, w, h, 0, 0, round(e['a'][0], 1), round(e['a'][1], 1)]
        frames[e['fid']] = f if e['q'] == 1 else f + [round(e['q'], 4)]
        if 'ridge' in e:
            m = isl[e['name']] = {'nom': ISL_NOM, 'z': 1, 'full': 1, 'ridge': e['ridge'], 'a': [round(v / S, 1) for v in e['a']], 'cv': [round(w / S), round(h / S)]}
            if 'walk' in e:
                m['walk'] = e['walk']
    Z.dump(os.path.join(OUT, 'b4.json'), {'scale': S, 'pages': names, 'frames': frames, 'isl': isl, 'full': full, 'lm': lm}, separators=(',', ':'))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
