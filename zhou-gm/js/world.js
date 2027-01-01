// 海洋崛起 —— 海上世界：漂浮物、求救者、海岛、船只、非玩家基地、鱼群
'use strict';

const VALUE = { water: 1, fish: 1, meat: 2, veg: 1, grain: 1, fruit: 1.2, meal: 3.5, wood: 1, scrap: 1.2, gas: 2, coal: 0.8,
  iron: 0.7, steel: 4, reore: 5, rare: 15, uranium: 20, nuke: 120, seeds: 3, animals: 25, floats: 14 };

window.World = {
  ents() { return G.s.world.entities; },
  get(id) { return G.s.world.entities.find(e => e.id === id); },
  remove(e) {
    const w = G.s.world;
    w.entities = w.entities.filter(x => x !== e);
    if (G.selected && G.selected.kind === 'entity' && G.selected.id === e.id) { G.selected = null; UI.refreshSide(); }
  },
  levelAt(x, y) {
    const d = Math.hypot(x, y);
    return Math.max(1, 1 + Math.floor(d / 80) + Math.floor((dayOf(G.s.t) - 1) / (P2() ? 2 : D.FOE.rise)));
  },

  // ------------------------------------------------------------ 遗迹岛（第一部）
  // 六件文献各有一座岛，位置在开局时定好，存在 s.world.sites：[{ id: 文献, x, y, clr: 守军已经打掉, got: 已经搜过, hp: 守军还剩多少 }]
  // 岛离得近了才变成海上的实体，远了再收起来，状态留在 sites 里
  initSites(s, c) {
    const cur = s.world.current, out = [];
    let a = Math.atan2(cur.y, cur.x) + rand(-1.1, 1.1);
    const turn = Math.random() < 0.5 ? 1 : -1;
    for (const id in D.RELICS) {
      const S = D.RELICS[id].site;
      if (!S) continue;
      out.push({ id, x: c.x + Math.cos(a) * S.dist, y: c.y + Math.sin(a) * S.dist, clr: s.relics[id] ? 1 : 0, got: s.relics[id] ? 1 : 0 });
      a += turn * rand(0.45, 1.35);
    }
    return s.world.sites = out;
  },
  // 旧存档：矿脉岛拆成煤矿岛、铁矿岛；没有固定位置的遗迹岛收起来，六座新的在基地四周定好位置；自动打捞关掉
  oldIslands(s) {
    const busy = new Set((s.expeditions || []).map(x => x.eid));
    s.world.entities = s.world.entities.filter(e => !(e.kind === 'island' && e.sub === 'relic'));
    for (const e of s.world.entities) if (e.kind === 'island' && e.sub === 'ore') {
      e.sub = e.id % 2 ? 'coal' : 'iron';
      e.name = e.name.replace('矿脉岛', D.ISLANDS[e.sub].name);
      if (e.data.pool) e.data.pool = { [e.sub]: (e.data.pool[e.sub] || 0) * 2 };
      if (busy.has(e.id)) e.data.busy = true;
    }
    if (s.hero) delete s.hero.auto;
    World.initSites(s, baseCenter());
    log('海图更新：六件科技文献各有一座遗迹岛，位置固定，有武装驻守，别处不再能捡到。雷达边上会标出下一件在哪个方向。矿脉岛分成了煤矿岛、铁矿岛、稀土矿岛、铀矿岛。', 'tip');
  },
  site(id) { return (G.s.world.sites || []).find(q => q.id === id); },
  // 下一件该去找的文献所在的岛：{ q: 岛, id, d: 离基地多远, dir: 屏幕上的方向 }；都找到了返回 null
  nextSite() {
    if (P2()) return null;
    const id = World.nextRelic(), q = id && World.site(id);
    if (!q) return null;
    const c = baseCenter();
    return { q, id, d: Math.max(0, distToBase(q.x, q.y) - 6), dir: World.bearing(q.x - c.x, q.y - c.y) };
  },
  // 世界坐标的方向在屏幕上是哪边（上北下南）
  bearing(dx, dy) { return ['东', '东南', '南', '西南', '西', '西北', '北', '东北'][((Math.round(Math.atan2(dx + dy, dx - dy) / (Math.PI / 4)) % 8) + 8) % 8]; },
  syncSites(c) {
    const s = G.s;
    for (const q of s.world.sites || []) {
      if (Math.hypot(q.x - c.x, q.y - c.y) > 90 || s.world.entities.some(e => e.data.site === q.id)) continue;
      for (const o of s.world.entities.slice()) if ((o.kind === 'island' || o.kind === 'base') && Math.hypot(o.x - q.x, o.y - q.y) < 18 && !War.has(o)) World.remove(o);   // 占了它的位置的岛让开
      const S = D.RELICS[q.id].site, e = World.make('island', 'relic', q.x, q.y, { lvl: S.lvl, r: 5.4 });
      e.data.site = q.id; e.name = '遗迹岛·' + S.at;
      if (q.clr) { e.data.clr = 1; } else World.garrison(e, S.hp, S.atk, q.hp);
      if (q.got) { e.data.studied = true; e.data.depleted = true; }
    }
  },
  // 岛上有武装：耐久和伤害记在实体上，和敌船一样用（见 sim.js 的 Combat）
  garrison(e, hp, atk, left) { e.guard = 1; e.maxhp = Math.round(hp); e.hp = left > 0 ? left : e.maxhp; e.atk = atk; },

  make(kind, sub, x, y, extra) {
    const w = G.s.world;
    const e = Object.assign({ id: w.nextId++, kind, sub, x, y, vx: 0, vy: 0, r: 0.5, data: {}, seed: Math.random() * 1000 }, extra || {});
    const maxL = World.levelAt(x, y);
    e.lvl = e.lvl || Math.max(1, randi(maxL - 2, maxL));
    if (kind === 'debris') {
      const d = D.DEBRIS.find(q => q.id === sub);
      e.name = d.name; e.r = 0.4;
    } else if (kind === 'survivor') {
      e.name = D.T.survivor; e.r = 0.6; e.data.people = randi(1, 2);
    } else if (kind === 'school') {
      e.name = D.T.school; e.r = rand(2, 3.5); e.stock = rand(150, 400);
      const a = rand(0, 6.28); e.vx = Math.cos(a) * 0.08; e.vy = Math.sin(a) * 0.08;
    } else if (kind === 'island') {
      const I = D.ISLANDS[sub];
      e.name = pick(D.NAMES.island) + '·' + I.name;
      e.r = e.r > 1 ? e.r : rand(3, 5.5);
      if (!P2() && Math.random() < 0.5) e.data.flip = 1;   // 左右镜像，同一张岛图多一种轮廓
      e.data.shape = Array.from({ length: 18 }, () => rand(0.75, 1.1));
      e.data.trees = Array.from({ length: Math.round(e.r * 4) }, () => { const a = rand(0, 6.28), rr = Math.sqrt(Math.random()) * 0.7; return [Math.cos(a) * rr, Math.sin(a) * rr, rand(0.7, 1.3)]; });
      if (I.pool) { e.data.pool = {}; for (const r in I.pool) e.data.pool[r] = randi(...I.pool[r]); }
      if (sub === 'natives') e.data.people = randi(4, 10 + e.lvl);
      if (sub === 'relic') {
        e.data.rp = Math.round((30 + 25 * e.lvl) * rand(0.8, 1.3));
        if (!P2()) e.data.trees = e.data.trees.map(([x, y, q]) => { const l = Math.hypot(x, y) || 1, d = rand(0.6, 0.74); return [x / l * d, y / l * d, q]; });   // 中间空出来放主遗迹
      }
    } else if (kind === 'hulk') Hulk.fill(e);
    else if (kind === 'ship') {
      e.r = 1.2;
      if (sub === 'pirate') { const used = w.entities.map(o => o.name), l = D.NAMES.pirate.filter(n => !used.includes(n)); e.name = pick(l.length ? l : D.NAMES.pirate); e.hostile = true; }
      else if (sub === 'trader') { e.name = pick(D.NAMES.trader); e.data.offers = World.makeOffers(e.lvl, 3); }
      else if (sub === 'refugee') { e.name = '难民船'; e.data.people = randi(2, 6); }
      const a = rand(0, 6.28), sp = rand(0.15, 0.3); e.vx = Math.cos(a) * sp; e.vy = Math.sin(a) * sp;
    } else if (kind === 'base') {
      const F = D.FACTIONS[sub];
      e.name = sub === 'pirate' ? pick(D.NAMES.pirateBase) : sub === 'trader' ? pick(D.NAMES.trader) + '浮台' : '废弃平台';
      e.hostile = !!F.hostile;
      const n = sub === 'ruin' ? randi(4, 9) : randi(6, 8) + e.lvl * 2;
      e.data.tiles = n;
      e.data.layout = World.blob(n);
      e.r = Math.sqrt(n) * 0.65 + 0.8;
      e.data.boxes = [];
      const nb = sub === 'ruin' ? randi(0, 2) : randi(1, 3);
      for (let i = 0; i < nb; i++) { const t = pick(e.data.layout); e.data.boxes.push({ x: t[0], y: t[1], ht: rand(14, 40), c: pick(['#5a6f9c', '#7d6a62', '#4c8a8f', '#8a5a6a']) }); }
      if (sub === 'trader') e.data.offers = World.makeOffers(e.lvl, 4);
      if (sub === 'ruin') e.data.loot = { scrap: randi(10, 30), wood: randi(5, 20), steel: randi(0, 10 + e.lvl * 3) };
    }
    w.entities.push(e);
    return e;
  },
  blob(n) {
    const set = new Set(['0,0']); const out = [[0, 0]];
    while (out.length < n) {
      const t = pick(out); const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]; const d = pick(dirs);
      const k = (t[0] + d[0]) + ',' + (t[1] + d[1]);
      if (!set.has(k)) { set.add(k); out.push([t[0] + d[0], t[1] + d[1]]); }
    }
    let cx = 0, cy = 0; for (const t of out) { cx += t[0]; cy += t[1]; }
    cx = Math.round(cx / n); cy = Math.round(cy / n);
    return out.map(t => [t[0] - cx, t[1] - cy]);
  },
  makeOffers(lvl, n) {
    const seen = Object.keys(G.s.seen).filter(r => VALUE[r] && r !== 'power');
    const gives = ['wood', 'scrap', 'seeds', 'gas', 'fish', 'water', 'meal', 'coal', 'iron', 'animals'];
    if (lvl >= 2 || G.s.tech.steel1) gives.push('steel', 'floats', 'floats');
    if (lvl >= 4 || G.s.tech.deepmine) gives.push('rare', 'reore');
    if (lvl >= 8 || G.s.tech.nuke1) gives.push('uranium', 'nuke');
    const wants = seen.length >= 3 ? seen : ['fish', 'wood', 'scrap', 'water'];
    const offers = [];
    for (let i = 0; i < n; i++) {
      const g = pick(gives); let wt = pick(wants); let tries = 0;
      while (wt === g && tries++ < 10) wt = pick(wants);
      if (wt === g) wt = g === 'fish' ? 'wood' : 'fish';
      const V = (8 + lvl * 10) * rand(1, 2.5);
      const ga = Math.max(1, Math.round(V / VALUE[g]));
      const wa = Math.max(1, Math.round(V * 1.3 / VALUE[wt]));
      offers.push({ give: { [g]: ga }, want: { [wt]: wa }, left: randi(1, 3) });
    }
    return offers;
  },

  initSpawn() {
    if (P2()) return S2.initSpawn();
    const c = baseCenter();
    const cur = G.s.world.current, cl = Math.hypot(cur.x, cur.y);
    for (let i = 0; i < 12; i++) World.spawnDebris(rand(3, 14));
    World.initSites(G.s, c);
    // 顺着洋流方向的第一座森林岛
    World.make('island', 'forest', c.x + cur.x / cl * 17, c.y + cur.y / cl * 17, { lvl: 1 });
    World.make('school', null, c.x - 6, c.y + 5);
    World.make('survivor', null, c.x + cur.x / cl * 9 + 3, c.y + cur.y / cl * 9 - 2);
  },
  spawnDebris(dist) {
    const c = baseCenter();
    let x, y;
    for (let i = 0; i < 8; i++) {   // 别落在岛上
      const a = rand(0, Math.PI * 2);
      x = c.x + Math.cos(a) * dist; y = c.y + Math.sin(a) * dist;
      if (Hit.clear(x, y, Hit.R.debris)) break;
    }
    // 朝基地附近漂去
    const tx = c.x + rand(-6, 6), ty = c.y + rand(-6, 6);
    const l = Math.hypot(tx - x, ty - y) || 1, sp = rand(0.12, 0.3);
    const cur = G.s.world.current;
    const tot = D.DEBRIS.reduce((s, d) => s + d.w, 0);
    let r = Math.random() * tot, sub = D.DEBRIS[0].id;
    for (const d of D.DEBRIS) { r -= d.w; if (r <= 0) { sub = d.id; break; } }
    return World.make('debris', sub, x, y, { vx: (tx - x) / l * sp + cur.x, vy: (ty - y) / l * sp + cur.y, lvl: 1 });
  },
  // 岛心之间至少隔多远：基地越大隔得越开，留出过得去的水路（只管新刷出来的岛）
  isleGap() { return clamp(D.ISLE.gap + (Hit.radius() - 8) * 1.5, D.ISLE.gap, D.ISLE.gapMax); },
  // 第一部的海岛：四面八方都试几个点，挑离别的岛、浮台最远的，不让它们聚堆。离得都不够远就先不刷
  spawnIsland(sub) {
    const c = baseCenter(), I = D.ISLE, solid = World.ents().filter(e => e.kind === 'island' || e.kind === 'base').concat((G.s.world.sites || []).filter(q => Math.hypot(q.x - c.x, q.y - c.y) < 130).map(q => ({ x: q.x, y: q.y, kind: 'island' })));
    const gap = World.isleGap(), far = Math.min(92, I.far + (gap - I.gap) * 0.5);   // 92：再远一出来就超出范围收走了
    let best = null, bd = 0;
    for (let i = 0; i < 14; i++) {
      // 在航行的话多往前方刷，免得开过去是一片空海
      const a = G.moving && G.heading && Math.random() < 0.6 ? Math.atan2(G.heading.y, G.heading.x) + rand(-1.2, 1.2) : rand(0, Math.PI * 2);
      const d = Math.sqrt(rand(I.near * I.near, far * far)), x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      if (distToBase(x, y) < 20) continue;
      let m = 60;
      for (const e of solid) m = Math.min(m, Math.hypot(e.x - x, e.y - y) + (e.kind === 'base' ? 10 : 0));
      if (m >= gap && m > bd) { bd = m; best = { x, y }; }
    }
    return best && World.make('island', sub, best.x, best.y);
  },
  spawnFar(kind, sub, rmin, rmax) {
    if (kind === 'island' && !P2()) return World.spawnIsland(sub);
    const c = baseCenter();
    let a;
    if (G.moving && G.heading && Math.random() < 0.75) a = Math.atan2(G.heading.y, G.heading.x) + rand(-1, 1);
    else a = rand(0, Math.PI * 2);
    for (let tries = 0; tries < 8; tries++) {
      const d = rand(rmin, rmax);
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      const clash = World.ents().some(e => (e.kind === 'island' || e.kind === 'base') && Math.hypot(e.x - x, e.y - y) < e.r + 8)
        || ((kind === 'island' || kind === 'base') && distToBase(x, y) < 14);
      if (!clash) return World.make(kind, sub, x, y);
      a += 0.7;
    }
    return null;
  },

  tick(dt) {
    const s = G.s, w = s.world;
    const c = baseCenter();
    const counts = { debris: 0, island: 0, ship: 0, base: 0, survivor: 0, school: 0, hulk: 0 };
    for (const e of w.entities.slice()) {
      e.x += e.vx * dt; e.y += e.vy * dt;
      const d = Math.hypot(e.x - c.x, e.y - c.y);
      const isTarget = P2() ? s.battle && s.battle.eid === e.id : War.has(e);
      if (d > (e.data.clue ? 170 : e.kind === 'hulk' ? 130 : 95) && !isTarget && !e.data.busy) {   // 有线索的、要追的，留远一点
        const q = e.data.site && World.site(e.data.site);   // 遗迹岛：守军还剩多少记下来
        if (q) q.hp = e.guard ? e.hp : 0;
        World.remove(e); continue;
      }
      if (e.guard && !isTarget && e.hp < e.maxhp) e.hp = Math.min(e.maxhp, e.hp + e.maxhp * 0.002 * dt);   // 没在打的时候，守军慢慢补员
      if (e.kind === 'debris' && d > 40) { World.remove(e); continue; }
      counts[e.kind]++;
      if (e.kind === 'school') {
        if (e.stock <= 0) { World.remove(e); continue; }
      }
      if (e.kind === 'ship') World.shipAI(e, dt, d);
      if (e.kind === 'base' && e.raid) Proj.drift(e, dt);
      // 不能和主基地、海岛、其他浮台重叠：压到了就推出去。只改位置不改速度，漂浮物会贴着边缘滑过去
      const hr = Hit.R[e.kind];
      if (hr) {
        const hit = Hit.settle(e, hr, { x: e.vx * dt, y: e.vy * dt }, Hit.SHORE[e.kind]);
        // 闲逛的船撞上了：掉头离开，免得一直顶着；漂浮物顶在浮台上（凹角里滑不出去）也往回漂
        const roam = e.kind === 'hulk' || (e.kind === 'ship' && !isTarget && !e.leaving && !(e.sub === 'pirate' && e.hostile));
        if (hit && (roam || (hit.kind === 'base' && e.kind !== 'ship'))) {
          const o = hit === true ? c : hit, dx = e.x - o.x, dy = e.y - o.y, l = Math.hypot(dx, dy) || 1, sp = Math.max(0.15, Math.hypot(e.vx, e.vy));
          e.vx = dx / l * sp; e.vy = dy / l * sp;
        }
      }
      if (e.kind === 'base' && e.hostile && !e.defeated && !s.battle && !(e.calm > s.t) && (e.raid || !War.quiet())) {
        if (distToBase(e.x, e.y) - e.r < 4) Combat.start(e, true);
      }
    }
    // 补充生成
    G.spawnT = (G.spawnT || 0) - dt;
    if (G.spawnT <= 0) {
      G.spawnT = 1;
      if (P2()) S2.spawn(counts, w); else {
      const storm = w.weather === 'storm';
      if (counts.debris < (storm ? 22 : 14) && Math.random() < (storm ? 0.9 : 0.5)) World.spawnDebris(rand(12, 26));
      World.syncSites(c); Clue.tick(); Hulk.spawn();
      if (counts.island < D.ISLE.max) World.spawnIsland(World.pickIsland());
      if (counts.school < 3) World.spawnFar('school', null, 10, 35);
      if (counts.survivor < 1 && Math.random() < (popTotal() > 20 ? 0.005 : 0.02)) World.spawnFar('survivor', null, 12, 25);
      const day = dayOf(s.t);
      const early = s.t < 900 || tileCount() < 8, F = D.FOE;
      if (counts.ship < (early ? 3 : F.ships) && Math.random() < F.spawn) {
        const r = Math.random(), pr = w.entities.filter(e => e.kind === 'ship' && e.sub === 'pirate').length >= (day >= F.squadDay ? F.ships - 2 : 2) ? 0 : F.pirate[day >= F.squadDay ? 1 : 0];   // 至少留两个位置给商船和难民船
        const sub = (!early && r < pr) ? 'pirate' : (early ? r < 0.75 : r < pr + (1 - pr) * 0.6) ? 'trader' : 'refugee';
        const e = World.spawnFar('ship', sub, 30, 62);
        // 成队的海盗：一两条等级低一点的僚船跟着领头的
        if (e && sub === 'pirate' && day >= F.squadDay && Math.random() < F.squad) {
          e.data.squad = e.id;
          for (let i = randi(1, 2); i > 0 && counts.ship < F.ships; i--, counts.ship++) {
            const a = rand(0, 6.28), o = World.make('ship', 'pirate', e.x + Math.cos(a) * rand(4, 6), e.y + Math.sin(a) * rand(4, 6), { lvl: Math.max(1, e.lvl - randi(1, 3)) });
            o.data.squad = e.id; o.vx = e.vx; o.vy = e.vy;
          }
        }
      }
      if (counts.base < (early ? 2 : F.bases) && Math.random() < 0.04) {
        const r = Math.random();
        const sub = (s.t > 1200 && r < 0.5) ? 'pirate' : r < 0.7 ? 'ruin' : 'trader';
        World.spawnFar('base', sub, 35, 60);
      }
      }
    }
    // 打捞网自动打捞
    World.autoSalvage(dt);
    if (!P2()) Hulk.tick(dt);
    if (P2()) S2.autoProbe(dt);   // 第二部：自主探测坞
    // 主角动作
    World.heroTick(dt);
    // 登岛探索
    World.expeditionTick(dt);
  },
  // 下一件该找到的遗物（按科技先后）；都找齐了返回 null
  // 第二部的遗物各在各的星区（sector），不在这个星区的不算
  nextRelic() { for (const id in D.RELICS) if (!G.s.relics[id] && (!D.RELICS[id].sector || D.RELICS[id].sector === (G.s.sector || 1))) return id; return null; },
  // 捡到一件遗物：随机加科研点，弹出一段小故事。没有可捡的了返回 false
  // site：是不是在遗物所在的那个天体上（siteOnly 的遗物在别处捡不到）
  // only：指定是哪一件（第一部的遗迹岛，每座岛上的是固定的）
  findRelic(where, site, only) {
    const s = G.s, id = only && !s.relics[only] ? only : only ? null : World.nextRelic();
    if (!id || (D.RELICS[id].siteOnly && !site)) return false;
    const R = D.RELICS[id], rp = randi(20, 60) + D.TECH[R.tech].col * 10;
    s.relics[id] = true;
    addR('rp', rp);
    log(`在${where}找到了「${R.name}」！科研点 +${rp}。有了它才能研究「${D.TECH[R.tech].name}」。`, 'story');
    if (window.UI) UI.showRelic(id, rp, where);
    return true;
  },
  // 第二部：眼下是不是只差一件遗物就能研究某项科技（是的话多刷一些能找到遗物的天体，免得卡住）
  relicWanted() {
    const id = World.nextRelic();
    return !!id && D.TECH[D.RELICS[id].tech].pre.every(p => G.s.tech[p]);
  },
  pickIsland() {
    if (P2()) return S2.pickBody();
    const W = D.ISLE.w;
    let r = Math.random() * Object.values(W).reduce((a, b) => a + b, 0);
    for (const k in W) if ((r -= W[k]) < 0) return k;
    return 'forest';
  },
  shipAI(e, dt, d) {
    if (P2()) return S2.shipAI(e, dt, d);
    const s = G.s, c = baseCenter(), foe = e.sub === 'pirate' && e.hostile && !e.leaving;
    if (foe && !e.raid && War.quiet() && !War.has(e)) {   // 刚打完一仗：海盗退到远处观望，平静期过了再来
      e.warned = false;
      if (d < 27) { const l = d || 1; e.vx = (e.x - c.x) / l * 0.5; e.vy = (e.y - c.y) / l * 0.5; return; }
      if (d < 32) { e.vx *= 0.9; e.vy *= 0.9; return; }
    }
    if (foe && !(e.calm > s.t) && s.t > 600 && (e.raid || !War.quiet())) {
      if (d < 22 || e.raid || (e.data.squad && World.ents().some(o => o !== e && o.data.squad === e.data.squad && o.warned))) {   // 成队的一起上
        const sp = 0.5 + e.lvl * 0.03;
        const dx = c.x - e.x, dy = c.y - e.y, l = Math.hypot(dx, dy) || 1;
        e.vx = dx / l * sp; e.vy = dy / l * sp;
        if (!e.warned) { e.warned = true; sfx('warn'); log(`⚠ 海盗船「${e.name}」(Lv${e.lvl}) 正朝你驶来！`, 'warn'); }
        if (distToBase(e.x, e.y) < 3.5 && !s.battle) { e.vx = e.vy = 0; Combat.start(e, true); }
      }
    } else if (e.leaving) {
      const dx = e.x - c.x, dy = e.y - c.y, l = Math.hypot(dx, dy) || 1;
      e.vx = dx / l * 0.7; e.vy = dy / l * 0.7;
    } else if (!War.has(e)) {
      if (Math.random() < dt * 0.05) { const a = rand(0, 6.28), sp = rand(0.12, 0.3); e.vx = Math.cos(a) * sp; e.vy = Math.sin(a) * sp; }
    }
    if (War.has(e)) { e.vx *= 0.9; e.vy *= 0.9; }
  },

  inRange(e) {
    const d = distToBase(e.x, e.y);
    if (e.kind === 'debris') return d <= D.HOOK_RANGE[G.s.hero.hook];
    if (e.kind === 'hulk') return Hulk.near(e);
    return d - e.r <= 6;
  },

  // ------------------------------------------------------------ 主角：打捞 / 捕鱼
  // auto = 自动打捞；玩家自己点的可以打断它
  salvage(e, auto) {
    const s = G.s;
    if (s.hero.busy && !s.hero.busy.auto) { toast('你正忙着……'); return; }
    if (!World.inRange(e)) { toast(`太远了（打捞距离 ${D.HOOK_RANGE[s.hero.hook]} 格），靠近一点`); return; }
    const dur = [1.4, 1.0, 0.6][s.hero.hook];
    s.hero.busy = { type: 'salvage', eid: e.id, t: dur, max: dur };
    if (auto) s.hero.busy.auto = 1;
  },
  fish(auto) {
    const s = G.s, h = s.hero.busy;
    if (h && !h.auto) { toast('你正忙着……'); return; }
    if (h && h.type === 'fish') { delete h.auto; return; }   // 正在自动钓：这一竿算玩家自己的，不用重新甩竿
    s.hero.busy = { type: 'fish', t: 3, max: 3 };
    if (auto) s.hero.busy.auto = 1;
  },
  // 主角在基地上的位置（本地坐标，不存档）。只站在通路上；脚下没地方站了就挪到最近的空地
  hero() {
    const s = G.s;
    let H = G.hero;
    if (!H || H.ref !== s.base) H = G.hero = { ref: s.base, x: 0, y: 0, path: [], dir: 'se', moving: false, goal: null, lost: true };
    const net = Path.net(), here = net.free.get(key(Math.floor(H.x), Math.floor(H.y)));
    if (H.lost || !here || here.c !== net.main) {
      const b = baseBounds(), q = Path.nearest(H.lost ? b.cx : H.x, H.lost ? b.cy : H.y) || tileList()[0];
      H.x = q.x + 0.5; H.y = q.y + 0.5; H.path.length = 0; H.goal = null; H.lost = false; H.moving = false;
    }
    return H;
  },
  // 让主角走向一个站位 { x, y: 格, px, py: 格里的落脚点 }
  heroGo(H, sp) {
    const g = sp.x + ',' + sp.y + ',' + sp.px.toFixed(2) + ',' + sp.py.toFixed(2);
    if (H.goal === g) return;
    H.goal = g;
    const r = Path.route(Math.floor(H.x), Math.floor(H.y), sp.x, sp.y);
    if (!r) { H.x = sp.px; H.y = sp.py; H.path = []; return; }
    H.path = r.map(([x, y]) => [x + 0.5, y + 0.5]);
    if (H.path.length) H.path[H.path.length - 1] = [sp.px, sp.py]; else H.path.push([sp.px, sp.py]);
  },
  // 沿路走一步；走到头返回 true
  heroStep(H, dt) {
    let left = 1.9 * dt;
    H.moving = false;
    while (H.path.length && left > 0) {
      const [tx, ty] = H.path[0], dx = tx - H.x, dy = ty - H.y, d = Math.hypot(dx, dy);
      if (d <= left) { H.x = tx; H.y = ty; left -= d; H.path.shift(); if (d > 1e-4) H.dir = Path.dir(dx, dy); }
      else { H.x += dx / d * left; H.y += dy / d * left; left = 0; H.dir = Path.dir(dx, dy); }
      H.moving = true;
    }
    return !H.path.length;
  },
  heroTick(dt) {
    const s = G.s, h = s.hero.busy, H = World.hero();
    if (H.ver !== Path._ver) { H.ver = Path._ver; H.goal = null; if (h && !h.at) delete h.spot; } // 基地变了：重新找路
    if (h) H.craft = 0;
    if (!h) {
      const there = World.heroStep(H, dt);
      if (H.craft > 0 && there) { H.craft -= dt; return; }   // 刚在工作台做了东西：站定敲几下锤子（只是画面），敲完再去自动打捞
      if (window.Ease) Ease.next(dt);
      return;
    }
    let e = null;
    if (h.type === 'salvage') {
      e = World.get(h.eid);
      if (!e) { s.hero.busy = null; return; }
      e.vx *= 0.9; e.vy *= 0.9;
    }
    // 先走到位：钓鱼去通路边缘面朝大海，打捞去离目标最近的空地
    if (!h.spot) {
      h.spot = h.type === 'fish' ? Path.fishSpot(H.x, H.y) : Path.reachSpot(e.x - s.base.x, e.y - s.base.y);
      if (!h.spot) h.spot = { x: Math.floor(H.x), y: Math.floor(H.y), px: H.x, py: H.y, dir: H.dir };
    }
    World.heroGo(H, h.spot);
    if (!World.heroStep(H, dt)) return;
    H.dir = h.type === 'salvage' ? Path.dir(e.x - s.base.x - H.x, e.y - s.base.y - H.y) : h.spot.dir;
    const vol = h.auto && h.type === 'fish' ? 0.35 : 1;   // 自动钓鱼一直在响，放轻一点
    if (!h.at) { h.at = true; sfx('cast', { x: s.base.x + H.x, y: s.base.y + H.y, vol }); if (h.type === 'fish' && !P2()) sfx('splash', { x: s.base.x + H.x, y: s.base.y + H.y, delay: 0.3, vol: 0.5 * vol }); return; }
    h.t -= dt;
    if (h.t > 0) return;
    s.hero.busy = null;
    if (h.type === 'salvage') { World.collect(e, false); return; }
    if (h.wreck) { log(`你从沉船里带上来：${Ev.gain(h.wreck)}`, 'good'); sfx('pickup', { x: s.base.x + H.x, y: s.base.y + H.y, k: 'metal' }); return; }   // 随机事件「沉船信号」
    if (P2()) { S2.gather(H); return; }   // 第二部：采冰
    const tool = D.TOOLS[s.hero.tool];
    // 附近有鱼群加成
    const c = baseCenter(), fx = s.base.x + H.x, fy = s.base.y + H.y;
    const near = World.ents().some(e => e.kind === 'school' && Math.hypot(e.x - c.x, e.y - c.y) < e.r + 6);
    if (Math.random() < tool.chance + (near ? 0.15 : 0)) {
      const n = randi(...tool.catch) + (near ? 1 : 0);
      const got = addR('fish', n);
      G.fx.push({ type: 'text', x: fx, y: fy, text: '🐟+' + got, life: 1.6, color: '#9ff' });
      sfx('catch', { x: fx, y: fy, vol });
      if (got < n && !h.auto) toast('食物仓库满了');
    } else {
      sfx('miss', { x: fx, y: fy, vol });
      G.fx.push({ type: 'text', x: fx, y: fy, text: '鱼跑了…', life: 1.4, color: '#ccc' });
    }
  },
  collect(e, byNet) {
    const s = G.s;
    const d = D.DEBRIS.find(q => q.id === e.sub);
    const got = [];
    for (const r in d.loot) {
      const n = randi(...d.loot[r]);
      if (n <= 0) continue;
      const g = addR(r, n);
      if (g > 0) got.push((r === 'rp' ? '🔬' : D.RES[r].icon) + '+' + fmt(g));
    }
    s.stats.salvaged++;
    sfx('pickup', { x: e.x, y: e.y, vol: byNet ? 0.35 : 1, k: d.loot.rp ? 'data' : d.loot.wood ? 'wood' : e.sub === 'bottle' ? 'glass' : 'metal' });
    G.fx.push({ type: 'text', x: e.x, y: e.y, text: got.join(' ') || '仓库满了', life: 1.8, color: '#ffe9a8' });
    if (e.sub === 'capsule' && !s.capsLogged) { s.capsLogged = true; log('数据胶囊里存着旧世界的碎片记忆……科研点增加了。', 'good'); }
    if (e.sub === 'capsule' && Math.random() < D.EXPEDITION.capsuleChance) World.findRelic('数据胶囊里');
    World.remove(e);
  },
  autoSalvage(dt) {
    const s = G.s;
    for (const b of s.base.buildings) {
      const d = D.BUILD[b.type];
      if (!d.autoSalvage || b.down !== false) continue;
      b.cool = (b.cool || 0) - dt;
      if (b.cool > 0) continue;
      const wx = s.base.x + b.x + 0.5, wy = s.base.y + b.y + 0.5;
      const e = World.ents().find(e => e.kind === 'debris' && Math.hypot(e.x - wx, e.y - wy) < d.autoSalvage);
      if (e) {
        b.cool = 2.5;
        G.fx.push({ type: 'line', from: { x: wx, y: wy }, to: { x: e.x, y: e.y }, life: 0.6, max: 0.6, color: '#e8d9a0' });
        World.collect(e, true);
      }
    }
  },

  // ------------------------------------------------------------ 交互动作
  rescue(e) {
    if (P2()) return S2.wake(e);
    const s = G.s;
    if (!World.inRange(e)) { toast('太远了，靠近一些'); return; }
    const n = e.data.people;
    const k = addPeople('worker', n);
    if (k === 0) { toast('没有空余住处！先建造简易棚屋或小型公寓'); return; }
    s.stats.rescued += k;
    if (k < n) { e.data.people -= k; log(`救起 ${k} 人，还有 ${e.data.people} 人等待救援（住处不足）。`, 'warn'); }
    else {
      log(k === 1 ? '你救起了一名落水者，他/她成为了工人。' : `你救起了 ${k} 名难民，他们成为了工人。`, 'good');
      World.remove(e);
    }
    G.fx.push({ type: 'text', x: e.x, y: e.y, text: '👷+' + k, life: 2, color: '#ffd166' });
    sfx('rescue', { x: e.x, y: e.y });
    UI.refreshSide();
    Clue.tell(e, k, e.kind === 'ship');   // 他带来一条海上的消息
  },
  // quiet：自主探测坞派的，不写日志
  land(e, quiet) {
    const s = G.s;
    if (!World.inRange(e)) { if (!quiet) toast(D.T.landFar); return; }
    if (e.data.busy) return;
    if (e.guard) { if (!quiet) toast('岛上有武装驻守，先把他们打掉'); return; }
    s.expeditions = s.expeditions || [];
    e.data.busy = true;
    const X = D.EXPEDITION, truck = !!s.tech[X.truckTech], time = e.data.site ? X.relicTime : X.time;
    s.expeditions.push({ eid: e.id, t: time, max: time, truck, n: clamp(s.pop.worker, 1, 3), auto: quiet ? 1 : 0 });
    if (!quiet) log(D.T.landLog(truck, e.name), 'info');
    UI.refreshSide();
  },
  // 探索队此刻在哪（两套渲染器共用）：木筏从基地划到岛边，人下船沿岛走一圈，再划回来
  // 返回 [{ kind: 'boat' | 'person' | 'truck', x, y, ang, moving }]，坐标是世界坐标
  expeditionActors(ex) {
    const e = World.get(ex.eid);
    if (!e) return [];
    const u = clamp(1 - ex.t / ex.max, 0, 1), from = nearestTileWorld(e.x, e.y) || baseCenter();
    const a0 = Math.atan2(from.y - e.y, from.x - e.x), wk = window.A && A.islWalk ? A.islWalk(e) : { x: e.x, y: e.y, r: e.r * 0.5 }, R = wk.r;
    const sr = P2() ? e.r * 0.98 : Math.max(e.r * 0.8, Hit.islR(e, a0) - 0.3);   // 木筏停在岸边
    const shore = { x: e.x + Math.cos(a0) * sr, y: e.y + Math.sin(a0) * sr };
    const dock = { x: from.x - Math.cos(a0) * 0.9, y: from.y - Math.sin(a0) * 0.9 }; // 基地边上、朝着岛的水面
    const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    const out = [], GO = 0.16, BACK = 0.84;
    if (u < GO || u > BACK) { // 在船上
      const f = u < GO ? u / GO : 1 - (u - BACK) / (1 - BACK), p = lerp(dock, shore, f);
      out.push({ kind: 'boat', x: p.x, y: p.y, ang: u < GO ? a0 + Math.PI : a0, moving: true, crew: ex.n || 1 });
      return out;
    }
    out.push({ kind: 'boat', x: shore.x, y: shore.y, ang: a0 + Math.PI, moving: false, crew: 0 });
    const turn = (u - GO) / (BACK - GO) * Math.PI * 2, n = ex.n || 1;
    for (let i = 0; i < n + (ex.truck ? 1 : 0); i++) {
      const a = a0 + Math.max(0, turn - i * 0.42), back = turn - i * 0.42 < 0 || a >= a0 + Math.PI * 2;
      const p = back ? { x: wk.x + Math.cos(a0) * R, y: wk.y + Math.sin(a0) * R } : { x: wk.x + Math.cos(a) * R, y: wk.y + Math.sin(a) * R };
      out.push({ kind: i < n ? 'person' : 'truck', x: p.x, y: p.y, ang: a + Math.PI / 2, moving: !back });
    }
    return out;
  },
  expeditionTick(dt) {
    const s = G.s;
    if (!s.expeditions || !s.expeditions.length) return;
    for (const ex of s.expeditions.slice()) {
      ex.t -= dt;
      if (ex.t > 0) continue;
      s.expeditions.splice(s.expeditions.indexOf(ex), 1);
      const e = World.get(ex.eid);
      if (!e) continue;
      e.data.busy = false;
      const I = D.ISLANDS[e.sub];
      if (e.data.site) { World.searched(e); continue; }   // 第一部的遗迹岛
      if (I.risk && Math.random() < I.risk) {   // 第二部：又旧又脆的残舱，探测时可能塌
        s.health = Math.max(5, s.health - 3);
        log(`${e.name} 塌了一截。探测机体退了出来，什么都没带回，意识完整度 −3。`, 'warn');
        UI.refreshSide(); continue;
      }
      if (I.per) {
        const got = [];
        let empty = true;
        for (const r in I.per) {
          const want = Math.min(Math.round(randi(...I.per[r]) * (ex.truck ? D.EXPEDITION.truckBonus : 1)), e.data.pool[r]);
          if (want > 0) empty = false;
          const g = addR(r, want);
          e.data.pool[r] -= g;
          if (g > 0) got.push(D.RES[r].icon + '+' + (Number.isInteger(g) ? g : g.toFixed(1)));   // 仓库快满时只装得下零头
        }
        if (!empty && !ex.auto) s.stats.land = (s.stats.land || 0) + 1;
        if (empty) log(`${e.name} 的资源已被采集殆尽。`, 'info');
        else if (ex.auto) { if (got.length) G.fx.push({ type: 'text', x: e.x, y: e.y, text: got.join(' '), life: 2.2, color: '#ffe9a8' }); }   // 自主探测坞派的：不写日志，只飘一行字
        else { log(D.T.expBack(e.name, got.join(' ')), 'good'); sfx('pickup', { x: e.x, y: e.y }); }
        if (Object.values(e.data.pool).every(v => v <= 0)) e.data.depleted = true;
        if (!empty && Math.random() < D.EXPEDITION.relicChance) World.findRelic(e.name + ' 上');
      }
      UI.refreshSide();
    }
  },
  // 守军被打掉了（Combat.win 调用）
  guardDown(e) {
    e.guard = 0; delete e.maxhp; delete e.hp; delete e.atk;
    if (e.data.site) {
      const q = World.site(e.data.site);
      if (q) { q.clr = 1; q.hp = 0; }
      e.data.clr = 1;
      log(`「${e.name}」的守军被打掉了。派一队人上岛，文献就在${D.RELICS[e.data.site].site.at}里。`, 'good');
    } else if (e.sub === 'natives') {
      const n = e.data.people, will = Math.max(1, Math.round(n * D.NATIVES.join)), k = addPeople('worker', will);
      e.data.people = 0; e.data.depleted = true;
      log(`${e.name} 的土著放下了武器。${k} 人跟你走了${k < will ? `（住处不足，另外 ${will - k} 人留在岛上）` : ''}，其余的散进了林子。`, 'good');
    }
  },
  // 搜索队从遗迹岛回来
  searched(e) {
    const s = G.s, id = e.data.site, q = World.site(id), rp = World.studyRP(e);
    e.data.studied = true; e.data.depleted = true;
    if (q) q.got = 1;
    addR('rp', rp);
    log(D.T.studyLog(e.name, rp), 'good');
    G.fx.push({ type: 'text', x: e.x, y: e.y, text: '🔬+' + rp, life: 2.5, color: '#c88bff' });
    sfx('pickup', { x: e.x, y: e.y, k: 'data' });
    s.stats.land = (s.stats.land || 0) + 1;
    World.findRelic(D.RELICS[id].site.at, true, id);
    UI.refreshSide();
  },
  studyRP(e) { const p = G.s.pop; return Math.round(e.data.rp * (1 + p.scientist * 0.25 + p.scholar * 0.005)); },
  // 送礼要多少食物、有几成把握：被拒一次，下次贵一半，也更容易成
  giftOf(e) { const N = D.NATIVES, k = e.data.no || 0; return { cost: Math.round(e.data.people * 3 * (1 + N.dearer * k)), p: Math.min(0.95, N.gift + N.more * k) }; },
  recruitNatives(e, force) {
    const s = G.s, N = D.NATIVES;
    if (!World.inRange(e)) { toast('太远了'); return; }
    if (e.guard) { toast('他们已经和你动手了'); return; }
    const n = e.data.people;
    if (n <= 0) return;
    if (freeHousing() <= 0) { toast('没有空余住处'); return; }
    if (force) {
      if (s.pop.soldier + 1 < Math.ceil(n / 3)) { toast(`至少需要 ${Math.ceil(n / 3)} 名战士（含你自己）`); return; }
      if (Math.random() < N.fight) {   // 不服：打上门来
        World.garrison(e, n * N.hp, n * N.atk);
        e.lvl = Math.max(1, Math.round(n / 4));
        log(`${e.name} 的土著不肯走，抄起长矛和独木舟朝基地冲了过来！`, 'warn');
        if (s.battle) return;
        Combat.start(e, true);
        return;
      }
      const k = addPeople('worker', n);
      e.data.people -= k;
      s.health = Math.max(0, s.health - 5);
      log(`你以武力征召了 ${k} 名土著。人们沉默不语。`, 'warn');
    } else {
      const q = World.giftOf(e);
      if (foodTotal() < q.cost) { toast(`需要 ${q.cost} 份食物作为礼物`); return; }
      eatFood(q.cost);
      if (Math.random() >= q.p) {
        e.data.no = (e.data.no || 0) + 1;
        log(`${e.name} 的长老收下了礼物，摇了摇头。再送一次要更多，不过他们也更愿意听了。`, 'warn');
        UI.refreshSide(); return;
      }
      const k = addPeople('worker', n);
      e.data.people -= k;
      log(`土著接受了你的礼物，${k} 人加入了你的海上家园！`, 'good'); sfx('rescue', { x: e.x, y: e.y });
    }
    if (e.data.people <= 0) { e.data.depleted = true; }
    UI.refreshSide();
  },
  studyRelic(e) {
    const s = G.s;
    if (!World.inRange(e)) { toast('太远了'); return; }
    if (e.data.studied) return;
    const mult = 1 + s.pop.scientist * 0.25 + s.pop.scholar * 0.005;
    const rp = Math.round(e.data.rp * mult);
    addR('rp', rp);
    e.data.studied = true; e.data.depleted = true;
    log(D.T.studyLog(e.name, rp), 'good');
    G.fx.push({ type: 'text', x: e.x, y: e.y, text: '🔬+' + rp, life: 2.5, color: '#c88bff' });
    sfx('pickup', { x: e.x, y: e.y, k: 'data' });
    World.findRelic(e.name + (P2() ? D.ISLANDS.relic.at || ' 里' : ' 的废墟里'), true);
    UI.refreshSide();
  },
  trade(e, i) {
    const o = e.data.offers[i];
    if (!o || o.left <= 0) return;
    if (!World.inRange(e)) { toast('太远了'); return; }
    if (!canPay(o.want)) { toast('物资不足'); return; }
    pay(o.want);
    for (const r in o.give) addR(r, o.give[r]);
    o.left--;
    log(`与 ${e.name} 完成交易。`, 'good'); sfx('trade');
    UI.refreshSide();
  },
  payTribute(e) {
    if (e.raid) { toast('他们是冲着工程来的，不能用东西打发'); return; }
    const cost = { fish: 5 * e.lvl, scrap: 5 * e.lvl };
    if (!canPay(cost)) { toast('物资不足'); return; }
    pay(cost);
    e.calm = G.s.t + 300; e.leaving = true;
    if (War.has(e) && War.drop(e)) War.finish('');
    log(`你向 ${e.name} 缴纳了保护费，他们暂时离开了。`, 'warn');
    UI.refreshSide();
  },
  scavengeRuin(e) {
    if (!World.inRange(e)) { toast('太远了'); return; }
    if (!e.data.loot) return;
    const got = [];
    for (const r in e.data.loot) { const g = addR(r, e.data.loot[r]); if (g > 0) got.push(D.RES[r].icon + '+' + g); }
    e.data.loot = null;
    sfx('pickup', { x: e.x, y: e.y, k: 'metal' });
    log(got.length ? `在 ${e.name} 上搜刮到 ${got.join(' ')}` : `${e.name} 上的物资仓库放不下了。`, got.length ? 'good' : 'warn');
    UI.refreshSide();
  },
  // 拼接非玩家基地
  annex(e) {
    const s = G.s;
    if (!World.inRange(e)) { toast('太远了，需靠近到 6 格内'); return; }
    const n = e.data.tiles, tiles = s.base.tiles;
    // 整块拖过来靠上：保留它原来的形状。实在没有地方能整块靠（被岛和别的浮台挤着），才一块块地贴
    const cells = World.dockSpot(e) || World.dockLoose(e, n);
    for (const [x, y] of cells) tiles[key(x, y)] = 'n';
    if (e.data.loot) World.scavengeRuin(e);
    s.stats.annexed++;
    tilesChanged();
    log(`${e.name} 的 ${n} 个浮力块被拼接到了你的基地上！`, 'good');
    sfx('turn', { x: e.x, y: e.y }); sfx('place', { x: e.x, y: e.y, delay: 0.5 });
    G.fx.push({ type: 'boom', x: e.x, y: e.y, life: 1, max: 1, soft: true });
    World.remove(e);
    Hit.eject();
  },
  // 浮台整块靠到基地上的位置：在基地四周平移它的形状，挑一个不重叠、不压到别的岛和浮台、挨得上基地的，
  // 离它现在漂着的地方越近越好，挨着的边越多越好。返回本地格 [[x, y], …]；没有合适的返回 null
  dockSpot(e) {
    const base = G.s.base, tiles = base.tiles, lay = e.data.layout, b = baseBounds();
    if (!lay || !lay.length) return null;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of lay) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const ix = e.x - 0.5 - base.x, iy = e.y - 0.5 - base.y;      // 它现在的位置（本地坐标，可能不是整数）
    const cand = [];
    for (let oy = b.y0 - y1 - 1; oy <= b.y1 - y0; oy++) for (let ox = b.x0 - x1 - 1; ox <= b.x1 - x0; ox++) {
      let touch = 0, bad = false;
      for (const [x, y] of lay) {
        const tx = x + ox, ty = y + oy;
        if (tiles[key(tx, ty)]) { bad = true; break; }
        for (const [dx, dy] of Path.DIRS) if (tiles[key(tx + dx, ty + dy)]) touch++;
      }
      if (!bad && touch) cand.push({ ox, oy, sc: Math.hypot(ox - ix, oy - iy) - Math.min(touch, 10) * 0.45 });
    }
    cand.sort((p, q) => p.sc - q.sc);
    for (const c of cand) if (!lay.some(([x, y]) => Hit.tileBlocked(x + c.ox, y + c.oy, e))) return lay.map(([x, y]) => [x + c.ox, y + c.oy]);
    return null;
  },
  // 没法整块靠上时的退路：从最靠近它的那条边开始，一圈圈往外长，尽量是方的一团
  dockLoose(e, n) {
    const base = G.s.base, got = Object.assign({}, base.tiles), out = [], b = baseBounds();
    const px = clamp(e.x - base.x, b.x0, b.x1), py = clamp(e.y - base.y, b.y0, b.y1);   // 基地边上离它最近的一点
    for (let i = 0; i < n; i++) {
      let best = null, bs = 1e9;
      for (const k in got) {
        const j = k.indexOf(','), x = +k.slice(0, j), y = +k.slice(j + 1);
        for (const [dx, dy] of Path.DIRS) {
          const tx = x + dx, ty = y + dy;
          if (got[key(tx, ty)]) continue;
          const sc = Math.max(Math.abs(tx + 0.5 - px), Math.abs(ty + 0.5 - py)) + Math.hypot(tx + 0.5 - px, ty + 0.5 - py) * 0.2;
          if (sc < bs && !Hit.tileBlocked(tx, ty, e)) { bs = sc; best = [tx, ty]; }
        }
      }
      if (!best) break;
      got[key(best[0], best[1])] = 'n'; out.push(best);
    }
    return out;
  },
  dismantle(e) {
    const n = e.data.tiles;
    const got = [];
    for (const [r, k] of [['steel', 3], ['scrap', 6], ['wood', 3]]) { const g = addR(r, n * k); if (g > 0) got.push(D.RES[r].icon + '+' + g); }
    log(`拆解 ${e.name}，获得 ${got.join(' ')}`, 'good'); sfx('demolish', { x: e.x, y: e.y });
    World.remove(e);
  },
  recall(sh) {
    if (sh.type !== 'energy') return;
    sh.state = 'return'; sh.fullNotified = false;
    toast('新能源船正在返航卸载');
  },
};
