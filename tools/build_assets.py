# -*- coding: utf-8 -*-
"""把 sc/ 里的图集索引与元数据打包成 js/assets_data.js。

为什么需要：双击 index.html（file://）时浏览器不允许 fetch 本地 JSON，
所以把游戏运行时要用的索引写成一个普通的 <script>。图片本身仍然直接从 sc/ 读取。

顺带把开局要下载的图集瘦身（需要 Pillow；png 是原件，不动）：
  sc/atlas/world@2x.webp、actor@2x.webp   同名 png 转成 WebP，坐标不变
  sc/atlas/scaf@2x.webp                   施工脚手架，从旧建筑图集里单独拼出来
旧建筑图集 build@2x.png 只有地址加 ?oldart 时才用得到，记在 old 里，平时不下载。

用法：python tools/build_assets.py   （素材更新后重新运行一次）
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SC = os.path.join(ROOT, 'sc')
SCALE = 2  # 运行时使用 @2x 图集
PAGES = ['world@2x', 'build@2x', 'actor@2x']
OLD = 'build@2x'            # 旧建筑图：有新图时平时不下载
HULL_N = 64                 # 岛的轮廓分多少个方向
SCAF = 'bld_construct_'     # 旧建筑图集里，新图还在用的只有这几帧（施工脚手架）


def slim(frames, pages):
    """转 WebP、把脚手架挪到单独的一页；返回平时不用下载的页号"""
    from PIL import Image
    at = os.path.join(SC, 'atlas')
    for i, p in enumerate(PAGES):
        if p == OLD:
            continue
        src, dst = os.path.join(at, p + '.png'), os.path.join(at, p + '.webp')
        if not os.path.isfile(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
            Image.open(src).convert('RGBA').save(dst, 'WEBP', quality=90, method=6)
        pages[i] = 'sc/atlas/%s.webp' % p
    o = PAGES.index(OLD)
    ids = sorted(k for k in frames if k.startswith(SCAF) and frames[k][0] == o)
    pad, big = 2, Image.open(os.path.join(at, OLD + '.png')).convert('RGBA')
    page = Image.new('RGBA', (sum(frames[k][3] + pad for k in ids) + pad, max(frames[k][4] for k in ids) + pad * 2))
    x = pad
    for k in ids:
        f = frames[k]
        page.paste(big.crop((f[1], f[2], f[1] + f[3], f[2] + f[4])), (x, pad))
        frames[k] = [len(pages), x, pad] + f[3:]
        x += f[3] + pad
    page.save(os.path.join(at, 'scaf@2x.webp'), 'WEBP', quality=92, method=6)
    pages.append('sc/atlas/scaf@2x.webp')
    return [o]


def load(rel):
    with open(os.path.join(SC, rel), encoding='utf-8') as f:
        return json.load(f)


def hulls(frames, pages, isl):
    """岛体图的轮廓，给碰撞用（js/collide.js）：从落脚点往 HULL_N 个方向看，图最远伸到哪里。
    方向和距离都是海面上的（格），按岛的半径 = 1 存；和 js/render_art.js 的 artIsland 用同一个缩放"""
    import numpy as np
    from PIL import Image
    cache = {}
    for name, m in isl.items():
        sc = 2 / m['nom'] * 0.96
        m['hull'] = {}
        for v in ('base', 'grass'):
            f = frames.get('zi_%s_%s' % (name, v))
            if not f:
                continue
            if f[0] not in cache:
                cache[f[0]] = np.asarray(Image.open(os.path.join(ROOT, pages[f[0]])).convert('RGBA'))[..., 3]
            al = cache[f[0]][f[2]:f[2] + f[4], f[1]:f[1] + f[3]]
            ys, xs = np.nonzero(al > 128)
            u = (xs + 0.5 + f[5] - f[7]) / SCALE * sc / 32    # 屏幕 → 海面：x - y
            dy = ys + 0.5 + f[6] - f[8]
            if 'ridge' in m:                                  # 整座岛的图：后面高出海面的山脊压到山脚
                r0, rk = m['ridge']
                dy = np.where(dy < r0, r0 + (dy - r0) * rk, dy)
            w = dy / SCALE * sc / 16                          # x + y
            gx, gy = (u + w) / 2, (w - u) / 2
            d = np.hypot(gx, gy)
            i = np.round(np.arctan2(gy, gx) / (2 * np.pi) * HULL_N).astype(int) % HULL_N
            h = np.zeros(HULL_N)
            np.maximum.at(h, i, d)
            m['hull'][v] = [round(float(x), 3) for x in h]


def r2(v):
    return round(v, 2)


def lights(arr):
    out = []
    for l in arr or []:
        o = {'x': r2(l['x']), 'y': r2(l['y']), 'r': l['r'], 'c': l['color']}
        if l.get('night'): o['n'] = 1
        if l.get('fx'): o['fx'] = l['fx']; o['sp'] = l.get('speed', 2)
        out.append(o)
    return out


def main():
    frames = {}
    for pi, page in enumerate(PAGES):
        a = load('atlas/%s.json' % page)
        for fid, f in a['frames'].items():
            fr, ss, src, an = f['frame'], f['spriteSourceSize'], f['sourceSize'], f.get('anchor', {'x': 0.5, 'y': 0.5})
            if f.get('rotated'):
                sys.exit('不支持旋转帧: ' + fid)
            # [页, x, y, w, h, 裁剪偏移x, y, 锚点x, y]（均为图集像素）
            frames[fid] = [pi, fr['x'], fr['y'], fr['w'], fr['h'], ss['x'], ss['y'], r2(an['x'] * src['w']), r2(an['y'] * src['h'])]

    # 新建筑图（tools/build_zhou.py 打出来的 sc/zhou/）：图集页接在后面，帧并进来；
    # 建筑元数据单放一份 bldZ，游戏启动时盖到 bld 上（地址加 ?oldart 就不盖，继续用旧图）
    pages = ['sc/atlas/%s.png' % p for p in PAGES]
    bld_z, art_z = {}, []
    zpath = os.path.join(SC, 'zhou', 'index.json')
    if os.path.isfile(zpath):
        z = load('zhou/index.json')
        if z['scale'] != SCALE:
            sys.exit('sc/zhou 的分辨率和 @%dx 不一致' % SCALE)
        off = len(pages)
        pages += z['pages']
        for fid, f in z['frames'].items():
            frames[fid] = [f[0] + off] + f[1:]
        bld_z, art_z = z['bld'], z.get('art', [])
    # 新海岛图（tools/build_zhou_isl.py）：帧名是 zi_ + 旧帧名，游戏启动时顶掉同名的旧帧（?oldart 不顶）
    isl_z = None
    ipath = os.path.join(SC, 'zhou', 'isl.json')
    if os.path.isfile(ipath):
        z = load('zhou/isl.json')
        if z['scale'] != SCALE:
            sys.exit('sc/zhou/isl.json 的分辨率和 @%dx 不一致' % SCALE)
        off = len(pages)
        pages += z['pages']
        for fid, f in z['frames'].items():
            frames[fid] = [f[0] + off] + f[1:]
        isl_z = {'isl': z['isl'], 'misc': z.get('misc', {})}
    # 新船只图（tools/build_zhou_ship.py）：帧名是 zs_ + 旧帧名，做法同上
    ship_z = None
    spath = os.path.join(SC, 'zhou', 'ship.json')
    if os.path.isfile(spath):
        z = load('zhou/ship.json')
        if z['scale'] != SCALE:
            sys.exit('sc/zhou/ship.json 的分辨率和 @%dx 不一致' % SCALE)
        off = len(pages)
        pages += z['pages']
        for fid, f in z['frames'].items():
            frames[fid] = [f[0] + off] + f[1:]
        ship_z = z['ship']
    # 第三批新图：浮台、人物、漂浮物、树（tools/build_zhou_npc.py），帧名是 zn_ + 旧帧名；anims 是换图之后的动画表
    npc_z = None
    npath = os.path.join(SC, 'zhou', 'npc.json')
    if os.path.isfile(npath):
        z = load('zhou/npc.json')
        if z['scale'] != SCALE:
            sys.exit('sc/zhou/npc.json 的分辨率和 @%dx 不一致' % SCALE)
        off = len(pages)
        pages += z['pages']
        for fid, f in z['frames'].items():
            frames[fid] = [f[0] + off] + f[1:]
        npc_z = {'anims': z['anims'], 'tips': z['tips']}

    # 第四批：主遗迹（zl_…）和整座画好的海岛（tools/build_zhou4.py）。full：每种岛有哪几张；lm：主遗迹画出来多高
    b4 = None
    if isl_z and os.path.isfile(os.path.join(SC, 'zhou', 'b4.json')):
        b4 = load('zhou/b4.json')
        off = len(pages)
        pages += b4['pages']
        for fid, f in b4['frames'].items():
            frames[fid] = [f[0] + off] + f[1:]
        isl_z['isl'].update(b4['isl'])

    old = slim(frames, pages) if bld_z else []

    bld, ship, isl, misc = {}, {}, {}, {}
    for fn in sorted(os.listdir(os.path.join(SC, 'meta'))):
        if not fn.endswith('.json'): continue
        name = fn[:-5]
        if name in ('animations', 'variants', 'counts', 'imagegen_prompts'): continue
        m = load('meta/' + fn)
        if name.startswith('bld_'):
            if 'base' not in m: continue  # 只是指向 _r0 / _r1 的索引文件
            parts = []
            for p in m.get('parts', []):
                q = {'id': p['id'], 'px': [r2(v) for v in p.get('pivot', [0, 0])]}
                if 'frame' in p: q['f'] = p['frame']
                if 'directions' in p: q['dirs'] = p['directions']
                if 'axis' in p: q['axis'] = p['axis']
                parts.append(q)
            layers = [l for l in m.get('layers', []) if l.startswith('emis') and not re.search(r'_\d\d$', l)]
            bld[name[4:]] = {'base': m['base'], 'fp': m['footprint'], 'a': m['anchor'], 'cv': m['canvas'], 'h': m.get('height', 0),
                             'lights': lights(m.get('lights')), 'smoke': [{'x': r2(s['x']), 'y': r2(s['y']), 's': s.get('scale', 1)} for s in m.get('smoke', [])],
                             'parts': parts, 'emis': layers, 'anims': m.get('animations', {})}
        elif name.startswith('ship_'):
            dirs = {}
            for dk, d in m['directions'].items():
                dirs[dk] = {'lights': lights(d.get('lights')), 'parts': [{'f': p['frame'], 'add': 1 if p.get('mix') == 'add' else 0} for p in d.get('parts', [])], 'anim': d.get('animation')}
            ship[name[5:]] = {'a': m['anchor'], 'cv': m['canvas'], 'dirs': dirs}
        elif name.startswith('isl_base_'):
            isl[name] = {'a': m['anchor'], 'cv': m['canvas'], 'nom': m['nominal_diameter_cells'], 'grass': m.get('grass_layer'), 'tints': m.get('tints', {})}
        else:
            o = {'a': m.get('anchor')}
            if m.get('lights'): o['lights'] = lights(m['lights'])
            misc[name] = o

    anims = {k: {'f': v['frames'], 'fps': v.get('fps', 12), 'loop': 1 if v.get('loop', True) else 0} for k, v in load('meta/animations.json').items()}
    # sc/art 里现有的整幅插画：过场动画、星区远景这些「有图就用」的插画位靠这张表知道有没有图
    art = sorted(fn[:-5] for fn in os.listdir(os.path.join(SC, 'art')) if fn.endswith('.webp'))
    data = {'scale': SCALE, 'pages': pages, 'old': old, 'frames': frames, 'bld': bld, 'bldZ': bld_z, 'artZ': art_z, 'ship': ship, 'isl': isl, 'misc': misc, 'anims': anims, 'art': art}
    if isl_z:
        hulls(frames, pages, isl_z['isl'])
        data['islZ'] = isl_z
        if b4:
            isl_z['full'], isl_z['lm'] = b4['full'], b4['lm']
    if ship_z:
        data['shipZ'] = ship_z
    if npc_z:
        data['npcZ'] = npc_z
    # 新云（tools/build_zhou_tex.py）：{'clouds': [四张白云], 'storm': [雷暴云]}，游戏启动时按这张表去读图
    tpath = os.path.join(SC, 'zhou', 'tex.json')
    if os.path.isfile(tpath):
        data['texZ'] = load('zhou/tex.json')
    out = os.path.join(ROOT, 'js', 'assets_data.js')
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// 由 tools/build_assets.py 根据 sc/ 自动生成，请勿手改。\n')
        f.write('window.ASSET_DATA = ')
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print('frames %d, buildings %d (+%d new), ships %d, islands %d, anims %d -> %s (%.0f KB)' % (len(frames), len(bld), len(bld_z), len(ship), len(isl), len(anims), out, os.path.getsize(out) / 1024))


if __name__ == '__main__':
    main()
