// 海洋崛起 —— 建成亮相
// 某种建筑第一次建成：全屏闪现它的高清全景和名字，约 1.5 秒，不暂停游戏，点一下或按 ESC 跳过。
// 之后再建成同种建筑：只在原地闪一下（特效 shine，两种渲染器的 drawFx 各画各的）。
// 全景图在 sc/zhou/art/（tools/build_zhou.py 生成）；没有这张图的建筑（第二部、?oldart、?noart）把游戏里的画面放大烘焙一张顶上。
'use strict';

window.Reveal = {
  q: [], on: false, _t: 0, _img: {}, HOLD: 1500, FADE: 300,

  el() { return document.getElementById('reveal'); },
  // 高清全景图的地址；没有返回 null
  src(type) { const L = !P2() && D.BUILD[type] && D.BUILD[type].like; if (L && (window.A && A.d && A.d.artZ || []).indexOf(type) < 0) type = L[0]; return window.A && A.z && !P2() && (A.d.artZ || []).indexOf(type) >= 0 ? `sc/zhou/art/bld_${type}.webp` : null; },
  // 放下建筑时就先把图读进来，建成时才不用等
  preload(type) {
    const u = Reveal.src(type);
    if (u && !Reveal._img[type]) { const i = new Image(); i.src = u; Reveal._img[type] = i; }
  },
  // 现在能不能弹全屏：标题画面、过场动画、弹窗开着的时候不弹
  ok() {
    const m = document.getElementById('modal');
    return !!Reveal.el() && !(window.UI && UI.inTitle) && !(window.Cut && Cut.on) && !(m && !m.classList.contains('hidden')) && !G.launchT;
  },
  // 建成时由 Sim.construct 调用
  done(b) {
    const s = G.s, d = bdef(b);
    const seen = s.seenBuilt || (s.seenBuilt = {});
    const first = !seen[b.type];
    seen[b.type] = 1;
    G.fx.push({ type: 'shine', x: s.base.x + b.x + d.w / 2, y: s.base.y + b.y + d.h / 2, w: d.w, h: d.h, ht: d.ht, life: 0.9, max: 0.9 });
    if (!first || !Reveal.ok() || Reveal.q.length >= 3) return;
    Reveal.q.push({ type: b.type, rot: b.rot ? 1 : 0, id: b.id });
    if (!Reveal.on) Reveal.next();
  },
  // 没有高清图：把游戏里的画面放大画一张
  bake(o) {
    try {
      const d = rdef(o.type, o.rot), fb = { id: o.id % 3, type: o.type, rot: o.rot, x: 0, y: 0, on: true, eff: 1, staff: d.workers || 0 };
      let cv = PX.bakeRaw(C2.bldBox(o.type, o.rot), 4, false, () => C2.drawBuilding(fb, 0, 0)).cv;
      const c = PX.cropBox([cv]);
      if (c) { const nc = document.createElement('canvas'); nc.width = c.w; nc.height = c.h; nc.getContext('2d').drawImage(cv, -c.x, -c.y); cv = nc; }
      return cv.toDataURL('image/png');
    } catch (e) { console.warn('[海洋崛起] 建成亮相的画面烘焙失败：', e); return null; }
  },
  next() {
    const o = Reveal.q.shift(), el = Reveal.el();
    if (!o || !Reveal.ok()) { Reveal.q.length = 0; Reveal.on = false; return; }
    const hi = Reveal.src(o.type), url = hi || Reveal.bake(o);
    if (!url) { Reveal.next(); return; }
    Reveal.on = true;
    const d = D.BUILD[o.type], img = document.getElementById('reveal-img');
    let started = false;
    const show = () => {
      if (started) return;
      started = true; clearTimeout(Reveal._t);
      if (!Reveal.ok()) { Reveal.q.length = 0; Reveal.on = false; return; }
      document.getElementById('reveal-name').textContent = d.name;
      document.getElementById('reveal-desc').textContent = String(d.desc || '').split(/[。；]/)[0];
      el.style.setProperty('--rv-img', `url("${url}")`);
      // 烘焙顶替的图分辨率低，不往大里拉：最多按它本来的大小显示
      const st = img.parentNode;
      st.style.maxWidth = hi ? '' : img.naturalWidth + 'px'; st.style.maxHeight = hi ? '' : img.naturalHeight + 'px';
      el.className = ''; void el.offsetWidth; el.className = 'show';   // 重新触发动画
      Reveal._t = setTimeout(Reveal.close, Reveal.HOLD);
    };
    img.onload = show;
    img.onerror = () => { if (!started) { started = true; clearTimeout(Reveal._t); Reveal.on = false; Reveal.next(); } };
    Reveal._t = setTimeout(() => { if (!started) { started = true; img.onload = img.onerror = null; Reveal.on = false; Reveal.next(); } }, 1200);   // 图 1.2 秒还没来就算了，不补放
    img.src = url;
    if (img.complete && img.naturalWidth) show();
  },
  close() {
    const el = Reveal.el();
    clearTimeout(Reveal._t);
    if (!Reveal.on || !el) return;
    el.classList.add('out');
    Reveal._t = setTimeout(() => { el.className = 'hidden'; Reveal.on = false; Reveal.next(); }, Reveal.FADE);
  },
  init() {
    const el = Reveal.el();
    if (!el) return;
    el.addEventListener('click', () => Reveal.close());
    window.addEventListener('keydown', e => { if (Reveal.on && e.key === 'Escape') { e.stopPropagation(); Reveal.close(); } }, true);
  },
};
document.addEventListener('DOMContentLoaded', Reveal.init);
