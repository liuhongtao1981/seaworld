// 海洋崛起 —— 第二部《群星余烬》的数据包，以及在两部之间切换数据的开关
// 第二部沿用第一部的全部系统（铺地块、放建筑、通路、班次、科技树、遗物……），所以数据表的结构和 data.js 完全一样。
// usePart(n) 把 D 上的这些表整体换成第 n 部的；sim.js、ui.js 里读 D.* 的代码不用关心现在是哪一部。
// 规则上真正不同的地方（消耗电力和冷却液、意识完整度、太空天气……）在 part2.js。设计见《宇宙篇设计.md》。
'use strict';

(() => {
  const KEYS = ['RES', 'FOODS', 'BASE_CAP', 'PER_CAPITA', 'PEOPLE', 'CATS', 'BUILD', 'ERAS', 'LAUNCH', 'CRAFT', 'TOOLS', 'HOOK_RANGE',
    'SHIPYARD', 'MILITARY', 'FISH_GEAR', 'MINE_LVL', 'ENERGY_SHIP', 'TECH', 'RELICS', 'EXPEDITION', 'DEBRIS', 'ISLANDS', 'FACTIONS', 'NAMES', 'SIGNAL'];

  // ---------------------------------------------------------------- 界面上随章节变化的文字
  // 第一部的这些字原来写死在 ui.js / main.js / world.js 里，搬到这里之后内容一字未改。
  const T1 = {
    tile: '浮力块',
    baseTitle: '⚓ 海上基地',
    popIcon: '👥', popTip: '人口 / 住房', popUnit: '人', popBtn: '人员',
    hpIcon: '❤️', hpName: '健康度', thirst: '（缺水！）', hunger: '（缺粮！）',
    weather: { clear: '☀️ 晴', cloudy: '⛅ 多云', rain: '🌧️ 雨', storm: '⛈️ 暴风雨' },
    order: ['water', 'fish', 'meat', 'veg', 'grain', 'fruit', 'meal', 'wood', 'scrap', 'gas', 'coal', 'iron', 'steel', 'power', 'reore', 'rare', 'uranium', 'nuke', 'seeds', 'animals', 'wfloats', 'floats', 'w_cannon', 'w_missile', 'w_drone', 'w_plasma', 'rifle', 'shell', 'rocket'],
    groupEnd: { meal: 1, gas: 1, nuke: 1, animals: 1, rifle: 1 },
    capName: { general: '通用', food: '食物', water: '淡水', coal: '煤', iron: '铁矿石', power: '电力', ammo: '弹药' },
    gatherBtn: '捕鱼', gatherIcon: '🎣', gatherAi: 'fish',
    stopIcon: '⚓', stopBtn: '停船', moving: '航行中', drifting: '漂泊中', stopToast: '已停船，随洋流漂泊',
    danger: '海域危险度', idle: '闲置工人', worker: '工人',
    noFloats: '没有浮力块：在工作台做木制的，或者由造船厂造钢制的',
    craftAt: '工作台制作', yard: '造船厂', yardTitle: '⚓ 船坞生产',
    shortStaff: '👷 这一班工人不足：救援求救者、征召土著或俘虏敌人，或者少开几班。',
    survivor: '落水求救者', school: '鱼群', sos: '🆘 ',
    landFar: '太远了，把基地开到岛边（6 格内）',
    landLog: (truck, name) => truck ? `探索队带着运输车登上了 ${name}……` : `探索队划着木筏登上了 ${name}……`,
    expBack: (name, got) => `探索队从 ${name} 带回了 ${got || '……什么都没带回（仓库满了）'}`,
    studyLog: (name, rp) => `搜索队在 ${name} 的废墟里翻出了旧文明的档案，科研点 +${rp}（科学家越多，收获越多）。`,
    relicHow: '只在它自己的那座遗迹岛上，要先打掉岛上的守军。',
    relicHow2: '在它自己的那座遗迹岛上',
    relicBar: '旧世界的遗物：有几项科技要先找到对应的手稿才能研究',
    logTitle: '📜 航海日志',
    noWeapon: '你没有可用的武器！建造弓箭塔等武器并配置战士',
  };
  const T2 = {
    tile: '舱板',
    baseTitle: '🛰️ 深空基地',
    popIcon: '🤖', popTip: '机体 / 充电位（含你自己）', popUnit: '台', popBtn: '机体',
    hpIcon: '🧠', hpName: '意识完整度', thirst: '（缺冷却液！）', hunger: '（断电！）',
    weather: { clear: '🌌 平静', cloudy: '🌞 太阳风', rain: '☄️ 微陨石雨', storm: '🌀 日冕风暴' },
    order: ['power', 'water', 'ice', 'prop', 'deut', 'he3', 'scrap', 'ore', 'steel', 'silicon', 'chip', 'rare', 'exotic', 'arms', 'floats'],
    groupEnd: { ice: 1, scrap: 1, floats: 1 },
    capName: { general: '通用', water: '冷却液', power: '电力' },
    gatherBtn: '采冰', gatherIcon: '🧊', gatherAi: null,
    stopIcon: '🛑', stopBtn: '停泊', moving: '变轨中', drifting: '随轨道漂移', stopToast: '推进器已关闭，随轨道漂移',
    danger: '残骸带密度', idle: '闲置工蜂', worker: '工蜂',
    noFloats: '没有舱板：选中意识核心拼一块，或由机体工坊生产',
    craftAt: '意识核心', yard: '机体工坊', yardTitle: '🏭 工坊生产', arms: '武备舱', armsTitle: '🧨 武备生产',
    shortStaff: '🐝 这一班工蜂不足：唤醒休眠的卫星、在机体工坊里造，或者少开几班。',
    survivor: '休眠的卫星', school: '冰晶云', sos: '📡 ',
    landFar: '太远了，把基地靠过去（6 格内）',
    landLog: (truck, name) => `探测机体飞向了 ${name}……`,
    expBack: (name, got) => `探测机体从 ${name} 带回了 ${got || '……什么都没带回（货舱满了）'}`,
    studyLog: (name, rp) => `你接入了 ${name} 里还通着电的存储阵列，科研点 +${rp}。`,
    relicHow: '搜索「母舰舰桥残骸」必得；探测其他残骸、捕获数据胶囊偶尔也能找到。',
    relicHow2: '搜索母舰舰桥残骸，或探测其他残骸时碰运气',
    relicBar: '人类留在太空里的遗物：有几项科技要先找到它们才能研究',
    logTitle: '📜 运行日志',
    noWeapon: '没有可用的武器：建造点防御炮（你自己能操纵一座，更多的要配哨卫）',
  };

  // ---------------------------------------------------------------- 第二部
  // 资源、建筑、科技整部共用；每个星区自己的东西（碎片、天体、日照、信号基线、离开的条件）在后面的 SECTORS 里。
  const P = {};
  P.RES = {
    power:   { name: '电力', icon: '⚡', cat: 'power' },
    water:   { name: '冷却液', icon: '💧', cat: 'water' },
    ice:     { name: '冰晶', icon: '🧊', cat: 'general' },
    prop:    { name: '反应质量', icon: '🫧', cat: 'general' },
    deut:    { name: '氘', icon: '⚛️', cat: 'general' },
    he3:     { name: '氦-3', icon: '🎈', cat: 'general' },
    scrap:   { name: '废金属', icon: '🔩', cat: 'general' },
    ore:     { name: '金属矿', icon: '⛏️', cat: 'general' },
    steel:   { name: '合金', icon: '🔗', cat: 'general' },
    silicon: { name: '硅晶', icon: '🔷', cat: 'general' },
    chip:    { name: '芯片', icon: '🧩', cat: 'general' },
    rare:    { name: '稀有金属', icon: '💎', cat: 'general' },
    exotic:  { name: '奇异物质', icon: '🌀', cat: 'general' },
    arms:    { name: '武器组件', icon: '🧰', cat: 'general' },
    floats:  { name: '舱板', icon: '🔳', cat: 'general' },
  };
  P.FOODS = [];                                  // 机体不吃东西
  P.BASE_CAP = { general: 60, water: 20, power: 30 };
  P.PER_CAPITA = { water: 0.1, food: 0, power: 0.3 };   // 每台机体（含你自己）每分钟
  P.PEOPLE = {
    worker:    { name: '工蜂', icon: '🐝', color: '#f5c46b' },
    soldier:   { name: '哨卫', icon: '🛡️', color: '#ff5470' },
    scholar:   { name: '线程', icon: '🧵', color: '#7ad7ff' },
    scientist: { name: '分身', icon: '👤', color: '#c88bff' },
  };
  P.CATS = [
    { id: 'survive',  name: '余烬' },
    { id: 'power',    name: '能源' },
    { id: 'industry', name: '工业' },
    { id: 'science',  name: '算力' },
    { id: 'storage',  name: '仓储' },
    { id: 'nav',      name: '航行' },
    { id: 'military', name: '防御' },
  ];
  // sig: 开工时每分钟发出的信号；sigCut: 压低信号；capCut: 压低信号上限；max: 最多造几座
  // sp: 第二部的建筑，由 render_space.js 按 style 绘制（没有素材图）。solar: 发电量 × 日照；keep: 不能拆；hidden: 不出现在建造栏
  P.BUILD = {
    // ---- 余烬
    core: { name: '意识核心', icon: '💠', cat: 'survive', w: 1, h: 1, ht: 22, color: '#3f5a8a', style: 'core', sp: 1, sig: 0.05,
      cost: {}, hidden: true, hero: true, unique: true, keep: true, craft: true, out: { rp: 4 }, solar: 1.2, storage: { power: 20 },
      desc: '你自己。舱壁上还贴着一小片帆板（日照下电力 +1.2/分），科研点 +4/分。可以在这里拼舱板、融冰、改装机械臂。' },
    solar: { name: '太阳能帆板', icon: '🪟', cat: 'survive', w: 1, h: 1, ht: 8, color: '#2a3f7a', style: 'solar', sp: 1,
      cost: { scrap: 4 }, solar: 2.5, desc: '日照下电力 +2.5/分（太阳风和日冕风暴时 ×1.5）；转进阴影区就不发电。' },
    dock: { name: '充电坞', icon: '🔌', cat: 'survive', w: 1, h: 1, ht: 14, color: '#6b7f8c', style: 'dock', sp: 1,
      cost: { scrap: 6 }, housing: 2, desc: '可以停放 2 台机体。' },
    hangar: { name: '机库', icon: '🔌', cat: 'survive', w: 2, h: 2, ht: 16, color: '#6b7f8c', style: 'dock', sp: 1, tech: 'refine',
      cost: { steel: 50, chip: 6 }, housing: 10, desc: '占地 4，可以停放 10 台机体。' },
    locker: { name: '储物舱', icon: '📦', cat: 'survive', w: 1, h: 1, ht: 12, color: '#7d8790', style: 'locker', sp: 1,
      cost: { scrap: 6 }, storage: { general: 50 }, desc: '通用 +50。' },
    armst: { name: '机械臂站', icon: '🦾', cat: 'survive', w: 1, h: 1, ht: 16, color: '#8a98bc', style: 'arm', sp: 1, sig: 0.02,
      cost: { scrap: 8 }, workers: 1, out: { ice: 1.5 }, desc: '1 台工蜂操纵机械臂，从身边掠过的碎屑里筛出冰晶，+1.5/分。' },

    // ---- 能源
    rtg: { name: '同位素电池', icon: '☢️', cat: 'power', w: 2, h: 2, ht: 20, color: '#5f9a6a', style: 'rtg', sp: 1, sig: 0.15, tech: 'rtg',
      cost: { steel: 20, scrap: 20 }, out: { power: 10 }, desc: '占地 4，不需要燃料也不看日照，电力 +10/分。' },
    sarray: { name: '帆板阵列', icon: '🪟', cat: 'power', w: 3, h: 2, ht: 12, color: '#2a3f7a', style: 'solar', sp: 1, sig: 0.03, tech: 'panels',
      cost: { steel: 15, silicon: 10 }, solar: 22, desc: '占地 6，日照下电力 +22/分。' },
    dfusion: { name: '氘聚变堆', icon: '🔆', cat: 'power', w: 3, h: 2, ht: 30, color: '#d08a4a', style: 'fusion', sp: 1, sig: 0.5, tech: 'dfusion',
      cost: { steel: 150, chip: 30 }, workers: 1, in: { deut: 0.5 }, out: { power: 100 }, desc: '氘 0.5 → 电 100 /分，不看日照。信号很强：稳定值 +25。' },
    hfusion: { name: '氦-3 聚变堆', icon: '🔆', cat: 'power', w: 4, h: 2, ht: 34, color: '#e0b060', style: 'fusion', sp: 1, sig: 0.5, tech: 'he3',
      cost: { steel: 300, chip: 60, rare: 20 }, workers: 2, in: { he3: 0.5 }, out: { power: 400 }, desc: '占地 8，氦-3 0.5 → 电 400 /分。信号和氘聚变堆一样强，电多四倍。' },
    ringf: { name: '环形聚变阵', icon: '⭕', cat: 'power', w: 5, h: 2, ht: 38, color: '#ffd0a0', style: 'fusion', sp: 1, sig: 2, tech: 'ringf',
      cost: { steel: 600, chip: 120, rare: 60, exotic: 10 }, workers: 3, in: { deut: 2, he3: 1 }, out: { power: 2000 }, desc: '占地 10，氘 2 + 氦-3 1 → 电 2000 /分。开着它，信号的稳定值直接到顶。' },

    // ---- 工业
    smelter: { name: '熔炼舱', icon: '🔥', cat: 'industry', w: 2, h: 2, ht: 26, color: '#a35b45', style: 'smelter', sp: 1, sig: 0.25, tech: 'smelt',
      cost: { scrap: 30 }, workers: 2, in: { scrap: 8, power: 6 }, out: { steel: 4 }, desc: '废金属 8 + 电 6 → 合金 4 /分。' },
    electro: { name: '电解舱', icon: '🫧', cat: 'industry', w: 2, h: 1, ht: 20, color: '#5fb3c9', style: 'tanks', sp: 1, sig: 0.05, tech: 'electro',
      cost: { scrap: 20 }, workers: 1, in: { ice: 6, power: 4 }, out: { water: 4, prop: 2 }, desc: '冰晶 6 + 电 4 → 冷却液 4、反应质量 2 /分。' },
    dronefab: { name: '机体工坊', icon: '🏭', cat: 'industry', w: 3, h: 2, ht: 26, color: '#4c8a8f', style: 'fab', sp: 1, sig: 0.15, tech: 'drones',
      cost: { steel: 25, scrap: 20 }, workers: 1, idle: { power: 2 }, queue: 'shipyard', desc: '生产工蜂和舱板。' },
    segyard: { name: '舱段船坞', icon: '🏗️', cat: 'industry', w: 3, h: 3, ht: 30, color: '#c9a23a', style: 'yard', sp: 1, sig: 0.2, tech: 'wafer',
      cost: { steel: 80, chip: 6 }, workers: 2, idle: { power: 4 }, queue: 'shipyard', qrate: 2,
      desc: '占地 9。整段整段地造舱板，还能把冰压成推进剂装罐。它和机体工坊共用一条生产队列，一座顶两座机体工坊。' },
    wafer: { name: '晶圆舱', icon: '🧩', cat: 'industry', w: 2, h: 2, ht: 24, color: '#7a5fa6', style: 'clean', sp: 1, sig: 0.2, tech: 'wafer',
      cost: { steel: 30 }, workers: 2, in: { silicon: 4, power: 12 }, out: { chip: 1 }, desc: '硅晶 4 + 电 12 → 芯片 1 /分。' },
    orefine: { name: '精炼舱', icon: '⚗️', cat: 'industry', w: 2, h: 2, ht: 26, color: '#8a7a6a', style: 'smelter', sp: 1, sig: 0.25, tech: 'refine',
      cost: { steel: 40, chip: 4 }, workers: 2, in: { ore: 10, power: 8 }, out: { steel: 6, silicon: 1 }, desc: '金属矿 10 + 电 8 → 合金 6、硅晶 1 /分。' },
    minebay: { name: '着陆采矿坞', icon: '📡', cat: 'industry', w: 2, h: 2, ht: 24, color: '#6a7a9a', style: 'uplink', sp: 1, sig: 0.3, tech: 'possess',
      cost: { steel: 60, chip: 10 }, workers: 2, in: { power: 10 }, out: { ore: 6, ice: 3 },
      desc: '把意识投到天体表面的采矿机上，挖出来的东西用质量投射器抛回轨道：电 10 → 金属矿 6、冰晶 3 /分。' },
    deutsep: { name: '氘分离塔', icon: '⚛️', cat: 'industry', w: 2, h: 1, ht: 30, color: '#7a9ad0', style: 'tanks', sp: 1, sig: 0.1, tech: 'dfusion',
      cost: { steel: 50, chip: 8 }, workers: 1, in: { ice: 8, power: 6 }, out: { deut: 1 }, desc: '冰晶 8 + 电 6 → 氘 1 /分。火星极冠的冰里氘特别多，在那里也能直接采到。' },
    propfab: { name: '推进剂工厂', icon: '🫧', cat: 'industry', w: 2, h: 2, ht: 26, color: '#5fb3c9', style: 'tanks', sp: 1, sig: 0.15, tech: 'dfusion',
      cost: { steel: 80, chip: 10 }, workers: 2, in: { ice: 15, power: 20 }, out: { prop: 10 }, desc: '冰晶 15 + 电 20 → 反应质量 10 /分。越往外走，每次转移要的反应质量越多。' },
    gasbay: { name: '采气坞', icon: '🎈', cat: 'industry', w: 2, h: 2, ht: 24, color: '#c9a070', style: 'uplink', sp: 1, sig: 0.3, tech: 'he3', only: 'gas',
      cost: { steel: 120, chip: 24, rare: 10 }, workers: 2, in: { power: 15 }, out: { he3: 1, deut: 2 }, desc: '把采集帆放进气态巨行星的大气里：电 15 → 氦-3 1、氘 2 /分。只在木星附近能用，离开木星就停工。' },

    // ---- 算力
    lab: { name: '分析舱', icon: '🔬', cat: 'science', w: 2, h: 2, ht: 30, color: '#5f8fbf', style: 'lab', sp: 1, sig: 0.15, tech: 'analysis',
      cost: { steel: 20, chip: 4 }, workers: 1, in: { power: 6 }, research: 6, desc: '科研点 +6/分。' },
    scope: { name: '观测台', icon: '🔭', cat: 'science', w: 2, h: 2, ht: 30, color: '#5f7fbf', style: 'lab', sp: 1, sig: 0.05, tech: 'observe',
      cost: { steel: 60, chip: 16, rare: 6 }, workers: 1, in: { power: 8 }, research: 12, desc: '科研点 +12/分。' },
    node: { name: '算力节点', icon: '🧵', cat: 'science', w: 2, h: 2, ht: 24, color: '#3fa0a0', style: 'clean', sp: 1, sig: 0.1, tech: 'compute',
      cost: { steel: 80, chip: 30 }, idle: { power: 6 }, housing: 20, desc: '可以运行 20 条线程（在机体工坊里展开）。每条线程让科研点 +0.3/分，要有分析舱或观测台在工作。常驻耗电 6/分。' },
    vault: { name: '记忆库', icon: '🗄️', cat: 'science', w: 2, h: 2, ht: 26, color: '#8a6ad0', style: 'clean', sp: 1, sig: 0.05, tech: 'compute', unique: true,
      cost: { steel: 100, chip: 40, rare: 10 }, idle: { power: 10 }, computeBoost: 0.5, desc: '存放找到的真相碎片。研发速度 +50%。只能造一座，常驻耗电 10/分。' },

    // ---- 仓储
    cell: { name: '蓄电池', icon: '🔋', cat: 'storage', w: 1, h: 1, ht: 14, color: '#3fd0a0', style: 'cell', sp: 1,
      cost: { scrap: 8 }, storage: { power: 60 }, desc: '电力 +60。阴影区里全靠它。' },
    tankc: { name: '冷却液罐', icon: '🛢️', cat: 'storage', w: 1, h: 1, ht: 18, color: '#4f9fc0', style: 'tank1', sp: 1,
      cost: { scrap: 8 }, storage: { water: 80 }, desc: '冷却液 +80。' },
    icetank: { name: '冰罐', icon: '🧊', cat: 'storage', w: 1, h: 1, ht: 18, color: '#bfe6f0', style: 'tank1', sp: 1, tech: 'electro',
      cost: { scrap: 10 }, store: { ice: 200 }, desc: '冰晶 +200。电解、分离氘、造推进剂都要大量的冰。' },
    gastank: { name: '气罐', icon: '🧯', cat: 'storage', w: 2, h: 2, ht: 24, color: '#d0a45a', style: 'gastank', sp: 1, tech: 'smelt',
      cost: { steel: 40, scrap: 10 }, store: { prop: 1500, deut: 300, he3: 300 }, desc: '占地 4，反应质量 +1500、氘 +300、氦-3 +300。转移要的反应质量放在这里最省地方。' },
    hold: { name: '货舱', icon: '🏬', cat: 'storage', w: 2, h: 2, ht: 22, color: '#6a7a8a', style: 'locker', sp: 1, tech: 'smelt',
      cost: { steel: 15, scrap: 15 }, storage: { general: 300 }, desc: '通用 +300。' },
    bighold: { name: '重型货舱', icon: '🏬', cat: 'storage', w: 3, h: 2, ht: 26, color: '#5a6a7a', style: 'locker', sp: 1, tech: 'refine',
      cost: { steel: 80, chip: 4 }, storage: { general: 1200 }, desc: '占地 6，通用 +1200。往外走，每次转移要的反应质量越来越多，得有地方放。' },
    supercap: { name: '电容阵列', icon: '🔋', cat: 'storage', w: 2, h: 2, ht: 20, color: '#00c8e0', style: 'cell', sp: 1, tech: 'panels',
      cost: { steel: 20, silicon: 10 }, storage: { power: 600 }, desc: '电力 +600。' },
    sstore: { name: '超导储能', icon: '🔋', cat: 'storage', w: 3, h: 2, ht: 24, color: '#b080ff', style: 'cell', sp: 1, tech: 'he3',
      cost: { steel: 150, chip: 30, rare: 15 }, storage: { power: 10000 }, desc: '占地 6，电力 +10000。跃迁充能要一次拿出两万度电。' },

    // ---- 航行
    grab: { name: '捕获臂', icon: '🕸️', cat: 'nav', w: 1, h: 1, ht: 12, color: '#c0b080', style: 'arm', sp: 1, sig: 0.02, tech: 'salvage',
      cost: { scrap: 10 }, autoSalvage: 5, desc: '自动捕获 5 格内飘过的碎片。' },
    coldjet: { name: '冷气推进器', icon: '💨', cat: 'nav', w: 1, h: 1, ht: 12, color: '#bfe9ff', style: 'thruster', sp: 1, sig: 0.3, tech: 'electro',
      cost: { scrap: 12 }, thrust: 3, fuel: { prop: 2 }, desc: '推力 3，变轨时耗反应质量 2/分（反应质量由电解舱生产，没有就开不动）。有了它才能主动靠近远处的残骸。' },
    ion: { name: '离子推进器', icon: '🌀', cat: 'nav', w: 1, h: 1, ht: 14, color: '#3fa0d0', style: 'thruster', sp: 1, sig: 0.5, tech: 'ion',
      cost: { steel: 10, chip: 2 }, thrust: 8, fuel: { power: 6 }, desc: '推力 8，变轨时耗电 6/分，不用反应质量。' },
    transfer: { name: '聚变转移引擎', icon: '🚀', cat: 'nav', w: 2, h: 2, ht: 30, color: '#8a5cff', style: 'thruster', sp: 1, sig: 2, tech: 'transfer', max: 3,
      cost: { steel: 120, chip: 20 }, thrust: 60, fuel: { prop: 10 }, desc: '推力 60（变轨耗反应质量 10/分）。前往下一个星区必需，越往外走要的台数越多（最多 3 台）。点火时信号很强。' },
    probebay: { name: '自主探测坞', icon: '🛰️', cat: 'nav', w: 2, h: 1, ht: 16, color: '#c0a060', style: 'probebay', sp: 1, sig: 0.05, tech: 'auto',
      cost: { steel: 60, chip: 12 }, workers: 1, idle: { power: 3 }, autoLand: 1,
      desc: '自主机体会自己飞去探测 6 格内还有东西的天体，不用你一次次派。每座探测坞同时派出一队；容易塌的残舱它们不去。' },
    jumpcore: { name: '引力跃迁核心', icon: '🌌', cat: 'nav', w: 2, h: 2, ht: 30, color: '#a56bff', style: 'jumpcore', sp: 1, sig: 0.2, tech: 'jump', max: 4,
      cost: { steel: 300, chip: 80, rare: 40, exotic: 25 }, idle: { power: 20 }, desc: '把时空折起来的东西。要四台，再加一座深空方舟舰桥，才能离开太阳系。充能期间任何一台被毁，都得重来。' },
    arkbridge: { name: '深空方舟舰桥', icon: '🛸', cat: 'nav', w: 3, h: 3, ht: 46, color: '#3f5a8a', style: 'arkbridge', sp: 1, sig: 0.1, tech: 'ark', unique: true,
      cost: { steel: 500, chip: 150, rare: 60, exotic: 20 }, workers: 4, idle: { power: 30 }, desc: '占地 9。跃迁时四台核心由它统一指挥。只能造一座。' },

    // ---- 防御与隐匿
    pdc: { name: '点防御炮', icon: '🔫', cat: 'military', w: 1, h: 1, ht: 16, color: '#707a8a', style: 'gun', sp: 1, tech: 'defense',
      cost: { steel: 12 }, weapon: { dmg: 3, crew: 1, power: 4 }, desc: '伤害 3/秒，需 1 台哨卫操纵（你自己也能操纵一座），开火时耗电 4/分。' },
    rail: { name: '轨道炮', icon: '🎯', cat: 'military', w: 2, h: 1, ht: 18, color: '#5a6a8a', style: 'gun', sp: 1, tech: 'rail',
      cost: { steel: 40, chip: 6 }, weapon: { dmg: 14, crew: 2, power: 30 }, desc: '伤害 14/秒，需 2 台哨卫，开火时耗电 30/分。' },
    plate: { name: '装甲板', icon: '🛡️', cat: 'military', w: 1, h: 1, ht: 6, color: '#7a8a9a', style: 'plate', sp: 1, tech: 'defense',
      cost: { steel: 15 }, armor: 100, desc: '基地耐久 +100。不需要通路。' },
    radiator: { name: '冷辐射板', icon: '♨️', cat: 'military', w: 1, h: 1, ht: 10, color: '#3a2a2e', style: 'radiator', sp: 1, tech: 'stealth',
      cost: { steel: 8 }, sigCut: 0.2, desc: '把废热朝背阳面排掉：信号的稳定值 −10。' },
    cloak: { name: '伪装壳', icon: '🥚', cat: 'military', w: 2, h: 2, ht: 22, color: '#2b2e36', style: 'cloak', sp: 1, tech: 'cloak', max: 2,
      cost: { steel: 40, chip: 8 }, idle: { power: 4 }, capCut: 15, desc: '让基地在远处看起来像一块普通残骸：信号上限 −15。最多 2 个，常驻耗电 4/分。' },
    emp: { name: '电磁脉冲阵', icon: '🌩️', cat: 'military', w: 2, h: 2, ht: 22, color: '#6a8ad0', style: 'gun', sp: 1, tech: 'emp',
      cost: { steel: 120, chip: 30, rare: 10, arms: 2 }, weapon: { dmg: 45, crew: 3, power: 80 }, desc: '伤害 45/秒，需 3 台哨卫，开火时耗电 80/分。要 2 件武器组件（武备舱生产）。' },
    armory: { name: '武备舱', icon: '🧨', cat: 'military', w: 3, h: 2, ht: 22, color: '#6a5a6a', style: 'armory', sp: 1, sig: 0.15, tech: 'emp',
      cost: { steel: 100, chip: 20 }, workers: 2, idle: { power: 4 }, queue: 'military', desc: '占地 6，生产武器组件。电磁脉冲阵和粒子长矛都要用。' },
    lance: { name: '粒子长矛', icon: '🔱', cat: 'military', w: 3, h: 2, ht: 24, color: '#c080ff', style: 'gun', sp: 1, tech: 'lance',
      cost: { steel: 300, chip: 80, rare: 40, exotic: 8, arms: 6 }, weapon: { dmg: 200, crew: 4, power: 300 }, desc: '伤害 200/秒，需 4 台哨卫，开火时耗电 300/分。用它们自己的材料造的，另要 6 件武器组件。' },
    shield: { name: '偏导护盾', icon: '🔰', cat: 'military', w: 2, h: 2, ht: 22, color: '#5fd0c0', style: 'shield', sp: 1, tech: 'shield', blocks: 120,
      cost: { steel: 200, chip: 50, rare: 25 }, armor: 300, idle: { power: 10 }, desc: '基地耐久 +300；挡下一次裁定打击，之后要充能 120 秒；在辐射带里护住意识完整度。常驻耗电 10/分。' },
    decoy: { name: '诱饵信标', icon: '🏮', cat: 'military', w: 1, h: 1, ht: 12, color: '#d05a4a', style: 'decoy', sp: 1, tech: 'observe',
      cost: { steel: 20, chip: 4 }, desc: '一次性：巡猎体靠近时自己亮起来，把它引走，然后烧掉。' },
  };
  // 信号：稳定值 = （各建筑的 sig 之和 − 冷辐射板）× k，实际值按 tau 分钟的节奏向它靠拢
  P.SIGNAL = { k: 50, tau: 15, needle: 30, hunter: 60, strike: 90, cancel: 85, warn: 60, calm: 20,
    observe: 60, bump: 10, kill: 4, battle: 1, needleCd: 420 };
  P.ERAS = [['boot', '余烬时代'], ['smelt', '拾荒时代'], ['wafer', '轨道工业时代'], ['transfer', '深空时代'], ['observe', '隐匿时代'], ['jump', '跃迁时代']];

  P.CRAFT = [
    { id: 'panel', name: '应急舱板', icon: '🔳', cost: { scrap: 8 }, give: { floats: 1 }, desc: '把舱壁碎片敲平、铆在一起，用来扩建。' },
    { id: 'melt', name: '融冰取液', icon: '💧', cost: { ice: 4 }, give: { water: 3 }, desc: '用核心的余热把冰晶化成冷却液。' },
    { id: 'arm1', name: '校准机械臂', icon: '🦾', cost: { scrap: 6 }, tool: 'arm1', desc: '采冰更稳，一次能抓更多。' },
    { id: 'hook', name: '牵引钩', icon: '⛓️', cost: { scrap: 10 }, hook: 1, tech: 'salvage', desc: '捕获距离 4 → 7 格。' },
    { id: 'beam', name: '牵引束', icon: '📡', cost: { steel: 10, chip: 2 }, hook: 2, tech: 'wafer', desc: '捕获距离 → 11 格，捕获更快。' },
  ];
  P.TOOLS = {
    arm0: { name: '旧机械臂', chance: 0.55, catch: [1, 2] },
    arm1: { name: '校准过的机械臂', chance: 0.85, catch: [2, 3] },
  };
  P.HOOK_RANGE = [4, 7, 11];
  P.HOOK_NAME = ['机械臂', '牵引钩', '牵引束'];
  P.SHIPYARD = [
    { id: 'bee', name: '工蜂', icon: '🐝', cost: { steel: 6, scrap: 4 }, time: 40, pop: { worker: 1 }, desc: '一台新的工蜂机体（要有空的充电位）。' },
    { id: 'guard', name: '哨卫', icon: '🛡️', cost: { steel: 10, chip: 1 }, time: 50, pop: { soldier: 1 }, tech: 'defense', desc: '操纵武器的机体（要有空的充电位）。' },
    { id: 'thread', name: '线程 ×10', icon: '🧵', cost: { chip: 4, power: 30 }, time: 30, pop: { scholar: 10 }, tech: 'compute', desc: '在算力节点里展开 10 条线程（要有空位）。每条让科研点 +0.3/分。' },
    { id: 'clone', name: '分身', icon: '👤', cost: { chip: 30, rare: 10 }, time: 120, pop: { scientist: 1 }, tech: 'compute', desc: '你的一个分身：科研点 +8/分，搜索遗物时收获更多（要有空位）。' },
    { id: 'float', name: '舱板', icon: '🔳', cost: { steel: 4, power: 4 }, time: 10, give: { floats: 1 }, desc: '合金舱板。' },
    { id: 'float10', name: '舱板 ×10', icon: '🔳', cost: { steel: 40, power: 40 }, time: 80, give: { floats: 10 }, desc: '批量生产。' },
    { id: 'seg', name: '预制舱段', icon: '🔳', cost: { steel: 75, power: 60 }, time: 100, give: { floats: 25 }, at: 'segyard', desc: '舱板 +25，比零拼省四分之一的合金。' },
    { id: 'ptank', name: '转移燃料罐', icon: '🫧', cost: { ice: 100, steel: 6, power: 50 }, time: 60, give: { prop: 60 }, at: 'segyard', desc: '把冰压成推进剂装罐：反应质量 +60。' },
  ];
  // 武备舱的生产（对应第一部的军用工业中心）
  P.MILITARY = [
    { id: 'arms', name: '武器组件', icon: '🧰', cost: { steel: 30, chip: 4, power: 20 }, time: 45, give: { arms: 1 }, tech: 'emp', desc: '重武器的炮管、线圈和供弹机构。' },
    { id: 'arms5', name: '武器组件 ×5', icon: '🧰', cost: { steel: 150, chip: 20, power: 100 }, time: 200, give: { arms: 5 }, desc: '批量生产。' },
  ];
  P.FISH_GEAR = []; P.MINE_LVL = []; P.ENERGY_SHIP = { cap: 1, rate: 0 };

  P.TECH = {
    boot:     { name: '自检', cost: 0, col: 0, pre: [], desc: '意识核心、太阳能帆板、充电坞、储物舱、机械臂站、蓄电池、冷却液罐。' },
    salvage:  { name: '残骸回收', cost: 15, col: 1, pre: ['boot'], desc: '捕获臂、牵引钩。' },
    electro:  { name: '电解', cost: 20, col: 1, pre: ['boot'], desc: '电解舱（冰晶变成冷却液和反应质量）、冷气推进器、冰罐。' },
    smelt:    { name: '熔炼', cost: 40, col: 2, pre: ['salvage'], desc: '熔炼舱、货舱、气罐。' },
    drones:   { name: '机体制造', cost: 70, col: 3, pre: ['smelt'], desc: '机体工坊：工蜂、合金舱板。' },
    panels:   { name: '帆板阵列', cost: 80, col: 3, pre: ['smelt'], desc: '帆板阵列、电容阵列。' },
    rtg:      { name: '同位素电源', cost: 110, col: 3, pre: ['smelt', 'electro'], desc: '同位素电池：阴影区里也发电。' },
    defense:  { name: '点防御', cost: 90, col: 3, pre: ['smelt'], desc: '点防御炮、装甲板；机体工坊可以造哨卫。' },
    stealth:  { name: '冷辐射', cost: 100, col: 3, pre: ['smelt', 'electro'], desc: '冷辐射板：压低信号。' },
    wafer:    { name: '晶圆工艺', cost: 140, col: 4, pre: ['drones', 'panels'], desc: '晶圆舱、舱段船坞、牵引束。' },
    analysis: { name: '数据分析', cost: 180, col: 5, pre: ['wafer'], desc: '分析舱。' },
    ion:      { name: '离子推进', cost: 200, col: 5, pre: ['wafer'], desc: '离子推进器。' },
    cloak:    { name: '伪装', cost: 220, col: 5, pre: ['stealth', 'wafer'], desc: '伪装壳：压低信号的上限。' },
    rail:     { name: '电磁轨道', cost: 260, col: 5, pre: ['defense', 'wafer'], desc: '轨道炮。' },
    transfer: { name: '聚变转移', cost: 450, col: 6, pre: ['ion', 'analysis', 'rtg'], desc: '聚变转移引擎。离开地球残骸带，前往月球。' },
    refine:   { name: '矿石精炼', cost: 500, col: 7, pre: ['transfer'], desc: '精炼舱：把金属矿炼成合金和硅晶；重型货舱。金属矿要到月球才有。' },
    possess:  { name: '远程附身', cost: 700, col: 8, pre: ['refine'], desc: '着陆采矿坞：把意识投到天体表面的机体上。' },
    dfusion:  { name: '氘聚变', cost: 900, col: 9, pre: ['possess'], desc: '氘分离塔、氘聚变堆。离太阳远了，帆板不够用；氘要到火星才多起来。' },
    auto:     { name: '自主机体', cost: 1200, col: 10, pre: ['dfusion'], desc: '自主探测坞：机体自己去探测附近的天体。' },
    observe:  { name: '深空观测', cost: 1500, col: 11, pre: ['auto'], desc: '观测台、诱饵信标。' },
    emp:      { name: '电磁脉冲', cost: 1400, col: 11, pre: ['rail', 'dfusion'], desc: '武备舱（生产武器组件）、电磁脉冲阵。' },
    compute:  { name: '算力网络', cost: 1800, col: 12, pre: ['observe'], desc: '算力节点、记忆库；机体工坊可以展开线程、分出分身。' },
    he3:      { name: '氦-3 聚变', cost: 2200, col: 12, pre: ['observe'], desc: '采气坞（只在木星）、氦-3 聚变堆、超导储能。' },
    xeno:     { name: '异种语言学', cost: 2800, col: 13, pre: ['he3'], desc: '读得懂它们的话了：击毁听针不再抬高信号，还能回收一点奇异物质。' },
    shield:   { name: '偏导护盾', cost: 2600, col: 13, pre: ['emp', 'he3'], desc: '偏导护盾：挡得住一次裁定打击。' },
    lance:    { name: '粒子长矛', cost: 3500, col: 14, pre: ['xeno', 'emp'], desc: '粒子长矛。' },
    ringf:    { name: '环形聚变', cost: 4000, col: 14, pre: ['xeno'], desc: '环形聚变阵。' },
    jump:     { name: '引力跃迁', cost: 6000, col: 15, pre: ['ringf', 'shield'], desc: '引力跃迁核心。弯曲时空——它们等的就是这个。' },
    ark:      { name: '深空方舟', cost: 5000, col: 16, pre: ['jump'], desc: '深空方舟舰桥。' },
  };
  // sector: 只在这个星区能找到；siteOnly: 只能在遗物所在的那个天体上找到；mem: 找到时播放的记忆回放（cutscene.js）
  P.RELICS = {
    blackbox: { name: '母舰黑匣子', icon: '📼', tech: 'transfer', sector: 1, mem: 'mem1', frag: '41 秒',
      story: '舰桥最后的记录。四台反重力引擎的功率条一根根升满——然后是一段空白，计时器在走。第 41 秒，光落了下来。<br>它们不是路过。它们一直在等这个信号。' },
    apollo: { name: '阿波罗下降级', icon: '🌔', tech: 'possess', sector: 2, siteOnly: true, mem: 'mem2', frag: '19 天',
      story: '人类第一次离开地球时留下的着陆器，金箔还亮着。旧世界的月面基地撤离前，把最后的日志封进了它的储物格——他们想让它和那些脚印放在一起。<br>日志第 1 天：月球背面，引力引擎点火成功。第 19 天：两极的冰盖开始融化。<br>大洪水不是天灾，是警告。而第一次点火的船员名单里，有你。' },
    zhurong: { name: '祝融号火星车', icon: '🚙', tech: 'auto', sector: 3, siteOnly: true, mem: 'mem3', frag: '没有人了',
      story: '人类送上火星的第一批车里的一台，太阳翼像蝴蝶一样张着。殖民地把它从乌托邦平原接上轨道，放进了陈列舱。<br>最后一个人把最后一次广播录进了它的存储器——它是这里最老的东西，她觉得它最可能被人找到。<br>「我们没有被发现。我们只是……没有人了。」<br>不碰引力，它们就看不见你。但躲着活，也会死。' },
    hubble: { name: '哈勃主镜', icon: '🔭', tech: 'observe', sector: 4, siteOnly: true, mem: 'mem4', frag: '不是第一个',
      story: '一面两米四的老镜子。有人把它从近地轨道一路拖到小行星带，架成了观测站。<br>它最后对准的不是星星，是带里的一艘船——不是人造的。船上留着一张星图：几十个世界，每一个旁边都标着同一个符号，每一个都已经不在了。<br>地球不是第一个。它们的共同点，只有引力引擎。' },
    pioneer: { name: '先驱者镀金板', icon: '🏷️', tech: 'xeno', sector: 5, siteOnly: true, mem: 'mem5', frag: '静默律',
      story: '人类写给陌生人的第一封信：两个人，一张星图，一条从第三颗行星出发的线。<br>采气站的人把先驱者 10 号拦了下来，在镀金板的背面一行行对照着刻——他们抓到过一根听针。<br>译出来只有一句话：凡弯曲时空者，归零。沿着指令链一直往上，尽头是一座空了六千万年的大厅。<br>新神不是神。是一条没有人能关掉的规则。' },
    voyager: { name: '旅行者金唱片', icon: '📀', tech: 'jump', sector: 6, siteOnly: true, mem: 'mem6', frag: '原因',
      story: '五十五种语言的问候，一百多张图片，九十分钟的音乐。<br>你把它对着那只环放了一遍。环的内侧亮了，放给你看的是它们造物主的母星系：被自己的引力工程撕开了一道口子，口子还在长。<br>它们怕的不是我们。是我们会变成它们的造物主。' },
  };
  for (const id in P.RELICS) P.TECH[P.RELICS[id].tech].need = id;
  P.EXPEDITION = { time: 10, relicChance: 0.1, capsuleChance: 0.06, truckTech: '_none', truckBonus: 1 };

  P.FACTIONS = D.FACTIONS;

  // ---------------------------------------------------------------- 星区
  // 每个星区是一张独立的「海面」。useSector(n) 把碎片表、天体表、离开的条件和几句界面文字换成那个星区的。
  //   sun: 日照的倍率；sigBase: 信号基线（什么都不开也有这么多）；bg: 远景的画法（render_space.js）
  //   pick: 远处刷哪种天体的权重；start: 刚到时身边一定有的两种；relic: 这个星区的遗物
  //   leave: 离开的条件；next: 下一个星区（还没做的写在 teaser 里）；wx: 这个星区里换了规则的天气
  //   patrol: 听针不管有没有信号都会来，两次之间隔这么多秒；hunterLv: 巡猎体的等级加成
  // 天体的 look: 画成什么样（不写就用自己的 id）；risk: 探测时出事的概率；once: 遗物找到之后不再出现
  const deb = (id, name, w, loot) => ({ id, name, w, loot });
  P.SECTORS = {
    1: { id: 1, ord: '第一星区', name: '地球残骸带', sun: 1, sigBase: 0, bg: 'belt', relic: 'blackbox', next: 2,
      leave: { transfer: 1, prop: 200, tiles: 30, pop: 6 },
      debris: [
        deb('sp_plate', '舱壁碎片', 30, { scrap: [2, 4] }), deb('sp_truss', '断裂的桁架', 20, { scrap: [3, 6] }),
        deb('sp_ice', '冰晶块', 16, { ice: [2, 5] }), deb('sp_cell', '旧电池', 9, { power: [3, 8] }),
        deb('sp_tank', '冷却剂罐', 9, { water: [2, 4] }), deb('sp_panel', '帆板残片', 8, { silicon: [1, 3], scrap: [0, 2] }),
        deb('sp_cargo', '密封货柜', 7, { scrap: [2, 5], steel: [0, 3], chip: [0, 1], floats: [0, 1] }), deb('capsule', '数据胶囊', 5, { rp: [4, 12] }),
      ],
      islands: {
        wreck: { name: '卫星坟场', color: '#8f8a7a', desc: '成百上千颗失效的卫星缠在一起，可以拆出废金属和硅晶', pool: { scrap: [80, 160], silicon: [10, 30] }, per: { scrap: [15, 25], silicon: [2, 6] } },
        comet: { name: '彗核碎块', color: '#9fd8e8', icon: '☄️', desc: '一大块脏冰，可以凿下冰晶', pool: { ice: [80, 160] }, per: { ice: [18, 30] } },
        hull:  { name: '母舰残段', color: '#6d7f8a', desc: '你那座空天母舰的一段，里面还有合金、芯片和没用过的舱板', pool: { steel: [20, 50], chip: [3, 8], floats: [2, 5] }, per: { steel: [5, 10], chip: [1, 2], floats: [0, 2] } },
        relic: { name: '母舰舰桥残骸', color: '#4a5560', icon: '📼', desc: '舰桥的残骸，应急灯还在一闪一闪',
          intro: '应急灯还在闪。里面的存储阵列也许还通着电。', hint: '残骸深处有一只橙色的匣子——<b>黑匣子</b>。', search: '🔦 搜索残骸', done: '这里已经搜索过了。' },
      },
      pick: [['wreck', 0.4], ['comet', 0.32], ['hull', 0.2], ['relic', 0.08]], start: ['comet', 'wreck'],
      names: ['低轨', '近地点', '环带内侧', '环带外侧', '晨昏线', '背阳面', '同步轨道', '拉格朗日点'],
      goal: '建好聚变转移引擎，攒够反应质量，点火离开地球残骸带' },
    2: { id: 2, ord: '第二星区', name: '月球', sun: 1, sigBase: 5, bg: 'moon', relic: 'apollo', next: 3,
      leave: { transfer: 1, prop: 600, tiles: 45, pop: 10 },
      debris: [
        deb('sp_rock', '月岩', 28, { ore: [2, 5] }), deb('sp_plate', '舱壁碎片', 14, { scrap: [2, 4] }), deb('sp_truss', '断裂的桁架', 10, { scrap: [3, 6] }),
        deb('sp_ice', '冰晶块', 12, { ice: [2, 5] }), deb('sp_cell', '旧电池', 8, { power: [3, 8] }), deb('sp_tank', '冷却剂罐', 6, { water: [2, 4] }),
        deb('sp_panel', '帆板残片', 8, { silicon: [2, 4] }), deb('sp_cargo', '密封货柜', 8, { steel: [1, 4], chip: [0, 2], floats: [0, 1] }), deb('capsule', '数据胶囊', 5, { rp: [8, 20] }),
      ],
      islands: {
        rock:  { name: '月岩碎块', color: '#8d8d92', icon: '🌑', look: 'rock', desc: '地球碎裂时砸起来的月面岩石，可以凿下金属矿和硅晶', pool: { ore: [100, 200], silicon: [15, 40] }, per: { ore: [18, 30], silicon: [3, 7] } },
        comet: { name: '极区冰块', color: '#9fd8e8', icon: '☄️', desc: '从月球南极的永夜坑里崩出来的冰', pool: { ice: [100, 200] }, per: { ice: [20, 32] } },
        hull:  { name: '月轨站残舱', color: '#6d7f8a', risk: 0.2, desc: '旧世界月球轨道站的一截，里面还有合金、芯片和舱板。舱壁已经很脆，探测时可能塌', pool: { steel: [40, 90], chip: [6, 14], floats: [3, 8] }, per: { steel: [8, 14], chip: [1, 3], floats: [0, 2] } },
        relic: { name: '静海碎块', color: '#8d8d92', icon: '🚩', look: 'apollo', once: true, desc: '一整块被掀进轨道的月面，上面立着一座四条腿的金色着陆器，旁边还有脚印',
          intro: '着陆器的金箔还亮着。那些脚印三百多年没有被风吹过。', hint: '储物格里塞着一只不属于那个年代的<b>数据匣</b>。', search: '🚩 登上碎块', done: '这里已经看过了。你没有碰那些脚印。', at: ' 上' },
      },
      pick: [['rock', 0.4], ['comet', 0.3], ['hull', 0.22], ['relic', 0.08]], start: ['rock', 'comet'],
      names: ['近月点', '远月点', '环月轨道', '月背上空', '晨昏线', '静海上空', '风暴洋上空', '南极上空'],
      wx: { rain: { sun: 0.5, log: '月尘云飘过来了：帆板发电减半，飘来的月岩会多起来。' }, storm: { log: '日冕风暴来袭！帆板发电 ×1.5，月面的尘埃被掀了起来，碎片也更多。' } },
      T: { weather: { rain: '🌫️ 月尘云' },
        studyLog: (name, rp) => `你的机体落在了 ${name} 上，扬起的月尘很久才落下。科研点 +${rp}。`,
        relicHow: '登上「静海碎块」。', relicHow2: '登上静海碎块' },
      goal: '攒够反应质量和舱板，再次点燃转移引擎',
      arrive: '月球还在。它被地球的碎片砸得面目全非，但还在原来的轨道上。<br>旧世界在它的背面留下过一座试验场。' },
    3: { id: 3, ord: '第三星区', name: '火星轨道', sun: 0.43, sigBase: 10, bg: 'mars', relic: 'zhurong', next: 4, patrol: 600, hunterLv: 1,
      leave: { transfer: 2, prop: 1500, tiles: 60, pop: 14 },
      debris: [
        deb('sp_rock', '火卫碎石', 20, { ore: [2, 5] }), deb('sp_dice', '极冠冰屑', 16, { ice: [2, 4], deut: [0, 1] }), deb('sp_plate', '舱壁碎片', 12, { scrap: [2, 4] }),
        deb('sp_truss', '断裂的桁架', 8, { scrap: [3, 6] }), deb('sp_cell', '旧电池', 8, { power: [4, 10] }), deb('sp_tank', '冷却剂罐', 6, { water: [2, 4] }),
        deb('sp_panel', '帆板残片', 6, { silicon: [2, 4] }), deb('sp_cargo', '工厂货柜', 10, { steel: [2, 5], chip: [0, 2], floats: [0, 1] }), deb('capsule', '数据胶囊', 5, { rp: [12, 28] }),
      ],
      islands: {
        rock:  { name: '火卫碎块', color: '#7a665e', icon: '🌑', look: 'rock', tone: 'mars', desc: '火卫一被潮汐撕下来的一块，又黑又松，可以凿下金属矿和硅晶', pool: { ore: [140, 260], silicon: [20, 50] }, per: { ore: [20, 34], silicon: [4, 8] } },
        comet: { name: '极冠冰块', color: '#d8c8d0', icon: '☄️', desc: '殖民地从火星极冠切下来、还没来得及运走的冰。里面的氘比别处多得多', pool: { ice: [120, 220], deut: [20, 45] }, per: { ice: [20, 32], deut: [3, 7] } },
        hull:  { name: '殖民地工厂舱', color: '#6d7f8a', lit: 1, desc: '一座还在空转的轨道工厂。流水线上的东西没有人来取', pool: { steel: [60, 120], chip: [10, 20], floats: [4, 10] }, per: { steel: [10, 16], chip: [2, 4], floats: [0, 3] } },
        relic: { name: '殖民地陈列舱', color: '#6d7f8a', icon: '🚙', look: 'rover', once: true, desc: '殖民地的博物馆。玻璃罩下面停着一台三百多年前的火星车',
          intro: '铭牌上写着：祝融号。它的太阳翼还张着，像一只停在那里的蝴蝶。', hint: '它的存储器里有一段不属于它那个年代的<b>录音</b>。', search: '🚙 进入陈列舱', done: '这里已经看过了。你替它把罩子上的灰擦了擦。' },
      },
      pick: [['rock', 0.36], ['comet', 0.3], ['hull', 0.26], ['relic', 0.08]], start: ['comet', 'rock'],
      names: ['低轨', '火卫一轨道', '火卫二轨道', '晨昏线', '极冠上空', '水手谷上空', '奥林帕斯上空', '乌托邦上空'],
      T: { studyLog: (name, rp) => `你接入了 ${name} 的展柜。灯自己亮了，像是一直在等人来。科研点 +${rp}。`,
        relicHow: '进入「殖民地陈列舱」。', relicHow2: '进入殖民地陈列舱' },
      goal: '造出第二台转移引擎，攒够反应质量',
      arrive: '这里的太阳只有地球那边的四成多。殖民地的轨道工厂还在空转，灯亮着，没有人。<br>听针在这里是常客：不管你有没有信号，它都会来看。' },
    // wx.rain.hit: 碎石流里每隔这么多秒砸一下，可能把一座建筑砸停工
    4: { id: 4, ord: '第四星区', name: '小行星带', sun: 0.15, sigBase: 15, bg: 'asteroids', relic: 'hubble', next: 5, patrol: 480, hunterLv: 2,
      leave: { transfer: 2, prop: 2500, tiles: 75, pop: 16 },
      debris: [
        deb('sp_rock', '碎石', 30, { ore: [3, 7], rare: [0, 1] }), deb('sp_dice', '冰屑', 12, { ice: [2, 5] }), deb('sp_plate', '舱壁碎片', 8, { scrap: [2, 4] }),
        deb('sp_truss', '断裂的桁架', 6, { scrap: [3, 6] }), deb('sp_cell', '旧电池', 6, { power: [4, 10] }), deb('sp_panel', '帆板残片', 4, { silicon: [2, 4] }),
        deb('sp_cargo', '矿工的货柜', 10, { steel: [3, 6], chip: [0, 2], rare: [0, 2] }), deb('capsule', '数据胶囊', 5, { rp: [16, 36] }),
      ],
      islands: {
        rock:  { name: '金属小行星', color: '#6a7078', icon: '🌑', look: 'rock', tone: 'iron', desc: '一整块铁镍，里面嵌着稀有金属', pool: { ore: [300, 500], rare: [30, 60] }, per: { ore: [30, 50], rare: [5, 9] } },
        comet: { name: '冰质小行星', color: '#9fd8e8', icon: '☄️', desc: '一块没有被太阳晒过的脏冰', pool: { ice: [150, 260], deut: [10, 25] }, per: { ice: [24, 36], deut: [2, 5] } },
        hull:  { name: '采矿船残骸', color: '#6d7f8a', risk: 0.15, desc: '旧世界的采矿船，货舱是满的。船体被石头砸穿过，探测时可能塌', pool: { steel: [80, 150], chip: [10, 24], rare: [10, 25] }, per: { steel: [12, 18], chip: [2, 4], rare: [2, 5] } },
        relic: { name: '观测站残骸', color: '#6d7f8a', icon: '🔭', look: 'hubble', once: true, desc: '一座旧世界的观测站。一面两米多的老镜子被人从近地轨道一路拖到了这里',
          intro: '镜筒上的铭牌磨花了，只认得出头一个字母：H。它最后对准的方向，不是任何一颗星。', hint: '存储器里是它拍下的最后一组<b>照片</b>。', search: '🔭 接入观测站', done: '这里已经看过了。镜子还对着那个方向。' },
      },
      pick: [['rock', 0.42], ['comet', 0.26], ['hull', 0.24], ['relic', 0.08]], start: ['rock', 'comet'],
      names: ['内带', '主带', '外带', '柯克伍德空隙', '谷神星附近', '灶神星附近', '希尔达群', '特洛伊群'],
      wx: { rain: { hit: 25, log: '碎石流！小石头一阵阵砸在舱板上，可能把建筑砸停工。装甲板越多越挡得住。' } },
      T: { weather: { rain: '☄️ 碎石流' },
        studyLog: (name, rp) => `你接入了 ${name}。镜子转了一个很小的角度，像是在给你让路。科研点 +${rp}。`,
        relicHow: '接入「观测站残骸」。', relicHow2: '接入观测站残骸' },
      goal: '攒够反应质量，穿过小行星带',
      arrive: '太阳只剩一成半的亮度。这里到处是矿，也到处是会动的石头。<br>有人在这里架过一面老镜子，对着一个什么都没有的方向。' },
    // gas: 采气坞能用；hive: 有蜂巢节点；wx.storm.rad: 辐射带里意识完整度每分钟掉这么多
    5: { id: 5, ord: '第五星区', name: '木星', sun: 0.04, sigBase: 25, bg: 'jupiter', relic: 'pioneer', next: 6, patrol: 420, hunterLv: 3, gas: true, hive: true,
      leave: { transfer: 3, prop: 4000, tiles: 90, pop: 20 },
      debris: [
        deb('sp_dice', '欧罗巴冰屑', 26, { ice: [3, 6], deut: [0, 1] }), deb('sp_rock', '碎石', 14, { ore: [3, 6], rare: [0, 1] }), deb('sp_tank', '氦-3 储罐', 8, { he3: [1, 3] }),
        deb('sp_cargo', '采气站的货柜', 8, { steel: [3, 6], chip: [1, 3], rare: [0, 2] }), deb('sp_cell', '旧电池', 6, { power: [6, 14] }), deb('sp_plate', '舱壁碎片', 6, { scrap: [2, 4] }),
        deb('capsule', '数据胶囊', 5, { rp: [20, 44] }),
      ],
      islands: {
        comet: { name: '欧罗巴冰山', color: '#bfe6f0', icon: '☄️', desc: '从欧罗巴的冰壳上崩下来的一块。冰下面那片海还活着', pool: { ice: [200, 340], deut: [20, 40] }, per: { ice: [28, 40], deut: [3, 6] } },
        rock:  { name: '木卫碎块', color: '#a89a5a', icon: '🌑', look: 'rock', tone: 'io', desc: '木卫一喷出来的一块，上面还结着硫磺', pool: { ore: [200, 360], rare: [25, 50] }, per: { ore: [26, 42], rare: [4, 8] } },
        hull:  { name: '采气站残舱', color: '#6d7f8a', lit: 1, desc: '旧世界在木星轨道上的采气站。储罐里还有氦-3', pool: { he3: [20, 45], chip: [10, 20], steel: [60, 120] }, per: { he3: [3, 7], chip: [2, 4], steel: [10, 16] } },
        relic: { name: '先驱者 10 号', color: '#6d7f8a', icon: '🏷️', look: 'pioneer', once: true, desc: '人类第一个飞过木星的探测器。它本该早就飞远了——采气站的人把它拦了下来，停在这里',
          intro: '天线下面铆着一块镀金的铝板：两个人，一张星图，一条从第三颗行星出发的线。', hint: '铝板的背面被人刻满了<b>另一种文字</b>。', search: '🏷️ 取下镀金板', done: '这里已经看过了。镀金板你带走了，天线替它留着。' },
      },
      pick: [['comet', 0.38], ['rock', 0.3], ['hull', 0.24], ['relic', 0.08]], start: ['comet', 'hull'],
      names: ['木卫一轨道', '欧罗巴轨道', '木卫三轨道', '大红斑上空', '环的内侧', '辐射带边缘', 'L4 点', 'L5 点'],
      wx: { storm: { rad: 10, log: '基地转进了木星的辐射带！意识完整度会一直往下掉，偏导护盾挡得住。' } },
      T: { weather: { storm: '☢️ 辐射带' },
        studyLog: (name, rp) => `你靠上了 ${name}。它的同位素电池早就凉了。科研点 +${rp}。`,
        relicHow: '靠上「先驱者 10 号」。', relicHow2: '靠上先驱者 10 号' },
      goal: '造出第三台转移引擎，攒够反应质量',
      arrive: '太阳在这里只是一颗很亮的星。木星占了半个天空，大气里全是氦-3。<br>这里有新神的蜂巢节点。它们不来找你——但别靠得太近。' },
    // final: 最后一个星区，离开的方式是引力跃迁
    6: { id: 6, ord: '第六星区', name: '日球层顶', sun: 0, sigBase: 40, bg: 'helio', relic: 'voyager', next: null, final: true, patrol: 300, hunterLv: 4, hive: true,
      leave: { jumpcore: 4, arkbridge: 1, power: 20000, tiles: 100, pop: 24 },
      debris: [
        deb('sp_dice', '奥尔特冰屑', 24, { ice: [3, 6], deut: [0, 1], he3: [0, 1] }), deb('sp_rock', '碎石', 16, { ore: [3, 6], rare: [0, 1] }), deb('sp_shard', '新神的碎片', 14, { exotic: [0, 2] }),
        deb('sp_cell', '旧电池', 8, { power: [8, 18] }), deb('sp_cargo', '不知是谁的货柜', 6, { steel: [3, 6], chip: [1, 3], rare: [0, 2] }), deb('capsule', '数据胶囊', 6, { rp: [30, 60] }),
      ],
      islands: {
        comet: { name: '奥尔特冰核', color: '#bfe6f0', icon: '☄️', desc: '太阳系最外面的冰。里面冻着氘和氦-3', pool: { ice: [220, 360], deut: [25, 50], he3: [10, 25] }, per: { ice: [28, 40], deut: [4, 7], he3: [2, 4] } },
        rock:  { name: '柯伊伯碎块', color: '#6a7078', icon: '🌑', look: 'rock', tone: 'iron', desc: '又冷又硬的一块，嵌着稀有金属', pool: { ore: [240, 400], rare: [30, 60] }, per: { ore: [28, 46], rare: [5, 9] } },
        hull:  { name: '新神的残骸', color: '#000000', icon: '◆', look: 'godwreck', risk: 0.2, desc: '不知道多少万年前碎在这里的一块。黑得什么都不反射。探测它的机体有时回不来', pool: { exotic: [25, 45], rare: [10, 20] }, per: { exotic: [5, 9], rare: [2, 4] } },
        relic: { name: '旅行者 1 号', color: '#6d7f8a', icon: '📀', look: 'voyager', once: true, desc: '人类飞得最远的东西。它还在往外飞，只是很慢',
          intro: '天线还对着三百多年前地球所在的方向。侧面扣着一张镀金的唱片。', hint: '封套上刻着怎么把它<b>放出来</b>。', search: '📀 放那张唱片', done: '这里已经看过了。唱片你放回去了。' },
      },
      pick: [['comet', 0.36], ['rock', 0.28], ['hull', 0.28], ['relic', 0.08]], start: ['comet', 'hull'],
      names: ['终端激波', '日鞘', '弓形激波', '柯伊伯带外缘', '奥尔特云内侧', '太阳风的尽头', '星际介质', '环的阴影里'],
      T: { studyLog: (name, rp) => `你追上了 ${name}。它的发报机还在响，每秒一百六十比特。科研点 +${rp}。`,
        relicHow: '追上「旅行者 1 号」。', relicHow2: '追上旅行者 1 号' },
      goal: '造出四台引力跃迁核心和深空方舟舰桥，存够两万度电',
      arrive: '太阳风在这里停了。这里没有日照，帆板一度电也发不出来。<br>那只环就悬在前面，一动不动。它没有醒——还没有。' },
  };
  D.SECTORS = P.SECTORS;
  const NAMES1 = D.NAMES;
  window.useSector = n => {
    const S = P.SECTORS[n] || P.SECTORS[1], T = Object.assign({}, T2, S.T || {});
    T.weather = Object.assign({}, T2.weather, S.T && S.T.weather);
    Object.assign(P, { DEBRIS: S.debris, ISLANDS: S.islands, LAUNCH: S.leave, NAMES: Object.assign({}, NAMES1, { island: S.names }), T });
    if (D.part === 2) usePart(2);
  };

  // ---------------------------------------------------------------- 切换
  D.PARTS = { 1: { T: T1 }, 2: P };
  for (const k of KEYS) D.PARTS[1][k] = D[k];
  D.PARTS[1].HOOK_NAME = ['钓竿', '打捞钩', '机械臂'];
  window.usePart = n => {
    const p = D.PARTS[n === 2 ? 2 : 1];
    for (const k of KEYS) D[k] = p[k];
    D.T = p.T; D.HOOK_NAME = p.HOOK_NAME; D.part = n === 2 ? 2 : 1;
    if (n === 2 && window.A && A.loadSpace) A.loadSpace();   // 第二部的美术素材：用到了才读
  };
  useSector(1);
  usePart(1);
})();

// 现在是不是第二部
function P2() { return D.part === 2; }
// 现在所在的星区（第二部）
function SEC() { return D.SECTORS[(G.s && G.s.sector) || 1] || D.SECTORS[1]; }
