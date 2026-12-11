// 海洋崛起 —— 光影后期（只在 PixiJS 渲染器下生效）
// 每帧的流程：
//   1) 灯光层单独画到一张半分辨率贴图
//   2) 世界层（基地、物体、云；不含水面）画到带透明度的离屏贴图
//   3) 从 1)、2) 里取出发光的东西（灯光、亮窗、霓虹）→ 水面着色器拿它做倒影，然后画水面
//   4) 水面 + 世界层调色后取亮部，做三级高斯模糊，得到泛光
//   5) 合成到屏幕：调色 + 灯光 + 泛光 + 暗角 + 颗粒；文字标签和血条不受影响，照常画在最上面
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
const FX_FINAL = FX_HEAD + FX_SCENE + `
uniform sampler2D uBloomA;
uniform sampler2D uBloomB;
uniform sampler2D uBloomC;
float hash1(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 c = grade(sceneAt(vUV), vUV);
  c = mix(c, vec3(.9, .94, 1.), uFxB.y * .5);                               // 闪电
  c += texture(uLight, vUV).rgb * uFxB.z;                                    // 灯光（叠加）
  vec3 bl = texture(uBloomA, vUV).rgb * .55 + texture(uBloomB, vUV).rgb * .75 + texture(uBloomC, vUV).rgb * .9;
  c += bl * uFxA.x;                                                          // 泛光
  vec2 p = (vUV - .5) * uResA.xy;
  float v = smoothstep(min(uResA.x, uResA.y) * .35, max(uResA.x, uResA.y) * .75, length(p));
  c = mix(c, vec3(.02, 0., .1), v * uFxA.z);                                 // 暗角
  vec3 hi = .85 + .15 * (1. - exp(-(c - .85) / .15));
  c = mix(c, hi, step(.85, c));                                              // 高光柔和收尾，不直接削成纯白
  c += (hash1(vUV * uResA.xy + fract(uEnvA.w) * vec2(37., 91.)) - .5) * uFxA.w;  // 颗粒（顺便消除暗部色带）
  finalColor = vec4(c, 1.);
}`;

window.FX = {
  KEY: 'ocean_rise_fx',
  want: true,      // 玩家的选择（会记住）
  live: false,     // 当前是否在用
  err: null,       // 出过错就不再启用
  autoOff: false,  // 因为帧率低被自动关掉
  force: false,    // 地址里带 ?fx：不自动关
  key: null, list: [], passes: [],
  u: { envA: new Float32Array(4), tint: new Float32Array(4), fxA: new Float32Array(4), fxB: new Float32Array(4), resA: new Float32Array(4) },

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
    } else {
      FX.free();
      PX.wLight.isRenderGroup = false; wd.isRenderGroup = false;
      wd.addChildAt(PX.wLight, wd.getChildIndex(PX.cloudL));
      st.addChildAt(wd, 0);
    }
    PX.waterSpr.renderable = !on;   // 开着时水面由合成着色器垫在世界层下面
    PX.atmo.visible = !on; PX.ovKey = null;
  },
  free() {
    FX.key = null;
    if (PX.waterShader) { PX.waterShader.resources.uLight = PIXI.Texture.EMPTY.source; PX.wU.uFx.value[0] = 0; PX.wU.uFx.value[1] = 0; }
    if (FX.post) { PX.app.stage.removeChild(FX.post); FX.post = null; }
    for (const m of FX.list) { const sh = m.shader; m.destroy(); if (sh) sh.destroy(); }
    FX.list.length = 0; FX.passes.length = 0; FX.refl = null;
    for (const n of ['lightRT', 'sceneRT', 'r1', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2']) if (FX[n]) { FX[n].destroy(true); FX[n] = null; }
  },
  // 贴图和着色器跟着窗口尺寸、渲染分辨率、水面贴图走，变了就重建
  ensure() {
    const rd = PX.app.renderer, W = PX.W, H = PX.H, res = rd.resolution;
    const key = W + 'x' + H + '@' + res + '#' + PX.waterRT.uid;
    if (FX.key === key) return;
    FX.free(); FX.key = key;
    const rt = r => PIXI.RenderTexture.create({ width: W, height: H, resolution: r, antialias: false });
    FX.lightRT = rt(0.5); FX.sceneRT = rt(res); FX.r1 = rt(0.25);
    FX.a1 = rt(0.25); FX.a2 = rt(0.25); FX.b1 = rt(0.125); FX.b2 = rt(0.125); FX.c1 = rt(0.0625); FX.c2 = rt(0.0625);
    const u = FX.u;
    const env = () => ({ uEnvA: { value: u.envA, type: 'vec4<f32>' }, uTint: { value: u.tint, type: 'vec4<f32>' }, uFxA: { value: u.fxA, type: 'vec4<f32>' }, uFxB: { value: u.fxB, type: 'vec4<f32>' }, uResA: { value: u.resA, type: 'vec4<f32>' } });
    const mesh = (fragment, resources) => {
      const m = new PIXI.Mesh({ geometry: PX.quadGeo, shader: PIXI.Shader.from({ gl: { vertex: WATER_VERT, fragment }, resources }) });
      m.scale.set(W, H); FX.list.push(m);
      return m;
    };
    const blur = (src, dst, dx, dy) => FX.passes.push({
      rt: dst,
      mesh: mesh(FX_BLUR, { uTex: src.source, blurU: { uDir: { value: new Float32Array([dx / dst.source.pixelWidth, dy / dst.source.pixelHeight]), type: 'vec2<f32>' } } }),
    });
    const scene = FX.sceneRT.source, light = FX.lightRT.source, water = PX.waterRT.source;
    FX.refl = mesh(FX_REFL, { uScene: scene, uLight: light, fxU: env() });
    FX.passes.push({ rt: FX.a1, mesh: mesh(FX_BRIGHT, { uScene: scene, uLight: light, uWater: water, fxU: env() }) });
    blur(FX.a1, FX.a2, 1, 0); blur(FX.a2, FX.a1, 0, 1);
    blur(FX.a1, FX.b2, 1, 0); blur(FX.b2, FX.b1, 0, 1);
    blur(FX.b1, FX.c2, 1, 0); blur(FX.c2, FX.c1, 0, 1);
    FX.post = mesh(FX_FINAL, { uScene: scene, uLight: light, uWater: water, uBloomA: FX.a1.source, uBloomB: FX.b1.source, uBloomC: FX.c1.source, fxU: env() });
    PX.app.stage.addChildAt(FX.post, 0);
    u.resA[0] = W; u.resA[1] = H; u.resA[2] = 0.25 / FX.a1.source.pixelWidth; u.resA[3] = 0.25 / FX.a1.source.pixelHeight;
    PX.waterShader.resources.uLight = FX.r1.source;
  },
  // 每帧的环境参数（由 PX.draw 在算出昼夜之后调用）
  update(dl) {
    const u = FX.u, w = G.s.world.weather, nf = PX.nightF;
    u.envA[0] = clamp((0.8 - dl) / 0.8, 0, 1); u.envA[1] = nf; u.envA[2] = PX.dusk; u.envA[3] = (PX.T % 97) / 97;
    const t = u.tint;
    if (w === 'storm') { t[0] = 0.118; t[1] = 0.157; t[2] = 0.235; t[3] = 0.25; }
    else if (w === 'rain') { t[0] = 0.235; t[1] = 0.314; t[2] = 0.392; t[3] = 0.12; }
    else { t[0] = 0.3; t[1] = 0.36; t[2] = 0.42; t[3] = w === 'cloudy' ? 0.04 : 0; }
    u.fxA[0] = 0.16 + 0.84 * nf;       // 泛光：白天很淡，夜晚全开
    u.fxA[1] = 0.9 - 0.2 * nf;         // 阈值：白天只有接近纯白的高光，夜晚放宽到亮着的窗
    u.fxA[2] = 0.32 + 0.1 * nf;        // 暗角
    u.fxA[3] = 0.018 + 0.014 * nf;     // 颗粒
    u.fxB[0] = 0.55; u.fxB[1] = G.flash || 0; u.fxB[2] = 1; u.fxB[3] = PX.waterSpr.visible ? 1 : 0;
    const f = PX.wU.uFx.value;
    f[0] = (0.25 + 0.75 * nf) * clamp(1 - PX.lift / 40, 0, 1);   // 灯光倒影：夜晚明显，白天只剩一点
    f[1] = 1 + 2.5 * nf;                                           // 日月光带（月光暗，要多给一些才看得见）
  },
  // 代替 app.renderer.render(app.stage)
  render() {
    const rd = PX.app.renderer;
    try {
      FX.ensure();
      rd.render({ container: PX.wLight, target: FX.lightRT, clearColor: [0, 0, 0, 0] });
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
