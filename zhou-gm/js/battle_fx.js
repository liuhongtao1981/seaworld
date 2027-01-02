// 海洋崛起 —— 战斗的画面和镜头（两种渲染器共用的部分；真正画在 render.js / render_pixi.js 的 drawFx 里）
//   伤害在别处算（第一部 js/war.js，第二部 sim.js 的 Combat），这里只管看得见、听得见的：
//   炮口火光、炮弹、命中或者打进水里的水柱、受损后的烟火、击沉、开战时的镜头、屏幕外敌人的方向箭头、挨打时的震动。
//
// G.fx 里新增的几种：
//   shot   一发炮弹：from / to 世界坐标；from.ox、oy 是相对它的屏幕偏移（炮口在贴图上的位置）；miss = 打进水里
//   drones 一批无人机（b = 哪座平台）：从停机坪升空、飞过去、绕着敌人打、返航、落回原位。没出击的停在坪上，见 BX.pads
//   flash  炮口火光   column 水柱   spark 命中的火星   wreck 沉没中的船
'use strict';

window.BX = {
  KEY: 'ocean_rise_quake', quake: true, sh: 0, cam: null, rel: 0, _edgeT: 0,

  init() {
    try {
      const v = localStorage.getItem(BX.KEY);
      BX.quake = v ? v === '1' : !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);   // 系统里关了动态效果的，默认不震
    } catch (e) { /* 用默认值 */ }
  },
  setQuake(on) { BX.quake = !!on; BX.sh = 0; try { localStorage.setItem(BX.KEY, on ? '1' : '0'); } catch (e) { /* 忽略 */ } },

  // ------------------------------------------------------------ 开火
  // o: { e: 敌人, b: 开火的炮塔 } 或 { e, foe: true } 敌人开火
  fire(o) {
    const s = G.s, e = o.e, miss = !P2() && !!o.foe && Math.random() < 0.32;   // 第一部我方一发一发地算伤害，打出去的都算命中
    let from, to, kind, color;
    if (o.foe) {
      kind = 'enemy'; color = '#ff5a4a';
      const t = nearestTileWorld(e.x, e.y);
      if (e.kind === 'island') { const a = Math.atan2(t.y - e.y, t.x - e.x) + rand(-0.7, 0.7); from = { x: e.x + Math.cos(a) * e.r * 0.6, y: e.y + Math.sin(a) * e.r * 0.6, z: 16 }; }   // 岛上的守军：从朝着基地的那一边打过来
      else from = { x: e.x + rand(-0.6, 0.6), y: e.y + rand(-0.6, 0.6), z: 12 };
      const l = Math.hypot(e.x - t.x, e.y - t.y) || 1, ux = (e.x - t.x) / l, uy = (e.y - t.y) / l;
      if (miss) { const d = 1 + Math.random() * 1.3, w = rand(-1.6, 1.6); to = { x: t.x + ux * d - uy * w, y: t.y + uy * d + ux * w }; }
      else { const w = rand(-1.4, 1.4), d = Math.random() * 1.2; to = { x: t.x - ux * d - uy * w, y: t.y - uy * d + ux * w }; }
    } else {
      const b = o.b, d = bdef(b), bx = s.base.x + b.x, by = s.base.y + b.y;
      kind = b.type; color = kind === 'plasma' ? '#d07bff' : kind === 'bow' ? '#ffe9a8' : '#ffb347';
      from = { x: bx + d.w / 2, y: by + d.h / 2, z: d.ht };
      const m = A.ready && A.z && !d.sp ? C2.bldMeta(b, d) : null, mz = m && m.fx ? m.fx.filter(f => f.t === 'muzzle') : [];
      if (mz.length) { const q = pick(mz); from = { x: bx, y: by, z: 0, ox: q.x - m.a[0], oy: q.y - m.a[1] }; }   // 新图：从画着的炮口打出去
      const a = Math.random() * 6.28, r = miss ? e.r + 0.5 + Math.random() * 1.2 : Math.random() * e.r * 0.5;
      to = { x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r };
    }
    if (kind === 'drone' && !P2()) {   // 无人机平台：起飞一批
      BX.sortie(o.b, e);
      sfx('drone', { x: from.x, y: from.y, vol: 0.7 });
      return;
    }
    const life = o.life || clamp(Math.hypot(to.x - from.x, to.y - from.y) * 0.05, 0.28, 0.85) * (kind === 'drone' || kind === 'plasma' ? 0.7 : 1);
    G.fx.push({ type: 'shot', from, to, life, max: life, color, kind, miss, foe: !!o.foe, pow: o.foe ? clamp(e.atk / maxBaseHP() * 50, 0.2, 1) : 0 });
    if (kind !== 'bow') G.fx.push({ type: 'flash', from, life: 0.13, max: 0.13, color: kind === 'plasma' ? '#d9a0ff' : kind === 'drone' ? '#9fe8ff' : '#ffd28a', s: kind === 'cannon' || kind === 'enemy' ? 1.2 : 1 });
    sfx(kind, { x: from.x, y: from.y });
    sfx(miss ? 'column' : o.foe ? 'hurt' : 'hit', { x: to.x, y: to.y, delay: life });
  },
  // 战士开枪：从甲板上的战士那儿打出去，最多画 5 道
  volley(e, n) {
    const s = G.s, l = C2.walkers.filter(w => w.type === 'soldier' && !w.asleep).sort((a, b) => Math.hypot(a.x + s.base.x - e.x, a.y + s.base.y - e.y) - Math.hypot(b.x + s.base.x - e.x, b.y + s.base.y - e.y)).slice(0, Math.min(5, n));
    const t = nearestTileWorld(e.x, e.y), from = l.length ? l.map(w => ({ x: s.base.x + w.x, y: s.base.y + w.y, z: 12 })) : [{ x: t.x, y: t.y, z: 12 }];
    from.forEach((f, i) => {
      const life = 0.22 + i * 0.05, a = Math.random() * 6.28, r = Math.random() * e.r * 0.5;
      G.fx.push({ type: 'shot', from: f, to: { x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r }, life, max: life, color: '#ffe9a8', kind: 'rifle' });
      G.fx.push({ type: 'flash', from: f, life: 0.1, max: 0.1, color: '#ffd28a', s: 0.45 });
    });
    sfx('drone', { x: from[0].x, y: from[0].y, vol: 0.28 });
  },
  // 一发炮弹在第 t（0–1）刻的屏幕位置。a、b 是起点终点；导弹先笔直升空，再翻过去扎下来
  path(f, t, a, b, k) {
    if (f.kind === 'missile' && !P2()) {
      const u = 1 - t, H = 150 * k, y1 = a.y - H, y2 = Math.min(a.y, b.y) - H * 0.9;
      return { x: u * u * u * a.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * b.y };
    }
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * (f.kind === 'missile' || f.kind === 'cannon' ? 40 : f.kind === 'rifle' ? 2 : 10) * k };
  },
  // ------------------------------------------------------------ 无人机平台：三架停在坪上，出击时升空，打完落回自己的位置
  // 一趟几秒：升空、飞过去、绕着打、飞回来、降落；gap = 一架接一架地错开。合计不到 6 秒（平台的射击间隔），落稳了才有下一趟
  FLY: { n: 3, lift: 0.9, go: 1.1, orb: 1.5, back: 1.1, land: 1, gap: 0.1, up: 28 },
  SLOT: [[-0.36, -0.36], [-0.22, 0.52], [0.52, -0.22]],   // 三个停机位，相对平台中心（格）；先画后面的
  PARK: Math.PI / 4,                                       // 停着时机头朝画面正下方
  flight(b) { return G.fx.find(f => f.type === 'drones' && f.b === b.id); },
  sortie(b, e) {
    const q = BX.FLY, all = q.lift + q.go + q.orb + q.back + q.land + q.gap * (q.n - 1), old = BX.flight(b);
    if (old && old.max - old.life < q.lift + q.go + q.orb + old.ext) {   // 还在外面打（倍速快时）：不回来了，接着打
      const more = Math.max(0, all - old.life);
      old.ext += more; old.life += more; old.max += more; old.eid = e.id; old.r = e.r;
      return;
    }
    const f = { type: 'drones', b: b.id, eid: e.id, at: { x: e.x, y: e.y }, r: e.r, n: q.n, ext: 0, life: all, max: all, seed: Math.random() * 6.28, home: null, p0: null };
    if (old) {   // 正在返航、降落：从半路上掉头
      const B = G.s.base;
      f.p0 = []; f.home = old.home;
      for (let i = 0; i < q.n; i++) { const p = BX.drone(old, i); f.p0.push({ x: p.x - B.x, y: p.y - B.y, z: p.z, ang: p.ang }); }
      G.fx.splice(G.fx.indexOf(old), 1);
    }
    G.fx.push(f);
  },
  // 停机坪面有多高：新图的平台是一整块厚台子，旧图和代码画的是薄板
  deckZ(b) { const m = A.ready && C2.bldMeta(b, bdef(b)); return m && m.z ? 20.9 : 6; },
  slot(b, i) { const d = bdef(b), B = G.s.base, o = BX.SLOT[i % 3]; return { x: B.x + b.x + d.w / 2 + o[0], y: B.y + b.y + d.h / 2 + o[1], z: BX.deckZ(b) }; },
  // 第 i 架现在在哪：x y z 世界坐标、ang 机头方向、spin 旋翼转速 0–1、deck 坪面高度、off 离坪面多高、
  //   pad 还在坪上方（跟平台一起画，前面的楼挡得住）、shoot 正绕着敌人打、a 透明度
  drone(f, i) {
    const q = BX.FLY, B = G.s.base, b = B.buildings.find(o => o.id === f.b && !(o.build > 0)), ease = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
    if (b) { const p = BX.slot(b, 0); f.home = { x: p.x - BX.SLOT[0][0] - B.x, y: p.y - BX.SLOT[0][1] - B.y, z: p.z }; }   // 平台半路上拆了、搬了：回到最后知道的地方
    const h = f.home || { x: 0, y: 0, z: 6 }, o = BX.SLOT[i % 3], P = { x: B.x + h.x + o[0], y: B.y + h.y + o[1], z: h.z }, hi = P.z + q.up, cru = hi + 16 + i * 4;
    const s0 = f.p0 && f.p0[i], S = s0 ? { x: B.x + s0.x, y: B.y + s0.y, z: s0.z, ang: s0.ang } : { ...P, ang: BX.PARK };
    const tl = q.lift * clamp((hi - S.z) / q.up, 0, 1), t1 = q.lift + q.go, t2 = t1 + q.orb + f.ext, t3 = t2 + q.back, t4 = t3 + q.land;
    const u = clamp(f.max - f.life - i * q.gap, 0, t4), R = f.r * 0.6 + 1.1;
    const at = v => {   // 离开坪面上空以后的那一段
      const w = f.seed + i * 2.1 + (v - t1) * 2.9, c = { x: f.at.x + Math.cos(w) * R, y: f.at.y + Math.sin(w) * R };
      if (v >= t1 && v <= t2) return { ...c, z: cru };
      const g = v < t1 ? ease((v - tl) / (t1 - tl)) : 1 - ease((v - t2) / q.back), from = v < t1 ? S : P, z0 = v < t1 ? Math.max(S.z, hi) : hi;
      return { x: from.x + (c.x - from.x) * g, y: from.y + (c.y - from.y) * g, z: z0 + (cru - z0) * Math.min(1, g * 2.2) };
    };
    const dir = v => { const m = at(clamp(v - 0.05, tl, t3)), n = at(clamp(v + 0.05, tl, t3)); return Math.atan2(n.y - m.y, n.x - m.x); };
    const turn = (m, n, v) => m + (((n - m) % 6.2832 + 9.4248) % 6.2832 - 3.1416) * v;
    const p = { x: P.x, y: P.y, z: P.z, ang: BX.PARK, spin: 1, deck: P.z, off: 0, pad: !!b, shoot: false, a: 1 };
    if (u < tl) {   // 旋翼先转起来，再离地，快到顶时转向目标
      const v = u / tl, g = s0 ? ease(v) : ease((v - 0.28) / 0.72);
      p.x = S.x; p.y = S.y; p.z = S.z + (hi - S.z) * g; p.ang = turn(S.ang, dir(tl), ease((v - 0.5) * 2)); p.spin = s0 ? 1 : Math.min(1, v * 4);
    } else if (u < t3) { Object.assign(p, at(u)); p.ang = dir(u); p.pad = false; p.shoot = u > t1 && u < t2; }
    else {   // 对准停机位，慢慢落下，落稳了旋翼再停
      const v = (u - t3) / q.land;
      p.z = P.z + (hi - P.z) * (1 - ease(v / 0.8)); p.ang = turn(dir(t3), BX.PARK, ease(v * 1.8)); p.spin = v < 0.82 ? 1 : Math.max(0, 1 - (v - 0.82) / 0.18);
      if (!b) p.a = 1 - v;
    }
    p.off = Math.max(0, p.z - p.deck);
    return p;
  },
  // 平台 b 的坪上（和坪上方）现在有哪几架：没出击的停着，出击的只算正在升空、降落的
  pads(b) {
    if (P2() || b.type !== 'drone' || b.build > 0) return [];
    const f = BX.flight(b), out = [];
    for (let i = 0; i < BX.FLY.n; i++) {
      if (f) { const p = BX.drone(f, i); if (p.pad) out.push(p); continue; }
      const p = BX.slot(b, i); out.push({ ...p, ang: BX.PARK, spin: 0, deck: p.z, off: 0, pad: true, a: 1 });
    }
    return out;
  },
  // 贴着坪面时，旋翼吹出来的气流。io.p 已经放在它正下方的坪面上
  wash(io, p, T, dt) {
    const c = p.spin * (1 - p.off / 22);
    if (c <= 0.05) return;
    for (let j = 0; j < 2; j++) { const u = (T * 1.7 + j / 2) % 1; io.ring(0, 0, 7 + u * 15, c * (1 - u) * 0.55, '#d8f2ff'); }
    if (dt && Math.random() < 5 * c * dt) io.puff(rand(-14, 14), rand(-4, 4), 1.8, 3, 0.8);
  },
  // 无人机的贴图（代码画的，两种渲染器共用；ent_drone_d00…07 到了就换成图）：16 个方向，旋翼停着 / 转着两帧。64×48 逻辑像素，落脚点在 (32, 30)
  _dr: {},
  droneCv(ang, spin, T) {
    const n = ((Math.round(ang / (Math.PI / 8)) % 16) + 16) % 16, fr = spin < 0.15 ? 0 : 1 + Math.floor(T * 24) % 2, key = n * 3 + fr;
    if (BX._dr[key]) return BX._dr[key];
    const c = document.createElement('canvas'), x = c.getContext('2d'), Z = 4, ca = Math.cos(n * Math.PI / 8), sa = Math.sin(n * Math.PI / 8);
    c.width = 64 * Z; c.height = 48 * Z; c._k = key; x.scale(Z, Z); x.lineCap = 'round'; x.lineJoin = 'round';
    const P = (f, r, z) => { const a = f * ca - r * sa, b = f * sa + r * ca; return [32 + a - b, 30 + (a + b) * 0.5 - z]; };   // f 朝前、r 朝右、z 高
    const line = (p, q, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(...p); x.lineTo(...q); x.stroke(); };
    const poly = (l, col) => { x.fillStyle = col; x.beginPath(); l.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); x.fill(); };
    const slab = (l, z0, z1, top, side) => {   // 一块棱柱：侧面挨个画，再盖上顶
      for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; poly([P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1)], side); }
      poly(l.map(a => P(a[0], a[1], z1)), top);
    };
    const arms = [[5.4, 5.4], [5.4, -5.4], [-5.4, 5.4], [-5.4, -5.4]].sort((a, b) => P(a[0], a[1], 0)[1] - P(b[0], b[1], 0)[1]);
    for (const r of [-2.6, 2.6]) { line(P(-3.6, r * 1.3, 0.4), P(3.6, r * 1.3, 0.4), 0.9, '#1d2126'); for (const f of [-2.2, 2.2]) line(P(f, r, 3), P(f, r * 1.3, 0.4), 0.7, '#2a3037'); }   // 起落橇
    for (const a of arms) { line(P(a[0] * 0.3, a[1] * 0.3, 4.2), P(a[0], a[1], 4.8), 1.7, '#23282d'); line(P(a[0] * 0.3, a[1] * 0.3, 4.7), P(a[0], a[1], 5.3), 0.8, '#6d7668'); }
    for (const r of [-2.9, 2.9]) { line(P(-1.8, r, 2.4), P(2.6, r, 2.4), 1.5, '#c9cdc6'); line(P(2.6, r, 2.4), P(3.3, r, 2.4), 1.2, '#d8552e'); }   // 两枚小弹
    slab([[5.4, -1], [5.4, 1], [2.6, 2.3], [-3.6, 2.1], [-4.8, 1.1], [-4.8, -1.1], [-3.6, -2.1], [2.6, -2.3]], 2.6, 5.6, '#79836f', '#3f463c');
    slab([[2.6, -1.1], [2.6, 1.1], [-2.6, 1.2], [-2.6, -1.2]], 5.6, 6.5, '#98a28c', '#59614f');
    line(P(5, -0.7, 4.6), P(5, 0.7, 4.6), 1, '#7df9ff'); line(P(-4.4, -0.6, 5.4), P(-4.4, 0.6, 5.4), 0.8, '#ff9a3d');   // 机头的镜头、机尾灯
    for (const a of arms) {
      const p = P(a[0], a[1], 6.4);
      line(P(a[0], a[1], 4.6), p, 1.7, '#2a3037');
      if (fr) {
        x.fillStyle = 'rgba(214,232,242,0.26)'; x.beginPath(); x.ellipse(p[0], p[1], 5.6, 2.8, 0, 0, 7); x.fill();
        x.strokeStyle = 'rgba(235,246,252,0.45)'; x.lineWidth = 0.4; x.stroke();
        const w = (fr - 1) * 1.57 + a[0]; x.strokeStyle = 'rgba(40,48,56,0.35)'; x.lineWidth = 0.9; x.beginPath(); x.moveTo(p[0] - Math.cos(w) * 5.2, p[1] - Math.sin(w) * 2.6); x.lineTo(p[0] + Math.cos(w) * 5.2, p[1] + Math.sin(w) * 2.6); x.stroke();
      } else { const w = 0.5 + a[0] * 0.13 + a[1] * 0.06; line([p[0] - Math.cos(w) * 5.2, p[1] - Math.sin(w) * 2.6], [p[0] + Math.cos(w) * 5.2, p[1] + Math.sin(w) * 2.6], 1, '#20262c'); }
      x.fillStyle = '#9aa39a'; x.beginPath(); x.arc(p[0], p[1], 0.8, 0, 7); x.fill();
    }
    return BX._dr[key] = c;
  },
  droneArt(ang) { const id = 'ent_drone_d0' + ((Math.round((ang + Math.PI / 4) / (Math.PI / 4)) % 8) + 8) % 8; return A.ready && A.fr[id] ? id : null; },
  // 每帧走一步：到点的去掉；炮弹飞到了，就在落点换成命中或水柱（两种渲染器的 drawFx 开头调用）
  step(dt) {
    const out = [];
    for (const f of G.fx) {
      if (f.type === 'drones') {   // 绕着敌人的那一段，轮流开火
        const e = World.get(f.eid), v = Math.min(1, dt * 6);
        if (e) { f.at.x += (e.x - f.at.x) * v; f.at.y += (e.y - f.at.y) * v; }   // 换了目标就飞过去，不会一下子跳过去
        f.life -= dt * (clamp(G.s.speed || 1, 1, 2) - 1);   // 倍速时飞得也快些，跟得上射击间隔
        const p = dt && Math.random() < dt * 9 ? BX.drone(f, Math.floor(Math.random() * f.n)) : null;
        if (p && p.shoot) { out.push({ type: 'shot', from: { x: p.x, y: p.y, z: p.z }, to: { x: f.at.x + rand(-0.5, 0.5), y: f.at.y + rand(-0.5, 0.5) }, life: 0.16, max: 0.16, color: '#9fe8ff', kind: 'rifle' }); }
      }
      if ((f.life -= dt) > 0) { out.push(f); continue; }
      if (f.type !== 'shot') continue;
      const x = f.to.x, y = f.to.y;
      if (f.miss) { out.push({ type: 'column', x, y, life: 0.75, max: 0.75, s: f.kind === 'bow' ? 0.45 : 0.85 + Math.random() * 0.4 }); continue; }
      if (f.kind !== 'bow' && f.kind !== 'rifle') out.push({ type: 'boom', x, y, life: 0.42, max: 0.42, small: true });
      out.push({ type: 'spark', x, y, life: 0.4, max: 0.4 });
      if (f.foe) BX.shake(f.pow);
    }
    G.fx = out;
  },

  // ------------------------------------------------------------ 开战、收场
  start(e, byEnemy) {
    sfx(byEnemy ? 'alarm' : 'horn');
    if (G.mode !== 'build') UI.tidy(true);   // 把海面让出来
    BX.focus(e);
  },
  // 打赢了：船慢慢沉下去；浮城从头到尾炸一遍，留下残骸
  sink(e) {
    sfx('explode', { x: e.x, y: e.y }); sfx('win', { delay: 0.9 });
    BX.rel = 3.2;
    if (e.kind === 'ship') {
      const ang = Math.atan2(e.vy, e.vx) || e.seed;
      if (!P2()) G.fx.push({ type: 'wreck', sub: e.sub, ang, x: e.x, y: e.y, life: 3.4, max: 3.4, side: Math.random() < 0.5 ? 1 : -1 });
      return;
    }
    if (e.kind === 'island') { for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28, d = e.r * 0.5, life = 0.5 + i * 0.2; G.fx.push({ type: 'boom', x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, life, max: 0.5, small: true }); } return; }
    const lay = (e.data.layout || []).slice().sort(() => Math.random() - 0.5).slice(0, 7);
    lay.forEach(([x, y], i) => { const life = 0.5 + i * 0.22; G.fx.push({ type: 'boom', x: e.x + x, y: e.y + y, life, max: 0.5, small: i % 3 !== 0 }); if (i % 2) sfx('hurt', { x: e.x + x, y: e.y + y, delay: i * 0.22, vol: 0.7 }); });
  },
  lost() { sfx('lose'); BX.shake(1); BX.rel = 1.5; },

  // ------------------------------------------------------------ 镜头
  // 开战：敌人不在画面里（或者被界面挡着）时，把镜头带到「我方最近的边和敌人」中间；打完再带回来。
  // 途中玩家自己动了镜头，就不再插手
  focus(e) {
    if (UI.inTitle || (window.Cut && Cut.on)) return;
    const p = R.P(e.x, e.y, 10);
    if (p.x > R.W * 0.24 && p.x < R.W * 0.76 && p.y > 130 && p.y < R.H - 140) return;
    const t = nearestTileWorld(e.x, e.y), c = baseCenter(), o = { bx: R.cam.offX, by: R.cam.offY };
    R.cam.follow = true;
    R.cam.offX = o.x = (t.x + e.x) / 2 - c.x; R.cam.offY = o.y = (t.y + e.y) / 2 - c.y;
    BX.cam = o; BX.rel = 0;
  },
  look(e) { const c = baseCenter(); R.cam.follow = true; R.cam.offX = e.x - c.x; R.cam.offY = e.y - c.y; BX.cam = null; },
  shake(v) { if (BX.quake) BX.sh = Math.min(1, Math.max(BX.sh, v)); },
  // 主循环画画面之前调一次：返回这一帧镜头要抖多少（世界坐标）
  frame(dt) {
    if (BX.cam && !G.s.battle) {   // 收场：等沉船演完，把镜头还回去
      BX.rel -= dt;
      if (R.cam.offX !== BX.cam.x || R.cam.offY !== BX.cam.y) BX.cam = null;
      else if (BX.rel <= 0) { R.cam.offX = BX.cam.bx; R.cam.offY = BX.cam.by; BX.cam = null; }
    }
    if ((BX._edgeT -= dt) <= 0) { BX._edgeT = 0.08; BX.edges(); }
    if (BX.sh < 0.01 || G.paused) { BX.sh = 0; return null; }
    const a = BX.sh * BX.sh * 7, t = performance.now() / 1000, sx = Math.sin(t * 71) * a, sy = Math.sin(t * 89 + 1) * a * 0.7, k = R.cam.zoom;
    BX.sh *= Math.exp(-dt * 6);
    const u = sx / (32 * k), v = sy / (16 * k);
    return { x: (u + v) / 2, y: (v - u) / 2 };
  },

  // ------------------------------------------------------------ 屏幕外的敌人：画面边上一个箭头，点它看过去
  edges() {
    const box = $('#edge'), hurt = $('#hurt'), s = G.s;
    if (!box) return;
    const list = [];
    if (!UI.inTitle && !G.launchT && !s.over) for (const e of s.world.entities) {
      const inBattle = War.has(e);
      if (!inBattle && !(e.hostile && e.warned && !e.leaving && !(e.calm > s.t))) continue;
      const p = R.P(e.x, e.y, 10), L = 74, R_ = R.W - 74, T = 104, B = R.H - 118;
      if (p.x > 20 && p.x < R.W - 20 && p.y > 60 && p.y < R.H - 90) continue;
      const cx = R.W / 2, cy = (T + B) / 2, dx = p.x - cx, dy = p.y - cy;
      const f = Math.min(dx ? (dx > 0 ? R_ - cx : L - cx) / dx : 1e9, dy ? (dy > 0 ? B - cy : T - cy) / dy : 1e9);
      let x = cx + dx * f, y = cy + dy * f;   // 不压在面板和雷达上
      const sr = $('#side').getBoundingClientRect(), lr = $('#left').getBoundingClientRect();
      if (x > R.W - 330 && y < 310) x = R.W - 330;
      if (x + 80 > sr.left && y > sr.top - 20 && y < sr.bottom + 20) x = sr.left - 84;
      if (x - 80 < lr.right && y > lr.top - 20 && y < lr.bottom + 20) x = lr.right + 84;
      list.push({ e, x, y, a: Math.atan2(dy, dx), d: Math.round(distToBase(e.x, e.y)) });
      if (list.length > 2) break;
    }
    while (box.children.length < list.length) { const b = document.createElement('button'); b.innerHTML = '<i></i><span></span>'; b.dataset.act = 'lookAt'; box.appendChild(b); }
    [...box.children].forEach((b, i) => {
      const q = list[i];
      b.style.display = q ? '' : 'none';
      if (!q) return;
      b.dataset.arg = q.e.id; b.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -50%)`;
      b.firstChild.style.transform = `rotate(${q.a}rad)`;
      const t = `${q.e.name} · ${q.d} 格`; if (b.lastChild.textContent !== t) b.lastChild.textContent = t;
    });
    if (hurt) hurt.classList.toggle('on', !!s.battle && s.base.hp < maxBaseHP() * 0.35);
  },

  // ------------------------------------------------------------ 受损的烟火
  // io 是渲染器的那组画法（和建筑运行动画用的是同一组），at(x, y, z) 把世界坐标换成它的原点
  scars(io, at, T, dt) {
    const s = G.s, e = s.battle && World.get(s.battle.eid);
    if (P2()) return;
    const fire = (x, y, bad) => {
      io.p = at(x, y, 6);
      const fl = 0.75 + 0.25 * Math.sin(T * 13 + x * 5);
      if (bad) { io.light(0, -4, 9 * fl, '#ff7a2a', 0.8 * fl); if (dt && Math.random() < 2.2 * dt) io.spark(rand(-4, 4), -4, '#ffa040', rand(-14, 14), rand(-44, -16), 0.5 + Math.random() * 0.4); }
      if (dt && Math.random() < (bad ? 7 : 4) * dt) io.puff(rand(-3, 3), -5, bad ? 5 : 4, 20 + Math.random() * 10, 2.6);
    };
    if (e && e.maxhp) {
      const r = e.hp / e.maxhp;
      if (r < 0.65) {
        const lay = e.kind === 'base' ? e.data.layout : [[0, 0], [0.5, 0.35]], n = r < 0.3 ? 3 : r < 0.45 ? 2 : 1;
        for (let i = 0; i < Math.min(n, lay.length); i++) { const t = lay[Math.floor(hash(e.id, i * 7 + 3) * lay.length)]; fire(e.x + t[0], e.y + t[1], r < 0.4); }
      }
    }
    const h = s.base.hp / maxBaseHP();
    if (h < 0.6 && (s.battle || h < 0.45)) {
      const ed = tileList().filter(q => q.edge), n = h < 0.3 ? 4 : h < 0.45 ? 3 : 2;
      if (e) { const lx = e.x - s.base.x, ly = e.y - s.base.y; ed.sort((a, b) => Math.hypot(a.x - lx, a.y - ly) - Math.hypot(b.x - lx, b.y - ly)); BX._scar = ed.slice(0, 12).map(q => q.k); }
      const keys = BX._scar || [];
      for (let i = 0; i < n && keys.length; i++) { const k = keys[(i * 3) % keys.length], j = k.indexOf(','); fire(s.base.x + +k.slice(0, j) + 0.5, s.base.y + +k.slice(j + 1) + 0.5, h < 0.4); }
    }
  },

  // 水柱的贴图（代码画的，两种渲染器共用）：下宽上窄、边上散开的一股白水。96×150，底边中点对着落点
  columnCv() {
    if (BX._col) return BX._col;
    const c = document.createElement('canvas'); c.width = 96; c.height = 150;
    const x = c.getContext('2d');
    for (let i = 0; i < 260; i++) {
      const u = hash(i, 71), w = (1 - u * 0.72) * 24 * (0.4 + hash(i, 72)), dx = (hash(i, 73) - 0.5) * 2 * w + Math.sin(u * 9) * 3, y = 146 - u * 138, r = (1 - u * 0.65) * (3 + hash(i, 74) * 7);
      const g = x.createRadialGradient(48 + dx, y, 0, 48 + dx, y, r);
      g.addColorStop(0, `rgba(255,255,255,${0.34 * (1 - u * 0.4)})`); g.addColorStop(1, 'rgba(226,244,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(48 + dx, y, r, 0, 7); x.fill();
    }
    for (let i = 0; i < 46; i++) { const u = hash(i, 81), a = (hash(i, 82) - 0.5) * 2; x.fillStyle = `rgba(255,255,255,${0.5 + hash(i, 83) * 0.4})`; x.beginPath(); x.arc(48 + a * (16 + u * 26), 140 - u * 128, 0.7 + hash(i, 84) * 1.3, 0, 7); x.fill(); }
    return BX._col = c;
  },
  // 水柱在第 t（0–1）刻的高度和透明度：猛地窜起来，再塌下去
  columnAt(t) { return { h: t < 0.22 ? Math.sqrt(t / 0.22) : Math.max(0.12, 1 - Math.pow((t - 0.22) / 0.78, 1.7)), a: t < 0.5 ? 1 : (1 - t) * 2 }; },
  // 沉船在第 t 刻：往下沉多少、歪多少、水面以下切掉的位置（逻辑像素，相对落脚点）
  wreckAt(f) { const t = 1 - f.life / f.max; return { t, sink: Math.pow(t, 1.35) * 52, tilt: f.side * Math.min(0.42, t * 0.55), clip: 52 * (1 - t) + 3, a: Math.min(1, (1 - t) * 3.2) }; },
};
