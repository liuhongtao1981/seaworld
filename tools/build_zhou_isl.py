#!/usr/bin/env python3
"""把 forks/zhou/isl 的新海岛图（硬写实风格的岛体 + 岛上装饰）接进游戏。

输入 forks/zhou/isl/*.png（白底整图，文件名和旧素材的帧名一一对应）：
  isl_base_{s,m,l}_0{1,2,3}_base    带沙滩的岛体：01 青草、02 半枯、03 荒石
  isl_base_{s,m,l}_0{1,2,3}_grass   不带沙滩的岛体（和 _base 不是同一张图的两层，对不上，所以当成另一款岛体用）
  isl_deco_{flower,fruit,hut,rock,ruin,stump}_0N[_base]

输出：
  sc/zhou/atlas/isl@2x.webp   图集
  sc/zhou/isl.json            帧表（帧名 = zi_ + 原帧名）+ 岛体、草屋的元数据
然后重跑 tools/build_assets.py。运行时（js/assets.js）用 zi_ 帧顶掉同名的旧帧；地址加 ?oldart 还是旧图。
树（圆冠树、杉树、椰子树）这批图里没有，继续用旧图。

用法：
  python tools/build_zhou_isl.py                打包
  python tools/build_zhou_isl.py --preview 目录  只出检查用的总览图
"""
import argparse, os, re, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_zhou as Z

ROOT = Z.ROOT
SRC = os.path.join(ROOT, 'forks', 'zhou', 'isl')
OUT = Z.OUT
S = Z.SCALE

# 岛体：名义直径（格）、带沙滩 / 不带沙滩两款在图集里的宽度（@2x 像素）。
# 带沙滩的和旧图一样宽；不带沙滩的只窄一点点：再窄，PixiJS 水面着色器按圆形画的那圈岸边白沫就露出来太多。
# 小岛在游戏里要放大到半径 3 格以上才用得上，所以按 1.3 倍的分辨率存（名义直径跟着乘 1.3，画出来一样大）
BODY = {'s': (5.2, 632, 600), 'm': (6, 724, 688), 'l': (9, 1088, 1034)}
# 装饰：按宽（w）或高（h）定大小（@2x 像素）；foot = 落脚点在底边往上多少（占高度的比例）；iso = 底座是菱形，落脚点取菱形中心
DECO = {
    'flower': {'h': 50, 'foot': 0.05},
    'fruit': {'h': 100, 'foot': 0.03},
    'hut': {'w': 100, 'foot': 0.2},
    'rock': {'w': 60, 'max': 64, 'foot': 0.16},
    'ruin': {'w': 96, 'iso': 1},
    'stump': {'w': 38, 'foot': 0.2},
}
# 草屋夜里的窗光（门洞的位置，占原图宽高的比例）
HUT_LIGHT = {'isl_deco_hut_01': [0.365, 0.60], 'isl_deco_hut_02': [0.346, 0.646]}
# 个别图的抠图参数
CFG = {
    'isl_deco_flower_04': {'white_petals': 1},      # 白雏菊：花瓣和白底一个颜色，不能见白就抠
}


def matte_soft(rgb, cfg):
    """装饰件用的抠图：枝叶之间全是白底的小缝，四边连通的办法钻不进去，所以近白、没颜色的像素一律算背景，
    边上按离白底有多远变淡。白花另算：只抠和四边连着的那一片"""
    a = rgb.astype(np.int16)
    mn, mx = a.min(2), a.max(2)
    sat = mx - mn
    h, w = mn.shape
    edge = np.zeros((h, w), bool)
    edge[:2] = edge[-2:] = True
    edge[:, :2] = edge[:, -2:] = True
    bgp = float(np.median(mn[edge]))
    lo, hi = bgp - cfg.get('ramp', 34), bgp - cfg.get('tol', 8)
    smax = cfg.get('sat', 16)
    alpha = np.clip((hi - mn) / float(hi - lo), 0, 1).astype(np.float32)
    alpha[sat > smax] = 1
    if cfg.get('white_petals'):
        cand = (mn >= hi) & (sat <= smax)
        bg = Z.flood(edge, cand)
        bg = Z.dilate(bg) & (mn >= lo) & (sat <= smax)
        alpha = np.where(bg, alpha, 1).astype(np.float32)
    # 零星的浅色噪点：不挨着任何实心像素的去掉
    solid = Z.dilate(alpha > 0.9, 5)
    alpha[~solid] = 0
    return (alpha * 255 + 0.5).astype(np.uint8)


def cut(path, body, cfg):
    im = Image.open(path).convert('RGB')
    rgb = np.asarray(im)
    if body:
        c = {'front_fill': False, 'shadow': 0, 'soft': 3, 'soft_tol': 18}
        c.update(cfg)
        al = Z.matte(rgb, c)
    else:
        al = matte_soft(rgb, cfg)
    ys, xs = np.where(al > 20)
    if not len(xs):
        sys.exit('抠完白底什么都不剩：' + path)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    out = np.dstack([rgb, al])[y0:y1, x0:x1]
    return Image.fromarray(out, 'RGBA'), (x0, y0, x1, y1), im.size


def defringe(im, px=1):
    """缩小之后边上还带一点白底的颜色：把半透明像素的颜色换成旁边实心像素的"""
    a = np.asarray(im).copy()
    al = a[..., 3]
    solid = al > 200
    if not solid.any():
        return im
    rgb = a[..., :3].astype(np.float32)
    acc = np.zeros_like(rgb); cnt = np.zeros(al.shape, np.float32)
    for dy in range(-px - 1, px + 2):
        for dx in range(-px - 1, px + 2):
            sh = np.roll(np.roll(solid, dy, 0), dx, 1)
            acc += np.roll(np.roll(rgb, dy, 0), dx, 1) * sh[..., None]
            cnt += sh
    m = (al > 0) & ~solid & (cnt > 0)
    rgb[m] = acc[m] / cnt[m][:, None]
    a[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return Image.fromarray(a, 'RGBA')


def process(fid, fn):
    """→ {fid, spr（@2x 图）, a（锚点，@2x 像素）, box, src}"""
    cfg = CFG.get(fid, {})
    mb = re.match(r'^isl_base_(s|m|l)_(\d\d)_(base|grass)$', fid)
    md = re.match(r'^isl_deco_([a-z]+)_(\d\d)(_base)?$', fid)
    c, box, src = cut(os.path.join(SRC, fn), bool(mb), cfg)
    cw, ch = c.size
    e = {'fid': fid, 'box': box, 'src': src}
    if mb:
        nom, wb, wg = BODY[mb.group(1)]
        k = (wb if mb.group(3) == 'base' else wg) / cw
        spr = Z.resize(c, (round(cw * k), round(ch * k)))
        # 落脚点：轮廓正中，往下一点（岛是三层台地，上沿比地面高）
        e.update(spr=spr, a=[spr.size[0] / 2, spr.size[1] * 0.522], body=mb.group(1), nom=nom)
    elif md and md.group(1) in DECO:
        d = DECO[md.group(1)]
        k = d['w'] / cw if 'w' in d else d['h'] / ch
        if 'max' in d:
            k = min(k, d['max'] / max(cw, ch))
        spr = defringe(Z.resize(c, (max(1, round(cw * k)), max(1, round(ch * k)))))
        sw, sh = spr.size
        ay = sh - sw / 4 * 0.92 if d.get('iso') else sh * (1 - d['foot'])
        e.update(spr=spr, a=[sw / 2, ay], deco=md.group(1), k=k)
    else:
        return None
    return e


def sheet(entries, outdir):
    """检查用的总览图：岛体摆在海水色上（缩到一半），装饰件摆在草地色上（放大两倍），十字是落脚点"""
    from PIL import ImageDraw
    os.makedirs(outdir, exist_ok=True)
    names = []
    bodies = [e for e in entries if 'body' in e]
    decos = [e for e in entries if 'deco' in e]
    for tag, es, zoom, bg, cols in (('body', bodies, 0.5, (22, 70, 96, 255), 4), ('deco', decos, 3, (96, 132, 74, 255), 6)):
        if not es:
            continue
        cw = int(max(e['spr'].size[0] for e in es) * zoom) + 16
        ch = int(max(e['spr'].size[1] for e in es) * zoom) + 28
        rows = (len(es) + cols - 1) // cols
        sh = Image.new('RGBA', (cw * cols, ch * rows), bg)
        dr = ImageDraw.Draw(sh)
        for i, e in enumerate(es):
            im = e['spr']
            im = im.resize((max(1, round(im.size[0] * zoom)), max(1, round(im.size[1] * zoom))), Image.LANCZOS if zoom < 1 else Image.NEAREST)
            x, y = (i % cols) * cw + (cw - im.size[0]) // 2, (i // cols) * ch + 6
            sh.alpha_composite(im, (x, y))
            ax, ay = x + e['a'][0] * zoom, y + e['a'][1] * zoom
            dr.line([ax - 5, ay, ax + 5, ay], fill=(255, 0, 255, 255)); dr.line([ax, ay - 5, ax, ay + 5], fill=(255, 0, 255, 255))
            for lx, ly in e.get('lights', []):
                dr.ellipse([x + lx * zoom - 3, y + ly * zoom - 3, x + lx * zoom + 3, y + ly * zoom + 3], outline=(255, 255, 0, 255))
            dr.text(((i % cols) * cw + 4, (i // cols) * ch + ch - 14), '%s %dx%d' % (e['fid'][4:], e['spr'].size[0], e['spr'].size[1]), fill=(255, 255, 255, 255))
        fn = os.path.join(outdir, 'isl_%s.png' % tag)
        sh.convert('RGB').save(fn)
        names.append(fn)
    return names


def main():
    ap = argparse.ArgumentParser(description='把 forks/zhou/isl 的新海岛图接进游戏')
    ap.add_argument('--preview', help='只出检查用的总览图到这个目录，不改游戏文件')
    ap.add_argument('keys', nargs='*', help='只处理帧名里带这些字样的图（配合 --preview）')
    a = ap.parse_args()

    entries = []
    for fn in sorted(os.listdir(SRC)):
        if not fn.lower().endswith('.png'):
            continue
        fid = fn[:-4]
        if a.keys and not any(k in fid for k in a.keys):
            continue
        e = process(fid, fn)
        if not e:
            print('不认识的文件名，跳过：', fn)
            continue
        hk = re.sub(r'_base$', '', fid)
        if hk in HUT_LIGHT:                                # 原图里的比例 → 图上的 @2x 像素
            fx, fy = HUT_LIGHT[hk]
            x0, y0 = e['box'][0], e['box'][1]
            e['lights'] = [[(fx * e['src'][0] - x0) * e['k'], (fy * e['src'][1] - y0) * e['k']]]
        entries.append(e)
        print('%-26s %4d×%-4d' % (fid, e['spr'].size[0], e['spr'].size[1]), flush=True)
    if a.preview:
        for fn in sheet(entries, a.preview):
            print('总览图 →', fn)
        return

    pages, pos = Z.pack([('zi_' + e['fid'], e['spr']) for e in entries])
    os.makedirs(os.path.join(OUT, 'atlas'), exist_ok=True)
    names = []
    for i, pg in enumerate(pages):
        rel = 'sc/zhou/atlas/isl%s@%dx.webp' % ('' if i == 0 else '_%02d' % (i + 1), S)
        pg.save(os.path.join(ROOT, rel), 'WEBP', quality=92, method=6, exact=True)
        names.append(rel)
        print('图集 %s  %d×%d  %.0f KB' % (rel, pg.size[0], pg.size[1], os.path.getsize(os.path.join(ROOT, rel)) / 1024))
    frames, isl, misc = {}, {}, {}
    for e in entries:
        pi, x, y = pos['zi_' + e['fid']]
        w, h = e['spr'].size
        frames['zi_' + e['fid']] = [pi, x, y, w, h, 0, 0, round(e['a'][0], 1), round(e['a'][1], 1)]
        if 'body' in e:
            name = re.sub(r'_(base|grass)$', '', e['fid'])
            m = isl.setdefault(name, {'nom': e['nom'], 'z': 1})
            if e['fid'].endswith('_base'):
                m['a'] = [round(e['a'][0] / S, 1), round(e['a'][1] / S, 1)]
                m['cv'] = [round(w / S), round(h / S)]
        elif 'lights' in e:
            name = re.sub(r'_base$', '', e['fid'])
            misc[name] = {'a': [round(e['a'][0] / S, 1), round(e['a'][1] / S, 1)],
                          'lights': [{'x': round(lx / S, 1), 'y': round(ly / S, 1), 'r': 9, 'c': '#ffcf80', 'n': 1} for lx, ly in e['lights']]}
    Z.dump(os.path.join(OUT, 'isl.json'), {'scale': S, 'pages': names, 'frames': frames, 'isl': isl, 'misc': misc}, separators=(',', ':'))
    print('海岛素材 %d 帧 → sc/zhou/isl.json' % len(frames))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
