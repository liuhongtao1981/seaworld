// 海洋崛起 —— 游戏数据配置
// 所有"每分钟"指现实时间的分钟。游戏 1 天 = 现实 24 分钟（1 现实秒 = 1 游戏分钟）。
'use strict';

window.D = {};

D.DAY_SECONDS = 24 * 60;          // 一个游戏日 = 1440 现实秒
D.SCIENTIST_PERIOD_DAYS = 3;      // 每 3 游戏天
D.SCHOLARS_PER_SCIENTIST = 25;    // 每 25 名学者产生 1 名科学家
D.SCHOLAR_RP = 0.8;               // 第一部每名学者的科研 /分（第二部的线程是 0.3，见 Sim.brains）
D.PER_CAPITA = { water: 0.3, food: 0.3 }; // 每人每分钟消耗

// ---------------------------------------------------------------- 资源
// cat 决定使用哪种仓储上限
D.RES = {
  water:   { name: '淡水', icon: '💧', cat: 'water' },
  fish:    { name: '鱼肉', icon: '🐟', cat: 'food', food: 1 },
  meat:    { name: '肉类', icon: '🍖', cat: 'food', food: 1.5 },
  veg:     { name: '蔬菜', icon: '🥬', cat: 'food', food: 1 },
  grain:   { name: '谷物', icon: '🌾', cat: 'food', food: 1 },
  fruit:   { name: '水果', icon: '🍎', cat: 'food', food: 1 },
  meal:    { name: '餐食', icon: '🍱', cat: 'food', food: 3 },
  wood:    { name: '木材', icon: '🌲', cat: 'general' },
  scrap:   { name: '废料', icon: '🔩', cat: 'general' },
  gas:     { name: '汽油', icon: '⛽', cat: 'general' },
  coal:    { name: '煤',   icon: '⚫', cat: 'coal' },
  iron:    { name: '铁矿石', icon: '⛏️', cat: 'iron' },
  steel:   { name: '钢材', icon: '🔗', cat: 'general' },
  power:   { name: '电力', icon: '⚡', cat: 'power' },
  reore:   { name: '稀土矿', icon: '💜', cat: 'general' },
  rare:    { name: '稀土', icon: '💠', cat: 'general' },
  uranium: { name: '铀矿', icon: '💚', cat: 'general' },
  nuke:    { name: '核燃料', icon: '☢️', cat: 'general' },
  seeds:   { name: '植物种子', icon: '🌱', cat: 'general' },
  animals: { name: '驯化动物', icon: '🐐', cat: 'general' },
  floats:  { name: '钢制浮力块', icon: '🧱', cat: 'general' },
  wfloats: { name: '木制浮力块', icon: '🪵', cat: 'general' },   // 铺下去 15 天后会沉，见 D.WOOD、js/raft.js
  w_cannon:  { name: '炮塔组件', icon: '💣', cat: 'general' },
  w_missile: { name: '垂发组件', icon: '🚀', cat: 'general' },
  w_drone:   { name: '无人机组件', icon: '🛸', cat: 'general' },
  w_plasma:  { name: '等离子组件', icon: '🔮', cat: 'general' },
  rifle:     { name: '步枪', icon: '🔫', cat: 'general' },
  shell:     { name: '炮弹', icon: '🧨', cat: 'ammo' },     // 弹药只能存在军火库里；没有军火库，每种只放得下 BASE_CAP.ammo 发
  rocket:    { name: '导弹', icon: '🎇', cat: 'ammo' },
};
D.FOODS = ['meal', 'meat', 'fish', 'veg', 'grain', 'fruit'];
// 木制浮力块：铺下去几天后沉没（再随机多撑一点，免得一起沉）；剩几天时提醒；占地超过 big 格的建筑不能建在木块上
D.WOOD = { days: 15, more: 0.6, warn: [3, 1], big: 4, keep: 4 };
D.BASE_CAP = { general: 40, food: 40, water: 20, coal: 60, iron: 60, power: 60, ammo: 10 };

// ---------------------------------------------------------------- 人员
D.PEOPLE = {
  worker:    { name: '工人', icon: '👷', color: '#f5c46b' },
  soldier:   { name: '战士', icon: '💂', color: '#ff5470' },
  scholar:   { name: '学者', icon: '📚', color: '#7ad7ff' },
  scientist: { name: '科学家', icon: '🧪', color: '#c88bff' },
};

// ---------------------------------------------------------------- 班次
// 一天三班，每名工人每天只上一班（8 小时），下班回住处休息。建筑默认只开早班，想全天开工要开三班、配三倍工人。
// 游戏从早上 8 点开始，所以 t = 0 正好是早班开始。
D.SHIFTS = [
  { name: '早班', hours: '8–16 点' },
  { name: '中班', hours: '16–24 点' },
  { name: '夜班', hours: '0–8 点' },
];

// ---------------------------------------------------------------- 建筑
// w,h: 占地（浮力块）；in/out: 每分钟；workers: 每一班需要的工人数
// style: 渲染风格；color: 主色；ht: 高度(px)
D.CATS = [
  { id: 'survive', name: '求生' },
  { id: 'power',   name: '电力' },
  { id: 'industry',name: '工业' },
  { id: 'life',    name: '民生' },
  { id: 'science', name: '科教' },
  { id: 'storage', name: '仓储' },
  { id: 'nav',     name: '航行' },
  { id: 'military',name: '军事' },
  { id: 'sky',     name: '空天' },
];

D.BUILD = {
  // ---- 求生
  workbench: { name: '工作台', icon: '🛠️', cat: 'survive', w: 1, h: 1, ht: 14, color: '#b07a4a', style: 'bench',
    cost: { wood: 5, scrap: 2 }, hero: true, unique: true, out: { rp: 4 },
    desc: '失忆的你在这里摸索旧世界的知识（科研点 +4/分）。可制作工具和木制浮力块。' },
  rain: { name: '集雨器', icon: '☔', cat: 'survive', w: 1, h: 1, ht: 10, color: '#6fa8c9', style: 'rain',
    cost: { wood: 4, scrap: 2 }, rain: 2.5, storage: { water: 10 },
    desc: '下雨时收集淡水（雨天 2.5/分，暴雨 5/分）。' },
  shelter: { name: '简易棚屋', icon: '⛺', cat: 'survive', w: 1, h: 1, ht: 16, color: '#c9a66b', style: 'hut',
    cost: { wood: 6, scrap: 1 }, housing: 2, desc: '可住 2 人。' },
  crate: { name: '储物箱', icon: '📦', cat: 'survive', w: 1, h: 1, ht: 10, color: '#a0703c', style: 'box',
    cost: { wood: 6 }, storage: { general: 40, food: 30 }, desc: '通用 +40，食物 +30 储量。' },
  dryrack: { name: '晒鱼架', icon: '🐟', cat: 'survive', w: 1, h: 1, ht: 12, color: '#c98f5a', style: 'rack',
    cost: { wood: 5, scrap: 1 }, workers: 1, out: { fish: 1.5 },
    desc: '1 名工人在平台边缘垂钓、晾晒，鱼肉 +1.5/分。' },

  // ---- 电力（数值严格按设计文档）
  pp1: { name: '高压火电厂', icon: '🏭', cat: 'power', w: 2, h: 2, ht: 34, color: '#7d6a62', style: 'chimney', tech: 'coal1',
    cost: { wood: 20, scrap: 30 }, workers: 2, in: { coal: 10 }, out: { power: 10 }, desc: '占地 4，耗煤 10/分，发电 10/分。' },
  pp2: { name: '亚临界火电厂', icon: '🏭', cat: 'power', w: 3, h: 2, ht: 40, color: '#857065', style: 'chimney', tech: 'coal2',
    cost: { steel: 40, scrap: 20 }, workers: 3, in: { coal: 18 }, out: { power: 20 }, desc: '占地 6，耗煤 18/分，发电 20/分。' },
  pp3: { name: '超临界火电厂', icon: '🏭', cat: 'power', w: 4, h: 2, ht: 46, color: '#8d7a6e', style: 'chimney', tech: 'coal3',
    cost: { steel: 100, rare: 5 }, workers: 4, in: { coal: 32 }, out: { power: 40 }, desc: '占地 8，耗煤 32/分，发电 40/分。' },
  pp4: { name: '超超临界火电厂', icon: '🏭', cat: 'power', w: 5, h: 2, ht: 52, color: '#978478', style: 'chimney', tech: 'coal4',
    cost: { steel: 200, rare: 15 }, workers: 5, in: { coal: 56 }, out: { power: 80 }, desc: '占地 10，耗煤 56/分，发电 80/分。' },
  np1: { name: '原型核发电厂', icon: '⚛️', cat: 'power', w: 5, h: 4, ht: 60, color: '#9fb4bd', style: 'cooling', tech: 'nuke1',
    cost: { steel: 600, rare: 60 }, workers: 8, in: { nuke: 1 }, out: { power: 800 }, desc: '占地 20，耗核燃料 1/分，发电 800/分。' },
  np2: { name: '二代核发电厂', icon: '⚛️', cat: 'power', w: 5, h: 4, ht: 64, color: '#a9c4cc', style: 'cooling', tech: 'nuke2',
    cost: { steel: 1000, rare: 100 }, workers: 8, in: { nuke: 2 }, out: { power: 2000 }, desc: '占地 20，耗核燃料 2/分，发电 2000/分。' },
  np3: { name: '三代核发电厂', icon: '⚛️', cat: 'power', w: 5, h: 4, ht: 68, color: '#b6d3db', style: 'cooling', tech: 'nuke3',
    cost: { steel: 1600, rare: 160 }, workers: 8, in: { nuke: 3 }, out: { power: 5000 }, desc: '占地 20，耗核燃料 3/分，发电 5000/分。' },
  np4: { name: '四代核发电厂', icon: '⚛️', cat: 'power', w: 2, h: 2, ht: 56, color: '#c6e6ee', style: 'reactor', tech: 'nuke4',
    cost: { steel: 1500, rare: 250 }, workers: 4, in: { nuke: 3 }, out: { power: 5000 }, desc: '占地 4，耗核燃料 3/分，发电 5000/分。' },
  fusion: { name: '核聚变发电厂', icon: '🌞', cat: 'power', w: 5, h: 2, ht: 50, color: '#e8e0ff', style: 'dome', tech: 'fusion',
    cost: { steel: 4000, rare: 800 }, workers: 6, out: { power: 50000 }, desc: '占地 10，无需燃料，发电 50000/分。' },

  // ---- 炼钢（数值严格按设计文档）
  sm1: { name: '吹转炉钢厂', icon: '🔥', cat: 'industry', w: 2, h: 2, ht: 30, color: '#a35b45', style: 'furnace', tech: 'steel1',
    cost: { wood: 20, scrap: 40 }, workers: 2, in: { coal: 10, iron: 20 }, out: { steel: 10 }, desc: '占地 4，煤 10 + 铁矿石 20 → 钢 10 /分。' },
  sm2: { name: '平炉钢厂', icon: '🔥', cat: 'industry', w: 3, h: 2, ht: 32, color: '#a8624b', style: 'furnace', tech: 'steel2',
    cost: { steel: 50 }, workers: 3, in: { coal: 15, iron: 40 }, out: { steel: 20 }, desc: '占地 6，煤 15 + 铁矿石 40 → 钢 20 /分。' },
  sm3: { name: '碱性转炉钢厂', icon: '🔥', cat: 'industry', w: 4, h: 2, ht: 34, color: '#ad6a52', style: 'furnace', tech: 'steel3',
    cost: { steel: 120, rare: 5 }, workers: 4, in: { coal: 20, iron: 80 }, out: { steel: 40 }, desc: '占地 8，煤 20 + 铁矿石 80 → 钢 40 /分。' },
  sm4: { name: '氧气转炉钢厂', icon: '🔥', cat: 'industry', w: 5, h: 2, ht: 36, color: '#b27358', style: 'furnace', tech: 'steel4',
    cost: { steel: 250, rare: 15 }, workers: 5, in: { coal: 25, iron: 120 }, out: { steel: 60 }, desc: '占地 10，煤 25 + 铁矿石 120 → 钢 60 /分。' },
  sm5: { name: '电弧炉钢厂', icon: '⚡', cat: 'industry', w: 4, h: 2, ht: 34, color: '#5d7bb0', style: 'arc', tech: 'steel5',
    cost: { steel: 500, rare: 40 }, workers: 4, in: { power: 50, iron: 200 }, out: { steel: 100 }, desc: '占地 8，电 50 + 铁矿石 200 → 钢 100 /分。' },
  sm6: { name: '一体化钢厂', icon: '🏗️', cat: 'industry', w: 4, h: 2, ht: 40, color: '#4f6fa8', style: 'arc', tech: 'steel6',
    cost: { steel: 1200, rare: 120 }, workers: 6, in: { power: 100, iron: 600 }, out: { steel: 300 }, desc: '占地 8，电 100 + 铁矿石 600 → 钢 300 /分。' },
  shipyard: { name: '造船厂', icon: '⚓', cat: 'industry', w: 3, h: 3, ht: 26, color: '#4c8a8f', style: 'crane', tech: 'shipyard',
    cost: { steel: 15, wood: 30, scrap: 20 }, workers: 4, idle: { power: 2 }, queue: 'shipyard', anyTile: true,
    desc: '生产钢制浮力块、捕鱼船、采矿船、新能源收集发电船。可以建在木制浮力块上，不过木块会沉，要记得把脚下换成钢制的。' },
  military: { name: '兵工厂', icon: '🎖️', cat: 'industry', w: 3, h: 2, ht: 30, color: '#6b6f45', style: 'factory', tech: 'cannon',
    cost: { steel: 80, scrap: 40 }, workers: 4, idle: { power: 4 }, queue: 'military', desc: '生产炮弹、导弹、步枪，和炮塔、导弹、无人机、等离子炮塔的组件。' },
  refinery: { name: '稀土提炼中心', icon: '💠', cat: 'industry', w: 2, h: 2, ht: 30, color: '#7a5fa6', style: 'tank', tech: 'deepmine',
    cost: { steel: 80 }, workers: 2, in: { power: 20, reore: 10 }, out: { rare: 2 }, desc: '电 20 + 稀土矿 10 → 稀土 2 /分。' },
  nukefab: { name: '核燃料加工厂', icon: '☢️', cat: 'industry', w: 2, h: 2, ht: 34, color: '#5f9a6a', style: 'tank', tech: 'nuke1',
    cost: { steel: 300, rare: 30 }, workers: 3, in: { power: 50, uranium: 5 }, out: { nuke: 1 }, desc: '电 50 + 铀矿 5 → 核燃料 1 /分。' },
  oilfab: { name: '煤制油装置', icon: '⛽', cat: 'industry', w: 2, h: 1, ht: 24, color: '#8a6d3b', style: 'tank', tech: 'engine',
    cost: { steel: 30, scrap: 20 }, workers: 1, in: { coal: 6, power: 2 }, out: { gas: 3 }, desc: '煤 6 + 电 2 → 汽油 3 /分。' },

  // ---- 民生
  cabin: { name: '小型公寓', icon: '🏠', cat: 'life', w: 2, h: 2, ht: 26, color: '#d0905a', style: 'house', tech: 'woodwork',
    cost: { wood: 24, scrap: 6 }, housing: 8, desc: '可住 8 人。两层的模块化小公寓。' },
  apartment: { name: '浮城公寓', icon: '🏢', cat: 'life', w: 2, h: 2, ht: 58, color: '#5a6f9c', style: 'tower', tech: 'city',
    cost: { steel: 40, wood: 20 }, housing: 30, idle: { power: 1 }, desc: '可住 30 人。霓虹招牌闪烁的高层公寓。' },
  arcology: { name: '霓虹生态塔', icon: '🌆', cat: 'life', w: 3, h: 3, ht: 96, color: '#3c4f7a', style: 'tower', tech: 'ai',
    cost: { steel: 300, rare: 40 }, housing: 150, idle: { power: 10 }, desc: '可住 150 人。空中花园与全息广告并存。' },
  // lv：能升级的建筑，[这一级的输入、产出, 从上一级升上来的花费]，存在 b.lvl（没写就是一级），见 state.js 的 ldef / nextLvl
  desal: { name: '海水淡化厂', icon: '🚰', cat: 'life', w: 2, h: 2, ht: 22, color: '#5fb3c9', style: 'tank', tech: 'desal',
    cost: { steel: 15, scrap: 20 }, workers: 1, in: { power: 5 }, out: { water: 12 },
    lv: [{ in: { power: 5 }, out: { water: 12 } }, { in: { power: 20 }, out: { water: 36 }, cost: { steel: 60, scrap: 60 } }, { in: { power: 80 }, out: { water: 108 }, cost: { steel: 240, scrap: 240 } }],
    desc: '电 5 → 淡水 12 /分。能升到三级，每升一级产水变成 3 倍：36、108 /分。' },
  hydro: { name: '无土栽培中心', icon: '🥬', cat: 'life', w: 2, h: 3, ht: 22, color: '#7ccf8a', style: 'greenhouse', tech: 'hydro',
    cost: { steel: 15, scrap: 15, seeds: 5 }, workers: 2, in: { power: 8, water: 4 }, out: { veg: 4, grain: 3, fruit: 2 },
    desc: '电 8 + 淡水 4 → 蔬菜 4、谷物 3、水果 2 /分。需要种子建造。' },
  kitchen: { name: '中心厨房', icon: '🍱', cat: 'life', w: 2, h: 2, ht: 24, color: '#e08a6a', style: 'house', tech: 'hydro',
    cost: { steel: 15, wood: 15 }, workers: 2, in: { power: 4, fish: 3, veg: 2, grain: 2 }, out: { meal: 5 },
    desc: '鱼 3 + 菜 2 + 谷 2 + 电 4 → 餐食 5 /分（1 份餐食 = 3 份食物）。' },
  ranch: { name: '生态牧场', icon: '🐐', cat: 'life', w: 2, h: 3, ht: 14, color: '#9bc96a', style: 'ranch', tech: 'husbandry',
    cost: { wood: 25, animals: 2 }, workers: 2, in: { water: 3, grain: 2 }, out: { meat: 4 },
    desc: '淡水 3 + 谷物 2 → 肉类 4 /分。需要驯化动物建造。' },

  // ---- 科教
  barracks: { name: '兵营', icon: '💂', cat: 'science', w: 2, h: 2, ht: 22, color: '#8a6a5a', style: 'factory', tech: 'drill',
    cost: { wood: 20, scrap: 15 }, workers: 1, trainer: 'soldier', desc: '把工人训练为战士（每名 30 秒，消耗 2 食物）。' },
  univ: { name: '大学', icon: '🎓', cat: 'science', w: 3, h: 3, ht: 40, color: '#8f7fbf', style: 'academy', tech: 'education',
    cost: { steel: 40, wood: 40 }, workers: 3, idle: { power: 6 }, seats: 60,
    desc: '工人入学成为学者（60 席位）。每 3 游戏天，每 25 名学者产生 1 名科学家。' },
  univ2: { name: '大学城', icon: '🎓', cat: 'science', w: 4, h: 4, ht: 52, color: '#8f7fbf', style: 'academy', tech: 'ai', like: ['univ', 4 / 3],
    cost: { steel: 300, rare: 40 }, workers: 8, idle: { power: 30 }, seats: 300,
    desc: '一座顶五座大学（300 席位）。占地 16。' },
  rnd: { name: '研发中心', icon: '🔬', cat: 'science', w: 2, h: 2, ht: 36, color: '#5f8fbf', style: 'antenna', tech: 'research',
    cost: { steel: 30, scrap: 30 }, workers: 2, in: { power: 6 }, research: 6,
    desc: '科研 +6/分；全体科学家每人 +8/分、学者每人 +0.8/分（与科学家数量正相关）。' },
  compute: { name: '算力中心', icon: '🧠', cat: 'science', w: 2, h: 2, ht: 44, color: '#3f5a8a', style: 'server', tech: 'ai',
    cost: { steel: 150, rare: 40 }, workers: 2, in: { power: 60 }, computeBoost: 0.5, desc: '研发速度 +50%（可叠加）。' },

  // ---- 仓储
  warehouse: { name: '通用仓库', icon: '🏬', cat: 'storage', w: 2, h: 2, ht: 24, color: '#9a7b56', style: 'box', tech: 'woodwork',
    cost: { wood: 25, scrap: 10 }, storage: { general: 250, food: 120 }, desc: '通用 +250，食物 +120。' },
  watertank: { name: '水箱', icon: '🛢️', cat: 'storage', w: 1, h: 1, ht: 20, color: '#4f9fc0', style: 'tank',
    cost: { scrap: 10 }, storage: { water: 80 }, desc: '淡水 +80。' },
  coalwh: { name: '燃煤仓库', icon: '⚫', cat: 'storage', w: 2, h: 2, ht: 22, color: '#555', style: 'silo', tech: 'coal1',
    cost: { wood: 15, scrap: 15 }, storage: { coal: 600 }, desc: '煤 +600。' },
  ironwh: { name: '铁矿石仓库', icon: '⛏️', cat: 'storage', w: 2, h: 2, ht: 22, color: '#8a6450', style: 'silo', tech: 'steel1',
    cost: { wood: 15, scrap: 15 }, storage: { iron: 1000 }, desc: '铁矿石 +1000。' },
  coldstore: { name: '冷库', icon: '❄️', cat: 'storage', w: 2, h: 2, ht: 22, color: '#a8d8e8', style: 'box', tech: 'desal',
    cost: { steel: 20 }, idle: { power: 1 }, storage: { food: 500 }, desc: '食物 +500。' },
  depot: { name: '重工业仓库', icon: '🏗️', cat: 'storage', w: 3, h: 3, ht: 28, color: '#6a7a8a', style: 'box', tech: 'shipyard',
    cost: { steel: 60 }, storage: { general: 2000, coal: 2000, iron: 4000 }, desc: '通用 +2000，煤 +2000，铁矿石 +4000。' },
  battery: { name: '电池组', icon: '🔋', cat: 'storage', w: 1, h: 1, ht: 16, color: '#3fd0a0', style: 'battery', tech: 'coal1',
    cost: { scrap: 15, wood: 5 }, storage: { power: 250 }, desc: '电力 +250。' },
  sbattery: { name: '超导储能阵列', icon: '🔋', cat: 'storage', w: 2, h: 2, ht: 24, color: '#00f0ff', style: 'battery', tech: 'newenergy',
    cost: { steel: 80, rare: 30 }, storage: { power: 25000 }, desc: '电力 +25000。' },

  arsenal: { name: '军火库', icon: '🧨', cat: 'storage', w: 2, h: 2, ht: 20, color: '#5a6048', style: 'box', tech: 'cannon', like: ['depot', 2 / 3],
    cost: { steel: 40, scrap: 20 }, store: { shell: 300, rocket: 60 }, desc: '存放弹药：炮弹 +300、导弹 +60。没有它，每种弹药只放得下 10 发。' },

  // ---- 航行
  sail: { name: '风帆', icon: '⛵', cat: 'nav', w: 1, h: 1, ht: 8, color: '#e9e2cf', style: 'sail', tech: 'sailing',
    cost: { wood: 12, scrap: 3 }, thrust: 3, wind: true, desc: '推力 3（受风力影响），无需燃料。' },
  diesel: { name: '柴油发动机', icon: '⚙️', cat: 'nav', w: 1, h: 1, ht: 14, color: '#6a6a6a', style: 'engine', tech: 'engine',
    cost: { scrap: 25, steel: 5 }, thrust: 10, fuel: { gas: 2 }, desc: '推力 10，航行时耗汽油 2/分。' },
  eprop: { name: '电力推进器', icon: '🌀', cat: 'nav', w: 1, h: 1, ht: 14, color: '#3fa0d0', style: 'engine', tech: 'newenergy',
    cost: { steel: 25, rare: 3 }, thrust: 25, fuel: { power: 20 }, desc: '推力 25，航行时耗电 20/分。' },
  nprop: { name: '核动力推进器', icon: '☢️', cat: 'nav', w: 2, h: 2, ht: 24, color: '#5fd08a', style: 'engine', tech: 'nuke3',
    cost: { steel: 300, rare: 40 }, thrust: 120, fuel: { nuke: 0.2 }, desc: '推力 120，航行时耗核燃料 0.2/分。' },
  salvnet: { name: '打捞网', icon: '🕸️', cat: 'nav', w: 1, h: 1, ht: 8, color: '#c0b080', style: 'net', tech: 'sailing',
    cost: { wood: 6, scrap: 6 }, autoSalvage: 5, desc: '自动打捞 5 格内漂过的漂浮物。' },

  // ---- 军事
  // weapon：every 几秒一发、shot 每发伤害、ammo 每发用掉一枚哪种弹药、crew 要几名战士、power 战斗时每分钟耗电；dmg = shot ÷ every，只用来排先后和估算
  bow: { name: '弓箭塔', icon: '🏹', cat: 'military', w: 1, h: 1, ht: 22, color: '#a07850', style: 'turret', tech: 'drill',
    cost: { wood: 12, scrap: 3 }, weapon: { every: 1.5, shot: 3, dmg: 2, crew: 1 }, desc: '1.5 秒一箭，每箭伤害 3。需 1 名战士操纵，不用弹药。' },
  cannon: { name: '炮塔', icon: '💣', cat: 'military', w: 1, h: 1, ht: 18, color: '#707070', style: 'turret', tech: 'cannon',
    cost: { steel: 10, w_cannon: 1 }, weapon: { every: 3, shot: 30, dmg: 10, crew: 2, ammo: 'shell' }, desc: '3 秒一发，每发伤害 30，用掉炮弹 1 枚。需 2 名战士。建造要炮塔组件。' },
  missile: { name: '导弹垂发单元', icon: '🚀', cat: 'military', w: 2, h: 1, ht: 20, color: '#6a7a6a', style: 'turret', tech: 'missile',
    cost: { steel: 30, w_missile: 1 }, weapon: { every: 8, shot: 360, dmg: 45, crew: 2, ammo: 'rocket' }, desc: '8 秒一发，垂直升空再转向目标，每发伤害 360，用掉导弹 1 枚。需 2 名战士。建造要垂发组件。' },
  drone: { name: '无人机平台', icon: '🛸', cat: 'military', w: 2, h: 2, ht: 16, color: '#4a5a7a', style: 'pad', tech: 'ai',
    cost: { steel: 60, w_drone: 1 }, weapon: { every: 6, shot: 840, dmg: 140, crew: 2, power: 10 }, desc: '坪上停着 3 架无人机，每 6 秒出击一趟，打完飞回来降落，每趟伤害 840。需 2 名战士，战斗时耗电 10/分，不用弹药。' },
  plasma: { name: '等离子炮塔', icon: '🔮', cat: 'military', w: 2, h: 2, ht: 30, color: '#5a3a8a', style: 'turret', tech: 'plasma',
    cost: { steel: 200, w_plasma: 1 }, weapon: { every: 3, shot: 1800, dmg: 600, crew: 3, power: 200 }, desc: '3 秒一发，每发伤害 1800。需 3 名战士，战斗时耗电 200/分，有电就有火力。' },
  armor: { name: '防护罩', icon: '🛡️', cat: 'military', w: 1, h: 1, ht: 6, color: '#7a8a9a', style: 'plate', tech: 'steel1',
    cost: { steel: 15 }, armor: 100, desc: '基地耐久 +100。敌人靠近或开战时耗电 10/分，平时只要 1/分；断电就失效。能升到三级，每升一级防护力变成 4 倍：一座三级抵 16 座一级。不需要通路。' },

  // ---- 空天
  agrav: { name: '反重力引擎', icon: '🌌', cat: 'sky', w: 2, h: 2, ht: 34, color: '#8a5cff', style: 'agrav', tech: 'antigrav',
    cost: { steel: 1500, rare: 400 }, workers: 4, thrust: 300, fuel: { power: 2000 }, desc: '推力 300（航行耗电 2000/分）。升空必需 ×4。' },
  bridge: { name: '空天母舰舰桥', icon: '🛰️', cat: 'sky', w: 3, h: 3, ht: 80, color: '#d8e4ff', style: 'bridge', tech: 'skycarrier',
    cost: { steel: 5000, rare: 1500 }, workers: 10, unique: true, desc: '空天母舰的大脑。建成后可准备升空。' },
};

// 时代（由科技决定，显示在右上角）
D.ERAS = [['survival', '漂流时代'], ['woodwork', '木筏时代'], ['coal1', '蒸汽时代'], ['steel1', '钢铁时代'], ['shipyard', '造船时代'],
  ['nuke1', '原子时代'], ['ai', '智能时代'], ['fusion', '聚变时代'], ['antigrav', '反重力时代'], ['skycarrier', '空天时代']];

// 阶段目标：每个时代三个，造船时代后面再接三个。达成的判断在 js/goals.js 的 Goals.V 里；give 是奖励（rp = 科研点）；after：那个目标做到了才出现
D.GOALS = {
  survival: [
    { id: 'bench', name: '建成工作台', tip: '木材 5、废料 2。它会慢慢产出科研点', give: { wood: 8, scrap: 6 } },
    { id: 'rain', name: '建成集雨器', tip: '下雨时收集淡水', give: { wood: 8, scrap: 6 } },
    { id: 'first', name: '收留第一个人', tip: '先建简易棚屋，再开近海上的落水求救者', give: { wood: 8, scrap: 6 } },
  ],
  woodwork: [
    { id: 'tiles12', name: '地块到 12', tip: '在工作台做浮力块，再点「扩建」', give: { wood: 15, wfloats: 1 } },
    { id: 'sail30', name: '航行 30 格', tip: '研究航海术、建风帆，右键海面设定航向', give: { wood: 15, wfloats: 1 } },
    { id: 'land', name: '登岛采集一次', tip: '开到海岛 6 格内，点它的「登岛采集」', give: { wood: 15, wfloats: 1 } },
  ],
  coal1: [
    { id: 'fire', name: '火电厂开工', tip: '要有煤、有工人、有通路', give: { coal: 40, rp: 15 } },
    { id: 'power100', name: '存电 100', tip: '建电池组才存得下', give: { coal: 40, rp: 15 } },
    { id: 'pop8', name: '人口到 8', tip: '救人、招土著、接难民；先备好住处', give: { coal: 40, rp: 15 } },
  ],
  steel1: [
    { id: 'steel50', name: '累计炼钢 50', tip: '钢厂要煤和铁矿石', give: { steel: 15, rp: 25 } },
    { id: 'relic', name: '找到第一件遗物', tip: '只在遗迹岛上。雷达边上有方向，打掉守军再派队上去搜', give: { steel: 15, rp: 25 } },
    { id: 'gun', name: '建一座武器', tip: '研究军事训练后可以建弓箭塔', give: { steel: 15, rp: 25 } },
  ],
  shipyard: [
    { id: 'yard', name: '建成造船厂', tip: '钢材 15、木材 30、废料 20', give: { steel: 40, rp: 60 } },
    { id: 'sub', name: '第一艘采矿船下水', tip: '第一艘只要钢材 15，不耗电', give: { steel: 40, rp: 60 } },
    { id: 'rnd', name: '建成研发中心', tip: '研究科学方法后可以建', give: { steel: 40, rp: 60 } },
    { id: 'univ', after: 'rnd', name: '建成大学', tip: '先研究「现代教育」。离核物理还有四千多科研点，光靠研发中心很慢，要靠学者', give: { steel: 40, rp: 120 } },
    { id: 'sch25', after: 'rnd', name: '学者到 25 人', tip: '选中大学点「入学」，工人就成了学者，每人每分钟 0.8 科研点（要有研发中心在开工）', give: { steel: 40, rp: 120 } },
    { id: 'sci1', after: 'rnd', name: '培养出第一名科学家', tip: '大学每 3 天把每 25 名学者中的 1 名培养成科学家，每人每分钟 8 科研点', give: { steel: 40, rp: 120 } },
  ],
  nuke1: [
    { id: 'nuke', name: '核电厂开工', tip: '核燃料加工厂把铀矿变成核燃料', give: { rare: 40, rp: 400 } },
    { id: 'kill5', name: '累计击败 5 个敌人', tip: '海盗船、海盗浮城都算', give: { rare: 40, rp: 400 } },
    { id: 'sci3', name: '有 3 名科学家', tip: '大学每 3 天把每 25 名学者中的 1 名培养成科学家', give: { rare: 40, rp: 400 } },
  ],
  ai: [
    { id: 'compute', name: '建成算力中心', tip: '研发速度 +50%，可以叠加', give: { rare: 80, rp: 800 } },
    { id: 'drone', name: '建成无人机平台', tip: '兵工厂先造无人机组件', give: { rare: 80, rp: 800 } },
    { id: 'pop40', name: '人口到 40', tip: '生态塔能住很多人', give: { rare: 80, rp: 800 } },
  ],
  fusion: [
    { id: 'fusion', name: '聚变电厂开工', tip: '不用燃料，每分钟 50000 度电', give: { rare: 150, rp: 1000 } },
    { id: 'tiles100', name: '地块到 100', tip: '造船厂可以批量生产浮力块', give: { rare: 150, rp: 1000 } },
    { id: 'plasma', name: '建成等离子炮塔', tip: '兵工厂先造等离子组件', give: { rare: 150, rp: 1000 } },
  ],
  antigrav: [
    { id: 'agrav2', name: '反重力引擎 2 台', tip: '升空一共要 4 台', give: { steel: 1000, rare: 200 } },
    { id: 'power25k', name: '存电 25000', tip: '多建超导储能阵列；升空要 50000', give: { steel: 1000, rare: 200 } },
    { id: 'pop50', name: '人口到 50', tip: '升空要 60 人', give: { steel: 1000, rare: 200 } },
  ],
  skycarrier: [
    { id: 'bridge', name: '建成空天母舰舰桥', tip: '钢材 5000、稀土 1500', give: { steel: 1000 } },
    { id: 'agrav4', name: '反重力引擎 4 台', tip: '升空条件之一', give: { steel: 1000 } },
    { id: 'big', name: '地块 120 且人口 60', tip: '升空条件之二', give: { steel: 1000 } },
  ],
};

// 后期三项科技是分段工程：付完科研点开工，再 ① 交材料 ② 稳定供电 secs 秒（每分钟 power 度）③ 顶住 raid 里的袭击
// 防护罩的三级（b.lvl = 1–3，没写就是一级）：armor 是这一级总共加多少耐久，cost 是从上一级升上来的花费。
// power 是敌人靠近、开战时每分钟耗的电，平时只耗它的 SHIELD_IDLE；断电 5 秒就失效（js/war.js）
D.SHIELD_IDLE = 0.1;
D.SHIELD_LVL = [
  { armor: 100, power: 10, color: '#5fe8ff' },
  { armor: 400, power: 30, cost: { steel: 45 }, tech: 'steel2', color: '#8f9bff' },
  { armor: 1600, power: 100, cost: { steel: 180 }, tech: 'steel3', color: '#ffd23f' },
];
// lvl：来袭海盗的等级上限。海域危险度随天数一直涨，不封顶的话玩得慢的人会被堵死在这里
D.PROJECTS = {
  fusion: { mat: { steel: 1500, rare: 300 }, power: 3000, secs: 180, raid: ['ship'], lvl: 14 },
  antigrav: { mat: { steel: 2000, rare: 400 }, power: 20000, secs: 180, raid: ['base'], lvl: 16 },
  skycarrier: { mat: { steel: 3000, rare: 600 }, power: 30000, secs: 180, raid: ['base', 'ship', 'ship'], lvl: 18 },
};

// 升空条件
D.LAUNCH = { agrav: 4, bridge: 1, power: 50000, tiles: 120, pop: 60 };

// ---------------------------------------------------------------- 工作台制作
D.CRAFT = [
  { id: 'float', name: '木制浮力块', icon: '🪵', cost: { wood: 6, scrap: 3 }, give: { wfloats: 1 }, desc: '木板与旧油桶捆成的浮块。铺下去 15 天后会损坏沉没，上面的设施一起沉；有了造船厂就换成钢制的。' },
  { id: 'spear', name: '鱼叉', icon: '🔱', cost: { wood: 3, scrap: 2 }, tool: 'spear', desc: '捕鱼成功率与收获提升。' },
  { id: 'rifle', name: '步枪', icon: '🔫', cost: { wood: 4, scrap: 6 }, give: { rifle: 1 }, tech: 'drill', desc: '没在操炮的战士每人一支，1.5 秒一枪，每枪伤害 1.5。不用弹药。' },
  { id: 'rod',   name: '钓竿', icon: '🎣', cost: { wood: 4, scrap: 4 }, tool: 'rod', tech: 'sailing', desc: '更稳定的捕鱼工具。' },
  { id: 'hook',  name: '打捞钩', icon: '⛓️', cost: { wood: 3, scrap: 6 }, hook: 1, desc: '打捞距离 4 → 7 格。' },
  { id: 'arm',   name: '机械打捞臂', icon: '🤖', cost: { steel: 10, scrap: 10 }, hook: 2, tech: 'steel1', desc: '打捞距离 → 11 格，打捞更快。' },
];
D.TOOLS = {
  stick: { name: '带尖的木棍', chance: 0.35, catch: [1, 1] },
  spear: { name: '鱼叉', chance: 0.55, catch: [1, 2] },
  rod:   { name: '钓竿', chance: 0.8,  catch: [2, 3] },
};
D.HOOK_RANGE = [4, 7, 11];

// ---------------------------------------------------------------- 船坞 / 军工 生产
D.SHIPYARD = [
  { id: 'float', name: '钢制浮力块', icon: '🧱', cost: { steel: 5, power: 5 }, time: 10, give: { floats: 1 }, desc: '不会沉；占地超过 4 格的建筑必须建在它上面。' },
  { id: 'float10', name: '钢制浮力块 ×10', icon: '🧱', cost: { steel: 50, power: 50 }, time: 80, give: { floats: 10 }, desc: '批量生产。' },
  { id: 'fishboat', name: '捕鱼船', icon: '🚤', cost: { steel: 20, wood: 15 }, time: 40, ship: 'fish', desc: '需 2 名工人驾驶，自动寻找鱼群捕鱼。' },
  { id: 'minesub', name: '采矿船', icon: '🛥️', cost: { steel: 40, power: 20 }, first: { steel: 15 }, time: 60, ship: 'mine', desc: '自动潜艇，下潜海底开采煤和铁矿石。' },
  { id: 'energyship', name: '新能源收集发电船', icon: '🔆', cost: { steel: 30, rare: 5 }, time: 60, ship: 'energy', tech: 'newenergy', desc: '收集风能和太阳能存入电池，需要召回基地卸载。' },
];
D.MILITARY = [
  { id: 'shell', name: '炮弹 ×10', icon: '🧨', cost: { wood: 5, steel: 15 }, time: 20, give: { shell: 10 }, ammo: 1, desc: '炮塔一发用一枚。' },
  { id: 'rocket', name: '导弹 ×4', icon: '🎇', cost: { wood: 5, steel: 40, rare: 8 }, time: 40, give: { rocket: 4 }, ammo: 1, tech: 'missile', desc: '垂发单元一发用一枚。' },
  { id: 'rifle5', name: '步枪 ×5', icon: '🔫', cost: { wood: 8, steel: 10 }, time: 15, give: { rifle: 5 }, desc: '没在操炮的战士每人一支。' },
  { id: 'w_cannon', name: '炮塔组件', icon: '💣', cost: { steel: 20, power: 10 }, time: 30, give: { w_cannon: 1 } },
  { id: 'w_missile', name: '垂发组件', icon: '🚀', cost: { steel: 50, rare: 10, gas: 10 }, time: 60, give: { w_missile: 1 }, tech: 'missile' },
  { id: 'w_drone', name: '无人机组件', icon: '🛸', cost: { steel: 80, rare: 30, power: 100 }, time: 90, give: { w_drone: 1 }, tech: 'ai' },
  { id: 'w_plasma', name: '等离子组件', icon: '🔮', cost: { steel: 300, rare: 120, nuke: 2 }, time: 150, give: { w_plasma: 1 }, tech: 'plasma' },
];

// 捕鱼船设备（每分钟鱼肉；在鱼群中 ×2.5）
D.FISH_GEAR = [
  { name: '鱼叉', rate: 2 },
  { name: '钓竿', rate: 4, cost: { wood: 10, scrap: 6 } },
  { name: '小型渔网', rate: 8, cost: { scrap: 20, wood: 10 }, tech: 'fishgear' },
  { name: '大型渔网', rate: 16, cost: { steel: 25 }, tech: 'fishgear' },
  { name: '鱼炮', rate: 30, cost: { steel: 40, gas: 10 }, tech: 'cannon' },
];
// 采矿船等级（每分钟产出）
D.MINE_LVL = [
  { name: 'Mk1 浅海采矿', out: { coal: 8, iron: 12 } },
  { name: 'Mk2 深海采矿', out: { coal: 14, iron: 25, reore: 3 }, cost: { steel: 60, power: 40 }, tech: 'deepmine' },
  { name: 'Mk3 海沟采矿', out: { coal: 22, iron: 45, reore: 6, uranium: 2 }, cost: { steel: 150, rare: 20 }, tech: 'nuke1' },
  { name: 'Mk4 智能采矿', out: { coal: 40, iron: 110, reore: 12, uranium: 4 }, cost: { steel: 400, rare: 60 }, tech: 'ai' },
];
D.ENERGY_SHIP = { cap: 300, rate: 12 }; // 每分钟充电，夜间仅风能 40%

// ---------------------------------------------------------------- 科技树
// col: 列（时代），解锁内容由建筑/制作的 tech 字段反查
D.TECH = {
  survival:  { name: '求生本能', cost: 0, col: 0, pre: [], desc: '工作台、集雨器、简易棚屋、储物箱、晒鱼架。' },
  sailing:   { name: '航海术', cost: 15, col: 1, pre: ['survival'], desc: '风帆、打捞网、钓竿。' },
  woodwork:  { name: '木工建筑', cost: 20, col: 1, pre: ['survival'], desc: '小型公寓、通用仓库。' },
  drill:     { name: '军事训练', cost: 35, col: 1, pre: ['survival'], desc: '兵营、弓箭塔、步枪。' },
  husbandry: { name: '畜牧', cost: 40, col: 2, pre: ['woodwork'], desc: '生态牧场。' },
  fishgear:  { name: '渔具改良', cost: 60, col: 2, pre: ['sailing'], desc: '捕鱼船小型/大型渔网。' },
  coal1:     { name: '高压火电', cost: 50, col: 2, pre: ['woodwork'], desc: '高压火电厂、燃煤仓库、电池组。' },
  steel1:    { name: '冶金学', cost: 80, col: 3, pre: ['coal1'], desc: '吹转炉钢厂、铁矿石仓库、防护罩、机械打捞臂。' },
  desal:     { name: '海水淡化', cost: 60, col: 3, pre: ['coal1'], desc: '海水淡化厂、冷库。' },
  shipyard:  { name: '造船工业', cost: 120, col: 4, pre: ['steel1'], desc: '造船厂、重工业仓库。' },
  hydro:     { name: '无土栽培', cost: 120, col: 4, pre: ['desal'], desc: '无土栽培中心、中心厨房。' },
  engine:    { name: '内燃机', cost: 120, col: 4, pre: ['steel1', 'sailing'], desc: '柴油发动机、煤制油装置。' },
  research:  { name: '科学方法', cost: 100, col: 4, pre: ['steel1'], desc: '研发中心。' },
  education: { name: '现代教育', cost: 150, col: 5, pre: ['research'], desc: '大学。' },
  city:      { name: '城市规划', cost: 250, col: 5, pre: ['shipyard'], desc: '浮城公寓。' },
  cannon:    { name: '火炮', cost: 250, col: 5, pre: ['shipyard', 'drill'], desc: '兵工厂、军火库、炮塔、鱼炮。' },
  coal2:     { name: '亚临界火电', cost: 300, col: 5, pre: ['steel1'], desc: '亚临界火电厂。' },
  steel2:    { name: '平炉炼钢', cost: 300, col: 5, pre: ['steel1'], desc: '平炉钢厂、二级防护罩。' },
  deepmine:  { name: '深海采矿', cost: 400, col: 6, pre: ['shipyard'], desc: '采矿船 Mk2（稀土矿）、稀土提炼中心。' },
  newenergy: { name: '新能源', cost: 450, col: 6, pre: ['coal2', 'deepmine'], desc: '新能源收集发电船、电力推进器、超导储能。' },
  coal3:     { name: '超临界火电', cost: 700, col: 6, pre: ['coal2'], desc: '超临界火电厂。' },
  steel3:    { name: '碱性转炉', cost: 700, col: 6, pre: ['steel2'], desc: '碱性转炉钢厂、三级防护罩。' },
  missile:   { name: '导弹技术', cost: 1000, col: 7, pre: ['cannon', 'deepmine'], desc: '导弹、导弹垂发单元。' },
  coal4:     { name: '超超临界火电', cost: 1200, col: 7, pre: ['coal3'], desc: '超超临界火电厂。' },
  steel4:    { name: '氧气转炉', cost: 1200, col: 7, pre: ['steel3'], desc: '氧气转炉钢厂。' },
  nuke1:     { name: '核物理', cost: 2000, col: 8, pre: ['coal4', 'deepmine'], desc: '原型核发电厂、核燃料加工厂、采矿船 Mk3（铀矿）。' },
  steel5:    { name: '电弧炉', cost: 2000, col: 8, pre: ['steel4', 'coal4'], desc: '电弧炉钢厂。' },
  nuke2:     { name: '二代核电', cost: 3000, col: 9, pre: ['nuke1'], desc: '二代核发电厂。' },
  ai:        { name: '人工智能', cost: 3500, col: 9, pre: ['nuke1', 'education'], desc: '算力中心、大学城、无人机、霓虹生态塔、采矿船 Mk4。' },
  steel6:    { name: '一体化钢厂', cost: 4500, col: 10, pre: ['steel5', 'ai'], desc: '一体化钢厂。' },
  nuke3:     { name: '三代核电', cost: 5000, col: 10, pre: ['nuke2'], desc: '三代核发电厂、核动力推进器。' },
  nuke4:     { name: '四代核电', cost: 7000, col: 11, pre: ['nuke3', 'ai'], desc: '四代核发电厂（占地仅 4）。' },
  plasma:    { name: '等离子物理', cost: 8000, col: 11, pre: ['nuke3', 'missile'], desc: '等离子组件、等离子炮塔。' },
  fusion:    { name: '可控核聚变', cost: 5000, col: 12, pre: ['nuke4', 'plasma'], desc: '核聚变发电厂。' },
  antigrav:  { name: '反重力', cost: 6500, col: 13, pre: ['fusion'], desc: '反重力引擎。' },
  skycarrier:{ name: '空天母舰', cost: 9000, col: 14, pre: ['antigrav', 'steel6'], desc: '空天母舰舰桥。升空，飞向群星！' },
};

// ---------------------------------------------------------------- 遗物
// 旧世界留下的手稿和书，每件是一项科技的前提（顺序 = 科技的先后）。要到海岛上去找：
// 每件只在一座确定的遗迹岛上（site），别处找不到。岛上有武装驻守，打掉了才能派队上去搜。找到时还会随机加一些科研点。
// site：at 岛中间的主遗迹；dist 离开局位置多远（格）；lvl / hp / atk 守军的等级、耐久、每秒伤害，越往后的科技守得越严。
D.RELICS = {
  davinci:  { name: '达·芬奇手稿', icon: '📜', tech: 'shipyard', site: { at: '比萨斜塔', dist: 45, lvl: 1, hp: 100, atk: 2.5 },
    story: '泛黄的纸页上画满了齿轮、螺旋桨和船体的剖面。五百多年前的一个人，已经把会动的机器想了个遍。' },
  newton:   { name: '牛顿《自然哲学的数学原理》', icon: '📕', tech: 'research', site: { at: '大本钟', dist: 80, lvl: 2, hp: 200, atk: 4 },
    story: '一本被海水泡皱的厚书。三条定律加上万有引力——世界第一次可以被算出来。' },
  faraday:  { name: '法拉第的实验日记', icon: '📓', tech: 'newenergy', site: { at: '哈利法塔', dist: 130, lvl: 5, hp: 1200, atk: 15 },
    story: '线圈、磁铁和密密麻麻的手写记录：让磁场动起来，导线里就有了电。' },
  curie:    { name: '居里夫人的实验记录', icon: '📗', tech: 'nuke1', site: { at: '埃菲尔铁塔', dist: 180, lvl: 8, hp: 4000, atk: 40 },
    story: '铅盒里的笔记本到今天还带着微弱的放射性。她从几吨矿渣里，提炼出了会自己发光的元素。' },
  turing:   { name: '图灵的论文手稿', icon: '📘', tech: 'ai', site: { at: '东方明珠塔', dist: 240, lvl: 11, hp: 7000, atk: 60 },
    story: '《论可计算数》。一台只会读写纸带的、想象中的机器，后来变成了所有的计算机。' },
  einstein: { name: '爱因斯坦的相对论手稿', icon: '📙', tech: 'antigrav', site: { at: '自由女神像', dist: 300, lvl: 15, hp: 40000, atk: 200 },
    story: '质量让时空弯曲，弯曲的时空告诉物体怎样运动。读懂它，也许就能让一座城市离开海面。' },
};
for (const id in D.RELICS) D.TECH[D.RELICS[id].tech].need = id;
D.EXPEDITION = { time: 10, relicTime: 16, relicChance: 0, capsuleChance: 0, truckTech: 'engine', truckBonus: 1.5 };

// ---------------------------------------------------------------- 海上事物
D.DEBRIS = [
  { id: 'plank',  name: '漂流木板', w: 30, loot: { wood: [2, 4] } },
  { id: 'junk',   name: '废料堆',   w: 24, loot: { scrap: [2, 4], wood: [0, 1] } },
  { id: 'bottle', name: '漂流瓶',   w: 10, loot: { water: [1, 3] } },
  { id: 'can',    name: '罐头',     w: 8,  loot: { fish: [1, 3] } },
  { id: 'barrel', name: '油桶',     w: 10, loot: { gas: [2, 5], coal: [0, 4] } },
  { id: 'crate',  name: '密封货箱', w: 9,  loot: { wood: [2, 5], scrap: [2, 5], seeds: [0, 2], iron: [0, 6] } },
  { id: 'capsule',name: '数据胶囊', w: 5,  loot: { rp: [4, 12] } },
];

D.ISLANDS = {
  forest:  { name: '森林岛', color: '#5fa35a', desc: '可获取木材', pool: { wood: [60, 120] }, per: { wood: [15, 25] } },
  seeds:   { name: '花果岛', color: '#86c26a', desc: '可获取植物种子', pool: { seeds: [10, 20], fruit: [20, 40] }, per: { seeds: [3, 6], fruit: [5, 10] } },
  animals: { name: '牧原岛', color: '#a7c46a', desc: '可获取驯化动物', pool: { animals: [3, 6], meat: [20, 40] }, per: { animals: [1, 2], meat: [6, 10] } },
  coal:    { name: '煤矿岛', color: '#5c5a58', desc: '黑色的煤层露在断崖上，可获取煤', pool: { coal: [140, 260] }, per: { coal: [28, 42] } },
  iron:    { name: '铁矿岛', color: '#9a6a52', desc: '锈红色的露天矿坑，可获取铁矿石', pool: { iron: [180, 340] }, per: { iron: [36, 55] } },
  reore:   { name: '稀土矿岛', color: '#9a90ac', desc: '岩缝里长着淡紫色的晶体，可获取稀土矿', pool: { reore: [40, 80] }, per: { reore: [8, 14] } },
  uranium: { name: '铀矿岛', color: '#8f9468', desc: '岩缝里透着暗绿色的光，可获取铀矿', pool: { uranium: [14, 28] }, per: { uranium: [3, 6] } },
  natives: { name: '土著岛', color: '#7fb06a', desc: '可征召土著' },
  relic:   { name: '遗迹岛', color: '#6d7f8a', desc: '旧世界的废墟，藏着一件科技文献，有武装驻守' },
};
// 第一部的岛：同时有几座、出现在离基地多远、彼此至少隔多远（岛心之间，格）；w 是各种岛出现的权重。
// 遗迹岛不在这里：一共六座，位置开局就定好（World.initSites）
D.ISLE = { max: 8, near: 30, far: 85, gap: 24, gapMax: 44,   // 基地大了 gap 跟着变大，最多到 gapMax（World.isleGap）
  w: { forest: 20, coal: 14, iron: 16, seeds: 12, animals: 11, natives: 17, reore: 6, uranium: 4 } };
// 土著：送礼的成功率、每被拒一次加多少、礼物贵多少；武力征召时动手的机会、每人的耐久和伤害、打赢后肯跟你走的比例
D.NATIVES = { gift: 0.6, more: 0.15, dearer: 0.5, fight: 0.5, hp: 14, atk: 0.4, join: 0.6 };

// 被救的人带来的线索（第一部，js/clue.js）：说的是哪一样的权重、离基地多远、记号留多久（秒）；
// art：救人场景的图，放在 sc/zhou/rescue/，one = 救落水者用，boat = 接难民用。还没有图，先空着，卡片上用头像顶着
D.CLUE = { w: { island: 32, school: 12, pirate: 18, refugee: 12, ruin: 12, hulk: 14 }, dist: [28, 62], keep: 1440, art: { one: [], boat: [] } };
// 大型漂浮物（第一部）：东西多，但一直往远处漂，要开得比它快才追得上。loot 按等级再乘 1 + 0.25 ×（等级 − 1）
D.HULK = {
  ship:    { name: '货轮残骸', icon: '🚢', desc: '断掉的前半截货轮，甲板上还堆着集装箱', loot: { steel: [30, 60], scrap: [30, 60], wood: [30, 60] } },
  silo:    { name: '漂流粮仓', icon: '🌾', desc: '几个绑在浮箱上的粮仓，封得好好的', loot: { grain: [60, 120], meal: [10, 25], seeds: [3, 8] } },
  barge:   { name: '油驳', icon: '🛢️', desc: '没人要的驳船，油舱是满的', loot: { gas: [30, 60], coal: [60, 120], scrap: [10, 30] } },
  pontoon: { name: '军用浮箱', icon: '🎖️', desc: '盖着帆布的军用物资', tech: 'cannon', loot: { shell: [15, 30], rifle: [2, 5], steel: [20, 40], rare: [4, 10] } },
};
// reach 追到几格内能拴缆绳、time 搬几秒、slow / quick 漂多快（格/秒）、fast 是快的那种的机会、spawn 每秒出现的机会
D.HULK_RULE = { reach: 3, time: 6, slow: [0.35, 0.65], quick: [0.8, 1.2], fast: 0.4, spawn: 0.007 };
// 海上的敌人（第一部）：同时最多几条船、几座浮台；海盗占多少（第 5 天前 / 后）；从第几天起成队出现、多大机会；耐久和伤害在公式上再乘多少
D.FOE = { ships: 6, bases: 3, spawn: 0.1, pirate: [0.5, 0.62], squadDay: 5, squad: 0.4, hp: 1.25, atk: 1.15,
  wreck: 9,     // 打垮的海盗浮城，几秒（现实时间）没拼接就自动拆成材料
  rise: 4,      // 海域危险度几天涨一级（第二部还是 2 天）
  quiet: 240 };  // 打完一仗，海盗至少多少秒（游戏里的分钟）不会找上门；修船最久 80 秒，够用

D.FACTIONS = {
  pirate:  { name: '海盗浮城', color: '#ff3b6b', hostile: true },
  trader:  { name: '商队浮台', color: '#ffd166' },
  ruin:    { name: '废弃平台', color: '#8fa3b0' },
};

D.NAMES = {
  pirate: ['血鲨号', '黑潮号', '锈牙号', '裂浪号', '夜枭号', '毒鳐号', '断锚号', '铁颚号', '鬼礁号', '灰鲭号', '渡鸦号', '沉钟号'],
  pirateBase: ['锈港', '赤礁堡', '霓虹鬼城', '断桅寨', '深渊集市'],
  trader: ['信天翁商会', '蓝鲸货栈', '流萤商船', '海猫小铺', '风铃商队'],
  island: ['无名礁', '雾屿', '萤火岛', '风之谷', '月眠岛', '琥珀屿', '青苔岛', '星砂岛'],
};
