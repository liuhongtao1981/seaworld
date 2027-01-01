// 海洋崛起 —— 第一部的阶段目标，和后期三项科技的分段工程
//   目标：每个时代三个（D.GOALS），达成后在右侧小条点一下领奖；进了下一个时代，没做完的还在
//     s.goals = { done: {id: 1 达成过}, got: {id: 1 领过奖} }
//   工程：付完科研点只是开工（D.PROJECTS），还要 ① 交材料 ② 稳定供电 ③ 顶住袭击，做完才算掌握
//     s.projects[科技] = { step: 0–2, got: {资源: 已交}, prog: 供电秒数, on: 正在供电, hold: 玩家叫停,
//                          wave: 第几波（-1 = 没开始）, eid: 这一波的敌人, wait: 下一波还有几秒 }
// 第二部没有这两样。逻辑也在 Node 里跑，所以碰界面的地方都先看 UI 在不在。
'use strict';

window.Goals = {
  _t: 0,
  // 每个目标现在做到多少：[现在, 要多少]
  V: {
    bench: () => [countDone('workbench'), 1],
    rain: () => [countDone('rain'), 1],
    first: () => [popTotal() - 1, 1],
    tiles12: () => [tileCount(), 12],
    sail30: s => [s.world.dist, 30],
    land: s => [s.stats.land || 0, 1],
    fire: s => [+s.base.buildings.some(b => /^pp\d$/.test(b.type) && b.eff > 0), 1],
    power100: s => [s.res.power, 100],
    pop8: () => [popTotal(), 8],
    steel50: s => [s.stats.steel || 0, 50],
    relic: s => [Object.keys(s.relics).length, 1],
    gun: s => [+s.base.buildings.some(b => D.BUILD[b.type].weapon && !(b.build > 0)), 1],
    yard: () => [countDone('shipyard'), 1],
    sub: s => [Math.max(s.stats.mine || 0, s.fleet.filter(f => f.type === 'mine').length), 1],
    rnd: () => [countDone('rnd'), 1],
    nuke: s => [+s.base.buildings.some(b => /^np\d$/.test(b.type) && b.eff > 0), 1],
    kill5: s => [s.stats.kills, 5],
    sci3: s => [s.pop.scientist, 3],
    compute: () => [countDone('compute'), 1],
    drone: () => [countDone('drone'), 1],
    pop40: () => [popTotal(), 40],
    fusion: s => [+s.base.buildings.some(b => b.type === 'fusion' && b.eff > 0), 1],
    tiles100: () => [tileCount(), 100],
    plasma: () => [countDone('plasma'), 1],
    agrav2: () => [countDone('agrav'), 2],
    power25k: s => [s.res.power, 25000],
    pop50: () => [popTotal(), 50],
    bridge: () => [countDone('bridge'), 1],
    agrav4: () => [countDone('agrav'), 4],
    big: () => [Math.min(tileCount(), popTotal() * 2), 120],   // 地块 120 且人口 60
  },
  eraOf(s) { let n = 0; D.ERAS.forEach(([t], i) => { if (s.tech[t]) n = i; }); return n; },
  // 旧存档：已经过去的时代直接算完成，不补发奖励
  migrate(s) {
    if (s.goals) return;
    s.goals = { done: {}, got: {} };
    const n = Goals.eraOf(s);
    for (let i = 0; i < n; i++) for (const g of D.GOALS[D.ERAS[i][0]] || []) s.goals.done[g.id] = s.goals.got[g.id] = 1;
  },
  // 还没领的目标：能领的在前，然后是现在这个时代的，再往前是更早的
  open() {
    const s = G.s, out = [];
    if (P2() || !s.goals) return out;
    D.ERAS.forEach(([t], i) => { if (s.tech[t]) for (const g of D.GOALS[t] || []) if (!s.goals.got[g.id]) out.push({ g, i, done: !!s.goals.done[g.id] }); });
    return out.sort((a, b) => b.done - a.done || b.i - a.i);
  },
  get(id) { for (const t in D.GOALS) for (const g of D.GOALS[t]) if (g.id === id) return g; return null; },
  tick(dt) {
    if ((Goals._t -= dt) > 0) return;
    Goals._t = 0.5;
    const s = G.s;
    Goals.migrate(s);
    for (const o of Goals.open()) {
      if (o.done) continue;
      const [v, n] = Goals.V[o.g.id](s);
      if (v < n) continue;
      s.goals.done[o.g.id] = 1;
      log(`🎯 目标完成：${o.g.name}。点右侧小条领奖。`, 'good');
      sfx('trade');
    }
  },
  // 仓库现在放不下奖励里的哪些；空数组 = 可以领
  full(g) { return Object.keys(g.give).filter(r => r !== 'rp' && getR(r) + g.give[r] > capC(r) + 1e-6); },
  giveStr(g) { return Object.entries(g.give).map(([r, n]) => `${r === 'rp' ? '🔬' : D.RES[r].icon}${fmt(n)}`).join(' '); },
  claim(id) {
    const s = G.s, g = Goals.get(id);
    if (!g || P2() || !s.goals || !s.goals.done[id] || s.goals.got[id]) return false;
    const f = Goals.full(g);
    if (f.length) { toast(`${f.map(r => D.RES[r].name).join('、')}放不下，先用掉一些或加建仓库，奖励一直留着`); return false; }
    s.goals.got[id] = 1;
    for (const r in g.give) addR(r, g.give[r]);
    log(`领取目标奖励「${g.name}」：${Goals.giveStr(g)}`, 'good');
    sfx('research');
    return true;
  },
  html(max) {
    const all = Goals.open(), s = G.s;
    let h = '';
    for (const id in s.projects || {}) if (Proj.def(id)) h += `<button class="goal proj" data-act="proj" data-arg="${id}"><b>⚙ ${D.TECH[id].name}</b><small>${Proj.brief(id)}</small></button>`;
    for (const o of all.slice(0, max)) {
      const g = o.g, [v, n] = Goals.V[g.id](s), tip = escHtml(`${g.tip}\n奖励：${Object.entries(g.give).map(([r, k]) => `${r === 'rp' ? '科研点' : D.RES[r].name} ${k}`).join('、')}`);
      h += o.done ? `<button class="goal done" data-act="goal" data-arg="${g.id}" data-tip="${tip}"><b>🎁 ${g.name}</b><small>领取 ${Goals.giveStr(g)}</small></button>`
        : `<div class="goal" data-tip="${tip}"><b>🎯 ${g.name}</b><small>${n > 1 ? `${fmt(Math.floor(Math.max(0, Math.min(v, n))))} / ${fmt(n)}` : '未完成'}</small></div>`;
    }
    return h && `<div class="goals">${h}</div>`;
  },
};

window.Proj = {
  def(id) { return !P2() && D.PROJECTS[id] || null; },
  start(id) { const s = G.s; (s.projects = s.projects || {})[id] = { step: 0, got: {}, prog: 0, wave: -1, eid: 0, wait: 0 }; },
  brief(id) {
    const p = G.s.projects[id], d = Proj.def(id);
    if (p.step === 0) return `1/3 交材料 ${Math.floor(Proj.matF(id) * 100)}%`;
    if (p.step === 1) return `2/3 供电 ${Math.floor(p.prog / d.secs * 100)}%${p.hold ? '（已暂停）' : p.on ? '' : '（电不够）'}`;
    return p.wave < 0 ? '3/3 等你下令试车' : `3/3 袭击 ${p.wave + 1}/${d.raid.length}`;
  },
  matF(id) { const p = G.s.projects[id], m = Proj.def(id).mat; let a = 0, b = 0; for (const r in m) { a += (p.got[r] || 0) / m[r]; b++; } return a / b; },
  // 有多少交多少，可以分几次
  give(id) {
    const p = G.s.projects && G.s.projects[id], d = Proj.def(id);
    if (!p || !d || p.step !== 0) return;
    let any = false;
    for (const r in d.mat) {
      const n = Math.min(Math.floor(getR(r)), d.mat[r] - (p.got[r] || 0));
      if (n > 0) { addR(r, -n); p.got[r] = (p.got[r] || 0) + n; any = true; }
    }
    if (!any) { toast('仓库里没有它要的材料'); return; }
    sfx('place');
    if (Object.keys(d.mat).every(r => p.got[r] >= d.mat[r])) { p.step = 1; log(`「${D.TECH[id].name}」的材料齐了，开始供电调试。`, 'good'); }
  },
  // 下令试车：把海盗引来
  raid(id) {
    const s = G.s, p = s.projects && s.projects[id];
    if (!p || !Proj.def(id) || p.step !== 2 || p.wave >= 0) return;
    if (s.battle) { toast('正在战斗中，不能试车'); return; }
    p.wave = 0; p.eid = 0; p.wait = 3;
    log(`「${D.TECH[id].name}」开始试车。光和震动传出去几十海里——有人看见了。`, 'warn');
    sfx('alarm');
  },
  level(id) { const c = baseCenter(); return Math.min(Proj.def(id).lvl, World.levelAt(c.x, c.y)); },
  // 按现在的火力和耐久估一下：每一波要打多久、自己撑得了多久
  guess(id) {
    const d = Proj.def(id);
    return Proj.odds(d.raid.map(k => { const e = { kind: k, sub: 'pirate', lvl: Proj.level(id) }; Combat.arm(e); return { hp: e.hp, atk: e.atk, n: k === 'base' ? '浮城' : '海盗船' }; }));
  },
  // 打一个（或者依次打几个，按最难的算）敌人有没有把握：[{ hp, atk, n: 名字 }]
  odds(l) {
    const dps = Combat.dps(), hp = G.s.base.hp;
    if (!dps) return '<p class="no">现在没有能开火的武器，打不赢。</p>';
    const q = l.map(e => ({ n: e.n, win: e.hp / dps, lose: hp / Math.max(0.01, e.atk) }));
    const w = q.reduce((a, b) => (b.win / b.lose > a.win / a.lose ? b : a)), f = w.win / w.lose;
    return `<p class="${f > 0.95 ? 'no' : f > 0.6 ? 'warn' : 'ok'}">估计：打掉${l.length > 1 ? `最难的一波（${w.n}）` : '它'}要 ${Math.ceil(w.win)} 秒，基地撑得住 ${Math.floor(w.lose)} 秒。${f > 0.95 ? '打不过，先加武器、战士和防护罩。' : f > 0.6 ? '很悬，最好再加几座防护罩。' : '有把握。'}</p>`;
  },
  active() { const q = G.s.projects; for (const id in q || {}) if (q[id].wave >= 0) return true; return false; },
  tick(dt) {
    const s = G.s;
    for (const id in s.projects || {}) {
      const p = s.projects[id], d = Proj.def(id);
      if (!d) continue;
      if (s.tech[id]) { delete s.projects[id]; continue; }
      if (p.step === 1) {
        const need = d.power / 60 * dt;
        p.on = !p.hold && getR('power') >= need + capC('power') * 0.03;   // 留一点底，不把基地的电抽干
        if (!p.on) continue;
        addR('power', -need);
        if ((p.prog += dt) >= d.secs) { p.step = 2; p.on = false; log(`「${D.TECH[id].name}」供电稳定。最后一步是试车——动静很大，会把海盗引来，准备好了再下令。`, 'warn'); sfx('warn'); }
      } else if (p.step === 2 && p.wave >= 0) {
        if (p.eid) {
          const e = World.get(p.eid);
          if (!e || e.leaving || e.calm > s.t) Proj.fail(id, e);
        } else if ((p.wait -= dt) <= 0) {
          const e = World.spawnFar(d.raid[p.wave], 'pirate', 24, 32);
          if (!e) { p.wait = 1; continue; }
          e.lvl = Proj.level(id); e.raid = id; e.warned = true; p.eid = e.id;
          log(`⚠ ${e.kind === 'base' ? '海盗浮城' : '海盗船'}「${e.name}」(Lv${e.lvl}) 冲着试车的光来了！`, 'warn'); sfx('alarm');
        }
      }
    }
  },
  // 来袭的浮城平时不会动，这里让它慢慢漂过来
  drift(e, dt) {
    const s = G.s, c = baseCenter(), d = distToBase(e.x, e.y) - e.r, l = Math.hypot(c.x - e.x, c.y - e.y) || 1;
    if (e.defeated || e.leaving || s.battle || d < 3.5) return;
    const go = { x: (c.x - e.x) / l * 0.7 * dt, y: (c.y - e.y) / l * 0.7 * dt };
    e.x += go.x; e.y += go.y;
    for (const q of s.world.entities) {   // 路上有岛就沿着岸绕过去
      const p = q.kind === 'island' && Hit.pushOff(q, e.x, e.y, Hit.ext(e), go, e.id % 2 ? 1 : -1);
      if (p) { e.x = p.x; e.y = p.y; }
    }
  },
  fail(id, e) {
    const p = G.s.projects[id];
    p.wave = -1; p.eid = 0;
    if (e) { delete e.raid; if (e.kind === 'base') e.calm = Math.max(e.calm || 0, G.s.t + 180); }
    log(`「${D.TECH[id].name}」的试车被打断了。前两步不用重做，准备好了可以再来。`, 'bad');
  },
  // 打赢了一波（Combat.win 调用）
  won(e) {
    const s = G.s, id = e.raid, p = s.projects && s.projects[id], d = Proj.def(id);
    delete e.raid;
    if (!p || !d || p.eid !== e.id) return;
    p.eid = 0; p.wave++;
    if (p.wave < d.raid.length) { p.wait = 30; log(`挡住了第 ${p.wave} 波，半分钟后还有下一波（剩 ${d.raid.length - p.wave} 波）。`, 'good'); return; }
    s.tech[id] = true; delete s.projects[id];
    log(`试车成功！科技「${D.TECH[id].name}」完成，解锁：${D.TECH[id].desc}`, 'story');
    sfx('research', { delay: 1 });
    if (window.UI) { UI.renderBuild(true); UI.renderActions(); }
  },
};
