// 海洋崛起 —— 基地的"落地感"：水线泡沫与水下船体、甲板磨损与包边、建筑墙根的接触暗影
// 全部由代码生成，不需要新素材。挂在 Canvas2D 画师 C2 上，两种渲染器共用：
// Canvas2D 直接画这里生成的画布，PixiJS 把它们当贴图用（甲板细节则跟着甲板一起烘焙）。
'use strict';

Object.assign(C2, {
  // 把一张硬边的图在小范围内错位叠画多次，边缘就柔和了（不用 ctx.filter，Safari 也能跑）
  // ox/oy 整体偏移，rx/ry 模糊半径（都是画布像素），peak 是完全重叠处的不透明度
  softStamp(dst, src, ox, oy, rx, ry, n, peak) {
    dst.save(); dst.setTransform(1, 0, 0, 1, 0, 0);
    dst.globalAlpha = 1 - Math.pow(1 - peak, 1 / n);
    for (let i = 0; i < n; i++) {
      const t = i * 2.39996, r = Math.sqrt((i + 0.5) / n);
      dst.drawImage(src, ox + Math.cos(t) * r * rx, oy + Math.sin(t) * r * ry);
    }
    dst.restore();
  },

  // ------------------------------------------------------------ 甲板只重画一小块
  // 甲板是整张烘焙好的。铺一块、拆一块、放一座建筑只影响旁边几格，不用整张重来（大基地整张画一遍要一两百毫秒，连着铺会一顿一顿的）。
  // 做法：记住上次烘焙时的地块和建筑，和现在比，找出变了的格子；在旧画布上圈出那一小块，擦掉重画。

  // 现在的地块和建筑，留着下次比
  deckSnap(withB) {
    const m = new Map();
    if (withB) for (const b of G.s.base.buildings) { const d = bdef(b); m.set(b.id, [b.x, b.y, b.x + d.w, b.y + d.h, b.type + (b.rot ? 1 : 0) + (b.build > 0 ? 'b' : '')].join()); }
    return { t: Object.assign({}, G.s.base.tiles), b: m };
  },
  // 比出变了的范围：[[x0, y0, x1, y1]…]（格，已经往外扩一格）；变得太多返回 null = 整张重画。removed = 有地块被拿掉
  deckDiff(old, now) {
    const out = [], add = (x0, y0, x1, y1) => out.push([x0 - 1, y0 - 1, x1 + 1, y1 + 1]);
    const cell = k => { const i = k.indexOf(','), x = +k.slice(0, i), y = +k.slice(i + 1); add(x, y, x + 1, y + 1); };
    out.removed = false;
    for (const k in now.t) if (old.t[k] !== now.t[k]) { cell(k); if (out.length > 24) return null; }
    for (const k in old.t) if (!(k in now.t)) { cell(k); out.removed = true; if (out.length > 24) return null; }
    const foot = v => { const q = v.split(','); add(+q[0], +q[1], +q[2], +q[3]); };
    for (const [id, v] of now.b) { const o = old.b.get(id); if (o !== v) { foot(v); if (o) foot(o); } }
    for (const [id, v] of old.b) if (!now.b.has(id)) foot(v);
    return out.length > 24 ? null : out;
  },
  // 在 C2.ctx（画布范围 b、倍率 Z）上重画格子范围 c 那一块；draw 照常画整块甲板，这里只给它看得见的那几格
  // 返回重画的矩形 [x, y, w, h]（画布像素）
  deckRegion(b, Z, c, draw) {
    const ctx = C2.ctx, W = ctx.canvas.width, H = ctx.canvas.height, full = tileList();
    const x0 = clamp(Math.floor(((c[0] - c[3]) * 32 - 6 - b.ix0) * Z), 0, W), x1 = clamp(Math.ceil(((c[2] - c[1]) * 32 + 6 - b.ix0) * Z), 0, W);
    const y0 = clamp(Math.floor(((c[0] + c[1]) * 16 - 6 - b.iy0) * Z), 0, H), y1 = clamp(Math.ceil(((c[2] + c[3]) * 16 + 26 - b.iy0) * Z), 0, H);
    if (x1 <= x0 || y1 <= y0) return null;
    const M = 10, ix0 = x0 / Z + b.ix0 - M, ix1 = x1 / Z + b.ix0 + M, iy0 = y0 / Z + b.iy0 - M, iy1 = y1 / Z + b.iy0 + M;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip(); ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    G._tl = full.filter(q => { const x = (q.x - q.y) * 32, y = (q.x + q.y) * 16; return x + 32 > ix0 && x - 32 < ix1 && y + 52 > iy0 && y < iy1; });
    C2._tp = null; C2._only = [x0, y0, x1, y1];
    try { draw(); } finally { G._tl = full; C2._tp = null; C2._only = null; ctx.restore(); }
    return [x0, y0, x1 - x0, y1 - y0];
  },
  // 画布不够大了：往外扩（多留 96 逻辑像素，免得每铺一块扩一次），旧画面按整像素挪过去。返回 { cv, box }；放得下就原样返回
  deckGrow(cv, box, want, Z) {
    const PADDING = 96, n = v => (v > 1e-6 ? Math.ceil((v + PADDING) * Z) : 0);
    const l = n(box.ix0 - want.ix0), t = n(box.iy0 - want.iy0), r = n(want.ix1 - (box.ix0 + cv.width / Z)), d = n(want.iy1 - (box.iy0 + cv.height / Z));
    if (!l && !t && !r && !d) return { cv, box };
    const c = document.createElement('canvas'); c.width = cv.width + l + r; c.height = cv.height + t + d;
    c.getContext('2d').drawImage(cv, l, t);
    return { cv: c, box: { ix0: box.ix0 - l / Z, iy0: box.iy0 - t / Z, ix1: box.ix1 + r / Z, iy1: box.iy1 + d / Z } };
  },

  // ------------------------------------------------------------ 水线：水下船体、海面上的暗影、三圈泡沫
  // 泡沫：沿露在外面的边撒一团团白沫，由近到远三圈，运行时轮流亮起来，看着像一波波往外推。
  // 返回三圈各自的 [u, v, 半径, 不透明度, ...]（u/v 是相对基地原点的格坐标，半径是等距像素）
  foamBlobs() {
    if (C2._fb && C2._fb.ver === G.tileVer) return C2._fb;
    const DIST = [0.06, 0.25, 0.48], NUM = [7, 5, 4], RAD = [3.8, 4.4, 4], SKIP = [0.04, 0.3, 0.52], ALPHA = [0.66, 0.5, 0.42];
    const rings = [[], [], []];
    for (let j = 0; j < 3; j++) {
      const out = rings[j];
      const blob = (u, v, seed) => {
        if (hash(seed * 7 + j * 131, seed * 13 + 5) < SKIP[j]) return;
        out.push(u, v, RAD[j] * (0.55 + 0.9 * hash(seed * 3 + 1, j * 17 + 3)), ALPHA[j] * (0.55 + 0.45 * hash(seed, j * 29 + 11)));
      };
      // 一条边：从 (u0,v0) 到 (u1,v1)，朝 (nu,nv) 那一侧是海
      const edge = (u0, v0, u1, v1, nu, nv, seed) => {
        for (let i = 0; i < NUM[j]; i++) {
          const s2 = seed * 9 + i, t = (i + 0.2 + 0.6 * hash(s2, 3)) / NUM[j], o = DIST[j] + (hash(s2, 7) - 0.5) * 0.12;
          blob(u0 + (u1 - u0) * t + nu * o, v0 + (v1 - v0) * t + nv * o, s2);
        }
      };
      for (const q of tileList()) {
        if (!q.edge) continue;
        const sd = (q.x * 73 + q.y * 151) | 0;
        if (q.ey) edge(q.x, q.y + 1, q.x + 1, q.y + 1, 0, 1, sd + 1);
        if (q.ex) edge(q.x + 1, q.y, q.x + 1, q.y + 1, 1, 0, sd + 2);
        if (q.by) edge(q.x, q.y, q.x + 1, q.y, 0, -1, sd + 3);
        if (q.bx) edge(q.x, q.y, q.x, q.y + 1, -1, 0, sd + 4);
        // 凸出来的角：两条边的泡沫之间补一团，不然外圈会缺一块
        const o = DIST[j] * 0.75;
        if (q.ex && q.ey) blob(q.x + 1 + o, q.y + 1 + o, sd + 5);
        if (q.ex && q.by) blob(q.x + 1 + o, q.y - o, sd + 6);
        if (q.bx && q.ey) blob(q.x - o, q.y + 1 + o, sd + 7);
        if (q.bx && q.by) blob(q.x - o, q.y - o, sd + 8);
      }
    }
    return C2._fb = { ver: G.tileVer, rings };
  },
  // PixiJS 用：画成柔和的贴图。hull = 船体暗影 + 贴身那圈泡沫（不动），foam = 外面两圈（轮流亮起）。
  // 返回 { box, w, h, hull, foam[2] }：画布按基地原点对齐，box 是等距像素（镜头 1 倍）下的范围
  underLayers() {
    if (C2._ul && C2._ul.ver === G.tileVer) return C2._ul;
    const g = C2.underSteps(); let r;
    while (!(r = g.next()).done);
    return C2._ul = r.value;
  },
  // 同一件事分几步做（每次 next() 一步），铺完地块以后每帧做一步，不会卡一下
  *underSteps() {
    const bb = baseBounds(), list = tileList();
    const box = { ix0: (bb.x0 - bb.y1) * 32 - 72, ix1: (bb.x1 - bb.y0) * 32 + 72, iy0: (bb.x0 + bb.y0) * 16 - 40, iy1: (bb.x1 + bb.y1) * 16 + 84 };
    const bw = box.ix1 - box.ix0, bh = box.iy1 - box.iy0;
    const S = Math.min(1, 1536 / bw, 1536 / bh);   // 基地很大时降分辨率，这些层本来就是柔的
    const mk = () => {
      const c = document.createElement('canvas'); c.width = Math.max(2, Math.ceil(bw * S)); c.height = Math.max(2, Math.ceil(bh * S));
      const x = c.getContext('2d'); x.setTransform(S, 0, 0, S, -box.ix0 * S, -box.iy0 * S);
      return [c, x];
    };
    const dia = (x, q, grow) => {
      const ax = (q.x - q.y) * 32, ay = (q.x + q.y) * 16 + 16, w = 32 + grow * 2, h = 16 + grow;
      x.moveTo(ax, ay - h); x.lineTo(ax + w, ay); x.lineTo(ax, ay + h); x.lineTo(ax - w, ay); x.closePath();
    };
    const mask = col => { const [c, x] = mk(); x.fillStyle = col; x.beginPath(); for (const q of list) dia(x, q, 0.6); x.fill(); return c; };

    // 船体：一块大而柔的暗影压在海面上，再加一截沉在水下、越深越淡的船身
    const [hull, hx] = mk();
    C2.softStamp(hx, mask('#03122a'), 7 * S, 15 * S, 15 * S, 10 * S, 18, 0.4);
    yield;
    const deep = mask('#0a3550');
    hx.save(); hx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 7; i++) { hx.globalAlpha = 0.34 * (1 - i / 7); hx.drawImage(deep, 0, (9 + i * 3.5) * S); }
    hx.restore();

    const fb = C2.foamBlobs().rings, foam = [];
    for (let j = 0; j < 3; j++) {
      yield;
      const [raw, x] = mk(), r = fb[j];
      x.fillStyle = '#fff';
      for (let i = 0; i < r.length; i += 4) { x.globalAlpha = r[i + 3]; x.beginPath(); x.ellipse((r[i] - r[i + 1]) * 32, (r[i] + r[i + 1]) * 16 + 8, r[i + 2], r[i + 2] * 0.5, 0, 0, 7); x.fill(); }
      if (j === 0) { // 贴着船身的一道细水线
        x.globalAlpha = 0.5; x.strokeStyle = '#fff'; x.lineWidth = 1.6; x.lineCap = 'round'; x.beginPath();
        for (const q of list) {
          const ax = (q.x - q.y) * 32, ay = (q.x + q.y) * 16 + 9;
          if (q.ey) { x.moveTo(ax - 32, ay + 16); x.lineTo(ax, ay + 32); }
          if (q.ex) { x.moveTo(ax, ay + 32); x.lineTo(ax + 32, ay + 16); }
        }
        x.stroke();
      }
      const [soft, sx] = mk();
      C2.softStamp(sx, raw, 0, 0, 1.7 * S, 1 * S, 8, 0.94);
      if (j) foam.push(soft);
      else { hx.save(); hx.setTransform(1, 0, 0, 1, 0, 0); hx.globalAlpha = 0.9; hx.drawImage(soft, 0, 0); hx.restore(); }   // 贴身那圈并进船体层，少叠一张整幅的贴图
    }
    return { ver: G.tileVer, box, w: bw, h: bh, hull, foam };
  },
  // Canvas2D 用：同样的东西画成矢量路径（没有显卡时，整张半透明贴图盖上去太慢）。
  // 只取露在外面的前沿那一圈地块，里面的反正被甲板挡住。
  underPaths() {
    const k = C2.cam.zoom, ver = G.tileVer + ':' + k;
    if (C2._up && C2._up.ver === ver) return C2._up;
    const hw = 32 * k, hh = 16 * k, front = new Path2D(), line = new Path2D(), foam = [];
    for (const q of tileList()) {
      if (!q.ex && !q.ey) continue;
      const ax = (q.x - q.y) * hw, ay = (q.x + q.y) * hh;
      front.moveTo(ax, ay); front.lineTo(ax + hw, ay + hh); front.lineTo(ax, ay + hh * 2); front.lineTo(ax - hw, ay + hh); front.closePath();
      if (q.ey) { line.moveTo(ax - hw, ay + hh); line.lineTo(ax, ay + hh * 2); }
      if (q.ex) { line.moveTo(ax, ay + hh * 2); line.lineTo(ax + hw, ay + hh); }
    }
    for (const r of C2.foamBlobs().rings) {
      const p = new Path2D();
      for (let i = 0; i < r.length; i += 4) { const x = (r[i] - r[i + 1]) * hw, y = (r[i] + r[i + 1]) * hh, rr = r[i + 2] * k; p.moveTo(x + rr, y); p.ellipse(x, y, rr, rr * 0.5, 0, 0, 7); }
      foam.push(p);
    }
    return C2._up = { ver, front, line, foam };
  },
  // 三圈泡沫此刻各自的亮度：贴身那圈轻轻呼吸，外面两圈先后亮起
  foamAlpha(T, j) {
    if (j === 0) return 0.8 + 0.2 * Math.sin(T * 1.6);
    const p = T * 0.3 - (j - 1) * 0.3;
    return 0.22 + 0.78 * (0.5 - 0.5 * Math.cos((p - Math.floor(p)) * Math.PI * 2));
  },

  // ------------------------------------------------------------ 甲板细节：色块、边缘积垢、拼板缝、划痕污渍、包边
  // 画在刚铺好的甲板上（坐标与 tilePaths 相同），只在烘焙 / 离屏缓存时调用
  deckDetail(z) {
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom, hw = 32 * k, hh = 16 * k;
    const list = tileList(), tiles = s.base.tiles, tp = C2.tilePaths(), o = C2.P(s.base.x, s.base.y, z), bb = baseBounds();
    const X = (u, v) => (u - v) * hw, Y = (u, v) => (u + v) * hh;
    const m3 = n => ((n % 3) + 3) % 3;
    ctx.save(); ctx.translate(o.x, o.y);
    ctx.clip(tp.all);

    // 1. 大块的深浅变化：打破"每一格都一样"的感觉
    for (let gx = Math.floor(bb.x0 / 3) - 1; gx <= Math.ceil(bb.x1 / 3); gx++) for (let gy = Math.floor(bb.y0 / 3) - 1; gy <= Math.ceil(bb.y1 / 3); gy++) {
      const h3 = hash(gx * 5 + 1, gy * 3 + 7);
      const u = gx * 3 + hash(gx * 11 + 5, gy * 23 + 9) * 3, v = gy * 3 + hash(gx * 31 + 2, gy * 7 + 13) * 3, r = (1.3 + h3 * 1.7) * hw;
      const c = h3 > 0.4 ? '6,14,26' : '205,230,242', a = h3 > 0.4 ? 0.2 : 0.12;
      ctx.save(); ctx.translate(X(u, v), Y(u, v)); ctx.scale(1, 0.5);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.5, `rgba(${c},${a * 0.6})`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.restore();
    }

    // 一条边往里的一条带子：quad 是带子的四个角，渐变垂直于边
    const band = (u0, v0, u1, v1, nu, nv, depth, paint) => {
      const x0 = X(u0, v0), y0 = Y(u0, v0), x1 = X(u1, v1), y1 = Y(u1, v1);
      const ix = X(nu, nv) * depth, iy = Y(nu, nv) * depth;
      const el = Math.hypot(x1 - x0, y1 - y0) || 1;
      let px = -(y1 - y0) / el, py = (x1 - x0) / el, len = ix * px + iy * py;
      if (len < 0) { px = -px; py = -py; len = -len; }
      paint(x0, y0, x1, y1, ix, iy, px * len, py * len);
    };
    const edges = (q, depth, paint) => {
      if (q.ey) band(q.x, q.y + 1, q.x + 1, q.y + 1, 0, -1, depth, paint);
      if (q.ex) band(q.x + 1, q.y, q.x + 1, q.y + 1, -1, 0, depth, paint);
      if (q.by) band(q.x, q.y, q.x + 1, q.y, 0, 1, depth, paint);
      if (q.bx) band(q.x, q.y, q.x, q.y + 1, 1, 0, depth, paint);
    };
    const quad = (x0, y0, x1, y1, ix, iy) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1 + ix, y1 + iy); ctx.lineTo(x0 + ix, y0 + iy); ctx.closePath(); };

    // 2. 靠边的地方积垢发暗
    for (const q of list) {
      if (!q.edge) continue;
      edges(q, 0.38, (x0, y0, x1, y1, ix, iy, gx, gy) => {
        const g = ctx.createLinearGradient(x0, y0, x0 + gx, y0 + gy);
        g.addColorStop(0, 'rgba(8,14,22,0.34)'); g.addColorStop(0.45, 'rgba(8,14,22,0.12)'); g.addColorStop(1, 'rgba(8,14,22,0)');
        ctx.fillStyle = g; quad(x0, y0, x1, y1, ix, iy); ctx.fill();
      });
    }

    // 3. 拼板缝：每三格一道，材质交界处也有一道
    ctx.beginPath();
    for (const q of list) {
      const a = tiles[key(q.x - 1, q.y)], b = tiles[key(q.x, q.y - 1)];
      if (a && (m3(q.x) === 0 || a !== q.t)) { ctx.moveTo(X(q.x, q.y), Y(q.x, q.y)); ctx.lineTo(X(q.x, q.y + 1), Y(q.x, q.y + 1)); }
      if (b && (m3(q.y) === 0 || b !== q.t)) { ctx.moveTo(X(q.x, q.y), Y(q.x, q.y)); ctx.lineTo(X(q.x + 1, q.y), Y(q.x + 1, q.y)); }
    }
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(6,12,20,0.46)'; ctx.lineWidth = Math.max(1, 1.5 * k); ctx.stroke();
    ctx.save(); ctx.translate(0, 1.1 * k); ctx.strokeStyle = 'rgba(235,246,252,0.14)'; ctx.lineWidth = Math.max(0.6, 0.8 * k); ctx.stroke(); ctx.restore();

    // 4. 划痕和污渍
    const lite = new Path2D(), dark = new Path2D();
    for (const q of list) {
      const h = hash(q.x * 3 + 7, q.y * 5 + 1), h2 = hash(q.x * 19 + 3, q.y * 11 + 17);
      if (h < 0.45) {
        const along = h2 > 0.5, len = 0.22 + h2 * 0.4, u = q.x + 0.15 + h * 1.2 * (1 - len), v = q.y + 0.15 + q.h2 * 0.6 * (1 - len);
        const p = h < 0.3 ? lite : dark;
        for (let i = 0; i < (h2 > 0.7 ? 2 : 1); i++) {
          const du = along ? len : 0.02, dv = along ? 0.02 : len, sh = i * 0.06;
          p.moveTo(X(u + (along ? 0 : sh), v + (along ? sh : 0)), Y(u + (along ? 0 : sh), v + (along ? sh : 0)));
          p.lineTo(X(u + du + (along ? 0 : sh), v + dv + (along ? sh : 0)), Y(u + du + (along ? 0 : sh), v + dv + (along ? sh : 0)));
        }
      }
      if (!isWood(q.t) && h2 < 0.11) {
        const r = (0.2 + h * 0.5) * hw * 0.7;
        ctx.save(); ctx.translate(X(q.x + 0.3 + q.h * 0.4, q.y + 0.3 + q.h2 * 0.4), Y(q.x + 0.3 + q.h * 0.4, q.y + 0.3 + q.h2 * 0.4)); ctx.scale(1, 0.5);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, 'rgba(10,10,14,0.26)'); g.addColorStop(0.6, 'rgba(10,10,14,0.14)'); g.addColorStop(1, 'rgba(10,10,14,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
        ctx.restore();
      }
    }
    ctx.lineCap = 'round'; ctx.lineWidth = Math.max(0.5, 0.7 * k);
    ctx.strokeStyle = 'rgba(220,236,246,0.2)'; ctx.stroke(lite);
    ctx.strokeStyle = 'rgba(4,8,14,0.2)'; ctx.stroke(dark);

    // 5. 包边：甲板四周一圈挡水沿，外沿一道高光，里侧一道暗线，中间一排铆钉
    const TRIM = { s: ['#8ea6b1', 'rgba(238,248,252,0.6)'], n: ['#86705f', 'rgba(236,206,176,0.45)'], w: ['#7a5634', 'rgba(244,214,164,0.5)'] };
    const hiP = new Path2D(), loP = new Path2D(), rivet = new Path2D();
    for (const q of list) {
      if (!q.edge) continue;
      const tc = TRIM[q.t] || TRIM.s;
      ctx.fillStyle = tc[0];
      edges(q, 0.085, (x0, y0, x1, y1, ix, iy) => {
        quad(x0, y0, x1, y1, ix, iy); ctx.fill();
        hiP.moveTo(x0 + ix * 0.12, y0 + iy * 0.12); hiP.lineTo(x1 + ix * 0.12, y1 + iy * 0.12);
        loP.moveTo(x0 + ix * 1.1, y0 + iy * 1.1); loP.lineTo(x1 + ix * 1.1, y1 + iy * 1.1);
        for (let i = 0; i < 3; i++) { const t = (i + 0.5) / 3, rx = x0 + (x1 - x0) * t + ix * 0.55, ry = y0 + (y1 - y0) * t + iy * 0.55; rivet.moveTo(rx + 0.7 * k, ry); rivet.arc(rx, ry, 0.7 * k, 0, 7); }
      });
    }
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(6,12,20,0.5)'; ctx.lineWidth = Math.max(0.7, k); ctx.stroke(loP);
    ctx.strokeStyle = 'rgba(240,248,252,0.55)'; ctx.lineWidth = Math.max(0.6, 0.8 * k); ctx.stroke(hiP);
    ctx.fillStyle = 'rgba(8,14,22,0.45)'; ctx.fill(rivet);
    ctx.restore();
  },

  // ------------------------------------------------------------ 墙根的接触暗影
  // 取建筑画面落在占地上的那部分轮廓，压暗、往下挪一点、抹柔，垫在建筑下面：只从墙根露出一圈。
  // 跟着画面的轮廓走，所以换了图、或者画面没占满地块（晒鱼架、炮台）都不用另外处理。
  _ao: new Map(), _aoBudget: 2,
  contactRec(b) {
    const key = b.type + ':' + (b.rot ? 1 : 0) + ':' + (A.ready ? 1 : 0);
    let r = C2._ao.get(key);
    if (r !== undefined) return r;
    if (C2._aoBudget <= 0) return null;   // 每帧最多做两座，免得进游戏时卡一下
    C2._aoBudget--;
    r = null;
    try {
      const d = rdef(b.type, b.rot), E = 5;
      const box = { ix0: -32 * d.h - 14, ix1: 32 * d.w + 14, iy0: -12, iy1: 16 * (d.w + d.h) + 16 };
      const fb = { id: 0, type: b.type, rot: b.rot ? 1 : 0, x: 0, y: 0, on: true, eff: 1, staff: d.workers || 0 };
      const src = PX.bakeRaw(box, 1, false, () => C2.drawBuilding(fb, 0, 0)).cv;   // 只借用画师，不需要 WebGL
      const x = src.getContext('2d'), ox = -box.ix0, oy = -box.iy0;
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-in'; x.fillStyle = '#050b16'; x.fillRect(0, 0, src.width, src.height);
      x.globalCompositeOperation = 'destination-in';   // 只留占地（略放大一圈）以内的部分，屋檐、高处的东西不算
      x.beginPath(); x.moveTo(ox, oy - E); x.lineTo(ox + 32 * d.w + E * 2, oy + 16 * d.w); x.lineTo(ox + 32 * (d.w - d.h), oy + 16 * (d.w + d.h) + E); x.lineTo(ox - 32 * d.h - E * 2, oy + 16 * d.h); x.closePath(); x.fill();
      const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
      C2.softStamp(cv.getContext('2d'), src, 0, 2.6, 4.6, 3, 12, 0.52);
      r = { cv, x0: box.ix0, y0: box.iy0, w: cv.width, h: cv.height, tex: null };
    } catch (e) { console.warn('[海洋崛起] 墙根暗影生成失败：', b.type, e); }
    C2._ao.set(key, r);
    return r;
  },
  // Canvas2D：铺完甲板、画建筑之前调用。all = 正往甲板缓存里画：不裁剪、不限每帧数量
  drawContact(T, lift, all) {
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom, z = C2.bob(T) + lift;
    C2._aoBudget = all ? 1e9 : 2;
    if (k < 0.45 && !all) return;
    for (const b of s.base.buildings) {
      const p = C2.P(s.base.x + b.x, s.base.y + b.y, z);
      if (!all && (p.x < -340 * k || p.x > C2.W + 340 * k || p.y < -340 * k || p.y > C2.H + 20 * k)) continue;
      const r = C2.contactRec(b), O = C2._only;
      if (!r || (O && (p.x + (r.x0 + r.w) * k < O[0] || p.x + r.x0 * k > O[2] || p.y + (r.y0 + r.h) * k < O[1] || p.y + r.y0 * k > O[3]))) continue;
      ctx.globalAlpha = b.build > 0 ? 0.4 : 1;
      ctx.drawImage(r.cv, p.x + r.x0 * k, p.y + r.y0 * k, r.w * k, r.h * k);
    }
    ctx.globalAlpha = 1;
  },
});
