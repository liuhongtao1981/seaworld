// 海洋崛起 —— 碰撞：任何物体都不能和主基地重叠（按实际的浮力块计算，不用外接矩形）
//   轻的（漂浮物、求救者、各种船、自己的捕鱼船和能源船）：被基地、海岛、其他浮台挡在外面，压到了就推出去，再沿着岸滑过去。
//   重的（海岛、其他浮台）：主基地被它们挡住，开不过去、转不过去、也不能朝它们扩建。来袭的浮台自己也绕着海岛走。
//   不参与：鱼群、采矿船（画在海岛和甲板下面）。
'use strict';

window.Hit = {
  // 海上实体的碰撞半径（格）。按贴图的大小定，不是按「重心」：半径太小时木筏和船的图会盖到甲板上，看着像从基地上漂过去
  R: { debris: 0.7, survivor: 1.0, ship: 1.7, hulk: 1.8 },
  BOAT: 0.9,                                     // 自己的捕鱼船 / 能源船
  SHORE: { ship: 2.5 }, BOAT_SHORE: 1.3,         // 离海岛、其他浮台要再远一点：船身长，按上面的半径船尾会搭到岸上
  ISLAND: 0.9,                                   // 没有轮廓数据的岛（程序化画面、旧图、第二部的小行星）：当成圆，半径 = e.r × 这个系数
  GAP: 0.12,                                     // 有轮廓的岛再往外留这么宽（格），甲板的侧边才不会蹭到岸上

  // 海岛在 ang 方向（弧度）伸出多远。轮廓是从岛图上量出来的（tools/build_assets.py 的 hulls），所以看见岸在哪，就停在哪
  islHull(e) {
    if (P2()) return null;
    const b = A.islBody(e), m = b && A.d.isl[b.name];
    const h = m && m.hull && m.hull[b.v] || null;
    if (!h || !b.flip) return h;
    return h.flip || (h.flip = h.map((_, i) => { const n = h.length, t = ((n / 4 - i) % n + n) % n, j = Math.floor(t), f = t - j; return h[j % n] * (1 - f) + h[(j + 1) % n] * f; }));   // 画面左右翻转 = 世界坐标 x、y 对调：角度 a → 90° − a
  },
  islR(e, ang, h) {
    if (h === undefined) h = Hit.islHull(e);
    if (!h) return e.r * Hit.ISLAND;
    const n = h.length, t = ((ang / (Math.PI * 2)) % 1 + 1) % 1 * n, i = Math.floor(t) % n, f = t - Math.floor(t);
    return e.r * (h[i] * (1 - f) + h[(i + 1) % n] * f) + Hit.GAP;
  },
  // 岛最远伸出多远：离得比这还远就不用细算
  islMax(e, h) {
    if (!h) return e.r * Hit.ISLAND;
    return e.r * (h.max || (h.max = Math.max(...h))) + Hit.GAP;
  },
  // 方块 [x0, x0+1]×[y0, y0+1]（以岛心为原点）伸进岛的轮廓多深：看离岛心最近的点、四个角、四条边的中点
  islBox(e, h, x0, y0) {
    if (!h) return e.r * Hit.ISLAND - Math.hypot(clamp(0, x0, x0 + 1), clamp(0, y0, y0 + 1));
    const nx = clamp(0, x0, x0 + 1), ny = clamp(0, y0, y0 + 1), nd = Math.hypot(nx, ny);
    if (nd >= Hit.islMax(e, h)) return 0;
    let m = Hit.islR(e, Math.atan2(ny, nx), h) - nd;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      if (i === 1 && j === 1) continue;
      const x = x0 + i / 2, y = y0 + j / 2, d = Hit.islR(e, Math.atan2(y, x), h) - Math.hypot(x, y);
      if (d > m) m = d;
    }
    return m;
  },

  heavy(e) { return e.kind === 'island' || e.kind === 'base'; },
  // 基地外接矩形对角线的一半：绕着基地转圈的船用它来定半径
  radius() { const b = baseBounds(); return Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2; },

  // 基地周围的水路（随地块变化重算）。从外接矩形外面一圈的水面往里灌水：
  //   esc  ：灌得到的水格子 → 往外走的下一格的中心（船陷在凹口、内港里时顺着它开出去）
  //   lake ：灌不到的水格子 = 被基地围死的内湖，当成实心，免得东西被推进去出不来
  field() {
    if (Hit._f && Hit._fVer === G.tileVer) return Hit._f;
    const tiles = G.s.base.tiles, b = baseBounds();
    const esc = new Map(), lake = new Set(), queue = [];
    for (let i = b.x0 - 1; i <= b.x1; i++) for (let j = b.y0 - 1; j <= b.y1; j++) {
      if (i < b.x0 || i >= b.x1 || j < b.y0 || j >= b.y1) { esc.set(key(i, j), null); queue.push([i, j]); }
    }
    for (let n = 0; n < queue.length; n++) {
      const [i, j] = queue[n];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = i + dx, y = j + dy, k = key(x, y);
        if (x < b.x0 || x >= b.x1 || y < b.y0 || y >= b.y1 || tiles[k] || esc.has(k)) continue;
        esc.set(k, [i + 0.5, j + 0.5]); queue.push([x, y]);
      }
    }
    for (let i = b.x0; i < b.x1; i++) for (let j = b.y0; j < b.y1; j++) { const k = key(i, j); if (!tiles[k] && !esc.has(k)) lake.add(k); }
    Hit._fVer = G.tileVer;
    return Hit._f = { esc, lake };
  },

  // 圆 (wx, wy, r) 压到基地时返回推到外面之后的位置，否则返回 null
  push(wx, wy, r) {
    if (distToBase(wx, wy) >= r) return null;
    const base = G.s.base, tiles = base.tiles, lake = Hit.field().lake;
    const solid = lake.size ? k => tiles[k] || lake.has(k) : k => tiles[k];
    let lx = wx - base.x, ly = wy - base.y, hit = false;
    for (let it = 0; it < 4; it++) {
      if (solid(key(Math.floor(lx), Math.floor(ly)))) {
        // 圆心被压在基地下面：挪到最近的一条外露边之外
        let bd = 1e9, nx = lx, ny = ly;
        const out = r + 0.01;
        for (const q of tileList()) {
          if (!q.edge) continue;
          const cx = clamp(lx, q.x, q.x + 1), cy = clamp(ly, q.y, q.y + 1);
          let d;
          if (q.ex && !lake.has(key(q.x + 1, q.y)) && (d = (q.x + 1 - lx) ** 2 + (cy - ly) ** 2) < bd) { bd = d; nx = q.x + 1 + out; ny = cy; }
          if (q.bx && !lake.has(key(q.x - 1, q.y)) && (d = (q.x - lx) ** 2 + (cy - ly) ** 2) < bd) { bd = d; nx = q.x - out; ny = cy; }
          if (q.ey && !lake.has(key(q.x, q.y + 1)) && (d = (cx - lx) ** 2 + (q.y + 1 - ly) ** 2) < bd) { bd = d; nx = cx; ny = q.y + 1 + out; }
          if (q.by && !lake.has(key(q.x, q.y - 1)) && (d = (cx - lx) ** 2 + (q.y - ly) ** 2) < bd) { bd = d; nx = cx; ny = q.y - out; }
        }
        if (bd === 1e9) break;
        lx = nx; ly = ny; hit = true;
        continue;
      }
      // 圆心在水面上：找压得最深的那块，沿着离开它的方向推出去
      let best = r, bx = 0, by = 0;
      for (let i = Math.floor(lx - r); i <= Math.floor(lx + r); i++) for (let j = Math.floor(ly - r); j <= Math.floor(ly + r); j++) {
        if (!solid(key(i, j))) continue;
        const dx = lx - clamp(lx, i, i + 1), dy = ly - clamp(ly, j, j + 1), d = Math.hypot(dx, dy);
        if (d < best) { best = d; bx = dx; by = dy; }
      }
      if (best >= r || best <= 0) break;
      const k = (r - best + 0.001) / best;
      lx += bx * k; ly += by * k; hit = true;
    }
    return hit ? { x: base.x + lx, y: base.y + ly } : null;
  },

  // 线段是否穿过矩形内部
  segBox(ax, ay, bx, by, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1;
    for (const [p, d, lo, hi] of [[ax, bx - ax, x0, x1], [ay, by - ay, y0, y1]]) {
      if (Math.abs(d) < 1e-9) { if (p <= lo || p >= hi) return false; continue; }
      let a = (lo - p) / d, b = (hi - p) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 >= t1) return false;
    }
    return true;
  },
  // 自己的船要从 (x, y) 开到 (tx, ty)：直线被基地挡住时返回一个绕行的中途点，不用绕返回 null。
  // 按基地的外接矩形绕（凹形基地会多绕一点路）；陷在凹口里时先顺着水路开出去。
  route(x, y, tx, ty) {
    const base = G.s.base, b = baseBounds(), m = Hit.BOAT - 0.05;
    const X0 = base.x + b.x0, Y0 = base.y + b.y0, X1 = base.x + b.x1, Y1 = base.y + b.y1;
    // 目标就在基地范围里（返航、鱼群游到基地底下）：直接开，被挡住就停在边上
    if (tx > X0 - m && tx < X1 + m && ty > Y0 - m && ty < Y1 + m) return null;
    if (x > X0 && x < X1 && y > Y0 && y < Y1) {
      const n = Hit.field().esc.get(key(Math.floor(x - base.x), Math.floor(y - base.y)));
      return n ? { x: base.x + n[0], y: base.y + n[1] } : null;
    }
    const w = Hit.BOAT + 0.4;
    // 刚出凹口、还贴在外接矩形边上：先往外开一点再绕
    if (x > X0 - m && x < X1 + m && y > Y0 - m && y < Y1 + m) return { x: x < X0 ? X0 - w : x > X1 ? X1 + w : x, y: y < Y0 ? Y0 - w : y > Y1 ? Y1 + w : y };
    if (!Hit.segBox(x, y, tx, ty, X0 - m, Y0 - m, X1 + m, Y1 + m)) return null;
    // 沿着四个角绕：先算每个角到目标还要走多远（看不见目标的角要再经过相邻的角）
    const cs = [[X0 - w, Y0 - w], [X1 + w, Y0 - w], [X1 + w, Y1 + w], [X0 - w, Y1 + w]];
    const blocked = (ax, ay, bx, by) => Hit.segBox(ax, ay, bx, by, X0 - m, Y0 - m, X1 + m, Y1 + m);
    const rest = cs.map(([cx, cy]) => blocked(cx, cy, tx, ty) ? 1e9 : Math.hypot(tx - cx, ty - cy));
    for (let n = 0; n < 3; n++) for (let i = 0; i < 4; i++) for (const j of [(i + 1) % 4, (i + 3) % 4]) {
      rest[i] = Math.min(rest[i], Math.hypot(cs[i][0] - cs[j][0], cs[i][1] - cs[j][1]) + rest[j]);
    }
    let best = null, bd = 1e9;
    for (let i = 0; i < 4; i++) {
      const [cx, cy] = cs[i], d0 = Math.hypot(cx - x, cy - y);
      if (d0 < 0.1 || blocked(x, y, cx, cy)) continue; // 已经到了这个角，或者这个角被基地挡着
      if (d0 + rest[i] < bd) { bd = d0 + rest[i]; best = { x: cx, y: cy }; }
    }
    return best;
  },

  // ---- 轻物体（圆 x, y, r）和重物
  // 圆心在岛的 ang 方向上时，离岛心至少要多远才不碰岸：轮廓上每个点都不能落进圆里
  shoreD(e, ang, r) {
    const h = Hit.islHull(e);
    let D = Hit.islR(e, ang, h) + r;
    if (!h) return D;
    for (let i = 0, n = h.length; i < n; i++) {
      const a = i / n * Math.PI * 2 - ang, c = Math.cos(a);
      if (c <= 0) continue;
      const R = e.r * h[i] + Hit.GAP, s = R * Math.sin(a);
      if (s > -r && s < r) D = Math.max(D, R * c + Math.sqrt(r * r - s * s));
    }
    return D;
  },
  // 圆压到重物 e 时返回推出去之后的位置，没碰到返回 null。
  // go = { x, y }：这一步想走的位移。正对着岸时顺着岸挪一点，才不会一直顶在那里；side：正中间时往哪边让
  pushOff(e, x, y, r, go, side) {
    let dx = x - e.x, dy = y - e.y, d = Math.hypot(dx, dy);
    if (e.kind === 'island') {
      if (d >= Hit.islMax(e, Hit.islHull(e)) + r) return null;
      let a = d > 0.01 ? Math.atan2(dy, dx) : (side || 1);
      let D = Hit.shoreD(e, a, r);
      if (d >= D) return null;
      if (go) {
        const t = go.y * Math.cos(a) - go.x * Math.sin(a), l = Math.hypot(go.x, go.y);
        a += (Math.abs(t) > l * 0.02 ? Math.sign(t) : side || 1) * Math.max(0, l * 0.6 - Math.abs(t)) / D;
        D = Hit.shoreD(e, a, r);
      }
      return { x: e.x + Math.cos(a) * (D + 0.001), y: e.y + Math.sin(a) * (D + 0.001) };
    }
    if (d >= Hit.ext(e) + r) return null;
    let hit = false;
    const lay = e.data.layout;
    for (let it = 0; it < 6; it++) {
      let best = r, bx = 0, by = 0, inn = null;
      for (const t of lay) {
        const ox = dx - clamp(dx, t[0] - 0.5, t[0] + 0.5), oy = dy - clamp(dy, t[1] - 0.5, t[1] + 0.5), q = Math.hypot(ox, oy);
        if (q === 0) { inn = t; break; }
        if (q < best) { best = q; bx = ox; by = oy; }
      }
      if (inn) {   // 圆心压在浮台上：挪到最近的一条外露边之外
        let bd = 1e9, nx = dx, ny = dy;
        for (const t of lay) for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (lay.some(q => q[0] === t[0] + sx && q[1] === t[1] + sy)) continue;
          const px = sx ? t[0] + sx * 0.5 : clamp(dx, t[0] - 0.5, t[0] + 0.5), py = sy ? t[1] + sy * 0.5 : clamp(dy, t[1] - 0.5, t[1] + 0.5);
          const q = Math.hypot(px - dx, py - dy);
          if (q < bd) { bd = q; nx = px + sx * (r + 0.01); ny = py + sy * (r + 0.01); }
        }
        dx = nx; dy = ny; hit = true;
        continue;
      }
      if (best >= r) break;
      const k = (r - best + 0.001) / best;
      dx += bx * k; dy += by * k; hit = true;
    }
    return hit ? { x: e.x + dx, y: e.y + dy } : null;
  },
  // 这个位置放得下半径 r 的东西吗（r2：对海岛、浮台用的半径，不给就是 r）
  clear(x, y, r, r2) {
    if (distToBase(x, y) < r - 0.02) return false;
    for (const e of G.s.world.entities) if (Hit.heavy(e) && Hit.pushOff(e, x, y, (r2 || r) - 0.02)) return false;
    return true;
  },
  // 把轻物体 o（有 x、y）挪到哪也不压着的地方；go 是它这一步的位移。返回挡住它的重物、true（主基地），没碰到返回 null
  settle(o, r, go, r2 = r) {
    const hv = G.s.world.entities.filter(Hit.heavy), side = (o.id || 0) % 2 ? 1 : -1;
    let hit = null, again = true;
    for (let it = 0; it < 4 && again; it++) {
      again = false;
      const p = Hit.push(o.x, o.y, r);
      if (p) { o.x = p.x; o.y = p.y; hit = hit || true; again = true; }
      for (const e of hv) {
        if (e === o) continue;
        const q = Hit.pushOff(e, o.x, o.y, r2, it ? null : go, side);
        if (q) { o.x = q.x; o.y = q.y; hit = e; again = true; }
      }
    }
    if (again && !Hit.clear(o.x, o.y, r, r2)) {   // 夹在基地和岸中间，两边推来推去：挪到最近的空水面
      for (let d = 0.2; d < 14; d += 0.2) for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2, x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d;
        if (Hit.clear(x, y, r, r2)) { o.x = x; o.y = y; return hit; }
      }
    }
    return hit;
  },

  // 把压在基地下面的轻物体全部推出去（旋转、扩建、拼接之后调用）
  eject() {
    const s = G.s;
    for (const e of s.world.entities) {
      const r = Hit.R[e.kind];
      if (!r) continue;
      Hit.settle(e, r, null, Hit.SHORE[e.kind]);
    }
    for (const sh of s.fleet) {
      if (sh.type === 'mine' || sh.x === undefined) continue;
      Hit.settle(sh, Hit.BOAT, null, Hit.BOAT_SHORE);
    }
  },

  // 浮台的地块离它中心最远多少格
  ext(e) {
    let m = 0;
    for (const t of e.data.layout) m = Math.max(m, Math.hypot(t[0], t[1]));
    return m + 0.75;
  },
  // 世界坐标里的一格 [x0,x1]×[y0,y1]（边长 1）压进重物 e 多深；0 = 没碰到
  boxDepth(e, x0, y0, x1, y1) {
    if (e.kind === 'island') return Math.max(0, Hit.islBox(e, Hit.islHull(e), x0 - e.x, y0 - e.y));
    let m = 0;
    for (const t of e.data.layout) {
      const ox = Math.min(x1, e.x + t[0] + 0.5) - Math.max(x0, e.x + t[0] - 0.5);
      const oy = Math.min(y1, e.y + t[1] + 0.5) - Math.max(y0, e.y + t[1] - 0.5);
      if (ox > 0 && oy > 0) m = Math.max(m, Math.min(ox, oy));
    }
    return m;
  },
  // 主基地压进重物 e（海岛 / 其他浮台）多深；0 = 没有重叠
  depth(e) {
    const base = G.s.base, tiles = base.tiles;
    let m = 0;
    if (e.kind === 'island') {
      const h = Hit.islHull(e), R = Hit.islMax(e, h);
      if (distToBase(e.x, e.y) >= R) return 0;
      const lx = e.x - base.x, ly = e.y - base.y;
      for (let i = Math.floor(lx - R); i <= Math.floor(lx + R); i++) for (let j = Math.floor(ly - R); j <= Math.floor(ly + R); j++) {
        if (!tiles[key(i, j)]) continue;
        const d = Hit.islBox(e, h, i - lx, j - ly);
        if (d > m) m = d;
      }
      return m;
    }
    if (distToBase(e.x, e.y) >= Hit.ext(e)) return 0;
    for (const t of e.data.layout) {
      const x0 = e.x + t[0] - 0.5 - base.x, y0 = e.y + t[1] - 0.5 - base.y;
      for (let i = Math.floor(x0); i <= Math.floor(x0 + 1); i++) for (let j = Math.floor(y0); j <= Math.floor(y0 + 1); j++) {
        if (!tiles[key(i, j)]) continue;
        const ox = Math.min(x0 + 1, i + 1) - Math.max(x0, i), oy = Math.min(y0 + 1, j + 1) - Math.max(y0, j);
        if (ox > 0 && oy > 0 && Math.min(ox, oy) > m) m = Math.min(ox, oy);
      }
    }
    return m;
  },
  // 主基地现在压着哪个重物（旋转之后用）
  heavyHit() {
    for (const e of G.s.world.entities) if (Hit.heavy(e) && Hit.depth(e) > 0.02) return e;
    return null;
  },
  // 基地从 (x0, y0) 挪到现在的位置后，是不是更深地压进了某个重物？返回那个重物。
  // 只看「变深」：已经重叠的旧存档不会被卡死，还能往外开；岛的轮廓有凹有凸，所以只要是在远离岛心，也一律放行。
  blockedBy(x0, y0) {
    const base = G.s.base;
    for (const e of G.s.world.entities) {
      if (!Hit.heavy(e)) continue;
      const after = Hit.depth(e);
      if (after <= 0) continue;
      const nx = base.x, ny = base.y;
      base.x = x0; base.y = y0;
      const before = Hit.depth(e);
      base.x = nx; base.y = ny;
      if (after <= before + 1e-6) continue;
      if (before > 0.02 && e.kind === 'island') {
        const c = baseCenter(), d1 = Math.hypot(c.x - e.x, c.y - e.y), d0 = Math.hypot(c.x - nx + x0 - e.x, c.y - ny + y0 - e.y);
        if (d1 > d0) continue;
      }
      return e;
    }
    return null;
  },
  // 在本地格 (x, y) 铺一块浮力块会不会压到重物？返回挡路的那个（skip：不算它，拼接时用）
  tileBlocked(x, y, skip) {
    const base = G.s.base, wx = base.x + x, wy = base.y + y;
    for (const e of G.s.world.entities) {
      if (e === skip || !Hit.heavy(e)) continue;
      if (Hit.boxDepth(e, wx, wy, wx + 1, wy + 1) > 0.02) return e;
    }
    return null;
  },
};
