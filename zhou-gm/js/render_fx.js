// 海洋崛起 —— 光影后期（只在 PixiJS 渲染器下生效）
// 每帧的流程：
//   1) 灯光层（含闪电）单独画到一张半分辨率贴图
//   2) 建筑投影：按太阳方向把每座建筑的主体和高出去的部分（烟囱、塔、屋脊）"推"出去，画到半分辨率贴图再模糊，贴在甲板上
//      建筑朝向：每座建筑一张自动推算的朝向图（朝右的墙 / 朝左的墙 / 朝上的面），画到半分辨率贴图，合成时按朝向受光
//   3) 世界层（基地、物体、云；不含水面）画到带透明度的离屏贴图
//   4) 从 1)、3) 里取出发光的东西（灯光、亮窗、霓虹）→ 水面着色器拿它做倒影，然后画水面
//   5) 水面 + 世界层调色后取亮部，做三级高斯模糊，得到泛光
//   6) 合成到屏幕：云影 + 调色 + 雾气 + 灯光 + 泛光 + 光束 + 暗角 + 颗粒；文字标签和血条照常画在最上面
// 另外负责几种发光粒子（烟囱火星、焊花、夜里航行时的荧光尾迹），它们画在灯光层里。
// 关掉之后（帮助面板里的开关、地址加 ?nofx、或帧率太低时自动关闭）回到原来的直接绘制。
'use strict';

// 调色：几个着色器共用（取亮部要用调色之后的颜色，否则白天的白墙会在黄昏发光）
const FX_HEAD = `
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uScene;
uniform sampler2D uLight;
uniform vec4 uEnvA;   // x 夜色深浅  y 夜晚  z 黄昏  w 时间
uniform vec4 uTint;   // rgb 天气的颜色  a 强度
uniform vec4 uFxA;    // x 泛光强度  y 泛光阈值  z 暗角  w 颗粒
uniform vec4 uFxB;    // x 灯光进入泛光的比例  y 闪电  z 灯光亮度  w 是否有水面
uniform vec4 uResA;   // xy 屏幕尺寸  zw 缩小取样时的偏移
vec3 grade(vec3 c, vec2 uv) {
  float l = dot(c, vec3(.299, .587, .114));
  // 阴雨：褪色、偏冷
  c = mix(c, vec3(l), uTint.a * .9);
  c = mix(c, uTint.rgb, uTint.a);
  // 黄昏：右上暖橙、左下紫，按原色相乘（保留明暗对比，不发灰）
  float gd = clamp((1. - uv.x + uv.y) * .5, 0., 1.);
  vec3 dc = mix(vec3(1., .62, .34), vec3(.52, .34, .82), gd);
  c = mix(c, c * dc * 1.45 + dc * .06, uEnvA.z * mix(.62, .34, gd));
  // 夜晚：压暗并偏向蓝紫的月光色；又亮又有颜色的像素（亮着的窗、霓虹）少压一些，白墙照常压暗
  l = dot(c, vec3(.299, .587, .114));
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float keep = smoothstep(.55, .95, mx) * smoothstep(.12, .4, (mx - mn) / max(mx, .001));
  vec3 nc = mix(vec3(l), c, .84) * vec3(.33, .36, .6) + vec3(.022, .012, .07);
  c = mix(c, nc, uEnvA.x * (1. - .8 * keep));
  // 夜晚的霓虹氛围：上方洋红、下方青色
  c += vec3(1., .24, .95) * .06 * uEnvA.y * (1. - smoothstep(0., .5, uv.y));
  c += vec3(0., .94, 1.) * .045 * uEnvA.y * smoothstep(.5, 1., uv.y);
  return c;
}`;
// 世界层是带透明度的，水面垫在它下面
const FX_SCENE = `
uniform sampler2D uWater;
vec3 sceneAt(vec2 uv) {
  vec4 s = texture(uScene, uv);
  return s.rgb + texture(uWater, uv).rgb * (1. - s.a) * uFxB.w;
}`;
// 水面倒影的来源：水面以上的发光物。不含水面本身，否则水面的亮斑会被自己的倒影越叠越亮
const FX_REFL = FX_HEAD + `
void main() {
  vec2 o = uResA.zw;
  vec4 s = (texture(uScene, vUV + o) + texture(uScene, vUV - o)
          + texture(uScene, vUV + vec2(o.x, -o.y)) + texture(uScene, vUV + vec2(-o.x, o.y))) * .25;
  vec3 c = grade(s.rgb, vUV) * s.a;
  float m = max(c.r, max(c.g, c.b));
  c *= smoothstep(uFxA.y - .1, uFxA.y + .12, m);
  c += texture(uLight, vUV).rgb * .8 * uFxB.z;
  finalColor = vec4(c, 1.);
}`;
const FX_BRIGHT = FX_HEAD + FX_SCENE + `
void main() {
  vec2 o = uResA.zw;
  vec3 c = (sceneAt(vUV + o) + sceneAt(vUV - o) + sceneAt(vUV + vec2(o.x, -o.y)) + sceneAt(vUV + vec2(-o.x, o.y))) * .25;
  c = grade(c, vUV);
  float m = max(c.r, max(c.g, c.b));
  c *= smoothstep(uFxA.y, uFxA.y + .22, m);
  c += texture(uLight, vUV).rgb * uFxB.x;
  finalColor = vec4(c, 1.);
}`;
const FX_BLUR = `
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUV).rgb * .227027;
  c += (texture(uTex, vUV + uDir * 1.384615).rgb + texture(uTex, vUV - uDir * 1.384615).rgb) * .316216;
  c += (texture(uTex, vUV + uDir * 3.230769).rgb + texture(uTex, vUV - uDir * 3.230769).rgb) * .070270;
  finalColor = vec4(c, 1.);
}`;
// 投影的第二遍模糊：顺便把"有没有影子"换成带透明度的影子颜色
const FX_SHADE = `
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform vec4 uShade;  // rgb 影子的颜色  a 浓度
void main() {
  float v = texture(uTex, vUV).r * .227027;
  v += (texture(uTex, vUV + uDir * 1.384615).r + texture(uTex, vUV - uDir * 1.384615).r) * .316216;
  v += (texture(uTex, vUV + uDir * 3.230769).r + texture(uTex, vUV - uDir * 3.230769).r) * .070270;
  float a = v * uShade.a;
  finalColor = vec4(uShade.rgb * a, a);
}`;
const FX_FINAL = FX_HEAD + FX_SCENE + `
uniform sampler2D uBloomA;
uniform sampler2D uBloomB;
uniform sampler2D uBloomC;
uniform vec4 uCamA;   // xy 镜头的等距坐标  z 缩放  w 时间（和水面着色器一致，云影才对得上）
uniform vec4 uWxA;    // x 云影浓度  y 雾气浓度
uniform vec4 uMistA;  // rgb 雾气的颜色
uniform vec4 uRayA;   // rgb 光束的颜色  a 强度
uniform sampler2D uNormal;   // 建筑的朝向：r 朝右的墙  g 朝左的墙  b 朝上的面
uniform vec4 uNrmA;   // x 往朝向那边多远去找灯光（像素）  y 墙面受光的强度  z 建筑上平铺的光晕减掉多少  w 墙面最低反光
uniform vec4 uSunF;   // xyz 太阳给三种朝向加减多少亮度
float hash1(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise1(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 sp = vUV * uResA.xy;
  vec2 q = vec2((sp.x - uResA.x * .5) / (32. * uCamA.z), (sp.y - uResA.y * .5) / (16. * uCamA.z)) + uCamA.xy;
  float t = uCamA.w;
  vec4 s = texture(uScene, vUV);
  vec4 nb = texture(uNormal, vUV);
  vec3 N = nb.rgb / max(nb.a, .001);
  float cl = smoothstep(.56, .74, noise1(q * .035 + vec2(t * .012, -t * .004)));
  s.rgb *= 1. - uWxA.x * cl;                                                 // 云影落在甲板和建筑上（水面自己已经有）
  s.rgb *= 1. + dot(N, uSunF.xyz) * nb.a;                                    // 朝着太阳的面亮一点，背着的暗一点
  vec3 c = grade(s.rgb + texture(uWater, vUV).rgb * (1. - s.a) * uFxB.w, vUV);
  float mist = uWxA.y * (.3 + .7 * noise1(q * .09 + vec2(t * .02, t * .008)));
  c = mix(c, uMistA.rgb, mist);                                              // 晨雾、雨雾：一团一团地飘
  c = c * (1. + uFxB.y * .55) + vec3(.06, .08, .14) * uFxB.y;                   // 闪电：瞬间照亮
  c += texture(uLight, vUV).rgb * uFxB.z * (1. - uNrmA.z * nb.a);            // 灯光（叠加）；建筑上少叠一些，留给下一行按朝向算
  vec2 fo = (N.r * vec2(1., .5) + N.g * vec2(-1., .5) + N.b * vec2(0., -1.)) * uNrmA.x / uResA.xy;
  c += min(s.rgb * uNrmA.y + uNrmA.w, vec3(.8)) * texture(uLight, vUV + fo).rgb * nb.a;   // 墙面受光：朝着灯的那一面被照亮，带上灯光的颜色（封顶，白墙不至于过曝）
  vec3 bl = texture(uBloomA, vUV).rgb * .55 + texture(uBloomB, vUV).rgb * .75 + texture(uBloomC, vUV).rgb * .9;
  c += bl * uFxA.x;                                                          // 泛光
  vec2 rd = (vUV - vec2(1.05, -.2)) * vec2(uResA.x / uResA.y, 1.);           // 光束：从右上角屏幕外斜射进来
  float ang = atan(rd.y, rd.x);
  float ray = noise1(vec2(ang * 9., t * .05)) * noise1(vec2(ang * 23. + 3., -t * .035));
  c += uRayA.rgb * smoothstep(.1, .45, ray) * exp(-length(rd) * 1.2) * uRayA.a;
  vec2 p = (vUV - .5) * uResA.xy;
  float v = smoothstep(min(uResA.x, uResA.y) * .35, max(uResA.x, uResA.y) * .75, length(p));
  c = mix(c, vec3(.02, 0., .1), v * uFxA.z);                                 // 暗角
  vec3 hi = .85 + .15 * (1. - exp(-(c - .85) / .15));
  c = mix(c, hi, step(.85, c));                                              // 高光柔和收尾，不直接削成纯白
  c += (hash1(sp + fract(uEnvA.w) * vec2(37., 91.)) - .5) * uFxA.w;          // 颗粒（顺便消除暗部色带）
  finalColor = vec4(c, 1.);
}`;

window.FX = {
  KEY: 'ocean_rise_fx',
  want: true,      // 玩家的选择（会记住）
  live: false,     // 当前是否在用
  err: null,       // 出过错就不再启用
  autoOff: false,  // 因为帧率低被自动关掉
  force: false,    // 地址里带 ?fx：不自动关
  key: null, list: [], passes: [], shPasses: [],
  u: {
    envA: new Float32Array(4), tint: new Float32Array(4), fxA: new Float32Array(4), fxB: new Float32Array(4), resA: new Float32Array(4),
    camA: new Float32Array(4), wxA: new Float32Array(4), mistA: new Float32Array(4), rayA: new Float32Array(4), shade: new Float32Array(4),
    nrmA: new Float32Array(4), sunF: new Float32Array(4),
  },
  sun: { x: 0, y: 1, len: 0.5, a: 0 },   // 影子的方向（世界格）、每 40 像素高度拉多长、浓度
  bolt: null,
  budget: 0,       // 这一帧还能分析几座建筑的贴图（见 info）
  shKey: null, shN: 0,

  // PX.build() 的最后调用
  init() {
    try { const v = localStorage.getItem(FX.KEY); if (v === '0') FX.want = false; } catch (e) { /* 用默认值 */ }
    if (/[?&]nofx\b/.test(location.search)) FX.want = false;
    // ?fx：强制打开，帧率低也不自动关（在没有显卡加速的机器上配合 ?pixi 看效果用）
    if (/[?&]fx\b/.test(location.search)) { FX.want = true; FX.force = true; }
    if (FX.want) FX.set(true, true);
  },
  // on：开/关。auto = true 表示不是玩家点的（启动时、帧率太低时），不改玩家的选择
  set(on, auto) {
    on = !!on && !FX.err && !!PX.app;
    if (!auto) { FX.want = on; FX.autoOff = false; try { localStorage.setItem(FX.KEY, on ? '1' : '0'); } catch (e) { /* 忽略 */ } }
    if (on === FX.live) return;
    FX.live = on;
    const st = PX.app.stage, wd = PX.world;
    if (on) {
      // 世界层从舞台上拿下来，改成每帧自己画到离屏贴图；灯光层再从世界层里拿出来单独画
      st.removeChild(wd); wd.removeChild(PX.wLight);
      // 常驻的几样东西：闪电（画在灯光层）、投影的画板（不上舞台，单独画到贴图）、贴在甲板上的投影
      FX.boltG = new PIXI.Graphics(); FX.boltG.blendMode = 'add'; PX.wLight.addChild(FX.boltG);
      FX.shC = new PIXI.Container(); FX.shG = new PIXI.Graphics(); FX.shC.addChild(FX.shG);
      FX.shSpr = new PIXI.Sprite(PIXI.Texture.EMPTY); FX.shSpr.visible = false;
      PX.wHigh.addChildAt(FX.shSpr, PX.wHigh.getChildIndex(PX.deckNight) + 1);
      FX.nC = new PIXI.Container(); FX.nPool = PX.pool(FX.nC);   // 建筑朝向图的精灵，和建筑一一对应
      FX.shKey = null;
    } else {
      FX.free();
      PX.wHigh.removeChild(FX.shSpr); FX.shSpr.destroy(); FX.shSpr = null;
      FX.shC.destroy({ children: true }); FX.shC = FX.shG = null;
      FX.nC.destroy({ children: true }); FX.nC = FX.nPool = null;
      PX.wLight.removeChild(FX.boltG); FX.boltG.destroy(); FX.boltG = null; FX.bolt = null;
      PX.wLight.isRenderGroup = false; wd.isRenderGroup = false;
      wd.addChildAt(PX.wLight, wd.getChildIndex(PX.cloudL));
      st.addChildAt(wd, 0);
    }
    PX.waterSpr.renderable = !on;   // 开着时水面由合成着色器垫在世界层下面
    PX.atmo.visible = !on; PX.ovKey = null;
  },
  free() {
    FX.key = null;
    if (PX.waterShader) { PX.waterShader.resources.uLight = PIXI.Texture.EMPTY.source; PX.wU.uFx.value.fill(0); }
    if (FX.shSpr) { FX.shSpr.texture = PIXI.Texture.EMPTY; FX.shSpr.visible = false; }
    if (FX.post) { PX.app.stage.removeChild(FX.post); FX.post = null; }
    for (const m of FX.list) { const sh = m.shader; m.destroy(); if (sh) sh.destroy(); }
    FX.list.length = 0; FX.passes.length = 0; FX.shPasses.length = 0; FX.refl = null;
    for (const n of ['lightRT', 'sceneRT', 'r1', 's1', 's2', 'n1', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2']) if (FX[n]) { FX[n].destroy(true); FX[n] = null; }
  },
  // 贴图和着色器跟着窗口尺寸、渲染分辨率、水面贴图走，变了就重建
  ensure() {
    const rd = PX.app.renderer, W = PX.W, H = PX.H, res = rd.resolution;
    const key = W + 'x' + H + '@' + res + '#' + PX.waterRT.uid;
    if (FX.key === key) return;
    FX.free(); FX.key = key;
    const rt = r => PIXI.RenderTexture.create({ width: W, height: H, resolution: r, antialias: false });
    FX.lightRT = rt(0.5); FX.sceneRT = rt(res); FX.r1 = rt(0.25); FX.s1 = rt(0.5); FX.s2 = rt(0.5); FX.n1 = rt(0.5);
    FX.a1 = rt(0.25); FX.a2 = rt(0.25); FX.b1 = rt(0.125); FX.b2 = rt(0.125); FX.c1 = rt(0.0625); FX.c2 = rt(0.0625);
    const u = FX.u, v4 = a => ({ value: a, type: 'vec4<f32>' });
    const env = () => ({ uEnvA: v4(u.envA), uTint: v4(u.tint), uFxA: v4(u.fxA), uFxB: v4(u.fxB), uResA: v4(u.resA) });
    const mesh = (fragment, resources) => {
      const m = new PIXI.Mesh({ geometry: PX.quadGeo, shader: PIXI.Shader.from({ gl: { vertex: WATER_VERT, fragment }, resources }) });
      m.scale.set(W, H); FX.list.push(m);
      return m;
    };
    const dir = (dst, dx, dy) => ({ value: new Float32Array([dx / dst.source.pixelWidth, dy / dst.source.pixelHeight]), type: 'vec2<f32>' });
    const blur = (list, src, dst, dx, dy) => list.push({ rt: dst, mesh: mesh(FX_BLUR, { uTex: src.source, blurU: { uDir: dir(dst, dx, dy) } }) });
    const scene = FX.sceneRT.source, light = FX.lightRT.source, water = PX.waterRT.source;
    // 投影：s1 里画白色的影子形状 → 横向模糊到 s2 → 纵向模糊并上色回 s1
    blur(FX.shPasses, FX.s1, FX.s2, 1.6, 0);
    FX.shPasses.push({ rt: FX.s1, mesh: mesh(FX_SHADE, { uTex: FX.s2.source, shadeU: { uDir: dir(FX.s1, 0, 1.6), uShade: v4(u.shade) } }) });
    FX.shSpr.texture = FX.s1;
    FX.refl = mesh(FX_REFL, { uScene: scene, uLight: light, fxU: env() });
    FX.passes.push({ rt: FX.a1, mesh: mesh(FX_BRIGHT, { uScene: scene, uLight: light, uWater: water, fxU: env() }) });
    blur(FX.passes, FX.a1, FX.a2, 1, 0); blur(FX.passes, FX.a2, FX.a1, 0, 1);
    blur(FX.passes, FX.a1, FX.b2, 1, 0); blur(FX.passes, FX.b2, FX.b1, 0, 1);
    blur(FX.passes, FX.b1, FX.c2, 1, 0); blur(FX.passes, FX.c2, FX.c1, 0, 1);
    FX.post = mesh(FX_FINAL, {
      uScene: scene, uLight: light, uWater: water, uBloomA: FX.a1.source, uBloomB: FX.b1.source, uBloomC: FX.c1.source, uNormal: FX.n1.source, fxU: env(),
      finU: { uCamA: v4(u.camA), uWxA: v4(u.wxA), uMistA: v4(u.mistA), uRayA: v4(u.rayA), uNrmA: v4(u.nrmA), uSunF: v4(u.sunF) },
    });
    PX.app.stage.addChildAt(FX.post, 0);
    u.resA[0] = W; u.resA[1] = H; u.resA[2] = 0.25 / FX.a1.source.pixelWidth; u.resA[3] = 0.25 / FX.a1.source.pixelHeight;
    PX.waterShader.resources.uLight = FX.r1.source;
  },
  // 每帧的环境参数（由 PX.draw 在算出昼夜之后、摆放物体之前调用）
  update(dl) {
    const u = FX.u, s = G.s, sp = P2(), w = sp ? 'clear' : s.world.weather, nf = PX.nightF, c = PX.cam, flash = G.flash || 0;   // 第二部：太空里没有云、雨和雾，只留泛光、投影和按朝向受光
    const grey = w === 'storm' ? 0.5 : w === 'rain' ? 0.28 : w === 'cloudy' ? 0.1 : 0;
    const hour = ((s.t % D.DAY_SECONDS) / D.DAY_SECONDS * 24 + 8) % 24;
    u.envA[0] = clamp((0.8 - dl) / 0.8, 0, 1) * (1 - 0.5 * flash); u.envA[1] = nf; u.envA[2] = PX.dusk; u.envA[3] = (PX.T % 97) / 97;
    const t = u.tint;
    if (w === 'storm') { t[0] = 0.118; t[1] = 0.157; t[2] = 0.235; t[3] = 0.25; }
    else if (w === 'rain') { t[0] = 0.235; t[1] = 0.314; t[2] = 0.392; t[3] = 0.12; }
    else { t[0] = 0.3; t[1] = 0.36; t[2] = 0.42; t[3] = w === 'cloudy' ? 0.04 : 0; }
    u.fxA[0] = 0.16 + 0.84 * nf;       // 泛光：白天很淡，夜晚全开
    u.fxA[1] = 0.9 - 0.2 * nf;         // 阈值：白天只有接近纯白的高光，夜晚放宽到亮着的窗
    u.fxA[2] = 0.32 + 0.1 * nf;        // 暗角
    u.fxA[3] = 0.018 + 0.014 * nf;     // 颗粒
    u.fxB[0] = 0.55; u.fxB[1] = flash; u.fxB[2] = 1; u.fxB[3] = PX.waterSpr.visible ? 1 : 0;
    const f = PX.wU.uFx.value;
    f[0] = (0.25 + 0.75 * nf) * clamp(1 - PX.lift / 40, 0, 1);   // 灯光倒影：夜晚明显，白天只剩一点
    f[1] = 1 + 2.5 * nf;                                          // 日月光带（月光暗，要多给一些才看得见）
    f[2] = nf * (1 - grey);                                       // 夜里海面的荧光浮游生物
    // 云影、雾气、光束
    u.camA[0] = c.x - c.y; u.camA[1] = c.x + c.y; u.camA[2] = c.zoom; u.camA[3] = PX.T % 3600;
    u.wxA[0] = sp ? 0 : 0.2 * dl * (w === 'cloudy' ? 1.3 : w === 'rain' ? 0.6 : w === 'storm' ? 0.4 : 1);
    // 游戏里的白天以 13 点为中心，大约 6:40 日出、19:20 日落（见 state.js 的 daylight）
    const dawn = Math.max(0, 1 - Math.abs(hour - 6.8) / 1.9);    // 清晨 5–8 点多有晨雾
    u.wxA[1] = sp ? 0 : Math.max(dawn * 0.24 * (1 - grey), w === 'storm' ? 0.17 : w === 'rain' ? 0.11 : 0) * clamp(1 - PX.lift / 60, 0, 1);
    const mb = 0.34 + 0.6 * dl;
    u.mistA[0] = (0.8 + 0.12 * PX.dusk) * mb; u.mistA[1] = 0.84 * mb; u.mistA[2] = 0.92 * mb;
    const low = Math.max(0, 1 - Math.abs(hour - (hour < 13 ? 7.7 : 18.3)) / 1.8);   // 太阳低的时候才有成束的光
    u.rayA[0] = 1; u.rayA[1] = 0.74 + 0.16 * (1 - low); u.rayA[2] = 0.46 + 0.34 * (1 - low);
    u.rayA[3] = sp ? 0 : (0.03 * dl + 0.16 * low) * (1 - grey * 1.8 < 0 ? 0 : 1 - grey * 1.8);
    // 影子：白天跟太阳走（上午偏下、傍晚偏左且拉长），夜里是很淡的月影
    const sun = FX.sun, up = clamp((dl - 0.25) / 0.35, 0, 1);
    const tt = clamp((hour - 6.6) / 12.8, 0, 1), el = Math.sin(Math.PI * tt);
    if (up > 0.02) {
      sun.x = 0.45 - tt; sun.y = 1; sun.len = Math.min(2.3, 0.75 / Math.max(el, 0.3));
      sun.a = 0.58 * up * clamp(1 - grey * 1.6, 0.15, 1);
    } else { sun.x = 0.9; sun.y = 0.35; sun.len = 0.9; sun.a = 0.24 * clamp((0.25 - dl) / 0.2, 0, 1) * (1 - grey); }
    const sl = Math.hypot(sun.x, sun.y); sun.x /= sl; sun.y /= sl;
    u.shade[0] = 0.02 + 0.03 * dl; u.shade[1] = 0.03 + 0.05 * dl; u.shade[2] = 0.1 + 0.09 * dl; u.shade[3] = sun.a;
    // 按朝向受光。太阳：影子朝哪边倒，光就从反方向来——朝右的墙上午背光、傍晚受光，顶面正午最亮；朝左的墙一整天变化不大，不动它
    const amp = 0.17 * up * clamp(1 - grey * 1.6, 0, 1);
    u.sunF[0] = clamp(-sun.x * 1.6, -1, 1) * amp; u.sunF[1] = 0; u.sunF[2] = (el * 2 - 1) * 0.55 * amp;
    u.nrmA[0] = 26 * c.zoom; u.nrmA[1] = 3.4; u.nrmA[2] = 0.55; u.nrmA[3] = 0.16;
    FX.budget = 2;
    FX.shadows();
  },

  // ------------------------------------------------------------ 从建筑贴图推算轮廓和朝向
  // 每种建筑的贴图只分析一次，结果记在贴图记录上（r.fx）。一帧最多分析两张，避免卡顿；还没轮到的返回 null。
  //   hb      主体有多高（当成一个占满地块的长方体）
  //   strips  比主体高出去的部分（烟囱、塔、屋脊）每 6 像素一条：[x0, y0, x1, y1, 高度]，坐标相对建筑原点 → 影子的轮廓
  //   nrm     朝向图：每个像素大致朝哪边 → 按朝向受光
  // 都是估算：贴图里没有真正的高度。数据里的 ht 和画面出入很大（小木屋标 26、画出来 47；等离子炮标 30、画出来是贴地的平台），
  // 所以看贴图的轮廓：每一列最高的像素比占地后沿高出多少。主体取各列的 60% 分位；高出去的东西不知道站在前后哪个位置，取靠后四分之一处。
  info(r, d) {
    if (r.fx) return r.fx;
    const none = () => r.fx = { nrm: null, hb: d.ht, strips: null };
    const cv = r.day && r.day.source && r.day.source.resource;
    if (!(cv instanceof HTMLCanvasElement) || !cv.width) return none();
    if (FX.budget <= 0) return null;
    FX.budget--;
    const Z = 1 / r.s, cw = cv.width, ch = cv.height;
    let px;
    try { px = cv.getContext('2d').getImageData(0, 0, cw, ch).data; } catch (e) { return none(); }
    // 占地在贴图里是一个菱形：上角在原点，XL / XR 是左右两个角，XC 是最靠前的那个角
    const XL = -32 * d.h, XR = 32 * d.w, XC = 32 * (d.w - d.h);
    const lim = X => X < XL ? XL : X > XR ? XR : X;
    const yb = X => Math.abs(lim(X)) / 2;                                                    // 后沿
    const yf = X => { X = lim(X); return Math.min(X / 2 + 32 * d.h, -X / 2 + 32 * d.w); };   // 前沿
    // 按 1 像素 = 1 个等距像素取样（贴图是放大烘焙的）
    const nw = Math.max(1, Math.floor(cw / Z)), nh = Math.max(1, Math.floor(ch / Z));
    const sx = new Int32Array(nw), sy = new Int32Array(nh);
    for (let i = 0; i < nw; i++) sx[i] = Math.min(cw - 1, Math.floor((i + 0.5) * Z)) * 4 + 3;
    for (let j = 0; j < nh; j++) sy[j] = Math.min(ch - 1, Math.floor((j + 0.5) * Z)) * cw * 4;
    const op = (i, j) => px[sy[j] + sx[i]] > 128;
    const hc = new Float32Array(nw), wall = new Float32Array(nw), hs = [];
    for (let i = 0; i < nw; i++) {
      let j = 0, e = nh - 1;
      while (j < nh && !op(i, j)) j++;
      if (j >= nh) continue;
      while (e > j && !op(i, e)) e--;
      const X = r.x0 + i + 0.5, run = e - j + 1;
      hc[i] = Math.max(0, yb(X) - (r.y0 + j));
      // 这一列从哪里往下算墙：长方体的话是"总长 − 占地进深"；画面没占满地块时算不准，至少把下面三分之一当墙
      wall[i] = r.y0 + e + 1 - clamp(run - (yf(X) - yb(X)), run * 0.35, run);
      if (X > XL + 6 && X < XR - 6) hs.push(hc[i]);
    }
    hs.sort((a, b) => a - b);
    const hb = hs.length ? hs[Math.floor(hs.length * 0.6)] : d.ht;
    const strips = [];
    for (let i = 0; i < nw; i += 6) {
      const e = Math.min(nw, i + 6);
      let m = 0;
      for (let q = i; q < e; q++) if (hc[q] > m) m = hc[q];
      if (m <= hb + 5) continue;
      const X0 = r.x0 + i, X1 = r.x0 + e, q0 = (yf(X0) - yb(X0)) / 4, q1 = (yf(X1) - yb(X1)) / 4;
      strips.push(X0, yb(X0) + q0, X1, yb(X1) + q1, m + (q0 + q1) / 2);
    }
    const im = new ImageData(nw, nh), o = im.data, sup = new Uint8Array(nw);
    for (let j = 0; j < nh; j++) {
      const Y = r.y0 + j + 0.5;
      sup.fill(0);
      for (let i = 0; i < nw; i++) {
        if (!op(i, j)) continue;
        const X = r.x0 + i + 0.5, k = (j * nw + i) * 4;
        o[k + 3] = 255;
        if (Y <= yb(X) - hb - 3) sup[i] = 1;                                                     // 高出主体的部分，下面处理
        else if (Y > wall[i]) { const t = clamp((X - XC) / 6 + 0.5, 0, 1); o[k] = 255 * t; o[k + 1] = 255 * (1 - t); }   // 墙：前角左边的朝左，右边的朝右
        else { o[k] = 26; o[k + 1] = 26; o[k + 2] = 203; }                                       // 主体的顶面：朝上
      }
      // 高出去的部分当成圆柱：一段连续的像素，左边朝左、右边朝右，带一点朝上
      for (let i = 0; i < nw; i++) {
        if (!sup[i]) continue;
        let e = i;
        while (e + 1 < nw && sup[e + 1]) e++;
        for (let q = i; q <= e; q++) { const t = (q - i + 0.5) / (e - i + 1), k = (j * nw + q) * 4; o[k] = 200 * t; o[k + 1] = 200 * (1 - t); o[k + 2] = 55; }
        i = e;
      }
    }
    const nc = document.createElement('canvas');
    nc.width = nw; nc.height = nh; nc.getContext('2d').putImageData(im, 0, 0);
    return r.fx = { nrm: PX.tex(nc), hb, strips: strips.length ? strips : null };
  },
  // 朝向图的精灵：和画面上的建筑同位置、同前后顺序（items 已经排好序）
  normals(items, n) {
    const pool = FX.nPool;
    if (!pool) return;
    pool.begin();
    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (!it.nrm) continue;
      const sp = pool.get();
      sp.texture = it.nrm; sp.position.set(it.x, it.y); sp.scale.set(1); sp.alpha = 1;
    }
    pool.end();
  },

  // ------------------------------------------------------------ 建筑投影
  // 影子的形状只在太阳挪了一点或建筑有变动时重画（坐标相对基地原点），平时只是跟着基地走
  shadows() {
    const g = FX.shG, sun = FX.sun, base = G.s.base;
    if (!g) return;
    if (sun.a < 0.02) { FX.shN = 0; return; }
    let sig = base.buildings.length;
    for (const b of base.buildings) sig = (sig * 31 + b.id * 7 + b.x * 13 + b.y * 17 + (b.rot ? 5 : 0) + (b.build > 0 ? 3 : 0)) | 0;
    const key = sig + ':' + Math.round(sun.x * 50) + ':' + Math.round(sun.y * 50) + ':' + Math.round(sun.len * 30);
    if (key !== FX.shKey) {
      FX.shKey = key; FX.shN = 0;
      g.clear();
      // 每 1 像素高度，影子在画面上挪多少
      const vx = (sun.x - sun.y) * 32 * sun.len / 40, vy = (sun.x + sun.y) * 16 * sun.len / 40;
      for (const b of base.buildings) {
        if (b.build > 0) continue;
        const d = bdef(b), inf = FX.info(PX.buildingRec(b.type, b.rot, b.id % 3, P2() && A.sp ? SP.bakeState(b, d) : undefined), d);
        FX.shadow(b.x, b.y, d.w, d.h, inf ? inf.hb : d.ht, 0);              // 主体：长方体的影子
        if (!inf) { FX.shKey = null; continue; }                            // 贴图还没分析完，先用方块顶着，下一帧再来
        const st = inf.strips, o = ISO(b.x, b.y);
        if (st) for (let i = 0; i < st.length; i += 5) {                    // 高出去的部分：一条一条立在后沿上的薄片各自的影子
          const hx = st[i + 4] * vx, hy = st[i + 4] * vy;
          g.poly([o.x + st[i], o.y + st[i + 1], o.x + st[i + 2], o.y + st[i + 3], o.x + st[i + 2] + hx, o.y + st[i + 3] + hy, o.x + st[i] + hx, o.y + st[i + 1] + hy]).fill({ color: 0xffffff });
          FX.shN++;
        }
      }
    }
    const o = ISO(base.x, base.y);
    g.position.set(o.x, o.y - Math.sin(PX.T * 1.2) * 1.2 - PX.lift);       // 跟着甲板一起起伏、升空
  },
  // 占地矩形和它沿影子方向平移后的矩形，取凸包，就是一个长方体落在地上的影子
  shadow(wx, wy, w, h, ht, z) {
    const sun = FX.sun, g = FX.shG;
    if (!g || sun.a < 0.02 || ht < 8) return;
    const L = sun.len * ht / 40, ox = sun.x * L, oy = sun.y * L, m = 0.1;
    const x0 = wx + m, y0 = wy + m, x1 = wx + w - m, y1 = wy + h - m;
    const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0 + ox, y0 + oy], [x1 + ox, y0 + oy], [x1 + ox, y1 + oy], [x0 + ox, y1 + oy]];
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], hi = [];
    for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    lo.pop(); hi.pop();
    const flat = [];
    for (const p of lo.concat(hi)) { const q = ISO(p[0], p[1], z); flat.push(q.x, q.y); }
    g.poly(flat).fill({ color: 0xffffff });
    FX.shN++;
  },

  // ------------------------------------------------------------ 发光粒子（都画在灯光层，所以会有泛光和水面倒影）
  // 建筑：烧东西的冒火星，造东西的偶尔闪一下焊花。p 是建筑原点的等距坐标
  buildingFx(d, r, p, active) {
    const ps = PX.parts, st = d.style;
    if (!active || ps.length > 440) return;
    if (st === 'chimney' || st === 'furnace' || st === 'arc' || st === 'bench') {
      const rate = 0.05 * (0.3 + 0.7 * PX.nightF);
      for (const m of r.smokes) if (Math.random() < rate * m.scale) {
        const life = 1.4 + Math.random() * 1.2;
        ps.push({ x: p.x + m.x + rand(-2, 2), y: p.y + m.y, vx: G.s.world.wind * 6 + rand(-5, 5), vy: -(14 + Math.random() * 14), life, max: life, size: 1.5 + Math.random() * 1.2, c: 0xffa040, type: 3 });
      }
    }
    if (st === 'crane' || st === 'factory' || st === 'furnace' || st === 'arc') FX.weld(d, p, 0.006);
  },
  // 焊花：一下蓝白色的闪光，溅出几颗往下掉的火星。施工中的建筑也用它
  weld(d, p, chance) {
    const ps = PX.parts;
    if (Math.random() > chance || ps.length > 440) return;
    const i = Math.random() * d.w, j = Math.random() * d.h, z = d.ht * (0.15 + 0.4 * Math.random());
    const x = p.x + (i - j) * 32, y = p.y + (i + j) * 16 - z;
    ps.push({ x, y, vx: 0, vy: 0, life: 0.14, max: 0.14, size: 15, c: 0xcfe6ff, type: 6 });
    for (let n = 0; n < 5; n++) {
      const life = 0.4 + Math.random() * 0.4;
      ps.push({ x, y, vx: rand(-26, 26), vy: rand(-42, -8), life, max: life, size: 1.3, c: 0xffe9a0, type: 4 });
    }
  },
  // 夜里航行：基地后缘在海里搅起一串发蓝光的浮游生物，留在原地慢慢熄灭。
  // 画在甲板下面那一层（水面上、基地下，自己一组加色的精灵），不会压在建筑上把基地盖住；
  // 冒多少跟航速和后缘有多宽走、和帧率无关 —— 原来每帧冒三个，帧率高的机器上几百个叠成一团白光。
  // on = 这一帧要不要接着冒新的；已经冒出来的照常画到熄灭。每帧调一次
  wk: [], wkP: null, _wkAcc: 0, _wkAt: null,
  wake(bx, by, dt, on) {
    const wk = FX.wk, hd = G.heading;
    if (!on && !wk.length) { FX._wkAt = null; FX._wkAcc = 0; if (FX.wkP) { FX.wkP.begin(); FX.wkP.end(); } return; }
    if (!FX.wkP || FX.wkP.c.parent !== PX.wLow) FX.wkP = PX.pool(PX.wLow, 'add', 0.5);
    const pool = FX.wkP;
    pool.begin();
    if (on && hd && dt) {
      const at = FX._wkAt, sp = at ? Math.min(3, Math.hypot(bx - at.x, by - at.y) / dt) : 0;   // 航速（格/秒）
      FX._wkAt = { x: bx, y: by };
      const rear = tileList().filter(q => (hd.x > 0.3 && q.bx) || (hd.x < -0.3 && q.ex) || (hd.y > 0.3 && q.by) || (hd.y < -0.3 && q.ey));
      if (rear.length && wk.length < 160) {
        FX._wkAcc += Math.min(40, rear.length * (1.2 + 5 * sp)) * dt;
        while (FX._wkAcc >= 1) {
          FX._wkAcc -= 1;
          const q = rear[Math.floor(Math.random() * rear.length)];
          const back = 0.9 + Math.random() * 0.9, side = Math.random() - 0.5;   // 落在后缘外面 1–2 格的水里
          const p = ISO(bx + q.x + 0.5 - hd.x * back - hd.y * side, by + q.y + 0.5 - hd.y * back + hd.x * side, -2);
          const life = 2 + Math.random() * 1.6;
          wk.push({ x: p.x, y: p.y, life, max: life, size: 6 + Math.random() * 7 });
        }
      }
    } else if (!on) { FX._wkAt = null; FX._wkAcc = 0; }
    for (let i = wk.length - 1; i >= 0; i--) {
      const p = wk[i];
      if ((p.life -= dt) <= 0) { wk.splice(i, 1); continue; }
      const a = p.life / p.max, r = p.size * (2.6 - a);
      const sp = pool.get();
      sp.texture = PX.tGlow; sp.position.set(p.x, p.y); sp.scale.set(r / 32, r * 0.5 / 32);
      sp.tint = 0x38e8ff; sp.alpha = Math.min(1, (1 - a) * 5) * Math.sqrt(a) * 0.6 * PX.nightF;
    }
    pool.end();
  },
  // 由 PX.drawParticles 调用：type 3 火星  4 焊花火星  6 焊接闪光。返回 true 表示已经画了
  particle(p, a, dt) {
    if (p.type === 3) { PX.addLight(p.x, p.y, p.size * 2.4, p.size * 2.4, a > 0.5 ? 0xffb050 : 0xff5a28, Math.min(1, a * 1.6) * (0.7 + 0.3 * Math.sin(p.life * 23))); return true; }
    if (p.type === 4) { p.vy += 150 * dt; PX.addLight(p.x, p.y, p.size * 2.2, p.size * 2.2, p.c, Math.min(1, a * 2)); return true; }
    if (p.type === 6) { PX.addLight(p.x, p.y, p.size * (1.5 - 0.5 * a), p.size * (1.5 - 0.5 * a), p.c, a); return true; }
    return false;
  },

  // ------------------------------------------------------------ 闪电
  // 暴风雨里打闪时调用：从屏幕上方劈到海面上某一点，带一两条分叉
  strike() {
    const v = PX.vis, jag = (x0, y0, x1, y1, n, amp) => {
      const pts = [x0, y0];
      for (let i = 1; i < n; i++) { const t = i / n; pts.push(x0 + (x1 - x0) * t + rand(-amp, amp), y0 + (y1 - y0) * t + rand(-amp, amp) * 0.4); }
      pts.push(x1, y1);
      return pts;
    };
    const x = v.x0 + (0.12 + 0.76 * Math.random()) * (v.x1 - v.x0), y = v.y0 + (0.3 + 0.55 * Math.random()) * (v.y1 - v.y0);
    const len = y - v.y0 + 30, main = jag(x + rand(-0.25, 0.25) * len, v.y0 - 30, x, y, 12, len * 0.035), br = [];
    for (let n = 0; n < 2; n++) {
      const i = 2 * (3 + Math.floor(Math.random() * 6)), bl = len * (0.15 + 0.2 * Math.random());
      br.push(jag(main[i], main[i + 1], main[i] + rand(-0.6, 0.6) * bl, main[i + 1] + bl * 0.8, 5, bl * 0.06));
    }
    FX.bolt = { life: 0.24, max: 0.24, main, br, x, y, len };
  },
  drawBolt(dt, k) {
    const g = FX.boltG, b = FX.bolt;
    if (!g) return;
    g.clear();
    if (!b) return;
    if ((b.life -= dt || 0.016) <= 0) { FX.bolt = null; return; }
    const a = (b.life / b.max) * (0.55 + 0.45 * Math.random());
    g.poly(b.main, false).stroke({ color: 0x9db8ff, width: 7 / k, alpha: 0.3 * a, join: 'round' });
    g.poly(b.main, false).stroke({ color: 0xf2f6ff, width: 2.2 / k, alpha: a, join: 'round' });
    for (const p of b.br) g.poly(p, false).stroke({ color: 0xdfe8ff, width: 1.3 / k, alpha: 0.7 * a });
    PX.addLight(b.x, b.y, 110, 55, 0xbfd4ff, a);
  },

  // 代替 app.renderer.render(app.stage)
  render() {
    const rd = PX.app.renderer;
    try {
      FX.ensure();
      rd.render({ container: PX.wLight, target: FX.lightRT, clearColor: [0, 0, 0, 0] });
      // 投影：没有影子可画时整张贴图不用更新，直接隐藏
      const sh = FX.shSpr, wh = PX.wHigh, k = wh.scale.x;
      FX.nC.scale.set(k); FX.nC.position.copyFrom(wh.position);
      rd.render({ container: FX.nC, target: FX.n1, clearColor: [0, 0, 0, 0] });
      sh.visible = FX.shN > 0;
      if (sh.visible) {
        FX.shC.scale.set(k); FX.shC.position.copyFrom(wh.position);
        rd.render({ container: FX.shC, target: FX.s1, clearColor: [0, 0, 0, 1] });
        for (const p of FX.shPasses) rd.render({ container: p.mesh, target: p.rt, clearColor: [0, 0, 0, 0] });
        sh.scale.set(1 / k); sh.position.set(-wh.position.x / k, -wh.position.y / k);   // 贴图是屏幕坐标的，抵消掉镜头变换
      }
      rd.render({ container: PX.world, target: FX.sceneRT, clearColor: [0, 0, 0, 0] });
      rd.render({ container: FX.refl, target: FX.r1, clearColor: [0, 0, 0, 1] });
      PX.renderWater();
      for (const p of FX.passes) rd.render({ container: p.mesh, target: p.rt, clearColor: [0, 0, 0, 1] });
    } catch (e) {
      // 着色器或离屏贴图在这台机器上用不了：关掉，回到直接绘制
      FX.err = String((e && e.stack) || e);
      console.warn('[海洋崛起] 光影特效出错，已关闭：', e);
      FX.live = true; FX.set(false, true);
      PX.renderWater();
    }
    rd.render(PX.app.stage);
  },
};
