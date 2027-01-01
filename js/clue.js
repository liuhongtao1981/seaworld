// 海洋崛起 —— 第一部：被救的人带来的线索，和要追着捞的大型漂浮物
//   线索：救起落水者、接纳难民以后，说一句「某个方向大约多远有什么」，同时真的在那里生成它，雷达上做记号。
//     实体上记 e.data.clue = 到什么时候为止（s.t）。这期间离得远也不收走；开到跟前就算找到了。
//   大型漂浮物：实体 kind = 'hulk'。按固定的方向一直漂走，不朝基地来；追到 D.HULK_RULE.reach 格内拴上缆绳，再等几秒把东西搬过来。
//     s.haul = { eid, t: 还要几秒, max }
'use strict';

window.Clue = {
  // 周围找一块空的海面：岛要离别的岛远一点
  spot(kind, lo, hi) {
    const c = baseCenter(), solid = World.ents().filter(e => e.kind === 'island' || e.kind === 'base').concat((G.s.world.sites || []).map(q => ({ x: q.x, y: q.y })));
    for (let i = 0; i < 40; i++) {
      const a = rand(0, Math.PI * 2), d = rand(lo, hi), x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d, gap = kind === 'island' ? 18 : 10;
      if (distToBase(x, y) < lo * 0.7 || solid.some(e => Math.hypot(e.x - x, e.y - y) < gap)) continue;
      return { x, y };
    }
    return null;
  },
  // 挑一样东西，在海上生成它；返回实体
  make() {
    const s = G.s, early = s.t < 900 || tileCount() < 8, W = Object.assign({}, D.CLUE.w);
    if (early) W.pirate = 0;
    if (!Hulk.ok()) W.hulk = 0;
    let r = Math.random() * Object.values(W).reduce((a, b) => a + b, 0), k = 'island';
    for (const n in W) if ((r -= W[n]) < 0) { k = n; break; }
    const kind = { pirate: 'ship', refugee: 'ship', ruin: 'base' }[k] || k, p = Clue.spot(kind, D.CLUE.dist[0], D.CLUE.dist[1]);
    if (!p) return null;
    const e = k === 'island' ? World.make('island', World.pickIsland(), p.x, p.y) : k === 'hulk' ? Hulk.make(p.x, p.y) : World.make(kind, { pirate: 'pirate', refugee: 'refugee', ruin: 'ruin' }[k] || null, p.x, p.y);
    if (e.kind === 'ship') { e.vx *= 0.4; e.vy *= 0.4; }   // 慢慢漂，别等人赶到时早没影了
    e.data.clue = s.t + D.CLUE.keep;
    return e;
  },
  where(e) {
    const c = baseCenter(), d = Math.max(5, Math.round(distToBase(e.x, e.y) / 5) * 5);
    return { dir: World.bearing(e.x - c.x, e.y - c.y), d };
  },
  what(e) {
    if (e.kind === 'island') return `一座${D.ISLANDS[e.sub].name}`;
    if (e.kind === 'school') return '一大群鱼';
    if (e.kind === 'hulk') return `一座${e.name}，正在朝${World.bearing(e.vx, e.vy)}边漂`;
    if (e.kind === 'base') return '一座没人的废弃基地';
    return e.sub === 'pirate' ? `一条 Lv${e.lvl} 的海盗船` : '一条挤满了人的难民船';
  },
  say(e) {
    const w = Clue.where(e), at = `${w.dir}边大约 ${w.d} 格`, T = Clue.what(e);
    return pick(e.kind === 'ship' && e.sub === 'pirate' ? [`「别往${w.dir}边去……${at}，有${T}。我就是从他们手里逃出来的。」`, `「${at}，${T}。他们还没看见你。」`]
      : e.kind === 'ship' ? [`「我不是一个人逃出来的。${at}，还有${T}，他们快撑不住了。」`]
      : e.kind === 'school' ? [`「漂过来的时候，${at}的海面在发亮——是${T}。」`]
      : e.kind === 'base' ? [`「${at}有${T}。我在上面躲过两晚，还剩不少东西。」`]
      : e.kind === 'hulk' ? [`「${at}，${T}。上面东西不少，可它漂得快，得追。」`]
      : [`「${at}有${T}，我隔着雾看见过。」`, `「我记得方向：${at}，${T}。」`]);
  },
  // 救人的时候调。boat：是从难民船上接来的
  tell(from, n, boat) {
    if (from.data.told) return;
    from.data.told = 1;
    const e = Clue.make();
    if (!e) return;
    const txt = Clue.say(e);
    log(`他带来一条消息：${txt}（雷达上做了记号）`, 'tip');
    if (window.UI && UI.showClue && !G.s.battle) UI.showClue(e, txt, n, boat);
  },
  active() { return World.ents().filter(e => e.data.clue).sort((a, b) => distToBase(a.x, a.y) - distToBase(b.x, b.y)); },
  // 开到跟前、或者过了期限，记号就去掉
  tick() {
    const s = G.s;
    for (const e of s.world.entities) if (e.data.clue && (s.t > e.data.clue || distToBase(e.x, e.y) - e.r < 7)) delete e.data.clue;
  },
};

window.Hulk = {
  ok() { return G.s.t > 900 && tileCount() >= 8 && !World.ents().some(e => e.kind === 'hulk'); },
  make(x, y) {
    const c = baseCenter(), L = Object.keys(D.HULK).filter(k => techOk(D.HULK[k].tech)), sub = pick(L), fast = Math.random() < D.HULK_RULE.fast;
    const a = Math.atan2(y - c.y, x - c.x) + rand(-1.3, 1.3), v = rand(...(fast ? D.HULK_RULE.quick : D.HULK_RULE.slow));   // 往外漂，不朝基地来
    return World.make('hulk', sub, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v });
  },
  spawn() {
    if (!Hulk.ok() || Math.random() > D.HULK_RULE.spawn) return;
    const p = Clue.spot('hulk', 28, 55);
    if (p) Hulk.make(p.x, p.y);
  },
  // 实体刚生成时填东西（World.make 调用）：离得越远、日子越久，东西越多
  fill(e) {
    const H = D.HULK[e.sub], k = 1 + 0.25 * (e.lvl - 1);
    e.name = H.name; e.r = 1.7; e.data.loot = {};
    for (const r in H.loot) { const n = Math.round(randi(...H.loot[r]) * k); if (n > 0) e.data.loot[r] = n; }
  },
  near(e) { return distToBase(e.x, e.y) - e.r <= D.HULK_RULE.reach; },
  rope(e) {
    const s = G.s;
    if (s.haul) { toast('正在搬另一座上的东西'); return; }
    if (!Hulk.near(e)) { toast(`还够不着，要追到 ${D.HULK_RULE.reach} 格以内`); return; }
    s.haul = { eid: e.id, t: D.HULK_RULE.time, max: D.HULK_RULE.time };
    log(`缆绳拴上了${e.name}，它慢慢停了下来。`, 'info'); sfx('cast', { x: e.x, y: e.y });
    UI.refreshSide(true);
  },
  tick(dt) {
    const s = G.s, h = s.haul;
    if (!h) return;
    const e = World.get(h.eid);
    if (!e) { s.haul = null; return; }
    e.vx *= 1 - Math.min(1, dt * 1.5); e.vy *= 1 - Math.min(1, dt * 1.5);
    if ((h.t -= dt) > 0) return;
    s.haul = null;
    const got = [], left = [];
    for (const r in e.data.loot) { const n = e.data.loot[r], g = addR(r, n); if (g >= 1) got.push(D.RES[r].icon + '+' + fmt(Math.floor(g))); if (g < n - 1) left.push(D.RES[r].name); }
    s.stats.hulk = (s.stats.hulk || 0) + 1;
    log(`从${e.name}上搬下来：${got.join(' ') || '……仓库一样都放不下'}${left.length && got.length ? `。${left.join('、')}放不下，剩的只好不要了` : ''}`, got.length ? 'good' : 'warn');
    G.fx.push({ type: 'text', x: e.x, y: e.y, text: got.join(' '), life: 2.6, color: '#ffe9a8' }, { type: 'column', x: e.x, y: e.y, life: 0.9, max: 0.9, s: 1 });
    sfx('pickup', { x: e.x, y: e.y, k: 'metal' });
    World.remove(e); UI.refreshSide(true);
  },
};
