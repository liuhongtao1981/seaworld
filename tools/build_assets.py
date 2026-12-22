# -*- coding: utf-8 -*-
"""把 sc/ 里的图集索引与元数据打包成 js/assets_data.js。

为什么需要：双击 index.html（file://）时浏览器不允许 fetch 本地 JSON，
所以把游戏运行时要用的索引写成一个普通的 <script>。图片本身仍然直接从 sc/ 读取。

用法：python tools/build_assets.py   （素材更新后重新运行一次）
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SC = os.path.join(ROOT, 'sc')
SCALE = 2  # 运行时使用 @2x 图集
PAGES = ['world@2x', 'build@2x', 'actor@2x']


def load(rel):
    with open(os.path.join(SC, rel), encoding='utf-8') as f:
        return json.load(f)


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
    data = {'scale': SCALE, 'pages': pages, 'frames': frames, 'bld': bld, 'bldZ': bld_z, 'artZ': art_z, 'ship': ship, 'isl': isl, 'misc': misc, 'anims': anims, 'art': art}
    if isl_z:
        data['islZ'] = isl_z
    if ship_z:
        data['shipZ'] = ship_z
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
