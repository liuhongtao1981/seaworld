// 海洋崛起 —— 通路：人只能走没有建筑的浮力块
//   通路网 = 空的浮力块（有地块、上面没建筑）按上下左右连成的最大一片。
//   建筑至少一边挨着通路网才算「有通路」，否则停工（仓库和住房的容量不受影响）。
//   主角和居民沿通路网走，不会穿过建筑。
'use strict';

window.Path = {
  DIRS: [[1, 0], [0, 1], [-1, 0], [0, -1]],

  // 通路网（建筑或地块变化后重算）
  net() {
    const base = G.s.base, ver = G.buildVer + ':' + G.tileVer;
    if (Path._n && Path._ver === ver && Path._ref === base) return Path._n;
    const free = new Map();
    for (const q of tileList()) if (!G.occ.has(q.k)) free.set(q.k, { x: q.x, y: q.y, k: q.k, q, c: -1 });
    const comps = [];
    for (const n of free.values()) {
      if (n.c >= 0) continue;
      const list = [n];
      n.c = comps.length;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        for (const [dx, dy] of Path.DIRS) { const m = free.get(key(a.x + dx, a.y + dy)); if (m && m.c < 0) { m.c = n.c; list.push(m); } }
      }
      comps.push(list);
    }
    let main = -1;
    comps.forEach((l, i) => { if (main < 0 || l.length > comps[main].length) main = i; });
    // 每座建筑的「门口」：挨着它的一块通路格。先找朝镜头的两边（右下、左下），人站在那儿看得见
    const door = new Map();
    for (const b of base.buildings) {
      const d = bdef(b), cand = [];
      for (let i = 0; i < d.w; i++) cand.push([b.x + i, b.y + d.h]);
      for (let j = 0; j < d.h; j++) cand.push([b.x + d.w, b.y + j]);
      for (let i = 0; i < d.w; i++) cand.push([b.x + i, b.y - 1]);
      for (let j = 0; j < d.h; j++) cand.push([b.x - 1, b.y + j]);
      for (const [x, y] of cand) { const n = free.get(key(x, y)); if (n && n.c === main) { door.set(b.id, n); break; } }
    }
    Path._ver = ver; Path._ref = base;
    return Path._n = { free, comps, main, list: main >= 0 ? comps[main] : [], door };
  },
  // 本地格 (x, y) 在不在通路网上
  on(x, y) { const net = Path.net(), n = net.free.get(key(x, y)); return !!n && n.c === net.main; },
  reach(b) { return Path.net().door.has(b.id); },
  door(b) { return Path.net().door.get(b.id) || null; },
  // 没有通路的建筑数量（装甲板不需要通路）
  blocked() { let n = 0; for (const b of G.s.base.buildings) if (!D.BUILD[b.type].armor && !Path.reach(b)) n++; return n; },

  // 从格 (ax, ay) 走到格 (bx, by) 的最短路：返回途经的格 [[x, y], …]（不含起点，含终点）；走不到返回 null
  route(ax, ay, bx, by) {
    const net = Path.net(), a = net.free.get(key(ax, ay)), b = net.free.get(key(bx, by));
    if (!a || !b || a.c !== b.c) return null;
    if (a === b) return [];
    const prev = new Map([[a.k, null]]), queue = [a];
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i];
      if (n === b) break;
      for (const [dx, dy] of Path.DIRS) { const m = net.free.get(key(n.x + dx, n.y + dy)); if (m && !prev.has(m.k)) { prev.set(m.k, n); queue.push(m); } }
    }
    const out = [];
    for (let n = b; n !== a; n = prev.get(n.k)) out.push([n.x, n.y]);
    return out.reverse();
  },
  // 离本地点 (lx, ly) 最近的通路格
  nearest(lx, ly) {
    let best = null, bd = 1e9;
    for (const n of Path.net().list) {
      const dx = Math.max(n.x - lx, 0, lx - n.x - 1), dy = Math.max(n.y - ly, 0, ly - n.y - 1), d = dx * dx + dy * dy + ((n.x + 0.5 - lx) ** 2 + (n.y + 0.5 - ly) ** 2) * 1e-3;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  },
  // 够得着本地点 (lx, ly) 的站位：最近的通路格里离它最近的一点
  reachSpot(lx, ly) {
    const n = Path.nearest(lx, ly);
    if (!n) return null;
    const px = clamp(lx, n.x + 0.18, n.x + 0.82), py = clamp(ly, n.y + 0.18, n.y + 0.82);
    return { x: n.x, y: n.y, px, py, dir: Path.dir(lx - px, ly - py) };
  },
  // 钓鱼的站位：通路网里挨着海的一格，站在靠海那一侧、面朝海面。优先朝镜头的两边（右下、左下）
  fishSpot(lx, ly) {
    let best = null, bs = 1e9;
    for (const n of Path.net().list) {
      const q = n.q;
      if (!q.edge) continue;
      const sc = Math.hypot(n.x + 0.5 - lx, n.y + 0.5 - ly) + (q.ex || q.ey ? 0 : 2.5);
      if (sc < bs) { bs = sc; best = n; }
    }
    if (!best) return null;
    const q = best.q, side = q.ex ? [1, 0, 'se'] : q.ey ? [0, 1, 'sw'] : q.by ? [0, -1, 'ne'] : [-1, 0, 'nw'];
    return { x: best.x, y: best.y, px: best.x + 0.5 + side[0] * 0.36, py: best.y + 0.5 + side[1] * 0.36, dir: side[2] };
  },
  // 本地方向 → 四向朝向（+x 是屏幕右下，+y 是屏幕左下）
  dir(dx, dy) { return (dx + dy >= 0 ? 's' : 'n') + (dx - dy >= 0 ? 'e' : 'w'); },
};
