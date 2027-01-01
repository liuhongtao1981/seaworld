// 海洋崛起 —— 状态与通用工具
'use strict';

window.G = {
  s: null,          // 可存档状态
  occ: new Map(),   // "x,y" -> building id
  bmap: new Map(),  // id -> building
  rates: {},        // 资源每分钟变化
  fx: [],           // 视觉特效（不存档）
  particles: [],
  selected: null,   // {kind:'building'|'entity'|'ship', id}
  mode: null,       // 'build' | 'expand' | 'demolish'
  buildType: null,
  hover: null,
  battleFx: [],
  island: null,     // 当前登录的小岛名字；没登录时不存档
};

const SAVE_KEY = 'ocean_rise_save_v1'; // 旧版的单一存档；第一次运行新版时迁移成小岛「空之岛」
function escHtml(v) { return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------------------------------------------------------------- 分数（排行榜用）
// 直接从存档状态算，不依赖 G，这样没登录时也能给别的小岛补算分数
const SCORE = { tech: 100, pop: 10, tile: 5, kill: 50, annex: 200, rescue: 20, clear: 10000, fastDays: 200, fastPerDay: 50 };
function scoreOf(s) {
  const st = s.stats || {};
  const pop = 1 + s.pop.worker + s.pop.soldier + s.pop.scholar + s.pop.scientist;
  // 第二部：在第一部通关成绩的基础上往上加（刚进第二部时分数不变）
  if (s.part === 2) return Math.round((s.p1 ? s.p1.score || 0 : 0) + (Object.keys(s.tech).length - 1) * SCORE.tech + (pop - 1) * SCORE.pop
    + Math.max(0, Object.keys(s.base.tiles).length - 6) * SCORE.tile + Object.keys(s.relics || {}).length * 2000 + ((s.sector || 1) - 1 + (s.sectorDone ? 1 : 0)) * 1000 + (st.kills || 0) * SCORE.kill + (s.launched ? 20000 : 0));   // 跃迁成功 +20000
  let v = Object.keys(s.tech).length * SCORE.tech + pop * SCORE.pop + Object.keys(s.base.tiles).length * SCORE.tile
    + (st.kills || 0) * SCORE.kill + (st.annexed || 0) * SCORE.annex + (st.rescued || 0) * SCORE.rescue;
  if (s.launched) v += SCORE.clear + Math.max(0, SCORE.fastDays - (s.launchDay || dayOf(s.t))) * SCORE.fastPerDay;
  return Math.round(v);
}

// ---------------------------------------------------------------- 小岛（存档档位）
// 每座小岛一个存档，用小岛名字区分，登录要输 3 位密码。全部存在本机浏览器的 localStorage 里：
// 名字只在这台设备的这个浏览器里不能重复，密码只是防误进别人的档，不是真正的安全措施。
const Saves = {
  INDEX: 'ocean_rise_islands',   // { 名字: { pw, saved, day, pop, score, cleared, best, clearedEver, clearDay } }
  PREFIX: 'ocean_rise_save::',   // + 名字 = 该小岛的存档
  LAST: 'ocean_rise_last',       // 上次登录的小岛，用来预选
  LEGACY_NAME: '空之岛', LEGACY_PW: 'aaa',
  NAME_MAX: 12,
  idx: {},
  hash(name, pw) {
    const str = 'ocean-rise|' + name + '|' + pw;
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  },
  init() {
    try { Saves.idx = JSON.parse(localStorage.getItem(Saves.INDEX) || '{}') || {}; } catch (e) { Saves.idx = {}; }
    // 旧版存档 → 「空之岛」
    try {
      const old = localStorage.getItem(SAVE_KEY);
      if (old && !Saves.find(Saves.LEGACY_NAME)) {
        const n = Saves.LEGACY_NAME;
        let day = 1, pop = 1;
        try { const o = JSON.parse(old); day = dayOf(o.t); pop = 1 + o.pop.worker + o.pop.soldier + o.pop.scholar + o.pop.scientist; } catch (e) { /* 存档损坏也照样搬过去 */ }
        localStorage.setItem(Saves.PREFIX + n, old);
        Saves.idx[n] = { pw: Saves.hash(n, Saves.LEGACY_PW), saved: Date.now(), day, pop };
        Saves.write();
        if (localStorage.getItem(Saves.PREFIX + n) === old) localStorage.removeItem(SAVE_KEY);
      }
    } catch (e) { console.error(e); }
    // 还没有分数记录的小岛（旧版本留下的）：读它的存档补算一次
    try {
      let dirty = false;
      for (const n in Saves.idx) {
        if (Saves.idx[n].score !== undefined) continue;
        try { const o = JSON.parse(localStorage.getItem(Saves.PREFIX + n)); if (o && (o.ver === 1 || o.ver === 2)) { Saves.record(n, o); dirty = true; } } catch (e) { /* 存档读不了就先不计分 */ }
      }
      if (dirty) Saves.write();
    } catch (e) { console.error(e); }
  },
  // 把一份存档状态的成绩记到小岛档案里。best 是历史最高分，重新开始也不会丢
  record(n, st) {
    const m = Saves.idx[n];
    if (!m) return;
    const sc = scoreOf(st), day = dayOf(st.t), cleared = !!st.launched || st.part === 2;   // 进了第二部 = 第一部已经通关
    Object.assign(m, { day, pop: 1 + st.pop.worker + st.pop.soldier + st.pop.scholar + st.pop.scientist, score: sc, cleared });
    if (!m.best || sc > m.best.score) m.best = { score: sc, day, cleared };
    m.p2 = Math.max(m.p2 || 0, st.part === 2 ? (st.launched ? 7 : st.sector || 1) : 0);   // 第二部走到了第几个星区（7 = 已经跃迁）
    if (cleared) {
      const cd = st.launchDay || day;
      m.clearedEver = true;
      if (!m.clearDay || cd < m.clearDay) m.clearDay = cd;
    }
  },
  // 排行榜：按历史最高分从高到低；同分时先通关的、通关更快的在前
  rank() {
    return Saves.list().map(i => ({ name: i.name, score: (i.best && i.best.score) || i.score || 0, cleared: !!i.clearedEver, clearDay: i.clearDay || 0, day: i.day || 1, pop: i.pop || 1, p2: i.p2 || 0 }))
      .sort((a, b) => b.score - a.score || (b.cleared - a.cleared) || (a.clearDay - b.clearDay) || a.name.localeCompare(b.name));
  },
  write() { localStorage.setItem(Saves.INDEX, JSON.stringify(Saves.idx)); },
  // 名字不分大小写、不计首尾空格地查重
  norm(name) { return String(name || '').trim().replace(/\s+/g, ' '); },
  find(name) { const k = Saves.norm(name).toLowerCase(); return Object.keys(Saves.idx).find(n => n.toLowerCase() === k) || null; },
  list() { return Object.keys(Saves.idx).map(n => ({ name: n, ...Saves.idx[n] })).sort((a, b) => (b.saved || 0) - (a.saved || 0)); },
  last() { try { return Saves.find(localStorage.getItem(Saves.LAST)); } catch (e) { return null; } },
  checkName(name) {
    const n = Saves.norm(name);
    if (!n) return '请给小岛起个名字';
    if ([...n].length > Saves.NAME_MAX) return `名字最多 ${Saves.NAME_MAX} 个字`;
    if (Saves.find(n)) return `已经有一座叫「${n}」的小岛了，换个名字`;
    return '';
  },
  checkPw(pw) { return /^[A-Za-z0-9]{3}$/.test(pw || '') ? '' : '密码必须是 3 位数字或字母'; },
  // 创建小岛并开始新游戏；成功返回 ''，失败返回原因。extra：在线排行榜的口令和登记结果
  create(name, pw, extra) {
    const err = Saves.checkName(name) || Saves.checkPw(pw);
    if (err) return err;
    const n = Saves.norm(name);
    Saves.idx[n] = Object.assign({ pw: Saves.hash(n, pw), saved: Date.now(), day: 1, pop: 1 }, extra || {});
    try { Saves.write(); } catch (e) { delete Saves.idx[n]; return '浏览器存储空间不足，无法创建'; }
    G.island = n;
    newGame();
    save(true);
    return '';
  },
  // 登录并读档；成功返回 ''，失败返回原因
  login(name, pw) {
    const n = Saves.find(name);
    if (!n) return '没有这座小岛';
    if (Saves.idx[n].pw !== Saves.hash(n, pw || '')) return '密码不对';
    G.island = n;
    if (!load()) {
      // 有存档、但是读不了：绝不能开一局新的盖上去。原样留着，告诉玩家原因
      if (Saves.why) { G.island = null; return `「${n}」的存档打不开：${Saves.why}。原来的存档没有动，可以先导出留底`; }
      newGame(); save(true);
    }
    try { localStorage.setItem(Saves.LAST, n); } catch (e) { /* 忽略 */ }
    return '';
  },
  logout() { G.island = null; },

  why: '',   // 上一次读档失败的原因；空 = 没失败，或者根本还没有存档
  // 检查一份存档读不读得了：返回 { s: 存档 } 或 { err: 原因 }
  parse(raw) {
    let s;
    try { s = JSON.parse(raw); } catch (e) { return { err: '内容已经损坏' }; }
    if (!s || typeof s !== 'object') return { err: '内容已经损坏' };
  if (s.ver !== 1 && s.ver !== 2) return { err: '来自不兼容的版本' };
    if (!(s.base && s.base.tiles && Array.isArray(s.base.buildings) && s.res && s.pop && s.tech && s.queues && s.world && Array.isArray(s.world.entities))) return { err: '缺少必要的内容' };
    if (!Object.keys(s.base.tiles).length) return { err: '里面没有基地' };
    const P = D.PARTS[s.part === 2 ? 2 : 1];
    if (s.base.buildings.some(b => !P.BUILD[b.type])) return { err: '里面有这个版本没有的建筑，应该是更新的版本存的' };
    const yard = P.SHIPYARD.concat(P.MILITARY);
    if (['shipyard', 'military'].some(q => (s.queues[q] || []).some(it => !yard.some(x => x.id === it.id)))) return { err: '里面有这个版本没有的产品，应该是更新的版本存的' };
    return { s };
  },
  // ---- 导出 / 导入：存档只在这个浏览器里，清缓存、换电脑就没了，所以给一个能带走的文件
  // 不含登录密码和在线榜的口令：文件可能会发给别人
  exportText(name) {
    const n = Saves.find(name), raw = n && localStorage.getItem(Saves.PREFIX + n);
    if (!raw) return null;
    const m = Saves.idx[n], out = { app: 'ocean-rise', format: 1, name: n, exported: new Date().toISOString(), day: m.day || 1, pop: m.pop || 1, best: m.best || null, clearDay: m.clearDay || null };
    try { out.save = JSON.parse(raw); } catch (e) { out.raw = raw; }   // 坏掉的存档也原样带走，也许以后修得好
    return JSON.stringify(out);
  },
  // 读一个导出的文件：返回 { name, day, pop, part, best, clearDay, s } 或 { err }
  readExport(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { return { err: '这不是存档文件' }; }
    if (!o || o.app !== 'ocean-rise') return { err: '这不是海洋崛起的存档文件' };
    if (!o.save) return { err: '这个文件里的存档在导出之前就已经损坏了' };
    const r = Saves.parse(JSON.stringify(Saves.scrub(o.save)));
    if (r.err) return { err: '这份存档读不了：' + r.err };
    const s = r.s, day = dayOf(+s.t || 0), pop = 1 + ['worker', 'soldier', 'scholar', 'scientist'].reduce((a, k) => a + (+s.pop[k] || 0), 0);
    const best = o.best && +o.best.score > 0 ? { score: Math.round(+o.best.score), day: +o.best.day || day, cleared: !!o.best.cleared } : null;
    return { name: Saves.norm(Saves.scrub(String(o.name || ''))).slice(0, Saves.NAME_MAX), day, pop, part: s.part === 2 ? 2 : 1, best, clearDay: +o.clearDay || 0, s };
  },
  // 文件可能是别人给的：里面的文字会拼进界面的 HTML，把能当标签用的符号去掉，奇怪的键也不要
  scrub(v, deep) {
    if (typeof v === 'string') return v.replace(/[<>&"'`]/g, '');
    if (!v || typeof v !== 'object') return v;
    if ((deep = deep || 0) > 12) return null;
    if (Array.isArray(v)) return v.map(x => Saves.scrub(x, deep + 1));
    const o = {};
    for (const k of Object.keys(v)) if (k !== '__proto__' && /^[\w,.\-\u4e00-\u9fff]{1,60}$/.test(k)) o[k] = Saves.scrub(v[k], deep + 1);
    return o;
  },
  // 把读好的导出文件存成一座小岛；成功返回 ''
  importAs(x, name, pw) {
    const err = Saves.checkName(name) || Saves.checkPw(pw);
    if (err) return err;
    const n = Saves.norm(name);
    x.s.island = n;
    try {
      localStorage.setItem(Saves.PREFIX + n, JSON.stringify(x.s));
      Saves.idx[n] = { pw: Saves.hash(n, pw), saved: Date.now(), day: x.day, pop: x.pop };
      Saves.record(n, x.s);
      const m = Saves.idx[n];
      if (x.best && x.best.score > m.best.score) m.best = x.best;
      if (m.clearedEver && x.clearDay && x.clearDay < m.clearDay) m.clearDay = x.clearDay;
      Saves.write();
    } catch (e) {
      delete Saves.idx[n]; localStorage.removeItem(Saves.PREFIX + n);
      return '浏览器存储空间不足，没法导入';
    }
    return '';
  },
};

// 响一声（js/sfx.js）。p 里给世界坐标 x、y 就从那个方向传来
function sfx(name, p) { if (window.Sfx) Sfx.play(name, p); }
function rand(a, b) { return a + Math.random() * (b - a); }
function randi(a, b) { return Math.floor(rand(a, b + 1)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function key(x, y) { return x + ',' + y; }
function fmt(n) {
  if (n === undefined || n === null || isNaN(n)) return '0';
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'k';
  if (a >= 100) return Math.floor(n).toString();
  if (a >= 10) return n.toFixed(0);
  return (Math.floor(n * 10) / 10).toString();
}

function newGame() {
  usePart(1);
  const s = {
    ver: 1,
    t: 0,
    speed: 1,
    res: {}, rp: 0,
    seen: { water: true },
    hero: { tool: 'rod', hook: 0, busy: null },
    pop: { worker: 0, soldier: 0, scholar: 0, scientist: 0 },
    health: 100,
    base: { x: 0, y: 0, tiles: {}, buildings: [], nextId: 1, hp: 60, dmg: 0, sink: {}, nav: null, steer: null },
    tech: { survival: true },
    fleet: [],
    queues: { shipyard: [], military: [] },
    train: { soldier: 0, prog: 0 },
    world: {
      entities: [], nextId: 1, current: { x: 0.06, y: 0.035 },
      weather: 'clear', weatherT: 150, wind: 1, firstRain: false,
      lastSciDay: 0, dist: 0,
    },
    stats: { rescued: 0, kills: 0, annexed: 0, salvaged: 0 },
    battle: null,
    launched: false,
    relics: {},
    rules: 2,
    log: [],
  };
  for (const r in D.RES) s.res[r] = 0;
  s.res.water = 3;
  // 2x2 小平台
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) s.base.tiles[key(x, y)] = 'w';
  G.s = s;
  rebuildMaps();
  World.initSpawn();
  log('你在一座漂泊的小平台上醒来。脑海一片空白，身边只有一瓶淡水和一把钓竿。', 'story');
  log('提示：点击海面上的漂浮物进行打捞，点击底部「捕鱼」获取食物。右键海面设置航向。', 'tip');
}

// 存到当前登录小岛的档位里；没登录（标题画面的临时世界）时什么都不做
function save(silent) {
  const n = G.island;
  if (!n || !G.s || !Saves.idx[n]) return false;
  try {
    G.s.island = n;
    G.s.ver = P2() ? 1 : 2;   // 第一部的规则大改（2026-12-31）以后写 2：主线版认不得新的岛和弹药，会说明读不了、不动它；第二部的存档两边通用
    localStorage.setItem(Saves.PREFIX + n, JSON.stringify(G.s));
    Saves.idx[n].saved = Date.now();
    Saves.record(n, G.s);
    Saves.write();
    if (window.Online) Online.sync(n); // 成绩有变化时上传到在线排行榜（没配置服务地址时什么都不做）
    localStorage.setItem(Saves.LAST, n);
    if (!silent) toast(`已保存到「${n}」`);
    return true;
  } catch (e) { console.error(e); toast('保存失败'); return false; }
}
function load() {
  const n = G.island;
  Saves.why = '';
  if (!n) return false;
  const prev = G.s, part = D.part;
  try {
    const raw = localStorage.getItem(Saves.PREFIX + n);
    if (!raw) return false;
    const r = Saves.parse(raw);
    if (r.err) { Saves.why = r.err; return false; }
    const s = r.s;
    usePart(s.part === 2 ? 2 : 1);   // 这份存档是第几部的，就换上第几部的数据
    if (s.part === 2) useSector(s.sector || 1);   // 第二部：再换上所在星区的
    for (const r in D.RES) if (s.res[r] === undefined) s.res[r] = 0;
    s.island = n;
    s.relics = s.relics || {};
    if (!s.seenBuilt) {   // 旧存档：已经建成的建筑种类都算见过，不然读档后每种再建一座都要全屏闪现一次
      s.seenBuilt = {};
      for (const b of s.base.buildings) if (!(b.build > 0)) s.seenBuilt[b.type] = 1;
    }
    const noSites = s.part !== 2 && !s.world.sites;
    if (s.part !== 2 && window.Goals) Goals.migrate(s);   // 旧存档：过去的时代算完成，不补发奖励
    for (const id in D.RELICS) if (s.tech[D.RELICS[id].tech]) s.relics[id] = true; // 旧存档里已经研究过的科技：对应的遗物直接补上
    G.s = s;
    rebuildMaps();
    if (noSites) World.oldIslands(s);
    if (s.part !== 2 && !s.base.sink) Raft.old(s);
    if (s.part !== 2 && s.base.dmg === undefined) {   // 旧存档：耐久改成记伤，弹药先给够一次的量
      s.base.dmg = Math.max(0, hullFull() - s.base.hp);
      for (const r of War.AMMO) if (s.base.buildings.some(b => (D.BUILD[b.type].weapon || {}).ammo === r)) { s.res[r] = Math.max(s.res[r], 10); s.seen[r] = true; }
      log('规则更新：炮塔和导弹要用弹药，由兵工厂生产，存在军火库；防护罩一直要用电；战后耐久不会自己恢复，要下令修船；每一仗都有伤亡。', 'tip');
    }
    if (!s.rules) {
      s.rules = 2;
      log('规则更新：① 建筑要挨着空的浮力块（通路）才能工作；② 工人每天只上一班 8 小时，建筑默认只开早班，在建筑面板里可以加开中班、夜班。', 'tip');
    }
    return true;
  } catch (e) {
    // 读到一半出错：换回原来的画面（标题背后的临时世界），存档不动
    console.error(e);
    Saves.why = '读取时出错';
    usePart(part); G.s = prev;
    if (prev) rebuildMaps();
    return false;
  }
}

// 建筑可旋转 90°：返回（可能旋转后的）建筑定义
const _rotDefs = {};
function rdef(type, rot) {
  const d = D.BUILD[type];
  if (!rot || d.w === d.h) return d;
  return _rotDefs[type] || (_rotDefs[type] = Object.assign(Object.create(d), { w: d.h, h: d.w }));
}
function bdef(b) { return rdef(b.type, b.rot); }

// 建造用时（现实秒 = 游戏分钟）：占地越大、用料越多越久，最长一个游戏日
function buildTime(type) {
  const d = D.BUILD[type];
  let n = 0;
  for (const r in d.cost) n += d.cost[r];
  return Math.min(D.DAY_SECONDS, Math.round(20 + 12 * d.w * d.h + 3 * Math.pow(n, 0.6)));
}
// 把秒数写成游戏里的时间（1 现实秒 = 1 游戏分钟）
function gameDur(sec) {
  const m = Math.max(1, Math.ceil(sec));
  return m < 60 ? m + ' 分钟' : Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
}
// 木制的地块：'w' 好的，'o' 快沉了的（剩不到 D.WOOD.warn[0] 天，画得旧一点）
function isWood(t) { return t === 'w' || t === 'o'; }
// 能升级的建筑：现在这一级的定义（输入、产出换成这一级的）；下一级 { cost, tech, … }，到顶了是 undefined
const _lvDefs = {};
function ldef(b) {
  const d = D.BUILD[b.type], n = b.lvl || 1;
  if (!d.lv || n < 2) return d;
  const k = b.type + n;
  return _lvDefs[k] || (_lvDefs[k] = Object.assign(Object.create(d), { in: d.lv[n - 1].in, out: d.lv[n - 1].out }));
}
function lvls(b) { return b.type === 'armor' && !P2() ? D.SHIELD_LVL : D.BUILD[b.type].lv || null; }
function nextLvl(b) { const l = lvls(b); return l ? l[b.lvl || 1] : undefined; }
// 防护罩现在这一级、下一级的数据
function shieldLvl(b, up) { return D.SHIELD_LVL[(b.lvl || 1) - 1 + (up || 0)]; }
// 一座建筑一共花了多少材料（算上升级的），拆除时按它退
function spentOn(b) {
  const c = { ...D.BUILD[b.type].cost };
  const l = lvls(b) || [];
  for (let i = 1; i < (b.lvl || 1) && l[i]; i++) for (const r in l[i].cost) c[r] = (c[r] || 0) + l[i].cost[r];
  return c;
}
// 建筑或地块变化后调用，使各类缓存失效
function rebuildMaps() {
  G.occ.clear(); G.bmap.clear();
  const counts = {}, done = {}, caps = { ...D.BASE_CAP }, capR = {};
  let house = 1, armor = 0;
  const shields = [];   // 第一部的防护罩：通着电才算数，见 War.shields
  for (const b of G.s.base.buildings) {
    G.bmap.set(b.id, b);
    const d = bdef(b);
    for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) G.occ.set(key(b.x + i, b.y + j), b.id);
    counts[b.type] = (counts[b.type] || 0) + 1;
    if (b.build > 0) continue; // 施工中：占着地，但还不提供容量、住房、装甲
    done[b.type] = (done[b.type] || 0) + 1;
    if (d.storage) for (const c in d.storage) caps[c] += d.storage[c];
    if (d.store) for (const r in d.store) capR[r] = (capR[r] || 0) + d.store[r];   // 专用的罐（第二部的冰罐、气罐）：只给某一种资源加容量
    if (b.type === 'armor' && !P2()) shields.push(b);
    house += d.housing || 0; armor += b.type === 'armor' ? shieldLvl(b).armor : d.armor || 0;
  }
  G.counts = counts; G.done = done; G.caps = caps; G.capR = capR; G.housing = house; G.armor = armor; G.shields = shields;
  G.buildVer = (G.buildVer || 0) + 1;
  tilesChanged();
}
// 是否通电（带迟滞：电量在 0 附近抖动时不会让画面反复切换/重烘焙）
let _pw = false, _pwOff = 0;
function isPowered() {
  const p = G.s ? G.s.res.power : 0, now = performance.now();
  if (p > 5) { _pw = true; _pwOff = 0; }
  else if (p <= 1 && _pw) { if (!_pwOff) _pwOff = now; else if (now - _pwOff > 4000) _pw = false; }
  return _pw;
}
function tilesChanged() { G.bounds = null; G.tileVer = (G.tileVer || 0) + 1; }
// 地块列表（按绘制深度排序，带边缘信息），有缓存
function tileList() {
  if (G._tl && G._tlVer === G.tileVer) return G._tl;
  const t = G.s.base.tiles, list = [];
  for (const k in t) { const i = k.indexOf(','); list.push({ x: +k.slice(0, i), y: +k.slice(i + 1), t: t[k], k }); }
  list.sort((a, b) => (a.x + a.y) - (b.x + b.y));
  for (const q of list) {
    q.ex = !t[key(q.x + 1, q.y)]; q.ey = !t[key(q.x, q.y + 1)]; q.bx = !t[key(q.x - 1, q.y)]; q.by = !t[key(q.x, q.y - 1)];
    q.edge = q.ex || q.ey || q.bx || q.by;
    q.h = hash(q.x * 7 + 3, q.y * 13 + 1); q.h2 = hash(q.y * 5 + 11, q.x * 3 + 2);
    // 甲板边缘的装饰小物
    q.prop = null;
    if (q.edge && list.length > 5) {
      const r = hash(q.x * 17 + 5, q.y * 29 + 7), wood = isWood(q.t);
      if (P2()) q.prop = r < 0.05 ? 'crates' : r < 0.12 ? 'neon' : r < 0.16 ? 'lantern' : null;   // 太空里没有盆栽和猫
      else if (r < 0.07) q.prop = 'plant'; else if (r < 0.12) q.prop = 'lantern'; else if (r < 0.15) q.prop = 'crates';
      else if (r < 0.19) q.prop = wood ? 'buoy' : 'neon';
      else if (r < 0.205) q.prop = 'cat'; else if (r < 0.22) q.prop = 'stool'; else if (r < 0.235) q.prop = 'fishnet'; else if (r < 0.25) q.prop = 'laundry';
    }
  }
  G._tl = list; G._tlVer = G.tileVer;
  return list;
}

// ---------------------------------------------------------------- 资源
function cap(r) { return r === 'rp' ? Infinity : G.caps[D.RES[r].cat] + ((G.capR && G.capR[r]) || 0); }
const capC = cap;
function getR(r) { return r === 'rp' ? G.s.rp : G.s.res[r]; }
function addR(r, n) {
  if (r === 'rp') { G.s.rp += n; return n; }
  const s = G.s;
  const c = capC(r);
  const before = s.res[r];
  s.res[r] = Math.max(0, Math.min(c, before + n));
  if (n > 0 && s.res[r] > 0) s.seen[r] = true;
  return s.res[r] - before;
}
function canPay(cost) {
  for (const r in cost) if (getR(r) + 1e-9 < cost[r]) return false;
  return true;
}
function pay(cost) {
  if (!canPay(cost)) return false;
  for (const r in cost) { if (r === 'rp') G.s.rp -= cost[r]; else G.s.res[r] -= cost[r]; }
  return true;
}
// 船坞、军工里一件东西现在的价钱：第一艘采矿船便宜
function queueCost(src) {
  const s = G.s;
  return src.first && !P2() && !s.stats.mine && !s.fleet.some(f => f.type === src.ship) && !s.queues.shipyard.some(q => q.id === src.id) ? src.first : src.cost;
}
function costStr(cost) {
  return Object.entries(cost).map(([r, n]) => {
    const ok = getR(r) >= n;
    const nm = r === 'rp' ? '🔬' : D.RES[r].icon;
    return `<span class="${ok ? 'ok' : 'no'}">${nm}${fmt(n)}</span>`;
  }).join(' ');
}
function foodTotal() {
  let t = 0;
  for (const f of D.FOODS) t += G.s.res[f] * D.RES[f].food;
  return t;
}

// ---------------------------------------------------------------- 人口
function popTotal() { const p = G.s.pop; return 1 + p.worker + p.soldier + p.scholar + p.scientist; }
function housing() { return G.housing; } // 含主角
function freeHousing() { return housing() - popTotal(); }
function addPeople(type, n) {
  const room = Math.max(0, freeHousing());
  const k = Math.min(room, n);
  G.s.pop[type] += k;
  return k;
}

// ---------------------------------------------------------------- 科技
function techOk(t) { return !t || !!G.s.tech[t]; }
function techAvailable(id) {
  const t = D.TECH[id];
  return !G.s.tech[id] && t.pre.every(p => G.s.tech[p]) && (!t.need || !!G.s.relics[t.need]);
}
// 一项科技还缺什么：{ pre: [没研究的前置科技], need: 没找到的遗物 id 或 null }
function techMissing(id) {
  const t = D.TECH[id];
  return { pre: t.pre.filter(p => !G.s.tech[p]), need: t.need && !G.s.relics[t.need] ? t.need : null };
}

// ---------------------------------------------------------------- 基地几何
function tileCount() { return tileList().length; }
function countB(type) { return G.counts[type] || 0; }       // 含施工中的
function countDone(type) { return G.done[type] || 0; }      // 只算建好的
function baseBounds() {
  if (G.bounds) return G.bounds;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const q of tileList()) {
    const x = q.x, y = q.y;
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  G.bounds = { x0, y0, x1: x1 + 1, y1: y1 + 1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 };
  return G.bounds;
}
// 世界坐标中基地中心
function baseCenter() {
  const b = baseBounds();
  return { x: G.s.base.x + b.cx, y: G.s.base.y + b.cy };
}
// 世界点到基地矩形的距离
function distToBase(wx, wy) {
  const b = baseBounds(), bx = G.s.base.x, by = G.s.base.y;
  const dx = Math.max(bx + b.x0 - wx, 0, wx - (bx + b.x1));
  const dy = Math.max(by + b.y0 - wy, 0, wy - (by + b.y1));
  return Math.hypot(dx, dy);
}
function nearestTileWorld(wx, wy) {
  let best = null, bd = 1e9;
  const bx = G.s.base.x, by = G.s.base.y;
  for (const q of tileList()) {
    if (!q.edge) continue;
    const d = (bx + q.x + 0.5 - wx) ** 2 + (by + q.y + 0.5 - wy) ** 2;
    if (d < bd) { bd = d; best = { x: bx + q.x + 0.5, y: by + q.y + 0.5 }; }
  }
  return best;
}
function maxBaseHP() {
  if (P2()) return 40 + tileCount() * 5 + G.armor;
  let a = 0;
  for (const b of G.shields || []) if (b.on && !b.dead) a += shieldLvl(b).armor;
  return 40 + tileCount() * 5 + a;
}
// 第一部：所有防护罩都通着电时的上限
function hullFull() { return 40 + tileCount() * 5 + G.armor; }

// ---------------------------------------------------------------- 日志 / 时间
function log(msg, type) {
  const s = G.s;
  s.log.push({ t: s.t, msg, type: type || 'info' });
  if (s.log.length > 80) s.log.shift();
  if (window.UI) UI.pushLog(msg, type);
}
function dayOf(t) { return Math.floor(t / D.DAY_SECONDS) + 1; }
function clockStr(t) {
  const m = Math.floor((t % D.DAY_SECONDS) / D.DAY_SECONDS * 1440);
  const hh = Math.floor(m / 60) + 8; // 第一天从早上 8 点开始
  return String(hh % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
// 0 = 午夜, 1 = 正午 亮度
function daylight(t) {
  const h = ((t % D.DAY_SECONDS) / D.DAY_SECONDS * 24 + 8) % 24;
  // 6点日出 18点日落 平滑
  const x = Math.cos((h - 13) / 24 * Math.PI * 2);
  return clamp(0.5 + x * 0.75, 0, 1);
}
