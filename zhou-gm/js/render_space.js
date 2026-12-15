// 海洋崛起 —— 第二部的太空场景（挂在两种渲染器上）
// 全部用代码画，没有素材图：星空与远景、第二部的建筑、机体、碎片、冰晶云、休眠的卫星、三种残骸。
// 画法沿用 Canvas2D 画师 C2 的工具（C2.P / box / cyl / light），所以 PixiJS 烘焙贴图时也是调这里。
// render.js 和 render_pixi.js 在对应的位置用 P2() 判断后转到这里，第一部的画法不变。
'use strict';

window.SP = {
  // ============================================================== 远景
  // 整幅画一次。每个星区一种画法（SECTORS 里的 bg）
  paint(x, W, H) {
    const im = SP.bgArt();
    if (im) { // 有远景插画：铺满
      const k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
      x.fillStyle = '#04050d'; x.fillRect(0, 0, W, H); x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      return;
    }
    const f = { moon: SP.paintMoon, mars: SP.paintMars, asteroids: SP.paintAsteroids, jupiter: SP.paintJupiter, helio: SP.paintHelio }[SEC().bg] || SP.paintBelt; return f(x, W, H);
  },
  // 远景插画位：sc/art/art_space_<bg>.webp（belt / moon / mars / asteroids / jupiter / helio；那只环醒着时是 art_space_helio_awake）。
  // 有图而且已经读进来了才返回图，否则返回 null，由上面的代码画
  _art: {},
  bgArt() {
    const n = 'art_space_' + SEC().bg + (G.s.jump ? '_awake' : '');
    if (!UA.hasArt(n)) return null;
    let o = SP._art[n];
    if (!o) { o = SP._art[n] = { im: new Image(), ok: false }; o.im.onload = () => { o.ok = true; }; o.im.src = UA.art(n); }
    return o.ok ? o.im : null;
  },
  // 远景的缓存要不要重画：星区换了，（日球层顶）那只环醒了，或者远景插画读进来了
  bgKey() { return SEC().bg + (G.s.jump ? ':awake' : '') + (SP.bgArt() ? ':art' : ''); },
  _sky(x, W, H, c0, c1, seed, n) { // 几种远景共用的底色和星星
    const g = x.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < (n || 420); i++) {
      const c = hash(i, seed + 3);
      x.fillStyle = `rgba(${c > 0.86 ? '255,217,176' : c < 0.14 ? '184,216,255' : '255,255,255'},${0.2 + 0.7 * hash(i, seed + 4)})`;
      const sz = 0.6 + hash(i, seed + 5) * 1.2; x.fillRect(hash(i, seed + 1) * W, hash(i, seed + 2) * H, sz, sz);
    }
  },
  _blob(x, cx, cy, r, c, a) { const q = x.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); x.fillStyle = q; x.fillRect(cx - r, cy - r, r * 2, r * 2); },
  // 第四星区：一条从左下伸到右上的石头带，太阳只剩一个小亮点
  paintAsteroids(x, W, H) {
    SP._sky(x, W, H, '#040509', '#090a14', 1100);
    const m = Math.min(W, H);
    SP._blob(x, W * 0.12, H * 0.22, m * 0.07, '255,244,214', 0.45);
    x.fillStyle = '#fff'; x.beginPath(); x.arc(W * 0.12, H * 0.22, m * 0.004, 0, 7); x.fill();
    for (let i = 0; i < 1100; i++) { // 尘
      const u = hash(i, 1111), px = u * W * 1.1 - W * 0.05, py = H * (0.95 - 0.8 * u) + (hash(i, 1112) - 0.5) * H * 0.5 * (0.5 + 0.5 * Math.sin(u * 3.1));
      x.fillStyle = `rgba(150,155,175,${0.08 + 0.25 * hash(i, 1113)})`; const sz = 0.6 + 1.6 * hash(i, 1114); x.fillRect(px, py, sz, sz);
    }
    x.lineJoin = 'round';
    for (let i = 0; i < 46; i++) { // 石头：越大的越少
      const u = hash(i, 1121), px = u * W * 1.1 - W * 0.05, py = H * (0.95 - 0.8 * u) + (hash(i, 1122) - 0.5) * H * 0.55, r = m * (0.006 + Math.pow(hash(i, 1123), 4) * 0.06), n = 6 + Math.floor(hash(i, 1124) * 3), rot = hash(i, 1125) * 6.28;
      x.beginPath();
      for (let k = 0; k < n; k++) { const a = rot + k / n * 6.283, rr = r * (0.65 + 0.5 * hash(i * 11 + k, 1126)); k ? x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8) : x.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8); }
      x.closePath();
      x.fillStyle = hash(i, 1127) > 0.7 ? '#2a2e38' : '#1e2028'; x.fill();
      x.strokeStyle = 'rgba(175,180,200,0.28)'; x.lineWidth = 1; x.stroke();
    }
    const ax = W * 0.74, ay = H * 0.16, al = m * 0.07;   // 很远的地方，一艘不是人造的船：一根带肋的细梭
    x.save(); x.translate(ax, ay); x.rotate(-0.5);
    x.fillStyle = '#000'; x.beginPath(); x.moveTo(-al, 0); x.quadraticCurveTo(0, -al * 0.12, al, 0); x.quadraticCurveTo(0, al * 0.12, -al, 0); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.3)'; x.lineWidth = 1; x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.16)'; x.beginPath(); for (let k = -3; k <= 3; k++) { x.moveTo(k * al * 0.22, -al * 0.09); x.lineTo(k * al * 0.22, al * 0.09); } x.stroke();
    x.restore();
  },
  // 第五星区：木星占了半个天空，带着条纹和大红斑；左边是两颗卫星
  paintJupiter(x, W, H) {
    SP._sky(x, W, H, '#040408', '#0a0810', 1200);
    const m = Math.min(W, H), r = m * 0.82, cx = W * 0.96, cy = H * -0.06;
    SP._blob(x, W * 0.08, H * 0.2, m * 0.05, '255,244,214', 0.4);
    x.fillStyle = '#fff'; x.beginPath(); x.arc(W * 0.08, H * 0.2, m * 0.003, 0, 7); x.fill();
    x.strokeStyle = 'rgba(210,190,160,0.12)'; x.lineWidth = 2; x.beginPath(); x.ellipse(cx, cy, r * 1.5, r * 0.2, -0.3, 0, 7); x.stroke();   // 很淡的环
    x.save();
    x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    x.translate(cx, cy); x.rotate(-0.3);
    const pal = ['#c9a87a', '#a8744a', '#e0c9a0', '#8a5a3a', '#d8b890', '#b08458', '#ead8b8', '#9a6a44'], bh = r / 8;
    for (let i = -9; i < 9; i++) { x.fillStyle = pal[(i + 90) % pal.length]; x.fillRect(-r, i * bh, r * 2, bh + 1); }
    for (let i = 0; i < 90; i++) { // 条纹边上的涡流
      const by = (Math.floor(hash(i, 1211) * 18) - 9) * bh, bx = (hash(i, 1212) - 0.5) * r * 2;
      x.fillStyle = hash(i, 1213) > 0.5 ? 'rgba(240,225,195,0.22)' : 'rgba(110,70,45,0.22)';
      x.beginPath(); x.ellipse(bx, by, r * (0.03 + hash(i, 1214) * 0.09), bh * (0.12 + hash(i, 1215) * 0.2), 0, 0, 7); x.fill();
    }
    x.fillStyle = '#b0452a'; x.beginPath(); x.ellipse(-r * 0.5, r * 0.36, r * 0.12, r * 0.07, 0, 0, 7); x.fill();   // 大红斑
    x.strokeStyle = 'rgba(240,200,170,0.5)'; x.lineWidth = 2; x.stroke();
    x.fillStyle = 'rgba(230,140,100,0.5)'; x.beginPath(); x.ellipse(-r * 0.5, r * 0.36, r * 0.07, r * 0.035, 0, 0, 7); x.fill();
    x.rotate(0.3); x.translate(-cx, -cy);
    const sh = x.createRadialGradient(cx - r * 0.2, cy + r * 0.2, r * 0.3, cx, cy, r);
    sh.addColorStop(0, 'rgba(6,3,10,0.35)'); sh.addColorStop(0.75, 'rgba(6,3,10,0.6)'); sh.addColorStop(1, 'rgba(6,3,10,0.96)');
    x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    x.restore();
    for (const [u, v, rr, c0, c1] of [[0.2, 0.42, 0.012, '#e8d060', '#8a6a20'], [0.34, 0.66, 0.016, '#e8f4f8', '#7a94a8']]) { // 木卫一、欧罗巴
      const g = x.createRadialGradient(W * u - m * rr * 0.3, H * v - m * rr * 0.3, 0, W * u, H * v, m * rr);
      g.addColorStop(0, c0); g.addColorStop(1, c1); x.fillStyle = g; x.beginPath(); x.arc(W * u, H * v, m * rr, 0, 7); x.fill();
    }
    x.strokeStyle = 'rgba(150,90,60,0.6)'; x.lineWidth = 0.8; x.beginPath();   // 欧罗巴冰壳上的裂纹
    for (let k = 0; k < 4; k++) { x.moveTo(W * 0.34 - m * 0.014, H * 0.66 + (k - 1.5) * m * 0.006); x.lineTo(W * 0.34 + m * 0.014, H * 0.66 + (k - 2) * m * 0.007); }
    x.stroke();
  },
  // 第六星区：几乎全黑。太阳是左下角一颗亮星；右上方悬着那只环——醒着的时候棱线是亮的
  paintHelio(x, W, H) {
    SP._sky(x, W, H, '#020206', '#05050c', 1300, 620);
    const m = Math.min(W, H), sx = W * 0.12, sy = H * 0.8, awake = !!G.s.jump;
    SP._blob(x, sx, sy, m * 0.045, '255,244,214', 0.5);
    x.strokeStyle = 'rgba(255,244,214,0.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(sx - m * 0.03, sy); x.lineTo(sx + m * 0.03, sy); x.moveTo(sx, sy - m * 0.03); x.lineTo(sx, sy + m * 0.03); x.stroke();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(sx, sy, m * 0.0028, 0, 7); x.fill();
    for (let i = 3; i >= 1; i--) { x.strokeStyle = `rgba(120,160,255,${0.035 * (4 - i)})`; x.lineWidth = i * 9; x.beginPath(); x.arc(sx, sy, m * 0.95, -1.5, -0.1); x.stroke(); }   // 太阳风停下来的地方：一道很淡的弧
    const cx = W * 0.76, cy = H * 0.3, r = m * 0.4;
    if (awake) SP._blob(x, cx, cy, r * 1.5, '200,210,255', 0.12);
    x.save(); x.translate(cx, cy); x.rotate(-0.38);
    x.fillStyle = '#000'; x.beginPath(); x.ellipse(0, 0, r, r * 0.34, 0, 0, 7); x.ellipse(0, 0, r * 0.84, r * 0.25, 0, 0, 7); x.fill('evenodd');
    x.lineWidth = awake ? 2 : 1;
    x.strokeStyle = `rgba(255,255,255,${awake ? 0.95 : 0.4})`; x.beginPath(); x.ellipse(0, 0, r, r * 0.34, 0, 0, 7); x.stroke();
    x.strokeStyle = `rgba(255,255,255,${awake ? 0.6 : 0.16})`; x.beginPath(); x.ellipse(0, 0, r * 0.84, r * 0.25, 0, 0, 7); x.stroke();
    x.restore();
    for (let i = 0; i < 7; i++) { // 环边上的多面体
      const an = hash(i, 1311) * 6.283, d = r * (0.8 + hash(i, 1312) * 0.7), s = r * (0.03 + hash(i, 1313) * 0.06), px = cx + Math.cos(an) * d, py = cy + Math.sin(an) * d * 0.6, rot = hash(i, 1314) * 3;
      x.fillStyle = '#000'; x.beginPath();
      for (let k = 0; k < 4; k++) { const q = [px + Math.cos(rot + k * 1.5708) * s * (k % 2 ? 0.55 : 1.25), py + Math.sin(rot + k * 1.5708) * s * (k % 2 ? 0.55 : 1.25)]; k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }
      x.closePath(); x.fill(); x.strokeStyle = `rgba(255,255,255,${awake ? 0.8 : 0.35})`; x.lineWidth = 1; x.stroke();
    }
  },
  // 第三星区：右上角一颗锈红色的行星，太阳又小又远
  paintMars(x, W, H) {
    const g = x.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, '#04040a'); g.addColorStop(1, '#0b0a16');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const blob = (cx, cy, r, c, a) => { const q = x.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); x.fillStyle = q; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
    blob(W * 0.25, H * 0.8, H * 0.7, '90,40,60', 0.14);
    for (let i = 0; i < 420; i++) {
      const c = hash(i, 1003);
      x.fillStyle = `rgba(${c > 0.86 ? '255,217,176' : c < 0.14 ? '184,216,255' : '255,255,255'},${0.2 + 0.7 * hash(i, 1004)})`;
      const sz = 0.6 + hash(i, 1005) * 1.2; x.fillRect(hash(i, 1001) * W, hash(i, 1002) * H, sz, sz);
    }
    const m = Math.min(W, H), sx = W * 0.1, sy = H * 0.3;            // 太阳：比在地球那边小一圈
    blob(sx, sy, m * 0.1, '255,244,214', 0.5);
    x.fillStyle = '#fff'; x.beginPath(); x.arc(sx, sy, m * 0.006, 0, 7); x.fill();
    for (const [fx, fy] of [[0.3, 0.13], [0.6, 0.62]]) {              // 还亮着灯的轨道工厂：一道细线上几点暖光
      x.strokeStyle = 'rgba(150,160,180,0.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(W * fx - 9, H * fy + 3); x.lineTo(W * fx + 9, H * fy - 3); x.stroke();
      x.fillStyle = '#ffd98a'; for (let k = -1; k <= 1; k++) x.fillRect(W * fx + k * 6 - 1, H * fy - k * 2 - 1, 2, 2);
    }
    const r = m * 0.5, cx = W * 0.86, cy = H * 0.08;
    for (let i = 3; i >= 1; i--) { x.strokeStyle = `rgba(255,160,110,${0.05 * (4 - i)})`; x.lineWidth = i * 5; x.beginPath(); x.arc(cx, cy, r + i * 2.5, 0, 7); x.stroke(); }   // 一层很薄的大气
    x.save();
    x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    const mg = x.createRadialGradient(cx - r * 0.45, cy + r * 0.45, r * 0.1, cx, cy, r * 1.1);
    mg.addColorStop(0, '#b9683c'); mg.addColorStop(0.6, '#96482a'); mg.addColorStop(1, '#6e3220');
    x.fillStyle = mg; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    x.fillStyle = 'rgba(50,20,14,0.28)';                               // 暗色的平原
    for (let i = 0; i < 8; i++) { x.beginPath(); x.ellipse(cx + (hash(i, 1011) - 0.65) * r * 1.3, cy + (hash(i, 1012) - 0.15) * r * 1.2, r * (0.12 + hash(i, 1013) * 0.22), r * (0.06 + hash(i, 1014) * 0.1), hash(i, 1015) * 3, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(235,175,125,0.12)';                            // 浮尘
    for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(cx + (hash(i, 1021) - 0.7) * r * 1.2, cy + (hash(i, 1022) - 0.1) * r * 1.1, r * (0.2 + hash(i, 1023) * 0.2), r * (0.05 + hash(i, 1024) * 0.06), -0.4, 0, 7); x.fill(); }
    x.lineJoin = 'round'; x.lineCap = 'round';                         // 水手谷：一道很长的裂口
    for (const [lw, al] of [[r * 0.03, 0.3], [r * 0.012, 0.6]]) {
      x.strokeStyle = `rgba(40,14,10,${al})`; x.lineWidth = lw; x.beginPath();
      for (let i = 0; i <= 12; i++) { const t = i / 12, px = cx - r * (0.78 - 0.56 * t), py = cy + r * (0.16 + 0.3 * t) + (hash(i, 1031) - 0.5) * r * 0.05; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.stroke();
    }
    for (let i = 0; i < 70; i++) {                                     // 环形山
      const a = hash(i, 1041) * 6.283, d = Math.sqrt(hash(i, 1042)) * 0.97, cr = r * (0.006 + Math.pow(hash(i, 1043), 3) * 0.04);
      x.save(); x.translate(cx + Math.cos(a) * d * r, cy + Math.sin(a) * d * r); x.rotate(a); x.scale(Math.max(0.25, Math.sqrt(1 - d * d)), 1);
      x.fillStyle = 'rgba(40,16,12,0.3)'; x.beginPath(); x.arc(0, 0, cr, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,205,170,0.22)'; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, cr, 4.3 - a, 6.6 - a); x.stroke();
      x.restore();
    }
    x.save(); x.translate(cx - r * 0.5, cy + r * 0.8); x.rotate(-0.55);   // 极冠
    x.fillStyle = 'rgba(244,236,232,0.85)'; x.beginPath(); x.ellipse(0, 0, r * 0.2, r * 0.075, 0, 0, 7); x.fill();
    x.fillStyle = 'rgba(244,236,232,0.4)'; x.beginPath(); x.ellipse(0, -r * 0.03, r * 0.27, r * 0.11, 0, 0, 7); x.fill();
    x.restore();
    const sh = x.createLinearGradient(cx - r * 0.1, cy + r * 0.05, cx - r * 0.72, cy + r * 0.66);
    sh.addColorStop(0, 'rgba(6,3,10,0.1)'); sh.addColorStop(0.5, 'rgba(6,3,10,0.5)'); sh.addColorStop(1, 'rgba(6,3,10,0.95)');
    x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    x.restore();
    const px = W * 0.47, py = H * 0.24;                                 // 火卫一：一颗土豆
    x.fillStyle = '#463a36'; x.beginPath(); x.ellipse(px, py, m * 0.016, m * 0.011, 0.5, 0, 7); x.fill();
    x.fillStyle = 'rgba(200,170,150,0.35)'; x.beginPath(); x.ellipse(px - m * 0.004, py + m * 0.003, m * 0.009, m * 0.005, 0.5, 0, 7); x.fill();
  },
  // 第二星区：右上角一轮被砸得坑坑洼洼的月亮，左边很远的地方是地核的余烬和它的环
  paintMoon(x, W, H) {
    const g = x.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, '#03040b'); g.addColorStop(1, '#090b1c');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const blob = (cx, cy, r, c, a) => { const q = x.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); x.fillStyle = q; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
    blob(W * 0.3, H * 0.8, H * 0.7, '50,50,120', 0.16);
    for (let i = 0; i < 420; i++) {
      const c = hash(i, 863);
      x.fillStyle = `rgba(${c > 0.86 ? '255,217,176' : c < 0.14 ? '184,216,255' : '255,255,255'},${0.2 + 0.7 * hash(i, 864)})`;
      const sz = 0.6 + hash(i, 865) * 1.2; x.fillRect(hash(i, 861) * W, hash(i, 862) * H, sz, sz);
    }
    const ex = W * 0.13, ey = H * 0.24, er = Math.min(W, H) * 0.016;   // 地核的余烬：现在只是远处的一个亮点，带一圈细环
    blob(ex, ey, er * 7, '255,96,40', 0.22);
    x.strokeStyle = 'rgba(190,170,160,0.35)'; x.lineWidth = 1.2;
    x.beginPath(); x.ellipse(ex, ey, er * 4.2, er * 1.1, -0.3, 0, 7); x.stroke();
    x.fillStyle = '#ff9a5a'; x.beginPath(); x.arc(ex, ey, er, 0, 7); x.fill();
    const r = Math.min(W, H) * 0.46, cx = W * 0.84, cy = H * 0.1;       // 月亮
    x.save();
    x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    const mg = x.createRadialGradient(cx - r * 0.5, cy + r * 0.45, r * 0.1, cx, cy, r * 1.1);
    mg.addColorStop(0, '#a6a6ae'); mg.addColorStop(0.6, '#84848e'); mg.addColorStop(1, '#6a6a74');
    x.fillStyle = mg; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    x.fillStyle = 'rgba(40,42,58,0.2)';                                 // 月海
    for (let i = 0; i < 7; i++) { x.beginPath(); x.ellipse(cx + (hash(i, 871) - 0.6) * r * 1.3, cy + (hash(i, 872) - 0.2) * r * 1.2, r * (0.14 + hash(i, 873) * 0.2), r * (0.09 + hash(i, 874) * 0.13), hash(i, 875) * 3, 0, 7); x.fill(); }
    for (let i = 0; i < 150; i++) {                                     // 环形山：靠近边缘的压扁
      const a = hash(i, 881) * 6.283, d = Math.sqrt(hash(i, 882)) * 0.97, big = i < 6;
      const px = cx + Math.cos(a) * d * r, py = cy + Math.sin(a) * d * r, cr = r * (big ? 0.07 + hash(i, 883) * 0.06 : 0.008 + Math.pow(hash(i, 883), 3) * 0.05), fl = Math.sqrt(1 - d * d);
      x.save(); x.translate(px, py); x.rotate(a); x.scale(Math.max(0.25, fl), 1);
      if (big) {                                                        // 地球的碎片砸出来的新坑：一圈放射的亮纹
        x.strokeStyle = 'rgba(235,235,245,0.2)'; x.lineWidth = 1.4; x.beginPath();
        for (let k = 0; k < 14; k++) { const b = k / 14 * 6.283 + hash(i * 17 + k, 884), l = cr * (1.6 + hash(i * 17 + k, 885) * 2.4); x.moveTo(Math.cos(b) * cr, Math.sin(b) * cr); x.lineTo(Math.cos(b) * l, Math.sin(b) * l); }
        x.stroke();
      }
      x.fillStyle = big ? 'rgba(18,18,26,0.6)' : 'rgba(24,24,34,0.3)'; x.beginPath(); x.arc(0, 0, cr, 0, 7); x.fill();
      x.strokeStyle = `rgba(245,245,255,${big ? 0.4 : 0.22})`; x.lineWidth = big ? 1.6 : 1; x.beginPath(); x.arc(0, 0, cr, 4.3 - a, 6.6 - a); x.stroke();   // 太阳在左下方：亮的是坑的右上沿
      x.restore();
    }
    const sh = x.createLinearGradient(cx - r * 0.1, cy + r * 0.05, cx - r * 0.72, cy + r * 0.66);   // 朝着基地的这一侧背光，慢慢暗进夜里
    sh.addColorStop(0, 'rgba(3,4,14,0.1)'); sh.addColorStop(0.5, 'rgba(3,4,14,0.5)'); sh.addColorStop(1, 'rgba(3,4,14,0.95)');
    x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    x.restore();
    for (let i = 0; i < 260; i++) {                                     // 还没落回月面的尘埃和碎石：从月亮向左下方散开
      const u = Math.pow(hash(i, 891), 1.6), a = 2.2 + hash(i, 892) * 1.5;
      x.fillStyle = `rgba(170,170,185,${0.1 + 0.3 * hash(i, 893) * (1 - u)})`;
      const sz = 0.6 + 1.6 * hash(i, 894) * (1 - u); x.fillRect(cx + Math.cos(a) * r * (1.02 + u * 1.5), cy + Math.sin(a) * r * (1.02 + u * 1.5), sz, sz);
    }
  },
  // 第一星区：底色、星云、远处地核的余烬、一条伸向它的尘带、不动的小星星
  paintBelt(x, W, H) {
    const g = x.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, '#04050d'); g.addColorStop(1, '#0a0d22');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const blob = (cx, cy, r, c, a) => { const q = x.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); x.fillStyle = q; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
    blob(W * 0.22, H * 0.7, H * 0.7, '60,50,140', 0.2);          // 星云
    blob(W * 0.6, H * 0.25, H * 0.6, '30,90,130', 0.14);
    const ex = W * 0.82, ey = H * 0.2, er = Math.min(W, H) * 0.045;   // 地核的余烬
    blob(ex, ey, er * 6, '255,96,40', 0.2);
    for (let i = 0; i < 900; i++) {                               // 尘带：从近处一路收窄到余烬
      const u = Math.pow(hash(i, 811), 0.7), n = 1 - u;
      const px = (-0.1 + 0.92 * u) * W, py = (0.9 - 0.7 * u) * H + (hash(i, 812) - 0.5) * H * 0.42 * n;
      x.fillStyle = hash(i, 813) > 0.9 ? `rgba(255,170,110,${0.25 + 0.4 * hash(i, 814)})` : `rgba(150,160,190,${0.1 + 0.3 * hash(i, 814)})`;
      const sz = 0.6 + 2 * n * hash(i, 815); x.fillRect(px, py, sz, sz);
    }
    const eg = x.createRadialGradient(ex - er * 0.3, ey - er * 0.3, er * 0.1, ex, ey, er);
    eg.addColorStop(0, '#ffb070'); eg.addColorStop(0.5, '#e2481c'); eg.addColorStop(1, '#4a1006');
    x.fillStyle = eg; x.beginPath(); x.arc(ex, ey, er, 0, 7); x.fill();
    for (let i = 0; i < 420; i++) {                               // 远处的星
      const c = hash(i, 823);
      x.fillStyle = `rgba(${c > 0.86 ? '255,217,176' : c < 0.14 ? '184,216,255' : '255,255,255'},${0.2 + 0.7 * hash(i, 824)})`;
      const sz = 0.6 + hash(i, 825) * 1.2; x.fillRect(hash(i, 821) * W, hash(i, 822) * H, sz, sz);
    }
  },
  // Canvas2D：远景整幅贴一次，再画一层跟着镜头走的近处尘埃
  drawSpace(T) {
    const ctx = C2.ctx, W = C2.W, H = C2.H, key = C2.cv.width + 'x' + C2.cv.height + ':' + SP.bgKey();
    if (SP._bgKey !== key) {
      SP._bgKey = key;
      const cv = SP._bg || (SP._bg = document.createElement('canvas'));
      cv.width = C2.cv.width; cv.height = C2.cv.height;
      const x = cv.getContext('2d', { alpha: false });
      x.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
      SP.paint(x, W, H);
    }
    ctx.drawImage(SP._bg, 0, 0, W, H);
    const c = C2.cam, k = c.zoom, ox = (c.x - c.y) * 9 * k, oy = (c.x + c.y) * 4.5 * k;
    for (let i = 0; i < 70; i++) {
      const f = 0.4 + hash(i, 832), px = ((hash(i, 830) * W - ox * f) % W + W) % W, py = ((hash(i, 831) * H - oy * f) % H + H) % H;
      ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(T * (0.4 + hash(i, 833)) + i));
      ctx.fillStyle = hash(i, 834) > 0.8 ? '#ffd9b0' : '#dfeaff';
      ctx.fillRect(px, py, 1 + f * 0.9, 1 + f * 0.9);
    }
    ctx.globalAlpha = 1;
  },
  // Canvas2D：阴影区的压暗、暗角，和太空天气
  atmosphere(T, dl) {
    const ctx = C2.ctx, W = C2.W, H = C2.H, w = G.s.world.weather;
    const kk = W + 'x' + H + ':' + Math.round(dl * 40);
    if (kk !== SP._ovKey) {
      SP._ovKey = kk;
      const S = 0.25, oc = SP._ov || (SP._ov = document.createElement('canvas')), o = oc.getContext('2d');
      oc.width = Math.ceil(W * S); oc.height = Math.ceil(H * S);
      o.setTransform(S, 0, 0, S, 0, 0);
      SP.paintOverlay(o, W, H, dl);
    }
    ctx.drawImage(SP._ov, 0, 0, W, H);
    SP.weatherFx((x0, y0, x1, y1, col, a, lw) => { ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }, T, w, W, H);
    ctx.globalAlpha = 1;
    if (G.strikeFlash > 0.01) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, G.strikeFlash) * 0.85})`; ctx.fillRect(0, 0, W, H); G.strikeFlash -= (G.frameDt || 0.016) * 1.2; }
  },
  paintOverlay(o, W, H, dl) {
    const sh = clamp((0.75 - dl) / 0.75, 0, 1);
    o.clearRect(0, 0, W, H);
    if (sh > 0.02) { o.fillStyle = `rgba(3,4,20,${sh * 0.5})`; o.fillRect(0, 0, W, H); }
    const g = o.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,10,0.4)');
    o.fillStyle = g; o.fillRect(0, 0, W, H);
  },
  // 太空天气的线条：line(x0, y0, x1, y1, 颜色, 不透明度, 线宽)。两种渲染器各自给一个画线的函数
  weatherFx(line, T, w, W, H) {
    if (w === 'rain' || w === 'storm') {   // 微陨石：一闪而过的短线
      const n = w === 'storm' ? 16 : 10;
      for (let i = 0; i < n; i++) {
        const ph = (T * (0.5 + hash(i, 841) * 0.6) + hash(i, 842) * 7) % 1.6, cyc = Math.floor(T * (0.5 + hash(i, 841) * 0.6) + hash(i, 842) * 7);
        if (ph > 0.35) continue;
        const u = ph / 0.35, x0 = hash(i, cyc) * W * 1.2, y0 = hash(cyc, i) * H * 0.8, len = 60 + hash(i, 843) * 90;
        const px = x0 - u * 260, py = y0 + u * 150;
        line(px, py, px + len * 0.86 * (1 - u), py - len * 0.5 * (1 - u), '#fff', 0.75 * (1 - u), 1.4);
      }
    }
    if (w === 'cloudy' || w === 'storm') { // 太阳风：成片斜着飘过的金色微粒
      for (let i = 0; i < 46; i++) {
        const px = ((hash(i, 851) * W + T * (60 + hash(i, 852) * 80)) % (W + 60)) - 30, py = ((hash(i, 853) * H + T * (16 + hash(i, 852) * 20)) % (H + 40)) - 20;
        line(px, py, px + 7, py + 2, w === 'storm' ? '#ff9ad8' : '#ffd98a', 0.28 + 0.3 * hash(i, 854), 1);
      }
    }
  },

  // ============================================================== 建筑
  // 在 C2.drawBuilding 里代替素材图和第一部的程序化画法。x, y, w, h 已经向里收了一圈
  // ---- 有美术素材时用素材画（图集 sc/atlas/space@2x，索引 js/space_data.js）。没有返回 false，由下面的代码画
  // 发光层旁边再补一团光晕的颜色
  GLOW: { core: '#00f0ff', rtg: '#7dff6a', dfusion: '#ff7a2a', hfusion: '#ffd98a', ringf: '#ffcf8a', smelter: '#ff7a2a', orefine: '#ff7a2a', wafer: '#7df9ff', node: '#7df9ff', vault: '#b080ff',
    jumpcore: '#a56bff', transfer: '#8a5cff', coldjet: '#bfe9ff', ion: '#3fa0d0', lab: '#7df9ff', scope: '#7df9ff', arkbridge: '#00f0ff', radiator: '#ff5a3a', sstore: '#b080ff', emp: '#6a8ad0', lance: '#c080ff' },
  artMeta(b, d) {
    const M = A.sp && A.sp.bld;
    if (!M) return null;
    const d0 = D.BUILD[b.type];
    if (d0.w === d0.h) return M[b.type] ? [b.type, M[b.type]] : null;
    for (const kk of [b.type + (b.rot ? '_r1' : '_r0'), b.type + (b.rot ? '_r0' : '_r1')]) { const m = M[kk]; if (m && m.fp[0] === d.w && m.fp[1] === d.h) return [kk, m]; }   // 长方形占地有两个朝向，按占地匹配
    return null;
  },
  artBuilding(b, d, bob, T, active) {
    const hit = SP.artMeta(b, d);
    if (!hit) return false;
    const key = hit[0], m = hit[1], pre = 'sp_bld_' + key + '_';
    if (!A.fr[pre + 'base']) return false;
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom, nf = C2.nightF, bk = C2.baking, t = bk ? 0 : T;
    const p = C2.P(s.base.x + b.x, s.base.y + b.y, bob);   // 占地菱形的北角 = 素材的锚点
    const at = (x, y) => ({ x: p.x + (x - m.a[0]) * k, y: p.y + (y - m.a[1]) * k });   // 画布坐标（@1x）→ 屏幕
    // PixiJS 把建筑烘焙成静态贴图，会变的状态由 SP._st 传进来（见 bakeState）；Canvas2D 逐帧画，直接看现在的状态
    const st = bk && SP._st != null ? SP._st : null;
    if (st !== null) active = !!(st & 1);
    const cdOn = st !== null ? !!(st & 2) : b.cd > 0, jumping = st !== null ? !!(st & 4) : !bk && !!s.jump;
    const powered = st !== null ? !(st & 128) : bk || isPowered(), battle = !bk && s.battle ? World.get(s.battle.eid) : null, moving = st !== null ? !!(st & 64) : !bk && G.moving && b.on;
    A.draw(ctx, pre + 'base', p.x, p.y, k);
    // 活动部件。炮管平时停在素材画的方向上，交火时绕旋转中心转向目标
    let aim = 0, aimAt = null;
    const turn = (id, pv, ang, add, a) => {
      if (!ang || !pv) return add ? A.add(ctx, id, p.x, p.y, k, a) : A.draw(ctx, id, p.x, p.y, k);
      const o = at(pv[0], pv[1]);
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(ang);
      if (add) A.add(ctx, id, p.x - o.x, p.y - o.y, k, a); else A.draw(ctx, id, p.x - o.x, p.y - o.y, k);
      ctx.restore();
    };
    const out = bk ? 0 : (s.expeditions || []).length;   // 派出去了几队探测机体
    for (const n of m.parts) {
      const id = pre + n, pv = m.pivot[n];
      if (n === 'part_charging' ? !cdOn : n === 'part_active' ? cdOn : n === 'part_probe1' ? out >= 2 : n === 'part_probe2' ? out >= 1 : false) continue;
      let ang = 0;
      if (n === 'part_barrel' && pv) {
        if (battle) { // 素材里炮管朝哪边：看这一帧的中心在旋转中心的哪一侧
          const f = A.fr[id], S = A.S, o = at(pv[0], pv[1]), c = C2.P(battle.x, battle.y, 0);
          aim = ang = Math.atan2(c.y - o.y, c.x - o.x) - Math.atan2((f[6] + f[4] / 2) / S - pv[1], (f[5] + f[3] / 2) / S - pv[0]); aimAt = pv;
        }
      } else if (n === 'part_arm') ang = bk ? 0 : Math.sin(t * 0.7 + b.id) * 0.2;
      else if (n === 'part_dish' || n === 'part_scope') ang = bk ? 0 : Math.sin(t * 0.2 + b.id) * 0.08;
      turn(id, pv, ang);
    }
    // 发光层：加色叠上去，什么时候亮按图层的名字定
    const lv = st !== null ? ((st >> 3) & 7) / 4 : bk ? 0.75 : clamp(getR('power') / Math.max(1, cap('power')), 0, 1), gc = SP.GLOW[b.type];
    for (const n of m.emis) {
      let a, glow = false;
      if (n.indexOf('emis_window') === 0) { a = 0.55 + 0.45 * nf; glow = n === 'emis_window1' || n === 'emis_window'; }
      else if (n === 'emis_night') a = 0.2 + 0.8 * nf;
      else if (n === 'emis_breath') { a = bk ? 0.9 : 0.62 + 0.33 * Math.sin(t * 2.2 + b.id); glow = true; }
      else if (n === 'emis_beacon') a = bk ? 0.8 : 0.45 + 0.4 * Math.sin(t * 1.3 + b.id * 2);
      else if (n === 'emis_active' || n === 'emis_fire') { a = active ? (bk ? 0.9 : 0.78 + 0.22 * Math.sin(t * (n === 'emis_fire' ? 7 : 3) + b.id)) : 0; glow = true; }
      else if (n === 'emis_power' || n === 'emis_coil' || n === 'emis_strip') { a = powered ? 0.5 + 0.45 * nf : 0; glow = n !== 'emis_strip'; }
      else if (n.indexOf('emis_charge_') === 0) a = lv > 0.02 && +n.slice(12) <= Math.ceil(lv * 4 - 0.001) ? 0.9 : 0;   // 电量条：四格
      else if (n === 'emis_thrust') { a = moving ? 1 : 0.22; glow = true; }
      else if (n === 'emis_ring') { a = bk ? 0.8 : 0.65 + 0.25 * Math.sin(t * 1.6 + b.id); glow = true; }
      else if (n === 'emis_charge') { a = jumping ? (bk ? 0.9 : 0.6 + 0.4 * Math.sin(t * 6)) : 0; glow = a > 0; }   // 跃迁核心充能时环心发白
      else if (n === 'emis_heat') { a = 0.75; glow = true; }
      else a = 0.4 + 0.6 * nf;
      turn(pre + n, aimAt, n === 'emis_strip' ? aim : 0, true, a);   // 粒子长矛的光带跟着炮管转
      if (glow && gc && a > 0.05) { const f = A.fr[pre + n], S = A.S, q = at((f[5] + f[3] / 2) / S, (f[6] + f[4] / 2) / S); C2.light(q.x, q.y, clamp(Math.max(f[3], f[4]) / S * 0.7, 10, 46) * k, n === 'emis_charge' ? '#ffffff' : gc, a * (n === 'emis_thrust' && moving ? 0.9 : 0.45)); }
    }
    // 元数据里登记的灯：blink 一直闪，active 开工才闪，fire 交火时在炮口闪
    for (let i = 0; i < m.lights.length; i++) {
      const l = m.lights[i];
      let q = at(l.x, l.y), a;
      if (l.t === 'fire') {
        if (!battle || Math.sin(T * 30 + b.id + i) < 0.2) continue;
        if (aim && aimAt) { const o = at(aimAt[0], aimAt[1]), dx = q.x - o.x, dy = q.y - o.y, cs = Math.cos(aim), sn = Math.sin(aim); q = { x: o.x + dx * cs - dy * sn, y: o.y + dx * sn + dy * cs }; }
        a = 0.9;
      } else if (l.t === 'active') a = active ? C2.blink(3, b.id + i, 0.15, 0.85) : 0;
      else a = C2.blink(1.6, b.id + i * 2, 0.25, 0.9);
      C2.light(q.x, q.y, l.s * (l.t === 'fire' ? 11 : 7.5) * k, l.c, a);
    }
    if (jumping && !bk && b.type === 'jumpcore') { // 充能：一圈圈往里收的环
      const jr = A.spFrame('sp_fx_jump_ring', T + b.id * 0.13, 10), f = A.fr[pre + 'emis_ring'];
      if (jr && f) { const q = at((f[5] + f[3] / 2) / A.S, (f[6] + f[4] / 2) / A.S); A.add(ctx, jr, q.x, q.y, k * 0.8, 0.85); }
    }
    if (moving && !bk && d.thrust && Math.random() < 0.35) G.particles.push({ x: s.base.x + b.x + d.w / 2, y: s.base.y + b.y + d.h / 2, z: d.ht, vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: 14, life: 0.9, max: 0.9, size: 3, c: '160,220,255', type: 'wake' });
    return true;
  },
  // PixiJS 用：这座建筑现在是什么状态（开工、护盾充能、跃迁充能、电量几格、推进器点火、断电），编成一个数。状态不同就各烘焙一张贴图
  bakeState(b, d) {
    const hit = SP.artMeta(b, d);
    if (!hit) return undefined;
    const m = hit[1];
    let st = (b.eff || 0) > 0.01 || (!d.workers && !d.in && !d.idle) ? 1 : 0;
    if (b.cd > 0) st |= 2;
    if (b.type === 'jumpcore' && G.s.jump) st |= 4;
    if (m.emis.indexOf('emis_charge_1') >= 0) st |= Math.ceil(clamp(getR('power') / Math.max(1, cap('power')), 0, 1) * 4 - 0.001) << 3;
    if (d.thrust && G.moving && b.on) st |= 64;
    if (!isPowered() && (m.emis.indexOf('emis_power') >= 0 || m.emis.indexOf('emis_coil') >= 0 || m.emis.indexOf('emis_strip') >= 0)) st |= 128;
    return st;
  },
  // ---- 特效素材（G.fx 里 type 为 'sp' 的条目）：anim = 一次性序列帧；beam = 裁定落下的那道竖着的光
  fxDraw(f) {
    const ctx = C2.ctx, k = C2.cam.zoom, p = C2.P(f.x, f.y, f.z || 0);
    if (f.beam) {
      const fr = A.fr.sp_fx_strike_beam;
      if (!fr) return;
      const w = fr[3] / A.S * k * 1.5, h = 620 * k, op = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, f.life / f.max * 1.6);
      ctx.drawImage(A.pages[fr[0]], fr[1], fr[2], fr[3], fr[4], p.x - w / 2, p.y - h, w, h);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
      return;
    }
    const id = A.spFrame(f.anim, 0, 0, 1 - f.life / f.max);
    if (id) A.add(ctx, id, p.x, p.y, k * (f.s || 1), f.a === undefined ? 1 : f.a);
  },
  pxFx(f) {
    const p = ISO(f.x, f.y, f.z || 0), id = f.beam ? 'sp_fx_strike_beam' : A.spFrame(f.anim, 0, 0, 1 - f.life / f.max), tx = id && PX.frameTex(id);
    if (!tx) return;
    const g = tx._f, q = 1 / A.S, sp = PX.fxP.get();   // 这个池子里的精灵以中心为锚点，所以按裁剪后的中心摆
    sp.texture = tx; sp.tint = 0xffffff; sp.rotation = 0;
    if (f.beam) { const h = 620; sp.position.set(p.x, p.y - h / 2); sp.scale.set(q * 1.5, h / g[4]); sp.alpha = Math.min(1, f.life / f.max * 1.6); }
    else { const sc = (f.s || 1) * q; sp.position.set(p.x + (g[5] + g[3] / 2 - g[7]) * sc, p.y + (g[6] + g[4] / 2 - g[8]) * sc); sp.scale.set(sc); sp.alpha = f.a === undefined ? 1 : f.a; }
  },
  building(b, d, x, y, w, h, bob, T, active) {
    if (A.sp && SP.artBuilding(b, d, bob, T, active)) return;
    const ctx = C2.ctx, k = C2.cam.zoom, cx = x + w / 2, cy = y + h / 2, col = d.color, nf = C2.nightF;
    const P = (px, py, z) => C2.P(px, py, bob + (z || 0));
    const frontRect = (f, u0, u1, v0, v1, fill) => { // 朝左下那面墙上的一块矩形（u：沿墙 0–1，v：高度 0–1）
      const top = (u, v) => ({ x: f.D.x + (f.C.x - f.D.x) * u, y: f.D0.y + (f.C0.y - f.D0.y) * u + ((f.D.y - f.D0.y) * v) });
      const a = top(u0, v0), b2 = top(u1, v0), c2 = top(u1, v1), d2 = top(u0, v1);
      ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(d2.x, d2.y); ctx.fill();
      return { x: (a.x + c2.x) / 2, y: (a.y + c2.y) / 2 };
    };
    switch (d.style) {
      case 'core': { // 六边形舱体上一圈青色的窗，顶上是潮汐的光
        C2.box(x + 0.12, y + 0.12, w - 0.24, h - 0.24, bob, 5, '#3a4258');
        const c = C2.cyl(cx, cy, 0.3, bob + 5, 12, '#2b3350', '#39446a');
        ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 1.6 * k;
        ctx.beginPath(); ctx.ellipse(c.S.x, c.S.y - 6 * k, c.rx, c.ry, 0, 0.1, Math.PI - 0.1); ctx.stroke();
        const wing = [P(x + 0.02, cy - 0.2, 9), P(x + 0.02, cy + 0.22, 9), P(x + 0.3, cy + 0.22, 12), P(x + 0.3, cy - 0.2, 12)];   // 贴在舱壁上的一小片帆板
        ctx.fillStyle = '#2f4aa0'; ctx.beginPath(); wing.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.fill();
        ctx.fillStyle = '#bff6ff'; ctx.beginPath(); ctx.arc(c.T.x, c.T.y, 2.4 * k, 0, 7); ctx.fill();
        C2.light(c.T.x, c.T.y, 30 * k, '#00f0ff', C2.pulse(2.2, 0, 0.55, 0.2));
        C2.light(c.S.x, c.S.y - 6 * k, 16 * k, '#ff3df2', 0.25 + 0.3 * nf);
        break;
      }
      case 'solar': { // 支架上一块深蓝的板，带网格
        C2.box(cx - 0.08, cy - 0.08, 0.16, 0.16, bob, 4, '#59626e');
        const f = C2.box(x + 0.03, y + 0.03, w - 0.06, h - 0.06, bob + 4, 2, '#1c2a5c', { top: '#2f4aa0', edge: 'rgba(170,205,255,0.5)' });
        ctx.strokeStyle = 'rgba(150,195,255,0.4)'; ctx.lineWidth = Math.max(0.6, 0.7 * k); ctx.beginPath();
        const nu = Math.round(d.w * 3), nv = Math.round(d.h * 3);
        for (let i = 1; i < nu; i++) { const t = i / nu; ctx.moveTo(f.A.x + (f.B.x - f.A.x) * t, f.A.y + (f.B.y - f.A.y) * t); ctx.lineTo(f.D.x + (f.C.x - f.D.x) * t, f.D.y + (f.C.y - f.D.y) * t); }
        for (let i = 1; i < nv; i++) { const t = i / nv; ctx.moveTo(f.A.x + (f.D.x - f.A.x) * t, f.A.y + (f.D.y - f.A.y) * t); ctx.lineTo(f.B.x + (f.C.x - f.B.x) * t, f.B.y + (f.C.y - f.B.y) * t); }
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.moveTo(f.A.x, f.A.y); ctx.lineTo(f.B.x, f.B.y); ctx.lineTo((f.B.x + f.C.x) / 2, (f.B.y + f.C.y) / 2); ctx.fill();
        break;
      }
      case 'dock': { // 一块充电平台，两根亮绿灯的桩
        C2.box(x, y, w, h, bob, 3, '#59626e', { top: '#6b7684' });
        for (const [px, py, i] of [[x + 0.16, y + 0.16, 0], [x + w - 0.3, y + h - 0.3, 1]]) {
          const f = C2.box(px, py, 0.14, 0.14, bob + 3, d.ht - 3, '#8a98bc');
          C2.light(f.A.x, f.A.y + 2 * k, 9 * k, '#7dff6a', C2.blink(1.6, b.id + i * 2, 0.25, 0.9));
          ctx.fillStyle = '#7dff6a'; ctx.fillRect(f.D.x + k, f.D.y + 2 * k, 2 * k, 2 * k);
        }
        break;
      }
      case 'locker': { // 带一道警示条的货箱
        const f = C2.box(x, y, w, h, bob, d.ht, col);
        frontRect(f, 0.08, 0.92, 0.42, 0.56, '#ffd23f');
        frontRect(f, 0.4, 0.6, 0.05, 0.38, 'rgba(20,26,40,0.7)');
        C2.light(f.C.x, f.C.y, 12 * k, '#ffd98a', 0.5 * nf);
        break;
      }
      case 'arm': { // 底座上一只会动的机械臂
        C2.box(x + 0.2, y + 0.2, w - 0.4, h - 0.4, bob, 5, '#4a5468');
        const t = C2.baking ? 0.6 : T * 0.7 + b.id, p0 = P(cx, cy, 5);
        const p1 = { x: p0.x - 5 * k + Math.sin(t) * 3 * k, y: p0.y - 13 * k }, p2 = { x: p1.x + 12 * k + Math.cos(t * 0.8) * 3 * k, y: p1.y - 4 * k + Math.sin(t * 1.3) * 3 * k };
        ctx.strokeStyle = col; ctx.lineWidth = 2.6 * k; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.lineWidth = 1.4 * k; ctx.beginPath(); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p2.x + 4 * k, p2.y - 3 * k); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p2.x + 4 * k, p2.y + 3 * k); ctx.stroke();
        ctx.fillStyle = '#2b3350'; for (const q of [p0, p1]) { ctx.beginPath(); ctx.arc(q.x, q.y, 2 * k, 0, 7); ctx.fill(); }
        C2.light(p2.x, p2.y, 10 * k, '#ffb860', active ? 0.5 : 0.15);
        break;
      }
      case 'rtg': { // 带散热片的圆柱，顶上一圈荧绿
        const c = C2.cyl(cx, cy, Math.min(w, h) * 0.34, bob, d.ht * 0.75, '#4e6b5a', '#7fc08a');
        ctx.strokeStyle = 'rgba(20,30,26,0.55)'; ctx.lineWidth = 1.2 * k; ctx.beginPath();
        for (let i = -3; i <= 3; i++) { const px = c.S.x + i * c.rx * 0.28; ctx.moveTo(px, c.S.y + c.ry * 0.9 - Math.abs(i) * k); ctx.lineTo(px, c.T.y + c.ry * 0.9 - Math.abs(i) * k); }
        ctx.stroke();
        C2.light(c.T.x, c.T.y, 26 * k, '#7dff6a', C2.pulse(1.4, b.id, 0.45, 0.15));
        break;
      }
      case 'smelter': { // 炉口在正面，开工时发红
        const f = C2.box(x, y, w, h, bob, d.ht * 0.6, col);
        const m = frontRect(f, 0.3, 0.7, 0.1, 0.55, active ? '#ffb24a' : '#3a2620');
        C2.light(m.x, m.y, 26 * k, '#ff7a2a', active ? C2.pulse(5, b.id, 0.7, 0.2) : 0);
        const c = C2.cyl(x + w * 0.72, y + h * 0.28, 0.2, bob + d.ht * 0.6, d.ht * 0.4, '#6a4a40', active ? '#ffcf8a' : '#4a3a36');
        C2.light(c.T.x, c.T.y, 14 * k, '#ffb24a', active ? 0.6 : 0);
        break;
      }
      case 'tanks': case 'tank1': { // 储罐
        const n = d.style === 'tank1' ? 1 : 2, rad = d.style === 'tank1' ? 0.3 : 0.26;
        for (let i = 0; i < n; i++) {
          const u = n === 1 ? 0.5 : 0.27 + i * 0.46;
          const c = C2.cyl(d.w >= d.h ? x + w * u : cx, d.w >= d.h ? cy : y + h * u, rad, bob, d.ht, col, shade(col, 1.25));
          ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(c.S.x - c.rx, c.S.y - d.ht * 0.55 * k, c.rx * 2, 1.6 * k);
          if (i === 0) C2.light(c.T.x, c.T.y, 12 * k, '#7df9ff', 0.3 + 0.3 * nf);
        }
        break;
      }
      case 'gastank': { // 气罐：底座上四只圆罐，每只一道白箍
        C2.box(x, y, w, h, bob, 3, '#4a5468');
        for (const [u, v] of [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]]) {
          const c = C2.cyl(x + w * u, y + h * v, Math.min(w, h) * 0.19, bob + 3, d.ht - 3, col, shade(col, 1.25));
          ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(c.S.x - c.rx, c.S.y - (d.ht - 3) * 0.6 * k, c.rx * 2, 1.4 * k);
        }
        const m = P(cx, cy, d.ht * 0.6);
        C2.light(m.x, m.y, 18 * k, '#ffd98a', 0.2 + 0.3 * nf);
        break;
      }
      case 'yard': { // 舱段船坞：一块平台，四根黄色的塔柱架着两道横梁，中间是一段没造完的舱体
        C2.box(x, y, w, h, bob, 3, '#3f4c5a', { top: '#566474' });
        const th = d.ht * 0.8, post = (u, v) => C2.box(x + w * u, y + h * v, w * 0.07, h * 0.07, bob + 3, th, col);
        post(0.1, 0.08); post(0.83, 0.08);
        const seg = C2.box(x + w * 0.3, y + h * 0.28, w * 0.4, h * 0.46, bob + 3, d.ht * 0.32, '#8a98a8', { top: '#aab6c4' });
        ctx.strokeStyle = 'rgba(20,26,40,0.45)'; ctx.lineWidth = k; ctx.beginPath();   // 舱段上的肋
        for (let i = 1; i < 4; i++) { const t = i / 4; ctx.moveTo(seg.D.x + (seg.C.x - seg.D.x) * t, seg.D.y + (seg.C.y - seg.D.y) * t); ctx.lineTo(seg.D0.x + (seg.C0.x - seg.D0.x) * t, seg.D0.y + (seg.C0.y - seg.D0.y) * t); }
        ctx.stroke();
        post(0.1, 0.85); post(0.83, 0.85);
        ctx.strokeStyle = col; ctx.lineWidth = 2.4 * k; ctx.lineCap = 'round';
        for (const u of [0.135, 0.865]) { const a = P(x + w * u, y + h * 0.11, 3 + th), e = P(x + w * u, y + h * 0.89, 3 + th); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke(); }
        const ga = P(x + w * 0.135, y + h * 0.5, 3 + th), gb = P(x + w * 0.865, y + h * 0.5, 3 + th), hook = P(cx, y + h * 0.5, 3 + d.ht * 0.32);   // 吊着舱段的行车
        ctx.lineWidth = 1.8 * k; ctx.beginPath(); ctx.moveTo(ga.x, ga.y); ctx.lineTo(gb.x, gb.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(220,230,240,0.7)'; ctx.lineWidth = k; ctx.beginPath(); ctx.moveTo((ga.x + gb.x) / 2, (ga.y + gb.y) / 2); ctx.lineTo(hook.x, hook.y); ctx.stroke();
        C2.light(seg.C.x, seg.C.y, 12 * k, '#bff6ff', active ? C2.blink(9, b.id, 0, 0.9) : 0);   // 焊花
        C2.light(ga.x, ga.y, 9 * k, '#ffb24a', C2.blink(1.5, b.id, 0.2, 0.7));
        break;
      }
      case 'armory': { // 武备舱：一座带红色警示条的矮堡，顶上码着一排炮管
        const f = C2.box(x, y, w, h, bob, d.ht * 0.6, col);
        frontRect(f, 0.05, 0.95, 0.72, 0.88, '#ff5470');
        frontRect(f, 0.38, 0.62, 0, 0.6, '#1c2030');
        ctx.lineCap = 'round';
        for (let i = 0; i < 4; i++) {   // 炮管：先画压在顶上的影子，再画抬起来一点的管身，管口一圈深色
          const u = 0.2 + i * 0.2, z = d.ht * 0.6, a0 = P(x + w * u, y + h * 0.22, z), e0 = P(x + w * u, y + h * 0.8, z), a = P(x + w * u, y + h * 0.22, z + 3), e = P(x + w * u, y + h * 0.8, z + 3);
          ctx.strokeStyle = 'rgba(10,12,24,0.45)'; ctx.lineWidth = 3.4 * k; ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(e0.x, e0.y); ctx.stroke();
          ctx.strokeStyle = '#c0c8d8'; ctx.lineWidth = 2.6 * k; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke();
          ctx.fillStyle = '#2a3040'; ctx.beginPath(); ctx.arc(e.x, e.y, 1.5 * k, 0, 7); ctx.fill();
        }
        C2.light(f.A.x, f.A.y + 4 * k, 12 * k, '#ff5470', active ? C2.blink(2.4, b.id, 0.2, 0.8) : 0.15);
        break;
      }
      case 'fab': { // 厂房：正面一扇卷帘门，顶上一盏旋转警示灯
        const f = C2.box(x, y, w, h, bob, d.ht * 0.62, '#3f5560');
        frontRect(f, 0.12, 0.5, 0, 0.7, '#1c2530');
        frontRect(f, 0.12, 0.5, 0.7, 0.8, '#ffd23f');
        for (let i = 0; i < 3; i++) { const q = frontRect(f, 0.6 + i * 0.12, 0.68 + i * 0.12, 0.45, 0.65, nf > 0.35 ? '#ffe3a0' : 'rgba(40,60,80,0.6)'); if (nf > 0.35) C2.light(q.x, q.y, 8 * k, '#ffe3a0', 0.5); }
        const tp = P(x + w * 0.8, y + h * 0.2, d.ht * 0.62);
        C2.antenna(tp, 12, T, b);
        C2.light(f.A.x, f.A.y + 4 * k, 12 * k, '#ffb24a', active ? C2.blink(3, b.id, 0.1, 0.8) : 0);
        break;
      }
      case 'clean': { // 洁净间：白色的盒子，一条青色的窗
        const f = C2.box(x, y, w, h, bob, d.ht * 0.7, '#c4ccdc');
        const q = frontRect(f, 0.08, 0.92, 0.5, 0.72, active ? '#7df9ff' : '#3a4a5c');
        C2.light(q.x, q.y, 22 * k, '#7df9ff', active ? 0.35 + 0.35 * nf : 0);
        C2.box(x + w * 0.55, y + h * 0.15, w * 0.3, h * 0.3, bob + d.ht * 0.7, 4, '#8a94a8');
        break;
      }
      case 'lab': { // 分析舱：顶上一面天线
        const f = C2.box(x, y, w, h, bob, d.ht * 0.6, col);
        for (let i = 0; i < 4; i++) { const q = frontRect(f, 0.1 + i * 0.22, 0.24 + i * 0.22, 0.3, 0.62, nf > 0.35 || active ? '#bff6ff' : 'rgba(40,60,80,0.6)'); if (nf > 0.35) C2.light(q.x, q.y, 8 * k, '#7df9ff', 0.5); }
        C2.dish(P(cx, cy, d.ht * 0.6), T);
        C2.antenna(P(x + w * 0.82, y + h * 0.2, d.ht * 0.6), 16, T, b);
        break;
      }
      case 'cell': { // 电池：正面几格电量
        const f = C2.box(x, y, w, h, bob, d.ht, '#2a3a44', { top: shade(col, 0.7) });
        const lv = C2.baking ? 0.75 : clamp(getR('power') / Math.max(1, cap('power')), 0, 1);
        for (let i = 0; i < 4; i++) frontRect(f, 0.14, 0.86, 0.12 + i * 0.2, 0.26 + i * 0.2, i / 4 < lv ? col : 'rgba(10,16,24,0.7)');
        C2.light(f.C.x, f.C.y - d.ht * 0.5 * k, 14 * k, col, 0.25 + 0.35 * nf);
        break;
      }
      case 'thruster': { // 推进器：机座 + 朝后的喷口
        const f = C2.box(x, y, w, h, bob, d.ht * 0.45, '#4a5468');
        const c = C2.cyl(cx, cy, Math.min(w, h) * 0.3, bob + d.ht * 0.45, d.ht * 0.55, shade(col, 0.55), col);
        const on = !C2.baking && G.moving && b.on;
        C2.light(c.T.x, c.T.y, (on ? 30 : 16) * k, col, on ? 0.9 : 0.3);
        if (on && Math.random() < 0.35) G.particles.push({ x: G.s.base.x + b.x + d.w / 2, y: G.s.base.y + b.y + d.h / 2, z: d.ht, vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: 14, life: 0.9, max: 0.9, size: 3, c: '160,220,255', type: 'wake' });
        void f;
        break;
      }
      case 'gun': { // 炮：机座上一根指向目标的炮管（轨道炮是两根并排的长轨）
        C2.box(x + 0.1, y + 0.1, w - 0.2, h - 0.2, bob, 6, '#4a5468');
        const c = C2.cyl(cx, cy, 0.22, bob + 6, 5, col, shade(col, 1.2));
        const bt = !C2.baking && G.s.battle ? World.get(G.s.battle.eid) : null, long = d.w !== d.h;
        const a = bt ? Math.atan2(bt.y - cy, bt.x - cx) : (C2.baking ? -0.6 : b.id * 1.3 + Math.sin(T * 0.3 + b.id) * 0.6), len = long ? 0.75 : 0.42;
        const tip = P(cx + Math.cos(a) * len, cy + Math.sin(a) * len, 13);
        ctx.strokeStyle = '#c0c8d8'; ctx.lineCap = 'round'; ctx.lineWidth = (long ? 1.6 : 2.4) * k;
        for (const o of long ? [-1.6, 1.6] : [0]) { ctx.beginPath(); ctx.moveTo(c.T.x + o * k, c.T.y - 2 * k); ctx.lineTo(tip.x + o * k, tip.y); ctx.stroke(); }
        if (bt && Math.sin(T * 30 + b.id) > 0.2) C2.light(tip.x, tip.y, (long ? 18 : 10) * k, long ? '#7df9ff' : '#ffd98a', 0.9);
        break;
      }
      case 'plate': { // 装甲板：一块厚板，四角有铆钉
        const f = C2.box(x - 0.04, y - 0.04, w + 0.08, h + 0.08, bob, d.ht, col, { top: shade(col, 1.15) });
        ctx.fillStyle = 'rgba(20,26,40,0.5)';
        for (const q of [f.A, f.B, f.C, f.D]) { ctx.beginPath(); ctx.arc(q.x + (f.C.x - q.x) * 0.16, q.y + ((f.A.y + f.C.y) / 2 - q.y) * 0.3, 1.2 * k, 0, 7); ctx.fill(); }
        break;
      }
      case 'radiator': { // 冷辐射板：几片竖着的散热片，根部暗红
        C2.box(x + 0.1, y + 0.1, w - 0.2, h - 0.2, bob, 3, '#2a2e3a');
        for (let i = 0; i < 4; i++) {
          const u = 0.2 + i * 0.2, a = P(x + w * u, y + 0.12, 3), c = P(x + w * u, y + h - 0.12, 3);
          ctx.fillStyle = i % 2 ? '#3a3038' : '#463640';
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.lineTo(c.x, c.y - 9 * k); ctx.lineTo(a.x, a.y - 9 * k); ctx.fill();
          ctx.strokeStyle = `rgba(255,90,42,${active ? 0.7 : 0.2})`; ctx.lineWidth = 1.2 * k; ctx.beginPath(); ctx.moveTo(a.x, a.y - k); ctx.lineTo(c.x, c.y - k); ctx.stroke();
        }
        const m = P(cx, cy, 6); C2.light(m.x, m.y, 16 * k, '#ff5a2a', active ? C2.pulse(1.2, b.id, 0.22, 0.08) : 0);
        break;
      }
      case 'cloak': { // 伪装壳：一只带六边形网格的暗色罩子
        const c = C2.cyl(cx, cy, Math.min(w, h) * 0.42, bob, 5, '#22252d', '#2e323c');
        ctx.fillStyle = '#262a33'; ctx.beginPath(); ctx.ellipse(c.T.x, c.T.y, c.rx, c.rx * 0.82, 0, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = `rgba(150,170,210,${active ? 0.35 : 0.14})`; ctx.lineWidth = Math.max(0.6, 0.7 * k); ctx.beginPath();
        for (let i = 1; i < 4; i++) { const ry = c.rx * 0.82 * i / 4; ctx.moveTo(c.T.x - c.rx * Math.sqrt(1 - (i / 4) ** 2), c.T.y - ry); ctx.lineTo(c.T.x + c.rx * Math.sqrt(1 - (i / 4) ** 2), c.T.y - ry); }
        for (let i = -2; i <= 2; i++) { ctx.moveTo(c.T.x + i * c.rx * 0.33, c.T.y); ctx.quadraticCurveTo(c.T.x + i * c.rx * 0.3, c.T.y - c.rx * 0.6, c.T.x + i * c.rx * 0.12, c.T.y - c.rx * 0.8); }
        ctx.stroke();
        break;
      }
      case 'shield': { // 偏导护盾：一只半透明的罩子。挡过一次之后要充能，那时是暗的
        const c = C2.cyl(cx, cy, Math.min(w, h) * 0.4, bob, 4, '#2e4a4c', '#3c6264');
        const ready = C2.baking || !(b.cd > 0), a = active && ready ? 0.5 : 0.14;
        ctx.fillStyle = `rgba(95,208,192,${a * 0.35})`; ctx.strokeStyle = `rgba(160,255,240,${a + 0.15})`; ctx.lineWidth = Math.max(0.8, 1.1 * k);
        ctx.beginPath(); ctx.ellipse(c.T.x, c.T.y, c.rx, c.rx * 0.9, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); for (let i = 1; i < 3; i++) { const q = i / 3; ctx.moveTo(c.T.x - c.rx * Math.sqrt(1 - q * q), c.T.y - c.rx * 0.9 * q); ctx.lineTo(c.T.x + c.rx * Math.sqrt(1 - q * q), c.T.y - c.rx * 0.9 * q); }
        for (let i = -1; i <= 1; i++) { ctx.moveTo(c.T.x + i * c.rx * 0.45, c.T.y); ctx.quadraticCurveTo(c.T.x + i * c.rx * 0.4, c.T.y - c.rx * 0.6, c.T.x + i * c.rx * 0.15, c.T.y - c.rx * 0.88); }
        ctx.stroke();
        C2.light(c.T.x, c.T.y - c.rx * 0.4, 30 * k, '#5fd0c0', active && ready ? C2.pulse(1.8, b.id, 0.4, 0.15) : 0.05);
        break;
      }
      case 'decoy': { // 诱饵信标：一根杆子顶着一盏红灯
        C2.box(x + 0.3, y + 0.3, w - 0.6, h - 0.6, bob, 3, '#4a4040');
        const p0 = P(cx, cy, 3), p1 = P(cx, cy, d.ht + 6);
        ctx.strokeStyle = '#b0a0a0'; ctx.lineWidth = 1.6 * k; ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.arc(p1.x, p1.y, 2.4 * k, 0, 7); ctx.fill();
        C2.light(p1.x, p1.y, 14 * k, '#ff5a4a', C2.blink(0.9, b.id, 0.15, 0.9));
        break;
      }
      case 'jumpcore': { // 引力跃迁核心：机座上竖着一只发紫光的环；充能时中间是白的
        const f = C2.box(x + 0.08, y + 0.08, w - 0.16, h - 0.16, bob, 7, '#3a3350', { top: '#4a4268' });
        const m = P(cx, cy, 7), on = !C2.baking && G.s.jump ? 1 : 0, rr = 13 * k;
        C2.light(m.x, m.y - rr, (on ? 60 : 34) * k, '#a56bff', active ? C2.pulse(on ? 6 : 1.6, b.id, on ? 0.9 : 0.5, 0.2) : 0.1);
        ctx.strokeStyle = active ? '#e0c8ff' : '#6a5a8a'; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.ellipse(m.x, m.y - rr, rr * 0.55, rr, 0, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,61,242,0.6)'; ctx.lineWidth = 1.2 * k; ctx.beginPath(); ctx.ellipse(m.x, m.y - rr, rr * 0.3, rr * 0.62, 0, 0, 7); ctx.stroke();
        if (on) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(m.x, m.y - rr, 2.6 * k, 0, 7); ctx.fill(); }
        void f;
        break;
      }
      case 'arkbridge': { // 深空方舟舰桥：三层收上去的塔，一圈青色的窗
        const f1 = C2.box(x, y, w, h, bob, d.ht * 0.34, '#33415e');
        const f2 = C2.box(x + w * 0.16, y + h * 0.16, w * 0.68, h * 0.68, bob + d.ht * 0.34, d.ht * 0.3, '#3f5a8a');
        const f3 = C2.box(x + w * 0.34, y + h * 0.34, w * 0.32, h * 0.32, bob + d.ht * 0.64, d.ht * 0.26, '#5f7fbf');
        for (let i = 0; i < 5; i++) { const q = frontRect(f1, 0.08 + i * 0.18, 0.2 + i * 0.18, 0.4, 0.66, active ? '#7df9ff' : 'rgba(40,60,80,0.6)'); if (active && i % 2 === 0) C2.light(q.x, q.y, 9 * k, '#7df9ff', 0.5); }
        const q2 = frontRect(f2, 0.1, 0.9, 0.45, 0.7, active ? '#bff6ff' : 'rgba(40,60,80,0.6)');
        C2.light(q2.x, q2.y, 26 * k, '#00f0ff', active ? 0.45 : 0);
        const tp = P(cx, cy, d.ht * 0.9);
        C2.antenna(tp, 16, T, b);
        C2.light(tp.x, tp.y, 36 * k, '#ff3df2', active ? C2.pulse(1.3, b.id, 0.4, 0.2) : 0.05);
        void f3;
        break;
      }
      case 'fusion': { // 氘聚变堆：机座上一只发橙光的环
        const f = C2.box(x, y, w, h, bob, d.ht * 0.35, '#4a4440', { top: '#5a524c' });
        const c = C2.cyl(cx, cy, Math.min(w, h) * 0.4, bob + d.ht * 0.35, d.ht * 0.3, '#6a5648', active ? '#ffcf8a' : '#4a403a');
        ctx.strokeStyle = active ? '#fff3d0' : '#7a6a5a'; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.ellipse(c.T.x, c.T.y, c.rx * 0.68, c.ry * 0.68, 0, 0, 7); ctx.stroke();
        C2.light(c.T.x, c.T.y, 46 * k, '#ff9a3a', active ? C2.pulse(2.4, b.id, 0.75, 0.2) : 0.08);
        const q = frontRect(f, 0.08, 0.3, 0.2, 0.7, active ? '#7df9ff' : '#2a3038');
        C2.light(q.x, q.y, 10 * k, '#7df9ff', active ? 0.5 : 0);
        break;
      }
      case 'probebay': { // 自主探测坞：一块停机坪，停着两台小探测机体（派出去了就空着）
        const f = C2.box(x, y, w, h, bob, 3, '#59626e', { top: '#6b7684' });
        const away = C2.baking ? 0 : (G.s.expeditions || []).length;
        for (let i = 0; i < 2; i++) {
          const u = 0.28 + i * 0.44, q = P(d.w >= d.h ? x + w * u : cx, d.w >= d.h ? cy : y + h * u, 3);
          ctx.strokeStyle = 'rgba(255,210,63,0.7)'; ctx.lineWidth = Math.max(0.7, k); ctx.beginPath(); ctx.ellipse(q.x, q.y, 9 * k, 4.5 * k, 0, 0, 7); ctx.stroke();
          if (i >= away) SP.probe({ x: q.x, y: q.y }, k * 0.9);
        }
        C2.light(f.A.x, f.A.y + 3 * k, 10 * k, '#7dff6a', active ? C2.blink(1.2, b.id, 0.2, 0.9) : 0);
        break;
      }
      case 'uplink': { // 着陆采矿坞：一面朝着天体的天线，旁边是接矿石的漏斗
        const f = C2.box(x, y, w, h, bob, 5, '#4a5468', { top: '#5c6880' });
        const c = C2.cyl(x + w * 0.74, y + h * 0.7, 0.24, bob + 5, d.ht * 0.5, '#7a6a5a', active ? '#ffcf8a' : '#3a3430');
        C2.light(c.T.x, c.T.y, 14 * k, '#ffb24a', active ? C2.pulse(3, b.id, 0.5, 0.2) : 0);
        const m = P(x + w * 0.36, y + h * 0.36, 5);
        C2.dish(m, T);
        C2.light(m.x, m.y - 14 * k, 26 * k, '#00f0ff', active ? C2.pulse(1.6, b.id, 0.5, 0.25) : 0.1);
        if (active && !C2.baking) { // 一道投向天体的细线
          ctx.strokeStyle = `rgba(0,240,255,${0.25 + 0.25 * Math.sin(T * 4 + b.id)})`; ctx.lineWidth = Math.max(0.8, k);
          ctx.setLineDash([4 * k, 5 * k]); ctx.lineDashOffset = -T * 30 * k;
          ctx.beginPath(); ctx.moveTo(m.x, m.y - 14 * k); ctx.lineTo(m.x + 46 * k, m.y - 96 * k); ctx.stroke(); ctx.setLineDash([]);
        }
        void f;
        break;
      }
      default: C2.box(x, y, w, h, bob, d.ht, col);
    }
  },

  // ============================================================== 机体
  // 代替第一部的小人：悬浮的小机器。主角的机体大一点，拖着一条红色的飘带（原来的红围巾）
  // 以锚点对齐画一帧素材；flip = 左右镜像
  spr(id, x, y, k, flip, alpha) {
    const ctx = C2.ctx;
    if (!flip) return A.draw(ctx, id, x, y, k, alpha);
    ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1);
    const ok = A.draw(ctx, id, 0, 0, k, alpha);
    ctx.restore();
    return ok;
  },
  // 机体素材的帧：只画了朝东南、东北两个方向，另两个方向左右镜像。返回 [帧名, 是否镜像]
  chrFrame(type, dir, act, T, ph) {
    const nm = type === 'hero' ? 'self' : type === 'soldier' ? 'guard' : 'bee', d = dir || 'se';
    const pre = 'sp_chr_' + nm + '_' + (d[0] === 'n' ? 'ne' : 'se') + '_anim_';
    return [nm === 'self' && act ? pre + 'grab_0' + (Math.floor(T * 6) % 4) : pre + 'hover_0' + (Math.floor(T * 2.5 + (ph || 0)) % 2), d[1] === 'w'];
  },
  // 世界里的方向角 → 屏幕上的八个方向（探测机体的素材按这八个方向画）
  dir8(ang) {
    const c = Math.cos(ang), s = Math.sin(ang), a = Math.atan2((c + s) / 2, c - s);
    return ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'][((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
  },
  figure(q, type, k, dir, act) {
    if (A.sp && type !== 'refugee') {
      const t = C2.baking ? 0 : C2.T, fr = SP.chrFrame(type, dir, act, t, q.x * 0.013);
      if (A.fr[fr[0]]) {
        const sc = k * (type === 'hero' ? 1.15 : 1), up = (2 + (C2.baking ? 0 : Math.sin(t * 3 + q.x * 0.05) * 1.2)) * sc;
        A.draw(C2.ctx, 'sp_chr_shadow', q.x, q.y, sc, 0.6);
        SP.spr(fr[0], q.x, q.y - up, sc, fr[1]);
        C2.light(q.x, q.y - up - 7 * sc, (type === 'hero' ? 13 : 8) * sc, type === 'hero' ? '#00f0ff' : '#7df9ff', 0.3 + 0.35 * C2.nightF);
        return;
      }
    }
    const ctx = C2.ctx, T = C2.baking ? 0 : C2.T, hero = type === 'hero';
    const s = k * (hero ? 1.15 : 0.9), fy = q.y - (5 + (C2.baking ? 0 : Math.sin(T * 3 + q.x * 0.05) * 1)) * s;
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(q.x, q.y, 4.5 * s, 2 * s, 0, 0, 7); ctx.fill();
    if (hero) { // 红飘带
      ctx.strokeStyle = '#e8433d'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(q.x - 2 * s, fy - 6 * s); ctx.quadraticCurveTo(q.x - 8 * s, fy - 7 * s + Math.sin(T * 6) * 2, q.x - 12 * s, fy - 3 * s + Math.sin(T * 6 + 1) * 3); ctx.stroke();
    }
    const body = hero ? '#2f4f6f' : type === 'refugee' ? '#c9a24a' : '#39445c', cap = hero ? '#8ff4ff' : (D.PEOPLE[type] || {}).color || '#f5c46b';
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(q.x, fy - 5 * s, 4 * s, 5 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = cap; ctx.beginPath(); ctx.ellipse(q.x, fy - 8.6 * s, 3.6 * s, 2 * s, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#8a98bc'; ctx.lineWidth = 1.1 * s;    // 两只小爪
    ctx.beginPath(); ctx.moveTo(q.x - 3.4 * s, fy - 3 * s); ctx.lineTo(q.x - 5.6 * s, fy); ctx.moveTo(q.x + 3.4 * s, fy - 3 * s); ctx.lineTo(q.x + 5.6 * s, fy); ctx.stroke();
    ctx.fillStyle = hero ? '#fff' : '#7df9ff'; ctx.beginPath(); ctx.arc(q.x + 1.2 * s, fy - 5.6 * s, 1.5 * s, 0, 7); ctx.fill();   // 眼睛
    C2.light(q.x + 1.2 * s, fy - 5.6 * s, (hero ? 13 : 8) * s, hero ? '#00f0ff' : '#7df9ff', 0.35 + 0.4 * C2.nightF);
  },
  // 采冰时伸出去的机械臂和抓到的冰晶（draw：两种渲染器各自的画线、画点函数；坐标相对脚下，单位是逻辑像素）
  gatherPts(dir, T) {
    const sx = dir[1] === 'e' ? 1 : -1, sy = dir[0] === 's' ? 1 : -1, w = Math.sin(T * 5);
    return { a: [sx * 3, -9], b: [sx * 15, -14 + w * 1.5], c: [sx * (26 + w * 2), sy * 9 - 2], sx };
  },

  // ============================================================== 碎片
  debris(e, p, T, k) {
    if (A.sp) { // 素材：每种两款，慢慢晃
      const id = 'sp_ent_' + (e.sub === 'capsule' ? 'capsule' : e.sub.slice(3)) + '_0' + (1 + ((e.id || 0) % 2));
      if (A.fr[id]) {
        const c = C2.ctx, bk = C2.baking;
        c.save(); c.translate(p.x, p.y); c.rotate(bk ? 0 : Math.sin(T * 0.4 + e.seed) * 0.25);
        A.draw(c, id, 0, 0, k);
        if (A.fr[id + '_emis_breath']) A.add(c, id + '_emis_breath', 0, 0, k, bk ? 0.9 : 0.6 + 0.35 * Math.sin(T * 4 + e.seed));
        if (A.fr[id + '_emis_charge']) A.add(c, id + '_emis_charge', 0, 0, k, bk ? 0.9 : Math.sin(T * 2 + e.seed) > 0 ? 0.95 : 0.25);
        c.restore();
        if (e.sub === 'capsule') C2.light(p.x, p.y, 20 * k, '#00f0ff', C2.pulse(4, 0, 0.6, 0.3));
        else if (e.sub === 'sp_cell') C2.light(p.x, p.y, 9 * k, '#7dff6a', C2.blink(2, 0, 0.2, 0.8));
        else if (e.sub === 'sp_ice' || e.sub === 'sp_dice') C2.light(p.x, p.y, 16 * k, '#7df9ff', 0.25);
        return SP.ringIf(e, p, T, k);
      }
    }
    const ctx = C2.ctx, rot = C2.baking ? 0.3 : e.seed + T * 0.25;
    ctx.save(); ctx.translate(p.x, p.y);
    switch (e.sub) {
      case 'sp_plate':
        ctx.rotate(rot); ctx.fillStyle = '#4c5562'; ctx.beginPath(); ctx.moveTo(-11 * k, -3 * k); ctx.lineTo(8 * k, -6 * k); ctx.lineTo(12 * k, 2 * k); ctx.lineTo(-6 * k, 6 * k); ctx.fill();
        ctx.fillStyle = '#8a95a4'; ctx.beginPath(); ctx.moveTo(-11 * k, -4.5 * k); ctx.lineTo(8 * k, -7.5 * k); ctx.lineTo(12 * k, 0.5 * k); ctx.lineTo(-6 * k, 4.5 * k); ctx.fill();
        ctx.strokeStyle = 'rgba(255,138,61,0.7)'; ctx.lineWidth = k; ctx.beginPath(); ctx.moveTo(8 * k, -7.5 * k); ctx.lineTo(12 * k, 0.5 * k); ctx.stroke();
        break;
      case 'sp_truss':
        ctx.rotate(rot); ctx.strokeStyle = '#9aa4b4'; ctx.lineWidth = 1.4 * k; ctx.beginPath();
        ctx.moveTo(-14 * k, -3 * k); ctx.lineTo(14 * k, -3 * k); ctx.moveTo(-14 * k, 3 * k); ctx.lineTo(12 * k, 3 * k);
        for (let i = 0; i < 6; i++) { ctx.moveTo((-14 + i * 4.6) * k, (i % 2 ? 3 : -3) * k); ctx.lineTo((-9.4 + i * 4.6) * k, (i % 2 ? -3 : 3) * k); }
        ctx.stroke(); break;
      case 'sp_ice': case 'sp_dice':
        for (const [dx, dy, s, a] of [[-4, 0, 1, 0.3], [4, -2, 0.8, -0.4], [0, 3, 0.6, 1]]) {
          ctx.save(); ctx.translate(dx * k, dy * k); ctx.rotate(a + rot * 0.5);
          ctx.fillStyle = '#9fdcf0'; ctx.beginPath(); ctx.moveTo(0, -8 * k * s); ctx.lineTo(4 * k * s, 0); ctx.lineTo(0, 6 * k * s); ctx.lineTo(-4 * k * s, 0); ctx.fill();
          ctx.fillStyle = '#e6fbff'; ctx.beginPath(); ctx.moveTo(0, -8 * k * s); ctx.lineTo(4 * k * s, 0); ctx.lineTo(0, 0); ctx.fill();
          ctx.restore();
        }
        ctx.restore(); C2.light(p.x, p.y, 16 * k, '#7df9ff', 0.3); return SP.ringIf(e, p, T, k);
      case 'sp_cell':
        ctx.rotate(rot * 0.6); ctx.fillStyle = '#39485a'; ctx.fillRect(-7 * k, -5 * k, 14 * k, 9 * k); ctx.fillStyle = '#56687c'; ctx.fillRect(-7 * k, -5 * k, 14 * k, 3 * k);
        ctx.fillStyle = '#7dff6a'; ctx.fillRect(3 * k, -1 * k, 3 * k, 3 * k);
        ctx.restore(); C2.light(p.x + 4 * k, p.y, 9 * k, '#7dff6a', C2.blink(2, 0, 0.2, 0.8)); return SP.ringIf(e, p, T, k);
      case 'sp_tank':
        ctx.rotate(rot); ctx.fillStyle = '#b9d8e6'; ctx.beginPath(); ctx.ellipse(0, 0, 10 * k, 4.6 * k, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#4f9fc0'; ctx.fillRect(-3 * k, -4.6 * k, 5 * k, 9.2 * k); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(-9 * k, -3 * k, 16 * k, 1.4 * k);
        break;
      case 'sp_panel':
        ctx.rotate(rot); ctx.fillStyle = '#2f4aa0'; ctx.beginPath(); ctx.moveTo(-11 * k, -5 * k); ctx.lineTo(11 * k, -5 * k); ctx.lineTo(7 * k, 5 * k); ctx.lineTo(-11 * k, 5 * k); ctx.fill();
        ctx.strokeStyle = 'rgba(160,200,255,0.6)'; ctx.lineWidth = 0.8 * k; ctx.beginPath(); for (let i = -1; i <= 1; i++) { ctx.moveTo(i * 5.5 * k, -5 * k); ctx.lineTo(i * 5.5 * k, 5 * k); } ctx.moveTo(-11 * k, 0); ctx.lineTo(9 * k, 0); ctx.stroke();
        break;
      case 'sp_rock': { // 月岩：一块灰色的石头，断面上有一点金属的反光
        ctx.rotate(rot * 0.5);
        const pts = [[-9, -2], [-4, -7], [5, -6], [10, 0], [6, 6], [-5, 5]];
        ctx.fillStyle = '#5c5c66'; ctx.beginPath(); pts.forEach(([px, py], i) => i ? ctx.lineTo(px * k, py * k) : ctx.moveTo(px * k, py * k)); ctx.fill();
        ctx.fillStyle = '#9a9aa4'; ctx.beginPath(); ctx.moveTo(-9 * k, -2 * k); ctx.lineTo(-4 * k, -7 * k); ctx.lineTo(5 * k, -6 * k); ctx.lineTo(1 * k, -1 * k); ctx.fill();
        ctx.fillStyle = 'rgba(30,30,40,0.4)'; ctx.beginPath(); ctx.ellipse(3 * k, 2 * k, 2.6 * k, 1.6 * k, 0.3, 0, 7); ctx.fill();
        ctx.fillStyle = '#e0b060'; ctx.fillRect(-3 * k, 1 * k, 1.6 * k, 1.6 * k); ctx.fillRect(6 * k, -1 * k, 1.3 * k, 1.3 * k);
        break;
      }
      case 'sp_shard': // 新神的碎片：一小块黑的，只有棱上一道白线
        ctx.rotate(rot * 0.6); ctx.fillStyle = '#000'; ctx.beginPath(); ctx.moveTo(0, -9 * k); ctx.lineTo(4 * k, 0); ctx.lineTo(0, 6 * k); ctx.lineTo(-4 * k, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.moveTo(0, -9 * k); ctx.lineTo(0, 6 * k); ctx.stroke();
        break;
      case 'sp_cargo':
        ctx.rotate(rot * 0.4); ctx.fillStyle = '#5c6676'; ctx.fillRect(-9 * k, -7 * k, 18 * k, 13 * k); ctx.fillStyle = '#7a8698'; ctx.fillRect(-9 * k, -7 * k, 18 * k, 4 * k);
        ctx.fillStyle = '#ff8f3d'; ctx.fillRect(-9 * k, -1 * k, 18 * k, 2.4 * k);
        break;
      default: // 数据胶囊
        ctx.rotate(rot); ctx.fillStyle = '#e8f8ff'; ctx.beginPath(); ctx.ellipse(0, 0, 7 * k, 3.5 * k, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#00f0ff'; ctx.fillRect(-2 * k, -2 * k, 4 * k, 4 * k);
        ctx.restore(); C2.light(p.x, p.y, 20 * k, '#00f0ff', C2.pulse(4, 0, 0.6, 0.3)); return SP.ringIf(e, p, T, k);
    }
    ctx.restore();
    return SP.ringIf(e, p, T, k);
  },
  ringIf(e, p, T, k) { // 够得着的碎片外面一圈提示
    const ctx = C2.ctx;
    if (!C2.baking && World.inRange(e) && k > 0.5) { ctx.strokeStyle = `rgba(255,233,168,${0.45 + 0.3 * Math.sin(T * 5)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, 15 * k, 7.5 * k, 0, 0, 7); ctx.stroke(); }
    return true;
  },
  // 休眠的卫星
  sat(p, T, k) {
    const ctx = C2.ctx;
    if (A.sp && A.fr.sp_ent_sat) { // 素材：镜头上一点绿光，一明一灭
      const bk = C2.baking, lit = bk || Math.sin(T * 4) > 0;
      ctx.save(); ctx.translate(p.x, p.y - 6 * k); ctx.rotate(bk ? 0 : Math.sin(T * 0.6) * 0.08);
      A.draw(ctx, 'sp_ent_sat', 0, 0, k); A.add(ctx, 'sp_ent_sat_emis_awake', 0, 0, k, lit ? 0.95 : 0.2);
      ctx.restore();
      if (!bk && lit) C2.light(p.x, p.y - 6 * k, 12 * k, '#7dff6a', 0.5);
      return;
    }
    ctx.save(); ctx.translate(p.x, p.y - 6 * k); ctx.rotate(C2.baking ? -0.2 : -0.2 + Math.sin(T * 0.6) * 0.08);
    ctx.fillStyle = '#2f4aa0'; ctx.fillRect(-19 * k, -3 * k, 12 * k, 6 * k); ctx.fillRect(7 * k, -3 * k, 12 * k, 6 * k);
    ctx.strokeStyle = 'rgba(160,200,255,0.6)'; ctx.lineWidth = 0.8 * k; ctx.beginPath(); for (const x0 of [-15, -11, 11, 15]) { ctx.moveTo(x0 * k, -3 * k); ctx.lineTo(x0 * k, 3 * k); } ctx.stroke();
    ctx.fillStyle = '#c9a24a'; ctx.fillRect(-7 * k, -6 * k, 14 * k, 12 * k); ctx.fillStyle = '#e3c06a'; ctx.fillRect(-7 * k, -6 * k, 14 * k, 4 * k);
    ctx.fillStyle = '#e8eef2'; ctx.beginPath(); ctx.ellipse(0, -9 * k, 5 * k, 2.4 * k, 0, 0, 7); ctx.fill();
    ctx.restore();
    const on = C2.baking || Math.sin(T * 4) > 0;
    if (on) { ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(p.x + 4 * k, p.y - 3 * k, 1.6 * k, 0, 7); ctx.fill(); }
    if (!C2.baking && on) C2.light(p.x + 4 * k, p.y - 3 * k, 14 * k, '#ff3b3b', 0.6);
  },
  // 冰晶云（Canvas2D）
  school(e, T) {
    const ctx = C2.ctx, k = C2.cam.zoom, p = C2.P(e.x, e.y, 0);
    if (C2.off(p, 220 * k)) return;
    const cid = A.sp ? 'sp_ent_cloud_0' + (1 + (e.id % 3)) : null;
    if (cid && A.fr[cid]) { // 素材：一团薄雾，里面的闪光点单独一层
      const sc = k * e.r * SP.CLOUD;
      A.draw(ctx, cid, p.x, p.y, sc, 0.9);
      A.add(ctx, cid + '_emis_sparkle', p.x, p.y, sc, 0.55 + 0.4 * Math.sin(T * 1.3 + e.id));
      C2.light(p.x, p.y, e.r * 22 * k, '#7df9ff', 0.12);
      return;
    }
    ctx.fillStyle = 'rgba(120,220,255,0.07)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, e.r * TW * 0.7 * k, e.r * TH * 0.7 * k, 0, 0, 7); ctx.fill();
    const n = k < 0.6 ? 10 : 20;
    for (let i = 0; i < n; i++) {
      const a = T * (0.08 + hash(i, e.id) * 0.1) + i * 0.9, rr = e.r * (0.15 + hash(e.id, i) * 0.8);
      const q = C2.P(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, 4 + hash(i, 7) * 14), s = (1.4 + hash(i, 9) * 2) * k;
      ctx.globalAlpha = 0.45 + 0.5 * Math.abs(Math.sin(T * (0.8 + hash(i, 5)) + i));
      ctx.fillStyle = i % 4 ? '#bfefff' : '#fff';
      ctx.beginPath(); ctx.moveTo(q.x, q.y - s * 1.6); ctx.lineTo(q.x + s, q.y); ctx.lineTo(q.x, q.y + s * 1.2); ctx.lineTo(q.x - s, q.y); ctx.fill();
    }
    ctx.globalAlpha = 1;
    C2.light(p.x, p.y, e.r * 22 * k, '#7df9ff', 0.16);
  },
  // 三种残骸和彗核（代替第一部的海岛）。轮廓沿用存档里那一圈随机半径
  CLOUD: 89.6 / 276,   // 冰晶云素材的缩放：素材画布宽 276，对应原来那团光晕的宽度（每格半径 89.6）
  // 这个天体用哪张素材（sp_body_<名字>）。常见的几种各有两款，按实体编号轮流用
  bodyId(e) {
    const I = D.ISLANDS[e.sub] || {}, look = I.look || e.sub, v = '_0' + (1 + (e.id % 2));
    switch (look) {
      case 'wreck': return 'wreck' + v;
      case 'comet': return SEC().id === 3 ? 'comet_mars' : 'comet' + v;
      case 'hull': return I.lit ? 'hull_lit' : 'hull' + v;
      case 'rock': return I.tone === 'mars' ? 'rock_mars' : I.tone === 'io' ? 'rock_io' : I.tone === 'iron' ? 'rock_iron' + v : 'rock_moon' + v;
      default: return look;   // relic、apollo、rover、hubble、pioneer、voyager、godwreck
    }
  },
  // 素材按「直径 8 格」画，锚点在主体底面的中心；按实体的半径缩放
  artBody(e, T, k) {
    const nm = SP.bodyId(e), id = 'sp_body_' + nm, m = A.sp.body[nm];
    if (!m || !A.fr[id]) return false;
    const ctx = C2.ctx, p = C2.P(e.x, e.y, 0), sc = k * e.r / 4, bk = C2.baking, t = bk ? 0 : T, nf = C2.nightF;
    const used = e.data.depleted && !e.data.studied && m.layers.indexOf('emis_relic') < 0;   // 采空了：压暗
    if (used) { if ('filter' in ctx) ctx.filter = 'brightness(0.58) saturate(0.6)'; else ctx.globalAlpha = 0.6; }
    A.draw(ctx, id, p.x, p.y, sc);
    if (m.layers.indexOf('dust') >= 0) A.draw(ctx, id + '_dust', p.x, p.y, sc, 0.85);
    if (used) { if ('filter' in ctx) ctx.filter = 'none'; else ctx.globalAlpha = 1; }
    if (m.layers.indexOf('emis_windows') >= 0) {
      const a = nm === 'relic' ? (e.data.studied ? 0.15 : bk ? 0.8 : Math.sin(t * 3 + e.seed) > 0 ? 0.95 : 0.3)   // 舰桥残骸：应急灯一闪一闪，看过之后暗下去
        : e.data.depleted ? 0.12 : nm === 'hull_lit' ? 0.9 : 0.45 + 0.4 * nf;
      A.add(ctx, id + '_emis_windows', p.x, p.y, sc, a);
      if (a > 0.3) C2.light(p.x, p.y - 24 * sc, e.r * 16 * k, nm === 'relic' ? '#ff6b5a' : '#ffd98a', a * 0.3);
    }
    if (m.layers.indexOf('emis_relic') >= 0) { // 遗物上的光：还没看过时一呼一吸
      const a = e.data.studied ? 0.12 : bk ? 0.85 : 0.65 + 0.3 * Math.sin(t * 2 + e.seed);
      A.add(ctx, id + '_emis_relic', p.x, p.y, sc, a);
      if (!e.data.studied) C2.light(p.x, p.y - 30 * sc, e.r * 14 * k, '#ffd98a', a * 0.3);
    }
    if (nm.indexOf('comet') === 0 && !e.data.depleted) C2.light(p.x, p.y - 24 * sc, e.r * 20 * k, '#7df9ff', 0.12);
    return true;
  },
  body(e, T, k) {
    if (A.sp && SP.artBody(e, T, k)) return;
    const ctx = C2.ctx, dep = e.data.depleted ? 0.72 : 1;
    const poly = (sc, z, col) => { ctx.fillStyle = col; C2.fillPoly(C2.islandPoly(e, sc, z)); };
    const items = e.data.trees.map((t, i) => ({ t, i, p: C2.P(e.x + t[0] * e.r * 0.8, e.y + t[1] * e.r * 0.8, 10) })).sort((a, b) => a.p.y - b.p.y);
    const I = D.ISLANDS[e.sub] || {}, look = I.look || e.sub;
    if (look === 'rock' || look === 'apollo') { // 月岩碎块 / 静海碎块：一块灰色的月面，上面有环形山。火卫碎块是同一个画法，颜色发褐
      const tn = { mars: ['#221a18', '#5a4640', '#80685f', '#987f76'], iron: ['#1a1d24', '#444a58', '#667080', '#8690a4'], io: ['#2a2616', '#6e6436', '#9a8c4a', '#c0b060'] }[I.tone] || ['#26262c', '#6c6c76', '#9c9ca6', '#b6b6c0'];
      poly(1, -8, tn[0]); poly(1, 0, shade(tn[1], dep)); poly(0.86, look === 'apollo' ? 6 : 8, shade(tn[2], dep));
      if (look === 'rock') poly(0.5, 13, shade(tn[3], dep));
      for (const it of items) {
        const p = it.p, s = it.t[2] * k;
        ctx.fillStyle = 'rgba(28,28,38,0.38)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 7 * s, 3.4 * s, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(240,240,250,0.3)'; ctx.lineWidth = Math.max(0.6, 0.8 * k); ctx.beginPath(); ctx.ellipse(p.x, p.y, 7 * s, 3.4 * s, 0, 0.2, Math.PI - 0.2); ctx.stroke();
        if (look === 'rock' && it.i % 3 === 0 && !e.data.depleted) { ctx.fillStyle = '#e0b060'; ctx.fillRect(p.x + 4 * s, p.y - 5 * s, 2 * k, 2 * k); }
      }
      if (look === 'apollo') { // 四条腿的金色着陆器、一面褪成白色的旗、一串脚印
        const c = C2.P(e.x, e.y, 6), u = k * 2.1;
        ctx.fillStyle = 'rgba(20,20,28,0.5)';
        for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(c.x + (14 + i * 5) * u, c.y + (4 + Math.sin(i * 1.7) * 2 + i * 1.2) * u, 1.3 * u, 0.7 * u, 0.5, 0, 7); ctx.fill(); }
        ctx.strokeStyle = '#b9bcc6'; ctx.lineWidth = 1.2 * u; ctx.lineCap = 'round'; ctx.beginPath();
        for (const sx of [-1, 1]) { ctx.moveTo(c.x + sx * 6 * u, c.y - 8 * u); ctx.lineTo(c.x + sx * 12 * u, c.y + 1 * u); ctx.moveTo(c.x + sx * 4 * u, c.y - 6 * u); ctx.lineTo(c.x + sx * 7 * u, c.y + 4 * u); }
        ctx.stroke();
        ctx.fillStyle = '#8a8d98'; for (const [fx, fy] of [[-12, 1], [12, 1], [-7, 4], [7, 4]]) { ctx.beginPath(); ctx.ellipse(c.x + fx * u, c.y + fy * u, 2.4 * u, 1 * u, 0, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#b8862e'; ctx.beginPath(); ctx.moveTo(c.x - 8 * u, c.y - 6 * u); ctx.lineTo(c.x - 5 * u, c.y - 13 * u); ctx.lineTo(c.x + 5 * u, c.y - 13 * u); ctx.lineTo(c.x + 8 * u, c.y - 6 * u); ctx.lineTo(c.x + 4 * u, c.y - 3 * u); ctx.lineTo(c.x - 4 * u, c.y - 3 * u); ctx.fill();
        ctx.fillStyle = '#e8c060'; ctx.beginPath(); ctx.moveTo(c.x - 5 * u, c.y - 13 * u); ctx.lineTo(c.x + 5 * u, c.y - 13 * u); ctx.lineTo(c.x + 3 * u, c.y - 9 * u); ctx.lineTo(c.x - 6.5 * u, c.y - 9 * u); ctx.fill();
        ctx.fillStyle = '#3a3d48'; ctx.beginPath(); ctx.ellipse(c.x, c.y - 13 * u, 3 * u, 1.2 * u, 0, 0, 7); ctx.fill();
        const fxp = c.x - 20 * u, fyp = c.y + 2 * u;
        ctx.strokeStyle = '#d8dce6'; ctx.lineWidth = 0.9 * u; ctx.beginPath(); ctx.moveTo(fxp, fyp); ctx.lineTo(fxp, fyp - 15 * u); ctx.stroke();
        ctx.fillStyle = '#f2f2f6'; ctx.fillRect(fxp, fyp - 15 * u, 8 * u, 5 * u);
        C2.light(c.x, c.y - 8 * u, 30 * k, '#ffd98a', 0.3);
        if (C2.baking ? !e.data.studied : (!e.data.studied && Math.sin(T * 3) > 0)) { ctx.fillStyle = '#00f0ff'; ctx.fillRect(c.x + 2 * u, c.y - 7 * u, 2 * u, 2 * u); C2.light(c.x + 3 * u, c.y - 6 * u, 18 * k, '#00f0ff', 0.7); }
      }
      return;
    }
    if (look === 'godwreck') { // 新神的残骸：一片纯黑，上面戳着几块黑色的碎片，只有棱线是白的
      poly(1, -6, '#000'); poly(1, 0, '#04040a');
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath();
      C2.islandPoly(e, 1, 0).forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
      for (const it of items) {
        if (e.data.depleted && it.i % 3) continue;
        const p = it.p, hh = (14 + hash(it.i, e.id) * 28) * k * it.t[2], ww = (4 + hash(e.id, it.i) * 4) * k;
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.moveTo(p.x, p.y - hh); ctx.lineTo(p.x + ww, p.y - hh * 0.3); ctx.lineTo(p.x, p.y + 2 * k); ctx.lineTo(p.x - ww, p.y - hh * 0.3); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.moveTo(p.x, p.y - hh); ctx.lineTo(p.x, p.y + 2 * k); ctx.stroke();
      }
      return;
    }
    if (look === 'pioneer' || look === 'voyager') { // 两台老探测器：自己很小，周围只有一圈很淡的冰尘
      ctx.fillStyle = 'rgba(150,170,200,0.07)'; C2.fillPoly(C2.islandPoly(e, 1, 0));
      ctx.fillStyle = 'rgba(200,220,255,0.5)'; for (const it of items) ctx.fillRect(it.p.x, it.p.y, 1.4 * k, 1.4 * k);
      const c = C2.P(e.x, e.y, 16), u = k * 2.6, far = look === 'voyager';
      ctx.strokeStyle = '#8a8d98'; ctx.lineWidth = 1.1 * u; ctx.lineCap = 'round'; ctx.beginPath();   // 两根伸出去的杆：同位素电池、磁强计
      ctx.moveTo(c.x - 3 * u, c.y); ctx.lineTo(c.x - 17 * u, c.y + 5 * u); ctx.moveTo(c.x + 3 * u, c.y); ctx.lineTo(c.x + (far ? 30 : 20) * u, c.y - 6 * u); ctx.stroke();
      ctx.fillStyle = '#4a4d58'; ctx.fillRect(c.x - 20 * u, c.y + 3.5 * u, 5 * u, 3 * u);
      ctx.fillStyle = '#2a2d36'; ctx.fillRect(c.x - 4.5 * u, c.y - 3 * u, 9 * u, 6 * u);                // 仪器舱
      ctx.fillStyle = '#b8862e'; ctx.fillRect(c.x - 4.5 * u, c.y - 3 * u, 9 * u, 1.6 * u);
      ctx.fillStyle = '#c8ccd6'; ctx.beginPath(); ctx.ellipse(c.x, c.y - 6 * u, 12 * u, 4.6 * u, -0.12, 0, 7); ctx.fill();   // 大天线
      ctx.fillStyle = '#9aa2b2'; ctx.beginPath(); ctx.ellipse(c.x, c.y - 6 * u, 8 * u, 2.8 * u, -0.12, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d8dce6'; ctx.lineWidth = 0.7 * u; ctx.beginPath(); for (const sx of [-5, 5]) { ctx.moveTo(c.x + sx * u, c.y - 6 * u); ctx.lineTo(c.x, c.y - 12 * u); } ctx.stroke();
      if (far) { ctx.fillStyle = '#e8c060'; ctx.beginPath(); ctx.ellipse(c.x + 2 * u, c.y + 0.6 * u, 2.6 * u, 2 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#8a6a20'; ctx.beginPath(); ctx.arc(c.x + 2 * u, c.y + 0.6 * u, 0.6 * u, 0, 7); ctx.fill(); }   // 金唱片
      else { ctx.fillStyle = '#e8c060'; ctx.fillRect(c.x - 3 * u, c.y - 0.6 * u, 4 * u, 2.6 * u); }                                         // 镀金板
      C2.light(c.x, c.y, 34 * k, '#ffd98a', 0.25);
      if (C2.baking ? !e.data.studied : (!e.data.studied && Math.sin(T * 3) > 0)) { ctx.fillStyle = '#00f0ff'; ctx.fillRect(c.x - 1 * u, c.y - 13 * u, 1.6 * u, 1.6 * u); C2.light(c.x, c.y - 12 * u, 18 * k, '#00f0ff', 0.7); }
      return;
    }
    if (look === 'comet') { // 一大块脏冰
      poly(1, -8, '#2c4656'); poly(1, 0, shade('#5c8ea6', dep)); poly(0.84, 8, shade('#9fd0e4', dep)); poly(0.55, 12, shade('#d6f3ff', dep));
      for (const it of items) {
        if (it.i % 2) continue;
        const p = it.p, s = it.t[2] * k * (e.data.depleted ? 0.5 : 1);
        ctx.fillStyle = '#bfefff'; ctx.beginPath(); ctx.moveTo(p.x - 4 * s, p.y); ctx.lineTo(p.x, p.y - 14 * s); ctx.lineTo(p.x + 4 * s, p.y); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 14 * s); ctx.lineTo(p.x + 4 * s, p.y); ctx.fill();
      }
      const c = C2.P(e.x, e.y, 10); C2.light(c.x, c.y, e.r * 30 * k, '#7df9ff', 0.22);
      return;
    }
    // 金属残骸：一块烧黑的底板
    poly(1, -7, '#15171f'); poly(1, 0, shade(e.sub === 'hull' ? '#2f3744' : '#2b2e36', dep)); poly(0.86, 6, shade(e.sub === 'hull' ? '#445062' : '#3e424d', dep));
    ctx.strokeStyle = 'rgba(255,138,61,0.35)'; ctx.lineWidth = 1.2; ctx.beginPath();
    const rim = C2.islandPoly(e, 1, 0); rim.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
    for (const it of items) {
      const p = it.p, i = it.i, s = it.t[2] * k;
      if (e.data.depleted && i % 3) continue;
      if (e.sub === 'wreck') { // 缠在一起的旧卫星
        if (i % 3 === 0) { ctx.fillStyle = '#2f4aa0'; ctx.fillRect(p.x - 10 * s, p.y - 8 * s, 7 * s, 4 * s); ctx.fillRect(p.x + 3 * s, p.y - 8 * s, 7 * s, 4 * s); ctx.fillStyle = '#c9a24a'; ctx.fillRect(p.x - 3 * s, p.y - 10 * s, 6 * s, 8 * s); }
        else if (i % 3 === 1) { ctx.fillStyle = '#d8dee6'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 6 * s, 6 * s, 3.4 * s, -0.5, 0, Math.PI); ctx.fill(); ctx.strokeStyle = '#778'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 6 * s); ctx.stroke(); }
        else { ctx.strokeStyle = '#8a95a4'; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.moveTo(p.x - 8 * s, p.y - 2 * s); ctx.lineTo(p.x + 8 * s, p.y - 7 * s); ctx.moveTo(p.x - 6 * s, p.y - 7 * s); ctx.lineTo(p.x + 6 * s, p.y - 1 * s); ctx.stroke(); }
        if (i % 5 === 0) C2.light(p.x, p.y - 8 * s, 10 * k, '#ff3b3b', C2.blink(1.5, i, 0, 0.7));
      } else { // 母舰残段 / 舰桥：几截断墙
        const hgt = (10 + hash(i, e.id) * (e.sub === 'relic' ? 30 : 16)) * k;
        if (i % 2) continue;
        ctx.fillStyle = '#48525f'; ctx.fillRect(p.x - 5 * k, p.y - hgt, 10 * k, hgt); ctx.fillStyle = '#353d48'; ctx.fillRect(p.x + 1 * k, p.y - hgt, 4 * k, hgt);
        ctx.fillStyle = 'rgba(255,138,61,0.55)'; ctx.fillRect(p.x - 5 * k, p.y - hgt, 10 * k, 1.5 * k);
        if (e.sub === 'relic') {
          const nc = i % 4 ? '#ff3df2' : '#00f0ff';
          if (C2.baking ? !e.data.studied : (!e.data.studied || Math.sin(T * 3 + i) > 0.6)) { ctx.fillStyle = nc; ctx.fillRect(p.x - 5 * k, p.y - hgt * 0.6, 10 * k, 2 * k); C2.light(p.x, p.y - hgt * 0.6, 22 * k, nc, 0.6); }
        } else if (I.lit || i % 4 === 0) { // 还亮着的窗；空转的工厂（lit）每一截都亮，顶上还有一盏在转的警示灯
          ctx.fillStyle = '#ffe3a0'; ctx.fillRect(p.x - 3 * k, p.y - hgt * 0.5, 2 * k, 2 * k); C2.light(p.x - 2 * k, p.y - hgt * 0.5, 8 * k, '#ffe3a0', 0.4);
          if (I.lit && i % 6 === 0 && !e.data.depleted) C2.light(p.x, p.y - hgt, 12 * k, '#ff8f3d', C2.blink(1.1, i, 0.1, 0.8));
        }
      }
    }
    if (look === 'hubble') { // 观测站：一截银色的镜筒，两片帆板，筒口里是那面老镜子
      const c = C2.P(e.x, e.y, 14), u = k * 2.2;
      ctx.save(); ctx.translate(c.x, c.y - 6 * u); ctx.rotate(-0.45);
      ctx.fillStyle = '#2f4aa0'; ctx.fillRect(-4 * u, -15 * u, 9 * u, 9 * u); ctx.fillRect(-4 * u, 6 * u, 9 * u, 9 * u);
      ctx.strokeStyle = 'rgba(160,200,255,0.5)'; ctx.lineWidth = 0.6 * u; ctx.beginPath(); for (const yy of [-10.5, 10.5]) { ctx.moveTo(-4 * u, yy * u); ctx.lineTo(5 * u, yy * u); } ctx.stroke();
      ctx.fillStyle = '#aab0bc'; ctx.fillRect(-16 * u, -5 * u, 30 * u, 10 * u);
      ctx.fillStyle = '#d4d8e2'; ctx.fillRect(-16 * u, -5 * u, 30 * u, 3.5 * u);
      ctx.fillStyle = '#7a808c'; ctx.fillRect(-4 * u, -5 * u, 1.4 * u, 10 * u); ctx.fillRect(6 * u, -5 * u, 1.4 * u, 10 * u);
      ctx.fillStyle = '#1a1c24'; ctx.beginPath(); ctx.ellipse(14 * u, 0, 2.6 * u, 5 * u, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(160,220,255,0.75)'; ctx.beginPath(); ctx.ellipse(13.6 * u, 0.6 * u, 1.3 * u, 2.8 * u, 0, 0, 7); ctx.fill();
      ctx.restore();
      C2.light(c.x + 10 * u, c.y - 12 * u, 26 * k, '#9fdcff', 0.4);
      if (C2.baking ? !e.data.studied : (!e.data.studied && Math.sin(T * 3) > 0)) { ctx.fillStyle = '#00f0ff'; ctx.fillRect(c.x - 12 * u, c.y - 3 * u, 1.8 * u, 1.8 * u); C2.light(c.x - 11 * u, c.y - 2 * u, 18 * k, '#00f0ff', 0.7); }
    }
    if (look === 'rover') { // 陈列舱：一只玻璃罩，下面停着祝融号——金色的车身，四片蝴蝶一样的太阳翼
      const c = C2.P(e.x, e.y, 8), u = k * 2;
      ctx.fillStyle = '#39414e'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 24 * u, 11 * u, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(160,190,230,0.5)'; ctx.lineWidth = Math.max(0.8, k); ctx.stroke();
      ctx.fillStyle = '#2f4aa0';
      for (const sx of [-1, 1]) for (const [a, b2, c2, d2] of [[5, -8, 16, -13], [5, -6, 15, -3]]) {
        ctx.beginPath(); ctx.moveTo(c.x + sx * a * u, c.y + b2 * u); ctx.lineTo(c.x + sx * c2 * u, c.y + d2 * u); ctx.lineTo(c.x + sx * (c2 - 1) * u, c.y + (d2 + 4) * u); ctx.lineTo(c.x + sx * a * u, c.y + (b2 + 2) * u); ctx.fill();
      }
      ctx.fillStyle = '#2a2d36'; for (const wx of [-5, 0, 5]) { ctx.beginPath(); ctx.arc(c.x + wx * u, c.y - 1.5 * u, 1.9 * u, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#b8862e'; ctx.fillRect(c.x - 6 * u, c.y - 8 * u, 12 * u, 5.5 * u);
      ctx.fillStyle = '#e8c060'; ctx.fillRect(c.x - 6 * u, c.y - 8 * u, 12 * u, 2 * u);
      ctx.strokeStyle = '#d8dce6'; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(c.x - 3 * u, c.y - 8 * u); ctx.lineTo(c.x - 3 * u, c.y - 15 * u); ctx.stroke();
      ctx.fillStyle = '#d8dce6'; ctx.fillRect(c.x - 5 * u, c.y - 17 * u, 4 * u, 2.4 * u);
      ctx.fillStyle = 'rgba(150,200,255,0.1)'; ctx.strokeStyle = 'rgba(190,230,255,0.55)'; ctx.lineWidth = Math.max(0.8, k);
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 22 * u, 22 * u, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      C2.light(c.x, c.y - 8 * u, 40 * k, '#ffd98a', 0.3);
      if (C2.baking ? !e.data.studied : (!e.data.studied && Math.sin(T * 3) > 0)) { ctx.fillStyle = '#00f0ff'; ctx.fillRect(c.x - 4 * u, c.y - 16.5 * u, 1.6 * u, 1.6 * u); C2.light(c.x - 3 * u, c.y - 16 * u, 18 * k, '#00f0ff', 0.7); }
    }
  },
  // 飞向残骸的探测机体（代替第一部的小木筏）
  probe(q, k, ang) {
    const ctx = C2.ctx;
    if (A.sp) { // 素材：八个方向
      const id = 'sp_ent_probe_' + SP.dir8(ang || 0);
      if (A.draw(ctx, id, q.x, q.y - 4 * k, k)) { A.add(ctx, id + '_emis_tail', q.x, q.y - 4 * k, k, 0.9); C2.light(q.x, q.y - 4 * k, 9 * k, '#7df9ff', 0.5); return; }
    }
    ctx.fillStyle = '#39445c'; ctx.beginPath(); ctx.ellipse(q.x, q.y - 4 * k, 6 * k, 4 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f5c46b'; ctx.beginPath(); ctx.ellipse(q.x, q.y - 6 * k, 5 * k, 2 * k, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#7df9ff'; ctx.beginPath(); ctx.arc(q.x + 2 * k, q.y - 4 * k, 1.5 * k, 0, 7); ctx.fill();
    C2.light(q.x - 5 * k, q.y - 3 * k, 10 * k, '#7df9ff', 0.7);
  },

  // ============================================================== PixiJS 专用
  // 远景：一张整幅的贴图 + 两层跟着镜头走的平铺星空，插在（已经隐藏的）水面和基地之间
  pxSpace(T) {
    const W = PX.W, H = PX.H, c = PX.cam, k = c.zoom;
    if (!SP.pxL) {
      SP.pxL = new PIXI.Container();
      PX.world.addChildAt(SP.pxL, PX.world.getChildIndex(PX.waterSpr) + 1);
      SP.pxBg = new PIXI.Sprite(PIXI.Texture.EMPTY); SP.pxL.addChild(SP.pxBg);
      SP.pxStars = [0, 1].map(() => { const t = new PIXI.TilingSprite({ texture: PX.tStars, width: W, height: H }); SP.pxL.addChild(t); return t; });
    }
    const key = W + 'x' + H + ':' + SP.bgKey();
    if (SP._pxKey !== key) {
      SP._pxKey = key;
      const S = Math.min(1, 1600 / W), cv = document.createElement('canvas');
      cv.width = Math.ceil(W * S); cv.height = Math.ceil(H * S);
      const x = cv.getContext('2d', { alpha: false }); x.setTransform(S, 0, 0, S, 0, 0); SP.paint(x, W, H);
      if (SP.pxBgTex) SP.pxBgTex.destroy(true);
      SP.pxBgTex = PX.tex(cv); SP.pxBg.texture = SP.pxBgTex; SP.pxBg.width = W; SP.pxBg.height = H;
    }
    SP.pxL.visible = true;
    SP.pxStars.forEach((t, i) => {
      const f = i ? 9 : 4.5;
      t.width = W; t.height = H; t.alpha = i ? 0.5 : 0.3; t.tileScale.set(i ? 1.6 : 1);
      t.tilePosition.set(-(c.x - c.y) * f * k, -(c.x + c.y) * f * 0.5 * k);
    });
  },
  // 机体的贴图（代替素材里的小人）
  pxPersons() {
    if (!SP._tp) { SP._tp = {}; for (const t of ['worker', 'soldier', 'scholar', 'scientist', 'hero', 'refugee']) SP._tp[t] = PX.bake({ ix0: -18, iy0: -30, ix1: 18, iy1: 8 }, 3, () => SP.figure(C2.P(0, 0, 0), t, 3), false); }
    return SP._tp;
  },
  pxSat() { return PX.rec('sp:sat', () => PX.bake({ ix0: -30, ix1: 30, iy0: -30, iy1: 16 }, BAKE_Z, () => SP.sat(C2.P(0, 0, 0), 0, BAKE_Z), false)); },
  // 冰晶云：一片淡淡的光晕 + 明灭的小点
  pxSchool(e, T, k, a) {
    const p = ISO(e.x, e.y), rw = e.r * 45;
    const cid = A.sp ? 'sp_ent_cloud_0' + (1 + (e.id % 3)) : null, ct = cid && PX.frameTex(cid);
    if (ct) { // 素材
      const sc = e.r * SP.CLOUD / A.S;
      for (const o of [[ct, 0.9 * a], [PX.frameTex(cid + '_emis_sparkle'), (0.55 + 0.4 * Math.sin(T * 1.3 + e.id)) * a]]) {
        if (!o[0]) continue;
        const f = o[0]._f, q = PX.under.get();
        q.texture = o[0]; q.anchor.set((f[7] - f[5]) / f[3], (f[8] - f[6]) / f[4]); q.position.set(p.x, p.y); q.scale.set(sc); q.alpha = o[1]; q.tint = 0xffffff; q.rotation = 0;
      }
      PX.addLight(p.x, p.y, e.r * 22, e.r * 11, 0x7df9ff, 0.12 * a);
      return;
    }
    let sp = PX.under.get(); sp.texture = PX.tSoft; sp.anchor.set(0.5); sp.position.set(p.x, p.y); sp.scale.set(rw / 26, rw / 52); sp.alpha = 0.1 * a; sp.tint = 0x78dcff; sp.rotation = 0;
    const n = k < 0.6 ? 10 : 20;
    for (let i = 0; i < n; i++) {
      const an = T * (0.08 + hash(i, e.id) * 0.1) + i * 0.9, rr = e.r * (0.15 + hash(e.id, i) * 0.8);
      const q = ISO(e.x + Math.cos(an) * rr, e.y + Math.sin(an) * rr, 4 + hash(i, 7) * 14);
      sp = PX.under.get(); sp.texture = PX.tDot; sp.anchor.set(0.5); sp.position.set(q.x, q.y); sp.rotation = 0.785;
      const s = (1.4 + hash(i, 9) * 2) / 15; sp.scale.set(s, s * 1.5); sp.tint = i % 4 ? 0xbfefff : 0xffffff;
      sp.alpha = (0.45 + 0.5 * Math.abs(Math.sin(T * (0.8 + hash(i, 5)) + i))) * a;
    }
    PX.addLight(p.x, p.y, e.r * 22, e.r * 11, 0x7df9ff, 0.16 * a);
  },
  // 阴影区的压暗、暗角和太空天气（代替第一部的夜色、黄昏、雨和闪电）
  pxAtmosphere(T, dl) {
    const W = PX.W, H = PX.H, kk = 'sp:' + W + 'x' + H + ':' + Math.round(dl * 40);
    if (kk !== PX.ovKey) {
      PX.ovKey = kk;
      const S = 0.25, oc = PX.ovCv || (PX.ovCv = document.createElement('canvas')), cw = Math.ceil(W * S), ch = Math.ceil(H * S);
      const resized = oc.width !== cw || oc.height !== ch;
      if (resized) { oc.width = cw; oc.height = ch; }
      const o = oc.getContext('2d'); o.setTransform(S, 0, 0, S, 0, 0);
      SP.paintOverlay(o, W, H, dl);
      if (!PX.ovTex || resized) { if (PX.ovTex) PX.ovTex.destroy(true); PX.ovTex = PIXI.Texture.from(oc); PX.atmo.texture = PX.ovTex; }
      else PX.ovTex.source.update();
      PX.atmo.width = W; PX.atmo.height = H;
    }
    if (PX.rain) PX.rain.visible = false;
    G.flash = 0;   // 打击落下时的全屏闪白
    PX.flash.visible = G.strikeFlash > 0.01; PX.flash.alpha = Math.min(1, G.strikeFlash || 0) * 0.85; PX.flash.tint = 0xffffff;
    if (G.strikeFlash > 0) G.strikeFlash -= (G.frameDt || 0.016) * 1.2;
    SP.weatherFx((x0, y0, x1, y1, col, a, lw) => PX.uiG.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: hexInt(col.length === 4 ? '#' + col[1] + col[1] + col[2] + col[2] + col[3] + col[3] : col), width: lw, alpha: a }), T, G.s.world.weather, W, H);
  },
};

// ---------------------------------------------------------------- 新神的造物和裁定打击
// 新神永远不用彩色，也不发光：纯黑的多面体，只在棱线上有一道极细的白线，挡住身后的星星
Object.assign(SP, {
  npc(e, T, k, bob) {
    const ctx = C2.ctx, t = C2.baking ? 0 : T, p = C2.P(e.x, e.y, bob + 16);
    if (A.sp && A.fr['sp_npc_' + e.sub]) { // 素材：新神的三种都是纯黑的多面体，只让它慢慢转；补给站是人造的，亮着一盏灯
      const id = 'sp_npc_' + e.sub;
      const sc = e.sub === 'hunter' ? k * (1 + Math.min(4, (e.lvl || 1) - 1) * 0.12) : k;
      const rot = e.sub === 'hunter' ? t * 0.25 + (C2.baking ? 0 : e.seed) : e.sub === 'needle' ? Math.sin(t * 0.5 + e.seed) * 0.25 : 0;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(rot); A.draw(ctx, id, 0, 0, sc); ctx.restore();
      if (e.sub === 'depot') {
        const lit = C2.baking || Math.sin(t * 3 + e.seed) > 0;
        A.add(ctx, id + '_emis_window', p.x, p.y, sc, lit ? 0.95 : 0.4);
        if (!C2.baking) C2.light(p.x, p.y, 16 * k, '#ffd23f', lit ? 0.5 : 0.2);
      }
      return;
    }
    const shard = (cx, cy, h, w, rot) => {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(w, 0); ctx.lineTo(0, h * 0.7); ctx.lineTo(-w, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(0, h * 0.7); ctx.moveTo(-w, 0); ctx.lineTo(w, 0); ctx.stroke();
      ctx.restore();
    };
    if (e.sub === 'depot') { // 旧世界的自动补给站：一只货箱，两片帆板，一盏绿灯
      ctx.fillStyle = '#2f4aa0'; ctx.fillRect(p.x - 22 * k, p.y - 3 * k, 12 * k, 6 * k); ctx.fillRect(p.x + 10 * k, p.y - 3 * k, 12 * k, 6 * k);
      ctx.fillStyle = '#6a7484'; ctx.fillRect(p.x - 10 * k, p.y - 8 * k, 20 * k, 15 * k); ctx.fillStyle = '#8a95a6'; ctx.fillRect(p.x - 10 * k, p.y - 8 * k, 20 * k, 5 * k);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(p.x - 10 * k, p.y - 1 * k, 20 * k, 2.2 * k);
      ctx.fillStyle = '#e8eef2'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 11 * k, 5 * k, 2.2 * k, 0, 0, 7); ctx.fill();
      if (C2.baking || Math.sin(t * 3 + e.seed) > 0) { ctx.fillStyle = '#7dff6a'; ctx.fillRect(p.x + 6 * k, p.y + 3 * k, 2.4 * k, 2.4 * k); }
      if (!C2.baking) C2.light(p.x + 7 * k, p.y + 4 * k, 14 * k, '#7dff6a', 0.5);
      return;
    }
    if (e.sub === 'hive') { // 蜂巢节点：中间一块大的，外面一圈小的，慢慢转
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + t * 0.12 + e.seed; shard(p.x + Math.cos(a) * 22 * k, p.y + Math.sin(a) * 11 * k, 11 * k, 4 * k, a); }
      shard(p.x, p.y - 4 * k, 30 * k, 11 * k, Math.sin(t * 0.2 + e.seed) * 0.08);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, 22 * k, 11 * k, 0, 0, 7); ctx.stroke();
      return;
    }
    if (e.sub === 'needle') { // 听针：一根细长的针，针尖上一个明灭的白点
      shard(p.x, p.y, 15 * k, 3.2 * k, Math.sin(t * 0.5 + e.seed) * 0.12);
      if (C2.baking || Math.sin(t * 2.4 + e.seed) > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(p.x - k, p.y - 16 * k, 2 * k, 2 * k); }
      return;
    }
    const s = (1 + Math.min(4, (e.lvl || 1) - 1) * 0.12) * k;   // 巡猎体：三块缓慢转动的黑色碎片
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + t * 0.25 + e.seed;
      shard(p.x + Math.cos(a) * 9 * s, p.y + Math.sin(a) * 5 * s, (i ? 13 : 19) * s, (i ? 5 : 7) * s, a * 0.5 + (i - 1) * 0.5);
    }
  },
  // 打击落点：倒计时期间在 3×3 的范围上画一圈闪烁的白框（Canvas2D）
  overlay(T) {
    const st = G.s.strike;
    if (!st) return;
    const ctx = C2.ctx, s = G.s, a = 0.35 + 0.45 * Math.abs(Math.sin(T * (st.t < 10 ? 9 : 4)));
    ctx.fillStyle = `rgba(255,255,255,${a * 0.18})`; ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2;
    C2.diamond(s.base.x + st.x - 1, s.base.y + st.y - 1, 3, 3, C2.bob(T) + 1); ctx.fill();
    const mk = C2.P(s.base.x + st.x + 0.5, s.base.y + st.y + 0.5, C2.bob(T) + 1);
    if (!(A.sp && A.add(ctx, 'sp_fx_strike_mark', mk.x, mk.y, C2.cam.zoom, Math.min(1, a * 1.3)))) ctx.stroke();   // 白框：有素材用素材
    const c = C2.P(s.base.x + st.x + 0.5, s.base.y + st.y + 0.5, 1);   // 一道从远处指过来的细线
    ctx.strokeStyle = `rgba(255,255,255,${a * 0.5})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + C2.W, c.y - C2.W * 0.5); ctx.stroke();
  },
  pxOverlay(T, k, bz) {
    const st = G.s.strike;
    if (!st) return;
    const s = G.s, a = 0.35 + 0.45 * Math.abs(Math.sin(T * (st.t < 10 ? 9 : 4)));
    const mt = A.sp && PX.frameTex('sp_fx_strike_mark'), g = PX.dia(PX.fxG, s.base.x + st.x - 1, s.base.y + st.y - 1, 3, 3, bz + 1).fill({ color: 0xffffff, alpha: a * 0.18 });
    if (mt) { const q = ISO(s.base.x + st.x + 0.5, s.base.y + st.y + 0.5, bz + 1), sp = PX.fxP.get(); sp.texture = mt; sp.position.set(q.x, q.y); sp.scale.set(1 / A.S); sp.alpha = Math.min(1, a * 1.3); sp.tint = 0xffffff; sp.rotation = 0; }
    else g.stroke({ color: 0xffffff, width: 2 / k, alpha: a });
    const c = ISO(s.base.x + st.x + 0.5, s.base.y + st.y + 0.5, bz + 1), L = PX.W / k;
    PX.fxG.moveTo(c.x, c.y).lineTo(c.x + L, c.y - L * 0.5).stroke({ color: 0xffffff, width: 1 / k, alpha: a * 0.5 });
  },
});
