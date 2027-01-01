// 海洋崛起 —— Canvas2D 画师（宫崎骏的柔和海天 × 赛博朋克霓虹）
// 两个用途：1) PixiJS 渲染器用它把建筑、甲板、海岛等"烘焙"成贴图；2) WebGL 不可用时作为备用渲染器直接绘制。
'use strict';

const TW = 64, TH = 32;
const NEONS = ['#ff3df2', '#00f0ff', '#ffd23f', '#7dff6a', '#ff6b3d'];

window.C2 = {
  cv: null, ctx: null, W: 0, H: 0, dpr: 1,
  cam: { x: 1, y: 1, zoom: 2, offX: 0, offY: 0, follow: true },
  lights: [], walkers: [], birds: [], _glow: {},
  dl: 1, nightF: 0, dusk: 0, T: 0, lift: 0,

  init(cv) {
    C2.cv = cv; C2.ctx = cv.getContext('2d');
    C2.resize();
    window.addEventListener('resize', C2.resize);
  },
  q: 1, // 渲染质量（帧率过低时自动降低，见 main.js）
  resize() {
    C2.dpr = Math.min(window.devicePixelRatio || 1, 2) * C2.q;
    C2.W = window.innerWidth; C2.H = window.innerHeight;
    C2.cv.width = Math.round(C2.W * C2.dpr); C2.cv.height = Math.round(C2.H * C2.dpr);
    C2.cv.style.width = C2.W + 'px'; C2.cv.style.height = C2.H + 'px';
  },

  reset() { C2._heroSpot = null; G.hero = null; C2.walkers.length = 0; C2.skyC = null; },
  // 美术素材中途读进来了（第二部的图集是进了第二部才读的）：缓存的甲板、墙根暗影重画
  artChanged() {
    C2._deckKey = null; if (C2._ao) C2._ao.clear();
    C2._cons.clear();
    if (A.clouds && C2.cloudSprites !== A.clouds) C2.cloudSprites = null;   // 云也换成素材（下次画时重取）
  },

  // ------------------------------------------------------------ 坐标
  P(wx, wy, z) {
    const c = C2.cam, k = c.zoom;
    const dx = wx - c.x, dy = wy - c.y;
    return { x: C2.W / 2 + (dx - dy) * TW / 2 * k, y: C2.H / 2 + (dx + dy) * TH / 2 * k - (z || 0) * k };
  },
  S2W(sx, sy) {
    const c = C2.cam, k = c.zoom;
    const a = (sx - C2.W / 2) / (TW / 2 * k), b = (sy - C2.H / 2) / (TH / 2 * k);
    return { x: c.x + (a + b) / 2, y: c.y + (b - a) / 2 };
  },
  off(p, m) { return !C2.baking && (p.x < -m || p.x > C2.W + m || p.y < -m || p.y > C2.H + m); },
  // 烘焙模式下记录全部灯光（含暂时不亮的），供 Pixi 在运行时按昼夜/闪烁重新计算亮度
  baking: false, _fx: null, smokes: [],
  light(x, y, r, c, a, ry) {
    if (C2.baking) { C2.lights.push({ x, y, r, c, a, ry, fx: C2._fx }); C2._fx = null; return; }
    if (a > 0.02 && r > 0.5) C2.lights.push({ x, y, r, c, a, ry });
  },
  // 闪烁/脉动亮度：直接绘制时按时间取值；烘焙时返回峰值并把动画参数挂到下一盏灯上
  blink(spd, ph, lo, hi) { if (C2.baking) { C2._fx = { m: 0, spd, ph, k: lo / hi }; return hi; } return Math.sin(C2.T * spd + ph) > 0 ? hi : lo; },
  pulse(spd, ph, base, amp) { if (C2.baking) { C2._fx = { m: 1, spd, ph, k: (base - amp) / (base + amp) }; return base + amp; } return base + amp * Math.sin(C2.T * spd + ph); },
  bob(T) { return C2.baking ? 0 : Math.sin(T * 1.2) * 1.2; },

  // ------------------------------------------------------------ 主绘制
  draw(now) {
    const ctx = C2.ctx, s = G.s;
    if (!s) return;
    const c = C2.cam;
    const bc = baseCenter();
    if (c.follow) { c.x += (bc.x + c.offX - c.x) * 0.15; c.y += (bc.y + c.offY - c.y) * 0.15; }
    ctx.setTransform(C2.dpr, 0, 0, C2.dpr, 0, 0);
    C2.lights.length = 0;
    const T = C2.T = now / 1000;
    const dl = C2.dl = daylight(s.t);
    C2.nightF = clamp((0.62 - dl) / 0.45, 0, 1);
    C2.dusk = Math.max(0, 1 - Math.abs(dl - 0.42) / 0.24);
    C2.powered = s.res.power > 1;
    const launch = G.launchT || 0;
    const lift = C2.lift = launch > 0 ? (launch < 3 ? launch * launch * 30 : 270 + (launch - 3) * 260) : 0;

    const sp = P2();   // 第二部：海面换成太空（render_space.js）
    if (sp) { SP.drawSpace(T); for (const e of s.world.entities) if (e.kind === 'school') SP.school(e, T); }
    else C2.drawSea(T, dl);
    if (launch < 4 && !sp) {
      C2.drawCloudShadows(T, dl);
      for (const e of s.world.entities) if (e.kind === 'school') C2.drawSchool(e, T);
      for (const sh of s.fleet) if (sh.type === 'mine') C2.drawSub(sh, T);
      C2.drawBaseUnder(T, lift);
    }
    C2.drawTiles(T, lift);
    if (!C2._deckAo) C2.drawContact(T, lift);   // 甲板有缓存时，墙根暗影已经画在缓存里了
    C2.drawModeOverlay(T);

    // 深度排序的物体
    const objs = [];
    C2.updateWalkers(T);
    const hero = C2.heroPos(), dk = Depth.frame(hero);   // 先后顺序见 depth.js
    for (const b of s.base.buildings) objs.push({ k: dk(b), f: C2.drawBuilding, a: b });
    for (const q of tileList()) if (q.prop && !G.occ.has(q.k) && q.k !== C2._heroSpot) objs.push({ k: dk(q), f: C2.drawProp, a: q });
    if (launch < 2) for (const e of s.world.entities) {
      if (e.kind === 'school') continue;
      objs.push({ k: dk(e), f: C2.drawEntity, a: e });
      if (e.data.site) objs.push({ k: dk(e) + 0.015, f: q => C2.drawLandmark(q), a: e });
    }
    if (launch < 2) for (const sh of s.fleet) if (sh.type !== 'mine') objs.push({ k: dk(sh), f: C2.drawShip, a: sh });
    if (launch < 2 && s.expeditions) for (const ex of s.expeditions) { const e = World.get(ex.eid); if (!e) continue; if (e.data.site) objs.push({ k: dk(e) + 0.01, f: (x, T) => C2.drawExpedition(x, T, -1), a: ex }, { k: dk(e) + 0.02, f: (x, T) => C2.drawExpedition(x, T, 1), a: ex }); else objs.push({ k: dk(e) + 0.02, f: (x, T) => C2.drawExpedition(x, T), a: ex }); }
    for (const w of C2.walkers) if (!w.asleep) objs.push({ k: dk(w), f: C2.drawPerson, a: w });
    objs.push({ k: dk('hero'), f: C2.drawHero, a: hero });
    objs.sort((a, b) => a.k - b.k);
    for (const o of objs) o.f(o.a, T, lift);
    if (sp) SP.overlay(T);   // 裁定打击的落点（画在建筑上面，免得被挡住）

    C2.drawParticles(T);
    C2.drawFx(T);
    C2.drawNav(T);
    C2.drawGhost(T);
    if (launch < 2 && !sp) C2.drawSkyLife(T, dl);
    if (sp) SP.atmosphere(T, dl); else C2.drawAtmosphere(T, dl);
    C2.drawLights();
    if (!sp) C2.drawClouds(T, dl);
    C2.drawLabels(T);
    if (launch > 0) C2.drawLaunch(launch, T);
  },

  // ------------------------------------------------------------ 海面
  makeWater() {
    const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
    const wrap = (x, w, h, px, py, fn) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { x.save(); x.translate(px + ox, py + oy); fn(); x.restore(); } };
    const swell = mk(512, 256, (x, w, h) => {
      x.filter = 'blur(3px)';
      for (let i = 0; i < 30; i++) {
        const rx = 26 + hash(i, 1) * 60, ry = rx * (0.14 + hash(i, 2) * 0.1);
        x.fillStyle = `rgba(255,255,255,${0.08 + hash(i, 3) * 0.14})`;
        wrap(x, w, h, hash(i, 4) * w, hash(i, 5) * h, () => { x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, 7); x.fill(); });
      }
    });
    const ripple = mk(512, 256, (x, w, h) => {
      x.lineCap = 'round';
      for (let i = 0; i < 110; i++) {
        const len = 5 + hash(i, 6) * 16;
        x.strokeStyle = `rgba(255,255,255,${0.2 + hash(i, 7) * 0.45})`; x.lineWidth = 0.8 + hash(i, 8) * 1.1;
        wrap(x, w, h, hash(i, 9) * w, hash(i, 10) * h, () => { x.beginPath(); x.moveTo(-len, 0); x.quadraticCurveTo(0, -len * 0.28, len, 0); x.stroke(); });
      }
    });
    const deep = mk(256, 128, (x, w, h) => {
      x.filter = 'blur(8px)';
      for (let i = 0; i < 9; i++) {
        const rx = 30 + hash(i, 11) * 50;
        x.fillStyle = `rgba(6,26,70,${0.25 + hash(i, 12) * 0.3})`;
        wrap(x, w, h, hash(i, 13) * w, hash(i, 14) * h, () => { x.beginPath(); x.ellipse(0, 0, rx, rx * 0.5, 0, 0, 7); x.fill(); });
      }
      for (let i = 0; i < 5; i++) {
        const rx = 24 + hash(i, 15) * 40;
        x.fillStyle = `rgba(150,255,235,${0.10 + hash(i, 16) * 0.12})`;
        wrap(x, w, h, hash(i, 17) * w, hash(i, 18) * h, () => { x.beginPath(); x.ellipse(0, 0, rx, rx * 0.5, 0, 0, 7); x.fill(); });
      }
    });
    C2.water = {};
    for (const [n, c] of [['swell', swell], ['ripple', ripple], ['deep', deep]]) C2.water[n] = C2.seaCtx.createPattern(c, 'repeat');
  },
  // 海面先画到半分辨率的离屏画布，再放大贴到主画布（水面本来就柔和，省下大量填充开销）
  // 缓冲图比屏幕大一圈，镜头移动时只平移贴图，每 3 帧才真正重画一次
  drawSea(T, dl) {
    const k = C2.cam.zoom, S = 0.5, M = 28;
    const bw = Math.ceil((C2.W + M * 2) * S), bh = Math.ceil((C2.H + M * 2) * S);
    if (!C2.seaCv) { C2.seaCv = document.createElement('canvas'); C2.seaCtx = C2.seaCv.getContext('2d', { alpha: false }); }
    const o1 = C2.P(0, 0, 0);
    let sdx = C2.seaO ? o1.x - C2.seaO.x : 99, sdy = C2.seaO ? o1.y - C2.seaO.y : 99;
    const w = G.s.world.weather;
    const redraw = C2.seaCv.width !== bw || C2.seaCv.height !== bh || C2.seaZoom !== k || Math.abs(sdx) > M - 2 || Math.abs(sdy) > M - 2 || (G.frame % 3) === 0 || !C2.seaO;
    if (redraw) { C2.seaO = o1; C2.seaZoom = k; sdx = sdy = 0; C2.renderSea(T, dl, S, M, bw, bh); }
    const ctx = C2.ctx;
    ctx.drawImage(C2.seaCv, sdx - M, sdy - M, C2.W + M * 2, C2.H + M * 2);
    C2.drawGlints(T, dl, w, k);
  },
  renderSea(T, dl, S, M, bw, bh) {
    const k = C2.cam.zoom;
    if (C2.seaCv.width !== bw || C2.seaCv.height !== bh) { C2.seaCv.width = bw; C2.seaCv.height = bh; }
    const ctx = C2.seaCtx;
    ctx.setTransform(S, 0, 0, S, M * S, M * S);
    const w = G.s.world.weather;
    const X0 = -M, Y0 = -M, FW = C2.W + M * 2, FH = C2.H + M * 2;
    const grey = w === 'storm' ? 0.5 : w === 'rain' ? 0.28 : w === 'cloudy' ? 0.1 : 0;
    let top = mix('#0a1840', '#66d6de', dl), bot = mix('#150b3a', '#2590c4', dl);
    top = mix(top, '#f3a877', C2.dusk * 0.38); bot = mix(bot, '#7d5aa6', C2.dusk * 0.3);
    top = mix(top, '#5a727e', grey); bot = mix(bot, '#3a5260', grey);
    const g = ctx.createLinearGradient(0, 0, C2.W * 0.25, C2.H);
    g.addColorStop(0, top); g.addColorStop(1, bot);
    ctx.fillStyle = g; ctx.fillRect(X0, Y0, FW, FH);
    // 手绘质感的水纹层（锚定世界坐标）
    if (!C2.water) C2.makeWater();
    if (C2.water.swell && C2.water.swell.setTransform) {
      const o = C2.P(0, 0, 0);
      const storm = w === 'storm' ? 1.6 : 1;
      const layer = (name, sc, dx, dy, a) => {
        const p = C2.water[name];
        p.setTransform(new DOMMatrix([k * sc, 0, 0, k * sc, o.x + dx * k, o.y + dy * k]));
        ctx.globalAlpha = a; ctx.fillStyle = p; ctx.fillRect(X0, Y0, FW, FH);
      };
      layer('deep', 6, 0, 0, 0.3 + 0.2 * C2.nightF);
      layer('swell', 2.2, T * 5 * storm, T * 2, (0.3 + 0.3 * dl) * (1 - grey * 0.4));
      if (k > 0.45) layer('ripple', 1, -T * 9 * storm, T * 3, (0.16 + 0.34 * dl) * storm);
      ctx.globalAlpha = 1;
    }
    // 阳光 / 月光
    if (dl > 0.2) {
      const px = C2.W * 0.74, py = C2.H * 0.22;
      const rg = ctx.createRadialGradient(px, py, 0, px, py, C2.W * 0.55);
      const warm = C2.dusk > 0.3 ? '255,200,140' : '255,250,220';
      rg.addColorStop(0, `rgba(${warm},${(0.26 + C2.dusk * 0.2) * dl * (1 - grey)})`); rg.addColorStop(1, `rgba(${warm},0)`);
      ctx.fillStyle = rg; ctx.fillRect(X0, Y0, FW, FH);
    } else {
      const px = C2.W * 0.3, py = C2.H * 0.2;
      const rg = ctx.createRadialGradient(px, py, 0, px, py, C2.W * 0.4);
      rg.addColorStop(0, 'rgba(190,150,255,0.16)'); rg.addColorStop(1, 'rgba(180,120,255,0)');
      ctx.fillStyle = rg; ctx.fillRect(X0, Y0, FW, FH);
    }
  },
  drawGlints(T, dl, w, k) {
    const ctx = C2.ctx;
    // 动态浪尖闪光
    const w0 = C2.S2W(0, 0), w1 = C2.S2W(C2.W, 0), w2 = C2.S2W(0, C2.H), w3 = C2.S2W(C2.W, C2.H);
    const xmin = Math.floor(Math.min(w0.x, w2.x)), xmax = Math.ceil(Math.max(w1.x, w3.x));
    const ymin = Math.floor(Math.min(w0.y, w1.y)), ymax = Math.ceil(Math.max(w2.y, w3.y));
    const step = k < 0.5 ? 6 : k < 0.9 ? 4 : 3;
    const amp = w === 'storm' ? 1.8 : 1;
    ctx.beginPath();
    for (let x = xmin - ((xmin % step) + step) % step; x <= xmax; x += step) {
      for (let y = ymin - ((ymin % step) + step) % step; y <= ymax; y += step) {
        const h = hash(x, y);
        if (h > 0.5) continue;
        const ph = T * (0.7 + h) + h * 40;
        const tw = Math.sin(ph);
        if (tw < 0.2) continue;
        const p = C2.P(x + hash(x + 3, y) * step, y + hash(x, y + 5) * step, 0);
        if (C2.off(p, 30)) continue;
        const len = (5 + h * 16) * k * amp * tw;
        ctx.moveTo(p.x - len, p.y);
        ctx.quadraticCurveTo(p.x, p.y - 3.5 * k * amp, p.x + len, p.y);
      }
    }
    ctx.strokeStyle = C2.nightF > 0.5 ? `rgba(130,235,255,${0.22})` : `rgba(255,255,255,${0.2 + 0.3 * dl})`;
    ctx.lineWidth = Math.max(1, 1.5 * k); ctx.lineCap = 'round';
    ctx.stroke();
  },
  drawCloudShadows(T, dl) {
    if (dl < 0.3) return;
    const ctx = C2.ctx;
    const off = T * 0.4 * G.s.world.wind;
    const cx = Math.floor(C2.cam.x / 30), cy = Math.floor(C2.cam.y / 30);
    ctx.fillStyle = `rgba(10,40,70,${0.09 * dl})`;
    for (let i = cx - 3; i <= cx + 3; i++) for (let j = cy - 3; j <= cy + 3; j++) {
      const h = hash(i * 13, j * 7);
      if (h > 0.5) continue;
      const p = C2.P(i * 30 + h * 20 + off, j * 30 + hash(i, j) * 20 - off * 0.3, 0);
      const rr = (60 + h * 120) * C2.cam.zoom;
      if (C2.off(p, rr)) continue;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rr, rr * 0.5, 0, 0, 7); ctx.fill();
    }
  },

  // 地块几何缓存：把所有地块合并成少量 Path2D（相对基地原点），每帧只需平移后填充
  tilePaths() {
    const k = C2.cam.zoom, ver = G.tileVer + ':' + k;
    if (C2._tp && C2._tpVer === ver) return C2._tp;
    const hw = TW / 2 * k, hh = TH / 2 * k, thick = 8 * k;
    const P2 = () => new Path2D();
    const tp = { tops: new Map(), sideL: new Map(), sideR: new Map(), wood: P2(), steel: P2(), inner: P2(), hi: P2(), neonL: [P2(), P2()], neonR: [P2(), P2()],
      tire: P2(), tireHole: P2(), knot: P2(), rust: P2(), hazard: P2(), all: P2(), reflect: [] };
    const add = (map, col) => { let p = map.get(col); if (!p) map.set(col, p = P2()); return p; };
    const dia = (p, x, y, s) => { p.moveTo(x, y - hh * s); p.lineTo(x + hw * s, y); p.lineTo(x, y + hh * s); p.lineTo(x - hw * s, y); p.closePath(); };
    for (const q of tileList()) {
      const ax = (q.x - q.y) * hw, ay = (q.x + q.y) * hh;
      const bX = ax + hw, bY = ay + hh, cX = ax, cY = ay + hh * 2, dX = ax - hw, dY = ay + hh;
      const wood = isWood(q.t);
      const base = q.t === 'o' ? '#7d684a' : wood ? '#b98a5a' : q.t === 'n' ? '#7d8790' : q.t === 'b' ? '#2c262a' : '#5f8796';   // b：被裁定烧黑的舱板（第二部）
      dia(tp.all, ax, ay + hh, 1);
      if (q.ey) {
        const p = add(tp.sideL, shade(base, 0.52));
        p.moveTo(dX, dY); p.lineTo(cX, cY); p.lineTo(cX, cY + thick); p.lineTo(dX, dY + thick); p.closePath();
        if (!wood) { const n = tp.neonL[q.h2 > 0.5 ? 0 : 1]; n.moveTo(dX + hw * 0.2, dY + hh * 0.2 + thick * 0.55); n.lineTo(cX - hw * 0.2, cY - hh * 0.2 + thick * 0.55); }
        else if (q.h2 < 0.3) { const mx = (dX + cX) / 2, my = (dY + cY) / 2 + thick * 0.6; tp.tire.moveTo(mx + 5 * k, my); tp.tire.arc(mx, my, 5 * k, 0, 7); tp.tireHole.moveTo(mx + 2.2 * k, my); tp.tireHole.arc(mx, my, 2.2 * k, 0, 7); }
        if (q.h < 0.55) tp.reflect.push({ x: (dX + cX) / 2, y: (dY + cY) / 2, q });
      }
      if (q.ex) {
        const p = add(tp.sideR, shade(base, 0.4));
        p.moveTo(cX, cY); p.lineTo(bX, bY); p.lineTo(bX, bY + thick); p.lineTo(cX, cY + thick); p.closePath();
        if (!wood) { const n = tp.neonR[q.h2 > 0.5 ? 1 : 0]; n.moveTo(cX + hw * 0.2, cY - hh * 0.2 + thick * 0.55); n.lineTo(bX - hw * 0.2, bY + hh * 0.2 + thick * 0.55); }
        if (!q.ey && q.h < 0.55) tp.reflect.push({ x: (cX + bX) / 2, y: (cY + bY) / 2, q });
      }
      const top = add(tp.tops, shade(base, 0.92 + Math.round(q.h * 3) / 3 * 0.18));
      top.moveTo(ax, ay); top.lineTo(bX, bY); top.lineTo(cX, cY); top.lineTo(dX, dY); top.closePath();
      if (wood) {
        const p = tp.wood;
        for (let i = 1; i < 3; i++) { const f = i / 3; p.moveTo(ax + hw * f, ay + hh * f); p.lineTo(dX + hw * f, dY + hh * f); }
        p.moveTo(ax, ay); p.lineTo(bX, bY); p.lineTo(cX, cY); p.lineTo(dX, dY); p.closePath();
        if (q.h2 > 0.7) { const ex = ax + (q.h - 0.5) * hw, ey = ay + hh; tp.knot.moveTo(ex + 5 * k, ey); tp.knot.ellipse(ex, ey, 5 * k, 2 * k, 0, 0, 7); }
      } else {
        const p = tp.steel;
        p.moveTo(ax, ay); p.lineTo(bX, bY); p.lineTo(cX, cY); p.lineTo(dX, dY); p.closePath();
        const n = tp.inner;
        n.moveTo(ax, ay + hh * 0.3); n.lineTo(bX - hw * 0.3, bY); n.lineTo(cX, cY - hh * 0.3); n.lineTo(dX + hw * 0.3, dY); n.closePath();
        if (q.t === 'n' && q.h2 > 0.5) { const ex = ax + (q.h - 0.5) * hw, ey = ay + hh * 1.1; tp.rust.moveTo(ex + 7 * k, ey); tp.rust.ellipse(ex, ey, 7 * k, 3 * k, 0, 0, 7); }
        else if (q.edge && q.h2 < 0.18) for (let i = -1; i <= 1; i++) { tp.hazard.moveTo(ax + i * 6 * k - 4 * k, ay + hh + 3 * k); tp.hazard.lineTo(ax + i * 6 * k + 4 * k, ay + hh - 3 * k); }
      }
      if (q.by) { tp.hi.moveTo(ax, ay); tp.hi.lineTo(bX, bY); }
      if (q.bx) { tp.hi.moveTo(ax, ay); tp.hi.lineTo(dX, dY); }
    }
    C2._tpVer = ver;
    return C2._tp = tp;
  },

  // ------------------------------------------------------------ 基地：水面投影、泡沫、霓虹倒影
  drawBaseUnder(T, lift) {
    const ctx = C2.ctx, s = G.s, k = C2.cam.zoom;
    const tp = C2.tilePaths();
    // 压在海面上的暗影、一截越深越淡的水下船体、三圈泡沫（路径由 render_deck.js 生成，地块或缩放变了才重做）
    const up = C2.underPaths(), o = C2.P(s.base.x, s.base.y, 0), fade = clamp(1 - lift / 300, 0, 1);
    ctx.save(); ctx.translate(o.x, o.y);
    ctx.fillStyle = `rgba(3,18,42,${0.3 * fade})`;
    ctx.translate(6 * k, 13 * k); ctx.fill(up.front);
    if (lift > 2) { ctx.restore(); return; }
    ctx.fillStyle = 'rgba(10,53,80,0.3)';
    ctx.translate(-6 * k, 0); ctx.fill(up.front);
    ctx.translate(0, 9 * k); ctx.fill(up.front);
    ctx.translate(0, -14 * k);   // 回到水面（甲板底下 8 像素）
    ctx.fillStyle = '#fff';
    for (let j = 0; j < 3; j++) { ctx.globalAlpha = C2.foamAlpha(T, j) * [0.7, 0.48, 0.34][j]; ctx.fill(up.foam[j]); }
    ctx.globalAlpha = 0.45; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, 1.5 * k); ctx.translate(0, k); ctx.stroke(up.line);
    ctx.restore();
    // 夜晚：灯火在水面上的倒影
    if (C2.nightF > 0.05) {
      for (const r of tp.reflect) {
        const q = r.q;
        const col = C2.powered && !isWood(q.t) ? NEONS[Math.floor(q.h * 40) % 3] : '#ffb860';
        const wob = 1 + 0.15 * Math.sin(T * 3 + q.x + q.y * 2);
        C2.light(o.x + r.x, o.y + r.y + 29 * k, 9 * k, col, 0.34 * C2.nightF * wob, 30 * k * wob);
      }
    }
  },

  // ------------------------------------------------------------ 基地地板
  drawTiles(T, lift) {
    if (A.ready && C2.artTiles(T, lift)) return;
    const ctx = C2.ctx, s = G.s, k = C2.cam.zoom;
    const tp = C2.tilePaths();
    const o = C2.P(s.base.x, s.base.y, C2.bob(T) + lift);
    const detail = k > 0.55;
    ctx.save(); ctx.translate(o.x, o.y);
    for (const [c, p] of tp.sideL) { ctx.fillStyle = c; ctx.fill(p); }
    for (const [c, p] of tp.sideR) { ctx.fillStyle = c; ctx.fill(p); }
    if (detail) {
      ctx.lineWidth = Math.max(0.8, k);
      const a = C2.powered ? 0.35 + 0.55 * C2.nightF : 0.12;
      ctx.strokeStyle = hexA('#00f0ff', a); ctx.stroke(tp.neonL[0]); ctx.stroke(tp.neonR[0]);
      ctx.strokeStyle = hexA('#ff3df2', a); ctx.stroke(tp.neonL[1]); ctx.stroke(tp.neonR[1]);
      ctx.fillStyle = '#2b2b30'; ctx.fill(tp.tire);
      ctx.fillStyle = '#5f4830'; ctx.fill(tp.tireHole);
    }
    for (const [c, p] of tp.tops) { ctx.fillStyle = c; ctx.fill(p); }
    if (detail) {
      ctx.lineWidth = Math.max(0.5, k * 0.7);
      ctx.strokeStyle = 'rgba(90,50,20,0.32)'; ctx.stroke(tp.wood);
      ctx.strokeStyle = 'rgba(20,40,50,0.35)'; ctx.stroke(tp.steel);
      ctx.strokeStyle = 'rgba(210,240,255,0.14)'; ctx.stroke(tp.inner);
      ctx.fillStyle = 'rgba(70,40,15,0.25)'; ctx.fill(tp.knot);
      ctx.fillStyle = 'rgba(150,80,40,0.28)'; ctx.fill(tp.rust);
      ctx.strokeStyle = 'rgba(255,210,63,0.5)'; ctx.lineWidth = 1.6 * k; ctx.stroke(tp.hazard);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = Math.max(0.5, k * 0.7); ctx.stroke(tp.hi);
    }
    ctx.restore();
    if (C2.baking) C2.deckDetail(0);   // 磨损、拼板缝、包边：只在烘焙时画，逐帧画太费
  },
  diamond(x, y, w, h, z, fillOnly) {
    const ctx = C2.ctx;
    const a = C2.P(x, y, z), b = C2.P(x + w, y, z), c = C2.P(x + w, y + h, z), d = C2.P(x, y + h, z);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    if (fillOnly) ctx.fill();
  },
  // 甲板边缘的小物件：盆栽、提灯、货箱、霓虹灯柱、救生圈
  drawProp(q, T, lift) {
    const ctx = C2.ctx, s = G.s, k = C2.cam.zoom;
    if (k < 0.6 && !C2.baking) return;
    if (A.ready && C2.artProp(q, T, lift)) return;
    const z = C2.bob(T) + lift;
    const ox = q.ex ? 0.72 : 0.3, oy = q.ey ? 0.72 : 0.3;
    const p = C2.P(s.base.x + q.x + ox, s.base.y + q.y + oy, z);
    if (C2.off(p, 40)) return;
    switch (q.prop) {
      case 'plant':
        ctx.fillStyle = '#a8603c'; ctx.beginPath(); ctx.moveTo(p.x - 4 * k, p.y - 6 * k); ctx.lineTo(p.x + 4 * k, p.y - 6 * k); ctx.lineTo(p.x + 3 * k, p.y); ctx.lineTo(p.x - 3 * k, p.y); ctx.fill();
        ctx.fillStyle = '#2f7a3c'; ctx.beginPath(); ctx.arc(p.x, p.y - 11 * k, 6 * k, 0, 7); ctx.fill();
        ctx.fillStyle = '#58b05a'; ctx.beginPath(); ctx.arc(p.x - 2 * k, p.y - 13 * k, 4 * k, 0, 7); ctx.fill();
        if (q.h2 > 0.5) { ctx.fillStyle = q.h2 > 0.75 ? '#ff8fb0' : '#ffd23f'; ctx.beginPath(); ctx.arc(p.x + 2 * k, p.y - 13 * k, 1.8 * k, 0, 7); ctx.fill(); }
        break;
      case 'lantern':
        ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 20 * k); ctx.lineTo(p.x + 4 * k, p.y - 20 * k); ctx.stroke();
        ctx.fillStyle = C2.nightF > 0.2 ? '#ffd98a' : '#d8c8a0'; ctx.fillRect(p.x + 2 * k, p.y - 20 * k, 4 * k, 5 * k);
        C2.light(p.x + 4 * k, p.y - 17 * k, 22 * k, '#ffb860', 0.75 * C2.nightF);
        break;
      case 'crates':
        C2.box(s.base.x + q.x + ox - 0.16, s.base.y + q.y + oy - 0.16, 0.3, 0.3, z, 7, '#a0703c');
        C2.box(s.base.x + q.x + ox - 0.02, s.base.y + q.y + oy - 0.26, 0.2, 0.2, z, 5, '#3d7f96');
        break;
      case 'neon': {
        const col = NEONS[Math.floor(q.h2 * 30) % 3];
        ctx.strokeStyle = '#3a4250'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 22 * k); ctx.stroke();
        const on = C2.powered;
        const fl = on ? (C2.baking ? 1 : hash(Math.floor(T * 8), q.x * 7 + q.y) > 0.04 ? 1 : 0.3) : 0;
        ctx.strokeStyle = on ? col : '#59616d'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.moveTo(p.x + 3 * k, p.y - 6 * k); ctx.lineTo(p.x + 3 * k, p.y - 21 * k); ctx.stroke();
        C2.light(p.x + 3 * k, p.y - 14 * k, 20 * k, col, fl * (0.25 + 0.6 * C2.nightF));
        break;
      }
      case 'buoy':
        ctx.strokeStyle = '#e8483d'; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.ellipse(p.x, p.y - 4 * k, 5 * k, 5 * k, 0, 0, 7); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 4 * k, 5 * k, 5 * k, 0, 0.4, 1.2); ctx.stroke(); ctx.beginPath(); ctx.ellipse(p.x, p.y - 4 * k, 5 * k, 5 * k, 0, 3.5, 4.3); ctx.stroke();
        break;
    }
  },

  // ------------------------------------------------------------ 建筑
  box(x, y, w, h, z0, ht, color, opt) {
    const ctx = C2.ctx;
    const A = C2.P(x, y, z0 + ht), B = C2.P(x + w, y, z0 + ht), C = C2.P(x + w, y + h, z0 + ht), Dd = C2.P(x, y + h, z0 + ht);
    const B0 = C2.P(x + w, y, z0), C0 = C2.P(x + w, y + h, z0), D0 = C2.P(x, y + h, z0);
    ctx.fillStyle = shade(color, 0.74);
    ctx.beginPath(); ctx.moveTo(D0.x, D0.y); ctx.lineTo(C0.x, C0.y); ctx.lineTo(C.x, C.y); ctx.lineTo(Dd.x, Dd.y); ctx.fill();
    ctx.fillStyle = shade(color, 0.56);
    ctx.beginPath(); ctx.moveTo(C0.x, C0.y); ctx.lineTo(B0.x, B0.y); ctx.lineTo(B.x, B.y); ctx.lineTo(C.x, C.y); ctx.fill();
    if (ht > 22 && (!opt || !opt.flat)) { // 底部环境遮蔽
      const g = ctx.createLinearGradient(0, C.y, 0, C0.y);
      g.addColorStop(0, 'rgba(10,15,40,0)'); g.addColorStop(1, 'rgba(10,15,40,0.3)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(D0.x, D0.y); ctx.lineTo(C0.x, C0.y); ctx.lineTo(B0.x, B0.y); ctx.lineTo(B.x, B.y); ctx.lineTo(C.x, C.y); ctx.lineTo(Dd.x, Dd.y); ctx.fill();
    }
    ctx.fillStyle = (opt && opt.top) || shade(color, 1.1);
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.lineTo(C.x, C.y); ctx.lineTo(Dd.x, Dd.y); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 1;
    if (opt && opt.edge) { ctx.strokeStyle = opt.edge; ctx.stroke(); }
    else { ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.stroke(); }
    // 棱线
    ctx.strokeStyle = 'rgba(15,20,45,0.28)';
    ctx.beginPath(); ctx.moveTo(C.x, C.y); ctx.lineTo(C0.x, C0.y); ctx.stroke();
    return { A, B, C, D: Dd, B0, C0, D0 };
  },
  cyl(cx, cy, rad, z0, ht, color, topColor) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const S = C2.P(cx, cy, z0), Tp = C2.P(cx, cy, z0 + ht);
    const rx = rad * TW * 0.707 * k, ry = rad * TH * 0.707 * k;
    const g = ctx.createLinearGradient(S.x - rx, 0, S.x + rx, 0);
    g.addColorStop(0, shade(color, 0.8)); g.addColorStop(0.35, shade(color, 1.1)); g.addColorStop(1, shade(color, 0.48));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(S.x - rx, Tp.y); ctx.lineTo(S.x - rx, S.y);
    ctx.ellipse(S.x, S.y, rx, ry, 0, Math.PI, 0, true);
    ctx.lineTo(S.x + rx, Tp.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = topColor || shade(color, 1.18);
    ctx.beginPath(); ctx.ellipse(Tp.x, Tp.y, rx, ry, 0, 0, 7); ctx.fill();
    return { S, T: Tp, rx, ry };
  },
  win(p, color, lit, sz) {
    const k = C2.cam.zoom; sz = sz || 1;
    C2.ctx.fillStyle = lit ? color : 'rgba(40,60,80,0.55)';
    C2.ctx.fillRect(p.x - 1.5 * k * sz, p.y - 2 * k * sz, 3 * k * sz, 4 * k * sz);
    if (lit) C2.light(p.x, p.y, 9 * k * sz, color, 0.5);
  },

  drawBuilding(b, T, lift) {
    const ctx = C2.ctx, s = G.s, d = bdef(b), k = C2.cam.zoom;
    const bob = C2.bob(T) + lift;
    const ins = 0.08;
    const x = s.base.x + b.x + ins, y = s.base.y + b.y + ins, w = d.w - ins * 2, h = d.h - ins * 2;
    const cx = x + w / 2, cy = y + h / 2;
    const cp = C2.P(cx, cy, bob);
    if (!C2.baking && (cp.x < -260 * k || cp.x > C2.W + 260 * k || cp.y < -80 * k || cp.y > C2.H + 260 * k)) return;
    if (b.build > 0 && !C2.baking) { C2.drawConstruct(b, d, T, lift); return; }
    const night = C2.nightF > 0.35;
    const active = C2.baking || (b.eff || 0) > 0.01 || (!d.workers && !d.in && !d.idle);
    const moving = G.moving && !C2.baking;
    const col = d.color;
    const sel = G.selected && G.selected.kind === 'building' && G.selected.id === b.id;
    const st = d.style;
    const neon = NEONS[b.id % 5];
    let f;
    if (d.sp) SP.building(b, d, x, y, w, h, bob, T, active);   // 第二部的建筑
    else if (!(A.ready && C2.artBuilding(b, d, T, bob, active, moving))) switch (st) {
      case 'house': {
        f = C2.box(x, y, w, h, bob, d.ht * 0.6, '#efe4cf');
        const rh = d.ht * 0.55, roof = b.type === 'kitchen' ? '#d0603e' : ['#c8553d', '#3d8fa0', '#d07a3d'][b.id % 3];
        const z = bob + d.ht * 0.6;
        const R1 = C2.P(x - 0.06, cy, z + rh), R2 = C2.P(x + w + 0.06, cy, z + rh);
        const eD = C2.P(x - 0.06, y + h + 0.1, z - 2), eC = C2.P(x + w + 0.06, y + h + 0.1, z - 2), eB = C2.P(x + w + 0.06, y - 0.1, z - 2);
        ctx.fillStyle = shade(roof, 0.98);
        ctx.beginPath(); ctx.moveTo(eD.x, eD.y); ctx.lineTo(eC.x, eC.y); ctx.lineTo(R2.x, R2.y); ctx.lineTo(R1.x, R1.y); ctx.fill();
        // 瓦片纹
        ctx.strokeStyle = shade(roof, 0.75); ctx.lineWidth = 0.8;
        ctx.beginPath(); for (let i = 1; i < 4; i++) { const t = i / 4; ctx.moveTo(eD.x + (R1.x - eD.x) * t, eD.y + (R1.y - eD.y) * t); ctx.lineTo(eC.x + (R2.x - eC.x) * t, eC.y + (R2.y - eC.y) * t); } ctx.stroke();
        ctx.fillStyle = '#e8dcc4';
        ctx.beginPath(); ctx.moveTo(f.C.x, f.C.y); ctx.lineTo(f.B.x, f.B.y); ctx.lineTo(R2.x, R2.y); ctx.fill();
        ctx.fillStyle = shade(roof, 0.7);
        ctx.beginPath(); ctx.moveTo(eC.x, eC.y); ctx.lineTo(R2.x, R2.y); ctx.lineTo(eB.x, eB.y); ctx.lineTo(eB.x, eB.y + 2 * k); ctx.lineTo(R2.x, R2.y + 3 * k); ctx.lineTo(eC.x, eC.y + 2 * k); ctx.fill();
        for (let i = 0; i < 2; i++) C2.win(C2.P(x + w * (0.3 + i * 0.4), y + h, bob + d.ht * 0.3), '#ffd98a', night);
        // 门
        const dp = C2.P(x + w * 0.5, y + h, bob); ctx.fillStyle = '#8a5a3a'; ctx.fillRect(dp.x - 2.5 * k, dp.y - 9 * k, 5 * k, 9 * k);
        C2.chimneySmoke(C2.P(x + w * 0.75, cy, z + rh * 0.6), 0.3);
        // 窗台花箱
        const fp = C2.P(x + w * 0.3, y + h, bob + d.ht * 0.3 - 4); ctx.fillStyle = '#4fa34d'; ctx.fillRect(fp.x - 3 * k, fp.y, 6 * k, 2 * k); ctx.fillStyle = '#ff8fb0'; ctx.fillRect(fp.x - 1 * k, fp.y - 1 * k, 2 * k, 2 * k);
        break;
      }
      case 'hut': {
        f = C2.box(x + 0.1, y + 0.1, w - 0.2, h - 0.2, bob, 8, '#c9a66b');
        const apex = C2.P(cx, cy, bob + d.ht + 6);
        ctx.fillStyle = '#d8b45a';
        ctx.beginPath(); ctx.moveTo(f.D.x - 2 * k, f.D.y + 2); ctx.lineTo(f.C.x, f.C.y + 3); ctx.lineTo(apex.x, apex.y); ctx.fill();
        ctx.fillStyle = '#b8943f';
        ctx.beginPath(); ctx.moveTo(f.C.x, f.C.y + 3); ctx.lineTo(f.B.x + 2 * k, f.B.y + 2); ctx.lineTo(apex.x, apex.y); ctx.fill();
        ctx.strokeStyle = 'rgba(120,90,30,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(apex.x, apex.y); ctx.lineTo(f.D.x + (f.C.x - f.D.x) * i / 4, f.D.y + (f.C.y - f.D.y) * i / 4 + 2); } ctx.stroke();
        C2.light(f.C.x, f.C.y, 20 * k, '#ffb860', 0.6 * C2.nightF);
        break;
      }
      case 'tower': {
        f = C2.box(x, y, w, h, bob, d.ht, col, { edge: night ? neon : null });
        const rows = Math.floor(d.ht / 9);
        for (let r = 1; r < rows; r++) for (let i = 0; i < d.w * 2; i++) {
          if (hash(b.id * 31 + r, i) < 0.3) continue;
          C2.win(C2.P(x + w * (i + 0.5) / (d.w * 2), y + h, bob + r * 9), hash(r, i + b.id) < 0.2 ? neon : '#ffe3a0', night, 0.8);
          if (i < d.h * 2) C2.win(C2.P(x + w, y + h * (1 - (i + 0.5) / (d.h * 2)), bob + r * 9), '#ffe3a0', night && hash(i, r * 3) > 0.4, 0.8);
        }
        // 竖排霓虹招牌
        const p1 = C2.P(x + w, y + h, bob + d.ht * 0.3), p2 = C2.P(x + w, y + h, bob + d.ht * 0.85);
        ctx.strokeStyle = neon; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        C2.light((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, 30 * k, neon, night ? 0.8 : 0.25);
        // 全息广告牌
        const hp = C2.P(cx, cy, bob + d.ht + 26 + Math.sin(T * 1.5 + b.id) * 2);
        const hw2 = 15 * k * Math.min(2, d.w * 0.7), hh2 = 9 * k;
        const hc = NEONS[(b.id + 1) % 3];
        ctx.fillStyle = hexA(hc, 0.16 + 0.2 * C2.nightF); ctx.fillRect(hp.x - hw2, hp.y - hh2, hw2 * 2, hh2 * 2);
        ctx.strokeStyle = hexA(hc, 0.8); ctx.lineWidth = 1; ctx.strokeRect(hp.x - hw2, hp.y - hh2, hw2 * 2, hh2 * 2);
        ctx.fillStyle = hexA('#ffffff', 0.75);
        for (let i = 0; i < 3; i++) { const bw = hw2 * (0.5 + hash(b.id + i, Math.floor(T * 1.5)) * 1.1); ctx.fillRect(hp.x - hw2 * 0.8, hp.y - hh2 * 0.6 + i * hh2 * 0.5, bw, 1.6 * k); }
        C2.light(hp.x, hp.y, 34 * k, hc, 0.3 + 0.5 * C2.nightF);
        // 楼顶花园
        const tp = C2.P(cx, cy, bob + d.ht);
        C2.tree(tp.x - 8 * k, tp.y + 2 * k, 0.6); C2.tree(tp.x + 9 * k, tp.y + 4 * k, 0.45);
        C2.antenna(C2.P(x + w * 0.8, y + h * 0.2, bob + d.ht), 14, T, b);
        break;
      }
      case 'chimney': case 'furnace': {
        f = C2.box(x, y, w, h, bob, d.ht * 0.5, col);
        const n = st === 'furnace' ? 1 : Math.min(3, Math.ceil(d.w / 2));
        for (let i = 0; i < n; i++) {
          const px = x + w * (n === 1 ? 0.3 : 0.2 + i * 0.6 / (n - 1)), py = y + h * 0.35;
          const c2 = C2.cyl(px, py, 0.18, bob + d.ht * 0.5, d.ht * 0.7, '#d8d0c8');
          ctx.fillStyle = '#c8452d';
          ctx.fillRect(c2.S.x - c2.rx, c2.T.y + 2 * k, c2.rx * 2, 4 * k);
          if (active) C2.chimneySmoke(c2.T, 1);
          C2.light(c2.T.x, c2.T.y + 2, 5 * k, '#ff3030', C2.blink(3, i, 0.15, 0.9));
        }
        // 管道
        const pa = C2.P(x + w * 0.7, y + h, bob + d.ht * 0.42), pb = C2.P(x + w, y + h, bob + d.ht * 0.42);
        ctx.strokeStyle = '#c8a060'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.lineTo(pb.x, pb.y + d.ht * 0.3 * k); ctx.stroke();
        if (st === 'furnace' && active) {
          const fp = C2.P(x + w * 0.5, y + h, bob + 6);
          ctx.fillStyle = '#ffb347'; ctx.fillRect(fp.x - 5 * k, fp.y - 6 * k, 10 * k, 6 * k);
          C2.light(fp.x, fp.y, 36 * k, '#ff7b2d', C2.pulse(9, b.id, 0.7, 0.2));
        }
        for (let i = 0; i < d.w; i++) C2.win(C2.P(x + w * (i + 0.5) / d.w, y + h, bob + d.ht * 0.25), '#ffcc70', night);
        break;
      }
      case 'cooling': {
        f = C2.box(x, y, w, h, bob, 14, '#c9d2d6', { edge: night ? '#00f0ff' : null });
        for (let i = 0; i < 2; i++) {
          const p = C2.P(x + w * (0.3 + i * 0.42), y + h * 0.45, bob + 14), hgt = d.ht * k * 1.1, rb = 26 * k, rt = 16 * k, rm = 13 * k;
          const g = ctx.createLinearGradient(p.x - rb, 0, p.x + rb, 0);
          g.addColorStop(0, '#d9e2e6'); g.addColorStop(0.45, '#f6f9fa'); g.addColorStop(1, '#93a6b0');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(p.x - rb, p.y);
          ctx.quadraticCurveTo(p.x - rm, p.y - hgt * 0.6, p.x - rt, p.y - hgt);
          ctx.lineTo(p.x + rt, p.y - hgt);
          ctx.quadraticCurveTo(p.x + rm, p.y - hgt * 0.6, p.x + rb, p.y);
          ctx.ellipse(p.x, p.y, rb, rb * 0.4, 0, 0, Math.PI); ctx.fill();
          ctx.fillStyle = '#7f9099'; ctx.beginPath(); ctx.ellipse(p.x, p.y - hgt, rt, rt * 0.4, 0, 0, 7); ctx.fill();
          ctx.strokeStyle = hexA('#e8483d', 0.8); ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.ellipse(p.x, p.y - hgt * 0.86, rt * 0.93, rt * 0.36, 0, 0.1, Math.PI - 0.1); ctx.stroke();
          if (active) C2.chimneySmoke({ x: p.x, y: p.y - hgt }, 2.2);
        }
        for (let i = 0; i < d.w; i++) C2.win(C2.P(x + w * (i + 0.5) / d.w, y + h, bob + 7), '#7df9ff', night, 0.8);
        C2.light(f.C.x, f.C.y - 8, 26 * k, '#00f0ff', night ? 0.6 : 0.15);
        break;
      }
      case 'reactor': case 'dome': {
        f = C2.box(x, y, w, h, bob, st === 'dome' ? 12 : d.ht * 0.5, col, { edge: st === 'dome' ? '#c9a8ff' : '#7df9ff' });
        const p = C2.P(cx, cy, bob + (st === 'dome' ? 12 : d.ht * 0.5));
        const rr = Math.min(d.w, d.h) * 20 * k * (st === 'dome' ? 1.2 : 0.8);
        const g = ctx.createRadialGradient(p.x - rr * 0.3, p.y - rr * 0.6, 2, p.x, p.y - rr * 0.3, rr * 1.1);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, st === 'dome' ? '#e7c6ff' : '#bff6ff'); g.addColorStop(1, st === 'dome' ? '#7a4cff' : '#38a8c8');
        ctx.fillStyle = g;
        const rxx = rr * (st === 'dome' ? Math.max(d.w, d.h) / 2.2 : 1);
        ctx.beginPath(); ctx.ellipse(p.x, p.y, rxx, rr * 0.9, 0, Math.PI, 0); ctx.fill();
        // 等离子环
        ctx.strokeStyle = hexA('#ffffff', 0.5); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(p.x, p.y - rr * 0.3, rxx * 0.7, rr * 0.25, 0, T * 2, T * 2 + 4.5); ctx.stroke();
        C2.light(p.x, p.y - rr * 0.4, rr * 2.5, st === 'dome' ? '#c77dff' : '#4ff0ff', (night ? 0.9 : 0.35) * (active ? 1 : 0.3) * C2.pulse(2, b.id, 0.8, 0.2));
        break;
      }
      case 'greenhouse': {
        f = C2.box(x, y, w, h, bob, 6, '#d8d0b8');
        const z = bob + 6;
        for (let i = 0; i < 12; i++) {
          const p = C2.P(x + 0.2 + hash(b.id, i) * (w - 0.4), y + 0.2 + hash(i, b.id) * (h - 0.4), z + 3);
          ctx.fillStyle = ['#3e9e4a', '#76c25a', '#e0503a', '#f2c94c'][i % 4];
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.5 * k, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 0.55;
        const gf = C2.box(x + 0.05, y + 0.05, w - 0.1, h - 0.1, z, d.ht - 6, '#bff5d8', { top: 'rgba(225,255,240,0.75)', edge: 'rgba(255,255,255,0.9)', flat: true });
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.8; ctx.beginPath();
        for (let i = 1; i < d.w * 2; i++) { const a = C2.P(x + w * i / (d.w * 2), y + 0.05, z + d.ht - 6), c2 = C2.P(x + w * i / (d.w * 2), y + h - 0.05, z + d.ht - 6); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
        ctx.stroke(); void gf;
        if (active) C2.light(f.C.x, f.C.y - 10 * k, 44 * k, '#ff5cf0', 0.55 * C2.nightF); // 植物生长灯
        break;
      }
      case 'tank': case 'silo': {
        f = C2.box(x, y, w, h, bob, 4, '#8a8f94');
        const n = Math.max(1, Math.round(d.w * d.h / 2));
        const per = Math.ceil(n / Math.max(1, Math.min(d.w, n)));
        for (let i = 0; i < n; i++) {
          const colN = Math.min(d.w, n);
          const px = x + w * ((i % colN) + 0.5) / colN, py = y + h * (Math.floor(i / colN) + 0.5) / per;
          const c2 = C2.cyl(px, py, Math.min(w / colN, h / per) * 0.36, bob + 4, d.ht, col);
          ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(c2.S.x, c2.S.y - d.ht * k * 0.5, c2.rx, c2.ry, 0, 0.2, Math.PI - 0.2); ctx.stroke();
        }
        if (b.type === 'nukefab' || b.type === 'refinery') C2.light(f.C.x, f.C.y - 10 * k, 24 * k, b.type === 'nukefab' ? '#7dff6a' : '#c77dff', night ? 0.7 : 0.25);
        break;
      }
      case 'turret': {
        f = C2.box(x, y, w, h, bob, d.ht * 0.5, col);
        const p = C2.P(cx, cy, bob + d.ht * 0.5);
        let ang = T * 0.5 + b.id;
        const bt = s.battle && World.get(s.battle.eid);
        if (bt) { const q = C2.P(bt.x, bt.y, 0); ang = Math.atan2(q.y - p.y, q.x - p.x); }
        ctx.fillStyle = shade(col, 1.25);
        ctx.beginPath(); ctx.arc(p.x, p.y - 3 * k, 6 * k * Math.min(d.w, 1.5), 0, 7); ctx.fill();
        ctx.strokeStyle = b.type === 'bow' ? '#6a4a2a' : '#30363c'; ctx.lineWidth = (b.type === 'plasma' ? 5 : 3) * k; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y - 3 * k); ctx.lineTo(p.x + Math.cos(ang) * 14 * k, p.y - 3 * k + Math.sin(ang) * 8 * k); ctx.stroke();
        if (b.type === 'plasma') C2.light(p.x, p.y, 26 * k, '#d07bff', C2.pulse(4, b.id, 0.6, 0.3));
        if (b.type === 'bow') { const fp = C2.P(cx, cy, bob + d.ht + 10); ctx.fillStyle = '#6a4a2a'; ctx.fillRect(fp.x - 1, fp.y, 1.5, 12 * k); ctx.fillStyle = '#c8453d'; ctx.beginPath(); ctx.moveTo(fp.x, fp.y); ctx.lineTo(fp.x + 8 * k, fp.y + 2 * k + Math.sin(T * 5) * k); ctx.lineTo(fp.x, fp.y + 5 * k); ctx.fill(); }
        break;
      }
      case 'sail': {
        f = C2.box(x + 0.3, y + 0.3, w - 0.6, h - 0.6, bob, 4, '#8a6a4a');
        const base = C2.P(cx, cy, bob + 4), top = C2.P(cx, cy, bob + 58);
        ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        const bil = (moving ? 11 : 4) * k * (0.8 + 0.2 * Math.sin(T * 2 + b.id));
        const sg = ctx.createLinearGradient(top.x, 0, top.x + 26 * k, 0); sg.addColorStop(0, '#fbf4e2'); sg.addColorStop(1, '#e6d8b8');
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.moveTo(top.x, top.y + 3 * k); ctx.quadraticCurveTo(top.x + 15 * k + bil, top.y + 22 * k, top.x + 2 * k, base.y - 8 * k);
        ctx.lineTo(top.x, base.y - 8 * k); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(160,120,80,0.5)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#e8483d'; ctx.beginPath(); ctx.moveTo(top.x, top.y - 7 * k); ctx.lineTo(top.x + 8 * k, top.y - 5 * k + Math.sin(T * 6) * k); ctx.lineTo(top.x, top.y - 2 * k); ctx.fill();
        break;
      }
      case 'engine': {
        f = C2.box(x, y, w, h, bob, d.ht, col);
        const p = C2.P(x + w * 0.5, y + h, bob + d.ht * 0.5);
        ctx.fillStyle = '#1c2026'; ctx.beginPath(); ctx.arc(p.x, p.y, 4.5 * k * d.w, 0, 7); ctx.fill();
        if (moving) {
          ctx.strokeStyle = '#ccc'; ctx.lineWidth = 2 * k; const a = T * 20;
          ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * 4 * k * d.w, p.y + Math.sin(a) * 2 * k); ctx.lineTo(p.x - Math.cos(a) * 4 * k * d.w, p.y - Math.sin(a) * 2 * k); ctx.stroke();
          if (Math.random() < 0.3 && G.heading) G.particles.push({ x: s.base.x + b.x + 0.5 - G.heading.x * 0.8, y: s.base.y + b.y + 0.5 - G.heading.y * 0.8, z: 0, vx: -G.heading.x * 0.5 + rand(-0.2, 0.2), vy: -G.heading.y * 0.5 + rand(-0.2, 0.2), vz: 0, life: 1.4, max: 1.4, size: 3, c: '255,255,255', type: 'wake' });
        }
        C2.light(p.x, p.y, 13 * k, b.type === 'nprop' ? '#7dff6a' : b.type === 'diesel' ? '#ff9f43' : '#00f0ff', night ? 0.7 : 0.2);
        break;
      }
      case 'agrav': {
        f = C2.box(x, y, w, h, bob, d.ht * 0.5, col, { edge: '#c9a8ff' });
        const p = C2.P(cx, cy, bob + d.ht * 0.5 + 12 + Math.sin(T * 2 + b.id) * 4);
        ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 3 * k;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 26 * k, 11 * k, 0, 0, 7); ctx.stroke();
        ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 1.5 * k;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 18 * k, 7 * k, 0, T * 3, T * 3 + 4); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, 3 * k, 0, 7); ctx.fill();
        C2.light(p.x, p.y, 54 * k, '#a56bff', 0.8);
        break;
      }
      case 'bridge': {
        f = C2.box(x, y, w, h, bob, d.ht * 0.4, '#c8d4ea', { edge: '#00f0ff' });
        C2.box(x + 0.5, y + 0.5, w - 1, h - 1, bob + d.ht * 0.4, d.ht * 0.6, '#e8eeff', { edge: night ? '#ff3df2' : null });
        for (let i = 0; i < 6; i++) C2.win(C2.P(x + 0.5 + (w - 1) * (i + 0.5) / 6, y + h - 0.5, bob + d.ht * 0.75), '#7df9ff', true, 0.8);
        for (let i = 0; i < 5; i++) C2.win(C2.P(x + w * (i + 0.5) / 5, y + h, bob + d.ht * 0.2), '#ffe3a0', night, 0.8);
        C2.antenna(C2.P(cx, cy, bob + d.ht), 30, T, b);
        C2.dish(C2.P(cx - 0.5, cy + 0.3, bob + d.ht), T);
        break;
      }
      case 'antenna': case 'server': case 'academy': case 'factory': case 'crane': case 'arc': {
        const hf = st === 'crane' ? 0.4 : 0.8;
        f = C2.box(x, y, w, h, bob, d.ht * hf, col, { edge: night && st !== 'academy' ? neon : null });
        const zt = bob + d.ht * hf;
        for (let i = 0; i < d.w * 2; i++) C2.win(C2.P(x + w * (i + 0.5) / (d.w * 2), y + h, bob + d.ht * hf * 0.5), st === 'server' ? '#4ff0ff' : '#ffe3a0', night || st === 'server', 0.9);
        if (st === 'antenna') { C2.antenna(C2.P(x + w * 0.7, y + h * 0.3, zt), 24, T, b); C2.dish(C2.P(x + w * 0.3, y + h * 0.5, zt), T); }
        if (st === 'server') {
          for (let i = 0; i < 5; i++) C2.light(f.C.x - (8 + i * 6) * k, f.C.y - (10 + (i % 2) * 6) * k, 6 * k, hash(i + b.id, Math.floor(T * 4)) > 0.5 ? '#00f0ff' : '#7dff6a', 0.9);
          C2.box(x + 0.2, y + 0.2, 0.5, 0.5, zt, 6, '#2a3550'); C2.box(x + w - 0.7, y + h - 0.8, 0.5, 0.5, zt, 6, '#2a3550');
        }
        if (st === 'academy') {
          const p = C2.P(cx, cy, zt); ctx.fillStyle = '#b8a8e8'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 15 * k, 13 * k, 0, Math.PI, 0); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(p.x - 4 * k, p.y - 6 * k, 5 * k, 3 * k, -0.5, 0, 7); ctx.fill();
          ctx.fillStyle = '#ffd23f'; ctx.fillRect(p.x - 1, p.y - 23 * k, 2, 10 * k);
          // 门廊立柱
          for (let i = 0; i < 4; i++) { const cpp = C2.P(x + w * (0.2 + i * 0.2), y + h, bob); ctx.fillStyle = '#efeaff'; ctx.fillRect(cpp.x - 1.2 * k, cpp.y - d.ht * 0.55 * k, 2.4 * k, d.ht * 0.55 * k); }
        }
        if (st === 'factory') {
          for (let i = 0; i < d.w; i++) { const p = C2.P(x + w * (i + 0.5) / d.w, cy, zt); ctx.fillStyle = shade(col, 1.3); ctx.beginPath(); ctx.moveTo(p.x - 10 * k, p.y + 4 * k); ctx.lineTo(p.x, p.y - 8 * k); ctx.lineTo(p.x + 4 * k, p.y + 6 * k); ctx.fill(); }
        }
        if (st === 'crane') {
          const p = C2.P(x + w * 0.2, y + h * 0.2, zt), tp = C2.P(x + w * 0.2, y + h * 0.2, zt + 50), arm = C2.P(x + w * 0.95, y + h * 0.6, zt + 50);
          ctx.strokeStyle = '#ffc83d'; ctx.lineWidth = 3 * k;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tp.x, tp.y); ctx.lineTo(arm.x, arm.y); ctx.stroke();
          const hook = C2.P(x + w * 0.95, y + h * 0.6, zt + 25 + Math.sin(T) * 8);
          ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(arm.x, arm.y); ctx.lineTo(hook.x, hook.y); ctx.stroke();
          C2.light(arm.x, arm.y, 6 * k, '#ff3030', C2.blink(3, 0, 0.2, 1));
          if (s.queues.shipyard.length && !C2.baking) { C2.box(cx - 0.5, cy, 1, 0.8, zt, 5, '#5f8796'); if (Math.random() < 0.15) C2.light(C2.P(cx, cy + 0.4, zt + 6).x, C2.P(cx, cy + 0.4, zt + 6).y, 14 * k, '#bfe8ff', 1); }
        }
        if (st === 'arc' && active) {
          const p = C2.P(cx, cy, zt + 4);
          ctx.strokeStyle = '#9ff4ff'; ctx.lineWidth = P2() ? 1.5 : 2.5;
          ctx.beginPath(); ctx.moveTo(p.x - 10 * k, p.y); for (let i = 0; i < 5; i++) ctx.lineTo(p.x - 10 * k + i * 5 * k, p.y - rand(2, 12) * k); ctx.stroke();
          C2.light(p.x, p.y, 32 * k, '#6fd3ff', 0.7);
        }
        break;
      }
      case 'battery': {
        f = C2.box(x, y, w, h, bob, d.ht, '#2a3a44');
        const lvl = C2.baking ? 0.7 : clamp(getR('power') / Math.max(1, cap('power')), 0, 1);
        const p1 = C2.P(x + w * 0.2, y + h, bob + 2), p2 = C2.P(x + w * 0.2, y + h, bob + 2 + (d.ht - 4) * lvl);
        ctx.strokeStyle = col; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        C2.light(p2.x, (p1.y + p2.y) / 2, 14 * k, col, night ? 0.8 : 0.3);
        break;
      }
      case 'rain': {
        f = C2.box(x + 0.35, y + 0.35, w - 0.7, h - 0.7, bob, 6, '#4f9fc0');
        const z = bob + d.ht + 4;
        const a = C2.P(x, y, z + 4), bb = C2.P(x + w, y, z), c2 = C2.P(x + w, y + h, z + 4), dd = C2.P(x, y + h, z), m = C2.P(cx, cy, bob + 6);
        ctx.fillStyle = 'rgba(140,205,240,0.85)';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(bb.x, bb.y); ctx.lineTo(m.x, m.y); ctx.fill();
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(dd.x, dd.y); ctx.lineTo(m.x, m.y); ctx.fill();
        ctx.fillStyle = 'rgba(90,160,210,0.88)';
        ctx.beginPath(); ctx.moveTo(dd.x, dd.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(m.x, m.y); ctx.fill();
        ctx.fillStyle = 'rgba(70,140,195,0.88)';
        ctx.beginPath(); ctx.moveTo(bb.x, bb.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(m.x, m.y); ctx.fill();
        ctx.strokeStyle = '#7a5030'; ctx.lineWidth = 1.2;
        for (const q of [[x, y, a], [x + w, y, bb], [x + w, y + h, c2], [x, y + h, dd]]) { const g0 = C2.P(q[0], q[1], bob); ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(q[2].x, q[2].y); ctx.stroke(); }
        break;
      }
      case 'bench': {
        C2.box(x + 0.15, y + 0.25, 0.1, 0.1, bob, 8, '#7a5030'); C2.box(x + w - 0.25, y + h - 0.35, 0.1, 0.1, bob, 8, '#7a5030');
        f = C2.box(x + 0.1, y + 0.2, w - 0.2, h - 0.4, bob + 8, 3, '#b07a4a');
        const p = C2.P(cx, cy, bob + 11);
        ctx.fillStyle = '#9aa'; ctx.fillRect(p.x - 6 * k, p.y - 2 * k, 5 * k, 2 * k);
        ctx.fillStyle = '#e8d9a0'; ctx.fillRect(p.x + 1 * k, p.y - 3 * k, 6 * k, 4 * k);
        ctx.fillStyle = '#00f0ff'; ctx.fillRect(p.x + 2 * k, p.y - 2.4 * k, 4 * k, 1 * k);
        C2.light(p.x + 4 * k, p.y - 2 * k, 12 * k, '#00f0ff', 0.25 + 0.4 * C2.nightF);
        break;
      }
      case 'rack': {
        C2.box(x + 0.1, y + 0.1, 0.08, 0.08, bob, d.ht + 6, '#7a5030'); C2.box(x + w - 0.18, y + h - 0.18, 0.08, 0.08, bob, d.ht + 6, '#7a5030');
        const a = C2.P(x + 0.14, y + 0.14, bob + d.ht + 6), c2 = C2.P(x + w - 0.14, y + h - 0.14, bob + d.ht + 6);
        ctx.strokeStyle = '#7a5030'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); ctx.stroke();
        for (let i = 1; i < 4; i++) { const px = a.x + (c2.x - a.x) * i / 4, py = a.y + (c2.y - a.y) * i / 4; ctx.fillStyle = '#c0d0d8'; ctx.beginPath(); ctx.ellipse(px, py + 5 * k, 2 * k, 5 * k, Math.sin(T * 2 + i) * 0.15, 0, 7); ctx.fill(); }
        f = { C: C2.P(x + w, y + h, bob) };
        break;
      }
      case 'net': {
        const a = C2.P(x + 0.1, y + 0.1, bob + 12), c2 = C2.P(x + w - 0.1, y + h - 0.1, bob + 12), a0 = C2.P(x + 0.1, y + 0.1, bob), c0 = C2.P(x + w - 0.1, y + h - 0.1, bob);
        ctx.strokeStyle = '#7a5030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a.x, a.y); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c2.x, c2.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(230,220,180,0.8)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); for (let i = 0; i <= 4; i++) { ctx.moveTo(a.x + (c2.x - a.x) * i / 4, a.y + (c2.y - a.y) * i / 4); ctx.lineTo(a0.x + (c0.x - a0.x) * i / 4, a0.y + (c0.y - a0.y) * i / 4 + 8 * k); }
        ctx.moveTo(a.x, a.y + 6 * k); ctx.lineTo(c2.x, c2.y + 6 * k); ctx.stroke();
        f = { C: c0 };
        break;
      }
      case 'box': {
        if (d.w === 1 && d.h === 1) {
          f = C2.box(x + 0.15, y + 0.15, w - 0.3, h - 0.3, bob, d.ht, col, { edge: 'rgba(60,30,10,0.5)' });
          C2.box(x + 0.3, y + 0.25, 0.35, 0.35, bob + d.ht, 6, shade(col, 1.15));
        } else {
          f = C2.box(x, y, w, h, bob, d.ht, col);
          const p = C2.P(x + w * 0.5, y + h, bob + d.ht * 0.4);
          ctx.fillStyle = 'rgba(30,30,30,0.6)'; ctx.fillRect(p.x - 8 * k, p.y - 6 * k, 16 * k, 10 * k);
          ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 0.8; ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(p.x - 8 * k, p.y - 6 * k + i * 2.5 * k); ctx.lineTo(p.x + 8 * k, p.y - 6 * k + i * 2.5 * k); } ctx.stroke();
          C2.light(p.x, p.y - 10 * k, 12 * k, '#ffd23f', 0.6 * C2.nightF);
          if (b.type === 'coldstore') C2.light(f.C.x, f.C.y - 8 * k, 20 * k, '#9fe8ff', 0.3 + 0.4 * C2.nightF);
        }
        break;
      }
      case 'plate': { f = C2.box(x, y, w, h, bob, d.ht, col, { edge: '#c0d0e0' }); break; }
      case 'pad': {
        f = C2.box(x, y, w, h, bob, 6, '#3a4250', { edge: '#00f0ff' });
        const p = C2.P(cx, cy, bob + 6);
        ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.ellipse(p.x, p.y, 20 * k, 10 * k, 0, 0, 7); ctx.stroke();
        ctx.fillStyle = '#ffd23f'; ctx.font = `bold ${12 * k}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('H', p.x, p.y + 4 * k);
        for (let i = 0; i < 3; i++) {
          const a = T * 1.5 + i * 2.1, q = C2.P(cx + Math.cos(a) * 1.2, cy + Math.sin(a) * 1.2, bob + 30 + i * 6);
          ctx.fillStyle = '#222'; ctx.fillRect(q.x - 4 * k, q.y - 1, 8 * k, 2);
          C2.light(q.x, q.y, 7 * k, i % 2 ? '#ff3df2' : '#00f0ff', 0.9);
        }
        break;
      }
      case 'ranch': {
        f = C2.box(x, y, w, h, bob, 2, '#8cc35a', { top: '#9bd36a', flat: true });
        ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 1.2;
        const a = C2.P(x, y + h, bob + 7), b2 = C2.P(x + w, y + h, bob + 7), c2 = C2.P(x + w, y, bob + 7);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(c2.x, c2.y);
        for (let i = 0; i <= 4; i++) { const px = a.x + (b2.x - a.x) * i / 4, py = a.y + (b2.y - a.y) * i / 4; ctx.moveTo(px, py); ctx.lineTo(px, py + 6 * k); }
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const q = C2.P(x + 0.4 + (w - 0.8) * hash(b.id, i) + Math.sin(T * 0.3 + i) * 0.15, y + 0.4 + (h - 0.8) * hash(i, b.id), bob + 4);
          ctx.fillStyle = '#f4f0e8'; ctx.beginPath(); ctx.ellipse(q.x, q.y, 5 * k, 3.5 * k, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(q.x + 4 * k, q.y - 2 * k, 1.8 * k, 0, 7); ctx.fill();
        }
        break;
      }
      default: f = C2.box(x, y, w, h, bob, d.ht, col);
    }
    if (C2.baking) return;
    if (d.lv && b.lvl > 1) { const q = C2.P(s.base.x + b.x + d.w, s.base.y + b.y + d.h, bob); for (let i = 0; i < b.lvl; i++) { const x = q.x + (i - (b.lvl - 1) / 2) * 7 * k, y = q.y - 7 * k; ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x, y, 2.2 * k, 0, 7); ctx.fill(); C2.light(x, y, 6 * k, '#ffd23f', 0.7); } }   // 升过级：前角上几颗金灯
    // 状态指示
    const top = C2.P(cx, cy, bob + d.ht + 18);
    if (!b.on) C2.badge(top, '⏸');
    else if (b.nopath) C2.badge(top, '🚧', '#b8651f');
    else if (b.resting) C2.badge(top, '💤', 'rgba(50,60,110,0.85)');
    else if (d.workers && b.staff < d.workers) C2.badge(top, '👷', '#ff8f3d');
    else if (b.unpowered) C2.badge(top, '⚡', '#ff3d6b');
    else if (b.starved && (d.in || d.out)) C2.badge(top, '⚠', '#d8a800');
    if (sel) {
      ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]); ctx.lineDashOffset = -T * 12; C2.diamond(s.base.x + b.x, s.base.y + b.y, d.w, d.h, bob); ctx.stroke(); ctx.setLineDash([]);
    }
    if (G.mode === 'movepick' && G.hover && G.hover.b === b.id) {
      ctx.fillStyle = 'rgba(0,240,255,0.3)'; C2.diamond(s.base.x + b.x, s.base.y + b.y, d.w, d.h, bob + d.ht, true);
    }
    if (G.mode === 'demolish' && G.hover && G.hover.b === b.id) {
      ctx.fillStyle = 'rgba(255,40,80,0.35)'; C2.diamond(s.base.x + b.x, s.base.y + b.y, d.w, d.h, bob + d.ht, true);
    }
  },
  // ------------------------------------------------------------ 施工动画
  // 成品自下而上显形：施工线以下是建好的部分，以上是虚影，线上有焊花。
  // 求生类建筑是废土做法（木脚手架、暖色火星、淡淡的实物虚影）；其余是硬科幻做法（青色全息虚影 + 扫描亮线）。
  // 建筑贴图在画布里占多大（逻辑像素，原点 = 占地菱形的北角）：素材的画布可能比程序化估算的更高
  bldBox(type, rot) {
    const d = rdef(type, rot);
    const b = { ix0: -d.h * 32 - 28, ix1: d.w * 32 + 28, iy0: -(d.ht * 1.25 + 82), iy1: (d.w + d.h) * 16 + 16 };
    if (A.ready) for (const kk of [type, type + '_r0', type + '_r1']) {
      const m = A.d.bld[kk];
      if (m && m.fp[0] === d.w && m.fp[1] === d.h) { b.ix0 = Math.min(b.ix0, -m.a[0] - 8); b.ix1 = Math.max(b.ix1, m.cv[0] - m.a[0] + 8); b.iy0 = Math.min(b.iy0, -m.a[1] - 12); b.iy1 = Math.max(b.iy1, m.cv[1] - m.a[1] + 8); }
    }
    return b;
  },
  // 一张烘焙好的建筑贴图里，每一行（按逻辑像素）不透明的部分从哪到哪：施工线画多宽、焊花落在哪，都看这个
  spanInfo(cv, Z) {
    const w = cv.width, h = cv.height, n = Math.max(1, Math.floor(h / Z));
    const L = new Float32Array(n).fill(-1), Rt = new Float32Array(n).fill(-1);
    const out = { cv, Z, L, R: Rt, top: 0, bot: n, w: w / Z, h: h / Z };
    let px;
    try { px = new Uint32Array(cv.getContext('2d').getImageData(0, 0, w, h).data.buffer); } catch (e) { return out; }
    let top = -1, bot = -1;
    for (let j = 0; j < n; j++) {
      const row = Math.min(h - 1, Math.floor((j + 0.5) * Z)) * w;
      let l = 0; while (l < w && (px[row + l] >>> 24) < 40) l++;
      if (l === w) continue;
      let q = w - 1; while ((px[row + q] >>> 24) < 40) q--;
      L[j] = l / Z; Rt[j] = (q + 1) / Z;
      if (top < 0) top = j;
      bot = j + 1;
    }
    if (top >= 0) { out.top = top; out.bot = bot; }
    return out;
  },
  // 施工线在贴图的第几行（逻辑像素）、那一行从哪到哪
  consLine(info, prog) {
    const cut = info.bot - (info.bot - info.top) * prog;
    let j = clamp(Math.floor(cut), info.top, info.bot - 1);
    while (j < info.bot - 1 && info.L[j] < 0) j++;
    return { cut, l: info.L[j], r: info.R[j] };
  },
  // 全息虚影：同一个轮廓染成青色（保留明暗），再隔行抽淡。Z = 贴图每逻辑像素多少像素
  holoCanvas(cv, Z) {
    const ho = document.createElement('canvas'); ho.width = cv.width; ho.height = cv.height;
    const x = ho.getContext('2d'), st = Math.max(2, Math.round(Z * 1.5));
    x.drawImage(cv, 0, 0);
    x.globalCompositeOperation = 'color'; x.fillStyle = '#2fd8ff'; x.fillRect(0, 0, ho.width, ho.height);
    x.globalCompositeOperation = 'lighter'; x.fillStyle = 'rgba(40,150,190,0.45)'; x.fillRect(0, 0, ho.width, ho.height);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(cv, 0, 0);
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.5)';
    for (let y = 0; y < ho.height; y += st * 2) x.fillRect(0, y, ho.width, st);
    return ho;
  },
  // Canvas2D 用的成品贴图：按 种类 + 朝向 烘焙一次存着，只留最近用到的几张
  _cons: new Map(),
  consRec(b, d) {
    const key = b.type + ':' + (b.rot ? 1 : 0) + ':' + (b.id % 3) + ':' + D.part + ':' + A.spVer + (A.ready ? 'a' : 'p');
    let r = C2._cons.get(key);
    if (r) return r;
    const Z = 2, box = C2.bldBox(b.type, b.rot);
    const fb = { id: b.id % 3, type: b.type, rot: b.rot ? 1 : 0, x: 0, y: 0, on: true, eff: 1, staff: d.workers || 0 };
    const cv = PX.bakeRaw(box, Z, false, () => C2.drawBuilding(fb, 0, 0)).cv;
    r = C2.spanInfo(cv, Z); r.x0 = box.ix0; r.y0 = box.iy0;
    r.holo = C2.holoCanvas(cv, Z);
    if (C2._cons.size >= 8) C2._cons.delete(C2._cons.keys().next().value);
    C2._cons.set(key, r);
    return r;
  },
  // 占地一圈黄黑相间的警示边
  hazard(x, y, w, h, z, T) {
    const ctx = C2.ctx, k = C2.cam.zoom, n = 5 * k;
    ctx.lineWidth = Math.max(1.5, 2.2 * k);
    ctx.setLineDash([n, n]);
    C2.diamond(x + 0.04, y + 0.04, w - 0.08, h - 0.08, z);
    ctx.lineDashOffset = -T * 5 * k; ctx.strokeStyle = 'rgba(18,20,26,0.85)'; ctx.stroke();
    ctx.lineDashOffset = -T * 5 * k + n; ctx.strokeStyle = `rgba(255,210,63,${0.72 + 0.25 * Math.sin(T * 3)})`; ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  },
  drawConstruct(b, d, T, lift) {
    const ctx = C2.ctx, s = G.s, k = C2.cam.zoom, prog = clamp(1 - b.build / (b.bt || 1), 0, 1), bob = C2.bob(T) + lift;
    const bx = s.base.x + b.x, by = s.base.y + b.y;
    const rough = d.cat === 'survive', live = !b.nopath && !G.paused;
    const r = C2.consRec(b, d), o = C2.P(bx, by, bob);
    const X = o.x + r.x0 * k, Y = o.y + r.y0 * k, Z = r.Z;
    C2.hazard(bx, by, d.w, d.h, bob, b.nopath ? 0 : T);
    const ln = C2.consLine(r, prog), cut = ln.cut;
    if (cut > r.top) {   // 还没建到的上半截：虚影
      ctx.globalAlpha = rough ? 0.16 : 0.34 + 0.08 * Math.sin(T * 5 + b.id);
      ctx.drawImage(rough ? r.cv : r.holo, 0, 0, r.cv.width, cut * Z, X, Y, r.w * k, cut * k);
      ctx.globalAlpha = 1;
    }
    if (cut < r.bot) ctx.drawImage(r.cv, 0, cut * Z, r.cv.width, r.cv.height - cut * Z, X, Y + cut * k, r.w * k, r.h * k - cut * k);
    if (rough && A.ready) {   // 废土做法：每格一圈木脚手架，随进度加高
      const fid = 'bld_construct_0' + Math.min(3, Math.floor(prog * 4));
      for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) { const p = C2.P(bx + i, by + j, bob); A.draw(ctx, fid, p.x, p.y, k); }
    }
    if (ln.l >= 0 && prog < 1) {   // 施工线：一道亮线，两个焊点沿线来回走
      const xl = X + ln.l * k, xr = X + ln.r * k, yl = Y + cut * k;
      if (!rough) {
        ctx.fillStyle = 'rgba(200,250,255,0.92)'; ctx.fillRect(xl, yl - 0.7 * k, xr - xl, 1.4 * k);
        C2.light((xl + xr) / 2, yl, (xr - xl) * 0.55, '#39e6ff', 0.45, 7 * k);
      }
      if (live) for (let n = 0; n < (rough ? 1 : 2); n++) {
        const u = 0.5 + 0.5 * Math.sin(T * (1.1 + n * 0.7) + b.id * 1.9 + n * 2.4), hx = xl + (xr - xl) * u, fl = Math.random();
        C2.light(hx, yl, (9 + 7 * fl) * k, rough ? '#ffb060' : '#dff2ff', 0.5 + 0.5 * fl);
        if (fl < 0.4 && G.particles.length < 420) {
          const w = C2.S2W(hx, yl), life = 0.4 + Math.random() * 0.4;
          G.particles.push({ x: w.x, y: w.y, z: 0, vx: rand(-0.7, 0.7), vy: rand(-0.7, 0.7), vz: rand(10, 44), life, max: life, size: 1.3, c: rough ? '#ffb060' : '#ffe9a0', type: 'spark' });
        }
      }
    }
    if (live && prog < 0.15 && Math.random() < 0.15 && G.particles.length < 420) {   // 刚开工：地基处扬尘
      G.particles.push({ wx: bx + Math.random() * d.w, wy: by + Math.random() * d.h, dz: 2, vz: 6 + Math.random() * 6, drift: s.world.wind * 3, life: 1.6, max: 1.6, size: 3 + Math.random() * 3, type: 'smoke' });
    }
    const top = C2.P(bx + d.w / 2, by + d.h / 2, bob + d.ht * 0.6 + 26);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(top.x - 15, top.y, 30, 5);
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(top.x - 14, top.y + 1, 28 * prog, 3);
    if (b.nopath) C2.badge({ x: top.x, y: top.y - 14 }, '🚧', '#b8651f');
    if (G.selected && G.selected.kind === 'building' && G.selected.id === b.id) {
      ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]); ctx.lineDashOffset = -T * 12; C2.diamond(bx, by, d.w, d.h, bob); ctx.stroke(); ctx.setLineDash([]);
    }
  },
  badge(p, t, c) {
    const ctx = C2.ctx;
    const bid = A.ready && { '⏸': 'ico_badge_pause', '👷': 'ico_badge_no_worker', '⚡': 'ico_badge_no_power', '⚠': 'ico_badge_no_material', '🎯': 'ico_badge_target' }[t];
    if (bid) { // 徽标素材是深色圆底，先垫一圈状态色，远处也能一眼看到
      ctx.fillStyle = c || 'rgba(40,40,60,0.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 7); ctx.fill();
      if (A.draw(ctx, bid, p.x, p.y, 1.25)) return;
    }
    ctx.fillStyle = c || 'rgba(40,40,60,0.85)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff'; ctx.fillText(t, p.x, p.y + 1);
    ctx.textBaseline = 'alphabetic';
  },
  chimneySmoke(p, scale) {
    if (C2.baking) { C2.smokes.push({ x: p.x, y: p.y, scale }); return; }
    if (G.paused || G.particles.length > 420) return;
    if (Math.random() < 0.08 * scale) {
      const w = C2.S2W(p.x, p.y);
      G.particles.push({ wx: w.x, wy: w.y, dz: 0, vz: 18 + Math.random() * 10, drift: G.s.world.wind * 6, life: 4, max: 4, size: 4 * scale + 2, type: 'smoke' });
    }
  },
  antenna(p, len, T, b) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    ctx.strokeStyle = '#555'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - len * k); ctx.stroke();
    C2.light(p.x, p.y - len * k, 7 * k, '#ff3030', C2.blink(2.5, b.id, 0.1, 1));
    ctx.fillStyle = '#ff5050'; ctx.fillRect(p.x - 1, p.y - len * k - 1, 2, 2);
  },
  dish(p, T) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    ctx.fillStyle = '#e8eef2'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 8 * k, 8 * k, 5 * k, -0.5 + Math.sin(T * 0.3) * 0.3, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = '#778'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 8 * k); ctx.stroke();
  },
  // kind: 0 圆冠树 1 杉树 2 椰子树
  tree(x, y, sc, kind) {
    const ctx = C2.ctx, k = C2.cam.zoom * sc;
    ctx.fillStyle = 'rgba(20,50,30,0.2)'; ctx.beginPath(); ctx.ellipse(x + 3 * k, y + 1 * k, 8 * k, 3 * k, 0, 0, 7); ctx.fill();
    if (kind === 2) {
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2.2 * k; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 3 * k, y - 12 * k, x + 1 * k, y - 22 * k); ctx.stroke();
      ctx.strokeStyle = '#3f9a4a'; ctx.lineWidth = 2.4 * k;
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.75; ctx.beginPath(); ctx.moveTo(x + 1 * k, y - 22 * k); ctx.quadraticCurveTo(x + 1 * k + Math.cos(a) * 8 * k, y - 26 * k + Math.sin(a) * 3 * k, x + 1 * k + Math.cos(a) * 12 * k, y - 18 * k + Math.sin(a) * 2 * k); ctx.stroke(); }
      return;
    }
    ctx.fillStyle = '#6a4a2a'; ctx.fillRect(x - 1.5 * k, y - 10 * k, 3 * k, 10 * k);
    if (kind === 1) {
      for (let i = 0; i < 3; i++) { ctx.fillStyle = i === 2 ? '#3f8f4c' : '#2a6e3a'; const yy = y - (8 + i * 7) * k, ww = (9 - i * 2) * k; ctx.beginPath(); ctx.moveTo(x - ww, yy); ctx.lineTo(x, yy - 11 * k); ctx.lineTo(x + ww, yy); ctx.fill(); }
      return;
    }
    ctx.fillStyle = '#2f7a3c'; ctx.beginPath(); ctx.arc(x, y - 16 * k, 9 * k, 0, 7); ctx.fill();
    ctx.fillStyle = '#4fa34d'; ctx.beginPath(); ctx.arc(x - 3 * k, y - 19 * k, 6.5 * k, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(210,255,170,0.5)'; ctx.beginPath(); ctx.arc(x - 4 * k, y - 21 * k, 2.6 * k, 0, 7); ctx.fill();
  },

  // ------------------------------------------------------------ 人物
  // 主角的世界坐标。位置由 World.hero() 维护（沿通路走），这里只读
  heroPos() {
    const s = G.s, H = World.hero();
    C2._heroSpot = key(Math.floor(H.x), Math.floor(H.y));
    return { x: s.base.x + H.x, y: s.base.y + H.y };
  },
  // 钓鱼线的三个点（相对脚下，逻辑像素）：竿梢、落水点。新图每一帧的竿梢在哪由打包脚本量好；旧图朝上两个方向没有钓鱼帧，竿子也要自己画
  fishLine(dir, T) {
    const sx = dir[1] === 'e' ? 1 : -1, sy = dir[0] === 's' ? 1 : -1;
    if (A.zn) return { tip: A.d.npcZ.tips[C2.heroAct('fish', dir, T)], water: [sx * 27, sy * 13.5 + 3], rod: false };
    return { hand: [sx * 3, -11], tip: [sx * (sy > 0 ? 9 : 12), sy > 0 ? -21 : -24], water: [sx * 27, sy * 13.5 + 3], rod: sy < 0 || !A.ready };
  },
  // 打捞的绳子：从哪里出手（相对脚下，逻辑像素）、飞到了几成（0–1）。新图从竿梢放出去，蓄力的时候没有绳子
  hookLine(h, T) {
    const t = 1 - h.t / h.max;
    if (!A.zn || P2()) return { x: 3, y: -14, f: Math.min(1, t * 2) };
    if (t < 0.24) return { f: 0 };
    const p = A.d.npcZ.tips[C2.heroAct('salvage', G.hero.dir, T)];
    return { x: p[0], y: p[1], f: Math.min(1, (t - 0.24) / 0.31) };
  },
  drawHero(p, T, lift) {
    const ctx = C2.ctx, k = C2.cam.zoom, s = G.s, H = G.hero;
    const bob = C2.bob(T) + lift;
    const q = C2.P(p.x, p.y, bob);
    const h = s.hero.busy && s.hero.busy.at ? s.hero.busy : null; // 走到位了才算开始干活
    C2.figure(q, 'hero', k, H.dir, H.moving, h ? h.type : H.craft > 0 && !H.moving ? 'craft' : null);
    C2.light(q.x, q.y - 10 * k, 16 * k, '#ffd98a', 0.5 * C2.nightF);
    if (h && h.type === 'salvage') {
      const e = World.get(h.eid);
      if (e) {
        const L = C2.hookLine(h, T), ep = C2.P(e.x, e.y, 2);
        if (L.f > 0) {
          const ax = q.x + L.x * k, ay = q.y + L.y * k, hx = ax + (ep.x - ax) * L.f, hy = ay + (ep.y - ay) * L.f;
          ctx.strokeStyle = '#e8d9a0'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + hx) / 2, Math.min(ay, hy) - 6 * k * L.f, hx, hy); ctx.stroke();
        }
      }
    } else if (h && h.type === 'fish' && P2()) { // 第二部：伸出机械臂采冰
      const L = SP.gatherPts(H.dir, T), cx = q.x + L.c[0] * k, cy = q.y + L.c[1] * k;
      ctx.strokeStyle = '#8a98bc'; ctx.lineWidth = 1.6 * k; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(q.x + L.a[0] * k, q.y + L.a[1] * k); ctx.lineTo(q.x + L.b[0] * k, q.y + L.b[1] * k); ctx.lineTo(cx, cy); ctx.stroke();
      ctx.fillStyle = '#bfefff'; ctx.beginPath(); ctx.arc(cx, cy, 2.2 * k, 0, 7); ctx.fill();
      C2.light(cx, cy, 10 * k, '#7df9ff', 0.6);
    } else if (h && h.type === 'fish') {
      const L = C2.fishLine(H.dir, T), wy = q.y + L.water[1] * k + Math.sin(T * 5) * 1.5 * k, wx = q.x + L.water[0] * k;
      if (L.rod) { ctx.strokeStyle = '#8a6a40'; ctx.lineWidth = 1.6 * k; ctx.beginPath(); ctx.moveTo(q.x + L.hand[0] * k, q.y + L.hand[1] * k); ctx.lineTo(q.x + L.tip[0] * k, q.y + L.tip[1] * k); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(236,228,200,0.9)'; ctx.lineWidth = Math.max(1, 0.7 * k);
      ctx.beginPath(); ctx.moveTo(q.x + L.tip[0] * k, q.y + L.tip[1] * k); ctx.quadraticCurveTo(wx, q.y + L.tip[1] * k, wx, wy); ctx.stroke();
      ctx.fillStyle = '#ff5470'; ctx.beginPath(); ctx.arc(wx, wy, 1.6 * k, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(wx, wy + 1.5 * k, (3 + (T * 2 % 1) * 4) * k, (1.5 + (T * 2 % 1) * 2) * k, 0, 0, 7); ctx.stroke();
    }
    if (h) {
      const prog = 1 - h.t / h.max;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(q.x - 12, q.y - 36 * k, 24, 4);
      ctx.fillStyle = '#00f0ff'; ctx.fillRect(q.x - 12, q.y - 36 * k, 24 * prog, 4);
    }
  },
  // 带职业特征的小人：worker / soldier / scholar / scientist / hero / refugee
  figure(q, type, k, dir, moving, act) {
    if (P2()) return SP.figure(q, type, k, dir, act);   // 第二部：机体
    if (A.ready && C2.artFigure(q, type, k, dir, moving, act)) return;
    const ctx = C2.ctx;
    if (type === 'hero') {
      ctx.strokeStyle = '#e8433d'; ctx.lineWidth = 2.2 * k; ctx.lineCap = 'round';
      const T = C2.baking ? 0 : C2.T;
      ctx.beginPath(); ctx.moveTo(q.x, q.y - 15 * k); ctx.quadraticCurveTo(q.x - 6 * k, q.y - 16 * k + Math.sin(T * 6) * 2, q.x - 11 * k, q.y - 13 * k + Math.sin(T * 6 + 1) * 3); ctx.stroke();
      C2.drawFigure(q, '#2f4f6f', '#f1d2b0', k * 1.15);
      ctx.fillStyle = '#3a2a20'; ctx.beginPath(); ctx.arc(q.x, q.y - 16.6 * k, 3.1 * k, Math.PI, 0); ctx.fill();
      return;
    }
    if (type === 'refugee') { C2.drawFigure(q, '#e0e0e0', '#f1d2b0', k); return; }
    C2.drawFigure(q, D.PEOPLE[type].color, '#f1d2b0', k * 0.9);
    if (type === 'soldier') { ctx.fillStyle = '#4a5a3a'; ctx.beginPath(); ctx.arc(q.x, q.y - 14.6 * k * 0.9, 3 * k * 0.9, Math.PI, 0); ctx.fill(); }
    else if (type === 'scientist') { ctx.fillStyle = '#fff'; ctx.fillRect(q.x - 2.6 * k, q.y - 8 * k, 5.2 * k, 6 * k); }
    else if (type === 'worker') { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(q.x, q.y - 14.4 * k * 0.9, 2.9 * k * 0.9, Math.PI, 0); ctx.fill(); }
  },
  drawFigure(q, body, head, k) {
    const ctx = C2.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(q.x, q.y, 4 * k, 2 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(q.x, q.y - 6 * k, 3 * k, 5.5 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = head; ctx.beginPath(); ctx.arc(q.x, q.y - 13.5 * k, 2.8 * k, 0, 7); ctx.fill();
  },
  // 居民：工人按班次上下班（上班走到岗位门口，下班回住处休息，其余时间闲逛），其他人白天在各自的建筑附近、夜里回家。
  // 所有人只走通路（空的浮力块）。经济是按人数汇总算的，这里的小人只是抽样展示，最多 48 个。
  walkerSpots() {
    const s = G.s, ver = Path.net() && Path._ver;
    if (C2._spots && C2._spotVer === ver && C2._spotRef === s.base) return C2._spots;
    const sp = { soldier: [], scholar: [], scientist: [], home: [] };
    for (const b of s.base.buildings) {
      const d = bdef(b), door = Path.door(b);
      const role = d.housing ? 'home' : d.seats ? 'scholar' : (d.research || d.computeBoost) ? 'scientist' : (d.weapon || d.trainer) ? 'soldier' : null;
      if (role && door) sp[role].push(door);
    }
    C2._spots = sp; C2._spotVer = ver; C2._spotRef = s.base;
    return sp;
  },
  // 第 idx 号工人的岗位：{ sea } 出海的船员，{ b, sh } 某座建筑的某一班，null = 闲着。顺序和 Sim.staff 的排班一致
  jobOf(idx) {
    const s = G.s, tk = Math.floor(s.t);
    if (C2._segT !== tk || C2._segRef !== s.base) {
      const segs = [];
      let end = 0;
      for (const sh of s.fleet) if (sh.type === 'fish' && sh.crewed) segs.push({ sea: true, end: end += 2 });
      const list = Sim.ordered().staff;
      for (let sh = 0; sh < 3; sh++) for (const b of list) if (b.staffed && b.crew && b.crew[sh]) segs.push({ b, sh, end: end += b.crew[sh] });
      C2._segs = segs; C2._segT = tk; C2._segRef = s.base;
    }
    for (const g of C2._segs) if (idx < g.end) return g;
    return null;
  },
  // 让小人沿通路走到格 (tx, ty) 里随机的一点
  walkerGo(w, tx, ty) {
    const r = Path.route(Math.floor(w.x), Math.floor(w.y), tx, ty);
    if (!r) { w.lost = true; return; }
    w.path = r.map(([x, y]) => [x + 0.5, y + 0.5]);
    const end = [tx + rand(0.22, 0.78), ty + rand(0.22, 0.78)];
    if (w.path.length) w.path[w.path.length - 1] = end; else w.path.push(end);
  },
  updateWalkers() {
    const s = G.s;
    const want = Math.min(48, popTotal() - 1);
    while (C2.walkers.length < want) C2.walkers.push({ x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, type: 'worker', ph: Math.random() * 10, wait: 0, lost: true });
    C2.walkers.length = want;
    if (!want) return;
    const net = Path.net();
    if (!net.list.length) { for (const w of C2.walkers) w.asleep = true; return; } // 一块空地都没有：都待在屋里
    const sp = C2.walkerSpots();
    const tot = popTotal() - 1;
    const p = s.pop, cuts = [p.worker, p.worker + p.soldier, p.worker + p.soldier + p.scholar];
    const dt = (G.frameDt || 0.016) * (G.paused ? 0 : Math.min(4, s.speed || 1));
    const night = C2.nightF > 0.75, now = Sim.shiftNow();
    // 打仗：战士站到离敌人最近的空地；修船：工人沿着船边干活
    const foe = !P2() && s.battle ? World.get(s.battle.eid) : null, rim = !P2() && (foe || s.base.fix) ? net.list.filter(q => q.c === net.main && (!s.base.tiles[key(q.x + 1, q.y)] || !s.base.tiles[key(q.x - 1, q.y)] || !s.base.tiles[key(q.x, q.y + 1)] || !s.base.tiles[key(q.x, q.y - 1)])) : [];
    if (!rim.length && (foe || s.base.fix)) rim.push(...net.list.filter(q => q.c === net.main));
    const near = foe ? rim.slice().sort((a, b) => Math.hypot(a.x + s.base.x - foe.x, a.y + s.base.y - foe.y) - Math.hypot(b.x + s.base.x - foe.x, b.y + s.base.y - foe.y)).slice(0, 6) : [];
    C2.walkers.forEach((w, i) => {
      const idx = Math.floor(i * tot / want);
      w.type = idx < cuts[0] ? 'worker' : idx < cuts[1] ? 'soldier' : idx < cuts[2] ? 'scholar' : 'scientist';
      const cur = net.free.get(key(Math.floor(w.x), Math.floor(w.y))), off = !cur || cur.c !== net.main;
      if (w.lost || off || w.ver !== Path._ver) { // 脚下不是通路了，或者基地变了：重新安排
        if (w.lost || off) { const q = pick(net.list); w.x = w.tx = q.x + 0.5; w.y = w.ty = q.y + 0.5; }
        w.path = null; w.plan = null; w.lost = false; w.wait = 0; w.ver = Path._ver;
      }
      w.moving = false;
      // 现在该干什么
      let plan = 'roam', tgt = null;
      if (!P2() && w.type === 'soldier' && foe) { tgt = near[i % near.length]; if (tgt) plan = 'fight' + foe.id; }
      else if (!P2() && w.type === 'worker' && s.base.fix) { tgt = rim[(i * 5 + Math.floor(s.base.fix.t / 20)) % rim.length]; if (tgt) plan = 'fix' + Math.floor(s.base.fix.t / 20); }
      else if (w.type === 'worker') {
        const job = C2.jobOf(idx);
        if (job && job.sea) plan = 'sea';
        else if (job) {
          const rel = (now - job.sh + 3) % 3; // 0 上班，1 刚下班回去休息，2 休息够了出来走走
          if (rel === 0) { tgt = Path.door(job.b); if (tgt) plan = 'work' + job.b.id; }
          else if (rel === 1) plan = 'home';
        } else if (night) plan = 'home';
      } else if (night && w.type !== 'soldier' && i % 6) plan = 'home';
      if (plan === 'home') { if (sp.home.length) tgt = sp.home[(i * 7 + 3) % sp.home.length]; else plan = 'roam'; }
      if (plan === 'sea') { w.asleep = true; w.plan = plan; return; }
      if (plan !== w.plan) { w.plan = plan; w.path = null; w.asleep = false; w.wait = 0; if (tgt) C2.walkerGo(w, tgt.x, tgt.y); }
      if (w.path && w.path.length) { // 在路上
        let left = (plan.startsWith('fight') || plan.startsWith('fix') ? 1.8 : 0.8) * dt;
        w.asleep = false;
        while (w.path.length && left > 0) {
          const [tx, ty] = w.path[0], dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
          w.tx = tx; w.ty = ty;
          if (d <= left) { w.x = tx; w.y = ty; left -= d; w.path.shift(); } else { w.x += dx / d * left; w.y += dy / d * left; left = 0; }
        }
        w.moving = dt > 0;
        return;
      }
      if (plan === 'home') { w.asleep = true; return; } // 到家，进屋休息
      w.asleep = false;
      if ((w.wait -= dt) > 0) return;
      if (foe && plan.startsWith('fight')) { w.dir = dir4(foe.x - s.base.x - w.x, foe.y - s.base.y - w.y); w.wait = 0.6; return; }   // 站定，面朝敌人
      if (plan !== 'roam') { // 在岗位门口：偶尔挪一挪
        if (tgt && Math.random() < 0.3) C2.walkerGo(w, tgt.x, tgt.y);
        w.wait = rand(3, 8);
        return;
      }
      const pool = sp[w.type] && sp[w.type].length && Math.random() < 0.7 ? sp[w.type] : net.list;
      const q = pick(pool);
      C2.walkerGo(w, q.x, q.y);
      w.wait = rand(1.5, 6);
    });
  },
  drawPerson(w, T, lift) {
    const k = C2.cam.zoom;
    if (k < 0.5) return;
    const s = G.s;
    const bob = C2.bob(T) + lift;
    const q = C2.P(s.base.x + w.x, s.base.y + w.y, bob + (w.moving ? Math.abs(Math.sin((T + w.ph) * 7)) * 1.4 : 0));
    if (C2.off(q, 20)) return;
    if (w.moving) w.dir = dir4(w.tx - w.x, w.ty - w.y);
    C2.figPh = w.ph || 0; C2.figure(q, w.type, k, w.dir, w.moving); C2.figPh = 0;   // 每人错开半拍，免得齐步走
  },

  // ------------------------------------------------------------ 登岛的探索队：木筏、绕岛走一圈的人、运输车
  // side：岛中间有主遗迹时分两遍画，-1 = 绕到它后面的人，1 = 前面的
  drawExpedition(ex, T, side) {
    const k = C2.cam.zoom, c = side && World.get(ex.eid);
    for (const a of World.expeditionActors(ex)) {
      if (c && (a.x + a.y >= c.x + c.y ? 1 : -1) !== side) continue;
      const q = C2.P(a.x, a.y, a.kind === 'boat' ? Math.sin(T * 2 + a.x) * 1.2 : 5);
      if (C2.off(q, 40)) continue;
      const dir = Path.dir(Math.cos(a.ang), Math.sin(a.ang));
      if (a.kind === 'person') C2.figure(q, 'worker', k * 0.9, dir, a.moving);
      else if (a.kind === 'boat') { if (P2()) SP.probe(q, k, a.ang); else C2.drawSkiff(q, k, a.crew); }
      else C2.drawTruck(q, k, dir);
    }
  },
  drawSkiff(q, k, crew) {
    const ctx = C2.ctx;
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(q.x, q.y + 1.5 * k, 13 * k, 6 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a5230'; ctx.beginPath(); ctx.ellipse(q.x, q.y, 11 * k, 5 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#b98952'; ctx.beginPath(); ctx.ellipse(q.x, q.y - k, 8.5 * k, 3.4 * k, 0, 0, 7); ctx.fill();
    for (let i = 0; i < crew; i++) {
      const x = q.x + (i - (crew - 1) / 2) * 5 * k;
      ctx.fillStyle = '#f5c46b'; ctx.fillRect(x - 2 * k, q.y - 6 * k, 4 * k, 5 * k);
      ctx.fillStyle = '#f1d2b0'; ctx.beginPath(); ctx.arc(x, q.y - 8 * k, 2.2 * k, 0, 7); ctx.fill();
    }
  },
  drawTruck(q, k, dir) {
    const ctx = C2.ctx;
    ctx.save(); ctx.translate(q.x, q.y); ctx.scale((dir[1] === 'e' ? 1 : -1) * k, k);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0, 0.5, 12, 4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#c98f3a'; ctx.fillRect(-10, -11, 13, 8);
    ctx.fillStyle = '#e3b25a'; ctx.fillRect(-10, -12, 13, 2);
    ctx.fillStyle = '#3f7fb5'; ctx.fillRect(3, -9, 7, 6);
    ctx.fillStyle = '#bfe9ff'; ctx.fillRect(6, -8, 3, 3);
    ctx.fillStyle = '#3a3f4a'; ctx.fillRect(-10, -3, 20, 2);
    ctx.fillStyle = '#1c1f26'; ctx.beginPath(); ctx.arc(-6, -1, 2.2, 0, 7); ctx.arc(6, -1, 2.2, 0, 7); ctx.fill();
    ctx.restore();
  },

  // ------------------------------------------------------------ 海上实体
  drawEntity(e, T) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const bob = Math.sin(T * 1.5 + e.seed) * 2;
    const p = C2.P(e.x, e.y, bob);
    const m = (e.r + 2) * TW * k;
    if (C2.off(p, m)) return;
    const sel = G.selected && G.selected.kind === 'entity' && G.selected.id === e.id;
    const hov = G.hover && G.hover.e === e.id;
    if (sel || hov) {
      ctx.strokeStyle = e.hostile ? '#ff3b6b' : '#00f0ff'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -T * 10;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, (e.r + 0.4) * TW * 0.707 * k, (e.r + 0.4) * TH * 0.707 * k, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (e.kind === 'survivor' && P2()) SP.sat(p, T, k);   // 第二部：休眠的卫星
    else if (e.kind === 'debris') C2.drawDebris(e, p, T, k);
    else if (e.kind === 'survivor' && A.ready && C2.artSurvivor(e, p, T, k)) {
      if (Math.sin(T * 4) > 0) C2.light(p.x, p.y - 28 * k, 18, '#ff3b3b', 0.6);
    } else if (e.kind === 'survivor') {
      ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 16 * k, 7 * k, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8a6a4a'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 12 * k, 6 * k, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x - 10 * k, p.y); ctx.lineTo(p.x + 10 * k, p.y); ctx.stroke();
      C2.figure(p, 'refugee', k);
      const wv = Math.sin(T * 6) * 4 * k;
      ctx.strokeStyle = '#f1d2b0'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(p.x + 2 * k, p.y - 9 * k); ctx.lineTo(p.x + 7 * k + wv, p.y - 18 * k); ctx.stroke();
      if (Math.sin(T * 4) > 0) { ctx.fillStyle = '#ff3b3b'; ctx.font = `bold ${11 * Math.max(0.8, k)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('SOS', p.x, p.y - 26 * k); C2.light(p.x, p.y - 28 * k, 18, '#ff3b3b', 0.6); }
    } else if (e.kind === 'island') C2.drawIsland(e, T, k);
    else if (e.kind === 'ship') C2.drawNpcShip(e, T, k, bob);
    else if (e.kind === 'hulk') C2.drawHulk(e, T, k);
    else if (e.kind === 'base') C2.drawNpcBase(e, T, k);
    if (e.maxhp && War.has(e)) {
      const q = C2.P(e.x, e.y, e.data.site ? A.lmTop(e) : 50); q.y += 9;   // 压在名牌正下方，不盖住名字
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(q.x - 31, q.y - 1, 62, 7);
      ctx.fillStyle = '#ff3b6b'; ctx.fillRect(q.x - 30, q.y, 60 * Math.max(0, e.hp / e.maxhp), 5);
    }
  },
  drawDebris(e, p, T, k) {
    const ctx = C2.ctx;
    if (P2()) { SP.debris(e, p, T, k); return; }
    if (A.ready && C2.artDebris(e, p, T, k)) {
      if (!C2.baking && World.inRange(e)) { if (C2.nightF > 0.2) C2.light(p.x, p.y, 26 * C2.debR(k, e.sub) * k, '#ffe9a8', 0.4 * C2.nightF); ctx.strokeStyle = Ease.queued(e) ? '#00f0ff' : `rgba(255,233,168,${0.5 + 0.3 * Math.sin(T * 5)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, 15 * C2.debR(k, e.sub) * k, 7.5 * C2.debR(k, e.sub) * k, 0, 0, 7); ctx.stroke(); }
      return;
    }
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, (11 + Math.sin(T * 2 + e.seed) * 1.5) * k, 4 * k, 0, 0, 7); ctx.fill();
    const rot = Math.sin(T + e.seed) * 0.2 + e.seed;
    ctx.save(); ctx.translate(p.x, p.y);
    switch (e.sub) {
      case 'plank': ctx.rotate(rot); ctx.fillStyle = '#a0703c'; ctx.fillRect(-12 * k, -3 * k, 24 * k, 5 * k); ctx.fillStyle = '#7a5030'; ctx.fillRect(-12 * k, 0, 24 * k, 1.5 * k); ctx.fillStyle = '#c0905c'; ctx.fillRect(-12 * k, -3 * k, 24 * k, 1 * k); break;
      case 'junk': ctx.fillStyle = '#8a8f94'; ctx.fillRect(-7 * k, -5 * k, 9 * k, 6 * k); ctx.fillStyle = '#5a6066'; ctx.fillRect(0, -3 * k, 7 * k, 5 * k); ctx.fillStyle = '#c0a060'; ctx.fillRect(-4 * k, -8 * k, 4 * k, 3 * k); ctx.fillStyle = '#b8603a'; ctx.fillRect(3 * k, -6 * k, 3 * k, 3 * k); break;
      case 'bottle': ctx.rotate(rot); ctx.fillStyle = 'rgba(160,230,255,0.9)'; ctx.fillRect(-5 * k, -2 * k, 10 * k, 4 * k); ctx.fillStyle = '#fff'; ctx.fillRect(4 * k, -1 * k, 3 * k, 2 * k); break;
      case 'can': ctx.fillStyle = '#d0503a'; ctx.fillRect(-4 * k, -6 * k, 8 * k, 7 * k); ctx.fillStyle = '#eee'; ctx.fillRect(-4 * k, -4 * k, 8 * k, 2 * k); break;
      case 'barrel': ctx.fillStyle = '#2f6fa0'; ctx.fillRect(-5 * k, -10 * k, 10 * k, 11 * k); ctx.fillStyle = '#1f4f70'; ctx.beginPath(); ctx.ellipse(0, -10 * k, 5 * k, 2 * k, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd23f'; ctx.fillRect(-5 * k, -6 * k, 10 * k, 1.5 * k); break;
      case 'crate': ctx.fillStyle = '#b8864a'; ctx.fillRect(-7 * k, -10 * k, 14 * k, 11 * k); ctx.strokeStyle = '#7a5030'; ctx.lineWidth = 1; ctx.strokeRect(-7 * k, -10 * k, 14 * k, 11 * k); ctx.beginPath(); ctx.moveTo(-7 * k, -10 * k); ctx.lineTo(7 * k, 1 * k); ctx.stroke(); break;
      case 'capsule': ctx.rotate(rot); ctx.fillStyle = '#e8f8ff'; ctx.beginPath(); ctx.ellipse(0, -3 * k, 7 * k, 3.5 * k, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#00f0ff'; ctx.fillRect(-2 * k, -5 * k, 4 * k, 4 * k);
        ctx.restore(); C2.light(p.x, p.y - 3, 20 * k, '#00f0ff', C2.pulse(4, 0, 0.6, 0.3)); return;
    }
    ctx.restore();
    if (!C2.baking && World.inRange(e) && k > 0.5) {
      ctx.strokeStyle = `rgba(255,233,168,${0.45 + 0.3 * Math.sin(T * 5)})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 14 * k, 7 * k, 0, 0, 7); ctx.stroke();
    }
  },
  islandPoly(e, scale, z) {
    const pts = [];
    const n = e.data.shape.length;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = e.r * e.data.shape[i] * scale;
      pts.push(C2.P(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, z));
    }
    return pts;
  },
  fillPoly(pts) {
    const ctx = C2.ctx;
    ctx.beginPath();
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[i], p1 = pts[(i + 1) % n];
      if (i === 0) { const pl = pts[n - 1]; ctx.moveTo((pl.x + p0.x) / 2, (pl.y + p0.y) / 2); }
      ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
    }
    ctx.closePath(); ctx.fill();
  },
  // bodyOnly：只画岛体（Pixi 模式下浅滩与浪花由水面着色器负责）
  drawIsland(e, T, k, bodyOnly) {
    if (P2()) return SP.body(e, T, k);   // 第二部：彗核和残骸
    if (A.ready && C2.artIsland(e, T, k, bodyOnly)) return;
    const ctx = C2.ctx;
    const I = D.ISLANDS[e.sub];
    if (!bodyOnly) {
      // 浅滩与浪花
      ctx.fillStyle = 'rgba(120,240,228,0.18)'; C2.fillPoly(C2.islandPoly(e, 1.5, 0));
      ctx.fillStyle = 'rgba(150,248,236,0.26)'; C2.fillPoly(C2.islandPoly(e, 1.28, 0));
      ctx.fillStyle = `rgba(255,255,255,${0.42 + 0.15 * Math.sin(T * 1.3 + e.seed)})`; C2.fillPoly(C2.islandPoly(e, 1.09 + 0.035 * Math.sin(T * 1.5 + e.seed), 0));
    }
    ctx.fillStyle = '#b89a62'; C2.fillPoly(C2.islandPoly(e, 1, 0));
    ctx.fillStyle = '#efdca6'; C2.fillPoly(C2.islandPoly(e, 1, 8));
    const grass = e.sub === 'relic' ? '#7c8f76' : I.color;
    ctx.fillStyle = shade(grass, 0.72); C2.fillPoly(C2.islandPoly(e, 0.83, 9));
    ctx.fillStyle = shade(grass, 0.9); C2.fillPoly(C2.islandPoly(e, 0.82, 14));
    ctx.fillStyle = grass; C2.fillPoly(C2.islandPoly(e, 0.72, 17));
    ctx.fillStyle = shade(grass, 1.12); C2.fillPoly(C2.islandPoly(e, 0.45, 18));
    const items = e.data.trees.map((t, i) => ({ t, i, p: C2.P(e.x + t[0] * e.r, e.y + t[1] * e.r, 17) })).sort((a, b) => a.p.y - b.p.y);
    for (const it of items) {
      const p = it.p, sc = it.t[2], i = it.i;
      if (e.sub === 'forest' || e.sub === 'seeds' || e.sub === 'animals' || e.sub === 'natives') {
        if (e.sub === 'forest' || i % 2 === 0) {
          if (e.data.depleted && i % 3) { ctx.fillStyle = '#8a6a3a'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 3 * k, 1.6 * k, 0, 0, 7); ctx.fill(); continue; }
          C2.tree(p.x, p.y, sc, e.sub === 'forest' ? (i % 3 === 1 ? 1 : 0) : e.sub === 'seeds' ? 2 : 0);
        }
        if (e.sub === 'seeds' && i % 2) { ctx.fillStyle = ['#ff7a9a', '#ffd23f', '#ff9f43', '#c88bff'][i % 4]; ctx.beginPath(); ctx.arc(p.x, p.y - 2 * k, 3 * k, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y - 2 * k, 1 * k, 0, 7); ctx.fill(); }
        if (e.sub === 'animals' && i % 2) { const ax = p.x + Math.sin(T * 0.4 + i) * 3; ctx.fillStyle = '#f4f0e8'; ctx.beginPath(); ctx.ellipse(ax, p.y, 5 * k, 3.5 * k, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(ax + 4 * k, p.y - 2 * k, 1.8 * k, 0, 7); ctx.fill(); }
        if (e.sub === 'natives' && i % 3 === 1) {
          ctx.fillStyle = '#a8845a'; ctx.fillRect(p.x - 6 * k, p.y - 6 * k, 12 * k, 6 * k);
          ctx.fillStyle = '#d8b45a'; ctx.beginPath(); ctx.moveTo(p.x - 10 * k, p.y - 5 * k); ctx.lineTo(p.x, p.y - 17 * k); ctx.lineTo(p.x + 10 * k, p.y - 5 * k); ctx.fill();
          C2.light(p.x, p.y - 3, 22 * k, '#ff9f43', 0.65 * C2.nightF);
        }
      } else if (ORE_LOOK[e.sub]) {
        ctx.fillStyle = { coal: '#2c2a29', iron: i % 2 ? '#8a4a30' : '#6a3826', reore: i % 2 ? '#a896cc' : '#6e6484', uranium: i % 2 ? '#7f9440' : '#57622f' }[e.sub];
        ctx.beginPath(); ctx.moveTo(p.x - 8 * k * sc, p.y); ctx.lineTo(p.x - 3 * k, p.y - 10 * k * sc); ctx.lineTo(p.x + 6 * k * sc, p.y - 6 * k); ctx.lineTo(p.x + 9 * k * sc, p.y); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(p.x - 8 * k * sc, p.y); ctx.lineTo(p.x - 3 * k, p.y - 10 * k * sc); ctx.lineTo(p.x - 1 * k, p.y); ctx.fill();
        if (i % 4 === 0 && e.sub === 'iron') { ctx.fillStyle = '#b06a4a'; ctx.fillRect(p.x - 2 * k, p.y - 5 * k, 3 * k, 3 * k); }
      } else if (e.sub === 'relic') {
        if (i % 2 === 0) {
          const hgt = (14 + hash(i, e.id) * 30) * k;
          ctx.fillStyle = '#4a5560'; ctx.fillRect(p.x - 4 * k, p.y - hgt, 8 * k, hgt);
          ctx.fillStyle = '#39434d'; ctx.fillRect(p.x + 1 * k, p.y - hgt, 3 * k, hgt);
          const nc = i % 4 ? '#ff3df2' : '#00f0ff';
          if (C2.baking ? !e.data.studied : (!e.data.studied || Math.sin(T * 3 + i) > 0.6)) {
            ctx.fillStyle = nc; ctx.fillRect(p.x - 4 * k, p.y - hgt + 3 * k, 8 * k, 2 * k);
            C2.light(p.x, p.y - hgt, 22 * k, nc, 0.4 + 0.4 * C2.nightF);
          }
          ctx.fillStyle = '#5fa35a'; ctx.beginPath(); ctx.arc(p.x + 3 * k, p.y - hgt * 0.3, 4 * k, 0, 7); ctx.fill();
        } else C2.tree(p.x, p.y, sc * 0.8, 0);
      }
    }
    if (e.data.site && e.guard) C2.drawGuards(e, T, k);
  },
  hull(x, y, ang, len, wid, z, color, deck) {
    const ctx = C2.ctx;
    const c = Math.cos(ang), s = Math.sin(ang);
    const pt = (u, v, zz) => C2.P(x + c * u - s * v, y + s * u + c * v, zz);
    const shape = [[len * 0.55, 0], [len * 0.2, wid / 2], [-len * 0.45, wid / 2], [-len * 0.5, 0], [-len * 0.45, -wid / 2], [len * 0.2, -wid / 2]];
    const path = (sx, sy, zz) => { ctx.beginPath(); shape.forEach((q, i) => { const p = pt(q[0] * sx, q[1] * sy, zz); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.fill(); };
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; path(1.12, 1.35, -2);
    ctx.fillStyle = shade(color, 0.6); path(0.92, 0.85, z - 4);
    ctx.fillStyle = color; path(1, 1, z + 3);
    ctx.fillStyle = deck; path(0.8, 0.7, z + 4);
    return pt;
  },
  drawNpcShip(e, T, k, bob) {
    if (P2()) return SP.npc(e, T, k, bob);   // 第二部：听针和巡猎体
    const ctx = C2.ctx;
    const ang = Math.atan2(e.vy, e.vx) || e.seed;
    if (A.ready && C2.artShip(e.sub, e.x, e.y, ang, bob, { seed: e.seed })) {
      if (!C2.baking && Math.hypot(e.vx, e.vy) > 0.05 && Math.random() < 0.2) G.particles.push({ x: e.x - Math.cos(ang) * 1.2, y: e.y - Math.sin(ang) * 1.2, z: 0, vx: 0, vy: 0, vz: 0, life: 1.5, max: 1.5, size: 3, c: '255,255,255', type: 'wake' });
      if (e.sub === 'refugee') { const q = C2.P(e.x, e.y, 30); C2.light(q.x, q.y, 16 * (C2.baking ? k : 1), '#ff3b3b', C2.blink(4, 0, 0, 0.7)); }
      return;
    }
    if (!C2.baking && Math.hypot(e.vx, e.vy) > 0.05 && Math.random() < 0.2) G.particles.push({ x: e.x - Math.cos(ang) * 1.2, y: e.y - Math.sin(ang) * 1.2, z: 0, vx: 0, vy: 0, vz: 0, life: 1.5, max: 1.5, size: 3, c: '255,255,255', type: 'wake' });
    if (e.sub === 'pirate') {
      const pt = C2.hull(e.x, e.y, ang, 2.6, 1.0, bob, '#2a2430', '#4a3a36');
      const m = pt(0, 0, bob + 4), mt = pt(0, 0, bob + 50);
      ctx.strokeStyle = '#3a2a20'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(mt.x, mt.y); ctx.stroke();
      ctx.fillStyle = '#17131c'; ctx.beginPath(); ctx.moveTo(mt.x, mt.y + 4); ctx.quadraticCurveTo(mt.x + 24 * k, mt.y + 14 * k, mt.x, m.y - 10 * k); ctx.fill();
      ctx.fillStyle = '#ff3b6b'; ctx.fillRect(mt.x, mt.y - 6 * k, 10 * k, 5 * k);
      const s1 = pt(-1.2, 0, bob + 3), s2 = pt(1.3, 0, bob + 3);
      ctx.strokeStyle = '#ff3b6b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
      C2.light((s1.x + s2.x) / 2, (s1.y + s2.y) / 2, 32 * k, '#ff3b6b', 0.4 + 0.3 * C2.nightF);
    } else if (e.sub === 'trader') {
      const pt = C2.hull(e.x, e.y, ang, 3, 1.2, bob, '#d8a040', '#f0e0c0');
      const c = pt(-0.6, 0, bob + 4);
      C2.box(e.x - 0.25, e.y - 0.25, 0.5, 0.5, bob + 4, 14, '#4c8a8f');
      for (let i = 0; i < 2; i++) { const q = pt(0.4 + i * 0.5, 0, bob + 4); ctx.fillStyle = ['#c8553d', '#3d8fa0'][i]; ctx.fillRect(q.x - 6 * k, q.y - 8 * k, 12 * k, 8 * k); }
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(c.x - 2, c.y - 30 * k, 2, 14 * k);
      C2.light(c.x, c.y - 20 * k, 22 * k, '#ffd23f', 0.2 + 0.5 * C2.nightF);
    } else {
      C2.hull(e.x, e.y, ang, 1.8, 0.8, bob, '#9a8a7a', '#c0b0a0');
      for (let i = 0; i < Math.min(4, e.data.people); i++) C2.drawFigure(C2.P(e.x + (i - 1.5) * 0.25, e.y, bob + 4), '#ddd', '#f1d2b0', k * 0.7);
      { const q = C2.P(e.x, e.y, 30); C2.light(q.x, q.y, 16 * (C2.baking ? k : 1), '#ff3b3b', C2.blink(4, 0, 0, 0.7)); }
    }
  },
  drawNpcBase(e, T, k) {
    if (A.ready && C2.artNpcBase(e, T, k)) return;
    const F = D.FACTIONS[e.sub];
    const bob = C2.baking ? 0 : Math.sin(T * 1.1 + e.seed) * 1.2;
    if (!e.data._lay) e.data._lay = e.data.layout.slice().sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
    const ctx = C2.ctx;
    const col = e.sub === 'ruin' ? '#6a7075' : e.sub === 'pirate' ? '#5a4a50' : '#7a8a70';
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (const t of e.data._lay) C2.diamond(e.x + t[0] - 0.65, e.y + t[1] - 0.65, 1.3, 1.3, -3, true);
    for (const t of e.data._lay) {
      const x = e.x + t[0] - 0.5, y = e.y + t[1] - 0.5;
      ctx.fillStyle = shade(col, 0.55); C2.diamond(x, y + 0.08, 1, 1, bob - 6, true);
      ctx.fillStyle = shade(col, 0.92 + hash(t[0], t[1]) * 0.16); C2.diamond(x, y, 1, 1, bob, true);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.7; C2.diamond(x, y, 1, 1, bob); ctx.stroke();
    }
    for (const b of e.data.boxes) {
      const ruin = e.sub === 'ruin';
      const f = C2.box(e.x + b.x - 0.42, e.y + b.y - 0.42, 0.84, 0.84, bob, ruin ? b.ht * 0.5 : b.ht, ruin ? '#5a6066' : b.c, { edge: ruin ? null : F.color });
      if (!ruin) {
        C2.light(f.C.x, f.C.y - 10 * k, 28 * k, F.color, 0.3 + 0.45 * C2.nightF);
        for (let i = 1; i < Math.floor(b.ht / 10); i++) C2.win(C2.P(e.x + b.x, e.y + b.y + 0.42, bob + i * 10), e.sub === 'pirate' ? '#ff8fa8' : '#ffe3a0', C2.nightF > 0.35, 0.8);
      }
    }
    if (e.sub === 'ruin') {
      const p = C2.P(e.x, e.y, bob + 10);
      ctx.strokeStyle = '#4a4a4a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x - 10 * k, p.y); ctx.lineTo(p.x + 6 * k, p.y - 24 * k); ctx.stroke();
    } else if (e.sub === 'pirate') {
      const p = C2.P(e.x, e.y, bob + 60);
      ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p.x, p.y + 50 * k); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillStyle = '#17131c'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 16 * k, p.y + 4 * k + Math.sin(T * 5) * k); ctx.lineTo(p.x, p.y + 10 * k); ctx.fill();
    }
  },
  drawSchool(e, T) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const p = C2.P(e.x, e.y, -2);
    if (C2.off(p, 220 * k)) return;
    ctx.fillStyle = 'rgba(10,50,80,0.25)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, e.r * TW * 0.7 * k, e.r * TH * 0.7 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(225,246,255,0.78)';
    const n = k < 0.6 ? 9 : 18;
    for (let i = 0; i < n; i++) {
      const a = T * (0.6 + hash(i, e.id) * 0.5) + i * 0.7;
      const rr = e.r * (0.3 + hash(e.id, i) * 0.6);
      const q = C2.P(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, -2);
      const sa = Math.atan2((Math.cos(a) - Math.sin(a)) * 0.5, -(Math.sin(a) + Math.cos(a)));
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(sa);
      ctx.beginPath(); ctx.ellipse(0, 0, 3.2 * k, 1.2 * k, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    // 偶尔跃出水面
    const jt = (T * 0.5 + e.seed) % 3;
    if (jt < 0.6) {
      const ja = hash(Math.floor(T * 0.5 + e.seed), e.id) * 6.28, jr = e.r * 0.5;
      const q = C2.P(e.x + Math.cos(ja) * jr, e.y + Math.sin(ja) * jr, Math.sin(jt / 0.6 * Math.PI) * 14);
      ctx.fillStyle = '#e8f6ff'; ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(-1 + jt / 0.6 * 2); ctx.beginPath(); ctx.ellipse(0, 0, 4.5 * k, 1.6 * k, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    C2.light(p.x, p.y, e.r * 20 * k, '#4ff0ff', 0.25 * C2.nightF);
  },
  drawSub(sh, T) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const p = C2.P(sh.x, sh.y, -3);
    if (C2.off(p, 40)) return;
    const zs = A.zs;   // 新图：一套潜艇图按型号放大；旧图：四个型号各一套
    if (A.ready && C2.artShip(zs ? 'mine' : 'mine' + (sh.lvl ? '_mk' + (sh.lvl + 1) : ''), sh.x, sh.y, sh.dir || 0, -3, { alpha: zs ? 0.72 : 0.62, seed: sh.id, scale: zs ? C2.mineScale(sh.lvl) : 1 })) {
      if (zs) C2.light(p.x, p.y, 13 * k, '#ffd23f', 0.4 + 0.3 * Math.sin(T * 3 + sh.id));
      if (!G.paused && Math.random() < 0.1) G.particles.push({ x: sh.x + rand(-0.3, 0.3), y: sh.y + rand(-0.3, 0.3), z: 0, vx: 0, vy: 0, vz: 6, life: 1, max: 1, size: 2, c: '220,250,255', type: 'bubble' });
      return;
    }
    ctx.fillStyle = 'rgba(15,30,45,0.55)';
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(Math.sin(sh.dir || 0) * 0.5, Math.cos(sh.dir || 0)));
    ctx.beginPath(); ctx.ellipse(0, 0, 18 * k, 6 * k, 0, 0, 7); ctx.fill();
    ctx.fillRect(-3 * k, -9 * k, 6 * k, 5 * k); ctx.restore();
    C2.light(p.x, p.y, 13 * k, '#ffd23f', 0.4 + 0.3 * Math.sin(T * 3 + sh.id));
    if (!G.paused && Math.random() < 0.1) G.particles.push({ x: sh.x + rand(-0.3, 0.3), y: sh.y + rand(-0.3, 0.3), z: 0, vx: 0, vy: 0, vz: 6, life: 1, max: 1, size: 2, c: '220,250,255', type: 'bubble' });
  },
  drawShip(sh, T) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const bob = C2.baking ? 0 : Math.sin(T * 1.8 + sh.id) * 2;
    const ang = sh.dir || 0;
    const p0 = C2.P(sh.x, sh.y, 0);
    if (C2.off(p0, 80)) return;
    const art = A.ready && C2.artShip(sh.type, sh.x, sh.y, ang, bob, { gear: sh.type === 'fish' ? sh.lvl : undefined, seed: sh.id });
    if (art) {
      if (C2.baking) return;
      if (sh.type === 'fish') {
        if (!sh.crewed) C2.badge(C2.P(sh.x, sh.y, 30), '👷', '#ff8f3d');
        else if (sh.order) C2.badge(C2.P(sh.x, sh.y, 30), '🎯', 'rgba(0,120,140,0.9)');
      } else {
        const full = sh.charge / D.ENERGY_SHIP.cap, q = C2.P(sh.x, sh.y, 44);
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(q.x - 14, q.y, 28, 4);
        ctx.fillStyle = full >= 1 ? '#7dff6a' : '#00f0ff'; ctx.fillRect(q.x - 14, q.y, 28 * full, 4);
        if (full >= 1) C2.light(q.x, q.y, 22, '#7dff6a', 0.5 + 0.4 * Math.sin(T * 5));
      }
    } else if (sh.type === 'fish') {
      const pt = C2.hull(sh.x, sh.y, ang, 1.6, 0.7, bob, '#f4f0e8', '#d0603e');
      const c = pt(-0.3, 0, bob + 4);
      ctx.fillStyle = '#fff'; ctx.fillRect(c.x - 4 * k, c.y - 9 * k, 8 * k, 8 * k);
      ctx.fillStyle = '#3d8fa0'; ctx.fillRect(c.x - 5 * k, c.y - 11 * k, 10 * k, 3 * k);
      ctx.fillStyle = '#7fd8ff'; ctx.fillRect(c.x - 2.5 * k, c.y - 7 * k, 5 * k, 3 * k);
      if (C2.baking) { /* 徽标由 Pixi 运行时绘制 */ }
      else if (!sh.crewed) C2.badge(C2.P(sh.x, sh.y, 30), '👷', '#ff8f3d');
      else if (sh.inSchool) { const tip = pt(0.6, 0, bob + 20); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c.x, c.y - 8 * k); ctx.lineTo(tip.x, tip.y); ctx.lineTo(tip.x + 6 * k, tip.y + 24 * k); ctx.stroke(); }
      if (sh.order && !C2.baking) C2.badge(C2.P(sh.x, sh.y, 30), '🎯', 'rgba(0,120,140,0.9)');
      C2.light(c.x, c.y - 10 * k, 12 * k, '#ffd98a', 0.7 * C2.nightF);
    } else if (sh.type === 'energy') {
      const pt = C2.hull(sh.x, sh.y, ang, 2, 0.9, bob, '#e8eef2', '#d8e0e8');
      const a = pt(-0.6, -0.3, bob + 6), b2 = pt(0.4, -0.3, bob + 6), c2 = pt(0.4, 0.3, bob + 6), d2 = pt(-0.6, 0.3, bob + 6);
      ctx.fillStyle = '#1f3f8a'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(d2.x, d2.y); ctx.fill();
      ctx.strokeStyle = '#7fb0ff'; ctx.lineWidth = 0.6; ctx.stroke();
      const m = pt(0.7, 0, bob + 4), mt = pt(0.7, 0, bob + 34);
      ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(mt.x, mt.y); ctx.stroke();
      const ra = T * 4 * G.s.world.wind;
      ctx.beginPath(); for (let i = 0; i < 3; i++) { const aa = ra + i * 2.094; ctx.moveTo(mt.x, mt.y); ctx.lineTo(mt.x + Math.cos(aa) * 10 * k, mt.y + Math.sin(aa) * 10 * k); } ctx.stroke();
      if (C2.baking) return;
      const full = sh.charge / D.ENERGY_SHIP.cap;
      const q = C2.P(sh.x, sh.y, 44);
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(q.x - 14, q.y, 28, 4);
      ctx.fillStyle = full >= 1 ? '#7dff6a' : '#00f0ff'; ctx.fillRect(q.x - 14, q.y, 28 * full, 4);
      if (full >= 1) C2.light(q.x, q.y, 22, '#7dff6a', 0.5 + 0.4 * Math.sin(T * 5));
    }
    if (!C2.baking && G.selected && G.selected.kind === 'ship' && G.selected.id === sh.id) {
      ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.ellipse(p0.x, p0.y, 34 * k, 17 * k, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      if (sh.order) { const o = C2.P(sh.order.x, sh.order.y, 0); ctx.strokeStyle = 'rgba(0,240,255,0.5)'; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(o.x, o.y); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.ellipse(o.x, o.y, 10 * k, 5 * k, 0, 0, 7); ctx.stroke(); }
    }
  },

  // ------------------------------------------------------------ 海鸥与夜航无人机
  drawSkyLife(T, dl) {
    const ctx = C2.ctx, k = C2.cam.zoom, s = G.s;
    if (k < 0.45) return;
    const c = baseCenter();
    if (!C2.skyC) C2.skyC = { x: c.x, y: c.y };
    C2.skyC.x += (c.x - C2.skyC.x) * 0.02; C2.skyC.y += (c.y - C2.skyC.y) * 0.02;
    const span = Math.max(4, (baseBounds().x1 - baseBounds().x0) * 0.6 + 3);
    const storm = s.world.weather === 'storm';
    // 海鸥（白天）
    const ba = clamp((dl - 0.3) * 3, 0, 1) * (storm ? 0 : 1);
    if (ba > 0.02) {
      for (let i = 0; i < 6; i++) {
        const sp = 0.25 + hash(i, 21) * 0.2, rad = span + 2 + hash(i, 22) * 6;
        const a = T * sp * (i % 2 ? 1 : -1) + i * 1.9;
        const wx = C2.skyC.x + Math.cos(a) * rad + Math.sin(T * 0.13 + i) * 3, wy = C2.skyC.y + Math.sin(a) * rad * 0.8;
        const zz = 70 + hash(i, 23) * 50 + Math.sin(T * 0.7 + i) * 10;
        const g = C2.P(wx, wy, 0), p = C2.P(wx, wy, zz);
        if (C2.off(p, 30)) continue;
        if (A.ready && A.fr.chr_gull_00) { // 海鸥素材：4 帧扇翅 + 水面影子
          A.draw(ctx, 'chr_gull_shadow', g.x, g.y, k, 0.5 * ba);
          const gf = 'chr_gull_0' + (Math.floor(T * 8 + i * 1.7) % 4);
          if (i % 2) A.draw(ctx, gf, p.x, p.y, k, ba);
          else { ctx.save(); ctx.translate(p.x, p.y); ctx.scale(-1, 1); A.draw(ctx, gf, 0, 0, k, ba); ctx.restore(); }
          continue;
        }
        ctx.fillStyle = `rgba(10,40,70,${0.12 * ba})`; ctx.beginPath(); ctx.ellipse(g.x, g.y, 5 * k, 2 * k, 0, 0, 7); ctx.fill();
        const flap = Math.sin(T * 7 + i * 2) * 4 * k, dir = i % 2 ? 1 : -1;
        ctx.strokeStyle = `rgba(255,255,255,${ba})`; ctx.lineWidth = 1.8 * k; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x - 8 * k, p.y - flap); ctx.quadraticCurveTo(p.x - 3 * k, p.y - 3 * k - flap * 0.3, p.x, p.y); ctx.quadraticCurveTo(p.x + 3 * k, p.y - 3 * k - flap * 0.3, p.x + 8 * k, p.y - flap); ctx.stroke();
        ctx.fillStyle = `rgba(255,200,80,${ba})`; ctx.fillRect(p.x + dir * 1.5 * k, p.y, 1.5 * k, 1.5 * k);
      }
    }
    // 夜航无人机（有电之后）
    if (C2.nightF > 0.3 && s.tech.coal1 && C2.powered) {
      for (let i = 0; i < 4; i++) {
        const a = T * (0.35 + i * 0.07) * (i % 2 ? 1 : -1) + i * 1.6;
        const rad = span + 1 + i * 1.5;
        const p = C2.P(c.x + Math.cos(a) * rad, c.y + Math.sin(a) * rad, 60 + i * 12 + Math.sin(T + i) * 5);
        if (C2.off(p, 30)) continue;
        ctx.fillStyle = '#1a1f2c'; ctx.fillRect(p.x - 4 * k, p.y - 1.2 * k, 8 * k, 2.4 * k);
        ctx.fillRect(p.x - 6 * k, p.y - 2.2 * k, 3 * k, 1 * k); ctx.fillRect(p.x + 3 * k, p.y - 2.2 * k, 3 * k, 1 * k);
        C2.light(p.x, p.y, 9 * k, i % 2 ? '#ff3df2' : '#00f0ff', Math.sin(T * 6 + i * 2) > 0 ? 0.95 : 0.25);
        C2.light(p.x, p.y + 26 * k, 8 * k, '#bfe8ff', 0.12, 26 * k);
      }
    }
  },

  // ------------------------------------------------------------ 特效
  drawParticles() {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const dt = G.paused ? 0 : (G.frameDt || 0.016);
    const ps = G.particles;
    let n = 0;
    const night = C2.nightF > 0.5;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if ((p.life -= dt) <= 0) continue;
      ps[n++] = p;
      const a = p.life / p.max;
      if (p.type === 'smoke') {
        p.dz += p.vz * dt;
        const q = C2.P(p.wx, p.wy, p.dz);
        const rr = (p.size + (1 - a) * p.size * 3) * k;
        if (A.ready && A.draw(ctx, 'fx_smoke_0' + (1 + (i % 3)), q.x + (1 - a) * p.drift * 4 * k, q.y, rr / 11, a * (night ? 0.4 : 0.7))) continue;
        ctx.fillStyle = night ? `rgba(130,100,170,${a * 0.32})` : `rgba(245,245,250,${a * 0.5})`;
        ctx.beginPath(); ctx.arc(q.x + (1 - a) * p.drift * 4 * k, q.y, rr, 0, 7); ctx.fill();
      } else if (p.type === 'spark') {   // 焊花、火星：往上蹦一下再落下去，自己发光
        p.vz -= 150 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const q = C2.P(p.x, p.y, p.z), al = Math.min(1, a * 2);
        ctx.globalAlpha = al; ctx.fillStyle = p.c; ctx.fillRect(q.x - 0.7 * k, q.y - 0.7 * k, 1.4 * k, 1.4 * k); ctx.globalAlpha = 1;
        C2.light(q.x, q.y, p.size * 2.6 * k, p.c, al * 0.8);
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const q = C2.P(p.x, p.y, p.z);
        if (A.ready && p.type === 'wake' && A.draw(ctx, 'fx_wake_0' + (1 + (i % 2)), q.x, q.y, k * p.size / 5 * (1.6 - a * 0.6), a * 0.75)) continue;
        if (A.ready && p.type === 'bubble' && A.draw(ctx, 'fx_bubble', q.x, q.y, k, a)) continue;
        ctx.fillStyle = `rgba(${p.c},${a * 0.6})`;
        ctx.beginPath(); ctx.ellipse(q.x, q.y, p.size * k * (2 - a), p.size * k * 0.5 * (2 - a), 0, 0, 7); ctx.fill();
      }
    }
    ps.length = Math.min(n, 500);
  },
  // 无人机（没有图时代码画的）：十字机架、四个旋翼、机腹一点蓝光
  droneShape(ctx, x, y, k, sp) {
    ctx.strokeStyle = '#3c4656'; ctx.lineWidth = 1.4 * k;
    ctx.beginPath(); ctx.moveTo(x - 6 * k, y - 3 * k); ctx.lineTo(x + 6 * k, y + 3 * k); ctx.moveTo(x + 6 * k, y - 3 * k); ctx.lineTo(x - 6 * k, y + 3 * k); ctx.stroke();
    ctx.fillStyle = '#566276'; ctx.beginPath(); ctx.ellipse(x, y, 3.4 * k, 2.2 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(210,235,250,${0.35 + 0.15 * Math.sin(sp)})`;
    for (const [dx, dy] of [[-6, -3], [6, -3], [-6, 3], [6, 3]]) { ctx.beginPath(); ctx.ellipse(x + dx * k, y + dy * k - 1 * k, 3.2 * k, 1.5 * k, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#7df9ff'; ctx.fillRect(x - 1 * k, y - 0.6 * k, 2 * k, 1.4 * k);
  },
  drawFx() {
    const ctx = C2.ctx, k = C2.cam.zoom;
    const dt = G.paused ? 0 : (G.frameDt || 0.016);
    BX.step(dt);
    C2._bio.k = k; BX.scars(C2._bio, (x, y, z) => C2.P(x, y, z), C2.T, dt);
    for (const f of G.fx) {
      if (f.type === 'text') {
        const p = C2.P(f.x, f.y, 30 + (f.h || 0) + (2 - f.life) * 20);
        ctx.font = 'bold 13px "Noto Sans SC","Microsoft YaHei",sans-serif'; ctx.textAlign = 'center';
        ctx.globalAlpha = clamp(f.life * 2, 0, 1);
        ctx.strokeStyle = 'rgba(5,10,30,0.8)'; ctx.lineWidth = 3; ctx.strokeText(f.text, p.x, p.y);
        ctx.fillStyle = f.color; ctx.fillText(f.text, p.x, p.y);
        ctx.globalAlpha = 1;
      } else if (f.type === 'shot') {
        const t = 1 - f.life / f.max;
        const a = C2.P(f.from.x, f.from.y, f.from.z || 0), b = C2.P(f.to.x, f.to.y, 4);
        if (f.from.ox !== undefined) { a.x += f.from.ox * k; a.y += f.from.oy * k; }
        const q1 = BX.path(f, t, a, b, k), x = q1.x, y = q1.y;
        const t0 = Math.max(0, t - (f.kind === 'missile' ? 0.05 : 0.12));
        const q0 = BX.path(f, t0, a, b, k), x0 = q0.x, y0 = q0.y;
        const pj = A.ready && (f.kind === 'bow' ? 'fx_proj_arrow' : f.kind === 'cannon' ? 'fx_proj_shell' : f.kind === 'missile' ? 'fx_proj_missile' : f.kind === 'plasma' ? A.anim('fx_proj_plasma', C2.T) : f.kind === 'enemy' ? 'fx_proj_enemy' : f.kind === 'drone' ? 'fx_proj_shell' : null);
        if (pj && A.fr[pj]) {
          const pa = Math.atan2(y - y0, x - x0);
          if (f.kind === 'missile') A.rot(ctx, A.anim('fx_proj_missile_flame', C2.T), x, y, k, pa);
          if (f.kind === 'plasma') { const op = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter'; A.draw(ctx, pj, x, y, k); ctx.globalCompositeOperation = op; }
          else A.rot(ctx, pj, x, y, k, pa);
        } else {
          ctx.strokeStyle = hexA(f.color, 0.6); ctx.lineWidth = (f.kind === 'plasma' ? 4 : f.kind === 'rifle' ? 1.1 : 1.8) * k; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
          ctx.fillStyle = f.color;
          ctx.beginPath(); ctx.arc(x, y, (f.kind === 'plasma' ? 5 : f.kind === 'rifle' ? 1 : 2.5) * k, 0, 7); ctx.fill();
        }
        C2.light(x, y, (f.kind === 'rifle' ? 6 : 18) * k, f.color, 0.8);
        if (f.kind === 'missile' && dt && !P2()) { C2._bio.p = { x: x0, y: y0 }; C2._bio.k = k; if (Math.random() < 40 * dt) C2._bio.puff(rand(-1.5, 1.5), 3, 3.5, 6, 1.1); }   // 尾烟
      } else if (f.type === 'drones') {
        const t = 1 - f.life / f.max;
        for (let i = 0; i < f.n; i++) {
          const d = BX.drone(f, i, t), q = C2.P(d.x, d.y, d.z), g = C2.P(d.x, d.y, 0);
          ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, 5 * k, 2.4 * k, 0, 0, 7); ctx.fill();
          if (A.ready && A.draw(ctx, 'ent_drone_d0' + ((Math.round((d.ang + Math.PI / 4) / (Math.PI / 4)) % 8) + 8) % 8, q.x, q.y, k)) continue;
          C2.droneShape(ctx, q.x, q.y, k * 1.6, C2.T * 40 + i);
          C2.light(q.x, q.y, 7 * k, '#7df9ff', 0.7);
        }
      } else if (f.type === 'flash') {
        const a = C2.P(f.from.x, f.from.y, f.from.z || 0), t = f.life / f.max;
        if (f.from.ox !== undefined) { a.x += f.from.ox * k; a.y += f.from.oy * k; }
        ctx.fillStyle = `rgba(255,250,230,${t})`; ctx.beginPath(); ctx.ellipse(a.x, a.y, 5 * f.s * k * (1.4 - t), 3.4 * f.s * k * (1.4 - t), 0, 0, 7); ctx.fill();
        C2.light(a.x, a.y, 30 * f.s * k, f.color, t);
      } else if (f.type === 'column') {   // 炮弹打进水里
        const t = 1 - f.life / f.max, p = C2.P(f.x, f.y, 0), q = BX.columnAt(t), w = 34 * f.s * k * (0.8 + t * 0.5), h = 54 * f.s * k * q.h;
        const sf = A.ready && A.animAt('fx_splash', t);
        if (sf) A.draw(ctx, sf, p.x, p.y + 2 * k, k * 1.3 * f.s, q.a);
        ctx.globalAlpha = q.a; ctx.drawImage(BX.columnCv(), p.x - w / 2, p.y - h, w, h + 2 * k); ctx.globalAlpha = 1;
      } else if (f.type === 'spark') {
        const p = C2.P(f.x, f.y, 8), sf = A.ready && A.animAt('fx_spark', 1 - f.life / f.max);
        if (sf) A.add(ctx, sf, p.x, p.y, k * 1.2, 1);
      } else if (f.type === 'wreck') {
        const q = BX.wreckAt(f), p = C2.P(f.x, f.y, 0);
        if (A.ready && q.a > 0.02) {
          ctx.save();
          ctx.beginPath(); ctx.rect(p.x - 220 * k, p.y - 320 * k, 440 * k, (320 + q.clip) * k); ctx.clip();
          ctx.translate(p.x, p.y + q.sink * k); ctx.rotate(q.tilt); ctx.translate(-p.x, -p.y);
          C2.artShip(f.sub, f.x, f.y, f.ang, 0, { alpha: q.a });
          ctx.restore();
          ctx.strokeStyle = `rgba(255,255,255,${0.5 * q.a})`; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6 * k, (46 + 26 * q.t) * k, (20 + 11 * q.t) * k, 0, 0, 7); ctx.stroke();
        }
        if (dt && q.t < 0.75) { C2._bio.p = p; C2._bio.k = k; if (Math.random() < 9 * dt) C2._bio.puff(rand(-24, 24), -8, 5, 22, 2.4); C2.light(p.x, p.y - 10 * k, 34 * k * (1 - q.t), '#ff8a3a', 0.7 * (1 - q.t)); }
      } else if (f.type === 'boom') {
        const t = 1 - f.life / f.max;
        if (t < 0) continue;   // 排着队、还没轮到炸
        const p = C2.P(f.x, f.y, 6);
        const rr = (f.small ? 10 : 40) * k * (0.3 + t);
        const bf = A.ready && A.animAt(f.soft ? 'fx_boom_soft' : f.small ? 'fx_boom_s' : 'fx_boom_l', t);
        if (bf) {
          if (f.soft) A.add(ctx, bf, p.x, p.y, k * 1.3, 0.9); else A.draw(ctx, bf, p.x, p.y, k * (f.small ? 1 : 1.25));
        } else {
          ctx.fillStyle = f.soft ? `rgba(0,240,255,${(1 - t) * 0.7})` : `rgba(255,${180 - t * 120},60,${1 - t})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 7); ctx.fill();
          ctx.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.8})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y + 4 * k, rr * 1.5, rr * 0.7, 0, 0, 7); ctx.stroke();
        }
        C2.light(p.x, p.y, rr * 2.2, f.soft ? '#00f0ff' : '#ff9a3d', 1 - t);
      } else if (f.type === 'shine') {   // 建成亮相：占地上一圈向外扩的光环 + 整座楼亮一下
        const t = 1 - f.life / f.max, c = C2.P(f.x, f.y, 0), rx = (f.w + f.h) * 16 * k * (0.55 + t * 0.9);
        ctx.strokeStyle = `rgba(170,246,255,${(1 - t) * 0.9})`; ctx.lineWidth = (3.2 - 2.4 * t) * k;
        ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, rx * 0.5, 0, 0, 7); ctx.stroke();
        C2.light(c.x, c.y - f.ht * 0.5 * k, (f.w + f.h) * 30 * k, '#c8f8ff', (1 - t) * (1 - t) * 0.85);
      } else if (f.type === 'sp') { SP.fxDraw(f);   // 第二部的特效素材
      } else if (f.type === 'line') {
        const a = C2.P(f.from.x, f.from.y, 4), b = C2.P(f.to.x, f.to.y, 2);
        ctx.strokeStyle = f.color; ctx.globalAlpha = f.life / f.max; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.globalAlpha = 1;
      }
    }
  },
  drawNav(T) {
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom;
    if (!s.base.nav) return;
    const L = Route.line(), b = C2.P(L.x, L.y, 0), col = L.bad ? '#ffb040' : '#00f0ff';   // 到不了：橙色，只画到最近的地方
    const go = () => { ctx.beginPath(); L.pts.forEach(([x, y], i) => { const p = C2.P(x, y, 0); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); };
    if (!P2()) { ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(4,20,44,0.45)'; ctx.lineWidth = 6; go(); }   // 垫一条深色的底，亮海面上也看得清
    ctx.strokeStyle = P2() ? 'rgba(0,240,255,0.5)' : L.bad ? '#ffc46a' : '#8ff8ff'; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -T * 20; ctx.lineWidth = 1.5;
    go(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    const r = (14 + Math.sin(T * 4) * 3) * k;
    ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(b.x, b.y, r, r / 2, 0, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(b.x, b.y, r * 0.4, r * 0.2, 0, 0, 7); ctx.stroke();
    C2.light(b.x, b.y, 30 * k, col, 0.5);
  },
  drawModeOverlay(T) {
    const s = G.s, ctx = C2.ctx;
    // 拆除模式下指向一块空地块：红色 = 可以回收，暗红 = 不能（会让基地断开）
    if (G.mode === 'demolish' && G.hover && !G.hover.b) {
      const c = Input.last ? Input.cellAt(Input.last.x, Input.last.y) : null;
      if (c && s.base.tiles[key(c.x, c.y)]) { ctx.fillStyle = canReclaim(c.x, c.y) ? 'rgba(255,60,90,0.45)' : 'rgba(120,40,60,0.45)'; C2.diamond(s.base.x + c.x, s.base.y + c.y, 1, 1, C2.bob(T), true); }
    }
    if (G.mode !== 'expand') return;
    const cand = expandCandidates();
    ctx.strokeStyle = `rgba(0,240,255,${0.5 + 0.3 * Math.sin(T * 4)})`; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.fillStyle = 'rgba(0,240,255,0.07)';
    for (const q of cand) { const i = q.indexOf(','); C2.diamond(s.base.x + +q.slice(0, i), s.base.y + +q.slice(i + 1), 1, 1, 0); ctx.fill(); ctx.stroke(); }
    ctx.setLineDash([]);
    if (!P2() && Raft.mat() === 's') { ctx.fillStyle = `rgba(255,200,90,${0.16 + 0.08 * Math.sin(T * 4)})`; for (const q of tileList()) if (isWood(q.t)) C2.diamond(s.base.x + q.x, s.base.y + q.y, 1, 1, C2.bob(T), true); }
    if (G.hover && G.hover.cell && cand.has(key(G.hover.cell.x, G.hover.cell.y))) {
      ctx.fillStyle = 'rgba(0,240,255,0.45)'; C2.diamond(s.base.x + G.hover.cell.x, s.base.y + G.hover.cell.y, 1, 1, 0, true);
    }
  },
  drawGhost() {
    if ((G.mode !== 'build' && G.mode !== 'move') || !G.hover || !G.hover.cell || !G.buildType) return;
    const s = G.s, ctx = C2.ctx, d = rdef(G.buildType, G.buildRot);
    const { x, y } = G.hover.cell;
    const mv = G.mode === 'move' ? G.moveId : 0;
    const ok = canPlace(G.buildType, x, y, G.buildRot, mv);
    // 逐格显示能否放置
    for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) {
      const kk = key(x + i, y + j);
      const good = cellFree(kk, mv, d);
      ctx.fillStyle = good ? 'rgba(0,255,170,0.32)' : 'rgba(255,40,80,0.4)';
      C2.diamond(s.base.x + x + i + 0.04, s.base.y + y + j + 0.04, 0.92, 0.92, 1, true);
    }
    ctx.globalAlpha = ok ? 0.6 : 0.35;
    const nl = C2.lights.length; // 预览不发光
    if (!(A.ready && C2.artBuilding({ id: mv || 0, type: G.buildType, rot: G.buildRot ? 1 : 0, x, y, on: true }, d, 0, 1, false, false))) {
      C2.box(s.base.x + x + 0.08, s.base.y + y + 0.08, d.w - 0.16, d.h - 0.16, 1, d.ht, ok ? d.color : '#ff3d6b', { edge: '#fff' });
    }
    C2.lights.length = nl;
    ctx.globalAlpha = 1;
  },

  // ------------------------------------------------------------ 大气 / 光照
  // 夜色、黄昏、霓虹薄雾、天气色调、暗角合成到一张低分辨率叠加图，每帧只贴一次
  drawAtmosphere(T, dl) {
    const ctx = C2.ctx, w = G.s.world.weather;
    const kk = C2.W + 'x' + C2.H + ':' + Math.round(dl * 80) + ':' + w + ':' + Math.round(C2.dusk * 20);
    if (kk !== C2._ovKey) {
      C2._ovKey = kk;
      const S = 0.25;
      if (!C2.ovCv) { C2.ovCv = document.createElement('canvas'); C2.ovCtx = C2.ovCv.getContext('2d'); }
      const oc = C2.ovCv, o = C2.ovCtx;
      oc.width = Math.ceil(C2.W * S); oc.height = Math.ceil(C2.H * S);
      o.setTransform(S, 0, 0, S, 0, 0);
      const night = clamp((0.8 - dl) / 0.8, 0, 1);
      if (night > 0.02) { o.fillStyle = `rgba(14,6,48,${night * 0.6})`; o.fillRect(0, 0, C2.W, C2.H); }
      if (C2.dusk > 0.02) { // 黄金时刻
        const g = o.createLinearGradient(C2.W, 0, 0, C2.H);
        g.addColorStop(0, `rgba(255,170,90,${C2.dusk * 0.26})`); g.addColorStop(0.6, `rgba(255,110,130,${C2.dusk * 0.12})`); g.addColorStop(1, `rgba(120,80,200,${C2.dusk * 0.14})`);
        o.fillStyle = g; o.fillRect(0, 0, C2.W, C2.H);
      }
      if (C2.nightF > 0.4) { // 夜空的霓虹薄雾
        const g = o.createLinearGradient(0, 0, 0, C2.H);
        g.addColorStop(0, `rgba(255,61,242,${0.07 * C2.nightF})`); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,240,255,${0.05 * C2.nightF})`);
        o.fillStyle = g; o.fillRect(0, 0, C2.W, C2.H);
      }
      if (w === 'rain' || w === 'storm') { o.fillStyle = w === 'storm' ? 'rgba(30,40,60,0.25)' : 'rgba(60,80,100,0.12)'; o.fillRect(0, 0, C2.W, C2.H); }
      const g = o.createRadialGradient(C2.W / 2, C2.H / 2, Math.min(C2.W, C2.H) * 0.35, C2.W / 2, C2.H / 2, Math.max(C2.W, C2.H) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(5,0,25,0.32)');
      o.fillStyle = g; o.fillRect(0, 0, C2.W, C2.H);
    }
    ctx.drawImage(C2.ovCv, 0, 0, C2.W, C2.H);
    if (w === 'rain' || w === 'storm') {
      const storm = w === 'storm';
      // 水面涟漪
      ctx.strokeStyle = 'rgba(230,245,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 0; i < (storm ? 46 : 26); i++) {
        const ph = (T * 1.6 + hash(i, 31) * 5) % 1, cyc = Math.floor(T * 1.6 + hash(i, 31) * 5);
        const x = hash(i, cyc) * C2.W, y = hash(cyc, i) * C2.H, r = 2 + ph * 9;
        ctx.moveTo(x + r, y); ctx.ellipse(x, y, r, r * 0.45, 0, 0, 7);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(200,220,255,0.35)';
      ctx.beginPath();
      const n = storm ? 260 : 140;
      for (let i = 0; i < n; i++) {
        const x = (hash(i, 1) * C2.W + T * 300 * (storm ? 1.5 : 0.6)) % (C2.W + 100) - 50;
        const y = (hash(i, 2) * C2.H + T * 900) % C2.H;
        ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 18);
      }
      ctx.stroke();
      if (storm) {
        G.flash = Math.max(0, (G.flash || 0) - (G.frameDt || 0.016) * 3);
        if (!G.paused && Math.random() < 0.003) { G.flash = 1; sfx('thunder', { delay: 0.3 + Math.random() * 1.4, vol: 0.5 + Math.random() * 0.5 }); }
        if (G.flash > 0) { ctx.fillStyle = `rgba(230,240,255,${G.flash * 0.5})`; ctx.fillRect(0, 0, C2.W, C2.H); }
      }
    }
  },
  glow(color) {
    let c = C2._glow[color];
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d');
      const [r, g, b] = hexToRgb(color);
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgba(${r},${g},${b},0.8)`); gr.addColorStop(0.35, `rgba(${r},${g},${b},0.34)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      C2._glow[color] = c;
    }
    return c;
  },
  drawLights() {
    const ctx = C2.ctx, L = C2.lights;
    ctx.globalCompositeOperation = 'lighter';
    const skip = L.length > 900 ? 10 : 0; // 灯太多时舍弃最小的
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (l.r < skip) continue;
      const ry = l.ry || l.r;
      if (l.x < -l.r || l.x > C2.W + l.r || l.y < -ry || l.y > C2.H + ry) continue;
      ctx.globalAlpha = l.a > 1 ? 1 : l.a;
      ctx.drawImage(C2.glow(l.c), l.x - l.r, l.y - ry, l.r * 2, ry * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },
  makeClouds() {
    if (A.clouds) { C2.cloudSprites = A.clouds; return; }
    C2.cloudSprites = [0, 1, 2, 3].map(i => {
      const c = document.createElement('canvas'); c.width = 460; c.height = 240;
      const x = c.getContext('2d');
      x.filter = 'blur(6px)';
      const n = 6 + i;
      for (let j = 0; j < n; j++) {
        const px = 70 + j * (320 / n) + hash(i, j) * 30, r = 34 + hash(j, i * 3) * 34;
        const py = 150 - Math.sin(j / (n - 1) * Math.PI) * (40 + hash(i * 7, j) * 30);
        const g = x.createRadialGradient(px - r * 0.2, py - r * 0.35, r * 0.1, px, py, r);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.65, 'rgba(248,250,255,0.95)'); g.addColorStop(1, 'rgba(225,232,248,0)');
        x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
      }
      x.filter = 'none';
      x.globalCompositeOperation = 'source-atop';
      const lg = x.createLinearGradient(0, 70, 0, 210);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(140,160,205,0.55)');
      x.fillStyle = lg; x.fillRect(0, 0, 460, 240);
      return c;
    });
  },
  drawClouds(T, dl) {
    const ctx = C2.ctx, k = C2.cam.zoom;
    if (!C2.cloudSprites) C2.makeClouds();
    if (k > 1.2) return; // 近景不画云，只留云影
    const alpha = clamp((1.25 - k) * 0.9, 0.04, 0.8) * (0.3 + 0.7 * dl);
    const off = T * 6 * G.s.world.wind;
    const SW = C2.W + 900, SH = C2.H + 500;
    ctx.globalAlpha = alpha;
    for (let i = 0; i < 6; i++) {
      const x = hash(i, 9) * SW + off * (0.6 + hash(i, 3)) - (C2.cam.x - C2.cam.y) * 10 * k;
      const y = hash(i, 4) * SH - (C2.cam.x + C2.cam.y) * 5 * k;
      const xx = ((x % SW) + SW) % SW - 600, yy = ((y % SH) + SH) % SH - 300;
      const sc = 0.8 + hash(i, 5) * 1.1;
      ctx.drawImage(C2.stormCloud(i) || C2.cloudSprites[i % 4], xx, yy, 460 * sc, 240 * sc);
    }
    ctx.globalAlpha = 1;
  },
  drawLabels() {
    const ctx = C2.ctx, k = C2.cam.zoom;
    ctx.font = '12px "Noto Sans SC","Microsoft YaHei",sans-serif'; ctx.textAlign = 'center';
    for (const e of G.s.world.entities) {
      if (e.kind === 'debris' || e.kind === 'school') continue;
      const hov = G.hover && G.hover.e === e.id;
      const always = e.kind === 'island' || e.kind === 'base' || e.hostile || e.kind === 'survivor' || e.kind === 'hulk';
      if (!always && !hov && k < 0.9) continue;
      const p = C2.P(e.x, e.y, A.labelZ(e));
      if (p.x < -100 || p.x > C2.W + 100 || p.y < -50 || p.y > C2.H + 50) continue;
      const txt = C2.labelOf(e), foe = e.hostile || e.guard;
      const w = ctx.measureText(txt).width + 14;
      ctx.fillStyle = foe ? 'rgba(80,0,30,0.75)' : 'rgba(8,16,40,0.65)';
      roundRect(ctx, p.x - w / 2, p.y - 14, w, 19, 9); ctx.fill();
      ctx.strokeStyle = foe ? '#ff3b6b' : hov ? '#00f0ff' : 'rgba(0,240,255,0.3)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = foe ? '#ffb3c4' : '#e8f8ff';
      ctx.fillText(txt, p.x, p.y);
    }
  },
  drawLaunch(t, T) {
    const ctx = C2.ctx;
    const a = clamp((t - 1.5) / 4, 0, 1);
    if (a <= 0) return;
    const g = ctx.createLinearGradient(0, 0, 0, C2.H);
    g.addColorStop(0, `rgba(2,0,20,${a})`); g.addColorStop(1, `rgba(30,10,70,${a * 0.9})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, C2.W, C2.H);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = `rgba(255,255,255,${a * hash(i, 7)})`;
      const y = (hash(i, 2) * C2.H + t * 220 * hash(i, 3)) % C2.H;
      ctx.fillRect(hash(i, 1) * C2.W, y, 1.5, 1.5 + t * hash(i, 3) * 3);
    }
    if (a > 0.5) {
      // 基地漂浮在星海中
      ctx.globalAlpha = (a - 0.5) * 2;
      const fl = Math.sin(T * 0.8) * 8 + (1 - a) * 200;
      C2.lights.length = 0;
      C2.nightF = 1;
      C2.drawTiles(T, fl);
      for (const b of Depth.buildings()) C2.drawBuilding(b, T, fl);
      ctx.globalAlpha = 1;
      C2.drawLights();
    }
  },

  // ------------------------------------------------------------ 雷达小地图
  drawMinimap(cv) {
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, s = G.s;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, rad = W / 2 - 4, range = 60;
    ctx.fillStyle = 'rgba(4,14,30,0.85)'; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,240,255,0.25)'; ctx.lineWidth = 1;
    for (const r of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(cx, cy, rad * r, 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy); ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad); ctx.strokeStyle = 'rgba(0,240,255,0.1)'; ctx.stroke();
    const sweep = (performance.now() / 1000) % (Math.PI * 2);
    const g = ctx.createConicGradient ? ctx.createConicGradient(sweep, cx, cy) : null;
    if (g) { g.addColorStop(0, 'rgba(0,240,255,0.25)'); g.addColorStop(0.1, 'rgba(0,240,255,0)'); g.addColorStop(1, 'rgba(0,240,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fill(); }
    const c = baseCenter();
    const toM = (x, y) => {
      const dx = x - c.x, dy = y - c.y;
      return { x: cx + (dx - dy) * 0.707 / range * rad, y: cy + (dx + dy) * 0.707 / range * rad * 0.5, d: Math.hypot(dx, dy) };
    };
    for (const e of s.world.entities) {
      if (e.kind === 'debris') continue;
      const p = toM(e.x, e.y);
      if (p.d > range) continue;
      const col = e.hostile || e.guard ? '#ff3b6b' : e.kind === 'island' ? '#7dff6a' : e.kind === 'base' ? '#ffd23f' : e.kind === 'school' ? '#4ff0ff' : e.kind === 'survivor' ? '#ff9f43' : e.kind === 'hulk' ? '#ffb040' : '#e8f8ff';
      ctx.fillStyle = col;
      const sz = e.kind === 'island' ? 4 : e.kind === 'base' ? 3.5 : e.kind === 'hulk' ? 3 : 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, 7); ctx.fill();
      if (!P2() && (e.hostile || e.guard)) {   // 敌人：三角，按胜算标色（绿 有把握、黄 很悬、红 打不过）
        const c3 = ['#7dff6a', '#ffd23f', '#ff3b6b'][War.threat(e)];
        ctx.save(); ctx.translate(p.x, p.y); ctx.fillStyle = 'rgba(4,14,30,0.9)'; ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7); ctx.fill();
        ctx.fillStyle = c3; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4.6, 3.6); ctx.lineTo(-4.6, 3.6); ctx.closePath(); ctx.fill(); ctx.restore();
        if (War.has(e)) { ctx.strokeStyle = c3; ctx.beginPath(); ctx.arc(p.x, p.y, 7 + (sweep % 1) * 3, 0, 7); ctx.stroke(); }
      } else if (e.hostile) { ctx.strokeStyle = 'rgba(255,59,107,0.6)'; ctx.beginPath(); ctx.arc(p.x, p.y, sz + 2 + (sweep % 1) * 3, 0, 7); ctx.stroke(); }
    }
    if (!P2()) for (const e of s.world.entities) if (e.data.clue) {   // 有人说起过的：橙色的圈；在范围外就在边上画个小箭头
      const a = toM(e.x, e.y), dx = a.x - cx, dy = a.y - cy, l = Math.hypot(dx, dy) || 1, far = a.d > range || l > rad, m = far ? (rad - 6) / l : 1;
      ctx.save(); ctx.translate(cx + dx * m, cy + dy * m); ctx.strokeStyle = ctx.fillStyle = '#ffb040'; ctx.lineWidth = 1.5;
      if (far) { ctx.rotate(Math.atan2(dy, dx)); ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3, -3.6); ctx.lineTo(-3, 3.6); ctx.closePath(); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(0, 0, 7 + Math.sin(performance.now() / 260) * 1.2, 0, 7); ctx.stroke(); }
      ctx.restore();
    }
    const nx = World.nextSite();   // 下一件文献所在的岛：在范围外就标在雷达边上
    if (nx) {
      const a = toM(nx.q.x, nx.q.y), dx = a.x - cx, dy = a.y - cy, l = Math.hypot(dx, dy) || 1, m = Math.min(1, (rad - 7) / l), x = cx + dx * m, y = cy + dy * m;
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#e6b6ff'; ctx.strokeStyle = '#2a0c44'; ctx.lineWidth = 1;
      if (m < 1) { ctx.rotate(Math.atan2(dy, dx)); ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -5); ctx.lineTo(-2, 0); ctx.lineTo(-4, 5); ctx.closePath(); }
      else { ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, 0); ctx.lineTo(0, 6); ctx.lineTo(-5, 0); ctx.closePath(); }
      ctx.fill(); ctx.stroke(); ctx.restore();
      if (m < 1) { ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#f0d4ff'; const q = (rad - 24) / l; ctx.fillText(Math.round(nx.d), cx + dx * q, cy + dy * q + 3.5); }
    }
    if (s.base.nav) {
      const L = Route.line(), p = toM(L.x, L.y);
      ctx.strokeStyle = L.bad ? '#ffb040' : '#00f0ff';
      if (!P2()) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.clip(); ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.beginPath(); L.pts.forEach(([x, y], i) => { const q = toM(x, y); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke(); ctx.restore(); }
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.stroke();
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, 7); ctx.fill();
    G.minimapPick = (mx, my) => {   // 雷达上点中的敌人
      let b = null, bd = 9;
      for (const e of s.world.entities) if (e.hostile || e.guard) { const p = toM(e.x, e.y), d = Math.hypot(p.x - mx, p.y - my); if (p.d <= range && d < bd) { bd = d; b = e; } }
      return b;
    };
    G.minimapToWorld = (mx, my) => {
      const a = (mx - cx) / rad * range / 0.707, b = (my - cy) / (rad * 0.5) * range / 0.707;
      return { x: c.x + (a + b) / 2, y: c.y + (b - a) / 2 };
    };
  },
};

// ---------------------------------------------------------------- 颜色工具
const _rgbCache = {};
function hexToRgb(h) {
  let c = _rgbCache[h];
  if (c) return c;
  let s = h.replace('#', ''); if (s.length === 3) s = s.split('').map(q => q + q).join('');
  const n = parseInt(s, 16);
  return _rgbCache[h] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const _shadeCache = new Map();
function shade(hex, f) {
  if (hex[0] !== '#') return hex;
  const kk = hex + ((f * 50) | 0);
  let v = _shadeCache.get(kk);
  if (v) return v;
  const [r, g, b] = hexToRgb(hex);
  v = `rgb(${clamp(Math.round(r * f), 0, 255)},${clamp(Math.round(g * f), 0, 255)},${clamp(Math.round(b * f), 0, 255)})`;
  if (_shadeCache.size < 4000) _shadeCache.set(kk, v);
  return v;
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  t = clamp(t, 0, 1);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function hexA(hex, a) { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`; }
function hash(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// 默认使用 Canvas2D；main.js 启动时若 WebGL 可用会换成 PixiJS 渲染器（PX）
window.R = C2;
