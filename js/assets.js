// 海洋崛起 —— 美术素材加载器
// 图集图片直接从 sc/ 读取；索引与元数据来自 js/assets_data.js（由 tools/build_assets.py 生成）。
// 任何素材缺失时 A.ready 为 false 或相应函数返回 false，渲染器会退回程序化画法。
'use strict';

window.A = {
  ready: false, S: 2, pages: [], fr: {}, d: null, clouds: null, _tint: {}, _late: null,
  // 新建筑图（硬写实科幻，tools/build_zhou.py 从 forks/zhou/bld 打包）在用没有；地址加 ?oldart 就继续用旧图
  z: false,
  // 新海岛图（tools/build_zhou_isl.py 从 forks/zhou/isl 打包）在用没有；同样受 ?oldart 管
  zi: false,
  // 新船只图（tools/build_zhou_ship.py 从 forks/zhou/ship/ship 打包）在用没有；同样受 ?oldart 管
  zs: false,
  // 第三批新图：浮台、人物、漂浮物、树（tools/build_zhou_npc.py 从 forks/zhou/sc 打包）在用没有；同样受 ?oldart 管
  zn: false,
  // 雷暴云（新云图里才有，tools/build_zhou_tex.py）：下雨、暴风雨时顶掉一部分白云；没有就是 null
  storm: null,

  load() {
    const AD = window.ASSET_DATA;
    if (!AD || /[?&]noart\b/.test(location.search)) return Promise.resolve(false);
    A.d = AD; A.S = AD.scale; A.fr = AD.frames;
    if (AD.bldZ && !/[?&]oldart\b/.test(location.search)) {
      for (const k in AD.bldZ) { AD.bld[k] = AD.bldZ[k]; A.z = true; }   // 同一个键，新图的元数据盖掉旧图的
      if (AD.islZ) {                                                      // 海岛：zi_ 开头的新帧顶掉同名的旧帧
        for (const id of Object.keys(AD.frames)) if (id.startsWith('zi_')) AD.frames[id.slice(3)] = AD.frames[id];
        Object.assign(AD.isl, AD.islZ.isl); Object.assign(AD.misc, AD.islZ.misc);
        A.zi = true;
      }
      if (AD.shipZ) {                                                     // 船只：zs_ 开头的新帧，同样的办法
        for (const id of Object.keys(AD.frames)) if (id.startsWith('zs_')) AD.frames[id.slice(3)] = AD.frames[id];
        Object.assign(AD.ship, AD.shipZ);
        A.zs = true;
      }
      if (AD.npcZ) {                                                      // 浮台、人物、漂浮物、树：zn_ 开头的新帧
        for (const id of Object.keys(AD.frames)) if (id.startsWith('zn_')) AD.frames[id.slice(3)] = AD.frames[id];
        Object.assign(AD.anims, AD.npcZ.anims);
        A.zn = true;
      }
    }
    A.alias();
    let got = 0, sum = 0;
    // 一张图没下成就再试两次（双击打开时是本地文件，重试没用）；每下完一张，加载画面走一格
    const img = src => new Promise(res => {
      let left = location.protocol === 'file:' ? 0 : 2;
      const end = i => { got++; tell(); res(i); };
      const go = () => { const i = new Image(); i.onload = () => end(i); i.onerror = () => left-- > 0 ? setTimeout(go, 800) : end(null); i.src = src; };
      sum++; go();
    });
    const tell = () => { if (window.Boot) Boot.say(`正在加载美术素材…… ${got} / ${sum}`, 0.4 + 0.6 * got / sum); };
    const np = AD.pages.length;
    // 云：新图在 sc/zhou/tex（四张白云 + 雷暴云），?oldart 或者没打包就还是 sc/tex 里的旧云
    const tz = A.z && AD.texZ && AD.texZ.clouds.length >= 4 ? AD.texZ : null;
    const clouds = tz ? tz.clouds.slice(0, 4).concat(tz.storm || []) : [1, 2, 3, 4].map(n => `sc/tex/tex_cloud_0${n}@1x.png`);
    // 旧建筑图集（5 MB）只有 ?oldart 用得到；平时拿一张空画布占住页号，不下载
    const blank = document.createElement('canvas'); blank.width = blank.height = 1;
    const jobs = AD.pages.map((p, i) => A.z && AD.old && AD.old.includes(i) ? blank : img(p)).concat(clouds.map(img));
    tell();
    const all = Promise.all(jobs);
    const timeout = new Promise(res => setTimeout(() => res(null), 20000));
    return Promise.race([all, timeout]).then(list => {
      // 网络慢、20 秒还没下完：先用程序化画面开局，图接着下，下完由 main.js 调 A.adopt 换上
      if (!list) { console.warn('[海洋崛起] 美术素材还没下完，先用程序化画面，下完自动换上'); A._late = all; return false; }
      return A.adopt(list);
    });
  },
  // 把下好的图集收下。list = 各页图集 + 4 张云；图集缺任何一页都不算数
  adopt(list) {
    const np = A.d.pages.length;
    if (!list || list.slice(0, np).some(x => !x)) { console.warn('[海洋崛起] 美术素材加载失败，使用程序化画面'); return false; }
    A.pages = list.slice(0, np);
    const cl = list.slice(np);
    if (cl.slice(0, 4).every(x => x)) A.clouds = cl.slice(0, 4);
    if (cl.length > 4 && cl.slice(4).every(x => x)) A.storm = cl.slice(4);
    A.ready = true;
    return true;
  },
  has(id) { return A.ready && !!A.fr[id]; },

  // 这座岛用哪张岛体图（只有新图；旧图、程序化画面返回 null）：大中小三档各有自己的轮廓；
  // 地貌跟着岛的种类走（森林采尽了变半枯）；带沙滩 / 不带沙滩两款按编号轮换。画图和碰撞都用它
  islBody(e) {
    if (!A.zi) return null;
    const full = A.d.islZ && A.d.islZ.full && A.d.islZ.full[e.sub];   // 这种岛有整座画好的图（tools/build_zhou4.py）：直接用，不再拼装饰件
    if (full) return { name: full[(e.id >> 1) % full.length], v: 'base', flip: e.data.flip ? 1 : 0, full: 1 };
    const size = e.r < 3.5 ? 's' : e.r < 4.4 ? 'm' : 'l';
    const land = e.sub === 'forest' && e.data.depleted ? [2] : ISLAND_LAND[e.sub] || [1];
    return { name: `isl_base_${size}_0${land[(e.id >> 1) % land.length]}`, v: e.id % 2 ? 'grass' : 'base', flip: e.data.flip ? 1 : 0 };
  },

  // 上岛的人绕着走的圈（世界坐标）。整座画好的岛，中间可能是山、是矿洞，只能在平地上走
  islWalk(e) {
    const b = !P2() && A.ready && A.islBody(e), m = b && b.full && A.d.isl[b.name], w = m && m.walk;
    if (!w) return { x: e.x, y: e.y, r: e.r * 0.5 };
    const [u, v] = b.flip ? [w[1], w[0]] : w;
    return { x: e.x + u * e.r, y: e.y + v * e.r, r: w[2] * e.r };
  },
  // 主遗迹画出来多高（逻辑像素）：名牌、血条要放在它上面
  lmTop(e) { const t = A.ready && A.d.islZ && A.d.islZ.lm && A.fr['zl_' + e.data.site] && A.d.islZ.lm[e.data.site]; return t ? t + 20 : 128; },

  // 名牌离海面多高：主遗迹在塔尖上；整座画好的岛有山，放到山腰以上，别挡住岛上的东西
  labelZ(e) {
    if (e.data.site) return A.lmTop(e);
    if (e.kind !== 'island') return 50;
    const b = !P2() && A.ready && A.islBody(e), m = b && b.full && A.d.isl[b.name];
    return m ? Math.max(60, m.a[1] * 2 * e.r / m.nom * 0.96 * 0.85) : 60;
  },

  // 第二部（太空篇）的图集：索引在 js/space_data.js（由 tools/build_space.py 生成），进第二部时才去读图。
  // 读完之前、或者读不到，A.sp 是 null，第二部的画面照旧由代码画（render_space.js）
  sp: null, spVer: 0, _spJob: null,
  loadSpace() {
    const SD = window.SPACE_DATA;
    if (!SD || !A.ready) return Promise.resolve(false);
    if (A._spJob) return A._spJob;
    const img = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    return A._spJob = Promise.all(SD.pages.map(img)).then(list => {
      if (list.some(x => !x)) { console.warn('[海洋崛起] 第二部的美术素材加载失败，使用程序化画面'); return false; }
      const off = A.pages.length;
      for (const im of list) A.pages.push(im);
      for (const id in SD.frames) { const f = SD.frames[id].slice(); f[0] += off; A.fr[id] = f; }
      A.sp = SD; A.spVer++;
      if (window.R && R.artChanged) R.artChanged();   // 已经烘焙、缓存的画面作废，换成素材重画
      return true;
    });
  },
  // 序列帧当前是哪一帧（循环）；once = 0–1 时按进度取帧（一次性动画）
  spFrame(group, T, fps, once) {
    const f = A.sp && A.sp.anim[group];
    if (!f) return null;
    return once !== undefined ? f[Math.min(f.length - 1, Math.floor(once * f.length))] : f[Math.floor((T || 0) * (fps || 12)) % f.length];
  },

  // 还没有图的新建筑（D.BUILD[*].like = [像谁, 缩放]）：先借别的建筑的图，缩放到自己的占地。有了自己的图就不借
  alias() {
    for (const id in D.PARTS[1].BUILD) {
      const L = D.PARTS[1].BUILD[id].like, m = L && A.d.bld[L[0]];
      if (!m || A.d.bld[id]) continue;
      const k = L[1], q = JSON.parse(JSON.stringify(m)), pt = o => { for (const c of ['x', 'y', 'x2', 'y2', 'r', 'rx']) if (typeof o[c] === 'number') o[c] *= k; };
      const own = f => { const n = f.replace(L[0], id), s = A.fr[f]; if (s) { A.fr[n] = s.slice(); A.fr[n][9] = (s[9] || 1) * k; } return n; };
      q.fp = [D.PARTS[1].BUILD[id].w, D.PARTS[1].BUILD[id].h]; q.a = q.a.map(v => v * k); q.cv = q.cv.map(v => v * k); q.h *= k;
      (q.fx || []).forEach(pt); q.lights.forEach(pt); q.smoke.forEach(pt);
      for (const c of ['base', 'glow', 'dim']) if (q[c]) q[c] = own(q[c]);
      for (const e of q.emis || []) own(m.base.slice(0, -5) + '_' + e);
      q.parts = []; q.anims = {};
      A.d.bld[id] = q;
    }
  },

  // 以帧的锚点对齐到屏幕点 (sx, sy)；k = 每逻辑像素对应的屏幕像素
  draw(ctx, id, sx, sy, k, alpha) {
    const f = A.fr[id];
    if (!f) return false;
    const q = k / A.S * (f[9] || 1);
    if (alpha !== undefined && alpha < 1) {
      if (alpha <= 0.01) return true;
      const ga = ctx.globalAlpha; ctx.globalAlpha = ga * alpha;
      ctx.drawImage(A.pages[f[0]], f[1], f[2], f[3], f[4], sx + (f[5] - f[7]) * q, sy + (f[6] - f[8]) * q, f[3] * q, f[4] * q);
      ctx.globalAlpha = ga;
    } else ctx.drawImage(A.pages[f[0]], f[1], f[2], f[3], f[4], sx + (f[5] - f[7]) * q, sy + (f[6] - f[8]) * q, f[3] * q, f[4] * q);
    return true;
  },
  // 自发光层：加色混合
  add(ctx, id, sx, sy, k, alpha) {
    if (alpha <= 0.01 || !A.fr[id]) return false;
    const op = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter';
    A.draw(ctx, id, sx, sy, k, alpha);
    ctx.globalCompositeOperation = op;
    return true;
  },
  // 绕锚点旋转
  rot(ctx, id, sx, sy, k, ang, alpha) {
    if (!A.fr[id]) return false;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
    A.draw(ctx, id, 0, 0, k, alpha);
    ctx.restore();
    return true;
  },
  // 只画左侧一部分（电量条）
  crop(ctx, id, sx, sy, k, frac) {
    const f = A.fr[id];
    if (!f || frac <= 0.01) return false;
    const q = k / A.S, w = f[3] * Math.min(1, frac);
    ctx.drawImage(A.pages[f[0]], f[1], f[2], w, f[4], sx + (f[5] - f[7]) * q, sy + (f[6] - f[8]) * q, w * q, f[4] * q);
    return true;
  },
  // 动画当前帧（循环）
  anim(id, T, ph) {
    const a = A.d && A.d.anims[id];
    if (!a) return null;
    return a.f[Math.floor(((T || 0) + (ph || 0)) * a.fps) % a.f.length];
  },
  // 一次性动画：t ∈ [0,1)
  animAt(id, t) {
    const a = A.d && A.d.anims[id];
    if (!a) return null;
    return a.f[Math.min(a.f.length - 1, Math.floor(t * a.f.length))];
  },
  // 给一帧染色（保留明暗），用于海岛草地层；结果按 帧+颜色 缓存
  tinted(id, color) {
    const kk = id + color;
    let c = A._tint[kk];
    if (c !== undefined) return c;
    const f = A.fr[id];
    if (!f) return A._tint[kk] = null;
    c = document.createElement('canvas'); c.width = f[3]; c.height = f[4];
    const x = c.getContext('2d'), pg = A.pages[f[0]];
    x.drawImage(pg, f[1], f[2], f[3], f[4], 0, 0, f[3], f[4]);
    const mul = color[0] === '*';   // '*#444' = 正片叠底（压暗），其余只换颜色、保留明暗
    x.globalCompositeOperation = mul ? 'multiply' : 'color'; x.fillStyle = mul ? color.slice(1) : color; x.fillRect(0, 0, f[3], f[4]);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(pg, f[1], f[2], f[3], f[4], 0, 0, f[3], f[4]);
    return A._tint[kk] = c;
  },
  drawTinted(ctx, id, color, sx, sy, k) {
    const c = A.tinted(id, color), f = A.fr[id];
    if (!c) return false;
    const q = k / A.S;
    ctx.drawImage(c, sx + (f[5] - f[7]) * q, sy + (f[6] - f[8]) * q, f[3] * q, f[4] * q);
    return true;
  },
};
