// 海洋崛起 —— PixiJS (WebGL) 渲染器
// 思路：静态的东西（建筑、甲板、海岛、船……）用 Canvas2D 画师 C2 各烘焙一次成贴图，
// 之后每帧只是摆放精灵，由显卡批量绘制；水面是一段着色器；灯光是叠加混合的光斑精灵。
'use strict';

const BAKE_Z = 2;          // 烘焙倍率：贴图按 2 倍缩放绘制，放大镜头时依然清晰
const ISO = (wx, wy, z) => ({ x: (wx - wy) * 32, y: (wx + wy) * 16 - (z || 0) });
const hexInt = h => parseInt(h.slice(1), 16);

const WATER_VERT = `
in vec2 aPosition; in vec2 aUV; out vec2 vUV;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;
const WATER_FRAG = `
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform vec2 uRes;      // 屏幕尺寸
uniform vec2 uCam;      // 镜头的等距坐标 (U = wx - wy, V = wx + wy)
uniform float uZoom;
uniform float uTime;
uniform vec3 uTop;
uniform vec3 uBot;
uniform vec4 uEnv;      // x 日照  y 夜晚  z 风浪  w 阴天
uniform vec3 uGlow;     // 日/月光斑颜色
uniform vec2 uGlowPos;
uniform vec4 uIsl[6];   // xy 海岛的 (U,V)  z 半径  w 是否有效
uniform sampler2D uLight; // 发光的东西：灯光、亮窗、霓虹（光影特效开着时才有内容）
uniform vec4 uFx;       // x 灯光倒影强度  y 日月光带强度  z 夜里的荧光浮游生物

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 s = vUV * uRes;
  vec2 q = vec2((s.x - uRes.x * .5) / (32. * uZoom), (s.y - uRes.y * .5) / (16. * uZoom)) + uCam;
  float t = uTime, amp = uEnv.z;
  float swell = noise(q * .22 + vec2(t * .05, t * .02));
  float mid = noise(q * .7 + vec2(-t * .09, t * .06) * amp);
  float fine = noise(vec2(q.x * 2.3, q.y * 3.3) + vec2(t * .3, -t * .2) * amp + mid * 2.0);
  vec3 col = mix(uTop, uBot, clamp(vUV.y * .8 + vUV.x * .2, 0., 1.));
  col *= .9 + .2 * swell;                                     // 深浅水域
  col += (mid - .5) * .12 * (.5 + uEnv.x * .5);
  float crest = smoothstep(.66, .86, fine * .7 + mid * .3);    // 浪尖高光
  vec3 hl = mix(vec3(.45, .9, 1.), vec3(1.), uEnv.x);
  col += crest * hl * (.07 + .12 * uEnv.x) * (1. - uEnv.w * .4) * amp;
  float cl = smoothstep(.56, .74, noise(q * .035 + vec2(t * .012, -t * .004)));
  col *= 1. - .16 * cl * uEnv.x;                              // 云影
  for (int i = 0; i < 6; i++) {                               // 海岛周围的浅滩与浪花
    vec4 I = uIsl[i];
    if (I.w < .5) continue;
    vec2 d = q - I.xy;
    float ang = atan(d.y, d.x);
    float dist = length(d) * .7071;
    float r = I.z * (1. + .07 * sin(ang * 5. + I.x) + .05 * sin(ang * 9. - I.y));
    float sh = 1. - smoothstep(r * .9, r * 1.8, dist);
    col = mix(col, mix(col, vec3(.42, .95, .86), .6), sh * (.35 + .65 * uEnv.x));
    float foam = smoothstep(r * .98, r * 1.07, dist) * (1. - smoothstep(r * 1.10, r * 1.24 + .05 * sin(t * 1.4 + ang * 3.), dist));
    col += foam * (.3 + .3 * fine) * (.35 + .65 * uEnv.x);
  }
  vec2 asp = vec2(1., uRes.y / uRes.x);
  float g = 1. - clamp(distance(vUV * asp, uGlowPos * asp) / .55, 0., 1.);
  col += uGlow * g * g;
  if (uFx.y > 0.) {                                           // 日/月在海面上拉出的粼粼光带
    vec2 gp = vUV - uGlowPos;
    float band = exp(-pow(gp.x / (.045 + .14 * max(gp.y, 0.)), 2.)) * smoothstep(-.02, .18, gp.y) * (1. - smoothstep(.45, .85, gp.y));
    float sp = noise(q * vec2(5., 8.) + vec2(t * .8, -t * .5) * amp) * noise(q * vec2(2.3, 3.7) - vec2(t * .3, t * .45));
    col += uGlow * 1.5 * smoothstep(.34, .56, sp) * band * uFx.y;
  }
  if (uFx.z > 0.) {                                           // 荧光浮游生物：一片一片的海域里有明灭的小光点
    float patch = smoothstep(.5, .78, noise(q * .1 + vec2(t * .008, -t * .006)));
    vec2 pg = q * vec2(3., 4.5);
    vec2 pid = floor(pg);
    float ph = hash(pid);
    vec2 pc = fract(pg) - .5 - (vec2(hash(pid + 7.3), hash(pid + 3.1)) - .5) * .6;
    float tw = .5 + .5 * sin(t * (1. + ph * 2.) + ph * 40.);
    float pk = (1. - smoothstep(0., .17, length(pc))) * step(.7, ph) * tw * tw;
    col += vec3(.15, .85, 1.) * (pk * .6 + .04) * patch * uFx.z;
  }
  if (uFx.x > 0.) {                                           // 灯光倒影：往屏幕上方找灯光，随波浪左右晃
    float jit = hash(s);
    vec3 rf = vec3(0.);
    for (int i = 0; i < 12; i++) {
      float f = (float(i) + jit) / 12.;
      vec2 o = vec2((mid - .5 + (fine - .5) * .7) * (6. + 36. * f), -(4. + 200. * f)) * uZoom;
      rf += texture(uLight, vUV + o / uRes).rgb * (1. - f) * sqrt(1. - f);
    }
    col += rf * .5 * uFx.x * (.3 + 1.5 * smoothstep(.3, .7, fine));   // 被细浪打碎成一段一段
  }
  finalColor = vec4(col, 1.);
}`;

window.PX = {
  ok: false, app: null, cv: null, W: 0, H: 0, q: 1,
  cam: { x: 1, y: 1, zoom: 2, offX: 0, offY: 0, follow: true },
  T: 0, dl: 1, nightF: 0, dusk: 0, lift: 0,
  recs: new Map(),      // 烘焙好的贴图记录
  entRecs: new Map(),   // 按实体 id 的贴图记录
  labels: new Map(),
  parts: [], items: [], nItems: 0,

  // ------------------------------------------------------------ 初始化
  async init(cv) {
    if (!window.PIXI) return false;
    try {
      const app = new PIXI.Application();
      await app.init({
        canvas: cv, width: window.innerWidth, height: window.innerHeight,
        resolution: Math.min(window.devicePixelRatio || 1, 2) * PX.q, autoDensity: true,
        antialias: false, preference: 'webgl', backgroundColor: 0x0b1a3d, autoStart: false,
        powerPreference: 'high-performance',
        eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
      });
      if (!app.renderer.gl) throw new Error('需要 WebGL');
      PX.app = app; PX.cv = cv;
      PX.W = window.innerWidth; PX.H = window.innerHeight;
      PX.build();
      window.addEventListener('resize', PX.resize);
      PX.ok = true;
      return true;
    } catch (e) {
      PX.initError = String((e && e.stack) || e);
      console.warn('[海洋崛起] PixiJS 初始化失败，改用 Canvas2D：', e);
      return false;
    }
  },
  resize() {
    PX.W = window.innerWidth; PX.H = window.innerHeight;
    PX.app.renderer.resize(PX.W, PX.H, Math.min(window.devicePixelRatio || 1, 2) * PX.q);
    PX.layout();
  },
  // 美术素材中途读进来了：所有烘焙好的贴图作废
  artChanged() {
    C2.artChanged();
    for (const r of PX.recs.values()) PX.freeRec(r);
    PX.recs.clear();
    if (SP._tp) { for (const t in SP._tp) PX.freeRec(SP._tp[t]); SP._tp = null; }
    for (const r of PX.entRecs.values()) PX.freeRec(r);
    PX.entRecs.clear();
    PX.deckKey = null;
    if (PX.cloudSpr && A.clouds && PX._cloudSrc !== A.clouds) {   // 云：开局时是代码画的，换成素材
      const old = PX.clouds;
      C2.cloudSprites = PX._cloudSrc = A.clouds;
      PX.clouds = A.clouds.map(c => PX.tex(c));
      PX.cloudSpr.forEach((s, i) => { s.texture = PX.clouds[i % 4]; });
      for (const t of old) t.destroy(true);
    }
  },
  reset() {
    C2.reset();
    for (const r of PX.entRecs.values()) PX.freeRec(r);
    PX.entRecs.clear();
    for (const l of PX.labels.values()) l.c.destroy({ children: true });
    PX.labels.clear();
    PX.parts.length = 0;
    PX.deckKey = null;
  },
  P(wx, wy, z) {
    const c = PX.cam, k = c.zoom, dx = wx - c.x, dy = wy - c.y;
    return { x: PX.W / 2 + (dx - dy) * TW / 2 * k, y: PX.H / 2 + (dx + dy) * TH / 2 * k - (z || 0) * k };
  },
  S2W(sx, sy) {
    const c = PX.cam, k = c.zoom;
    const a = (sx - PX.W / 2) / (TW / 2 * k), b = (sy - PX.H / 2) / (TH / 2 * k);
    return { x: c.x + (a + b) / 2, y: c.y + (b - a) / 2 };
  },
  drawMinimap(cv) { C2.drawMinimap(cv); },

  // ------------------------------------------------------------ 场景结构
  pool(parent, blend, anchor) {
    const c = new PIXI.Container(); parent.addChild(c);
    return {
      c, list: [], n: 0, prev: 0,
      begin() { this.n = 0; },
      get() {
        let s = this.list[this.n];
        if (!s) { s = new PIXI.Sprite(PIXI.Texture.WHITE); if (blend) s.blendMode = blend; if (anchor) s.anchor.set(anchor); c.addChild(s); this.list.push(s); }
        this.n++; s.visible = true;
        return s;
      },
      end() { for (let i = this.n; i < this.prev; i++) this.list[i].visible = false; this.prev = this.n; },
    };
  },
  build() {
    // 世界层（水面、基地、物体、云）单独放一个容器：开着光影特效时它先画到离屏贴图再做后期（见 render_fx.js）
    const stage = PX.app.stage, mk = () => new PIXI.Container(), st = PX.world = mk();
    stage.addChild(st);
    // 水面：着色器先画到低分辨率纹理，再放大铺满屏幕
    const geo = PX.quadGeo = new PIXI.Geometry({ attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] }, indexBuffer: [0, 1, 2, 0, 2, 3] });
    PX.wU = {
      uRes: { value: new Float32Array([1, 1]), type: 'vec2<f32>' }, uCam: { value: new Float32Array(2), type: 'vec2<f32>' },
      uZoom: { value: 1, type: 'f32' }, uTime: { value: 0, type: 'f32' },
      uTop: { value: new Float32Array(3), type: 'vec3<f32>' }, uBot: { value: new Float32Array(3), type: 'vec3<f32>' },
      uEnv: { value: new Float32Array(4), type: 'vec4<f32>' }, uGlow: { value: new Float32Array(3), type: 'vec3<f32>' },
      uGlowPos: { value: new Float32Array(2), type: 'vec2<f32>' }, uIsl: { value: new Float32Array(24), type: 'vec4<f32>', size: 6 },
      uFx: { value: new Float32Array(4), type: 'vec4<f32>' },
    };
    PX.waterShader = PIXI.Shader.from({ gl: { vertex: WATER_VERT, fragment: WATER_FRAG }, resources: { waterU: PX.wU, uLight: PIXI.Texture.EMPTY.source } });
    PX.waterMesh = new PIXI.Mesh({ geometry: geo, shader: PX.waterShader });
    PX.waterSpr = new PIXI.Sprite(PIXI.Texture.WHITE);
    st.addChild(PX.waterSpr);

    PX.wLow = mk(); st.addChild(PX.wLow);            // 水面上、基地下：鱼群、投影、泡沫
    PX.launchL = mk(); st.addChild(PX.launchL);      // 升空时的星空，插在海面与基地之间
    PX.wHigh = mk(); st.addChild(PX.wHigh);          // 甲板、物体、特效
    PX.atmo = new PIXI.Sprite(PIXI.Texture.WHITE); st.addChild(PX.atmo);
    PX.rain = null; PX.rainL = mk(); st.addChild(PX.rainL);
    PX.flash = new PIXI.Sprite(PIXI.Texture.WHITE); PX.flash.visible = false; st.addChild(PX.flash);
    PX.wLight = mk(); st.addChild(PX.wLight);        // 灯光（叠加混合）
    PX.cloudL = mk(); st.addChild(PX.cloudL);
    PX.labelL = mk(); stage.addChild(PX.labelL);
    PX.uiG = new PIXI.Graphics(); stage.addChild(PX.uiG); // 屏幕坐标的血条、进度条

    PX.under = PX.pool(PX.wLow);
    PX.deckUnder = new PIXI.Sprite(PIXI.Texture.EMPTY); // 水下船体 + 压在海面上的暗影 + 贴身的一圈泡沫
    PX.wLow.addChild(PX.deckUnder);
    PX.deckFoam = [0, 1].map(() => new PIXI.Sprite(PIXI.Texture.EMPTY));   // 外面两圈泡沫，轮流亮起
    PX.wLow.addChild(...PX.deckFoam);
    PX.deckDay = new PIXI.Sprite(PIXI.Texture.EMPTY); PX.deckNight = new PIXI.Sprite(PIXI.Texture.EMPTY);
    PX.wHigh.addChild(PX.deckDay, PX.deckNight);
    PX.aoP = PX.pool(PX.wHigh);                                  // 建筑墙根的接触暗影（垫在所有物体下面）
    PX.ovG = new PIXI.Graphics(); PX.wHigh.addChild(PX.ovG);     // 扩建候选格、放置预览
    PX.rings = PX.pool(PX.wHigh, null, 0.5);
    PX.objs = PX.pool(PX.wHigh);
    PX.ghost = new PIXI.Sprite(PIXI.Texture.EMPTY); PX.ghost.visible = false; PX.wHigh.addChild(PX.ghost);
    PX.partP = PX.pool(PX.wHigh, null, 0.5);
    PX.fxP = PX.pool(PX.wHigh, null, 0.5);
    PX.fxG = new PIXI.Graphics(); PX.wHigh.addChild(PX.fxG);
    PX.badges = PX.pool(PX.wHigh, null, 0.5);
    PX.lights = PX.pool(PX.wLight, 'add', 0.5);
    PX.fxTexts = []; PX.fxTextL = mk(); stage.addChild(PX.fxTextL);

    PX.makeTextures();
    PX.stars = [];
    PX.layout();
    FX.init();
  },
  layout() {
    const W = PX.W, H = PX.H;
    PX.waterSpr.width = W; PX.waterSpr.height = H;
    PX.atmo.width = W; PX.atmo.height = H;
    PX.flash.width = W; PX.flash.height = H;
    PX.ovKey = null; PX.waterKey = null;
  },
  makeTextures() {
    const cvs = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return PX.tex(c); };
    PX.tGlow = cvs(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(0.35, 'rgba(255,255,255,0.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
    PX.tDot = cvs(32, 32, x => { x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 15, 0, 7); x.fill(); });
    PX.tSoft = cvs(64, 64, x => { const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.6, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
    PX.tRing = cvs(256, 128, x => { x.strokeStyle = '#fff'; x.lineWidth = 3; x.setLineDash([14, 10]); x.beginPath(); x.ellipse(128, 64, 122, 59, 0, 0, 7); x.stroke(); });
    PX.tRingSolid = cvs(128, 64, x => { x.strokeStyle = '#fff'; x.lineWidth = 2.5; x.beginPath(); x.ellipse(64, 32, 60, 29, 0, 0, 7); x.stroke(); });
    PX.tFish = cvs(16, 8, x => { x.fillStyle = '#fff'; x.beginPath(); x.ellipse(8, 4, 7, 2.8, 0, 0, 7); x.fill(); });
    PX.tPatch = cvs(128, 64, x => { const g = x.createRadialGradient(64, 32, 4, 64, 32, 64); g.addColorStop(0, 'rgba(10,50,80,0.4)'); g.addColorStop(1, 'rgba(10,50,80,0)'); x.fillStyle = g; x.save(); x.scale(1, 0.5); x.beginPath(); x.arc(64, 64, 64, 0, 7); x.restore(); x.fill(); });
    PX.tSub = cvs(80, 40, x => { x.fillStyle = 'rgba(15,30,45,0.6)'; x.beginPath(); x.ellipse(40, 24, 36, 12, 0, 0, 7); x.fill(); x.fillRect(34, 6, 12, 10); });
    PX.tRain = cvs(256, 256, x => { x.strokeStyle = 'rgba(205,225,255,0.55)'; x.lineWidth = 1; x.beginPath(); for (let i = 0; i < 46; i++) { const px = hash(i, 1) * 256, py = hash(i, 2) * 256; x.moveTo(px, py); x.lineTo(px - 6, py + 18); } x.stroke(); });
    PX.tStars = cvs(512, 512, x => { for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${0.25 + hash(i, 7) * 0.75})`; const r = 0.6 + hash(i, 3) * 1.4; x.fillRect(hash(i, 1) * 512, hash(i, 2) * 512, r, r * (1 + hash(i, 4) * 3)); } });
    PX.tBadge = {};
    for (const [n, t, c] of [['off', '⏸', null], ['nopath', '🚧', '#b8651f'], ['rest', '💤', 'rgba(50,60,110,0.85)'], ['staff', '👷', '#ff8f3d'], ['power', '⚡', '#ff3d6b'], ['warn', '⚠', '#d8a800'], ['order', '🎯', 'rgba(0,120,140,0.9)']]) {
      PX.tBadge[n] = PX.bake({ ix0: -11, iy0: -11, ix1: 11, iy1: 11 }, 2, () => { C2.ctx.scale(2, 2); const p = C2.P(0, 0, 0); C2.badge({ x: p.x / 2, y: p.y / 2 }, t, c); }, false).day;
    }
    // 小人
    PX.tPerson = {};
    for (const t of ['worker', 'soldier', 'scholar', 'scientist', 'hero', 'refugee']) PX.tPerson[t] = PX.bake({ ix0: -16, iy0: -30, ix1: 16, iy1: 8 }, 3, () => C2.figure(C2.P(0, 0, 0), t, 3), false);
    if (!C2.cloudSprites) C2.makeClouds();
    PX.clouds = C2.cloudSprites.map(c => PX.tex(c)); PX._cloudSrc = C2.cloudSprites;
    PX.cloudSpr = [];
    for (let i = 0; i < 6; i++) { const s = new PIXI.Sprite(PX.clouds[i % 4]); PX.cloudL.addChild(s); PX.cloudSpr.push(s); }
  },
  tex(cv) {
    if (cv instanceof HTMLImageElement) return PIXI.Texture.from(cv);
    // 小贴图生成多级渐远纹理（缩小时不闪烁）；大贴图不生成，避免上传卡顿
    try { return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: cv, autoGenerateMipmaps: cv.width <= 1024 && cv.height <= 1024, scaleMode: 'linear' }) }); }
    catch (e) { return PIXI.Texture.from(cv); }
  },
  // software = WebGL 实际由 CPU 模拟（没有显卡驱动）。这种环境下 Canvas2D 反而更快。
  glInfo() {
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, name: '' };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      return { ok: true, name, software: /Basic Render|SwiftShader|llvmpipe|Software|WARP/i.test(name) };
    } catch (e) { return { ok: false, name: '' }; }
  },
  // 是否通电（带迟滞，避免电量在 0 附近抖动时反复重烘焙甲板）
  isPowered() { return isPowered(); },
  // 图集里的一帧直接作为纹理（人物行走等逐帧动画用，不经过烘焙）
  frameTex(id) {
    let t = PX._ft[id];
    if (t !== undefined) return t;
    const f = A.fr[id];
    if (!f) return PX._ft[id] = null;
    if (!PX._pg[f[0]]) PX._pg[f[0]] = PIXI.Texture.from(A.pages[f[0]]).source;
    t = new PIXI.Texture({ source: PX._pg[f[0]], frame: new PIXI.Rectangle(f[1], f[2], f[3], f[4]) });
    t._f = f;
    return PX._ft[id] = t;
  },
  putFrame(id, ix, iy, k, a, flip) {
    const t = PX.frameTex(id);
    if (!t) return null;
    const f = t._f, q = (f[9] || 1) / A.S;
    const it = PX.item(t, ix + (flip ? f[7] - f[5] : f[5] - f[7]) * q, iy + (f[6] - f[8]) * q, q, a, k);
    it.flip = !!flip; // 左右镜像：从锚点往左画
    return it;
  },
  _ft: {}, _pg: [],

  // ------------------------------------------------------------ 烘焙：借用 Canvas2D 画师把物体画进离屏画布
  // into：画到这张现成的画布上（甲板补一小块时用），不另开新的
  bakeRaw(b, Z, night, fn, into) {
    const cv = into || document.createElement('canvas');
    if (!into) { cv.width = Math.max(2, Math.ceil((b.ix1 - b.ix0) * Z)); cv.height = Math.max(2, Math.ceil((b.iy1 - b.iy0) * Z)); }
    const base = G.s ? G.s.base : { x: 0, y: 0 }; // 启动时还没有存档状态
    const sv = { ctx: C2.ctx, W: C2.W, H: C2.H, cam: C2.cam, dl: C2.dl, nightF: C2.nightF, dusk: C2.dusk, T: C2.T, lights: C2.lights, bx: base.x, by: base.y, powered: C2.powered };
    C2.ctx = cv.getContext('2d'); C2.W = -2 * b.ix0 * Z; C2.H = -2 * b.iy0 * Z; C2.cam = { x: 0, y: 0, zoom: Z };
    C2.baking = true; C2.nightF = night ? 1 : 0; C2.dl = night ? 0 : 1; C2.dusk = 0; C2.T = 0; C2.lights = []; C2.smokes = []; C2._fx = null;
    C2.powered = PX.isPowered();
    base.x = 0; base.y = 0;
    let lights, smokes;
    try { fn(); } finally {
      lights = C2.lights; smokes = C2.smokes;
      base.x = sv.bx; base.y = sv.by;
      C2.ctx = sv.ctx; C2.W = sv.W; C2.H = sv.H; C2.cam = sv.cam; C2.dl = sv.dl; C2.nightF = sv.nightF; C2.dusk = sv.dusk; C2.T = sv.T; C2.lights = sv.lights; C2.powered = sv.powered;
      C2.baking = false; C2.smokes = []; C2._fx = null;
    }
    return { cv, lights, smokes };
  },
  // dn: 是否保留夜景贴图（窗户亮灯等）。灯光总是烘焙两遍，得到白天/夜晚两种亮度。
  // 裁掉贴图四周的透明留白：精灵越小，显卡要填的像素越少
  cropBox(cvs) {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (const cv of cvs) {
      const w = cv.width, h = cv.height;
      const d = new Uint32Array(cv.getContext('2d').getImageData(0, 0, w, h).data.buffer);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let l = 0; while (l < w && !(d[row + l] >>> 24)) l++;
        if (l === w) continue;
        let r = w - 1; while (!(d[row + r] >>> 24)) r--;
        if (l < x0) x0 = l; if (r > x1) x1 = r; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return null;
    return { x: Math.max(0, x0 - 2), y: Math.max(0, y0 - 2), w: Math.min(cvs[0].width, x1 + 3) - Math.max(0, x0 - 2), h: Math.min(cvs[0].height, y1 + 3) - Math.max(0, y0 - 2) };
  },
  bake(b, Z, fn, dn, noCrop) {
    const d = PX.bakeRaw(b, Z, false, fn), n = PX.bakeRaw(b, Z, true, fn);
    if (!noCrop && d.cv.width * d.cv.height < 3e6) {
      const c = PX.cropBox(dn ? [d.cv, n.cv] : [d.cv]);
      if (c && (c.w < d.cv.width - 8 || c.h < d.cv.height - 8)) {
        for (const o of dn ? [d, n] : [d]) {
          const nc = document.createElement('canvas'); nc.width = c.w; nc.height = c.h;
          nc.getContext('2d').drawImage(o.cv, -c.x, -c.y); o.cv = nc;
        }
        const k = 1 / Z;
        for (const o of [d, n]) { for (const l of o.lights) { l.x -= c.x; l.y -= c.y; } }
        for (const m of d.smokes) { m.x -= c.x; m.y -= c.y; }
        b = { ix0: b.ix0 + c.x * k, iy0: b.iy0 + c.y * k, ix1: b.ix0 + (c.x + c.w) * k, iy1: b.iy0 + (c.y + c.h) * k };
      }
    }
    const same = d.lights.length === n.lights.length;
    const src = same ? d.lights : n.lights;
    const lights = src.map((l, i) => ({
      x: l.x / Z + b.ix0, y: l.y / Z + b.iy0, r: l.r / Z, ry: (l.ry || l.r) / Z, c: hexInt(l.c),
      a0: same ? l.a : 0, a1: n.lights[i].a, fx: l.fx || n.lights[i].fx || null,
    })).filter(l => l.a0 > 0.02 || l.a1 > 0.02);
    return {
      day: PX.tex(d.cv), night: dn ? PX.tex(n.cv) : null, x0: b.ix0, y0: b.iy0, s: 1 / Z, w: b.ix1 - b.ix0, h: b.iy1 - b.iy0,
      lights, smokes: d.smokes.map(m => ({ x: m.x / Z + b.ix0, y: m.y / Z + b.iy0, scale: m.scale })),
    };
  },
  freeRec(r) { if (r.cuts) for (const t of r.cuts.values()) t.destroy(false); if (r.holo) r.holo.destroy(true); if (r.day) r.day.destroy(true); if (r.night) r.night.destroy(true); },
  // 施工动画用：从建筑贴图上切出第 a 行到第 b 行（逻辑像素）的一条，切过的存着。which：day / night / holo（全息虚影）
  cutTex(r, which, a, b) {
    const src = r[which], key = which[0] + a + ':' + b;
    if (!r.cuts) r.cuts = new Map();
    let t = r.cuts.get(key);
    if (!t) {
      const Z = 1 / r.s, sw = src.source.width, sh = src.source.height;
      const y0 = clamp(Math.round(a * Z), 0, sh - 1), y1 = clamp(Math.round(b * Z), y0 + 1, sh);
      r.cuts.set(key, t = new PIXI.Texture({ source: src.source, frame: new PIXI.Rectangle(0, y0, sw, y1 - y0) }));
    }
    return t;
  },
  rec(key, make) { let r = PX.recs.get(key); if (!r) PX.recs.set(key, r = make()); return r; },
  // st：第二部用了素材的建筑现在的状态（SP.bakeState），不同状态各烘焙一张
  buildingRec(type, rot, variant, st) {
    return PX.rec('b:' + type + ':' + (rot ? 1 : 0) + ':' + variant + (st === undefined ? '' : ':' + st), () => {
      const d = rdef(type, rot);
      const b = C2.bldBox(type, rot);
      const fb = { id: variant, type, rot: rot ? 1 : 0, x: 0, y: 0, on: true, eff: 1, staff: d.workers || 0 };
      SP._st = st === undefined ? null : st;
      try { return PX.bake(b, BAKE_Z, () => C2.drawBuilding(fb, 0, 0), true); } finally { SP._st = null; }
    });
  },
  propRec(kind, v) {
    return PX.rec('p:' + kind + ':' + v, () => PX.bake({ ix0: -22, ix1: 22, iy0: -34, iy1: 14 }, BAKE_Z,
      () => C2.drawProp({ x: -0.3, y: -0.3, ex: false, ey: false, h: 0.5, h2: (v + 0.5) / 4, prop: kind, k: '' }, 0, 0), false));
  },
  debrisRec(sub, v) {
    return PX.rec('d:' + sub + v, () => PX.bake({ ix0: -30, ix1: 30, iy0: -24, iy1: 18 }, BAKE_Z, () => C2.drawDebris({ id: v, sub, seed: 0, x: 0, y: 0 }, C2.P(0, 0, 0), 0, BAKE_Z), false));
  },
  survivorRec() {
    return PX.rec('survivor', () => PX.bake({ ix0: -30, ix1: 30, iy0: -36, iy1: 18 }, BAKE_Z, () => {
      const ctx = C2.ctx, k = BAKE_Z, p = C2.P(0, 0, 0);
      if (A.ready && C2.artSurvivor({ x: 0, y: 0 }, p, 0, k, true)) return;
      ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 16 * k, 7 * k, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8a6a4a'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 12 * k, 6 * k, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x - 10 * k, p.y); ctx.lineTo(p.x + 10 * k, p.y); ctx.stroke();
      C2.figure(p, 'refugee', k);
      ctx.strokeStyle = '#f1d2b0'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(p.x + 2 * k, p.y - 9 * k); ctx.lineTo(p.x + 8 * k, p.y - 19 * k); ctx.stroke();
    }, false));
  },
  dirOf(a) { return ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16; },
  npcShipRec(sub, dir) {
    return PX.rec('ns:' + sub + ':' + dir, () => {
      const a = dir * Math.PI / 8;
      const fe = { id: 0, kind: 'ship', sub, x: 0, y: 0, vx: Math.cos(a), vy: Math.sin(a), seed: 0, lvl: 1, data: { people: 3 } };
      return PX.bake({ ix0: -110, ix1: 110, iy0: -100, iy1: 60 }, BAKE_Z, () => C2.drawNpcShip(fe, 0, BAKE_Z, 0), false);
    });
  },
  subRec(dir, lvl) {
    return PX.rec('sub:' + dir + ':' + lvl, () => PX.bake({ ix0: -80, ix1: 80, iy0: -70, iy1: 60 }, BAKE_Z, () => C2.artShip('mine', 0, 0, dir * Math.PI / 8, 0, { scale: C2.mineScale(lvl) }), false));
  },
  fleetRec(type, dir, lvl) {
    return PX.rec('fs:' + type + ':' + dir + ':' + lvl, () => {
      const fs = { id: 0, type, x: 0, y: 0, dir: dir * Math.PI / 8, lvl, crewed: true, charge: 0, state: 'out' };
      return PX.bake({ ix0: -80, ix1: 80, iy0: -80, iy1: 48 }, BAKE_Z, () => C2.drawShip(fs, 0), false);
    });
  },
  // 按实体缓存（海岛、非玩家基地各不相同）；状态变化时重新烘焙
  entityRec(e) {
    const key = e.kind === 'island' ? (e.data.depleted ? 1 : 0) + ':' + (e.data.studied ? 1 : 0) + ':' + (e.guard ? 1 : 0) : e.sub;
    let r = PX.entRecs.get(e.id);
    if (r && r.key === key) { r.used = G.frame; return r; }
    if (r) PX.freeRec(r);
    const fe = Object.assign({}, e, { x: 0, y: 0 });
    if (e.kind === 'island') {
      const rr = e.r * 1.3, sa = P2() && A.sp ? e.r / 4 : 0;   // 第二部的天体素材：画布 560×420，按半径缩放
      r = PX.bake(sa ? { ix0: -290 * sa, ix1: 290 * sa, iy0: -285 * sa, iy1: 190 * sa } : { ix0: -(rr * 45.3 + 30), ix1: rr * 45.3 + 30, iy0: -(rr * 22.7 + 110), iy1: rr * 22.7 + 30 }, 1.5, () => C2.drawIsland(fe, 0, 1.5, true), false);
    } else {
      let a0 = 0, a1 = 0, b0 = 0, b1 = 0;
      for (const t of e.data.layout) { a0 = Math.min(a0, t[0] - t[1]); a1 = Math.max(a1, t[0] - t[1]); b0 = Math.min(b0, t[0] + t[1]); b1 = Math.max(b1, t[0] + t[1]); }
      r = PX.bake({ ix0: a0 * 32 - 60, ix1: a1 * 32 + 60, iy0: b0 * 16 - 130, iy1: b1 * 16 + 48 }, BAKE_Z, () => C2.drawNpcBase(fe, 0, BAKE_Z), true);
    }
    r.key = key; r.used = G.frame;
    PX.entRecs.set(e.id, r);
    return r;
  },
  // 甲板：整块基地地板烘焙成两张贴图（白天/夜晚），外加投影与泡沫的蒙版
  bakeDeck() {
    const powered = PX.isPowered(), key = G.tileVer + ':' + powered;
    if (PX.deckKey === key) { if (PX.deckLate) PX.deckSettle(); return; }
    const bb = baseBounds(), now = C2.deckSnap(false), St = PX.deckSt;
    const b = { ix0: (bb.x0 - bb.y1) * 32 - 20, ix1: (bb.x1 - bb.y0) * 32 + 20, iy0: (bb.x0 + bb.y0) * 16 - 8, iy1: (bb.x1 + bb.y1) * 16 + 30 };
    const Z = Math.min(BAKE_Z, 4096 / (b.ix1 - b.ix0), 4096 / (b.iy1 - b.iy0));
    const diff = PX.deckKey && St && St.powered === powered && St.Z === Z && C2.deckDiff(St.snap, now);
    PX.deckKey = key;
    if (diff) {   // 只变了几格：补那一小块，先用小贴图盖上去；整张贴图和水线等停手以后再更新
      St.snap = now;
      if (diff.length) PX.deckPatch(diff, b, Z);
      return;
    }
    PX.dropPatches(); PX.deckLate = PX.deckDay._o = PX.deckNight._o = null;
    if (PX.deckRec) { PX.freeRec(PX.deckRec); for (const t of PX.deckUnderTex) t.destroy(true); }
    PX.deckRec = PX.bake(b, Z, () => C2.drawTiles(0, 0), true, true);
    PX.deckSt = { powered, Z, snap: now, box: b, day: PX.deckRec.day.source.resource, night: PX.deckRec.night.source.resource };
    PX.deckDay.texture = PX.deckRec.day; PX.deckNight.texture = PX.deckRec.night;
    for (const s of [PX.deckDay, PX.deckNight]) s.scale.set(PX.deckRec.s);
    PX.deckUnderTex = null;
    const ul = C2.underLayers();
    C2._ul = null;   // 画布交给下面的贴图了，贴图销毁时一并释放
    PX.setUnder(ul);
  },
  // 水线：水下船体、海面暗影和泡沫（画布由 render_deck.js 生成）
  setUnder(ul) {
    if (PX.deckUnderTex) for (const t of PX.deckUnderTex) t.destroy(true);
    PX.deckUnderTex = [ul.hull, ...ul.foam].map(c => PX.tex(c));
    PX.deckM = { x0: ul.box.ix0, y0: ul.box.iy0, sx: ul.w / ul.hull.width, sy: ul.h / ul.hull.height };
    [PX.deckUnder, ...PX.deckFoam].forEach((s, i) => { s.texture = PX.deckUnderTex[i]; s.scale.set(PX.deckM.sx, PX.deckM.sy); });
  },
  deckPatches: [], deckLate: null, deckSt: null,
  deckPatch(diff, want, Z) {
    const St = PX.deckSt, g = C2.deckGrow(St.day, St.box, want, Z), h = C2.deckGrow(St.night, St.box, want, Z);
    St.day = g.cv; St.night = h.cv; St.box = g.box;
    if (!PX.deckPL) { PX.deckPL = new PIXI.Container(); PX.wHigh.addChildAt(PX.deckPL, PX.wHigh.getChildIndex(PX.deckNight) + 1); }
    for (const c of diff) {
      const part = (cv, night) => {
        let r = null;
        PX.bakeRaw(St.box, Z, night, () => { r = C2.deckRegion(St.box, Z, c, () => C2.drawTiles(0, 0)); }, cv);
        if (!r) return null;
        const n = document.createElement('canvas'); n.width = r[2]; n.height = r[3];
        n.getContext('2d').drawImage(cv, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
        const s = new PIXI.Sprite(PX.tex(n)); s.scale.set(1 / Z); s._o = [St.box.ix0 + r[0] / Z, St.box.iy0 + r[1] / Z]; s._n = night;
        return s;
      };
      const d = part(St.day, false), n = part(St.night, true);
      if (d) { PX.deckPL.addChild(d, n); PX.deckPatches.push(d, n); }
    }
    PX.deckLate = { at: performance.now(), step: 0, job: null };
    if (diff.removed || PX.deckPatches.length > 200) PX.deckLate.at = -1e9;   // 拿掉地块时小贴图盖不住旧的，马上换整张
  },
  dropPatches() { for (const s of PX.deckPatches) s.destroy({ texture: true, textureSource: true }); PX.deckPatches.length = 0; },
  // 停手以后收尾，每帧做一步：换白天、夜晚两张大贴图，再重做水线
  deckSettle() {
    const L = PX.deckLate, St = PX.deckSt, R0 = PX.deckRec;
    if (performance.now() - L.at < (G.mode === 'expand' && !L.step ? 2500 : 500)) return;   // 还在铺的话多等一会儿，免得每铺一块收一次尾
    if (L.step < 2) {
      const which = L.step ? 'night' : 'day', sp = L.step ? PX.deckNight : PX.deckDay, cv = St[which];
      if (R0[which].source.resource === cv) R0[which].source.update();
      else { const t = PX.tex(cv), o = R0[which]; sp.texture = R0[which] = t; o.destroy(true); }
      sp._o = [St.box.ix0, St.box.iy0];
      if (L.step++) { R0.x0 = St.box.ix0; R0.y0 = St.box.iy0; PX.deckDay._o = PX.deckNight._o = null; PX.dropPatches(); }
      return;
    }
    if (!L.job) L.job = C2.underSteps();
    const r = L.job.next();
    if (r.done) { PX.setUnder(r.value); PX.deckLate = null; }
  },

  // ------------------------------------------------------------ 每帧绘制
  item(tex, x, y, s, a, k) {
    let it = PX.items[PX.nItems];
    if (!it) PX.items[PX.nItems] = it = {};
    PX.nItems++;
    it.tex = tex; it.x = x; it.y = y; it.s = s; it.a = a; it.k = k; it.tint = 0xffffff; it.rot = 0; it.ax = 0; it.ay = 0; it.flip = false; it.nrm = null;
    return it;
  },
  addLight(x, y, r, ry, c, a) {
    if (a < 0.02) return;
    const v = PX.vis;
    if (x + r < v.x0 || x - r > v.x1 || y + ry < v.y0 || y - ry > v.y1) return;
    const s = PX.lights.get();
    s.texture = PX.tGlow; s.position.set(x, y); s.scale.set(r / 32, ry / 32); s.tint = c; s.alpha = a > 1 ? 1 : a;
  },
  recLights(r, x, y, mul) {
    const nf = PX.nightF, T = PX.T;
    for (const l of r.lights) {
      let a = l.a0 + (l.a1 - l.a0) * nf;
      if (l.fx) {
        const sn = Math.sin(T * l.fx.spd + l.fx.ph);
        a *= l.fx.m === 0 ? (sn > 0 ? 1 : l.fx.k) : l.fx.k + (1 - l.fx.k) * (0.5 + 0.5 * sn);
      }
      PX.addLight(x + l.x, y + l.y, l.r, l.ry, l.c, a * mul);
    }
  },
  // 新建筑图的运行动画（js/bld_fx.js）在 PixiJS 下的画法。坐标相对建筑原点、逻辑像素；光都画在灯光层
  _bio: {
    p: null, k: 1,
    light(x, y, r, c, a, ry) { const p = PX._bio.p; if (r * PX._bio.k < 2.2) return;   // 缩得很小时，芝麻大的灯不画
      PX.addLight(p.x + x, p.y + y, r * 2, (ry || r) * 2, BFX.hex(c), a); },
    puff(x, y, size, rise, life) { if (PX.parts.length < 420) { const p = PX._bio.p; PX.parts.push({ x: p.x + x, y: p.y + y, vx: G.s.world.wind * 5, vy: -rise, life, max: life, size, c: 0xf5f5fa, type: 0 }); } },
    spark(x, y, c, vx, vy, life) { if (PX.parts.length < 440) { const p = PX._bio.p; PX.parts.push({ x: p.x + x, y: p.y + y, vx, vy, life, max: life, size: 1.3, c: BFX.hex(c), type: 4 }); } },
    ring(x, y, rx, a, c) { const p = PX._bio.p; PX.fxG.ellipse(p.x + x, p.y + y, rx, rx * 0.5).stroke({ color: BFX.hex(c), width: 1, alpha: Math.min(1, a) }); },
  },
  bfx(b, d, m, p, T, dt, active, dk, k) {
    const st = BFX.state(b, d, active, G.moving, PX.isPowered(), !!G.s.battle, PX.nightF);
    if (m.glow) {   // 图里自己会发光的部位：开着就呼吸（加色，贴在灯光层），关了盖上熄灭层
      const g = BFX.glow(m, b, st, T);
      if (g < 0) PX.putFrame(m.dim, p.x, p.y, dk + 0.0003, 0.9);
      else if (g > 0.02) {
        const t = PX.frameTex(m.glow);
        if (t) { const f = t._f, q = (f[9] || 1) / A.S, sp = PX.lights.get(); sp.texture = t; sp.position.set(p.x + (f[5] - f[7] + f[3] / 2) * q, p.y + (f[6] - f[8] + f[4] / 2) * q); sp.scale.set(q); sp.tint = 0xffffff; sp.alpha = Math.min(1, g); }
      }
    }
    if (k < 0.45 || !m.fx.length) return;
    PX._bio.p = p; PX._bio.k = k;
    BFX.run(b, m, st, PX._bio, T, dt);
  },
  putRec(r, x, y, k, a) {
    const nf = PX.nightF;
    let it = null;
    if (!r.night || nf < 0.98) { it = PX.item(r.day, x + r.x0, y + r.y0, r.s, a, k); }
    if (r.night && nf > 0.02) { const n = PX.item(r.night, x + r.x0, y + r.y0, r.s, a * (it ? nf : 1), k + 0.0001); if (!it) it = n; else it.pair = n; }
    return it;
  },

  draw(now) {
    const s = G.s, app = PX.app;
    if (!s || !app) return;
    const c = PX.cam, bc = baseCenter();
    if (c.follow) { c.x += (bc.x + c.offX - c.x) * 0.15; c.y += (bc.y + c.offY - c.y) * 0.15; }
    const k = c.zoom, W = PX.W, H = PX.H;
    const T = PX.T = now / 1000;
    const dl = PX.dl = daylight(s.t);
    const nightF = PX.nightF = clamp((0.62 - dl) / 0.45, 0, 1);
    PX.dusk = Math.max(0, 1 - Math.abs(dl - 0.42) / 0.24);
    C2.nightF = nightF; C2.dl = dl; C2.T = T; C2.cam.zoom = k;
    const dt = G.paused ? 0 : (G.frameDt || 0.016);
    const launch = G.launchT || 0;
    const la = clamp((launch - 1.2) / 4, 0, 1);                       // 星空淡入
    const lift = PX.lift = launch > 0 ? 150 * (1 - Math.exp(-launch * 0.5)) + Math.sin(T * 0.8) * 8 * la : 0;
    const bob = Math.sin(T * 1.2) * 1.2;
    const bz = bob + lift;
    const bx = s.base.x, by = s.base.y;
    const p2 = P2();   // 第二部：海面换成太空。光影特效里的云影、雾、光束在 FX.update 里关掉，只留泛光和投影

    // 镜头 = 世界容器的变换
    const camI = ISO(c.x, c.y);
    for (const w of [PX.wLow, PX.wHigh, PX.wLight]) { w.scale.set(k); w.position.set(W / 2 - camI.x * k, H / 2 - camI.y * k); }
    const vis = PX.vis = { x0: camI.x - W / 2 / k - 40, x1: camI.x + W / 2 / k + 40, y0: camI.y - H / 2 / k - 40, y1: camI.y + H / 2 / k + 60 };
    const seen = (x, y, w, h) => !(x > vis.x1 || x + w < vis.x0 || y > vis.y1 || y + h < vis.y0);

    PX.lights.begin(); PX.under.begin(); PX.rings.begin(); PX.partP.begin(); PX.fxP.begin(); PX.badges.begin();
    PX.nItems = 0;
    PX.fxG.clear(); PX.uiG.clear();
    const eAlpha = 1 - la; // 升空时海上的东西渐隐

    if (FX.live) FX.update(dl);   // 光影特效：这一帧的环境参数、太阳方向（下面摆建筑时要用）
    if (p2) { if (FX.live) PX.drawWater(T, dl, 1); PX.waterSpr.visible = false; SP.pxSpace(T); }   // 光影特效的合成要一张水面贴图垫底（太空里是空的），所以贴图还得建出来
    else { if (SP.pxL) SP.pxL.visible = false; PX.drawWater(T, dl, la); }

    // ---- 水面层：鱼群、采矿潜艇、基地投影与泡沫
    if (eAlpha > 0.02) {
      for (const e of s.world.entities) {
        if (e.kind !== 'school') continue;
        const p = ISO(e.x, e.y, -2);
        const rw = e.r * 45;
        if (!seen(p.x - rw, p.y - rw / 2, rw * 2, rw)) continue;
        if (p2) { SP.pxSchool(e, T, k, eAlpha); continue; }   // 冰晶云
        let sp = PX.under.get(); sp.texture = PX.tPatch; sp.anchor.set(0.5); sp.position.set(p.x, p.y); sp.scale.set(rw / 64, rw / 64); sp.alpha = 0.8 * eAlpha; sp.tint = 0xffffff; sp.rotation = 0;
        const n = k < 0.6 ? 9 : 18;
        for (let i = 0; i < n; i++) {
          const a = T * (0.6 + hash(i, e.id) * 0.5) + i * 0.7, rr = e.r * (0.3 + hash(e.id, i) * 0.6);
          const q = ISO(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, -2);
          sp = PX.under.get(); sp.texture = PX.tFish; sp.anchor.set(0.5); sp.position.set(q.x, q.y); sp.scale.set(0.42); sp.alpha = 0.8 * eAlpha; sp.tint = 0xe6f6ff;
          sp.rotation = Math.atan2((Math.cos(a) - Math.sin(a)) * 0.5, -(Math.sin(a) + Math.cos(a)));
        }
        const jt = (T * 0.5 + e.seed) % 3;
        if (jt < 0.6) {
          const ja = hash(Math.floor(T * 0.5 + e.seed), e.id) * 6.28;
          const q = ISO(e.x + Math.cos(ja) * e.r * 0.5, e.y + Math.sin(ja) * e.r * 0.5, Math.sin(jt / 0.6 * Math.PI) * 14);
          sp = PX.under.get(); sp.texture = PX.tFish; sp.anchor.set(0.5); sp.position.set(q.x, q.y); sp.scale.set(0.6); sp.alpha = eAlpha; sp.tint = 0xffffff; sp.rotation = -1 + jt / 0.6 * 2;
        }
        PX.addLight(p.x, p.y, e.r * 20, e.r * 10, 0x4ff0ff, 0.25 * nightF * eAlpha);
      }
      for (const sh of s.fleet) {
        if (sh.type !== 'mine') continue;
        const p = ISO(sh.x, sh.y, -3);
        const sp = PX.under.get(); sp.tint = 0xffffff;
        if (A.ready && A.zs) {   // 新图：烘焙好的潜艇，半透明压在水下
          const r = PX.subRec(PX.dirOf(sh.dir || 0), sh.lvl || 0);
          sp.texture = r.day; sp.anchor.set(0); sp.rotation = 0; sp.position.set(p.x + r.x0, p.y + r.y0); sp.scale.set(r.s); sp.alpha = 0.72 * eAlpha;
        } else {
          sp.texture = PX.tSub; sp.anchor.set(0.5); sp.position.set(p.x, p.y); sp.scale.set(0.5); sp.alpha = eAlpha;
          sp.rotation = Math.atan2(Math.sin(sh.dir || 0) * 0.5, Math.cos(sh.dir || 0));
        }
        PX.addLight(p.x, p.y, 13, 13, 0xffd23f, (0.4 + 0.3 * Math.sin(T * 3 + sh.id)) * eAlpha);
        if (dt && Math.random() < 0.1) PX.parts.push({ x: p.x + rand(-10, 10), y: p.y + rand(-5, 5), vx: 0, vy: -6, life: 1, max: 1, size: 2, c: 0xdcfaff, type: 1 });
      }
    }
    FX.wake(bx, by, dt, FX.live && nightF > 0.3 && G.moving && lift < 2);
    PX.under.end();

    // ---- 甲板
    PX.bakeDeck();
    const bo = ISO(bx, by);
    const dr = PX.deckRec, dm = PX.deckM;
    for (const s of [PX.deckDay, PX.deckNight]) s.position.set(bo.x + (s._o ? s._o[0] : dr.x0), bo.y + (s._o ? s._o[1] : dr.y0) - bz);
    PX.deckDay.visible = nightF < 0.98;
    for (const s of PX.deckPatches) { s.position.set(bo.x + s._o[0], bo.y + s._o[1] - bz); s.visible = s._n ? nightF > 0.02 : nightF < 0.98; s.alpha = s._n && nightF < 0.98 ? nightF : 1; }
    PX.deckNight.alpha = PX.deckDay.visible ? nightF : 1; PX.deckNight.visible = nightF > 0.02;
    PX.deckUnder.position.set(bo.x + dm.x0, bo.y + dm.y0);
    PX.deckUnder.alpha = clamp(1 - lift / 60, 0, 1);
    PX.deckUnder.visible = PX.deckUnder.alpha > 0.02 && !p2;   // 太空里没有水线
    PX.deckFoam.forEach((sp, j) => { sp.position.set(bo.x + dm.x0, bo.y + dm.y0); sp.alpha = C2.foamAlpha(T, j + 1); sp.visible = lift < 2 && !p2; });
    // 夜晚灯火倒影
    if (nightF > 0.05 && lift < 2 && !p2) {
      const powered = PX.isPowered();
      for (const q of tileList()) {
        if (!(q.ey || q.ex) || q.h > 0.55) continue;
        const p = q.ey ? ISO(bx + q.x + 0.5, by + q.y + 1) : ISO(bx + q.x + 1, by + q.y + 0.5);
        const wob = 1 + 0.15 * Math.sin(T * 3 + q.x + q.y * 2);
        PX.addLight(p.x, p.y + 26, 9, 30 * wob, powered && !isWood(q.t) ? hexInt(NEONS[Math.floor(q.h * 40) % 3]) : 0xffb860, 0.34 * nightF * wob);
      }
    }

    // ---- 建筑
    C2.updateWalkers();
    const hero = C2.heroPos(), DK = Depth.frame(hero);   // 先后顺序见 depth.js
    PX.aoP.begin(); C2._aoBudget = 2;
    const hov = (G.mode === 'demolish' || G.mode === 'movepick') && G.hover ? G.hover.b : 0;
    const hovTint = G.mode === 'movepick' ? 0x80f4ff : 0xff6680;
    for (const b of s.base.buildings) {
      const d = bdef(b);
      const r = PX.buildingRec(b.type, b.rot, b.id % 3, p2 && A.sp ? SP.bakeState(b, d) : undefined);
      const p = ISO(bx + b.x, by + b.y, bz);
      if (!seen(p.x + r.x0, p.y + r.y0, r.w, r.h)) continue;
      const ao = k > 0.45 ? C2.contactRec(b) : null;   // 墙根的接触暗影
      if (ao) { const sp = PX.aoP.get(); sp.texture = ao.tex || (ao.tex = PX.tex(ao.cv)); sp.position.set(p.x + ao.x0, p.y + ao.y0); sp.scale.set(1); sp.alpha = b.build > 0 ? 0.4 : 1; sp.tint = 0xffffff; }
      if (b.build > 0) { // 施工中：成品自下而上显形（做法和说明见 render.js 的 drawConstruct）
        const prog = clamp(1 - b.build / (b.bt || 1), 0, 1), dk = DK(b);
        const rough = d.cat === 'survive', live = !!dt && !b.nopath;
        const cvd = r.day.source && r.day.source.resource;
        const info = r.ci || (r.ci = cvd instanceof HTMLCanvasElement ? C2.spanInfo(cvd, 1 / r.s) : { top: 0, bot: Math.floor(r.h), L: [0], R: [r.w], h: r.h });
        const ln = C2.consLine(info, prog), ngt = r.night && nightF > 0.5 ? 'night' : 'day';
        if (!rough && !r.holo && cvd instanceof HTMLCanvasElement) r.holo = PX.tex(C2.holoCanvas(cvd, 1 / r.s));
        const cut = clamp(Math.round(ln.cut / 2) * 2, 0, Math.floor(info.h));   // 两个逻辑像素一档，切出来的贴图才存得住
        if (cut > info.top) {   // 还没建到的上半截：虚影
          const holo = !rough && r.holo;
          const g = PX.item(PX.cutTex(r, holo ? 'holo' : ngt, 0, cut), p.x + r.x0, p.y + r.y0, r.s, holo ? 0.34 + 0.08 * Math.sin(T * 5 + b.id) : 0.16, dk);
          if (hov === b.id) g.tint = hovTint;
        }
        if (cut < info.bot) {
          const it = PX.item(PX.cutTex(r, ngt, cut, Math.floor(info.h)), p.x + r.x0, p.y + r.y0 + cut, r.s, 1, dk + 0.0001);
          if (hov === b.id) it.tint = hovTint;
        }
        if (rough && A.ready) {   // 废土做法：每格一圈木脚手架
          const fid = 'bld_construct_0' + Math.min(3, Math.floor(prog * 4));
          for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) { const q = ISO(bx + b.x + i, by + b.y + j, bz); PX.putFrame(fid, q.x, q.y, dk + 0.002 + (i + j) * 0.0001, 1); }
        }
        // 占地朝前的两条边：黄黑相间的警示边（后面两条被建筑挡着）
        const hz = (b.nopath ? 0 : T * 5) % 10, ya = 0.72 + 0.25 * Math.sin(T * 3);
        for (const [x0, y0, x1, y1, len] of [[0, d.h, d.w, d.h, d.w], [d.w, d.h, d.w, 0, d.h]]) {
          const n = len * 7;
          for (let i = 0; i < n; i++) {
            const u0 = i / n, u1 = (i + 1) / n;
            const a0 = ISO(bx + b.x + x0 + (x1 - x0) * u0, by + b.y + y0 + (y1 - y0) * u0, bz), a1 = ISO(bx + b.x + x0 + (x1 - x0) * u1, by + b.y + y0 + (y1 - y0) * u1, bz);
            const yel = (Math.floor(i + hz / 5) & 1) === 0;
            PX.fxG.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).stroke({ color: yel ? 0xffd23f : 0x12141a, width: 2.2, alpha: yel ? ya : 0.85 });
          }
        }
        if (ln.l >= 0 && prog < 1) {   // 施工线：一道亮线，两个焊点沿线来回走
          const xl = p.x + r.x0 + ln.l, xr = p.x + r.x0 + ln.r, yl = p.y + r.y0 + cut;
          if (!rough) {
            PX.fxG.moveTo(xl, yl).lineTo(xr, yl).stroke({ color: 0xc8faff, width: 1.4, alpha: 0.92 });
            PX.addLight((xl + xr) / 2, yl, (xr - xl) * 0.55, 7, 0x39e6ff, 0.45);
          }
          if (live) for (let n = 0; n < (rough ? 1 : 2); n++) {
            const u = 0.5 + 0.5 * Math.sin(T * (1.1 + n * 0.7) + b.id * 1.9 + n * 2.4), hx = xl + (xr - xl) * u, fl = Math.random();
            PX.addLight(hx, yl, 9 + 7 * fl, 9 + 7 * fl, rough ? 0xffb060 : 0xdff2ff, 0.5 + 0.5 * fl);
            if (fl < 0.4 && PX.parts.length < 440) { const life = 0.4 + Math.random() * 0.4; PX.parts.push({ x: hx, y: yl, vx: rand(-26, 26), vy: rand(-42, -8), life, max: life, size: 1.3, c: rough ? 0xffb060 : 0xffe9a0, type: 4 }); }
          }
        }
        if (live && prog < 0.15 && Math.random() < 0.15 && PX.parts.length < 420) {   // 刚开工：地基处扬尘
          const q = ISO(bx + b.x + Math.random() * d.w, by + b.y + Math.random() * d.h, bz + 2);
          PX.parts.push({ x: q.x, y: q.y, vx: s.world.wind * 3, vy: -(6 + Math.random() * 6), life: 1.6, max: 1.6, size: 3 + Math.random() * 3, c: 0xf5f5fa, type: 0 });
        }
        const q = PX.P(bx + b.x + d.w / 2, by + b.y + d.h / 2, bz + d.ht * 0.6 + 26);
        PX.uiG.rect(q.x - 15, q.y, 30, 5).fill({ color: 0x000000, alpha: 0.55 }).rect(q.x - 14, q.y + 1, 28 * prog, 3).fill({ color: 0xffd23f });
        if (b.nopath && k > 0.5) { const c = ISO(bx + b.x + d.w / 2, by + b.y + d.h / 2, bz + d.ht * 0.6 + 40); const sp = PX.badges.get(); sp.texture = PX.tBadge.nopath; sp.position.set(c.x, c.y); sp.scale.set(0.5 / k); sp.alpha = 1; sp.tint = 0xffffff; }
        continue;
      }
      const it = PX.putRec(r, p.x, p.y, DK(b), 1);
      if (FX.live) { const inf = FX.info(r, d); if (inf) it.nrm = inf.nrm; }   // 朝向图：按朝向受光用
      if (hov === b.id) { it.tint = hovTint; if (it.pair) it.pair.tint = hovTint; }
      const active = (b.eff || 0) > 0.01 || (!d.workers && !d.in && !d.idle);
      PX.recLights(r, p.x, p.y, active ? 1 : 0.35);
      if (dt && active && PX.parts.length < 420) for (const m of r.smokes) {
        if (Math.random() < 0.08 * m.scale) PX.parts.push({ x: p.x + m.x, y: p.y + m.y, vx: s.world.wind * 5, vy: -(18 + Math.random() * 10), life: 4, max: 4, size: 4 * m.scale + 2, c: 0xf5f5fa, type: 0 });
      }
      if (FX.live && dt) FX.buildingFx(d, r, p, active);
      if (A.z && !d.sp) { const m = C2.bldMeta(b, d); if (m && m.z) PX.bfx(b, d, m, p, T, dt, active, DK(b), k); }   // 新图：运行动画
      if (dt && d.thrust && G.moving && G.heading && b.on && Math.random() < 0.3) {
        const q = ISO(bx + b.x + 0.5 - G.heading.x * 0.8, by + b.y + 0.5 - G.heading.y * 0.8);
        PX.parts.push({ x: q.x, y: q.y, vx: rand(-6, 6), vy: rand(-3, 3), life: 1.4, max: 1.4, size: 3, c: 0xffffff, type: 2 });
      }
      if (b.type === 'drone') PX.padDrones(b, bz, DK(b), T, dt, k);
      // 状态徽标
      if (d.lv && b.lvl > 1) { const q = ISO(bx + b.x + d.w, by + b.y + d.h, bz); for (let i = 0; i < b.lvl; i++) { const x = q.x + (i - (b.lvl - 1) / 2) * 7; PX.fxG.circle(x, q.y - 7, 2.2).fill({ color: 0xffd23f }); PX.addLight(x, q.y - 7, 6, 6, 0xffd23f, 0.7); } }   // 升过级：前角上几颗金灯
      const bn = !b.on ? 'off' : b.nopath ? 'nopath' : b.resting ? 'rest' : d.workers && b.staff < d.workers ? 'staff' : b.unpowered ? 'power' : (b.starved && (d.in || d.out)) ? 'warn' : null;
      if (bn && k > 0.5) {
        const q = ISO(bx + b.x + d.w / 2, by + b.y + d.h / 2, bz + d.ht + 18);
        const sp = PX.badges.get(); sp.texture = PX.tBadge[bn]; sp.position.set(q.x, q.y); sp.scale.set(0.5 / k); sp.alpha = 1; sp.tint = 0xffffff;
      }
    }
    PX.aoP.end();
    // ---- 甲板小物件
    if (k > 0.6) for (const q of tileList()) {
      if (!q.prop || G.occ.has(q.k) || q.k === C2._heroSpot) continue;
      const r = PX.propRec(q.prop, Math.floor(q.h2 * 4));
      const p = ISO(bx + q.x + (q.ex ? 0.72 : 0.3), by + q.y + (q.ey ? 0.72 : 0.3), bz);
      if (!seen(p.x + r.x0, p.y + r.y0, r.w, r.h)) continue;
      PX.putRec(r, p.x, p.y, DK(q), 1);
      PX.recLights(r, p.x, p.y, q.prop === 'neon' && !PX.isPowered() ? 0 : 1);
    }
    // ---- 居民与主角
    if (k >= 0.5) for (const w of C2.walkers) {
      if (w.asleep) continue;
      const dk = DK(w);
      if (A.ready && !p2) { // 素材自带四向行走帧
        const p = ISO(bx + w.x, by + w.y, bz);
        if (w.moving) w.dir = dir4(w.tx - w.x, w.ty - w.y);
        const d4 = w.dir || 'se';
        PX.putFrame('chr_shadow', p.x, p.y, dk - 0.001, 0.55);
        if (PX.putFrame(w.moving ? `chr_${w.type}_walk_${d4}_${pad2(Math.floor((T + w.ph) * 8) % 4)}` : `chr_${w.type}_idle_${d4}_00`, p.x, p.y, dk, 1)) continue;
      }
      if (p2 && A.sp) { // 第二部的机体素材：两个朝向，另两个镜像；悬浮着走，不迈步
        const p = ISO(bx + w.x, by + w.y, bz);
        if (w.moving) w.dir = dir4(w.tx - w.x, w.ty - w.y);
        const fr = SP.chrFrame(w.type, w.dir, null, T, w.ph);
        PX.putFrame('sp_chr_shadow', p.x, p.y, dk - 0.001, 0.6);
        if (PX.putFrame(fr[0], p.x, p.y - 2 - Math.sin((T + w.ph) * 3) * 1.2, dk, 1, fr[1])) continue;
      }
      const r = (p2 ? SP.pxPersons() : PX.tPerson)[w.type];
      const p = ISO(bx + w.x, by + w.y, bz + (w.moving ? Math.abs(Math.sin((T + w.ph) * 7)) * 1.4 : 0));
      PX.item(r.day, p.x + r.x0, p.y + r.y0, r.s, 1, dk);
    }
    {
      const hk = DK('hero'), H = G.hero, r = (p2 ? SP.pxPersons() : PX.tPerson).hero, p = ISO(hero.x, hero.y, bz), hb = s.hero.busy && s.hero.busy.at ? s.hero.busy : null;
      const [hf, flip] = A.ready && !p2 ? C2.figFrame('hero', H.dir, H.moving, hb ? hb.type : H.craft > 0 && !H.moving ? 'craft' : null, T) : p2 && A.sp ? SP.chrFrame('hero', H.dir, hb ? hb.type : null, T, 0) : [null, false];
      if (hf) PX.putFrame(p2 ? 'sp_chr_shadow' : 'chr_shadow', p.x, p.y, hk - 0.001, 0.55);
      if (!hf || !PX.putFrame(hf, p.x, p.y - (p2 ? 2 + Math.sin(T * 3) * 1.2 : 0), hk, 1, flip)) PX.item(r.day, p.x + r.x0, p.y + r.y0, r.s, 1, hk);
      PX.addLight(p.x, p.y - 10, 16, 16, 0xffd98a, 0.5 * nightF);
      PX.drawHeroAction(p, T);
    }

    // ---- 海上实体
    const isl = PX.wU.uIsl.value; isl.fill(0); let ni = 0;
    for (const e of s.world.entities) {
      if (e.kind === 'school') continue;
      const p = ISO(e.x, e.y);
      if (e.kind === 'island' && ni < 6 && la < 0.9) { isl[ni * 4] = e.x - e.y; isl[ni * 4 + 1] = e.x + e.y; isl[ni * 4 + 2] = e.r; isl[ni * 4 + 3] = 1; ni++; }
      const ext = (e.r + 3) * 46;
      if (eAlpha < 0.02 || !seen(p.x - ext, p.y - ext * 0.6 - 80, ext * 2, ext * 1.2 + 80)) continue;
      const ebob = Math.sin(T * 1.5 + e.seed) * 2;
      const sel = G.selected && G.selected.kind === 'entity' && G.selected.id === e.id;
      if (sel || (G.hover && G.hover.e === e.id)) {
        const sp = PX.rings.get(); sp.texture = PX.tRing; sp.position.set(p.x, p.y + 2); sp.tint = e.hostile ? 0xff3b6b : 0x00f0ff; sp.alpha = 0.9 * eAlpha;
        const rw = (e.r + 0.4) * 45.3; sp.scale.set(rw / 122, rw / 122);
      }
      let r, it;
      if (e.kind === 'debris') {
        r = PX.debrisRec(e.sub, e.id % 2);
        const dz = p2 || !A.ready ? 1 : C2.debK(k, e.sub) / C2.debBase(e.sub), big = p2 || !A.ready ? 14 : 15 * C2.debR(k, e.sub);   // 拉远时放大；大小见 C2.artDebris
        if (!p2 && A.ready) { const sh = PX.rings.get(); sh.texture = PX.tDebS || (PX.tDebS = PX.tex(C2.debrisShade())); sh.position.set(p.x, p.y); sh.scale.set(44 * C2.debR(k, e.sub) / 128); sh.tint = 0xffffff; sh.alpha = eAlpha; }
        it = PX.item(r.day, p.x, p.y - ebob, r.s * dz, eAlpha, DK(e));
        it.ax = -r.x0 / r.w; it.ay = -r.y0 / r.h; it.rot = Math.sin(T + e.seed) * 0.2;
        PX.recLights(r, p.x, p.y - ebob, eAlpha);
        if (World.inRange(e)) { if (!p2) PX.addLight(p.x, p.y, big * 1.8, big * 1.2, 0xffe9a8, 0.4 * nightF * eAlpha); const sp = PX.rings.get(); sp.texture = PX.tRingSolid; sp.position.set(p.x, p.y); sp.scale.set(big / 60); sp.tint = Ease.queued(e) ? 0x00f0ff : 0xffe9a8; sp.alpha = (0.5 + 0.3 * Math.sin(T * 5)) * eAlpha; }
      } else if (e.kind === 'survivor') {
        r = p2 ? SP.pxSat() : PX.survivorRec();
        it = PX.item(r.day, p.x, p.y - ebob, r.s, eAlpha, DK(e));
        it.ax = -r.x0 / r.w; it.ay = -r.y0 / r.h; it.rot = Math.sin(T * 2 + e.seed) * 0.08;
        if (!p2 && A.ready && A.fr.ship_raft_d00) {   // 木筏上的人：一帧一帧地挥手
          const [sd, act] = C2.survivorPose(e, T), [id, flip] = C2.figFrame('refugee', sd, false, act, T);
          PX.putFrame('chr_shadow', p.x, p.y - 3 - ebob, DK(e) + 0.0004, 0.55 * eAlpha);
          PX.putFrame(id, p.x, p.y - 3 - ebob, DK(e) + 0.0005, eAlpha, flip);
        }
        if (p2 && A.sp) PX.addLight(p.x, p.y - 6, 12, 12, 0x7dff6a, Math.sin(T * 4) > 0 ? 0.5 * eAlpha : 0);   // 卫星素材：镜头上的绿光
        else PX.addLight(p.x, p.y - 28, 18, 18, 0xff3b3b, Math.sin(T * 4) > 0 ? 0.6 * eAlpha : 0);
      } else if (e.kind === 'island' || e.kind === 'base') {
        r = PX.entityRec(e);
        const zb = e.kind === 'base' ? Math.sin(T * 1.1 + e.seed) * 1.2 : 0;
        PX.putRec(r, p.x, p.y - zb, DK(e), eAlpha);
        PX.recLights(r, p.x, p.y - zb, eAlpha);
        if (e.data.site) {   // 主遗迹单独一层，绕岛的人按远近排在它前后（drawExpedition）
          const L = PX.rec('lm:' + e.data.site, () => PX.bake({ ix0: -90, ix1: 90, iy0: -A.lmTop(e) - 30, iy1: 50 }, 2.5, () => C2.drawLandmark({ x: 0, y: 0, data: { site: e.data.site } }, 0, 2.5), false));
          PX.putRec(L, p.x, p.y, DK(e) + 0.5, eAlpha);
        }
      } else if (e.kind === 'hulk') {
        r = PX.rec('hk:' + e.sub, () => PX.bake({ ix0: -110, ix1: 110, iy0: -100, iy1: 70 }, BAKE_Z, () => C2.drawHulk({ x: 0, y: 0, sub: e.sub, seed: 0, id: 0 }, 0, BAKE_Z), false));
        PX.putRec(r, p.x, p.y - Math.sin(T * 0.9 + e.seed) * 1.6, DK(e), eAlpha);
        PX.recLights(r, p.x, p.y, eAlpha);
        if (dt && Math.hypot(e.vx, e.vy) > 0.2 && Math.random() < 0.15) { const q = ISO(e.x - e.vx * 2, e.y - e.vy * 2); PX.parts.push({ x: q.x, y: q.y, vx: 0, vy: 0, life: 1.8, max: 1.8, size: 3.5, c: 0xffffff, type: 2 }); }
      } else if (e.kind === 'ship') {
        const ang = Math.atan2(e.vy, e.vx) || e.seed;
        r = PX.npcShipRec(e.sub, PX.dirOf(ang));
        PX.putRec(r, p.x, p.y - ebob, DK(e), eAlpha);
        PX.recLights(r, p.x, p.y - ebob, eAlpha);
        if (dt && !p2 && Math.hypot(e.vx, e.vy) > 0.05 && Math.random() < 0.2) { const q = ISO(e.x - Math.cos(ang) * 1.2, e.y - Math.sin(ang) * 1.2); PX.parts.push({ x: q.x, y: q.y, vx: 0, vy: 0, life: 1.5, max: 1.5, size: 3, c: 0xffffff, type: 2 }); }
      }
      if (e.maxhp && War.has(e)) {
        const q = PX.P(e.x, e.y, e.data.site ? A.lmTop(e) : 50); q.y += 9;   // 压在名牌正下方，不盖住名字
        PX.uiG.rect(q.x - 31, q.y - 1, 62, 7).fill({ color: 0x000000, alpha: 0.6 }).rect(q.x - 30, q.y, 60 * Math.max(0, e.hp / e.maxhp), 5).fill({ color: 0xff3b6b });
      }
    }
    PX.rings.end();
    // ---- 登岛的探索队
    if (s.expeditions && eAlpha > 0.02) for (const ex of s.expeditions) PX.drawExpedition(ex, T, eAlpha, DK);
    // ---- 我方船只
    if (eAlpha > 0.02) for (const sh of s.fleet) {
      if (sh.type === 'mine') continue;
      const p = ISO(sh.x, sh.y);
      if (!seen(p.x - 80, p.y - 60, 160, 110)) continue;
      const sb = Math.sin(T * 1.8 + sh.id) * 2;
      const r = PX.fleetRec(sh.type, PX.dirOf(sh.dir || 0), sh.type === 'fish' ? sh.lvl : 0);
      PX.putRec(r, p.x, p.y - sb, DK(sh), eAlpha);
      if (sh.type === 'fish') {
        PX.addLight(p.x - 6, p.y - 14, 12, 12, 0xffd98a, 0.7 * nightF);
        const bn = !sh.crewed ? 'staff' : sh.order ? 'order' : null;
        if (bn) { const sp = PX.badges.get(); sp.texture = PX.tBadge[bn]; sp.position.set(p.x, p.y - 30); sp.scale.set(0.5 / k); sp.alpha = 1; sp.tint = 0xffffff; }
      } else {
        const full = clamp(sh.charge / D.ENERGY_SHIP.cap, 0, 1), q = PX.P(sh.x, sh.y, 44);
        PX.uiG.rect(q.x - 14, q.y, 28, 4).fill({ color: 0x000000, alpha: 0.5 }).rect(q.x - 14, q.y, 28 * full, 4).fill({ color: full >= 1 ? 0x7dff6a : 0x00f0ff });
        if (full >= 1) PX.addLight(p.x, p.y - 44, 22 / k, 22 / k, 0x7dff6a, 0.5 + 0.4 * Math.sin(T * 5));
      }
      if (G.selected && G.selected.kind === 'ship' && G.selected.id === sh.id) {
        PX.fxG.ellipse(p.x, p.y, 34, 17).stroke({ color: 0x00f0ff, width: 1.5 / k, alpha: 0.9 });
        if (sh.order) { const o = ISO(sh.order.x, sh.order.y); PX.fxG.moveTo(p.x, p.y).lineTo(o.x, o.y).stroke({ color: 0x00f0ff, width: 1 / k, alpha: 0.45 }).ellipse(o.x, o.y, 10, 5).stroke({ color: 0x00f0ff, width: 1.5 / k, alpha: 0.8 }); }
      }
    }

    // ---- 排序并摆放精灵
    const items = PX.items, n = PX.nItems;
    items.length = n;
    items.sort((a, b) => a.k - b.k);
    PX.objs.begin();
    for (let i = 0; i < n; i++) {
      const it = items[i], sp = PX.objs.get();
      sp.texture = it.tex; sp.position.set(it.x, it.y); sp.scale.set(it.flip ? -it.s : it.s, it.s); sp.alpha = it.a; sp.tint = it.tint; sp.rotation = it.rot; sp.anchor.set(it.ax, it.ay);
      it.pair = null;
    }
    PX.objs.end();
    if (FX.live) FX.normals(items, n);

    PX.drawParticles(dt, nightF);
    PX.drawFx(dt, T, k);
    PX.drawOverlays(T, k, bz);
    if (p2) SP.pxOverlay(T, k, bz);   // 裁定打击的落点
    if (launch < 2 && !p2) PX.drawSkyLife(T, dl, k, bc);
    PX.badges.end(); PX.partP.end(); PX.fxP.end();
    if (p2) SP.pxAtmosphere(T, dl); else PX.drawAtmosphere(T, dl, dt);
    PX.lights.end();
    if (p2) PX.cloudL.visible = false; else PX.drawClouds(T, dl, k);
    PX.drawLabels(k, eAlpha);
    PX.drawLaunch(launch, la, T);

    // 定期清理不再出现的实体贴图
    if (G.frame % 240 === 0) for (const [id, r] of PX.entRecs) if (G.frame - r.used > 200) { PX.freeRec(r); PX.entRecs.delete(id); }
    if (FX.live) FX.render();
    else { PX.renderWater(); app.renderer.render(app.stage); }
  },

  // ------------------------------------------------------------ 水面
  drawWater(T, dl, la) {
    const s = G.s, W = PX.W, H = PX.H, c = PX.cam, u = PX.wU;
    const WS = PX.q >= 1 ? 0.45 : 0.34;
    const key = W + 'x' + H + ':' + WS;
    if (PX.waterKey !== key) {
      PX.waterKey = key;
      if (PX.waterRT) PX.waterRT.destroy(true);
      PX.waterRT = PIXI.RenderTexture.create({ width: Math.ceil(W * WS), height: Math.ceil(H * WS), resolution: 1 });
      PX.waterMesh.scale.set(Math.ceil(W * WS), Math.ceil(H * WS));
      PX.waterSpr.texture = PX.waterRT; PX.waterSpr.width = W; PX.waterSpr.height = H;
    }
    const w = s.world.weather;
    const grey = w === 'storm' ? 0.5 : w === 'rain' ? 0.28 : w === 'cloudy' ? 0.1 : 0;
    let top = mix('#0a1840', '#66d6de', dl), bot = mix('#150b3a', '#2590c4', dl);
    top = mix(top, '#f3a877', PX.dusk * 0.38); bot = mix(bot, '#7d5aa6', PX.dusk * 0.3);
    top = mix(top, '#5a727e', grey); bot = mix(bot, '#3a5260', grey);
    const set3 = (arr, hex, m) => { const [r, g, b] = hexToRgb(hex); arr[0] = r / 255 * m; arr[1] = g / 255 * m; arr[2] = b / 255 * m; };
    set3(u.uTop.value, top, 1); set3(u.uBot.value, bot, 1);
    u.uRes.value[0] = W; u.uRes.value[1] = H;
    u.uCam.value[0] = c.x - c.y; u.uCam.value[1] = c.x + c.y;
    // 单个数字的 uniform 在建着色器时就被按值拷走了，之后改 u.xxx.value 不起作用，要改 uniforms 里的那一份
    const us = PX.waterShader.resources.waterU.uniforms;
    us.uZoom = c.zoom; us.uTime = T % 3600;
    const e = u.uEnv.value; e[0] = dl; e[1] = PX.nightF; e[2] = w === 'storm' ? 1.7 : 1; e[3] = grey;
    if (dl > 0.2) { set3(u.uGlow.value, PX.dusk > 0.3 ? '#ffc88c' : '#fffadc', (0.26 + PX.dusk * 0.2) * dl * (1 - grey)); u.uGlowPos.value[0] = 0.74; u.uGlowPos.value[1] = 0.22; }
    else { set3(u.uGlow.value, '#be96ff', 0.16); u.uGlowPos.value[0] = 0.3; u.uGlowPos.value[1] = 0.2; }
    PX.waterSpr.visible = la < 0.999;
  },
  renderWater() {
    if (PX.waterSpr.visible) PX.app.renderer.render({ container: PX.waterMesh, target: PX.waterRT });
  },

  // ------------------------------------------------------------ 粒子与特效
  drawParticles(dt, nightF) {
    const ps = PX.parts, v = PX.vis;
    let n = 0;
    const smoke = nightF > 0.5 ? 0x8264aa : 0xf5f5fa;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if ((p.life -= dt) <= 0) continue;
      ps[n++] = p;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < v.x0 || p.x > v.x1 || p.y < v.y0 || p.y > v.y1) continue;
      const a = p.life / p.max;
      if (p.type > 2) { FX.particle(p, a, dt); continue; }   // 发光粒子画在灯光层
      const sp = PX.partP.get();
      sp.texture = PX.tSoft; sp.position.set(p.x, p.y);
      if (p.type === 0) { const r = p.size * (1 + (1 - a) * 3); sp.scale.set(r / 26); sp.tint = smoke; sp.alpha = a * (nightF > 0.5 ? 0.4 : 0.6); }
      else { const r = p.size * (2 - a); sp.scale.set(r / 26, r / 52); sp.tint = p.c; sp.alpha = a * 0.6; }
    }
    ps.length = Math.min(n, 500);
  },
  // 图集里的一帧直接摆到特效层：能转、能加色（炮弹、爆炸、水花用）。(x, y) 是等距像素坐标，对着帧的锚点
  bxFrame(id, x, y, s, rot, a, add) {
    const t = id && PX.frameTex(id);
    if (!t) return null;
    const f = t._f, sp = PX.bxP.get();
    sp.texture = t; sp.anchor.set((f[7] - f[5]) / f[3], (f[8] - f[6]) / f[4]); sp.position.set(x, y); sp.scale.set(s / A.S); sp.rotation = rot || 0;
    sp.alpha = a === undefined ? 1 : a; sp.tint = 0xffffff; sp.blendMode = add ? 'add' : 'normal';
    return sp;
  },
  // 无人机：贴图和夜色（两处要一样，离开坪面上空时才不会闪一下）
  _dr: {},
  droneTex(d) { const c = BX.droneCv(d.ang, d.spin, PX.T); return PX._dr[c._k] || (PX._dr[c._k] = PX.tex(c)); },
  droneTint() { const v = 1 - PX.nightF, m = (a, b) => Math.round(a + (b - a) * v); return (m(0x78, 255) << 16) | (m(0x86, 255) << 8) | m(0xb8, 255); },
  // 停在坪上的、正在升空降落的：和平台一起排先后
  padDrones(b, bz, dk, T, dt, k) {
    BX.pads(b).forEach((d, i) => {
      const g = ISO(d.x, d.y, d.deck + bz), q = ISO(d.x, d.y, d.z + bz), r = 11 + d.off * 0.12, id = BX.droneArt(d.ang);
      if (!PX.tDrSh) { const c = document.createElement('canvas'); c.width = 96; c.height = 48; const x = c.getContext('2d'); x.fillStyle = '#000'; x.beginPath(); x.ellipse(48, 24, 44, 22, 0, 0, 7); x.fill(); PX.tDrSh = PX.tex(c); }
      PX.item(PX.tDrSh, g.x - r * 48 / 44, g.y - r * 24 / 44, r / 44, 0.34 - Math.min(0.22, d.off * 0.008), dk + 0.0005);
      const it = id ? PX.putFrame(id, q.x, q.y, dk + 0.0006 + i * 0.0001, 1) : PX.item(PX.droneTex(d), q.x - 32, q.y - 30, 0.25, 1, dk + 0.0006 + i * 0.0001);
      it.tint = PX.droneTint();
      if (!id && d.spin > 0.15) PX.addLight(q.x, q.y - 3, 6, 6, 0x7df9ff, (0.18 + 0.3 * PX.nightF) * d.spin);
      if (k > 0.45) { PX._bio.p = g; PX._bio.k = k; BX.wash(PX._bio, d, T, dt); }
    });
  },
  drawFx(dt, T, k) {
    BX.step(dt);
    if (!PX.bxP) { PX.bxP = PX.pool(PX.wHigh); PX.wHigh.setChildIndex(PX.bxP.c, PX.wHigh.getChildIndex(PX.fxP.c)); }
    PX.bxP.begin();
    PX._bio.k = k; BX.scars(PX._bio, (x, y, z) => ISO(x, y, z), T, dt);
    const p2 = P2();
    let nt = 0;
    for (const f of G.fx) {
      if (f.type === 'text') {
        let t = PX.fxTexts[nt];
        if (!t) { t = new PIXI.Text({ text: '', style: { fontFamily: '"Noto Sans SC","Microsoft YaHei",sans-serif', fontSize: 13, fontWeight: 'bold', fill: 0xffffff, stroke: { color: 0x050a1e, width: 3, join: 'round' } } }); t.anchor.set(0.5); PX.fxTextL.addChild(t); PX.fxTexts.push(t); }
        nt++;
        if (t.text !== f.text) t.text = f.text;
        const col = f.color[0] === '#' ? hexInt(f.color.length === 4 ? '#' + f.color[1] + f.color[1] + f.color[2] + f.color[2] + f.color[3] + f.color[3] : f.color) : 0xffffff;
        if (t._col !== col) { t.style.fill = col; t._col = col; }
        const p = PX.P(f.x, f.y, 30 + (f.h || 0) + (2 - f.life) * 20);
        t.position.set(p.x, p.y); t.alpha = clamp(f.life * 2, 0, 1); t.visible = true;
      } else if (f.type === 'shot') {
        const t = 1 - f.life / f.max;
        const a = ISO(f.from.x, f.from.y, (f.from.z || 0) + PX.lift), b = ISO(f.to.x, f.to.y, 4);
        if (f.from.ox !== undefined) { a.x += f.from.ox; a.y += f.from.oy; }
        const q1 = BX.path(f, t, a, b, 1), x = q1.x, y = q1.y;
        const t0 = Math.max(0, t - (f.kind === 'missile' ? 0.05 : 0.12)), q0 = BX.path(f, t0, a, b, 1), x0 = q0.x, y0 = q0.y;
        const col = hexInt(f.color);
        PX.fxG.moveTo(x0, y0).lineTo(x, y).stroke({ color: col, width: f.kind === 'plasma' ? 4 : f.kind === 'rifle' ? 1.1 : 1.8, alpha: 0.6 });
        const pj = A.ready && !p2 && { bow: 'fx_proj_arrow', cannon: 'fx_proj_shell', missile: 'fx_proj_missile', enemy: 'fx_proj_enemy' }[f.kind] || (f.kind === 'plasma' && A.ready && A.anim('fx_proj_plasma', T));
        const pa = Math.atan2(y - y0, x - x0);
        if (f.kind === 'missile' && A.ready) PX.bxFrame(A.anim('fx_proj_missile_flame', T), x, y, 1, pa);
        if (!pj || !PX.bxFrame(pj, x, y, 1.15, f.kind === 'plasma' ? 0 : pa, 1, f.kind === 'plasma')) { const sp = PX.fxP.get(); sp.texture = PX.tDot; sp.position.set(x, y); sp.scale.set((f.kind === 'plasma' ? 5 : f.kind === 'rifle' ? 1 : 2.5) / 15); sp.tint = col; sp.alpha = 1; }
        PX.addLight(x, y, f.kind === 'rifle' ? 6 : 18, f.kind === 'rifle' ? 6 : 18, col, 0.8);
        if (f.kind === 'missile' && dt && !p2 && Math.random() < 40 * dt) { PX._bio.p = { x: x0, y: y0 }; PX._bio.puff(rand(-1.5, 1.5), 3, 3.5, 6, 1.1); }   // 尾烟
      } else if (f.type === 'drones') {
        for (let i = 0; i < f.n; i++) {
          const d = BX.drone(f, i);
          if (d.pad) continue;   // 还在坪上方的跟平台一起画了
          const q = ISO(d.x, d.y, d.z), g = ISO(d.x, d.y, 0), id = BX.droneArt(d.ang);
          PX.fxG.ellipse(g.x, g.y, 8, 4).fill({ color: 0x000000, alpha: 0.18 * d.a });
          const sp = id ? PX.bxFrame(id, q.x, q.y, 1, 0, d.a) : PX.bxP.get();
          if (!id) { sp.texture = PX.droneTex(d); sp.anchor.set(0.5, 0.625); sp.position.set(q.x, q.y); sp.rotation = 0; sp.scale.set(0.25); sp.alpha = d.a; sp.blendMode = 'normal'; PX.addLight(q.x, q.y - 3, 6, 6, 0x7df9ff, (0.18 + 0.3 * PX.nightF) * d.a); }
          sp.tint = PX.droneTint();
        }
      } else if (f.type === 'flash') {
        const a = ISO(f.from.x, f.from.y, f.from.z || 0), t = f.life / f.max;
        if (f.from.ox !== undefined) { a.x += f.from.ox; a.y += f.from.oy; }
        const sp = PX.fxP.get(); sp.texture = PX.tSoft; sp.position.set(a.x, a.y); sp.scale.set(7 * f.s * (1.4 - t) / 26, 5 * f.s * (1.4 - t) / 26); sp.tint = 0xfffae6; sp.alpha = t;
        PX.addLight(a.x, a.y, 30 * f.s, 30 * f.s, hexInt(f.color), t);
      } else if (f.type === 'column') {   // 炮弹打进水里
        const t = 1 - f.life / f.max, p = ISO(f.x, f.y), q = BX.columnAt(t);
        if (A.ready) PX.bxFrame(A.animAt('fx_splash', t), p.x, p.y + 2, 1.3 * f.s, 0, q.a);
        const sp = PX.bxP.get(); sp.texture = PX.tCol || (PX.tCol = PX.tex(BX.columnCv())); sp.anchor.set(0.5, 1); sp.position.set(p.x, p.y + 2); sp.rotation = 0;
        sp.scale.set(34 * f.s * (0.8 + t * 0.5) / 96, 54 * f.s * q.h / 150); sp.alpha = q.a; sp.tint = 0xffffff; sp.blendMode = 'normal';
      } else if (f.type === 'spark') {
        const p = ISO(f.x, f.y, 8);
        if (A.ready) PX.bxFrame(A.animAt('fx_spark', 1 - f.life / f.max), p.x, p.y, 1.2, 0, 1, true);
        PX.addLight(p.x, p.y, 20, 20, 0xffc070, f.life / f.max);
      } else if (f.type === 'wreck') {
        const q = BX.wreckAt(f), p = ISO(f.x, f.y), r = PX.npcShipRec(f.sub, PX.dirOf(f.ang));
        const top = r.y0 + q.sink, cut = clamp(Math.round((q.clip - top) / 2) * 2, 0, Math.floor(r.h / 2) * 2);
        if (cut > 2 && q.a > 0.02) {
          const sp = PX.bxP.get(); sp.texture = PX.cutTex(r, 'day', 0, cut); sp.anchor.set(0.5, 1); sp.position.set(p.x + r.x0 + r.w / 2, p.y + top + cut); sp.scale.set(r.s); sp.rotation = q.tilt; sp.alpha = q.a; sp.tint = PX.nightF > 0.6 ? 0x5a68a0 : PX.nightF > 0.25 ? 0x9aa4c8 : 0xffffff; sp.blendMode = 'normal';
          PX.fxG.ellipse(p.x, p.y + 6, 46 + 26 * q.t, 20 + 11 * q.t).stroke({ color: 0xffffff, width: 1.5, alpha: 0.5 * q.a });
        }
        if (dt && q.t < 0.75) { PX._bio.p = p; if (Math.random() < 9 * dt) PX._bio.puff(rand(-24, 24), -8, 5, 22, 2.4); PX.addLight(p.x, p.y - 10, 34 * (1 - q.t), 34 * (1 - q.t), 0xff8a3a, 0.7 * (1 - q.t)); }
      } else if (f.type === 'boom') {
        const t = 1 - f.life / f.max, p = ISO(f.x, f.y, 6);
        if (t < 0) continue;   // 排着队、还没轮到炸
        const rr = (f.small ? 10 : 40) * (0.3 + t);
        if (A.ready && PX.bxFrame(A.animAt(f.soft ? 'fx_boom_soft' : f.small ? 'fx_boom_s' : 'fx_boom_l', t), p.x, p.y, f.soft ? 1.3 : f.small ? 1 : 1.25, 0, f.soft ? 0.9 : 1, f.soft)) {
          PX.addLight(p.x, p.y, rr * 2.2, rr * 2.2, f.soft ? 0x00f0ff : 0xff9a3d, 1 - t);
          continue;
        }
        const sp = PX.fxP.get(); sp.texture = PX.tSoft; sp.position.set(p.x, p.y); sp.scale.set(rr / 22);
        sp.tint = f.soft ? 0x00f0ff : (0xff0000 | (Math.round(180 - t * 120) << 8) | 0x3c); sp.alpha = (1 - t) * (f.soft ? 0.7 : 1);
        const rg = PX.fxP.get(); rg.texture = PX.tRingSolid; rg.position.set(p.x, p.y + 4); rg.scale.set(rr * 1.5 / 60); rg.tint = 0xffffff; rg.alpha = (1 - t) * 0.8;
        PX.addLight(p.x, p.y, rr * 2.2, rr * 2.2, f.soft ? 0x00f0ff : 0xff9a3d, 1 - t);
      } else if (f.type === 'shine') {   // 建成亮相：占地上一圈向外扩的光环 + 整座楼亮一下
        const t = 1 - f.life / f.max, c = ISO(f.x, f.y, PX.lift), rx = (f.w + f.h) * 16 * (0.55 + t * 0.9);
        PX.fxG.ellipse(c.x, c.y, rx, rx * 0.5).stroke({ color: 0xaaf6ff, width: 3.2 - 2.4 * t, alpha: (1 - t) * 0.9 });
        PX.addLight(c.x, c.y - f.ht * 0.5, (f.w + f.h) * 30, (f.w + f.h) * 30, 0xc8f8ff, (1 - t) * (1 - t) * 0.85);
      } else if (f.type === 'sp') { SP.pxFx(f);   // 第二部的特效素材
      } else if (f.type === 'line') {
        const a = ISO(f.from.x, f.from.y, 4), b = ISO(f.to.x, f.to.y, 2);
        PX.fxG.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: hexInt(f.color), width: 1 / k, alpha: f.life / f.max });
      }
    }
    PX.bxP.end();
    for (let i = nt; i < PX.fxTexts.length; i++) PX.fxTexts[i].visible = false;
  },
  // 登岛的探索队：木筏、绕岛走一圈的人、运输车（木筏和车用矢量画在特效层）
  drawExpedition(ex, T, al, DK) {
    const e = World.get(ex.eid), g = PX.fxG;
    if (!e) return;
    for (const a of World.expeditionActors(ex)) {
      const p = ISO(a.x, a.y, a.kind === 'boat' ? Math.sin(T * 2 + a.x) * 1.2 : 5);
      const dir = Path.dir(Math.cos(a.ang), Math.sin(a.ang)), sx = dir[1] === 'e' ? 1 : -1;
      if (a.kind === 'person') {
        const dk = DK(e) + 0.5 + (a.x + a.y - e.x - e.y) * 0.01; // 始终画在岛的上面，彼此按远近排
        const [id, flip] = A.ready && !P2() ? C2.figFrame('worker', dir, a.moving, null, T) : P2() && A.sp ? SP.chrFrame('worker', dir, null, T, a.x) : [null, false];
        if (id) PX.putFrame(P2() ? 'sp_chr_shadow' : 'chr_shadow', p.x, p.y, dk - 0.0005, 0.55 * al);
        if (!id || !PX.putFrame(id, p.x, p.y, dk, al, flip)) { const r = (P2() ? SP.pxPersons() : PX.tPerson).worker; PX.item(r.day, p.x + r.x0, p.y + r.y0, r.s, al, dk); }
      } else if (a.kind === 'boat' && P2() && A.sp && PX.putFrame('sp_ent_probe_' + SP.dir8(a.ang), p.x, p.y - 4, DK(e) + 0.8, al)) { // 第二部：探测机体的素材，八个方向
        PX.putFrame('sp_ent_probe_' + SP.dir8(a.ang) + '_emis_tail', p.x, p.y - 4, DK(e) + 0.801, al);
        PX.addLight(p.x, p.y - 4, 9, 9, 0x7df9ff, 0.5 * al);
      } else if (a.kind === 'boat' && P2()) { // 第二部：飞过去的探测机体
        g.ellipse(p.x, p.y - 4, 6, 4).fill({ color: 0x39445c, alpha: al }).ellipse(p.x, p.y - 6, 5, 2).fill({ color: 0xf5c46b, alpha: al }).circle(p.x + 2, p.y - 4, 1.5).fill({ color: 0x7df9ff, alpha: al });
        PX.addLight(p.x - 5, p.y - 3, 10, 10, 0x7df9ff, 0.7 * al);
      } else if (a.kind === 'boat') {
        g.ellipse(p.x, p.y + 1.5, 13, 6).fill({ color: 0xffffff, alpha: 0.25 * al }).ellipse(p.x, p.y, 11, 5).fill({ color: 0x7a5230, alpha: al }).ellipse(p.x, p.y - 1, 8.5, 3.4).fill({ color: 0xb98952, alpha: al });
        for (let i = 0; i < a.crew; i++) { const x = p.x + (i - (a.crew - 1) / 2) * 5; g.rect(x - 2, p.y - 6, 4, 5).fill({ color: 0xf5c46b, alpha: al }).circle(x, p.y - 8, 2.2).fill({ color: 0xf1d2b0, alpha: al }); }
      } else {
        const X = v => p.x + v * sx, W = (x0, w) => sx > 0 ? X(x0) : X(x0 + w); // 朝左时左右镜像
        g.ellipse(p.x, p.y + 0.5, 12, 4).fill({ color: 0x000000, alpha: 0.22 * al });
        g.rect(W(-10, 13), p.y - 11, 13, 8).fill({ color: 0xc98f3a, alpha: al }).rect(W(-10, 13), p.y - 12, 13, 2).fill({ color: 0xe3b25a, alpha: al });
        g.rect(W(3, 7), p.y - 9, 7, 6).fill({ color: 0x3f7fb5, alpha: al }).rect(W(6, 3), p.y - 8, 3, 3).fill({ color: 0xbfe9ff, alpha: al });
        g.rect(W(-10, 20), p.y - 3, 20, 2).fill({ color: 0x3a3f4a, alpha: al });
        g.circle(X(-6), p.y - 1, 2.2).fill({ color: 0x1c1f26, alpha: al }).circle(X(6), p.y - 1, 2.2).fill({ color: 0x1c1f26, alpha: al });
      }
    }
  },
  drawHeroAction(p, T) {
    const h = G.s.hero.busy;
    if (!h || !h.at) return;
    const g = PX.fxG, k = PX.cam.zoom;
    if (h.type === 'salvage') {
      const e = World.get(h.eid);
      if (e) {
        const L = C2.hookLine(h, T), ep = ISO(e.x, e.y, 2);
        if (L.f > 0) {
          const ax = p.x + L.x, ay = p.y + L.y, hx = ax + (ep.x - ax) * L.f, hy = ay + (ep.y - ay) * L.f;
          g.moveTo(ax, ay).quadraticCurveTo((ax + hx) / 2, Math.min(ay, hy) - 6 * L.f, hx, hy).stroke({ color: 0xe8d9a0, width: 1.2 / k });
        }
      }
    } else if (h.type === 'fish' && P2()) { // 第二部：伸出机械臂采冰
      const L = SP.gatherPts(G.hero.dir, T), cx = p.x + L.c[0], cy = p.y + L.c[1];
      g.moveTo(p.x + L.a[0], p.y + L.a[1]).lineTo(p.x + L.b[0], p.y + L.b[1]).lineTo(cx, cy).stroke({ color: 0x8a98bc, width: 1.6, cap: 'round' });
      g.circle(cx, cy, 2.2).fill({ color: 0xbfefff });
      PX.addLight(cx, cy, 10, 10, 0x7df9ff, 0.6);
    } else if (h.type === 'fish') {
      const L = C2.fishLine(G.hero.dir, T), wx = p.x + L.water[0], wy = p.y + L.water[1] + Math.sin(T * 5) * 1.5, ph = T * 2 % 1;
      if (L.rod) g.moveTo(p.x + L.hand[0], p.y + L.hand[1]).lineTo(p.x + L.tip[0], p.y + L.tip[1]).stroke({ color: 0x8a6a40, width: 1.6 });
      g.moveTo(p.x + L.tip[0], p.y + L.tip[1]).quadraticCurveTo(wx, p.y + L.tip[1], wx, wy).stroke({ color: 0xece4c8, width: Math.max(1 / k, 0.7), alpha: 0.9 });
      g.circle(wx, wy, 1.6).fill({ color: 0xff5470 });
      g.ellipse(wx, wy + 1.5, 3 + ph * 4, 1.5 + ph * 2).stroke({ color: 0xffffff, width: 1 / k, alpha: 0.45 });
    }
    const sp = PX.S2Screen(p.x, p.y - 36);
    PX.uiG.rect(sp.x - 12, sp.y, 24, 4).fill({ color: 0x000000, alpha: 0.5 }).rect(sp.x - 12, sp.y, 24 * (1 - h.t / h.max), 4).fill({ color: 0x00f0ff });
  },
  // 等距像素坐标 → 屏幕坐标
  S2Screen(ix, iy) { const w = PX.wHigh; return { x: w.position.x + ix * w.scale.x, y: w.position.y + iy * w.scale.y }; },
  dia(g, wx, wy, w, h, z) {
    const a = ISO(wx, wy, z), b = ISO(wx + w, wy, z), c = ISO(wx + w, wy + h, z), d = ISO(wx, wy + h, z);
    return g.poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y]);
  },
  drawOverlays(T, k, bz) {
    const s = G.s, g = PX.ovG, bx = s.base.x, by = s.base.y;
    g.clear();
    if (G.mode === 'expand') {
      const cand = expandCandidates(), a = 0.5 + 0.3 * Math.sin(T * 4);
      for (const q of cand) { const i = q.indexOf(','); PX.dia(g, bx + +q.slice(0, i), by + +q.slice(i + 1), 1, 1, 0).fill({ color: 0x00f0ff, alpha: 0.08 }).stroke({ color: 0x00f0ff, width: 1 / k, alpha: a }); }
      if (!P2() && Raft.mat() === 's') for (const q of tileList()) if (isWood(q.t)) PX.dia(g, bx + q.x, by + q.y, 1, 1, bz).fill({ color: 0xffc85a, alpha: 0.16 + 0.08 * Math.sin(T * 4) });
      if (G.hover && G.hover.cell && cand.has(key(G.hover.cell.x, G.hover.cell.y))) PX.dia(g, bx + G.hover.cell.x, by + G.hover.cell.y, 1, 1, 0).fill({ color: 0x00f0ff, alpha: 0.45 });
    }
    if (G.mode === 'demolish' && G.hover && !G.hover.b && Input.last) {
      const c = Input.cellAt(Input.last.x, Input.last.y);
      if (s.base.tiles[key(c.x, c.y)]) PX.dia(g, bx + c.x, by + c.y, 1, 1, bz).fill({ color: canReclaim(c.x, c.y) ? 0xff3c5a : 0x78283c, alpha: 0.45 });
    }
    if ((G.mode === 'build' || G.mode === 'move') && G.buildType && G.hover && G.hover.cell) {
      const d = rdef(G.buildType, G.buildRot), { x, y } = G.hover.cell;
      const mv = G.mode === 'move' ? G.moveId : 0;
      const ok = canPlace(G.buildType, x, y, G.buildRot, mv);
      for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) {
        const kk = key(x + i, y + j), good = cellFree(kk, mv, d);
        PX.dia(g, bx + x + i + 0.04, by + y + j + 0.04, 0.92, 0.92, bz + 1).fill({ color: good ? 0x00ffaa : 0xff2850, alpha: good ? 0.32 : 0.4 });
      }
      const r = PX.buildingRec(G.buildType, G.buildRot, 0), p = ISO(bx + x, by + y, bz + 1);
      const sp = PX.ghost; sp.visible = true; sp.texture = r.day; sp.position.set(p.x + r.x0, p.y + r.y0); sp.scale.set(r.s); sp.alpha = 0.6; sp.tint = ok ? 0xffffff : 0xff6680;
    } else PX.ghost.visible = false;
    // 选中的建筑
    if (G.selected && G.selected.kind === 'building') {
      const b = G.bmap.get(G.selected.id);
      if (b) { const d = bdef(b); PX.dia(PX.fxG, bx + b.x, by + b.y, d.w, d.h, bz).stroke({ color: 0x00f0ff, width: 2 / k, alpha: 0.6 + 0.4 * Math.sin(T * 5) }); }
    }
    // 航线
    if (s.base.nav && !G.launchT) {
      const p2 = P2(), L = Route.line(), b = ISO(L.x, L.y), fg = PX.fxG, col = L.bad ? 0xffb040 : 0x00f0ff, off = (T * 1.4) % 1;   // 到不了：橙色，只画到最近的地方
      if (!p2) { L.pts.forEach(([x, y], i) => { const q = ISO(x, y); i ? fg.lineTo(q.x, q.y) : fg.moveTo(q.x, q.y); }); fg.stroke({ color: 0x04142c, width: 6 / k, alpha: 0.45, join: 'round' }); }   // 垫一条深色的底，亮海面上也看得清
      let any = false;
      for (let n = 1; n < L.pts.length; n++) {
        const a = ISO(L.pts[n - 1][0], L.pts[n - 1][1]), e = ISO(L.pts[n][0], L.pts[n][1]), nseg = Math.min(60, Math.max(1, Math.floor(Math.hypot(e.x - a.x, e.y - a.y) / 14)));
        for (let i = 0; i < nseg; i++) { const t0 = (i + off) / nseg, t1 = Math.min(1, (i + off + 0.45) / nseg); if (t0 < 1) { fg.moveTo(a.x + (e.x - a.x) * t0, a.y + (e.y - a.y) * t0).lineTo(a.x + (e.x - a.x) * t1, a.y + (e.y - a.y) * t1); any = true; } }
      }
      if (any) fg.stroke(p2 ? { color: col, width: 1.5 / k, alpha: 0.5 } : { color: L.bad ? 0xffc46a : 0x8ff8ff, width: 2.5 / k, alpha: 1 });
      const r = 14 + Math.sin(T * 4) * 3;
      fg.ellipse(b.x, b.y, r, r / 2).stroke({ color: col, width: 2 / k }).ellipse(b.x, b.y, r * 0.4, r * 0.2).stroke({ color: col, width: 2 / k });
      PX.addLight(b.x, b.y, 30, 30, col, 0.5);
    }
  },
  drawSkyLife(T, dl, k, c) {
    const s = G.s, g = PX.fxG;
    if (k < 0.45) return;
    if (!PX.skyC) PX.skyC = { x: c.x, y: c.y };
    PX.skyC.x += (c.x - PX.skyC.x) * 0.02; PX.skyC.y += (c.y - PX.skyC.y) * 0.02;
    const bb = baseBounds(), span = Math.max(4, (bb.x1 - bb.x0) * 0.6 + 3);
    const ba = clamp((dl - 0.3) * 3, 0, 1) * (s.world.weather === 'storm' ? 0 : 1);
    if (ba > 0.02) for (let i = 0; i < 6; i++) {
      const sp = 0.25 + hash(i, 21) * 0.2, rad = span + 2 + hash(i, 22) * 6;
      const a = T * sp * (i % 2 ? 1 : -1) + i * 1.9;
      const wx = PX.skyC.x + Math.cos(a) * rad + Math.sin(T * 0.13 + i) * 3, wy = PX.skyC.y + Math.sin(a) * rad * 0.8;
      const zz = 70 + hash(i, 23) * 50 + Math.sin(T * 0.7 + i) * 10;
      const gp = ISO(wx, wy), p = ISO(wx, wy, zz);
      const sh = PX.fxP.get(); sh.texture = PX.tDot; sh.position.set(gp.x, gp.y); sh.scale.set(5 / 15, 2 / 15); sh.tint = 0x0a2846; sh.alpha = 0.14 * ba;
      const flap = Math.sin(T * 7 + i * 2) * 4;
      g.moveTo(p.x - 8, p.y - flap).quadraticCurveTo(p.x - 3, p.y - 3 - flap * 0.3, p.x, p.y).quadraticCurveTo(p.x + 3, p.y - 3 - flap * 0.3, p.x + 8, p.y - flap).stroke({ color: 0xffffff, width: 1.8, alpha: ba, cap: 'round' });
    }
    if (PX.nightF > 0.3 && s.tech.coal1 && s.res.power > 1) for (let i = 0; i < 4; i++) {
      const a = T * (0.35 + i * 0.07) * (i % 2 ? 1 : -1) + i * 1.6, rad = span + 1 + i * 1.5;
      const p = ISO(c.x + Math.cos(a) * rad, c.y + Math.sin(a) * rad, 60 + i * 12 + Math.sin(T + i) * 5);
      const sp = PX.fxP.get(); sp.texture = PX.tDot; sp.position.set(p.x, p.y); sp.scale.set(5 / 15, 1.5 / 15); sp.tint = 0x1a1f2c; sp.alpha = 1;
      PX.addLight(p.x, p.y, 9, 9, i % 2 ? 0xff3df2 : 0x00f0ff, Math.sin(T * 6 + i * 2) > 0 ? 0.95 : 0.25);
      PX.addLight(p.x, p.y + 26, 8, 26, 0xbfe8ff, 0.12);
    }
  },

  // ------------------------------------------------------------ 大气、云、标签
  drawAtmosphere(T, dl, dt) {
    const W = PX.W, H = PX.H, w = G.s.world.weather;
    const kk = W + 'x' + H + ':' + Math.round(dl * 80) + ':' + w + ':' + Math.round(PX.dusk * 20);
    if (kk !== PX.ovKey && !FX.live) {   // 光影特效开着时，夜色、黄昏、暗角都由后期着色器负责
      PX.ovKey = kk;
      const S = 0.25;
      if (!PX.ovCv) PX.ovCv = document.createElement('canvas');
      const oc = PX.ovCv, cw = Math.ceil(W * S), ch = Math.ceil(H * S);
      const resized = oc.width !== cw || oc.height !== ch;
      if (resized) { oc.width = cw; oc.height = ch; }
      const o = oc.getContext('2d');
      o.setTransform(S, 0, 0, S, 0, 0); o.clearRect(0, 0, W, H);
      const night = clamp((0.8 - dl) / 0.8, 0, 1);
      if (night > 0.02) { o.fillStyle = `rgba(14,6,48,${night * 0.6})`; o.fillRect(0, 0, W, H); }
      if (PX.dusk > 0.02) {
        const g = o.createLinearGradient(W, 0, 0, H);
        g.addColorStop(0, `rgba(255,170,90,${PX.dusk * 0.26})`); g.addColorStop(0.6, `rgba(255,110,130,${PX.dusk * 0.12})`); g.addColorStop(1, `rgba(120,80,200,${PX.dusk * 0.14})`);
        o.fillStyle = g; o.fillRect(0, 0, W, H);
      }
      if (PX.nightF > 0.4) {
        const g = o.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, `rgba(255,61,242,${0.07 * PX.nightF})`); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,240,255,${0.05 * PX.nightF})`);
        o.fillStyle = g; o.fillRect(0, 0, W, H);
      }
      if (w === 'rain' || w === 'storm') { o.fillStyle = w === 'storm' ? 'rgba(30,40,60,0.25)' : 'rgba(60,80,100,0.12)'; o.fillRect(0, 0, W, H); }
      const g = o.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(5,0,25,0.32)');
      o.fillStyle = g; o.fillRect(0, 0, W, H);
      if (!PX.ovTex || resized) { if (PX.ovTex) PX.ovTex.destroy(true); PX.ovTex = PIXI.Texture.from(oc); PX.atmo.texture = PX.ovTex; }
      else PX.ovTex.source.update();
      PX.atmo.width = W; PX.atmo.height = H;
    }
    const raining = (w === 'rain' || w === 'storm') && !G.launchT;
    if (raining && !PX.rain) { PX.rain = new PIXI.TilingSprite({ texture: PX.tRain, width: W, height: H }); PX.rainL.addChild(PX.rain); }
    if (PX.rain) {
      PX.rain.visible = raining;
      if (raining) { PX.rain.width = W; PX.rain.height = H; PX.rain.alpha = w === 'storm' ? 0.85 : 0.55; PX.rain.tilePosition.x -= 90 * dt * (w === 'storm' ? 2 : 1); PX.rain.tilePosition.y += 900 * dt; }
    }
    if (w === 'storm') {
      G.flash = Math.max(0, (G.flash || 0) - dt * 3);
      if (dt && Math.random() < 0.003) { G.flash = 1; sfx('thunder', { delay: 0.3 + Math.random() * 1.4, vol: 0.5 + Math.random() * 0.5 }); if (FX.live) FX.strike(); }
    } else G.flash = 0;
    if (FX.live) FX.drawBolt(dt, PX.cam.zoom);
    PX.flash.visible = G.flash > 0.01 && !FX.live; PX.flash.alpha = G.flash * 0.5; PX.flash.tint = 0xe6f0ff;
  },
  drawClouds(T, dl, k) {
    const show = k <= 1.2;
    PX.cloudL.visible = show;
    if (!show) return;
    const alpha = clamp((1.25 - k) * 0.9, 0.04, 0.8) * (0.3 + 0.7 * dl);
    const off = T * 6 * G.s.world.wind, SW = PX.W + 900, SH = PX.H + 500, c = PX.cam;
    for (let i = 0; i < 6; i++) {
      const x = hash(i, 9) * SW + off * (0.6 + hash(i, 3)) - (c.x - c.y) * 10 * k;
      const y = hash(i, 4) * SH - (c.x + c.y) * 5 * k;
      const sp = PX.cloudSpr[i], sc = 0.8 + hash(i, 5) * 1.1;
      // 下雨、暴风雨时换上雷暴云；云图的分辨率不一定是 460 宽，按贴图的宽度折算
      const st = C2.stormCloud(i);
      let tex = PX.clouds[i % 4];
      if (st) { if (!PX.stormTex) PX.stormTex = new Map(); tex = PX.stormTex.get(st); if (!tex) PX.stormTex.set(st, tex = PX.tex(st)); }
      if (sp.texture !== tex) sp.texture = tex;
      sp.position.set(((x % SW) + SW) % SW - 600, ((y % SH) + SH) % SH - 300); sp.scale.set(sc * 460 / tex.width); sp.alpha = alpha;
    }
  },
  drawLabels(k, eAlpha) {
    const used = G.frame;
    if (eAlpha > 0.3) for (const e of G.s.world.entities) {
      if (e.kind === 'debris' || e.kind === 'school') continue;
      const hov = G.hover && G.hover.e === e.id;
      const always = e.kind === 'island' || e.kind === 'base' || e.hostile || e.kind === 'survivor' || e.kind === 'hulk';
      if (!always && !hov && k < 0.9) continue;
      const p = PX.P(e.x, e.y, A.labelZ(e));
      if (p.x < -100 || p.x > PX.W + 100 || p.y < -50 || p.y > PX.H + 50) continue;
      const txt = C2.labelOf(e), foe = e.hostile || e.guard;
      const stKey = txt + (foe ? 'h' : '') + (hov ? 'v' : '');
      let l = PX.labels.get(e.id);
      if (!l) {
        l = { c: new PIXI.Container(), bg: new PIXI.Graphics(), t: new PIXI.Text({ text: '', style: { fontFamily: '"Noto Sans SC","Microsoft YaHei",sans-serif', fontSize: 12, fill: 0xe8f8ff } }) };
        l.t.anchor.set(0.5); l.t.position.set(0, -4.5); l.c.addChild(l.bg, l.t); PX.labelL.addChild(l.c); PX.labels.set(e.id, l);
      }
      if (l.key !== stKey) {
        l.key = stKey; l.t.text = txt; l.t.style.fill = foe ? 0xffb3c4 : 0xe8f8ff;
        const w = l.t.width + 14;
        l.bg.clear().roundRect(-w / 2, -14, w, 19, 9).fill({ color: foe ? 0x50001e : 0x081028, alpha: foe ? 0.75 : 0.65 }).stroke({ color: foe ? 0xff3b6b : 0x00f0ff, width: 1, alpha: foe || hov ? 1 : 0.3 });
      }
      l.c.position.set(Math.round(p.x), Math.round(p.y)); l.c.visible = true; l.c.alpha = eAlpha; l.used = used;
    }
    for (const [id, l] of PX.labels) {
      if (l.used === used) continue;
      l.c.visible = false;
      if (used - (l.used || 0) > 600) { l.c.destroy({ children: true }); PX.labels.delete(id); }
    }
  },
  drawLaunch(launch, la, T) {
    if (launch <= 0) { if (PX.launchBg) { PX.launchBg.visible = false; for (const st of PX.stars) st.visible = false; } return; }
    if (!PX.launchBg) {
      PX.launchBg = new PIXI.Sprite(PIXI.Texture.WHITE); PX.launchBg.tint = 0x06021c; PX.launchL.addChild(PX.launchBg);
      for (let i = 0; i < 2; i++) { const st = new PIXI.TilingSprite({ texture: PX.tStars, width: PX.W, height: PX.H }); PX.launchL.addChild(st); PX.stars.push(st); }
    }
    PX.launchBg.visible = true; PX.launchBg.width = PX.W; PX.launchBg.height = PX.H; PX.launchBg.alpha = la;
    PX.stars.forEach((st, i) => { st.visible = true; st.width = PX.W; st.height = PX.H; st.alpha = la * (i ? 0.6 : 1); st.tilePosition.y = launch * (i ? 90 : 220); st.tileScale.set(i ? 1.7 : 1); });
  },
};
