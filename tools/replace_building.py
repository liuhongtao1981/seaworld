# -*- coding: utf-8 -*-
"""用一张新图替换游戏里某座建筑的画面（写回 @2x 图集里原来的位置）。

用法：python tools/replace_building.py 建筑键 新图.png [--white 236] [--glow x0,y0,x1,y1] [--preview 预览.png]
  例：python tools/replace_building.py workbench 新工作台.png --glow 236,232,274,272

做的事：
  1. 抠掉新图四周的白底（从图片边缘连通的近白色都算背景），裁到物体本身。
  2. 等比缩小到原来那张底图占的范围里，底边居中对齐 —— 画布、锚点、占地都不变，所以不用改游戏代码。
  3. 写回 sc/atlas/build@2x.png 里原来那一帧的位置，更新 build@2x.json。
  4. 发光层（emis_*）：给了 --glow（新图上的一块矩形，比如炉火）就用那一块做新的发光层，否则清空。
  5. 更新界面里的建筑缩略图 sc/ui/icons/ico_bld_<键>.png。
完成后再运行：python tools/build_assets.py && python tools/build_sc_html.py

限制：新图要是 8 位 RGBA 的 PNG、等距视角、白底；只支持一个朝向的建筑（没有 _r0 / _r1 的）。
      只改游戏在用的 @2x 图集，@1x / @4x 图集和 sc/src 里的分层母版不动。
只用 Python 标准库。
"""
import argparse, json, math, os, struct, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_sc_html import ROOT, SC, png_read, png_write  # noqa: E402

PAGE = 'build@2x'


def png_write_small(path, w, h, rows):
    """大图用：整张图分别试「不过滤 / 减左边 / 减上边」三种预处理，取压出来最小的"""
    def chunk(typ, body):
        return struct.pack('>I', len(body)) + typ + body + struct.pack('>I', zlib.crc32(typ + body) & 0xffffffff)
    stride, zero = w * 4, bytes(4)
    cands = [b''.join(b'\x00' + bytes(r) for r in rows),
             b''.join(b'\x01' + bytes((a - b) & 255 for a, b in zip(r, zero + bytes(r[:stride - 4]))) for r in rows)]
    up, prev = [], bytes(stride)
    for r in rows:
        up.append(b'\x02' + bytes((a - b) & 255 for a, b in zip(r, prev)))
        prev = r
    cands.append(b''.join(up))
    best = min((zlib.compress(c, 9) for c in cands), key=len)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', best) + chunk(b'IEND', b''))


def cutout(w, h, rows, T):
    """返回背景掩码（1 = 背景）：从四边连通的近白色，再向物体里多吃 1 像素，去掉和白底混色的毛边"""
    bg = bytearray(w * h)
    stack = [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= w or y >= h or bg[y * w + x]:
            continue
        i = x * 4
        r = rows[y]
        if r[i] < T or r[i + 1] < T or r[i + 2] < T:
            continue
        bg[y * w + x] = 1
        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    out = bytearray(bg)
    for y in range(h):
        for x in range(w):
            p = y * w + x
            if not bg[p] and ((x > 0 and bg[p - 1]) or (x < w - 1 and bg[p + 1]) or (y > 0 and bg[p - w]) or (y < h - 1 and bg[p + w])):
                out[p] = 1
    return out


def bbox(w, h, bg):
    xs = [x for x in range(w) if any(not bg[y * w + x] for y in range(h))]
    ys = [y for y in range(h) if any(not bg[y * w + x] for x in range(w))]
    if not xs:
        sys.exit('抠完白底后什么都不剩，检查 --white 的值')
    return xs[0], ys[0], xs[-1] + 1, ys[-1] + 1


def shrink(rows, bg, w, box, dw, dh):
    """按面积平均缩小（带透明度的预乘平均），返回 dh 行 RGBA"""
    x0, y0, x1, y1 = box

    def spans(n, f, off):
        res = []
        for i in range(n):
            a, b, lst = i * f, (i + 1) * f, []
            j = int(a)
            while j < b - 1e-9:
                lst.append((off + j, min(b, j + 1) - max(a, j)))
                j += 1
            res.append(lst)
        return res
    xs, ys, out = spans(dw, (x1 - x0) / dw, x0), spans(dh, (y1 - y0) / dh, y0), []
    for ly in ys:
        row = bytearray(dw * 4)
        for dx, lx in enumerate(xs):
            r = g = b = a = tot = 0.0
            for sy, wy in ly:
                src, m = rows[sy], sy * w
                for sx, wx in lx:
                    k = wy * wx
                    tot += k
                    if not bg[m + sx]:
                        i = sx * 4
                        r += src[i] * k; g += src[i + 1] * k; b += src[i + 2] * k; a += k
            if a > 0:
                row[dx * 4:dx * 4 + 4] = bytes((round(r / a), round(g / a), round(b / a), round(a / tot * 255)))
        out.append(row)
    return out


def glow_layer(spr, sw, sh, rect, maxw, maxh):
    """从缩好的图里取 rect 这一块的亮暖色做发光层，外加一圈柔光。返回 (x, y, w, h, 行) —— 坐标相对缩好的图"""
    gx0, gy0, gx1, gy1 = rect
    R = 3
    x0, y0, x1, y1 = max(0, gx0 - R), max(0, gy0 - R), min(sw, gx1 + R), min(sh, gy1 + R)
    if x1 - x0 > maxw:
        c = (gx0 + gx1) // 2; x0 = max(0, c - maxw // 2); x1 = x0 + maxw
    if y1 - y0 > maxh:
        c = (gy0 + gy1) // 2; y0 = max(0, c - maxh // 2); y1 = y0 + maxh
    core = {}
    for y in range(max(gy0, y0), min(gy1, y1)):
        for x in range(max(gx0, x0), min(gx1, x1)):
            r, g, b, a = spr[y][x * 4:x * 4 + 4]
            warm = (r - b) / 255.0          # 火光：红远大于蓝
            k = max(0.0, min(1.0, (warm - 0.35) / 0.3)) * max(0.0, min(1.0, (r - 150) / 70.0)) * a / 255.0
            if k > 0.02:
                core[(x, y)] = (r, g, b, k)
    rows = []
    for y in range(y0, y1):
        row = bytearray((x1 - x0) * 4)
        for x in range(x0, x1):
            r = g = b = k = 0.0
            for (cx, cy), (cr, cg, cb, ck) in core.items():
                d2 = (cx - x) ** 2 + (cy - y) ** 2
                if d2 <= (R + 1) ** 2:
                    wgt = ck * math.exp(-d2 / 3.0)
                    r += cr * wgt; g += cg * wgt; b += cb * wgt; k += wgt
            if k > 0:
                halo = min(1.0, k / 3.2) * 0.55
                al = max(core.get((x, y), (0, 0, 0, 0))[3] * 0.9, halo)
                if al > 0.02:
                    row[(x - x0) * 4:(x - x0) * 4 + 4] = bytes((round(r / k), round(g / k), round(b / k), round(al * 255)))
        rows.append(row)
    return x0, y0, x1 - x0, y1 - y0, rows


def compose(rows, w, h, bgcolor, scale=1):
    """预览用：叠到纯色底上并放大"""
    out = []
    for r in rows:
        row = bytearray()
        for x in range(w):
            a = r[x * 4 + 3] / 255.0
            px = bytes(round(r[x * 4 + c] * a + bgcolor[c] * (1 - a)) for c in range(3)) + b'\xff'
            row += px * scale
        out += [row] * scale
    return w * scale, h * scale, out


def dump_json(path, obj):
    with open(path, 'w', encoding='utf-8', newline='\r\n') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write('\n')


def main():
    ap = argparse.ArgumentParser(description='用一张新图替换某座建筑的画面')
    ap.add_argument('building'); ap.add_argument('image')
    ap.add_argument('--white', type=int, default=236, help='三个通道都不低于这个值才算白底')
    ap.add_argument('--glow', help='新图上发光的一块矩形 x0,y0,x1,y1（原图像素）')
    ap.add_argument('--preview', help='只生成预览图（深色底、放大 3 倍），不改游戏文件')
    a = ap.parse_args()

    jpath = os.path.join(SC, 'atlas', PAGE + '.json')
    with open(jpath, encoding='utf-8') as f:
        atlas = json.load(f)
    fid = 'bld_%s_base' % a.building
    if fid not in atlas['frames']:
        sys.exit('图集里没有 %s（有两个朝向的建筑暂不支持）' % fid)
    fr = atlas['frames'][fid]
    slot, ss = dict(fr['frame']), fr['spriteSourceSize']
    emis = [k for k in atlas['frames'] if k.startswith('bld_%s_emis_' % a.building)]

    w, h, rows = png_read(a.image)
    bg = cutout(w, h, rows, a.white)
    box = bbox(w, h, bg)
    bw, bh = box[2] - box[0], box[3] - box[1]
    s = min(slot['w'] / bw, slot['h'] / bh)
    dw, dh = max(1, round(bw * s)), max(1, round(bh * s))
    spr = shrink(rows, bg, w, box, dw, dh)
    offx, offy = (slot['w'] - dw) // 2, slot['h'] - dh  # 在原来那一帧的范围里：水平居中、贴底
    print('原图 %d×%d，物体 %d×%d，缩到 %d×%d（比例 %.3f），放在画布 (%d, %d)' % (w, h, bw, bh, dw, dh, s, ss['x'] + offx, ss['y'] + offy))

    glow = None
    if a.glow:
        g = [int(v) for v in a.glow.split(',')]
        rect = (int((g[0] - box[0]) * s), int((g[1] - box[1]) * s), math.ceil((g[2] - box[0]) * s), math.ceil((g[3] - box[1]) * s))
        if not emis:
            sys.exit('这座建筑没有发光层，不能用 --glow')
        es = atlas['frames'][emis[0]]['frame']
        glow = glow_layer(spr, dw, dh, rect, es['w'], es['h'])
        print('发光层 %d×%d，在缩好的图里 (%d, %d)' % (glow[2], glow[3], glow[0], glow[1]))

    if a.preview:
        cv = [bytearray(dw * 4) for _ in range(dh)]
        for y in range(dh):
            cv[y][:] = spr[y]
        if glow:  # 预览里把发光层按加色叠上去
            gx, gy, gw, gh, grows = glow
            for y in range(gh):
                for x in range(gw):
                    al = grows[y][x * 4 + 3] / 255.0
                    for c in range(3):
                        i = (gx + x) * 4 + c
                        cv[gy + y][i] = min(255, round(cv[gy + y][i] + grows[y][x * 4 + c] * al))
        png_write(a.preview, *compose(spr + cv, dw, dh * 2, (24, 34, 52), 3))
        print('预览（上：底图；下：叠了发光层）→', a.preview)
        return

    print('读取图集 %s ……' % PAGE, flush=True)
    ppath = os.path.join(SC, 'atlas', PAGE + '.png')
    W, H, page = png_read(ppath)

    def clear(f):
        for y in range(f['y'], f['y'] + f['h']):
            page[y][f['x'] * 4:(f['x'] + f['w']) * 4] = bytes(f['w'] * 4)

    def blit(px, py, bw_, src):
        for y, r in enumerate(src):
            page[py + y][px * 4:(px + bw_) * 4] = r

    clear(slot)
    blit(slot['x'] + offx, slot['y'] + offy, dw, spr)
    fr['frame'] = {'x': slot['x'] + offx, 'y': slot['y'] + offy, 'w': dw, 'h': dh}
    fr['spriteSourceSize'] = {'x': ss['x'] + offx, 'y': ss['y'] + offy, 'w': dw, 'h': dh}
    fr['trimmed'] = True
    for i, k in enumerate(emis):
        ef = atlas['frames'][k]
        clear(ef['frame'])
        if glow and i == 0:
            gx, gy, gw, gh, grows = glow
            blit(ef['frame']['x'], ef['frame']['y'], gw, grows)
            ef['frame'] = {'x': ef['frame']['x'], 'y': ef['frame']['y'], 'w': gw, 'h': gh}
            ef['spriteSourceSize'] = {'x': fr['spriteSourceSize']['x'] + gx, 'y': fr['spriteSourceSize']['y'] + gy, 'w': gw, 'h': gh}
    png_write_small(ppath, W, H, page)
    dump_json(jpath, atlas)
    print('已写回 sc/atlas/%s.png 和 .json' % PAGE)

    ico = os.path.join(SC, 'ui', 'icons', 'ico_bld_%s.png' % a.building)
    if os.path.isfile(ico):
        iw, ih, _ = png_read(ico)
        k = min((iw - 2) / bw, (ih - 2) / bh)
        tw, th = max(1, round(bw * k)), max(1, round(bh * k))
        small = shrink(rows, bg, w, box, tw, th)
        px, py = (iw - tw) // 2, (ih - th) // 2
        out = [bytearray(iw * 4) for _ in range(ih)]
        for y in range(th):
            out[py + y][px * 4:(px + tw) * 4] = small[y]
        png_write(ico, iw, ih, out)
        print('已更新缩略图 sc/ui/icons/ico_bld_%s.png（%d×%d）' % (a.building, iw, ih))
    print('接着运行：python tools/build_assets.py && python tools/build_sc_html.py')


if __name__ == '__main__':
    main()
