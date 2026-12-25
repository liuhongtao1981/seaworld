// 海洋崛起 —— 用声音文件播放的配乐和环境声（sc/audio/，索引在 js/audio_data.js，由 tools/build_av.py 生成）
//   放哪一首、每种环境声多大，由 audio.js 的 Snd.update 决定；这里只管下载、淡入淡出、循环。
//   · 用到哪首才下载哪首；下载不了、超过 12 秒还放不出来，就先用原来的合成声音顶着
//   · 循环：快放完时开第二个播放器从头放，两边交叉淡化 xf 秒；xf = 0 的只放一遍
//   · 用 <audio> 播，不解码进内存（一首三分钟的曲子解开要 70 MB）；双击 index.html 打开也能响
// 地址加 ?synth 全部用合成的。
'use strict';

window.Beds = {
  on: !!window.AUDIO_DATA && !!(AUDIO_DATA.music && AUDIO_DATA.music.day) && typeof Audio !== 'undefined' && !/[?&]synth\b/.test(location.search),
  all: {}, open: false, mute: false, _t: 0,

  // 浏览器允许出声之后调用（第一次点击 / 按键）
  unlock() {
    if (!Beds.on) return;
    for (const k in Beds.all) { const b = Beds.all[k]; if (b.st === 'gate') b.st = 'idle'; }
    if (Beds.open) return;
    Beds.open = true; Beds._t = performance.now();
    setInterval(Beds.tick, 50);
  },
  bed(kind, k) {
    const id = kind + ':' + k, d = Beds.on && AUDIO_DATA[kind][k];
    if (!d) return null;
    return Beds.all[id] || (Beds.all[id] = { d, st: 'idle', v: 0, to: 0, tc: 1.5, a: null, b: null, since: 0 });
  },
  // 设定一条的音量（0–1）和多久淡过去。返回 true = 这条归声音文件管，合成的那份应该收掉
  set(kind, k, vol, tc) {
    const b = Beds.bed(kind, k);
    if (!b || b.st === 'bad') return false;
    b.to = clamp(vol, 0, 1); b.tc = tc || 1.5;
    if (!b.to) return true;
    if (b.st === 'idle') Beds.start(b);
    return b.st === 'play' || b.st === 'done' || (b.st === 'load' && performance.now() - b.since < 12000);
  },
  // 配乐同时只有一首：放 k，其余淡出。k = null 全部淡出
  music(k, vol, tc) {
    for (const id in Beds.all) if (id.startsWith('music:') && id !== 'music:' + k) { Beds.all[id].to = 0; Beds.all[id].tc = tc || 1.5; }
    return k ? Beds.set('music', k, vol, tc) : Beds.on;
  },
  // 先下载着，不出声
  prefetch(kind, k) { const b = Beds.bed(kind, k); if (b && !b.url && !b.getting) Beds.grab(b); },
  // 整首取下来留在内存里（压缩的，几 MB）：循环的时候不用再下载，也不依赖服务器支持断点
  grab(b) {
    b.getting = true;
    if (!/^http/.test(location.protocol)) return;
    fetch(b.d.src).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(x => { b.url = URL.createObjectURL(x); }).catch(() => { b.getting = false; });
  },
  el(b) {
    const e = new Audio(b.url || b.d.src);
    e.preload = 'auto'; e.volume = 0; e.muted = Beds.mute;
    return e;
  },
  start(b) {
    if (!Beds.open || document.hidden) return;
    b.st = 'load'; b.since = performance.now();
    const e = b.a = Beds.el(b);
    e.onplaying = () => { if (b.a === e && b.st === 'load') b.st = 'play'; };
    e.onerror = () => { if (b.a === e) { console.warn('[海洋崛起] 声音文件放不出来，改用合成的：' + b.d.src); b.st = 'bad'; } };
    Beds.play(b, e);
  },
  play(b, e) {
    const p = e.play();
    if (p && p.catch) p.catch(x => { if (x && x.name === 'NotAllowedError' && b.a === e) { b.st = 'gate'; b.a = null; } });
  },
  drop(e) { if (!e) return; e.onplaying = e.onerror = null; e.pause(); e.removeAttribute('src'); try { e.load(); } catch (x) { /* 忽略 */ } },
  tick() {
    const now = performance.now(), dt = Math.min(1, (now - Beds._t) / 1000);
    Beds._t = now;
    if (document.hidden) return;
    for (const id in Beds.all) {
      const b = Beds.all[id], a = b.a;
      b.v += (b.to - b.v) * (1 - Math.exp(-dt / (b.tc / 2)));
      if (Math.abs(b.to - b.v) < 0.003) b.v = b.to;
      if (!a) continue;
      if (b.v === 0 && b.to === 0) {                       // 淡没了：配乐停在原地下次接着放；只放一遍的收掉，下次从头来
        if (b.st === 'load' || !b.d.xf) { Beds.drop(a); Beds.drop(b.b); b.a = b.b = null; b.st = 'idle'; }
        else { if (!a.paused) a.pause(); if (b.b && !b.b.paused) b.b.pause(); }
        continue;
      }
      if (b.st !== 'play') continue;
      if (a.paused && !a.ended) Beds.play(b, a);
      const t = a.currentTime, len = Math.min(b.d.len, a.duration || b.d.len), xf = b.d.xf;
      if (t > len * 0.4 && !b.url && !b.getting) Beds.grab(b);
      if (!xf) { if (a.ended) b.st = 'done'; a.volume = b.v; continue; }
      if (!b.b && (t > len - xf || a.ended)) { b.b = Beds.el(b); Beds.play(b, b.b); }
      let g = 1;
      if (b.b) {
        if (b.b.paused && !b.b.ended) Beds.play(b, b.b);
        const u = a.ended ? 1 : clamp(b.b.currentTime / xf, 0, 1);
        g = Math.cos(u * Math.PI / 2);
        b.b.volume = clamp(b.v * Math.sin(u * Math.PI / 2), 0, 1);
        if (u >= 1 && b.b.currentTime > 0) { Beds.drop(a); b.a = b.b; b.b = null; continue; }
      }
      a.volume = clamp(b.v * g, 0, 1);
    }
  },
  setMute(m) { Beds.mute = m; for (const id in Beds.all) for (const e of [Beds.all[id].a, Beds.all[id].b]) if (e) e.muted = m; },
  // 切到别的标签页：全停；回来由 tick 接着放
  hide() { for (const id in Beds.all) for (const e of [Beds.all[id].a, Beds.all[id].b]) if (e) e.pause(); },
};
