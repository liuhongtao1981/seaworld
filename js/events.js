// 海洋崛起 —— 第一部的随机事件：每隔几分钟一张二选一的小卡片
//   不暂停游戏；60 秒（现实时间，暂停、开着弹窗、交战时不走）不选，就按 def 那一项处理
//   战斗中、开着弹窗、暴风雨、工程试车时不出现；帮助里可以整个关掉（UI.pref.events）
//   s.ev = { next: 下一次最早什么时候, cur: {id, k: 数量倍数, left: 剩几秒}, recent: [最近几件], later: [{t, what}],
//            work: {m: 产出倍数, until}, fast: 下一座建筑施工减半, cat: 有猫 }
//   选项 { txt, cost: {资源: 数量}（food = 食物份数）, ok(): 能不能选, why: 不能选的原因, run(): 做事并返回一句日志 }
'use strict';

window.Ev = {
  WAIT: 60, real: 180,   // real：离上一件过了多少现实秒；倍速再快也至少隔 3 分钟
  // 数量跟着海域危险度涨
  scale() { const c = baseCenter(); return Math.min(6, 1 + 0.3 * (World.levelAt(c.x, c.y) - 1)); },
  gain(o) { // 收下一批东西，返回「🪵+8 …」
    const got = [];
    for (const r in o) { const g = addR(r, o[r]); if (g >= 1) got.push((r === 'rp' ? '🔬' : D.RES[r].icon) + '+' + fmt(Math.floor(g))); }
    return got.join(' ') || '可惜仓库放不下了';
  },
  hp(n) { const s = G.s; s.health = clamp(s.health + n, n < 0 ? Math.min(5, s.health) : 0, 100); },   // 事件不会直接要人命
  LIST: [
    { id: 'fridge', icon: '🧊', name: '漂来的冷藏柜', txt: '柜门锈死了，里面还有响动——也许是没坏的食物，也许是别的。', def: 1,
      opts: k => [
        { txt: '撬开看看', note: `七成：鱼肉 ${Math.round(30 * k)}；三成：健康 −8`, run: () => Math.random() < 0.7 ? `冷藏柜里的东西居然还能吃。${Ev.gain({ fish: Math.round(30 * k) })}` : (Ev.hp(-8), '一股恶臭冲出来，好几个人吐了一整夜。健康 −8。') },
        { txt: '拆成废料', note: `废料 ${Math.round(12 * k)}`, run: () => `冷藏柜拆了。${Ev.gain({ scrap: Math.round(12 * k) })}` }] },
    { id: 'radio', icon: '📻', name: '求救电台', txt: '断断续续的呼号：小艇没油了，船上还有人。', def: 1, when: s => s.seen.gas && freeHousing() >= 1,
      opts: k => { const g = Math.min(Math.round(5 * k), 20); return [
        { txt: '送油过去', note: '来 2–3 人', cost: { gas: g }, ok: () => freeHousing() >= 1, why: '没有空住处', run: () => { const n = addPeople('worker', randi(2, 3)); G.s.stats.rescued += n; return `他们靠着你送的油开了过来，${n} 个人加入了你。`; } },
        { txt: '不理会', note: '没有变化', run: () => '呼号响了一会儿，停了。' }]; } },
    { id: 'fever', icon: '🤒', name: '发烧的船员', txt: '有人烧得说胡话。多喝干净水也许能扛过去。', def: 1, when: () => popTotal() > 1,
      opts: k => [
        { txt: '给足淡水', note: '烧退了，没有别的影响', cost: { water: Math.round(15 * k) }, run: () => '烧退了。他醒来第一句话是问今天几号。' },
        { txt: '硬扛', note: '健康 −10', run: () => { Ev.hp(-10); return '病在几个人之间传了一圈才停。健康 −10。'; } }] },
    { id: 'peddler', icon: '🛶', name: '落单的商人', txt: '一条小舢板靠过来，船底压着几根钢梁：「饿了三天了，换点吃的。」', def: 1,
      opts: k => [
        { txt: '换', note: `钢材 ${Math.round(12 * k)}`, cost: { food: Math.round(20 * k) }, run: () => `成交。${Ev.gain({ steel: Math.round(12 * k) })}` },
        { txt: '送走', note: '没有变化', run: () => '小舢板摇着桨走远了。' }] },
    { id: 'spy', icon: '🔭', name: '海盗探子', txt: '一条快艇绕着基地转了两圈，船上的人在数你的烟囱。', def: 1, when: s => s.t > 1200 && tileCount() >= 12,
      opts: k => [
        { txt: '塞点东西打发', note: '他当没看见', cost: { scrap: Math.round(15 * k) }, run: () => '他掂了掂袋子，掉头走了。' },
        { txt: '随他去', note: '3 分钟后来一艘海盗船', run: () => { const v = G.s.ev; (v.later = v.later || []).push({ t: G.s.t + 180, what: 'pirate' }); return '快艇加速离开了。他会带人回来的。'; } }] },
    { id: 'whale', icon: '🐋', name: '鲸群经过', txt: '整片海面都在起伏，几十头鲸从基地底下游过去。', def: 0,
      opts: k => [
        { txt: '静静跟着看', note: `科研点 ${Math.round(20 * k)}`, run: () => `有人把它们的歌记了下来。${Ev.gain({ rp: Math.round(20 * k) })}` },
        { txt: '趁机撒网', note: `鱼肉 ${Math.round(40 * k)}`, run: () => `鲸群赶着鱼群，网沉得拉不动。${Ev.gain({ fish: Math.round(40 * k) })}` }] },
    { id: 'wreck', icon: '⚓', name: '沉船信号', txt: '声呐上有一条沉船的轮廓，不深，你自己下去就够得着。', def: 1,
      opts: k => [
        { txt: '亲自去捞', note: `你要忙 60 秒；木材 ${Math.round(20 * k)}、废料 ${Math.round(20 * k)}${G.s.seen.steel ? `、钢材 ${Math.round(8 * k)}` : ''}`, run: () => { G.s.hero.busy = { type: 'fish', t: 60, max: 60, wreck: Object.assign({ wood: Math.round(20 * k), scrap: Math.round(20 * k) }, G.s.seen.steel ? { steel: Math.round(8 * k) } : {}) }; return '你系上绳子，沉了下去。'; } },
        { txt: '记下坐标', note: `科研点 ${Math.round(10 * k)}`, run: () => `又一条航线标在了图上。${Ev.gain({ rp: Math.round(10 * k) })}` }] },
    { id: 'rest', icon: '😮‍💨', name: '大家累了', txt: '几个工头一起来找你：要么歇半天，要么咬咬牙把这批活赶完。', def: -1, skip: '没人拿主意，大家照旧干活。', when: s => s.pop.worker >= 4 && !(s.ev.work && s.ev.work.until > s.t),
      opts: () => [
        { txt: '歇半天', note: '半天里除了电力和民生都停工；健康 +15', run: () => { G.s.ev.work = { m: 0, until: G.s.t + 720 }; Ev.hp(15); return '机器停了，有人弹起了琴。健康 +15。'; } },
        { txt: '赶工', note: '半天里产出 +20%；健康 −10', run: () => { G.s.ev.work = { m: 1.2, until: G.s.t + 720 }; Ev.hp(-10); return '灯亮了一夜。健康 −10，产出 +20%。'; } }] },
    { id: 'leak', icon: '🕳️', name: '漏水的浮力块', txt: '边上一块浮力块在往下沉，水已经漫上来了。', def: 1, when: () => tileCount() > 10 && !!Ev.leakTile(),
      opts: k => [
        { txt: '修好它', note: '没有别的影响', cost: { wood: Math.round(10 * k) }, run: () => '补丁打上了，不漏了。' },
        { txt: '割掉它', note: '失去一块空地块', run: () => { const q = Ev.leakTile(); if (!q) return '它自己不漏了。'; delete G.s.base.tiles[q.k]; if (G.s.base.sink) delete G.s.base.sink[q.k]; tilesChanged(); return '绳子一割，它慢慢沉了下去。地块 −1。'; } }] },
    { id: 'tech', icon: '🧰', name: '难民中的技师', txt: '一条过路的难民船上有个老技师，他看着你的焊缝直摇头：「让我来吧。」', def: 1, when: () => freeHousing() >= 1 && !G.s.ev.fast,
      opts: () => [
        { txt: '收留他', note: '多一名工人；下一座建筑施工快一半', ok: () => freeHousing() >= 1, why: '没有空住处', run: () => { addPeople('worker', 1); G.s.stats.rescued++; G.s.ev.fast = 1; return '老技师带着一箱工具上了船。下一座建筑施工只要一半时间。'; } },
        { txt: '婉拒', note: '没有变化', run: () => '他耸耸肩，把工具箱又合上了。' }] },
    { id: 'box', icon: '📦', name: '旧世界货柜', txt: '一只完整的集装箱，封条上的日期是大洪水那一年。', def: 1,
      opts: k => [
        { txt: '撬开', note: '随机得到一批材料', run: () => { const o = pick([{ wood: 35 }, { scrap: 30 }, { steel: 14 }, { coal: 45 }, { seeds: 6, wood: 15 }, { gas: 18 }]); for (const r in o) o[r] = Math.round(o[r] * k); return `封条断了。${Ev.gain(o)}`; } },
        { txt: '完整拆解，仔细记录', note: `科研点 ${Math.round(25 * k)}`, run: () => `货单、图纸、说明书，一样没丢。${Ev.gain({ rp: Math.round(25 * k) })}` }] },
    { id: 'cat', icon: '🐈', name: '流浪的猫', txt: '一块门板漂过来，上面坐着一只猫。它看着你，像是在考虑要不要收留你。', def: 1, when: s => !s.ev.cat,
      opts: k => [
        { txt: '留下它', note: '每天吃 2 份鱼；健康恢复快两成', run: () => { G.s.ev.cat = 1; return '它巡视了一圈，在最暖和的管道上睡着了。'; } },
        { txt: '送给过路的商船', note: `木材 ${Math.round(15 * k)}`, run: () => `商人高兴坏了。${Ev.gain({ wood: Math.round(15 * k) })}` }] },
  ],
  get(id) { return Ev.LIST.find(e => e.id === id); },
  opts(cur) { return Ev.get(cur.id).opts(cur.k); },
  leakTile() { return tileList().find(q => q.edge && !G.occ.has(q.k) && canReclaim(q.x, q.y)); },
  can(o) {
    if (o.ok && !o.ok()) return false;
    for (const r in o.cost || {}) if ((r === 'food' ? foodTotal() : getR(r)) < o.cost[r]) return false;
    return true;
  },
  // 产出倍数：歇工、赶工
  work(d) {
    const v = G.s.ev, w = v && v.work;
    if (!w || w.until <= G.s.t || P2()) return 1;
    return w.m === 0 && (d.cat === 'power' || d.cat === 'life' || d.cat === 'survive') ? 1 : w.m;
  },
  quiet() {
    const s = G.s;
    return !!s.battle || s.world.weather === 'storm' || UI.modalKey || UI.inTitle || (UI.pref && UI.pref.events === false) || Proj.active() || (window.Cut && Cut.on) || G.launchT > 0;
  },
  tick(dt) {
    const s = G.s;
    if (!s.ev) s.ev = { next: Math.max(600, s.t + 120) + rand(0, 120), recent: [] };
    const v = s.ev;
    if (v.cat) s.res.fish = Math.max(0, s.res.fish - 2 / D.DAY_SECONDS * dt);
    if (v.later && v.later.length) for (const l of v.later.slice()) if (l.t <= s.t) {
      v.later.splice(v.later.indexOf(l), 1);
      const e = World.spawnFar('ship', 'pirate', 18, 21);
      if (e) log(`探子把人带来了：海盗船「${e.name}」(Lv${e.lvl})。`, 'warn');
    }
    if (v.cur || s.t < v.next || Ev.real < 180 || Ev.quiet()) return;
    const l = Ev.LIST.filter(e => !v.recent.includes(e.id) && (!e.when || e.when(s)));
    if (!l.length) { v.next = s.t + 60; return; }
    v.cur = { id: pick(l).id, k: Math.round(Ev.scale() * 2) / 2, left: Ev.WAIT };
    sfx(v.cur.id === 'cat' ? 'cat' : 'warn');
    if (UI.renderEvent) UI.renderEvent();
  },
  // 倒计时走现实时间；main.js 每帧调用，暂停时不调
  frame(rdt) {
    if (!G.s || P2()) return;
    Ev.real += rdt;
    const v = G.s.ev;
    if (!v || !v.cur) return;
    if (UI.modalKey || UI.inTitle || G.s.battle) return;
    if ((v.cur.left -= rdt) <= 0) Ev.choose(-1);
  },
  // i = -1：没选，按默认的来
  choose(i) {
    const s = G.s, v = s.ev, cur = v && v.cur;
    if (!cur) return;
    const e = Ev.get(cur.id), late = i < 0;
    let msg = e && e.skip;
    if (late) i = e ? e.def : -1;
    if (e && i >= 0) {
      const o = Ev.opts(cur)[i];
      if (!o) return;
      if (!Ev.can(o)) { toast(o.ok && !o.ok() ? o.why : '东西不足'); return; }
      for (const r in o.cost || {}) if (r === 'food') eatFood(o.cost[r]); else addR(r, -o.cost[r]);
      msg = o.run();
    }
    v.cur = null; v.next = s.t + rand(300, 480); Ev.real = 0;
    v.recent.push(cur.id); if (v.recent.length > 6) v.recent.shift();
    if (e) log(`${e.icon} ${e.name}：${msg}`, 'info');
    if (UI.renderEvent) UI.renderEvent();
  },
};
