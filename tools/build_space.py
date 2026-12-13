# -*- coding: utf-8 -*-
"""把第二部（太空篇）的美术素材 sec/ 接进游戏。

sec/ 是美术交付的原件（三档分辨率的散图、分层母版、元数据），游戏运行时不直接读它。这个脚本做四件事：

  1. 把 sec/{tile,bld,chr,ent,fx,npc}/@2x 的散图裁掉透明边、拼成图集 sc/atlas/space@2x.webp（无损）；
     天体 sec/body/@2x 单独拼成 sc/atlas/space_body@2x.webp（有损，画面大、细节柔，省流量）。
  2. 把每一帧在图集里的位置、锚点，以及建筑的图层、灯光、活动部件的旋转中心写进 js/space_data.js。
     游戏进入第二部时才去读这两张图集（见 js/assets.js 的 A.loadSpace）。
  3. 把 sec/art 的整幅插画拷进 sc/art，界面图标、建筑缩略图、头像拷进 sc/ui。
  4. 最后重新运行 tools/build_assets.py，让它把 sc/art 里新的插画记进 js/assets_data.js。

用法：python tools/build_space.py        （sec/ 里的素材更新后重新运行一次）
需要 Pillow（pip install pillow）。
"""
import json, os, shutil, subprocess, sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEC = os.path.join(ROOT, 'sec')
SC = os.path.join(ROOT, 'sc')
SCALE = 2
RES = '@%dx' % SCALE
PAGE = 4096
PAD = 2
MAIN_GROUPS = ['tile', 'bld', 'chr', 'ent', 'fx', 'npc']


def load_meta():
    meta = {}
    for name in ('build', 'scene', 'body'):
        with open(os.path.join(SEC, 'metadata', name + '.json'), encoding='utf-8') as f:
            meta.update(json.load(f))
    return meta


def entry_of(stem, meta, by_png):
    """一张散图属于元数据里的哪一条：先看图层登记，没登记的按名字前缀找最长的那条"""
    if stem in by_png:
        return by_png[stem]
    best = None
    for k in meta:
        if stem == k or stem.startswith(k + '_'):
            if best is None or len(k) > len(best):
                best = k
    return meta.get(best)


def collect(groups, meta, by_png):
    items = []
    for g in groups:
        d = os.path.join(SEC, g, RES)
        for fn in sorted(os.listdir(d)):
            if not fn.endswith('.png'):
                continue
            stem = fn[:-4]
            e = entry_of(stem, meta, by_png)
            if not e:
                sys.exit('元数据里找不到这张图属于谁：%s/%s' % (g, fn))
            im = Image.open(os.path.join(d, fn)).convert('RGBA')
            if im.size != (e['w'] * SCALE, e['h'] * SCALE):
                sys.exit('%s 的尺寸 %s 和元数据 %dx%d（@1x）对不上' % (fn, im.size, e['w'], e['h']))
            box = im.getchannel('A').getbbox()
            if not box:                       # 整张透明（比如还没画的图层）：留一个 1×1 的空帧，免得游戏里找不到
                box = (0, 0, 1, 1)
            items.append({'id': stem, 'im': im.crop(box), 'ox': box[0], 'oy': box[1], 'ax': e['anchor'][0] * SCALE, 'ay': e['anchor'][1] * SCALE})
    return items


def pack(items):
    """按高度从大到小排成一行一行（够用了：这些图大小相近），一页放不下就开新页"""
    items.sort(key=lambda it: (-it['im'].height, -it['im'].width, it['id']))
    pages, x, y, row = [], PAD, PAD, 0
    cur = []
    for it in items:
        w, h = it['im'].size
        if w + 2 * PAD > PAGE or h + 2 * PAD > PAGE:
            sys.exit('%s 太大，放不进 %d 的图集' % (it['id'], PAGE))
        if x + w + PAD > PAGE:
            x, y, row = PAD, y + row + PAD, 0
        if y + h + PAD > PAGE:
            pages.append(cur); cur = []; x, y, row = PAD, PAD, 0
        it['x'], it['y'] = x, y
        cur.append(it)
        x += w + PAD; row = max(row, h)
    if cur:
        pages.append(cur)
    return pages


def write_pages(pages, name, lossy, frames, page_list):
    for i, pg in enumerate(pages):
        h = max(it['y'] + it['im'].height for it in pg) + PAD
        w = max(it['x'] + it['im'].width for it in pg) + PAD
        sheet = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        for it in pg:
            sheet.paste(it['im'], (it['x'], it['y']))
            frames[it['id']] = [len(page_list), it['x'], it['y'], it['im'].width, it['im'].height, it['ox'], it['oy'], it['ax'], it['ay']]
        fn = '%s%s%s.webp' % (name, '' if i == 0 else '_%02d' % (i + 1), RES)
        out = os.path.join(SC, 'atlas', fn)
        if lossy:
            sheet.save(out, 'WEBP', quality=90, method=6)
        else:
            sheet.save(out, 'WEBP', lossless=True, quality=100, method=6)
        page_list.append('sc/atlas/' + fn)
        print('  %s  %dx%d  %d 帧  %.0f KB' % (fn, w, h, len(pg), os.path.getsize(out) / 1024))


def r2(v):
    return round(v, 2)


# 交付了但游戏还没用到的图标：工坊产品、三样手工制作
UNUSED = ('ico_sp_yard_', 'ico_sp_craft_melt', 'ico_sp_craft_plate', 'ico_sp_craft_beam')


def main():
    if hasattr(sys.stdout, 'reconfigure'):          # 控制台不是 UTF-8 时也能打印中文
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    meta = load_meta()
    by_png = {}
    for e in meta.values():
        for l in e.get('layers', []):
            if l.get('png'):
                by_png[l['png']] = e

    frames, page_list = {}, []
    print('图集：')
    write_pages(pack(collect(MAIN_GROUPS, meta, by_png)), 'space', False, frames, page_list)
    write_pages(pack(collect(['body'], meta, by_png)), 'space_body', True, frames, page_list)

    # 建筑：图层、灯光、活动部件的旋转中心（坐标都是 @1x 的画布坐标）
    bld, body, anim = {}, {}, {}
    for k, e in meta.items():
        layers = [l['name'] for l in e.get('layers', []) if l.get('png')]
        if e['group'] == 'bld':
            key = k[len('sp_bld_'):]
            bld[key] = {
                'fp': e['footprint'], 'a': e['anchor'], 'cv': [e['w'], e['h']],
                'emis': [n for n in layers if n.startswith('emis_')], 'parts': [n for n in layers if n.startswith('part_')],
                'pivot': {n: [r2(v[0]), r2(v[1])] for n, v in e.get('pivot', {}).items()},
                'lights': [{'x': r2(l['p'][0]), 'y': r2(l['p'][1]), 'c': l['color'], 's': l.get('size', 1.2), 't': l.get('trigger', 'blink')} for l in e.get('lights', [])],
            }
            if not ('sp_bld_%s_base' % key) in frames:
                sys.exit('建筑 %s 没有底图' % key)
        elif e['group'] == 'body':
            body[k[len('sp_body_'):]] = {'a': e['anchor'], 'cv': [e['w'], e['h']], 'layers': [l['png'][len(k) + 1:] for l in e['layers'] if l.get('png') and l['png'] != k]}
        elif len(layers) > 1 and all(l.get('png', '').rsplit('_', 1)[-1].isdigit() for l in e['layers'] if l.get('png')):
            anim[k] = [l['png'] for l in e['layers'] if l.get('png')]      # 序列帧：按顺序的帧名
    data = {'scale': SCALE, 'pages': page_list, 'frames': frames, 'bld': bld, 'body': body, 'anim': anim}
    out = os.path.join(ROOT, 'js', 'space_data.js')
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// 由 tools/build_space.py 根据 sec/ 自动生成，请勿手改。\n')
        f.write('window.SPACE_DATA = ')
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print('帧 %d，建筑 %d，天体 %d，序列帧 %d 组 -> js/space_data.js (%.0f KB)' % (len(frames), len(bld), len(body), len(anim), os.path.getsize(out) / 1024))

    # 整幅插画、界面图标、缩略图、头像（UNUSED 里的图标游戏还没用到，不拷；接上以后从表里拿掉）
    n = 0
    for src, dst in (('art', 'art'), ('ui/icons', 'ui/icons'), ('ui/buildings', 'ui/icons'), ('ui/avatars', 'ui/portraits')):
        for fn in sorted(os.listdir(os.path.join(SEC, src))):
            if fn.startswith(UNUSED):
                continue
            shutil.copyfile(os.path.join(SEC, src, fn), os.path.join(SC, dst, fn)); n += 1
    print('拷贝插画、图标、缩略图、头像 %d 个 -> sc/' % n)
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'build_assets.py')])


if __name__ == '__main__':
    main()
