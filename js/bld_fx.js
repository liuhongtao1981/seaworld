// 海洋崛起 —— 建筑的运行动画（新建筑图用）
// 新图是一张整图，没有能单独动的部件。运行起来的样子靠往图上叠特效：发光部位呼吸 / 熄灭，炉火、烟、蒸汽、火星、电弧、水滴、
// 流动的光点、能量柱、炮口闪光…… 每座建筑叠哪些、叠在哪，写在 tools/zhou_fit.json 的 fx 里，打包后进元数据（A.d.bld[键].fx）。
// 这里只管「什么时候、多亮、出多少」；真正怎么画由两种渲染器各给一组画法（io）：Canvas2D 在 render_art.js，PixiJS 在 render_pixi.js。
//
// 一条特效：{ t: 类型, x, y（画布坐标，逻辑像素）, when: 条件, …参数 }
//   条件 when（可用 + 连起来）：active 开工中 / power 通电 / night 夜里（越黑越亮）/ battle 交战中 / moving 航行中 / rain 下雨 / queue 有订单在造；不写 = 一直有
//   类型 t：
//     glow   整个发光层（图里自己会发光的部位）怎么亮：mode = breathe 呼吸 / flicker 闪动 / steady 常亮；条件不满足时盖上熄灭层。lvl: 1 = 亮度跟着蓄电量走
//     light  一盏灯：r 大小、c 颜色、mode = blink 闪 / pulse 呼吸 / fire 火光 / run 流水灯（i = 第几盏）
//     smoke 烟囱的烟 · steam 一小股蒸汽 · mist 贴着地的冷雾 · spark 火星 · drip 水滴
//     arc    电弧、焊花：不定时闪一下，溅几颗火星
//     beam   能量柱：几团光自下而上流过（h 高度）
//     scan   一团光在 (x, y) 和 (x2, y2) 之间来回 · flow 一串光点从 (x, y) 流向 (x2, y2)
//     ring   一圈圈向外扩的光环（rx 半径、per 周期）
//     muzzle 开火时一下一下的炮口闪光
'use strict';

window.BFX = {
  _hex: {},
  hex(c) { let v = BFX._hex[c]; if (v === undefined) v = BFX._hex[c] = parseInt(c.slice(1), 16); return v; },

  // 这座建筑现在的状态
  state(b, d, active, moving, powered, battle, nightF) {
    const s = G.s, q = d.queue && s.queues && s.queues[d.queue];
    return { active: !!active, powered: !!powered, nightF, battle: !!battle, moving: !!moving && b.on !== false, rain: Sim.raining(), queue: !!(q && q.length),
      level: d.storage && d.storage.power ? clamp(getR('power') / Math.max(1, cap('power')), 0, 1) : 1 };
  },
  // 条件成立到什么程度：0–1
  cond(when, st) {
    if (!when) return 1;
    let v = 1;
    for (const w of when.split('+')) {
      v *= w === 'active' ? +st.active : w === 'power' ? +st.powered : w === 'night' ? st.nightF : w === 'battle' ? +st.battle : w === 'moving' ? +st.moving : w === 'rain' ? +st.rain : w === 'queue' ? +st.queue : 1;
      if (v <= 0) return 0;
    }
    return v;
  },
  // 发光层现在叠多亮（加色）；返回负数 = 条件不满足，该盖熄灭层。只有 night 一个条件时不熄灭，白天只是不额外加亮
  glow(m, b, st, T) {
    let g = null;
    for (const f of m.fx) if (f.t === 'glow') { g = f; break; }
    let on = 1, nf = 1;
    for (const w of ((g && g.when) || 'active').split('+')) { if (w === 'night') nf = st.nightF; else on *= BFX.cond(w, st); }
    if (!on) return -1;
    let a = ((g && g.a) || 0.4) * (0.6 + 0.4 * st.nightF) * nf;
    if (g && g.lvl) a *= 0.2 + 0.8 * st.level;
    const mode = (g && g.mode) || 'breathe';
    if (mode === 'breathe') a *= 0.5 + 0.5 * Math.sin(T * ((g && g.sp) || 2) + b.id * 1.7);
    else if (mode === 'flicker') a *= 0.6 + 0.4 * Math.sin(T * 13 + b.id) * Math.sin(T * 7.3 + b.id * 2);
    return Math.max(0, a);
  },
  // 防护罩的等级：几级就有几道光箍罩在上面，越往上越小，合起来像个罩子
  shield(b, sh, io, T) {
    if (b.dead) return;   // 断电：光箍灭掉
    for (let i = 0, n = b.lvl || 1; i < n; i++) {   // 从下往上，套在图里那个玻璃罩的外面
      const y = [11, 0, -9][i], rx = [29, 28, 21][i], a = 0.75 + 0.2 * Math.sin(T * 2 + b.id - i);
      io.ring(0, y, rx, a, sh.color); io.ring(0, y + 1, rx, a, sh.color);
    }
  },
  // 跑一帧。io = 渲染器给的画法：light(x, y, r, c, a, ry) / puff(x, y, size, rise, life) / spark(x, y, c, vx, vy, life) / ring(x, y, rx, a, c)
  // 坐标都是相对建筑原点（占地菱形北角）的逻辑像素，速度是每秒多少逻辑像素（屏幕上的方向，向下为正）
  run(b, m, st, io, T, dt) {
    const ax = m.a[0], ay = m.a[1], fx = m.fx, sh = b.type === 'armor' ? shieldLvl(b) : null;
    if (sh) BFX.shield(b, sh, io, T);
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      if (sh && f.t === 'ring') continue;   // 防护罩的光环由 shield 按等级画
      if (f.t === 'glow') continue;
      const c = BFX.cond(f.when, st);
      if (c <= 0) continue;
      const x = f.x - ax, y = f.y - ay, ph = b.id * 1.3 + i * 2.1;
      switch (f.t) {
        case 'light': {
          let a = (f.a || 0.8) * c;
          if (f.mode === 'blink') a *= Math.sin(T * (f.sp || 2.5) + ph) > 0 ? 1 : 0.12;
          else if (f.mode === 'pulse') a *= 0.6 + 0.4 * Math.sin(T * (f.sp || 2) + ph);
          else if (f.mode === 'fire') a *= 0.72 + 0.2 * Math.sin(T * 7 + ph) + 0.08 * Math.sin(T * 17.3 + ph * 2);
          else if (f.mode === 'run') a *= Math.max(0.1, Math.sin(T * (f.sp || 4) - (f.i || 0) * 1.2 + b.id));
          io.light(x, y, f.r || 8, f.c || '#ffffff', a, f.ry);
          break;
        }
        case 'smoke': if (dt && Math.random() < 4.8 * (f.s || 1) * dt * c) io.puff(x, y, 4 * (f.s || 1) + 2, 18 + Math.random() * 10, 4); break;
        case 'steam': if (dt && Math.random() < (f.rate || 2.5) * dt * c) io.puff(x, y, 2.2 * (f.s || 1) + 1, 12 + Math.random() * 6, 1.6); break;
        case 'mist': if (dt && Math.random() < (f.rate || 1.5) * dt * c) io.puff(x + rand(-4, 4), y, 3 * (f.s || 1) + 2, 1.5 + Math.random() * 2, 2.2); break;
        case 'spark': if (dt && Math.random() < (f.rate || 1) * dt * c) io.spark(x + rand(-2, 2), y, f.c || '#ffa040', rand(-22, 22), rand(-46, -12), 0.5 + Math.random() * 0.5); break;
        case 'drip': if (dt && Math.random() < (f.rate || 1) * dt * c) io.spark(x + rand(-1.5, 1.5), y, f.c || '#9fdcff', 0, rand(4, 14), 0.4 + Math.random() * 0.2); break;
        case 'arc': {
          const s = Math.sin(T * 9 + ph) * Math.sin(T * 5.3 + ph * 1.7);
          if (s > 0.5) {
            io.light(x, y, (f.r || 10) * (0.8 + s * 0.6), f.c || '#cfe6ff', c * (0.5 + 0.5 * s));
            if (dt && Math.random() < 7 * dt) io.spark(x, y, f.c2 || '#ffe9a0', rand(-26, 26), rand(-42, -8), 0.4 + Math.random() * 0.4);
          }
          break;
        }
        case 'beam': {
          const h = f.h || 24, n = f.n || 3;
          for (let j = 0; j < n; j++) { const u = (T * (f.sp || 0.8) + j / n + ph) % 1; io.light(x, y - u * h, (f.r || 7) * (1 - u * 0.4), f.c || '#7fe9ff', c * (f.a || 0.7) * Math.sin(u * Math.PI)); }
          break;
        }
        case 'scan': {
          const u = 0.5 + 0.5 * Math.sin(T * (f.sp || 1) + ph);
          io.light(x + (f.x2 - f.x) * u, y + (f.y2 - f.y) * u, f.r || 6, f.c || '#7fe9ff', c * (f.a || 0.8));
          break;
        }
        case 'flow': {
          const n = f.n || 3;
          for (let j = 0; j < n; j++) { const u = (T * (f.sp || 0.5) + j / n + ph) % 1; io.light(x + (f.x2 - f.x) * u, y + (f.y2 - f.y) * u, f.r || 4, f.c || '#7fe9ff', c * (f.a || 0.8) * Math.sin(u * Math.PI)); }
          break;
        }
        case 'ring': {
          const per = f.per || 1.6, u = ((T + ph) % per) / per;
          io.ring(x, y, (f.rx || 10) * (0.3 + 0.7 * u), c * (1 - u) * (f.a || 0.7), f.c || '#bfefff');
          break;
        }
        case 'muzzle': {
          const per = f.per || 0.9, u = ((T + ph) % per) / per;
          if (u < 0.16) {
            io.light(x, y, (f.r || 14) * (1 - u * 3), f.c || '#ffd28a', c);
            if (dt && u < 0.06 && Math.random() < 0.5) io.puff(x, y, 3, 8, 1.2);
          }
          break;
        }
      }
    }
  },
};
