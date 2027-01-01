// 海洋崛起 —— 第一部的浮力块：木制的会沉，钢制的不会
//   s.base.tiles[格]：'w' 木制、'o' 快沉了的木制、's' 钢制、'n' 拼接来的旧钢板（算钢制）
//   s.base.sink[格] = 什么时候沉（s.t）。没有记的木块不会沉：开局那 4 块，免得沉到无路可退
'use strict';

window.Raft = {
  _t: 0, _n: null,

  // 扩建时现在铺的是哪种：玩家选过就按选的；没选过，有钢制的先用钢制的。选的那种用完了、另一种还有，就换过去
  mat() {
    const r = G.s.res, has = { s: r.floats >= 1, w: r.wfloats >= 1 };
    let m = G.tileMat || (has.s || !has.w ? 's' : 'w');
    if (!has[m] && has[m === 's' ? 'w' : 's']) m = G.tileMat = m === 's' ? 'w' : 's';
    return m;
  },
  life() { return (D.WOOD.days + Math.random() * D.WOOD.more) * D.DAY_SECONDS; },
  age(k) { G.s.base.sink[k] = G.s.t + Raft.life(); Raft._n = null; },
  // 刚铺下去不到一天：收回来还是好的
  fresh(k) { const t = G.s.base.sink && G.s.base.sink[k]; return !!t && t - G.s.t > (D.WOOD.days - 1) * D.DAY_SECONDS; },
  // 拿着钢制的点木块：就地换成钢制的，上面有建筑也能换
  swap(x, y) {
    const s = G.s, k = key(x, y);
    if (P2() || !isWood(s.base.tiles[k]) || Raft.mat() !== 's') return false;
    if (s.res.floats < 1) { toast('钢制浮力块用完了'); return false; }
    s.res.floats -= 1;
    s.base.tiles[k] = 's'; delete s.base.sink[k]; Raft._n = null;
    tilesChanged();
    sfx('tile', { x: s.base.x + x, y: s.base.y + y });
    UI.renderActions();
    return true;
  },
  // 快沉的（剩不到 3 天）：{ n 几块, days 最快几天, b 上面几座建筑, k 最快的那一格 }
  soon() {
    const s = G.s, tk = Math.floor(s.t / 20) + ':' + G.tileVer + ':' + G.buildVer;
    if (Raft._n && Raft._n.tk === tk) return Raft._n;
    const o = { tk, n: 0, days: 1e9, b: 0, k: null }, bs = new Set();
    for (const k in s.base.sink || {}) {
      const d = (s.base.sink[k] - s.t) / D.DAY_SECONDS;
      if (d > D.WOOD.warn[0]) continue;
      o.n++; if (G.occ.has(k)) bs.add(G.occ.get(k));
      if (d < o.days) { o.days = Math.max(0, d); o.k = k; }
    }
    o.b = bs.size;
    return Raft._n = o;
  },
  // 镜头挪到最快沉的那块，打开扩建
  go() {
    const o = Raft.soon();
    if (!o.k) return;
    const i = o.k.indexOf(','), x = +o.k.slice(0, i) + 0.5, y = +o.k.slice(i + 1) + 0.5, c = baseCenter();
    R.cam.follow = true; R.cam.offX = G.s.base.x + x - c.x; R.cam.offY = G.s.base.y + y - c.y;
    if (G.s.res.floats >= 1) { G.mode = 'expand'; G.moveId = null; G.tileMat = 's'; toast('点发亮的木块，换成钢制的；按住拖动可以连着换'); }
    else toast('没有钢制浮力块，先到造船厂生产');
    UI.renderActions();
  },
  tick(dt) {
    if ((Raft._t -= dt) > 0) return;
    Raft._t = 1;
    const s = G.s, B = s.base, day = D.DAY_SECONDS;
    let n3 = 0, n1 = 0, old = false;
    const gone = [];
    for (const k in B.sink) {
      if (!isWood(B.tiles[k])) { delete B.sink[k]; continue; }
      const left = B.sink[k] - s.t;
      if (left <= 0) { gone.push(k); continue; }
      if (left < D.WOOD.warn[0] * day) { n3++; if (B.tiles[k] === 'w') { B.tiles[k] = 'o'; old = true; } }
      if (left < D.WOOD.warn[1] * day) n1++;
    }
    if (old) tilesChanged();
    if (gone.length) Raft.sink(gone);
    if (n1 && s.t > (B.say1 || 0)) { B.say1 = s.t + day * 0.5; B.say3 = s.t + day; log(`⚠ ${n1} 块木制浮力块一天之内就要沉了，上面的设施会一起沉！快换成钢制的，或者把建筑搬走。`, 'bad'); sfx('warn'); }
    else if (n3 && s.t > (B.say3 || 0)) { B.say3 = s.t + day; log(`${n3} 块木制浮力块泡得发黑，三天之内会沉。用「扩建」拿钢制浮力块点它，就地换掉。`, 'warn'); }
  },
  // 沉下去：上面的建筑整座跟着沉，不退材料
  sink(keys) {
    const s = G.s, B = s.base, lost = new Map();
    for (const k of keys) {
      const id = G.occ.get(k), b = id && G.bmap.get(id), i = k.indexOf(','), x = +k.slice(0, i), y = +k.slice(i + 1);
      if (b) lost.set(b.id, b);
      delete B.tiles[k]; delete B.sink[k];
      if (G.fx.length < 60) G.fx.push({ type: 'column', x: B.x + x + 0.5, y: B.y + y + 0.5, life: 0.9, max: 0.9, s: 0.7 });
    }
    if (lost.size) B.buildings = B.buildings.filter(b => !lost.has(b.id));
    if (G.selected && lost.has(G.selected.id)) G.selected = null;
    if (G.moveId && lost.has(G.moveId)) { G.mode = null; G.moveId = null; }
    Raft._n = null;
    rebuildMaps(); War.hull();
    log(`${keys.length} 块木制浮力块沉没了${lost.size ? `，${[...lost.values()].map(b => D.BUILD[b.type].name).join('、')}跟着沉进了海里` : ''}。`, 'bad');
    sfx('demolish', baseCenter());
    if (window.UI) { UI.refreshSide(true); UI.renderBuild(true); UI.renderActions(); }
  },
  // 旧存档：木块从现在起算 15 天，离原点最近的 4 块不会沉；库存的浮力块，有造船厂的算钢制，没有的算木制
  old(s) {
    const B = s.base;
    B.sink = {};
    const l = Object.keys(B.tiles).filter(k => B.tiles[k] === 'w').map(k => { const i = k.indexOf(','); return { k, d: Math.hypot(+k.slice(0, i) + 0.5, +k.slice(i + 1) + 0.5) }; }).sort((a, b) => a.d - b.d);
    for (const q of l.slice(D.WOOD.keep)) B.sink[q.k] = s.t + Raft.life();
    if (!B.buildings.some(b => b.type === 'shipyard') && s.res.floats > 0) { s.res.wfloats = (s.res.wfloats || 0) + s.res.floats; s.res.floats = 0; s.seen.wfloats = true; }
    log(`规则更新：木制浮力块 15 天后会沉，上面的设施一起沉${l.length > D.WOOD.keep ? `（你有 ${l.length - D.WOOD.keep} 块，从今天起算）` : ''}；造船厂造的钢制浮力块不会沉，用「扩建」点木块就能换。占地超过 4 格的建筑以后只能建在钢制的上面，已经建好的不受影响。`, 'tip');
  },
};
