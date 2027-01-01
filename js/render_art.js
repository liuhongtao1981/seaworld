// 海洋崛起 —— 用正式美术素材绘制（挂在 Canvas2D 画师 C2 上）
// 每个 artXxx 在素材齐全时完成绘制并返回 true；返回 false 时由 render.js 的程序化画法兜底。
// PixiJS 渲染器通过烘焙调用同一套函数，所以两种渲染器都会用上这些素材。
'use strict';

const pad2 = n => (n < 10 ? '0' : '') + n;
// 船与炮管的 16 个方向：d00 = 屏幕正东，顺时针。世界角 0（+x 轴）在屏幕上朝右下，相当于 d02。
function dir16(worldAng) { return ((Math.round((worldAng + Math.PI / 4) / (Math.PI / 8)) % 16) + 16) % 16; }
// 世界位移 → 人物的四个朝向
function dir4(dx, dy) { return (dx + dy >= 0 ? 's' : 'n') + (dx - dy >= 0 ? 'e' : 'w'); }

const FISH_GEAR_PART = ['spear', 'rod', 'small_net', 'large_net', 'fish_cannon'];
const ADD_ANIMS = { holo: 1, plasma: 1, arc: 1, weld: 1, charge: 1, exhaust: 1, fire: 1 };
const ISLAND_TINT = { forest: 'forest', seeds: 'orchard', animals: 'pasture', coal: 'mineral', iron: 'mineral', reore: 'mineral', uranium: 'mineral', relic: 'ruin', natives: 'forest' };
// 新海岛图：三款地貌（1 青草、2 半枯、3 荒石）按岛的种类挑，不再给草地染色
const ISLAND_LAND = { forest: [1], seeds: [1], animals: [2, 1], natives: [1, 2], coal: [3], iron: [3], reore: [3], uranium: [3, 2], relic: [3, 2] };

// 矿岛：地上的矿斑、石头染成什么颜色（* 开头 = 正片叠底，压暗）、缝里透出来的光。专门的矿岛图到了以后就用不上了
const ORE_LOOK = { coal: { spot: 'rgba(18,16,15,0.5)', rock: '*#4a4644' }, iron: { spot: 'rgba(140,62,30,0.42)', rock: '#7c5140' },
  reore: { spot: 'rgba(150,120,200,0.3)', rock: '#9a8cc0', shard: '#c9a8ff' }, uranium: { spot: 'rgba(96,120,40,0.34)', rock: '#8a9458', glow: '#8dff4a' } };

Object.assign(C2, {
  // 海岛名牌：有守军的写等级、标红（两种渲染器共用）
  labelOf(e) {
    if (e.kind === 'survivor') return D.T.sos + e.name;
    if (e.kind === 'hulk') return e.name + (G.s.haul && G.s.haul.eid === e.id ? ' · 搬运中' : '');
    return `${e.name}${e.kind !== 'island' || e.sub === 'natives' || e.guard ? ' Lv' + e.lvl : ''}${e.guard ? ' · ' + (e.sub === 'natives' ? '敌对' : '有守军') : e.data.site ? (e.data.studied ? ' (已搜过)' : ' · 等你搜索') : e.data.depleted ? ' (已采尽)' : ''}`;
  },
  // 遗迹岛中间的主遗迹：单独一座，按岛心的远近排序，人绕到后面会被它挡住。
  // zl_<文献> 是专门画的图（第四批素材）；还没有的话，用几件废墟小件放大了凑一座
  drawLandmark(e, T, k) {
    k = k || C2.cam.zoom;
    const p = C2.P(e.x, e.y, 7), id = e.data.site, ctx = C2.ctx;
    if (C2.off && !C2.baking && C2.off(p, 160 * k)) return;
    if (A.ready && A.draw(ctx, 'zl_' + id, p.x, p.y, k)) return;
    const h = Object.keys(D.RELICS).indexOf(id);
    if (A.ready && A.fr.isl_deco_ruin_01_base) {
      for (const [dx, dy, n, q] of [[-15, -5, 1, 1.5], [14, -6, 2, 1.6], [0, 3, 0, 2.5], [-17, 8, 3, 1], [17, 9, 1, 0.9]]) A.draw(ctx, `isl_deco_ruin_0${1 + (h + n) % 4}_base`, p.x + dx * k, p.y + dy * k, k * q);
    } else {
      for (const [dx, dy, w, H] of [[-12, -3, 9, 34], [9, -5, 11, 52], [-2, 2, 13, 70]]) {
        ctx.fillStyle = '#5c6a74'; ctx.fillRect(p.x + (dx - w / 2) * k, p.y + (dy - H) * k, w * k, H * k);
        ctx.fillStyle = '#414c55'; ctx.fillRect(p.x + dx * k, p.y + (dy - H) * k, w / 2 * k, H * k);
      }
    }
  },
  // 大型漂浮物。zl_hulk_<种类> 是专门画的图（第四批素材）；还没有的话，用废弃平台的地块加上放大的漂浮物凑一座
  drawHulk(e, T, k) {
    const ctx = C2.ctx, bob = C2.baking ? 0 : Math.sin(T * 0.9 + e.seed) * 1.6, p = C2.P(e.x, e.y, bob);
    if (A.ready && A.draw(ctx, 'zl_hulk_' + e.sub, p.x, p.y, k)) return;
    const art = A.ready && A.fr.ent_base_ruin_tile_01 && A.fr.ent_debris_crate_01_base, lay = e.sub === 'barge' || e.sub === 'ship' ? [[-1, 0], [0, 0], [1, 0]] : [[-1, -1], [0, -1], [-1, 0], [0, 0]], o = e.sub === 'barge' || e.sub === 'ship' ? 0 : 0.5;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (const t of lay) C2.diamond(e.x + t[0] + o - 0.65, e.y + t[1] + o - 0.65, 1.3, 1.3, -3, true);
    for (const t of lay) {
      if (art) { const q = C2.P(e.x + t[0] + o - 0.5, e.y + t[1] + o - 0.5, bob); A.draw(ctx, 'ent_base_ruin_tile_01', q.x, q.y, k); }
      else C2.box(e.x + t[0] + o - 0.5, e.y + t[1] + o - 0.5, 1, 1, bob - 4, 8, e.sub === 'pontoon' ? '#5f6b48' : '#6d7680');
    }
    const G2 = { ship: [['crate', -1, -0.1, 1.7], ['crate', -0.3, 0.1, 1.9], ['crate', 0.4, -0.1, 1.7], ['junk', 1, 0.1, 1.3]], silo: [['can', -0.45, -0.45, 3.4], ['can', 0.4, -0.3, 3.2], ['can', -0.3, 0.45, 3.2], ['crate', 0.5, 0.5, 1.1]],
      barge: [['barrel', -1, 0, 1.5], ['barrel', -0.5, 0.15, 1.5], ['barrel', 0, -0.05, 1.5], ['barrel', 0.5, 0.15, 1.5], ['barrel', 1, 0, 1.5]], pontoon: [['crate', -0.4, -0.4, 1.5], ['barrel', 0.45, -0.4, 1.3], ['junk', -0.4, 0.4, 1.4], ['crate', 0.4, 0.4, 1.6]] }[e.sub] || [];
    for (const [n, x, y, q] of G2.sort((a, b) => a[1] + a[2] - b[1] - b[2])) {
      const c = C2.P(e.x + x, e.y + y, bob + 4);
      const tank = n === 'can' && art && A.fr.zb_watertank_base && A.z;   // 粮仓：借水箱的图
      if (tank) { const q2 = C2.P(e.x + x - 0.42, e.y + y - 0.42, bob + 3); A.draw(ctx, 'zb_watertank_base', q2.x, q2.y, k * 0.84); }
      else if (art) A.draw(ctx, `ent_debris_${n}_0${1 + (x > 0 ? 1 : 0)}_base`, c.x, c.y, k * q * (C2.DEB_SZ[n] || 0.6));
      else C2.box(e.x + x - 0.25, e.y + y - 0.25, 0.5, 0.5, bob + 4, 14, { crate: '#b8864a', can: '#c9ced4', barrel: '#2f6fa0', junk: '#8a8f94' }[n]);
    }
    C2.light(p.x, p.y - 20 * k, 16 * k, '#ffb040', C2.blink(2.2, e.id || 0, 0.15, 0.8));   // 一盏还亮着的航标灯
  },
  // 驻守的人：站在主遗迹四周。守军的图（chr_guard_…）还没有就用战士的，脚下加一圈红
  drawGuards(e, T, k) {
    const ctx = C2.ctx, n = Math.min(7, 3 + Math.floor(e.lvl / 3));
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 1.5 - 0.6, q = C2.P(e.x + Math.cos(a) * e.r * 0.47, e.y + Math.sin(a) * e.r * 0.47, 7), d = dir4(Math.cos(a), Math.sin(a));
      ctx.strokeStyle = 'rgba(255,70,60,0.75)'; ctx.lineWidth = 1.3 * k; ctx.beginPath(); ctx.ellipse(q.x, q.y, 7 * k, 3.5 * k, 0, 0, 7); ctx.stroke();
      if (A.ready && (A.draw(ctx, `chr_guard_idle_${d}_00`, q.x, q.y, k) || A.draw(ctx, `chr_soldier_idle_${d}_00`, q.x, q.y, k))) continue;
      C2.figure(q, 'soldier', k, d);
    }
  },
  // 按元数据登记的灯光（坐标相对画布左上，ax/ay 为锚点）
  artLights(list, p, ax, ay, k, seed, mul) {
    if (!list) return;
    for (const l of list) {
      // 夜灯只在夜里亮；常亮的霓虹/设备光白天压暗，避免糊成一片；小的闪烁警示灯始终醒目
      let a = (l.n ? 0.85 * C2.nightF : l.fx === 'blink' ? 0.85 : 0.22 + 0.6 * C2.nightF) * (mul === undefined ? 1 : mul);
      if (l.fx === 'blink') a *= C2.blink(l.sp, seed, 0.12, 1);
      else if (l.fx === 'pulse') a *= C2.pulse(l.sp, seed, 0.8, 0.2);
      C2.light(p.x + (l.x - ax) * k, p.y + (l.y - ay) * k, l.r * (l.fx === 'blink' ? 1.6 : 2.1) * k, l.c, a);
    }
  },

  // ------------------------------------------------------------ 建筑
  // 这座建筑用哪一份素材元数据；没有返回 null
  bldMeta(b, d) {
    const d0 = D.BUILD[b.type];
    if (d0.w === d0.h) return A.d.bld[b.type] || null;
    for (const kk of [b.type + (b.rot ? '_r1' : '_r0'), b.type + (b.rot ? '_r0' : '_r1')]) { // 长方形建筑有两个朝向，按占地匹配
      const c = A.d.bld[kk];
      if (c && c.fp[0] === d.w && c.fp[1] === d.h) return c;
    }
    return null;
  },
  // 新建筑图的运行动画（js/bld_fx.js）在 Canvas2D 下的画法。坐标相对建筑原点、逻辑像素
  _bio: {
    p: null, k: 1,
    light(x, y, r, c, a, ry) { const o = C2._bio; if (r * o.k < 2.2) return;   // 缩得很小时，芝麻大的灯不画
      C2.light(o.p.x + x * o.k, o.p.y + y * o.k, r * 2 * o.k, c, a, ry ? ry * 2 * o.k : undefined); },
    puff(x, y, size, rise, life) {
      if (G.particles.length > 420) return;
      const o = C2._bio, w = C2.S2W(o.p.x + x * o.k, o.p.y + y * o.k);
      G.particles.push({ wx: w.x, wy: w.y, dz: 0, vz: rise, drift: G.s.world.wind * 6, life, max: life, size, type: 'smoke' });
    },
    spark(x, y, c, vx, vy, life) {
      if (G.particles.length > 420) return;
      const o = C2._bio, w = C2.S2W(o.p.x + x * o.k, o.p.y + y * o.k);
      G.particles.push({ x: w.x, y: w.y, z: 0, vx: vx / 64, vy: -vx / 64, vz: -vy, life, max: life, size: 1.3, c, type: 'spark' });
    },
    ring(x, y, rx, a, c) {
      const o = C2._bio, ctx = C2.ctx;
      ctx.globalAlpha = Math.min(1, a); ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, o.k);
      ctx.beginPath(); ctx.ellipse(o.p.x + x * o.k, o.p.y + y * o.k, rx * o.k, rx * 0.5 * o.k, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    },
  },
  bfx(b, d, m, p, k, T, active, moving, powered, battle) {
    const st = BFX.state(b, d, active, moving, powered, battle, C2.nightF);
    if (m.glow) {   // 图里自己会发光的部位：开着就呼吸，关了盖上熄灭层
      const g = BFX.glow(m, b, st, T);
      if (g < 0) A.draw(C2.ctx, m.dim, p.x, p.y, k, 0.9); else A.add(C2.ctx, m.glow, p.x, p.y, k, Math.min(1, g));
    }
    if (k < 0.45 || !m.fx.length) return;
    C2._bio.p = p; C2._bio.k = k;
    BFX.run(b, m, st, C2._bio, T, G.paused ? 0 : (G.frameDt || 0.016));
  },
  artBuilding(b, d, T, bob, active, moving) {
    const m = C2.bldMeta(b, d);
    if (!m || !A.fr[m.base]) return false;
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom;
    const p = C2.P(s.base.x + b.x, s.base.y + b.y, bob); // 占地菱形的北角
    const ax = m.a[0], ay = m.a[1];
    const pre = m.base.slice(0, -5); // 去掉 "_base"
    const powered = isPowered();
    const battle = !C2.baking && s.battle ? World.get(s.battle.eid) : null;
    let base = m.base;
    if (b.type === 'cabin' && !m.z) base = ['bld_cabin_base', 'bld_cabin_teal_base', 'bld_cabin_ochre_base'][b.id % 3];   // 旧图的三种配色
    A.draw(ctx, base, p.x, p.y, k);

    // 活动部件
    for (const pt of m.parts) {
      if (pt.dirs) { // 炮管：战斗时瞄准目标，平时缓慢巡视
        let idx = (b.id * 5 + Math.floor((C2.baking ? 0 : T) * 0.25)) % 16;
        if (battle) idx = dir16(Math.atan2(battle.y - (s.base.y + b.y + d.h / 2), battle.x - (s.base.x + b.x + d.w / 2)));
        A.draw(ctx, pt.dirs[idx], p.x, p.y, k);
      } else if (pt.id === 'hook') A.draw(ctx, pt.f, p.x, p.y + (C2.baking ? 0 : Math.sin(T) * 4) * k, k);
      else if (pt.id === 'hull') { if (!C2.baking && s.queues.shipyard.length) A.draw(ctx, pt.f, p.x, p.y, k); }
      else if (pt.id === 'level') A.crop(ctx, pt.f, p.x, p.y, k, C2.baking ? 0.7 : clamp(getR('power') / Math.max(1, cap('power')), 0, 1));
      else if (pt.id === 'sail_slack') { if (!moving) A.draw(ctx, pt.f, p.x, p.y, k); }
      else if (pt.id === 'sail_full') { if (moving) A.draw(ctx, pt.f, p.x, p.y, k); }
      else if (pt.id === 'ring') A.draw(ctx, pt.f, p.x, p.y + (C2.baking ? 0 : Math.sin(T * 2 + b.id) * 3) * k, k);
      else if (pt.f) A.draw(ctx, pt.f, p.x, p.y, k);
    }
    // 自发光层：窗光只在夜里亮，霓虹只在有电时亮，炉火只在开工时亮
    for (const e of m.emis) {
      const id = pre + '_' + e;
      if (e === 'emis_win') A.add(ctx, id, p.x, p.y, k, C2.nightF * 0.95);
      else if (e === 'emis_neon') A.add(ctx, id, p.x, p.y, k, powered ? 0.35 + 0.65 * C2.nightF : 0);
      else if (e === 'emis_fire') A.add(ctx, id, p.x, p.y, k, active ? (C2.baking ? 0.9 : 0.75 + 0.25 * Math.sin(T * 7 + b.id)) : 0);
      else A.add(ctx, id, p.x, p.y, k, 0.4 + 0.6 * C2.nightF);
    }
    // 序列帧
    for (const an in m.anims) {
      if (an === 'drops' && !Sim.raining()) continue;
      if ((an === 'weld') && (C2.baking || !s.queues.shipyard.length)) continue;
      if ((an === 'fire' || an === 'charge' || an === 'exhaust') && !battle) continue;
      if (an === 'arc' && !active) continue;
      if ((an === 'plasma' || an === 'holo') && !powered && !C2.baking) continue;
      let fid;
      if (an === 'propeller' && !moving) fid = A.d.anims[m.anims[an]] && A.d.anims[m.anims[an]].f[0];
      else fid = A.anim(m.anims[an], C2.baking ? 0 : T, b.id * 0.37);
      if (!fid) continue;
      if (ADD_ANIMS[an]) A.add(ctx, fid, p.x, p.y, k, an === 'holo' ? 0.45 + 0.4 * C2.nightF : 0.9);
      else A.draw(ctx, fid, p.x, p.y, k);
    }
    if (m.z && !C2.baking) C2.bfx(b, d, m, p, k, T, active, moving, powered, !!battle);   // 新图：运行动画
    C2.artLights(m.lights, p, ax, ay, k, b.id, active || !d.workers ? 1 : 0.35);
    if (active) for (const sm of m.smoke) C2.chimneySmoke({ x: p.x + (sm.x - ax) * k, y: p.y + (sm.y - ay) * k }, sm.s);
    if (moving && d.thrust && !d.wind && G.heading && Math.random() < 0.3) {
      G.particles.push({ x: s.base.x + b.x + 0.5 - G.heading.x * 0.8, y: s.base.y + b.y + 0.5 - G.heading.y * 0.8, z: 0, vx: -G.heading.x * 0.5 + rand(-0.2, 0.2), vy: -G.heading.y * 0.5 + rand(-0.2, 0.2), vz: 0, life: 1.4, max: 1.4, size: 3, c: '255,255,255', type: 'wake' });
    }
    return true;
  },

  // ------------------------------------------------------------ 甲板
  // 直接逐块绘制（烘焙与离屏缓存时使用）
  artTilesDirect(z, plain) {
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom, bx = s.base.x, by = s.base.y;
    const tp = C2.tilePaths(), o = C2.P(bx, by, z), pw = isPowered();
    // 先铺一层底色，盖住贴图之间抗锯齿产生的细缝
    ctx.save(); ctx.translate(o.x, o.y);
    for (const [c, pth] of tp.sideL) { ctx.fillStyle = c; ctx.fill(pth); }
    for (const [c, pth] of tp.sideR) { ctx.fillStyle = c; ctx.fill(pth); }
    for (const [c, pth] of tp.tops) { ctx.fillStyle = c; ctx.fill(pth); }
    ctx.restore();
    const list = tileList();
    const hw = 32 * k, hh = 16 * k;
    const kind = q => (isWood(q.t) ? 'wood' : q.t === 'n' ? 'rust' : 'steel');
    const sp = P2() && !!A.fr.sp_tile_top_01;   // 第二部的舱板素材：每一帧都以占地菱形的北角为锚点
    for (const q of list) {
      if (!q.ey && !q.ex) continue;
      const nx = o.x + (q.x - q.y) * hw, ny = o.y + (q.x + q.y) * hh, t = kind(q), v = q.h2 > 0.5 ? 2 : 1;
      if (sp) {
        if (q.ey) { A.draw(ctx, 'sp_tile_side_l_0' + v, nx, ny, k); if (pw) A.add(ctx, q.h2 > 0.5 ? 'sp_tile_edge_light_cyan' : 'sp_tile_edge_light_magenta', nx, ny, k, 0.4 + 0.6 * C2.nightF); }
        if (q.ex) A.draw(ctx, 'sp_tile_side_r_0' + v, nx, ny, k);
        continue;
      }
      if (q.ey) {
        A.draw(ctx, `tile_${t}_side_l_0${v}`, nx - hw, ny + hh, k);
        if (t !== 'wood' && pw) A.add(ctx, q.h2 > 0.5 ? 'tile_steel_side_emis_cyan' : 'tile_steel_side_emis_magenta', nx - hw, ny + hh, k, 0.3 + 0.7 * C2.nightF);
      }
      if (q.ex) A.draw(ctx, `tile_${t}_side_r_0${v}`, nx, ny + hh * 2, k);
    }
    for (const q of list) {
      const nx = o.x + (q.x - q.y) * hw, ny = o.y + (q.x + q.y) * hh, t = kind(q);
      if (sp) { A.draw(ctx, q.t === 'b' ? 'sp_tile_burnt_0' + (q.h > 0.5 ? 2 : 1) : 'sp_tile_top_0' + (1 + Math.min(3, Math.floor(q.h * 4))), nx, ny, k); continue; }
      A.draw(ctx, `tile_${t}_top_0${1 + Math.min(t === 'rust' ? 2 : 3, Math.floor(q.h * (t === 'rust' ? 3 : 4)))}`, nx, ny, k);
      if (q.t === 'o') {   // 快沉了的木块：泡得发黑，长了青苔，裂了缝
        const dia = () => { ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(nx + hw, ny + hh); ctx.lineTo(nx, ny + hh * 2); ctx.lineTo(nx - hw, ny + hh); ctx.closePath(); };
        ctx.fillStyle = 'rgba(28,36,26,0.5)'; dia(); ctx.fill();
        ctx.fillStyle = 'rgba(86,120,62,0.4)'; for (let i = 0; i < 4; i++) { const u = hash(q.x * 9 + i, q.y * 7) - 0.5, v = hash(q.y * 9 + i, q.x * 5) - 0.5; ctx.beginPath(); ctx.ellipse(nx + (u - v) * hw * 0.9, ny + hh + (u + v) * hh * 0.9, hw * 0.2, hh * 0.2, 0, 0, 7); ctx.fill(); }
        ctx.strokeStyle = 'rgba(10,8,6,0.75)'; ctx.lineWidth = Math.max(0.8, 1.3 * k); ctx.beginPath(); ctx.moveTo(nx - hw * 0.5, ny + hh * 0.8); ctx.lineTo(nx - hw * 0.1, ny + hh * 1.05); ctx.lineTo(nx + hw * 0.05, ny + hh * 0.85); ctx.lineTo(nx + hw * 0.45, ny + hh * 1.2); ctx.stroke();
      }
      if (t !== 'wood' && q.edge && q.h2 < 0.18) A.draw(ctx, 'tile_hazard', nx, ny, k);
    }
    if (!plain && !sp) C2.deckDetail(z);   // 磨损、拼板缝、包边（render_deck.js）；第二部的舱板素材自己带着这些
  },
  // 整块甲板缓存在离屏画布里：地块、缩放、昼夜档位或供电变化时才重画
  artTiles(T, lift) {
    if (!A.fr.tile_wood_top_01) return false;
    const s = G.s, k = C2.cam.zoom, z = C2.bob(T) + lift;
    if (C2.baking) { C2.artTilesDirect(0); return true; }
    C2._deckAo = false;
    const bb = baseBounds();
    const b = { ix0: (bb.x0 - bb.y1) * 32 - 8, ix1: (bb.x1 - bb.y0) * 32 + 8, iy0: (bb.x0 + bb.y0) * 16 - 8, iy1: (bb.x1 + bb.y1) * 16 + 26 };
    const Zc = k * C2.dpr;
    const cw = Math.ceil((b.ix1 - b.ix0) * Zc), ch = Math.ceil((b.iy1 - b.iy0) * Zc);
    if (cw > 4096 || ch > 4096 || cw * ch > 9e6) { C2.artTilesDirect(z, true); return true; }   // 太大缓存不下，逐帧画：不带细节
    // 墙根暗影也一起画进这张缓存（逐帧一座座画在没有显卡的机器上太费），所以建筑有变动也要重画
    let sig = s.base.buildings.length;
    for (const q of s.base.buildings) sig = (sig * 33 + q.id * 7 + q.x * 13 + q.y * 17 + (q.rot ? 3 : 0) + (q.build > 0 ? 1 : 0)) | 0;
    const nb = Math.round(C2.nightF * 4), rest = Zc.toFixed(3) + ':' + nb + ':' + isPowered() + ':' + A.spVer + D.part, key = G.tileVer + ':' + sig + ':' + rest;
    if (C2._deckKey !== key) {
      const old = C2._deckKey && C2._deckRest === rest && C2._deckOld, now = C2.deckSnap(true), diff = old && C2.deckDiff(old, now);
      C2._deckKey = key; C2._deckRest = rest; C2._deckOld = now;
      const paint = (cv, box, fn) => {
        const sv = { ctx: C2.ctx, W: C2.W, H: C2.H, cam: C2.cam, nightF: C2.nightF, bx: s.base.x, by: s.base.y };
        C2.ctx = cv.getContext('2d'); C2.W = -2 * box.ix0 * Zc; C2.H = -2 * box.iy0 * Zc; C2.cam = { x: 0, y: 0, zoom: Zc }; C2.nightF = nb / 4;
        s.base.x = 0; s.base.y = 0;
        try { fn(); } finally {
          s.base.x = sv.bx; s.base.y = sv.by;
          C2.ctx = sv.ctx; C2.W = sv.W; C2.H = sv.H; C2.cam = sv.cam; C2.nightF = sv.nightF;
        }
      };
      const all = () => { C2.artTilesDirect(0); C2.drawContact(0, 0, true); };
      if (diff) {   // 只变了几格：在旧画布上补那一小块（render_deck.js）
        const g = C2.deckGrow(C2._deckCv, C2._deckBox, b, Zc);
        C2._deckCv = g.cv; C2._deckBox = g.box;
        if (diff.length) paint(g.cv, g.box, () => { for (const c of diff) C2.deckRegion(g.box, Zc, c, all); });
      } else {
        const cv = C2._deckCv = C2._deckCv || document.createElement('canvas'); cv.width = cw; cv.height = ch;
        C2._deckBox = b;
        paint(cv, b, all);
      }
    }
    const db = C2._deckBox, dcv = C2._deckCv;
    const o = C2.P(s.base.x, s.base.y, z);
    C2.ctx.drawImage(dcv, o.x + db.ix0 * k, o.y + db.iy0 * k, dcv.width / C2.dpr, dcv.height / C2.dpr);
    C2._deckAo = true;
    return true;
  },

  // ------------------------------------------------------------ 甲板小物件
  artProp(q, T, lift) {
    const s = G.s, ctx = C2.ctx, k = C2.cam.zoom;
    const z = C2.bob(T) + lift;
    const p = C2.P(s.base.x + q.x + (q.ex ? 0.72 : 0.3), s.base.y + q.y + (q.ey ? 0.72 : 0.3), z);
    if (C2.off(p, 40)) return true;
    let id;
    switch (q.prop) {
      case 'plant': id = `prop_plant_0${1 + Math.min(2, Math.floor(q.h2 * 3))}_base`; break;
      case 'neon': {
        const c = ['cyan', 'magenta', 'gold'][Math.floor(q.h2 * 30) % 3], pw = isPowered();
        if (!A.draw(ctx, `prop_neon_${c}_base`, p.x, p.y, k)) return false;
        const fl = pw ? (C2.baking ? 1 : hash(Math.floor(T * 8), q.x * 7 + q.y) > 0.04 ? 1 : 0.3) : 0;
        A.add(ctx, `prop_neon_${c}_emis_neon`, p.x, p.y, k, fl * (0.5 + 0.5 * C2.nightF));
        C2.light(p.x + 1 * k, p.y - 14 * k, 20 * k, { cyan: '#00f0ff', magenta: '#ff3df2', gold: '#ffd23f' }[c], fl * (0.25 + 0.6 * C2.nightF));
        return true;
      }
      default: id = `prop_${q.prop}_base`;
    }
    if (!A.draw(ctx, id, p.x, p.y, k)) return false;
    if (q.prop === 'lantern') { const m = A.d.misc.prop_lantern; C2.artLights(m.lights, p, m.a[0], m.a[1], k, q.x + q.y); }
    return true;
  },

  // ------------------------------------------------------------ 人物
  // 主角干活时用哪一帧（新图，四个朝向都有）：跟着进度走。打捞：蓄力四帧、甩出去、往回拉；钓鱼：竖着竿子甩下去、等着、提起来
  heroAct(act, d, T) {
    const h = G.s.hero.busy, t = h ? 1 - h.t / h.max : 0, two = (a, b, sp) => Math.floor(T * sp) % 2 ? b : a;
    const i = act === 'salvage' ? (t < 0.24 ? Math.floor(t / 0.06) : t < 0.32 ? 4 : t < 0.55 ? 5 : two(4, 5, 7))
      : t < 0.05 || t > 0.94 ? 3 : t < 0.1 || t > 0.87 ? 2 : two(0, 1, 2);
    return `chr_hero_${act}_${d}_0${i}`;
  },
  // 选一帧：返回 [帧 id, 要不要左右镜像]。旧图的打捞、钓鱼只有朝右下的帧：朝左用镜像，钓鱼朝上两个方向用站立帧（鱼线另画）
  figFrame(type, dir, moving, act, T) {
    const d = dir || 'se';
    let id, flip = false;
    if (act === 'craft') { id = `chr_hero_craft_${A.zn ? 'ne' : 'se'}_0${Math.floor(T * 9) % 4}`; flip = d[1] === 'w'; }   // 只画了一个朝向：新图背对着，旧图朝右下
    else if (A.zn && type === 'hero' && (act === 'salvage' || act === 'fish')) id = C2.heroAct(act, d, T);
    else if (act === 'salvage') { id = A.anim('chr_hero_salvage_se', T); flip = d[1] === 'w'; }
    else if (act === 'fish' && d[0] === 's') { id = A.anim('chr_hero_fish_se', T); flip = d === 'sw'; }
    else if (act === 'wave') id = A.anim('chr_refugee_wave_se', T);
    else if (moving && !act) id = `chr_${type}_walk_${d}_${pad2(Math.floor(T * 8) % 4)}`;
    else id = `chr_${type}_idle_${d}_${type === 'hero' ? pad2(Math.floor(T * 2) % 2) : '00'}`;
    if (!id || !A.fr[id]) { id = `chr_${type}_idle_se_00`; flip = false; }
    return [id, flip];
  },
  artFigure(q, type, k, dir, moving, act) {
    const ctx = C2.ctx, [id, flip] = C2.figFrame(type, dir, moving, act, C2.baking ? 0 : C2.T + (C2.figPh || 0));
    if (!A.fr[id]) return false;
    A.draw(ctx, 'chr_shadow', q.x, q.y, k, 0.55);
    if (flip) { ctx.save(); ctx.translate(q.x, q.y); ctx.scale(-1, 1); A.draw(ctx, id, 0, 0, k); ctx.restore(); }
    else A.draw(ctx, id, q.x, q.y, k);
    return true;
  },

  // ------------------------------------------------------------ 船只
  // 新图的采矿潜艇四个型号共用一套图，型号越高个头越大
  mineScale(lvl) { return 1 + 0.08 * (lvl || 0); },
  // 雷暴云：暴风雨时所有的云都换成它，下雨时换一半；i 是第几朵云。没有雷暴云素材返回 null
  stormCloud(i) {
    if (!A.storm) return null;
    const w = G.s.world.weather;
    return w === 'storm' || (w === 'rain' && i % 2 === 0) ? A.storm[(i >> 1) % A.storm.length] : null;
  },
  // kind: fish / energy / mine / mine_mk2… / pirate / trader / refugee / raft
  artShip(kind, wx, wy, ang, z, o) {
    const m = A.d.ship[kind];
    if (!m) return false;
    let i = dir16(ang);
    if (!m.dirs['d' + pad2(i)]) { const step = 16 / Object.keys(m.dirs).length; i = (Math.round(i / step) * step) % 16; }
    const dk = 'd' + pad2(i), id = `ship_${kind}_${dk}`, dd = m.dirs[dk];
    if (!dd || !A.fr[id]) return false;
    o = o || {};
    const ctx = C2.ctx, k = C2.cam.zoom * (o.scale || 1), p = C2.P(wx, wy, z), T = C2.baking ? 0 : C2.T;
    const al = o.alpha === undefined ? 1 : o.alpha;
    A.draw(ctx, id, p.x, p.y, k, al);
    for (const pt of dd.parts) {
      if (o.gear !== undefined && pt.f.indexOf('_part_') > 0 && FISH_GEAR_PART.some(g => pt.f.endsWith('_part_' + g)) && !pt.f.endsWith('_part_' + FISH_GEAR_PART[o.gear])) continue;
      if (pt.add) A.add(ctx, pt.f, p.x, p.y, k, (0.4 + 0.6 * C2.nightF) * al);
      else A.draw(ctx, pt.f, p.x, p.y, k, al);
    }
    if (dd.anim) { const f = A.anim(dd.anim, T, o.seed || 0); if (f) A.draw(ctx, f, p.x, p.y, k, al); }
    C2.artLights(dd.lights, p, m.a[0], m.a[1], k, o.seed || 0, al);
    return p;
  },

  // ------------------------------------------------------------ 漂浮物
  // 新图 7 种都画成一样宽（29 逻辑像素），真正的大小在这里定：以主角（高 26，约 1.75 米）为准，
  // 木板约 1.8 米、油桶和货箱齐腰；罐头、瓶子比真的大一些，不然认不出来
  DEB_SZ: { plank: 0.95, junk: 0.75, crate: 0.62, barrel: 0.6, capsule: 0.5, bottle: 0.4, can: 0.36 },
  // debBase = 图放大多少（旧图一律 1.5 倍）。必须是函数：写成 getter 会在 Object.assign 时就被取值定死，那时新图还没载入
  debBase(sub) { return A.zn ? C2.DEB_SZ[sub] || 0.6 : 1.5; },
  // debK = 加上镜头的影响：拉远时再放大些，新图在屏幕上至少 12 像素宽；debR = 圈、压暗的水面、点击范围的大小
  debK(k, sub) { const z = C2.debBase(sub) * clamp(0.8 / k, 1, 1.5); return A.zn ? Math.max(z, 12 / (29 * k)) : z; },
  debR(k, sub) { return A.zn ? Math.max(0.7, 1.3 * C2.debK(k, sub)) : C2.debK(k, sub); },
  _debO: {},
  // 描边：剪影往四周各挪一点叠起来（缩得越小的图挪得越多，画出来边一样粗），染成浅黄（只做一次，缓存成 @2x 画布，四周多留 PAD）
  debrisEdge(id, sub) {
    let c = C2._debO[id];
    if (c) return c;
    const f = A.fr[id], PAD = 6, r = A.zn ? 1.6 / C2.debBase(sub) : 1.6, w = f[3] + PAD * 2, h = f[4] + PAD * 2;
    // 图里自带一圈半透明的浪花，不能跟着描：透明度自乘十次，半透明的就没了，只剩物体本身（不读像素，双击打开 file:// 时也能用）
    const m = document.createElement('canvas'); m.width = f[3]; m.height = f[4];
    const mx = m.getContext('2d'), put = () => mx.drawImage(A.pages[f[0]], f[1], f[2], f[3], f[4], 0, 0, f[3], f[4]);
    put(); mx.globalCompositeOperation = 'destination-in'; for (let i = 0; i < 9; i++) put();
    c = C2._debO[id] = document.createElement('canvas'); c.width = w; c.height = h; c.pad = PAD;
    const x = c.getContext('2d');
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.drawImage(m, PAD + Math.cos(a) * r, PAD + Math.sin(a) * r); }
    x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff1bf'; x.fillRect(0, 0, w, h);
    return c;
  },
  // 漂浮物底下压暗一块水面，浪尖的反光就不会和它混在一起
  debrisShade() {
    if (C2._debS) return C2._debS;
    const c = C2._debS = document.createElement('canvas'); c.width = 128; c.height = 64;
    const x = c.getContext('2d'); x.scale(1, 0.5);
    const g = x.createRadialGradient(64, 64, 8, 64, 64, 64);
    g.addColorStop(0, 'rgba(8,34,60,0.62)'); g.addColorStop(0.55, 'rgba(8,34,60,0.4)'); g.addColorStop(1, 'rgba(8,34,60,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return c;
  },
  artDebris(e, p, T, k) {
    const v = `ent_debris_${e.sub}_0${1 + ((e.id || 0) % 2)}`, f = A.fr[v + '_base'];
    if (!f) return false;
    const ctx = C2.ctx;
    if (!C2.baking) { const w = 44 * C2.debR(k, e.sub) * k; ctx.drawImage(C2.debrisShade(), p.x - w / 2, p.y - w / 4, w, w / 2); }
    k *= C2.baking ? C2.debBase(e.sub) : C2.debK(k, e.sub);
    if (A.zn) {   // 新图没有自带水纹：底下画一圈浪花
      ctx.strokeStyle = 'rgba(226,246,250,0.5)'; ctx.lineWidth = 1.2 * k; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 1.5 * k, 14.5 * k, 5.6 * k, 0, 0.15, Math.PI - 0.1); ctx.stroke();
      ctx.strokeStyle = 'rgba(226,246,250,0.35)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 1.5 * k, 14.5 * k, 5.6 * k, 0, Math.PI + 0.3, Math.PI * 1.8); ctx.stroke();
    }
    const o = C2.debrisEdge(v + '_base', e.sub), q = k / A.S;
    ctx.globalAlpha = 0.85; ctx.drawImage(o, p.x + (f[5] - f[7] - o.pad) * q, p.y + (f[6] - f[8] - o.pad) * q, o.width * q, o.height * q); ctx.globalAlpha = 1;
    A.draw(ctx, v + '_base', p.x, p.y, k);
    if (e.sub === 'capsule') {
      A.add(C2.ctx, v + '_emis_neon', p.x, p.y, k, C2.baking ? 0.8 : 0.6 + 0.3 * Math.sin(T * 4));
      C2.light(p.x, p.y - 2 * k, 12 * k, '#00f0ff', C2.pulse(4, 0, 0.3, 0.15));
    }
    return true;
  },

  // ------------------------------------------------------------ 海岛：岛体 + 随机摆放的装饰件
  artIsland(e, T, k, bodyOnly) {
    const size = e.r < 3.9 ? 'm' : 'l';
    let name = `isl_base_${size}_0${1 + (e.id % 3)}`, body = name + '_base', flip = e.data.flip, full = 0;
    if (A.zi) {
      const b = A.islBody(e);
      name = b.name; body = name + '_' + b.v; flip = b.flip; full = b.full;
    }
    const m = A.d.isl[name];
    if (!m || !A.fr[body]) return false;
    const ctx = C2.ctx;
    const sc = (2 * e.r) / m.nom * 0.96, ks = k * sc;
    const p = C2.P(e.x, e.y, 0);
    if (!bodyOnly) { // 浅滩
      const rx = e.r * TW * 0.707 * k, ry = e.r * TH * 0.707 * k;
      ctx.fillStyle = 'rgba(120,240,228,0.16)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx * 1.55, ry * 1.55, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(150,248,236,0.22)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx * 1.3, ry * 1.3, 0, 0, 7); ctx.fill();
    }
    if (flip) { ctx.save(); ctx.translate(p.x * 2, 0); ctx.scale(-1, 1); }   // 左右镜像
    A.draw(ctx, body, p.x, p.y, ks);
    const tint = m.tints && m.tints[ISLAND_TINT[e.sub] || 'forest'];
    if (m.grass && tint) A.drawTinted(ctx, m.grass, tint, p.x, p.y, ks);
    if (flip) ctx.restore();
    const ore = ORE_LOOK[e.sub];
    if (ore && !full) for (let i = 0; i < 4; i++) {   // 露在地面上的矿
      const a = hash(e.id, i * 5 + 1) * 6.28, d = e.r * (0.12 + hash(e.id, i * 5 + 2) * 0.36), q = C2.P(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, 13 * sc), w = (16 + hash(e.id, i * 5 + 3) * 20) * k;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
      g.addColorStop(0, ore.spot); g.addColorStop(0.6, ore.spot); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.translate(q.x, q.y); ctx.scale(1, 0.5); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w, 0, 7); ctx.fill(); ctx.restore();
      if (ore.glow) C2.light(q.x, q.y, 20 * k, ore.glow, 0.16 + 0.34 * C2.nightF);
    }
    // 装饰件：沿用存档里的随机位置，由近到远排序
    const zt = 13 * sc;
    const items = e.data.trees.map((t, i) => ({ t, i, p: C2.P(e.x + t[0] * e.r * 0.86, e.y + t[1] * e.r * 0.86, zt) })).sort((a, b) => a.p.y - b.p.y);
    const dk = k * 0.8;
    for (const it of items) {
      if (full && !(e.sub === 'animals' && it.i % 2) && !(e.sub === 'natives' && it.i % 3 === 2)) continue;   // 树、石头、草屋图里都有了，只放羊和岛民
      const q = it.p, i = it.i, v3 = 1 + (A.zn ? Math.floor(i / 3) + e.id : i) % 3, ds = dk * (0.85 + (it.t[2] - 0.7) * 0.4);
      let id = null;
      switch (e.sub) {
        case 'forest': id = e.data.depleted && i % 3 ? `isl_deco_stump_0${1 + (i % 2)}` : `isl_deco_tree_${i % 3 === 1 ? 'fir' : 'round'}_0${v3}`; break;
        case 'seeds': id = i % 3 === 0 ? `isl_deco_tree_palm_0${v3}` : i % 3 === 1 ? `isl_deco_flower_0${1 + (i % 4)}` : `isl_deco_fruit_0${1 + (i % 2)}`; break;
        case 'animals':
          if (i % 2 === 0) id = `isl_deco_tree_round_0${v3}`;
          else { A.draw(ctx, `chr_sheep_walk_${i % 4 === 1 ? 'se' : 'ne'}_${pad2(Math.floor((C2.baking ? 0 : T) * 2 + i) % 2)}`, q.x + (C2.baking ? 0 : Math.sin(T * 0.4 + i) * 3), q.y, k); continue; }
          break;
        case 'natives':
          if (i % 3 === 1) {
            const hn = `isl_deco_hut_0${1 + (i % 2)}`, hm = A.d.misc[hn];
            A.draw(ctx, hn + '_base', q.x, q.y, dk);
            if (hm) C2.artLights(hm.lights, q, hm.a[0], hm.a[1], dk, i);
            continue;
          }
          if (i % 3 === 2 && e.data.people > 0) {   // 岛民：新图四个朝向，各看各的；旧图只有朝右下
            const nd = ['se', 'sw', 'se', 'ne', 'sw', 'nw'][(Math.floor(i / 3) + e.id) % 6], nf = pad2(Math.floor((C2.baking ? 0 : T) + i) % 2);
            A.draw(ctx, 'chr_shadow', q.x, q.y, k, 0.5);
            A.draw(ctx, `chr_native_idle_${A.fr['chr_native_idle_' + nd + '_' + nf] ? nd : 'se'}_${nf}`, q.x, q.y, k); continue;
          }
          id = `isl_deco_tree_round_0${v3}`; break;
        case 'coal': case 'iron': case 'reore': case 'uranium':
          A.drawTinted(ctx, `isl_deco_rock_0${1 + (i % 4)}`, ore.rock, q.x, q.y, ds);
          if (ore.shard && i % 2 === 0 && !e.data.depleted) {   // 晶体
            for (const [dx, h, w] of [[-5, 13, 3], [0, 19, 3.6], [5, 11, 2.8]]) {
              const x = q.x + dx * ds, y = q.y + 1 * ds;
              ctx.fillStyle = shade(ore.shard, 0.72); ctx.beginPath(); ctx.moveTo(x - w * ds, y); ctx.lineTo(x + dx * 0.25 * ds, y - h * ds); ctx.lineTo(x + w * ds, y); ctx.fill();
              ctx.fillStyle = ore.shard; ctx.beginPath(); ctx.moveTo(x - w * ds, y); ctx.lineTo(x + dx * 0.25 * ds, y - h * ds); ctx.lineTo(x, y); ctx.fill();
            }
            C2.light(q.x, q.y - 8 * ds, 12 * k, ore.shard, 0.12 + 0.4 * C2.nightF);
          }
          continue;
        case 'relic':
          if (i % 2 === 0) {
            const rn = `isl_deco_ruin_0${1 + (i % 4)}`;
            A.draw(ctx, rn + '_base', q.x, q.y, dk);
            const lit = C2.baking ? !e.data.studied : (!e.data.studied || Math.sin(T * 3 + i) > 0.85);
            if (lit) {
              // 新图的废墟没有霓虹层，只留一小团残光；白天压得很淡，免得把废墟本身盖住
              if (m.z) C2.light(q.x, q.y - 9 * dk, 13 * k, i % 4 ? '#ff3df2' : '#00f0ff', 0.1 + 0.5 * C2.nightF);
              else { A.add(ctx, rn + '_emis_neon', q.x, q.y, dk, 0.55 + 0.45 * C2.nightF); C2.light(q.x, q.y - 14 * dk, 22 * k, i % 4 ? '#ff3df2' : '#00f0ff', 0.35 + 0.4 * C2.nightF); }
            }
            continue;
          }
          id = `isl_deco_tree_${i % 4 === 1 ? 'fir' : 'round'}_0${v3}`; break;
      }
      if (id) A.draw(ctx, id, q.x, q.y, ds);
    }
    if (e.data.site && e.guard) C2.drawGuards(e, T, k);
    return true;
  },

  // ------------------------------------------------------------ 非玩家基地：地块 + 楼体模块 + 标志物
  artNpcBase(e, T, k) {
    const sub = e.sub;
    if (!A.fr[`ent_base_${sub}_tile_01`]) return false;
    const ctx = C2.ctx, F = D.FACTIONS[sub];
    const bob = C2.baking ? 0 : Math.sin(T * 1.1 + e.seed) * 1.2;
    if (!e.data._lay) e.data._lay = e.data.layout.slice().sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (const t of e.data._lay) C2.diamond(e.x + t[0] - 0.65, e.y + t[1] - 0.65, 1.3, 1.3, -3, true);
    // 新图：楼体、标志物各占一格，底下铺空地块；杂物地块少铺一点。两座楼随机到同一格时只画第一座
    const at = new Map(), z = A.zn;
    if (z) {
      for (const b of e.data.boxes) { const kk = key(b.x, b.y); if (!at.has(kk)) at.set(kk, b); }
      const free = e.data._lay.filter(t => !at.has(key(t[0], t[1])));
      if (free.length) { const t = free[Math.floor(hash(e.seed, 3) * free.length)]; at.set(key(t[0], t[1]), { x: t[0], y: t[1], mark: true }); }
    }
    for (const t of e.data._lay) {
      const p = C2.P(e.x + t[0] - 0.5, e.y + t[1] - 0.5, bob), h = hash(t[0] * 3 + 1, t[1] * 5 + 2);
      const n = z ? (at.has(key(t[0], t[1])) || h < 0.6 ? 1 : h < 0.8 ? 2 : 3) : 1 + Math.floor(h * 3);
      A.draw(ctx, `ent_base_${sub}_tile_0${n}`, p.x, p.y, k);
    }
    const boxes = (z ? [...at.values()] : e.data.boxes.slice()).sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const b of boxes) {
      const p = C2.P(e.x + b.x - 0.5, e.y + b.y - 0.5, bob);
      if (b.mark) { A.draw(ctx, `ent_base_${sub}_marker_base`, p.x, p.y, k); continue; }
      const cls = b.ht < 20 ? 'low' : b.ht < 30 ? 'mid' : 'high', id = `ent_base_${sub}_blk_${cls}`;
      A.draw(ctx, id + '_base', p.x, p.y, k);
      if (sub === 'pirate') A.add(ctx, id + '_emis_neon', p.x, p.y, k, 0.4 + 0.6 * C2.nightF);
      else if (sub === 'trader') A.add(ctx, id + '_emis_win', p.x, p.y, k, C2.nightF * 0.95);
      if (sub !== 'ruin') C2.light(p.x, p.y + 6 * k, 28 * k, F.color, z ? 0.2 * C2.nightF : 0.25 + 0.45 * C2.nightF);
    }
    if (!z) {
      const c = C2.P(e.x - 0.5, e.y - 0.5, bob);
      A.draw(ctx, `ent_base_${sub}_marker_base`, c.x, c.y, k);
      if (sub === 'pirate') { const f = A.anim('ent_base_pirate_marker_flag', C2.baking ? 0 : T, e.seed); if (f) A.draw(ctx, f, c.x, c.y, k); }
    }
    return true;
  },

  // ------------------------------------------------------------ 求救者：木筏 + 挥手的人
  // 挥几秒手，歇一会儿，歇的时候朝基地那边望；返回 [朝向, 动作]
  survivorPose(e, T) {
    const b = G.s && G.s.base;
    if (!b || (T + e.id * 1.7) % 6 < 4.2) return ['se', 'wave'];
    return [Path.dir(b.x - e.x, b.y - e.y), null];
  },
  // raft：只画木筏（PixiJS 把木筏烘成一张图，人每帧另画才会动）
  artSurvivor(e, p, T, k, raft) {
    if (!A.fr.ship_raft_d00) return false;
    const ctx = C2.ctx;
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 18 * k, 8 * k, 0, 0, 7); ctx.fill();
    A.draw(ctx, 'ship_raft_d00', p.x, p.y, k);
    if (raft) return true;
    const [dir, act] = C2.survivorPose(e, T);
    C2.artFigure({ x: p.x, y: p.y - 3 * k }, 'refugee', k, dir, false, act);
    return true;
  },
});
