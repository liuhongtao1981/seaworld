# -*- coding: utf-8 -*-
"""生成素材文档 sc.html 和单张素材目录 imgs/（给重新设计画面用）。

做两件事：
  1. 把游戏运行时用的 @2x 图集（sc/atlas/world|build|actor@2x）拆成一帧一个 PNG，放到 imgs/<分类>/；
     每张都还原成裁剪前的完整画布，所以同一座建筑的底图、灯光层、动画帧尺寸相同、可以直接叠在一起。
     其他独立文件（插画、贴图、图标、头像、光标……）原样复制过去。
  2. 生成 sc.html：每个文件一张卡片 —— 缩略图、文件名（链接到 imgs/ 里的文件）、尺寸、格式、中文意思。

只用 Python 标准库。用法：python tools/build_sc_html.py   （sc/ 里的素材更新后重新运行）
imgs/ 是从 sc/ 导出的副本，游戏本身仍然读 sc/。
"""
import html, json, os, re, shutil, struct, sys, zlib

for _st in (sys.stdout, sys.stderr):
    try:
        _st.reconfigure(errors='replace')
    except Exception:
        pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SC = os.path.join(ROOT, 'sc')
OUT = os.path.join(ROOT, 'imgs')
PAGES = ['world@2x', 'build@2x', 'actor@2x']  # 和 tools/build_assets.py 保持一致

# ------------------------------------------------------------------ 中文名（取自 js/data.js）
BUILD = {'workbench': '工作台', 'rain': '集雨器', 'shelter': '草棚', 'crate': '储物箱', 'dryrack': '晒鱼架', 'pp1': '高压火电厂', 'pp2': '亚临界火电厂',
         'pp3': '超临界火电厂', 'pp4': '超超临界火电厂', 'np1': '原型核发电厂', 'np2': '二代核发电厂', 'np3': '三代核发电厂', 'np4': '四代核发电厂',
         'fusion': '核聚变发电厂', 'sm1': '吹转炉钢厂', 'sm2': '平炉钢厂', 'sm3': '碱性转炉钢厂', 'sm4': '氧气转炉钢厂', 'sm5': '电弧炉钢厂', 'sm6': '一体化钢厂',
         'shipyard': '造船厂', 'military': '军用工业中心', 'refinery': '稀土提炼中心', 'nukefab': '核燃料加工厂', 'oilfab': '煤制油装置', 'cabin': '木屋',
         'apartment': '浮城公寓', 'arcology': '霓虹生态塔', 'desal': '海水淡化中心', 'hydro': '无土栽培中心', 'kitchen': '中心厨房', 'ranch': '生态牧场',
         'barracks': '兵营', 'univ': '大学', 'rnd': '研发中心', 'compute': '算力中心', 'warehouse': '通用仓库', 'watertank': '水箱', 'coalwh': '燃煤仓库',
         'ironwh': '铁矿石仓库', 'coldstore': '冷库', 'depot': '重工业仓库', 'battery': '电池组', 'sbattery': '超导储能阵列', 'sail': '风帆', 'diesel': '柴油发动机',
         'eprop': '电力推进器', 'nprop': '核动力推进器', 'salvnet': '打捞网', 'bow': '弓箭塔', 'cannon': '火炮', 'missile': '导弹发射架', 'drone': '无人机平台',
         'plasma': '等离子炮', 'armor': '装甲板', 'agrav': '反重力引擎', 'bridge': '空天母舰舰桥'}
RES = {'water': '淡水', 'fish': '鱼肉', 'meat': '肉类', 'veg': '蔬菜', 'grain': '谷物', 'fruit': '水果', 'meal': '餐食', 'wood': '木材', 'scrap': '废料', 'gas': '汽油',
       'coal': '煤', 'ore': '铁矿石', 'steel': '钢材', 'power': '电力', 'rare_ore': '稀土矿', 'rare': '稀土', 'uranium': '铀矿', 'fuel': '核燃料', 'seed': '植物种子',
       'animal': '驯化动物', 'float': '浮力单元', 'cannon_part': '火炮组件', 'missile_part': '导弹组件', 'drone_part': '无人机组件', 'plasma_part': '等离子组件'}
TECH = {'survival': '求生本能', 'sail': '航海术', 'woodwork': '木工建筑', 'military': '军事训练', 'ranching': '畜牧', 'salvage': '渔具改良', 'coal1': '高压火电',
        'coal2': '亚临界火电', 'coal3': '超临界火电', 'coal4': '超超临界火电', 'steel1': '冶金学', 'steel2': '平炉炼钢', 'steel3': '碱性转炉', 'steel4': '氧气转炉',
        'steel5': '电弧炉', 'steel6': '一体化钢厂', 'desal': '海水淡化', 'shipyard': '造船工业', 'hydroponics': '无土栽培', 'diesel': '内燃机', 'science': '科学方法',
        'education': '现代教育', 'refinery': '深海采矿', 'electricity': '新能源', 'missile': '导弹技术', 'nuke1': '核物理', 'nuke2': '二代核电', 'nuke3': '三代核电',
        'nuke4': '四代核电', 'ai': '人工智能', 'plasma': '等离子物理', 'fusion': '可控核聚变', 'agrav': '反重力', 'skycarrier': '空天母舰', 'cuisine': '烹饪', 'drone': '无人机'}
ERA = {'drift': '漂流时代', 'raft': '木筏时代', 'steam': '蒸汽时代', 'steel': '钢铁时代', 'shipyard': '造船时代', 'atom': '原子时代', 'ai': '智能时代', 'fusion': '聚变时代',
       'agrav': '反重力时代', 'skycarrier': '空天时代'}
CAT = {'survival': '求生', 'power': '电力', 'industry': '工业', 'living': '民生', 'education': '科教', 'storage': '仓储', 'sailing': '航行', 'military': '军事', 'aerospace': '空天'}
WHO = {'hero': '主角', 'worker': '工人', 'soldier': '战士', 'scholar': '学者', 'scientist': '科学家', 'native': '土著', 'refugee': '难民', 'sheep': '羊', 'gull': '海鸥', 'drone': '无人机'}
ACT = {'idle': '站立', 'walk': '行走', 'craft': '制作', 'fish': '钓鱼', 'salvage': '打捞', 'wave': '挥手求救'}
DIR = {'se': '朝右下', 'sw': '朝左下', 'ne': '朝右上', 'nw': '朝左上'}
SHIP = {'fish': '捕鱼船', 'mine': '采矿潜艇 Mk1', 'mine_mk2': '采矿潜艇 Mk2', 'mine_mk3': '采矿潜艇 Mk3', 'mine_mk4': '采矿潜艇 Mk4', 'energy': '能源船',
        'pirate': '海盗船', 'trader': '商船', 'refugee': '难民船', 'raft': '木筏'}
LAYER = {'base': '底图', 'emis_win': '窗灯', 'emis_neon': '霓虹灯', 'emis_fire': '炉火光', 'emis_searchlight': '探照灯光', 'emis_cyan': '青色灯带', 'emis_magenta': '品红灯带'}
ANIM = {'ring': '光环', 'holo': '全息投影', 'flag': '旗帜', 'fire': '开火', 'propeller': '螺旋桨', 'fish': '鱼干晃动', 'plasma': '等离子', 'exhaust': '尾焰', 'drops': '水滴',
        'weld': '焊花', 'arc': '电弧', 'charge': '充能', 'jump': '鱼跃'}
PART = {'ring': '光环', 'level': '电量条', 'dish': '雷达碟', 'glass': '玻璃罩', 'sail_full': '鼓起的帆', 'sail_slack': '松弛的帆', 'hook': '吊钩', 'hull': '在造的船体',
        'windmill': '风车', 'fish_cannon': '鱼炮', 'large_net': '大型渔网', 'small_net': '小型渔网', 'rod': '钓竿', 'spear': '鱼叉', 'antenna': '天线'}
FACTION = {'pirate': '海盗浮城', 'trader': '商队浮台', 'ruin': '废弃平台'}
DEBRIS = {'plank': '漂流木板', 'junk': '废料堆', 'bottle': '漂流瓶', 'can': '罐头', 'barrel': '油桶', 'crate': '密封货箱', 'capsule': '数据胶囊'}
ISL_SIZE = {'s': '小海岛', 'm': '中海岛', 'l': '大海岛'}
ISL_DECO = {'flower': '花丛', 'fruit': '果树', 'rock': '岩石', 'stump': '树桩', 'tree_fir': '杉树', 'tree_palm': '棕榈树', 'tree_round': '圆冠树'}
PROP = {'buoy': '浮标', 'cat': '猫', 'crates': '木箱堆', 'fishnet': '渔网', 'lantern': '灯笼', 'laundry': '晾衣绳', 'stool': '凳子'}
NEON = {'cyan': '青色', 'gold': '金色', 'magenta': '品红'}
TILE = {'wood': '木甲板', 'rust': '锈铁甲板', 'steel': '钢甲板'}
FX = {'boom_l': '大爆炸', 'boom_s': '小爆炸', 'boom_soft': '柔和爆炸', 'bubble': '气泡', 'cell_ok': '格子提示：可放', 'cell_bad': '格子提示：不可放', 'cell_expand': '格子提示：可扩建',
      'glint': '水面闪光', 'glow': '圆形光晕', 'glow_long': '长条光晕', 'launch_cloud_pass': '升空穿云', 'launch_speed': '升空速度线', 'lightning': '闪电', 'proj_arrow': '箭',
      'proj_enemy': '敌方炮弹', 'proj_missile': '导弹', 'proj_missile_flame': '导弹尾焰', 'proj_plasma': '等离子弹', 'proj_shell': '炮弹', 'rain_ripple': '雨点涟漪',
      'rain_streak': '雨丝', 'ring_nav': '航向标记圈', 'ring_select': '选中圈', 'ring_select_enemy': '敌人选中圈', 'smoke': '烟', 'spark': '火花', 'splash': '水花', 'wake': '航迹'}
BADGE = {'no_material': '缺材料', 'no_power': '缺电', 'no_worker': '缺人手', 'pause': '已停工', 'target': '攻击目标'}
ICO = {
    'action': ('按钮', {'crew': '人员', 'demolish': '拆除', 'expand': '扩建', 'fish': '捕鱼', 'fleet': '船队', 'help': '帮助', 'launch': '升空', 'save': '保存', 'tech': '科技'}),
    'badge': ('状态徽标', BADGE),
    'cat': ('建筑分类', CAT),
    'craft': ('制作', {'arm': '机械打捞臂', 'float': '简易浮力单元', 'hook': '打捞钩', 'rod': '钓竿', 'spear': '鱼叉'}),
    'entity': ('雷达标记', {'distress': '求救者', 'hostile': '敌对目标', 'island': '海岛', 'pirate': '海盗', 'refugee': '难民', 'ruin': '废弃平台', 'school': '鱼群', 'trader': '商队'}),
    'equip': ('主角装备', {'rod': '钓竿', 'spear': '鱼叉', 'stick': '带尖的木棍'}),
    'era': ('时代', ERA),
    'fishgear': ('渔具', {'1': '鱼叉', '2': '钓竿', '3': '小型渔网', '4': '大型渔网', '5': '鱼炮'}),
    'mine': ('采矿潜艇', {'mk1': 'Mk1 浅海', 'mk2': 'Mk2 深海', 'mk3': 'Mk3 海沟', 'mk4': 'Mk4 智能'}),
    'pop': ('人员', {'hero': '主角', 'worker': '工人', 'soldier': '战士', 'scholar': '学者', 'scientist': '科学家'}),
    'res': ('资源', RES),
    'speed': ('游戏速度', {'1x': '1 倍', '2x': '2 倍', '4x': '4 倍', '8x': '8 倍', 'pause': '暂停'}),
    'tech': ('科技', TECH),
    'weather': ('天气', {'clear': '晴', 'cloudy': '多云', 'rain': '雨', 'storm': '风暴'}),
    'yard': ('造船厂', {'energy': '能源船', 'fish': '捕鱼船', 'float': '浮力单元', 'float10': '浮力单元 ×10', 'mine': '采矿潜艇'}),
}
ICO_ORDER = ['action', 'speed', 'res', 'rp', 'pop', 'weather', 'badge', 'cat', 'bld', 'tech', 'era', 'craft', 'equip', 'fishgear', 'yard', 'mine', 'entity']
ICO_TITLE = {'action': '操作按钮', 'speed': '游戏速度', 'res': '资源', 'rp': '科研点', 'pop': '人员', 'weather': '天气', 'badge': '状态徽标', 'cat': '建筑分类', 'bld': '建筑缩略图',
             'tech': '科技', 'era': '时代', 'craft': '制作', 'equip': '主角装备', 'fishgear': '渔具', 'yard': '造船厂', 'mine': '采矿潜艇', 'entity': '雷达标记'}
STANDALONE = {
    'art_title': '标题画面', 'art_intro_01': '开场插画 1', 'art_intro_02': '开场插画 2', 'art_intro_03': '开场插画 3', 'art_intro_04': '开场插画 4', 'art_intro_05': '开场插画 5',
    'art_victory': '胜利画面', 'art_gameover': '失败画面', 'art_launch_cloud_01': '升空云层 1', 'art_launch_cloud_02': '升空云层 2', 'art_launch_cloud_03': '升空云层 3',
    'art_launch_stars': '升空星空', 'art_starfield': '星海背景', 'art_capsule_1200x630': '宣传横幅（大）', 'art_capsule_460x215': '宣传横幅（小）',
    'tex_cloud_01@1x': '云 1', 'tex_cloud_02@1x': '云 2', 'tex_cloud_03@1x': '云 3', 'tex_cloud_04@1x': '云 4', 'tex_cloud_storm_01@1x': '雨云 1', 'tex_cloud_storm_02@1x': '雨云 2',
    'tex_sea_deep': '深海底色（平铺）', 'tex_sea_foam': '泡沫带（平铺）', 'tex_sea_noise': '海面噪点（平铺）', 'tex_sea_ripple': '水波纹（平铺）', 'tex_sea_swell': '涌浪（平铺）',
    'logo': '游戏标题字', 'ui_note_paper': '提示框纸纹（平铺）', 'ui_tech_bg': '科技树背景（平铺）', 'ui_panel_corner': '面板角饰', 'ui_radar_frame': '雷达外框',
    'cursor_default': '光标：默认', 'cursor_interact': '光标：互动', 'cursor_build': '光标：建造', 'cursor_demolish': '光标：拆除', 'cursor_expand': '光标：扩建',
    'favicon': '网页图标（矢量）', 'favicon_16': '网页图标 16', 'favicon_32': '网页图标 32', 'favicon_180': '网页图标 180', 'favicon_512': '网页图标 512',
    'avatar_hero': '主角头像', 'avatar_worker': '工人头像', 'avatar_soldier': '战士头像', 'avatar_scholar': '学者头像', 'avatar_scientist': '科学家头像',
}
# 已交付但游戏代码里目前没有读取的独立文件（js/、style.css、index.html 里都搜不到）
UNUSED = {'art_launch_cloud_01.webp', 'art_launch_cloud_02.webp', 'art_launch_cloud_03.webp', 'art_launch_stars.webp', 'art_starfield.webp', 'art_capsule_1200x630.webp',
          'art_capsule_460x215.webp', 'tex_cloud_storm_01@1x.png', 'tex_cloud_storm_02@1x.png', 'tex_sea_deep.png', 'tex_sea_foam.png', 'tex_sea_noise.png', 'tex_sea_ripple.png',
          'tex_sea_swell.png', 'logo.svg', 'ui_panel_corner.svg', 'ui_radar_frame.svg', 'favicon_16.png', 'favicon_512.png'}


# ------------------------------------------------------------------ PNG 读写（8 位 RGBA）
def png_size(path):
    with open(path, 'rb') as f:
        b = f.read(26)
    return struct.unpack('>II', b[16:24])


def png_read(path):
    data = open(path, 'rb').read()
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        sys.exit('不是 PNG: ' + path)
    pos, idat, w, h = 8, [], 0, 0
    while pos < len(data):
        ln, typ = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b'IHDR':
            w, h, bd, ct, _, _, il = struct.unpack('>IIBBBBB', body)
            if (bd, ct, il) != (8, 6, 0):
                sys.exit('只支持 8 位 RGBA、非隔行的 PNG: ' + path)
        elif typ == b'IDAT':
            idat.append(body)
        elif typ == b'IEND':
            break
    raw = zlib.decompress(b''.join(idat))
    stride, rows, prev, p = w * 4, [], bytes(w * 4), 0
    for _ in range(h):
        ft = raw[p]
        cur = bytearray(raw[p + 1:p + 1 + stride])
        p += stride + 1
        if ft == 1:
            for i in range(4, stride):
                cur[i] = (cur[i] + cur[i - 4]) & 255
        elif ft == 2:
            for i in range(stride):
                cur[i] = (cur[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(4):
                cur[i] = (cur[i] + (prev[i] >> 1)) & 255
            for i in range(4, stride):
                cur[i] = (cur[i] + ((cur[i - 4] + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(4):
                cur[i] = (cur[i] + prev[i]) & 255
            for i in range(4, stride):
                a, b, c = cur[i - 4], prev[i], prev[i - 4]
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - c - c)
                cur[i] = (cur[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(cur)
        prev = cur
    return w, h, rows


def png_write(path, w, h, rows):
    def chunk(typ, body):
        return struct.pack('>I', len(body)) + typ + body + struct.pack('>I', zlib.crc32(typ + body) & 0xffffffff)
    raw = b''.join(b'\x00' + bytes(r) for r in rows)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def webp_size(path):
    with open(path, 'rb') as f:
        b = f.read(40)
    kind = b[12:16]
    if kind == b'VP8 ':
        return struct.unpack('<H', b[26:28])[0] & 0x3fff, struct.unpack('<H', b[28:30])[0] & 0x3fff
    if kind == b'VP8L':
        v = struct.unpack('<I', b[21:25])[0]
        return (v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1
    if kind == b'VP8X':
        return int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1
    return 0, 0


def svg_size(path):
    head = open(path, encoding='utf-8').read(2000)
    tag = re.search(r'<svg[^>]*>', head, re.S)
    tag = tag.group(0) if tag else head
    w, h = re.search(r'\swidth="([\d.]+)', tag), re.search(r'\sheight="([\d.]+)', tag)
    if w and h:
        return float(w.group(1)), float(h.group(1))
    vb = re.search(r'viewBox="([^"]+)"', tag)
    if vb:
        p = vb.group(1).replace(',', ' ').split()
        return float(p[2]), float(p[3])
    return 0, 0


def size_of(path):
    ext = path.rsplit('.', 1)[-1].lower()
    w, h = png_size(path) if ext == 'png' else webp_size(path) if ext == 'webp' else svg_size(path)
    return '%g×%g' % (w, h)


# ------------------------------------------------------------------ 帧 ID → (小组, 中文意思)
def num(s):
    return str(int(s))


def layer(toks):
    """建筑/船/浮台的图层后缀 → 中文"""
    s = '_'.join(toks)
    if s in LAYER:
        return LAYER[s]
    m = re.match(r'^emis_win_(\d\d)$', s)
    if m:
        return '窗灯 第%s组' % num(m.group(1))
    m = re.match(r'^anim_(\w+?)_(\d\d)$', s)
    if m:
        return '%s动画 第%s帧' % (ANIM.get(m.group(1), m.group(1)), num(m.group(2)))
    m = re.match(r'^part_gun_d(\d\d)$', s)
    if m:
        return '炮管 方向%s' % m.group(1)
    m = re.match(r'^part_(\w+)$', s)
    if m:
        return PART.get(m.group(1), m.group(1))
    return s


def mean_bld(fid):
    rest = fid[4:]
    m = re.match(r'^construct_(\d\d)$', rest)
    if m:
        return '通用', '施工中 第%s阶段' % num(m.group(1))
    if rest == 'ghost_ok':
        return '通用', '放置预览：可放'
    if rest == 'ghost_bad':
        return '通用', '放置预览：不可放'
    m = re.match(r'^part_holo_(\d\d)$', rest)
    if m:
        return '通用', '全息投影 第%s帧' % num(m.group(1))
    if rest.startswith('part_'):
        return '通用', PART.get(rest[5:], rest[5:])
    key = max((k for k in BUILD if rest.startswith(k + '_')), key=len, default=None)
    if not key:
        return '其他', rest
    toks = rest[len(key) + 1:].split('_')
    name = BUILD[key]
    if toks[0] in ('ochre', 'teal'):
        name += {'ochre': '（赭色款）', 'teal': '（青色款）'}[toks.pop(0)]
    if toks[0] in ('r0', 'r1'):
        name += {'r0': '（原向）', 'r1': '（转90°）'}[toks.pop(0)]
    return '%s  %s' % (BUILD[key], key), '%s · %s' % (name, layer(toks))


def mean_chr(fid):
    if fid == 'chr_shadow':
        return '通用', '人物影子'
    if fid == 'chr_gull_shadow':
        return WHO['gull'], '海鸥影子'
    m = re.match(r'^chr_(gull|drone)_(\d\d)$', fid)
    if m:
        return WHO[m.group(1)], '%s · 飞行 第%s帧' % (WHO[m.group(1)], num(m.group(2)))
    m = re.match(r'^chr_(\w+?)_(\w+?)_(se|sw|ne|nw)_(\d\d)$', fid)
    if m:
        who = WHO.get(m.group(1), m.group(1))
        return who, '%s · %s %s 第%s帧' % (who, ACT.get(m.group(2), m.group(2)), DIR[m.group(3)], num(m.group(4)))
    return '其他', fid


def mean_ship(fid):
    m = re.match(r'^ship_(\w+?)_d(\d\d)(?:_(.+))?$', fid)
    if not m or m.group(1) not in SHIP:
        return '其他', fid
    name = SHIP[m.group(1)]
    return name, '%s · 方向%s · %s' % (name, m.group(2), layer(m.group(3).split('_')) if m.group(3) else '船体')


def mean_ent(fid):
    m = re.match(r'^ent_base_(\w+?)_(.+)$', fid)
    if m:
        f, rest = FACTION.get(m.group(1), m.group(1)), m.group(2)
        mm = re.match(r'^blk_(high|mid|low)_(.+)$', rest)
        if mm:
            return f, '%s · %s楼 · %s' % (f, {'high': '高', 'mid': '中', 'low': '矮'}[mm.group(1)], layer(mm.group(2).split('_')))
        mm = re.match(r'^tile_(\d\d)$', rest)
        if mm:
            return f, '%s · 地块 %s' % (f, num(mm.group(1)))
        if rest.startswith('marker_'):
            return f, '%s · 标志物 · %s' % (f, layer(rest[7:].split('_')))
    m = re.match(r'^ent_debris_(\w+?)_(\d\d)_(.+)$', fid)
    if m:
        return '漂浮物', '%s %s · %s' % (DEBRIS.get(m.group(1), m.group(1)), num(m.group(2)), layer(m.group(3).split('_')))
    m = re.match(r'^ent_school_(.+)$', fid)
    if m:
        r = m.group(1)
        mm = re.match(r'^fish_(\d\d)$', r)
        return '鱼群', '鱼群 · ' + ('水下鱼影' if r == 'base' else '跃出的水花' if r == 'splash' else '鱼 %s' % num(mm.group(1)) if mm else layer(r.split('_')))
    return '其他', fid


def mean_isl(fid):
    m = re.match(r'^isl_base_(s|m|l)_(\d\d)_(base|grass)$', fid)
    if m:
        return '岛体', '%s %s · %s' % (ISL_SIZE[m.group(1)], num(m.group(2)), '底图' if m.group(3) == 'base' else '草地层（游戏里按海岛类型染色）')
    m = re.match(r'^isl_deco_(hut|ruin)_(\d\d)_(.+)$', fid)
    if m:
        return '岛上装饰', '%s %s · %s' % ({'hut': '土著小屋', 'ruin': '遗迹'}[m.group(1)], num(m.group(2)), layer(m.group(3).split('_')))
    m = re.match(r'^isl_deco_(\w+)_(\d\d)$', fid)
    if m:
        return '岛上装饰', '%s %s' % (ISL_DECO.get(m.group(1), m.group(1)), num(m.group(2)))
    return '其他', fid


def mean_prop(fid):
    m = re.match(r'^prop_neon_(\w+?)_(.+)$', fid)
    if m:
        return '', '%s霓虹招牌 · %s' % (NEON.get(m.group(1), m.group(1)), layer(m.group(2).split('_')))
    m = re.match(r'^prop_plant_(\d\d)_base$', fid)
    if m:
        return '', '盆栽 %s' % num(m.group(1))
    m = re.match(r'^prop_(\w+)_base$', fid)
    if m:
        return '', PROP.get(m.group(1), m.group(1))
    return '', fid


def mean_tile(fid):
    one = {'tile_armor': '装甲甲板', 'tile_hazard': '警示条纹', 'tile_highlight': '高亮格', 'tile_steel_side_emis_cyan': '钢甲板 · 侧面青色灯带', 'tile_steel_side_emis_magenta': '钢甲板 · 侧面品红灯带'}
    if fid in one:
        return '', one[fid]
    m = re.match(r'^tile_(wood|rust|steel)_(top|side_l|side_r)_(\d\d)$', fid)
    if m:
        return '', '%s · %s %s' % (TILE[m.group(1)], {'top': '顶面', 'side_l': '左侧面', 'side_r': '右侧面'}[m.group(2)], num(m.group(3)))
    return '', fid


def mean_fx(fid):
    m = re.match(r'^art_launch_flame_(\d\d)$', fid)
    if m:
        return '', '升空火焰 第%s帧' % num(m.group(1))
    rest = fid[3:]
    m = re.match(r'^(\w+?)_(\d\d)$', rest)
    if m and m.group(1) in FX:
        return '', '%s 第%s帧' % (FX[m.group(1)], num(m.group(2)))
    return '', FX.get(rest, rest)


def mean_ico(stem):
    """界面图标：返回 (小组键, 中文意思)"""
    if stem == 'ico_rp':
        return 'rp', '科研点'
    m = re.match(r'^ico_(\w+?)_(.+)$', stem)
    if not m:
        return 'other', stem
    g, k = m.group(1), m.group(2)
    if g == 'bld':
        return g, BUILD.get(k, k) + ' 缩略图'
    if g in ICO:
        return g, '%s：%s' % (ICO[g][0], ICO[g][1].get(k, k))
    return 'other', stem


# ------------------------------------------------------------------ 导出
def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    cats = []  # [键, 标题, 说明, {小组: [(相对路径, 文件名, 尺寸, 格式, 意思, 未使用?)]}]

    def cat(key, title, note):
        c = [key, title, note, {}]
        cats.append(c)
        return c[3]

    A = {
        'bld': cat('bld', '建筑', '每座建筑一组：底图 + 灯光层 + 活动部件 + 动画帧，同一组画布相同、可直接叠放。'),
        'tile': cat('tile', '甲板地块', '基地的浮力单元：顶面和左右两个侧面。'),
        'prop': cat('prop', '甲板摆设', '空地块上的小装饰。'),
        'chr': cat('chr', '人物与动物', '四个朝向：右下、左下、右上、左上。'),
        'ship': cat('ship', '船只', '方向 00–15 = 一圈 16 等分（每档 22.5°）；采矿潜艇 8 向，木筏 4 向。'),
        'ent': cat('ent', '海上物体', '别家的浮台、漂浮物、鱼群。'),
        'isl': cat('isl', '海岛', '岛体和岛上的树木、岩石、小屋、遗迹。'),
        'fx': cat('fx', '特效', '爆炸、弹药、天气、升空、选中圈等。'),
        'badge': cat('badge', '建筑状态徽标', '画在建筑头顶的小图标。'),
    }
    PRE = {'bld': mean_bld, 'tile': mean_tile, 'prop': mean_prop, 'chr': mean_chr, 'ship': mean_ship, 'ent': mean_ent, 'isl': mean_isl, 'fx': mean_fx, 'art': mean_fx}
    FOLDER = {'art': 'fx', 'ico': 'badge'}
    todo, n_frames = [], 0
    for page in PAGES:
        with open(os.path.join(SC, 'atlas', page + '.json'), encoding='utf-8') as f:
            atlas = json.load(f)
        print('读取图集', page, '……', flush=True)
        W, H, rows = png_read(os.path.join(SC, 'atlas', page + '.png'))
        for fid in sorted(atlas['frames']):
            fr = atlas['frames'][fid]
            if fr.get('rotated'):
                sys.exit('不支持旋转帧: ' + fid)
            pre = fid.split('_', 1)[0]
            folder = FOLDER.get(pre, pre)
            if folder not in A:
                sys.exit('没见过的帧前缀: ' + fid)
            if pre == 'ico':
                grp, mean = '', BADGE.get(fid[10:], fid)
            else:
                grp, mean = PRE[pre](fid)
            if re.search(r'[a-z]{3,}', mean.replace('Mk', '')):
                todo.append(fid + ' -> ' + mean)
            r, ss, src = fr['frame'], fr['spriteSourceSize'], fr['sourceSize']
            sw, sh = src['w'], src['h']
            blank, left, right = bytes(sw * 4), bytes(ss['x'] * 4), bytes((sw - ss['x'] - r['w']) * 4)
            out = [left + rows[r['y'] + y - ss['y']][r['x'] * 4:(r['x'] + r['w']) * 4] + right if ss['y'] <= y < ss['y'] + r['h'] else blank for y in range(sh)]
            os.makedirs(os.path.join(OUT, folder), exist_ok=True)
            png_write(os.path.join(OUT, folder, fid + '.png'), sw, sh, out)
            A[folder].setdefault(grp, []).append(('imgs/%s/%s.png' % (folder, fid), fid + '.png', '%d×%d' % (sw, sh), 'PNG', mean, False))
            n_frames += 1
        del rows

    def copy(src_rel, folder, group, mean):
        name = os.path.basename(src_rel)
        os.makedirs(os.path.join(OUT, folder), exist_ok=True)
        dst = os.path.join(OUT, folder, name)
        shutil.copyfile(os.path.join(SC, src_rel), dst)
        return ('imgs/%s/%s' % (folder, name), name, size_of(dst), name.rsplit('.', 1)[-1].upper(), mean, name in UNUSED)

    def stem(name):
        return name.rsplit('.', 1)[0]

    n_files = 0
    icons = cat('icons', '界面图标', '面板、按钮、提示里用的图标（SVG 矢量）和建筑缩略图（PNG）。')
    for name in sorted(os.listdir(os.path.join(SC, 'ui', 'icons'))):
        g, mean = mean_ico(stem(name))
        if re.search(r'[a-z]{3,}', mean):
            todo.append(name + ' -> ' + mean)
        icons.setdefault(g, []).append(copy('ui/icons/' + name, 'icons', g, mean))
        n_files += 1
    order = {g: i for i, g in enumerate(ICO_ORDER)}
    cats[-1][3] = {ICO_TITLE.get(g, '其他'): icons[g] for g in sorted(icons, key=lambda g: order.get(g, 99))}

    def plain(key, title, note, folder, files):
        nonlocal n_files
        box = cat(key, title, note)
        for rel in files:
            st = stem(os.path.basename(rel))
            if st not in STANDALONE:
                todo.append(rel + ' -> 没有中文意思')
            box.setdefault('', []).append(copy(rel, folder, '', STANDALONE.get(st, st)))
            n_files += 1

    ls = lambda d, pat='': ['%s/%s' % (d, n) for n in sorted(os.listdir(os.path.join(SC, d))) if os.path.isfile(os.path.join(SC, d, n)) and re.search(pat, n)]
    plain('portraits', '头像', '人员面板里的圆形头像。', 'portraits', ls('ui/portraits'))
    plain('art', '插画', '标题、开场、胜利、失败等整幅画面。', 'art', ls('art'))
    plain('tex', '云与海面贴图', '天上飘的云（游戏用 1 倍图）和可平铺的海面纹理。', 'tex', ls('tex', r'@1x\.png$') + ls('tex', r'^tex_sea_'))
    plain('ui', '界面装饰', '标题字、面板底纹和边框。', 'ui', ls('ui', r'\.(png|svg)$'))
    plain('cursors', '鼠标光标', '热点都在左上角往里 (4, 4) 处。', 'cursors', ls('ui/cursors', r'\.png$'))
    plain('favicon', '网页图标', '浏览器标签页和主屏幕图标。', 'favicon', ls('ui/favicon'))

    if todo:
        print('以下条目还有没翻译的英文：')
        for t in todo:
            print('  ', t)
    write_html(cats, n_frames, n_files)
    print('图集帧 %d，独立文件 %d → imgs/ ；文档 → sc.html' % (n_frames, n_files))


# ------------------------------------------------------------------ sc.html
CSS = '''
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:64px}
body{margin:0;background:#12151c;color:#d5dae4;font:14px/1.55 "Microsoft YaHei","PingFang SC","Noto Sans SC",system-ui,sans-serif}
a{color:inherit}
header{max-width:1500px;margin:0 auto;padding:30px 24px 6px}
h1{margin:0 0 6px;font-size:26px;font-weight:700;color:#f2f4f8}
header p{margin:4px 0;color:#9aa3b5;max-width:70em}
header ul{margin:10px 0 0;padding-left:1.2em;color:#b4bccb;max-width:76em}
header li{margin:3px 0}
code{font:12.5px/1.4 Consolas,"SFMono-Regular",monospace;background:#1e232e;border:1px solid #2b3240;border-radius:4px;padding:1px 5px;color:#c9d4e8}
.bar{position:sticky;top:0;z-index:5;background:rgba(18,21,28,.94);backdrop-filter:blur(6px);border-bottom:1px solid #262c38}
.bar>div{max-width:1500px;margin:0 auto;padding:9px 24px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.bar input{flex:1 1 240px;min-width:180px;max-width:360px;background:#1b202a;border:1px solid #303848;border-radius:6px;padding:7px 10px;color:#eef1f6;font:inherit}
.bar input:focus{outline:2px solid #4f8cff;outline-offset:-1px}
.bar button{background:#1b202a;border:1px solid #303848;border-radius:6px;padding:6px 11px;color:#cfd6e3;font:inherit;cursor:pointer}
.bar button:hover{border-color:#4f8cff}
.bar nav{display:flex;gap:4px 12px;flex-wrap:wrap;flex:1 1 100%;font-size:13px}
.bar nav a{text-decoration:none;color:#9fb4dc;white-space:nowrap}
.bar nav a:hover{color:#fff}
.bar nav small,h2 small,h3 small{color:#6f7a8f;font-weight:400}
#hits{color:#8792a6;font-size:13px}
main{max-width:1500px;margin:0 auto;padding:4px 24px 80px}
h2{margin:38px 0 2px;font-size:20px;color:#f2f4f8;border-bottom:1px solid #262c38;padding-bottom:7px}
.note{margin:7px 0 0;color:#8f99ac;font-size:13px}
h3{margin:22px 0 9px;font-size:14px;font-weight:600;color:#c3cbda}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(176px,1fr));gap:9px}
.card{display:flex;flex-direction:column;gap:2px;min-width:0;padding:7px 8px 8px;background:#191d26;border:1px solid #262c38;border-radius:7px;text-decoration:none}
.card:hover{border-color:#4f8cff;background:#1c2230}
.th{display:flex;align-items:center;justify-content:center;height:112px;margin-bottom:5px;border-radius:4px;overflow:hidden;
  background:#232833 repeating-conic-gradient(#2a303c 0 25%,transparent 0 50%) 0 0/16px 16px}
.th img{max-width:100%;max-height:100%;object-fit:contain}
.th img[src$=".svg"]{width:56px;height:56px}
body.light .th{background:#d9dde5 repeating-conic-gradient(#c6ccd7 0 25%,transparent 0 50%) 0 0/16px 16px}
.card b{font:600 12px/1.35 Consolas,"SFMono-Regular",monospace;color:#e7ebf3;overflow-wrap:anywhere}
.card i{font-style:normal;font-size:12px;color:#7f8aa0;font-variant-numeric:tabular-nums}
.card em{font-style:normal;font-size:13px;color:#b9c6e2}
.card u{align-self:flex-start;text-decoration:none;font-size:11px;color:#e0b25a;border:1px solid #5e4c26;border-radius:3px;padding:0 5px;margin-top:2px}
.hide{display:none!important}
@media(max-width:560px){header,main,.bar>div{padding-left:12px;padding-right:12px}.grid{grid-template-columns:repeat(auto-fill,minmax(138px,1fr))}.th{height:92px}}
'''

JS = '''
(function(){
  var q=document.getElementById('q'),hits=document.getElementById('hits'),cards=[].slice.call(document.querySelectorAll('.card'));
  var text=cards.map(function(c){return c.textContent.toLowerCase();});
  function run(){
    var words=q.value.toLowerCase().split(/\\s+/).filter(Boolean),n=0;
    cards.forEach(function(c,i){
      var ok=words.every(function(w){return text[i].indexOf(w)>=0;});
      c.classList.toggle('hide',!ok); if(ok)n++;
    });
    [].forEach.call(document.querySelectorAll('.grp'),function(g){g.classList.toggle('hide',!g.querySelector('.card:not(.hide)'));});
    [].forEach.call(document.querySelectorAll('main section'),function(s){s.classList.toggle('hide',!s.querySelector('.card:not(.hide)'));});
    hits.textContent=words.length?'找到 '+n+' 个':'';
  }
  q.addEventListener('input',run);
  document.getElementById('bg').addEventListener('click',function(){document.body.classList.toggle('light');});
})();
'''


def write_html(cats, n_frames, n_files):
    e = html.escape
    o = ['<!DOCTYPE html>', '<html lang="zh-CN">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">',
         '<title>海洋崛起 · 素材清单</title>', '<style>' + CSS + '</style>', '</head>', '<body>', '<header>', '<h1>海洋崛起 · 素材清单</h1>',
         '<p>共 %d 个文件，都在 <code>imgs/</code> 下。点卡片打开原图。每张卡片：文件名、尺寸（像素）· 格式、中文意思。</p>' % (n_frames + n_files), '<ul>',
         '<li>游戏画面里的图（建筑、地块、人物、船、海岛、特效）是从游戏实际加载的 2 倍图集里拆出来的，尺寸就是 2 倍图的像素；除以 2 是它在 1× 画面里的大小。</li>',
         '<li>每张都保留了完整画布。同一座建筑的底图、灯光层、部件、动画帧画布一样大，重画时<b>尺寸和物体在画布里的位置不要变</b>，否则会错位。</li>',
         '<li>「窗灯 / 霓虹灯 / 炉火光 / 探照灯光」是单独的发光层：游戏里叠加在底图上，夜晚或通电时才亮，所以底是透明的、看起来只有光。</li>',
         '<li>带 <u style="color:#e0b25a;border:1px solid #5e4c26;border-radius:3px;padding:0 5px;text-decoration:none;font-size:12px">游戏暂未使用</u> 的是已有文件但游戏代码目前没有读取（只核对了插画、贴图、界面装饰、网页图标）。</li>',
         '<li><code>imgs/</code> 是从 <code>sc/</code> 导出的副本，游戏仍然读 <code>sc/</code>。素材变了就重新运行 <code>python tools/build_sc_html.py</code>。</li>',
         '</ul>', '</header>', '<div class="bar"><div>', '<input id="q" type="search" placeholder="搜文件名或中文，例如 火炮、base、窗灯" aria-label="搜索素材">',
         '<button id="bg" type="button">切换深 / 浅底</button>', '<span id="hits"></span>', '<nav>']
    for key, title, note, groups in cats:
        o.append('<a href="#%s">%s <small>%d</small></a>' % (key, e(title), sum(len(v) for v in groups.values())))
    o += ['</nav>', '</div></div>', '<main>']
    for key, title, note, groups in cats:
        total = sum(len(v) for v in groups.values())
        o.append('<section id="%s">' % key)
        o.append('<h2>%s <small>%d 个 · imgs/%s/</small></h2>' % (e(title), total, key))
        o.append('<p class="note">%s</p>' % e(note))
        names = list(groups)
        if key == 'bld':  # 按游戏里的建筑顺序排，通用部件放最后
            rank = {'%s  %s' % (v, k): i for i, (k, v) in enumerate(BUILD.items())}
            names.sort(key=lambda n: rank.get(n, 999))
        for g in names:
            items = groups[g]
            o.append('<div class="grp">')
            if g:
                o.append('<h3>%s <small>%d</small></h3>' % (e(g), len(items)))
            o.append('<div class="grid">')
            for rel, name, size, fmt, mean, unused in items:
                o.append('<a class="card" href="%s" target="_blank"><span class="th"><img loading="lazy" src="%s" alt=""></span><b>%s</b><i>%s · %s</i><em>%s</em>%s</a>'
                         % (e(rel), e(rel), e(name), e(size), fmt, e(mean), '<u>游戏暂未使用</u>' if unused else ''))
            o.append('</div></div>')
        o.append('</section>')
    o += ['</main>', '<script>' + JS + '</script>', '</body>', '</html>', '']
    with open(os.path.join(ROOT, 'sc.html'), 'w', encoding='utf-8', newline='\r\n') as f:
        f.write('\n'.join(o))


if __name__ == '__main__':
    main()
