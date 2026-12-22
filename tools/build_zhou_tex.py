#!/usr/bin/env python3
"""把 forks/zhou/tex 的新云图（白底整图）接进游戏。

输入 forks/zhou/tex/tex_cloud_0{1..4}@1x.png（白云）和 tex_cloud_storm_0{1,2}@1x.png（雷暴云）。
白云画在白底上，亮面和白底几乎一个颜色，所以不能「见白就抠」：先拿明显比白底暗的像素定出云的轮廓，
把轮廓里面的亮面补回来，边上再按深浅羽化，最后把边缘混进去的白底颜色去掉（不然乌云会带一圈白边）。

输出：
  sc/zhou/tex/<名字>.webp   透明底，画布 690×360（旧云 460×240 的 1.5 倍，长宽比一样，游戏里的摆法不用改）
  sc/zhou/tex.json          {'clouds': [...], 'storm': [...]}
然后重跑 tools/build_assets.py。地址加 ?oldart 还是旧云。

用法：
  python tools/build_zhou_tex.py                打包
  python tools/build_zhou_tex.py --preview 目录  只出检查用的总览图
"""
import argparse, os, re, subprocess, sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_zhou as Z

ROOT = Z.ROOT
SRC = os.path.join(ROOT, 'forks', 'zhou', 'tex')
OUT = os.path.join(Z.OUT, 'tex')
CV = (690, 360)
FILL = 0.96         # 云占画布的比例（留一点边，羽化不会被裁掉）


def blur(mask, r):
    im = Image.fromarray((np.clip(mask, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im).astype(np.float32) / 255


def cut(path, storm):
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = rgb.shape
    edge = np.zeros((h, w), bool)
    edge[:3] = edge[-3:] = True
    edge[:, :3] = edge[:, -3:] = True
    bg = np.median(rgb[edge], 0)
    dark = (bg[None, None, :] - rgb).max(2)             # 比白底暗多少
    sure = Z.dilate(Z.erode(dark > 4, 3), 3)            # 明显是云的地方（去掉白底上的噪点）
    # 亮面：白云受光的那一面和白底几乎一个颜色，光看颜色分不出来，只能靠形状补。
    # 先把轮廓「闭」一下（用模糊做，补出来的边是圆的），补上的地方只认下方和左边都有云的 —— 光从右上来，
    # 亮面都在各团云的右上沿；底下凹进去的缺口不补。然后把四边走不到的洞都填上。乌云没有亮面，不用补
    body = sure
    if not storm:
        grow = blur(sure, 9) > 0.06
        closed = blur(grow, 9) > 0.94
        below = np.maximum.accumulate(sure[::-1], 0)[::-1]
        left = np.maximum.accumulate(sure, 1)
        body = sure | (closed & below & left)
    body = ~Z.flood(edge, ~body)
    # 羽化。白云：轮廓往里收一点再模糊，外面一小圈里比白底略暗的云丝按深浅给透明度。
    # 乌云：边上那一圈的深浅就是它盖住白底的多少，透明度直接按「有多暗」算，只有靠里的地方才算实心 —— 不然会带一圈白边
    near = Z.dilate(body, 21)
    if storm:
        ref = float(np.median(dark[body]))
        wisp = np.clip((dark - 2) / (0.78 * ref), 0, 1) * near
        core = blur(Z.erode(body, 17), 5)
    else:
        wisp = np.clip((dark - 3) / 9.0, 0, 1) * near
        core = np.clip(blur(Z.erode(body, 3), 2.4) * 1.5 - 0.15, 0, 1)
    alpha = np.maximum(core, wisp)
    alpha[~near] = 0
    # 去白底：看到的颜色 = 云的颜色 × 透明度 + 白底 × (1 − 透明度)
    a = np.clip(alpha, 0.04, 1)[..., None]
    col = np.clip((rgb - (1 - a) * bg[None, None, :]) / a, 0, 255)
    col = np.where(alpha[..., None] >= 0.98, rgb, col)
    out = np.dstack([col, alpha * 255]).round().astype(np.uint8)
    ys, xs = np.where(alpha > 0.03)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    return Image.fromarray(out, 'RGBA').crop((x0, y0, x1, y1))


def process(fn, storm):
    c = cut(os.path.join(SRC, fn), storm)
    k = min(CV[0] * FILL / c.size[0], CV[1] * FILL / c.size[1])
    c = Z.resize(c, (round(c.size[0] * k), round(c.size[1] * k)))
    cv = Image.new('RGBA', CV, (0, 0, 0, 0))
    cv.alpha_composite(c, ((CV[0] - c.size[0]) // 2, (CV[1] - c.size[1]) // 2))
    return cv


def main():
    ap = argparse.ArgumentParser(description='把 forks/zhou/tex 的新云图接进游戏')
    ap.add_argument('--preview', help='只出检查用的总览图到这个目录，不改游戏文件')
    a = ap.parse_args()

    items = []
    for fn in sorted(os.listdir(SRC)):
        m = re.match(r'^(tex_cloud_(storm_)?\d\d)(@1x)?\.png$', fn)
        if not m:
            if fn.lower().endswith('.png'):
                print('不认识的文件名，跳过：', fn)
            continue
        items.append((m.group(1), bool(m.group(2)), process(fn, bool(m.group(2)))))
        print(m.group(1), flush=True)
    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        sh = Image.new('RGBA', (CV[0] * 3, CV[1] * len(items)), (0, 0, 0, 255))
        for i, (name, storm, im) in enumerate(items):
            for j, bg in enumerate(((70, 150, 190, 255), (20, 60, 110, 255), (16, 14, 40, 255))):   # 白天的海、深海、夜里
                cell = Image.new('RGBA', CV, bg)
                cell.alpha_composite(im)
                sh.paste(cell, (j * CV[0], i * CV[1]))
        fn = os.path.join(a.preview, 'clouds_cut.jpg')
        sh.convert('RGB').save(fn, quality=88)
        print('总览图 →', fn)
        return

    os.makedirs(OUT, exist_ok=True)
    idx = {'clouds': [], 'storm': []}
    for name, storm, im in items:
        rel = 'sc/zhou/tex/%s.webp' % name
        im.save(os.path.join(ROOT, rel), 'WEBP', quality=90, method=6)
        idx['storm' if storm else 'clouds'].append(rel)
        print('%s  %.0f KB' % (rel, os.path.getsize(os.path.join(ROOT, rel)) / 1024))
    Z.dump(os.path.join(Z.OUT, 'tex.json'), idx, separators=(',', ':'))
    print('云 %d 张、雷暴云 %d 张 → sc/zhou/tex.json' % (len(idx['clouds']), len(idx['storm'])))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
