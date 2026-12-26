// 海洋崛起 —— 谁挡着谁：甲板上的东西按什么顺序画（两种渲染器共用）
//
// 只按「最靠前的那个角」给每座建筑一个数、照着排，占地大小不同的建筑挨在一起就会排错：
// 2×2 的高楼右前方放一座 1×1 的小屋，小屋的数反而更小，先画，结果被高楼盖住。
// 所以这里两两比较占地：A 整个在 B 的后面（x 或 y 方向上不超过 B 的边），而且在屏幕上左右有重叠，A 就必须先画。
// 占地互不重叠的矩形，这样的先后关系不会绕成圈，一定排得出来。没有遮挡关系的，照旧按远近（k）排。
'use strict';

window.Depth = {
  _ver: null, _pre: null,

  // 建筑的占地（基地本地坐标）
  box(b) { const d = bdef(b); return { o: b, x0: b.x, y0: b.y, x1: b.x + d.w, y1: b.y + d.h, k: b.x + d.w + b.y + d.h - 0.5 }; },
  // 建筑之间的先后：只在布局变了的时候算一次。每座建筑的 pre = 必须先画的那些
  boxes() {
    const s = G.s;
    if (Depth._pre && Depth._ver === G.buildVer && Depth._s === s) return Depth._pre;
    const l = s.base.buildings.map(Depth.box);
    for (const B of l) {
      B.pre = [];
      for (const A of l) {
        if (A === B || A.x0 - A.y1 >= B.x1 - B.y0 || A.x1 - A.y0 <= B.x0 - B.y1) continue;   // 屏幕上左右错开，互相挡不着
        if (A.x1 <= B.x0 || A.y1 <= B.y0) B.pre.push(A);
      }
    }
    Depth._ver = G.buildVer; Depth._s = s;
    return Depth._pre = l;
  },

  // 算出这一帧的顺序，返回一个函数：给它对象（建筑、小物件、人、船、海上的东西），得到它排第几。
  // 会动的东西当成一个点；hw = 图有多宽（屏幕左右方向，格），和建筑左右错开超过这个宽度就不用比
  frame(hero) {
    const s = G.s, bx = s.base.x, by = s.base.y, bs = Depth.boxes(), all = [];
    const bb = baseBounds();
    for (const B of bs) { B.dyn = null; B.n = -1; all.push(B); }
    const pt = (o, x, y, k, hw) => {   // x、y 是基地本地坐标
      const P = { o, k, pre: null, n: -1 };
      all.push(P);
      if (x < bb.x0 - 9 || x > bb.x1 + 9 || y < bb.y0 - 9 || y > bb.y1 + 9) return;   // 离基地远，和建筑不沾边
      const u = x - y;
      for (const B of bs) {
        if (u + hw <= B.x0 - B.y1 || u - hw >= B.x1 - B.y0) continue;
        const front = x >= B.x1 || y >= B.y1, back = x <= B.x0 || y <= B.y0;
        if (front === back) continue;
        if (front) (P.pre || (P.pre = [])).push(B); else (B.dyn || (B.dyn = [])).push(P);
      }
    };
    for (const q of tileList()) if (q.prop && !G.occ.has(q.k)) pt(q, q.x + 0.5, q.y + 0.5, q.x + q.y + 1.2, 0.5);
    for (const e of s.world.entities) {
      if (e.kind === 'school') continue;
      const big = e.kind === 'island' || e.kind === 'base', x = e.x - bx, y = e.y - by;
      pt(e, x, y, x + y + (big ? 0 : 0.5), big ? e.r * 1.4 : 1);
    }
    for (const sh of s.fleet) if (sh.type !== 'mine' && sh.x !== undefined) pt(sh, sh.x - bx, sh.y - by, sh.x + sh.y - bx - by, 1);
    for (const w of C2.walkers) if (!w.asleep) pt(w, w.x, w.y, w.x + w.y, 0.3);
    if (hero) pt('hero', hero.x - bx, hero.y - by, hero.x + hero.y - bx - by, 0.3);

    // 从远到近一个个放；放之前先把必须在它前头的放好
    all.sort((a, b) => a.k - b.k);
    const rank = new Map();
    let n = 0;
    const put = N => {
      if (N.n >= 0) return;
      N.n = 0;
      if (N.pre) for (const p of N.pre) put(p);
      if (N.dyn) for (const p of N.dyn) put(p);
      rank.set(N.o, n++);
    };
    for (const N of all) put(N);
    return o => { const r = rank.get(o); return r === undefined ? n : r; };
  },
  // 只要建筑的顺序（升空画面用）
  buildings() { const r = Depth.frame(null); return G.s.base.buildings.slice().sort((a, b) => r(a) - r(b)); },
};
