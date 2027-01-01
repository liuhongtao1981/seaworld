// 海洋崛起 —— 第一部的航线：基地自己绕开海岛和浮台
//   s.base.nav = 目的地 { x, y, eid: 会动的目标 }，照旧由右键、雷达、侧栏按钮设定；这里只管怎么走过去。
//   找路：把基地按真实的形状放到一张方格上（一格 1 个浮力块），每个位置看压不压到岸，再用 A* 找最短的路，拉直成几段。
//   岛会随着走新刷出来，所以路上隔一会儿看一眼，挡住了就重新找。航线不存档，读档后现算。
//   第二部照旧走直线。
'use strict';

window.Route = {
  FAR: 80, PAD: 45,        // 一次最多找多远（更远的海上还没有东西，走近了再找）；往两边最多绕多宽
  NEAR: 1,                 // 开到岛、浮台边上还差几格就算靠上
  r: null,                 // 现在的航线：{ nav, pts: [[x, y]…] 基地中心依次经过的点, end: 'goal' 到得了 / 'part' 先走一段 / 'best' 到不了，只能到最近处, by: 被谁挡住 }
  _bn: 0, _bt: -99, _bx: 0, _by: 0,

  solids() { return World.ents().filter(Hit.heavy); },
  ext(e) { return e.kind === 'island' ? Hit.islMax(e, Hit.islHull(e)) : Hit.ext(e); },
  // 目的地是什么：岛、浮台、船开到边上就行（r ≥ 0，离它的中心多远算边）；一片海面要开到正中（r = −1）
  target(nav) {
    const m = nav.eid && World.get(nav.eid);
    if (m) return { x: nav.x, y: nav.y, r: m.r, e: m, follow: true };
    const e = World.ents().find(e => Hit.heavy(e) && Math.hypot(e.x - nav.x, e.y - nav.y) < e.r + 0.5);
    return e ? { x: e.x, y: e.y, r: Route.ext(e), e } : { x: nav.x, y: nav.y, r: -1 };
  },
  // 基地挪开 (ox, oy) 以后，离目的地还差多远
  gap(tg, ox, oy) {
    if (tg.r < 0) { const c = baseCenter(); return Math.hypot(tg.x - c.x - ox, tg.y - c.y - oy); }
    return Math.max(0, distToBase(tg.x - ox, tg.y - oy) - tg.r);
  },

  // ------------------------------------------------------------ 哪些位置放得下基地
  // 返回 at(a, b)：基地整个挪 a、b 格以后 0 = 宽敞，1 = 离岸不到 1 格，2 = 压到岸上了
  field() {
    const B = G.s.base, b = baseBounds(), w = b.x1 - b.x0, h = b.y1 - b.y0, T = new Uint8Array(w * h), obs = [];
    for (const q of tileList()) if (q.edge) T[q.x - b.x0 + (q.y - b.y0) * w] = 1;
    for (const e of Route.solids()) {
      // 岛周围的方格里，哪些格子一旦有浮力块就算压到（hard）、太近（soft）。格子的坐标是「基地本地格 + 挪动」
      const M = Route.ext(e) + 1.2, fx = e.x - B.x, fy = e.y - B.y, isl = e.kind === 'island', hull = isl && Hit.islHull(e), big = isl && Object.assign(Object.create(e), { r: e.r + 1 });
      const o = { q0: Math.floor(fx - M) - 1, q1: Math.ceil(fx + M), p0: Math.floor(fy - M) - 1, p1: Math.ceil(fy + M), hard: [], soft: [] };
      for (let q = o.q0; q <= o.q1; q++) for (let p = o.p0; p <= o.p1; p++) {
        const u = q - fx, v = p - fy;
        if ((isl ? Hit.islBox(e, hull, u, v) : Hit.boxDepth(e, B.x + q, B.y + p, B.x + q + 1, B.y + p + 1)) > 0.02) o.hard.push(q, p);
        else if ((isl ? Hit.islBox(big, hull, u, v) : Hit.boxDepth(e, B.x + q - 1, B.y + p - 1, B.x + q + 2, B.y + p + 2)) > 0.02) o.soft.push(q, p);
      }
      obs.push(o);
    }
    const memo = new Map(), on = (l, a, c) => {
      for (let i = 0; i < l.length; i += 2) { const x = l[i] - a - b.x0, y = l[i + 1] - c - b.y0; if (x >= 0 && x < w && y >= 0 && y < h && T[x + y * w]) return true; }
      return false;
    };
    return (a, c) => {
      const k = a * 4096 + c;
      let v = memo.get(k);
      if (v !== undefined) return v;
      v = 0;
      for (const o of obs) {
        if (o.q1 < a + b.x0 || o.q0 >= a + b.x1 || o.p1 < c + b.y0 || o.p0 >= c + b.y1) continue;
        if (on(o.hard, a, c)) { v = 2; break; }
        if (!v && on(o.soft, a, c)) v = 1;
      }
      memo.set(k, v);
      return v;
    };
  },
  // 从挪动 (a, b) 直着走到 (c, d)，路上最挤的地方是几级（见 field）
  worst(at, a, b, c, d) {
    const n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) * 2));
    let m = 0;
    for (let i = 1; i <= n && m < 2; i++) m = Math.max(m, at(Math.round(a + (c - a) * i / n), Math.round(b + (d - b) * i / n)));
    return m;
  },

  // ------------------------------------------------------------ 找路
  plan(nav) {
    const c = baseCenter(), full = Route.target(nav), dx = full.x - c.x, dy = full.y - c.y, D = Math.hypot(dx, dy), part = D > Route.FAR + 20;
    const tg = part ? { x: c.x + dx / D * Route.FAR, y: c.y + dy / D * Route.FAR, r: -1 } : full, tol = part ? 4 : tg.r < 0 ? 0.71 : Route.NEAR;
    const gx = tg.x - c.x, gy = tg.y - c.y, P = Route.PAD, x0 = Math.floor(Math.min(0, gx) - P), y0 = Math.floor(Math.min(0, gy) - P), W = Math.ceil(Math.max(0, gx) + P) - x0 + 1, H = Math.ceil(Math.max(0, gy) + P) - y0 + 1;
    const at = Route.field(), g = new Float32Array(W * H).fill(1e9), from = new Int32Array(W * H).fill(-1), shut = new Uint8Array(W * H), stuck = at(0, 0) === 2;
    const heap = [], put = (f, i) => { let n = heap.length; heap.push([f, i]); while (n) { const p = (n - 1) >> 1; if (heap[p][0] <= f) break; heap[n] = heap[p]; n = p; } heap[n] = [f, i]; };
    const take = () => { const top = heap[0], l = heap.pop(), m = heap.length; if (m) { let n = 0; for (;;) { let q = n * 2 + 1; if (q >= m) break; if (q + 1 < m && heap[q + 1][0] < heap[q][0]) q++; if (heap[q][0] >= l[0]) break; heap[n] = heap[q]; n = q; } heap[n] = l; } return top[1]; };
    const s0 = -x0 + -y0 * W, h0 = Route.gap(tg, 0, 0);
    let best = s0, bh = h0, goal = -1;
    g[s0] = 0; put(h0, s0);
    while (heap.length) {
      const i = take();
      if (shut[i]) continue;
      shut[i] = 1;
      const a = i % W + x0, b = Math.floor(i / W) + y0, h = Route.gap(tg, a, b);
      if (h < bh - 1e-6) { bh = h; best = i; }
      if (h <= tol) { goal = i; break; }
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        if (!u && !v) continue;
        const na = a + u, nb = b + v;
        if (na < x0 || nb < y0 || na >= x0 + W || nb >= y0 + H) continue;
        const j = na - x0 + (nb - y0) * W;
        if (shut[j]) continue;
        let lv = at(na, nb);
        if (u && v && lv < 2) lv = Math.max(lv, at(a, nb), at(na, b));
        if (lv === 2 && !(stuck && Math.max(Math.abs(na), Math.abs(nb)) < 8)) continue;   // 旧存档里本来就压在岸上的：允许先挪出来
        const q = g[i] + (u && v ? 1.4142 : 1) * (lv === 2 ? 20 : lv ? 3 : 1);
        if (q < g[j] - 1e-6) { g[j] = q; from[j] = i; put(q + Route.gap(tg, na, nb), j); }
      }
    }
    const end = goal >= 0 ? (part ? 'part' : 'goal') : 'best', R = Route.r = { nav, pts: [], end, tx: full.x, ty: full.y, ver: G.tileVer, t: G.s.t, by: '' };
    const l = [];
    for (let i = goal >= 0 ? goal : best; i >= 0; i = from[i]) l.push([i % W + x0, Math.floor(i / W) + y0]);
    l.reverse();
    // 拉直：能直着走、两边又宽敞的一段并成一条线
    for (let i = 0; i < l.length - 1;) {
      let j = i + 1;
      for (let n = l.length - 1; n > i + 1; n--) if (Route.worst(at, l[i][0], l[i][1], l[n][0], l[n][1]) === 0) { j = n; break; }
      R.pts.push([c.x + l[j][0], c.y + l[j][1]]);
      i = j;
    }
    if (end === 'goal' && tg.r < 0) { if (R.pts.length) R.pts[R.pts.length - 1] = [tg.x, tg.y]; else R.pts.push([tg.x, tg.y]); }
    if (end === 'best') {
      const p = l[l.length - 1];
      R.by = Route.solids().filter(e => e !== full.e).map(e => ({ e, d: distToBase(e.x - p[0], e.y - p[1]) - e.r })).filter(q => q.d < 6).sort((p, q) => p.d - q.d).slice(0, 2).map(q => q.e.name).join('、');
      if (bh > h0 - 1) R.pts.length = 0;
    }
    return R;
  },
  // 剩下的路还通不通（只看前面 30 格）
  open() {
    const R = Route.r, c = baseCenter(), at = Route.field();
    let a = 0, b = 0, left = 30;
    if (at(0, 0) === 2) return true;
    for (const [x, y] of R.pts) {
      const p = x - c.x, q = y - c.y;
      if (Route.worst(at, a, b, p, q) === 2) return false;
      if ((left -= Math.hypot(p - a, q - b)) < 0) break;
      a = p; b = q;
    }
    return true;
  },
  get() {
    const nav = G.s.base.nav, R = Route.r;
    if (!nav) return Route.r = null;
    if (!R || R.nav !== nav || R.ver !== G.tileVer || Math.hypot(nav.x - R.tx, nav.y - R.ty) > (nav.eid ? 2 : 6)) return Route.plan(nav);
    return R;
  },

  // ------------------------------------------------------------ 每一步往哪开
  // 返回 { x, y: 方向, d: 离下一个拐点多远 }；到了、到不了就清掉 nav，返回 null
  next() {
    const B = G.s.base, nav = B.nav, c = baseCenter(), tg = Route.target(nav), t = G.s.t;
    if (Route.gap(tg, 0, 0) <= (tg.r < 0 ? 0.6 : Route.NEAR + 0.3)) {
      if (!tg.follow) Route.stop(tg.e ? `基地靠上了${tg.e.name}，已停船。` : '已抵达目的地。', 'info');   // 会动的：贴着它停住，它走远了再跟
      return null;
    }
    let R = Route.get();
    if (t - R.t > 1.5) { R.t = t; if (!Route.open()) R = Route.plan(nav); }
    for (let n = 0; n < 2; n++) {
      while (R.pts.length && Math.hypot(R.pts[0][0] - c.x, R.pts[0][1] - c.y) < 0.35) R.pts.shift();
      if (R.pts.length && !(R.end === 'part' && R.pts.length === 1 && Math.hypot(R.pts[0][0] - c.x, R.pts[0][1] - c.y) < 12)) break;
      if (R.end === 'best') { Route.stop(`去不了那里：${R.by ? `水路被${R.by}堵住了` : '找不到过得去的水路'}，基地停在离它最近的地方。转个方向（Q）或者换条路再试。`, 'warn'); return null; }
      if (R.end === 'goal' && tg.follow) { Route.r = null; return null; }   // 船动了一点：下一步重新找
      if (R.end === 'goal') { Route.stop(tg.e ? `基地靠上了${tg.e.name}，已停船。` : '已抵达目的地。', 'info'); return null; }
      R = Route.plan(nav);
    }
    if (!R.pts.length) return null;
    if (R.end === 'best' && !nav.told) { nav.told = 1; log(`去那里的水路${R.by ? `被${R.by}` : ''}堵住了，先开到最近的地方。`, 'warn'); }
    const dx = R.pts[0][0] - c.x, dy = R.pts[0][1] - c.y, d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, d };
  },
  stop(msg, type) { G.s.base.nav = null; Route.r = null; Route._bn = 0; log(msg, type); if (window.UI) UI.renderActions(); },
  // 走着走着被顶住了：重新找路；原地顶了好几次还是不行，就停船
  bump(hit) {
    const c = baseCenter(), t = G.s.t;
    if (t - Route._bt < 1) return;
    if (Math.hypot(c.x - Route._bx, c.y - Route._by) > 3) Route._bn = 0;
    Route._bt = t; Route._bx = c.x; Route._by = c.y;
    if (++Route._bn > 5) Route.stop(`基地靠上了${hit.name}，已停船。`, 'info');
    else Route.plan(G.s.base.nav);
  },
  // 贴着岸滑：这一步 (vx, vy) 被 hit 挡住了，往旁边偏着走，走得慢一点。turn = true 时连正对着顶住也往旁边让
  slide(x0, y0, vx, vy, hit, turn) {
    const B = G.s.base, c = baseCenter(), cr = vx * (hit.y - c.y) - vy * (hit.x - c.x), l = Math.hypot(vx, vy);
    if (!G.slide || Math.abs(cr) > l) G.slide = cr > 0 ? -1 : 1;   // 岛在左边就往右让；差不多正对着时别来回变
    for (const a of turn ? [0.2, 0.45, 0.8, 1.15, 1.4, 1.5708] : [0.2, 0.45, 0.8, 1.15, 1.4]) for (const sg of [G.slide, -G.slide]) {
      const k = Math.max(0.7, Math.cos(a)), ca = Math.cos(a * sg) * k, sa = Math.sin(a * sg) * k;
      B.x = x0 + vx * ca - vy * sa; B.y = y0 + vx * sa + vy * ca;
      if (!Hit.blockedBy(x0, y0)) return true;
    }
    B.x = x0; B.y = y0;
    return false;
  },
  // 画航线用：从基地中心开始的一串点；bad = 到不了。第二部是一条直线
  line() {
    const nav = G.s.base.nav, c = baseCenter();
    if (!nav) return null;
    const R = P2() ? null : Route.get();
    if (!R) return { pts: [[c.x, c.y], [nav.x, nav.y]], x: nav.x, y: nav.y, bad: false };
    const pts = [[c.x, c.y], ...R.pts], e = pts[pts.length - 1], bad = R.end === 'best';
    if (!bad) pts.push([nav.x, nav.y]);   // 更远的还没找的路、靠岸后离岛心的那一截：直接连到目标上
    return { pts, x: bad ? e[0] : nav.x, y: bad ? e[1] : nav.y, bad };
  },
};
