// 海洋崛起 —— 操作和战斗的音效（输出接在 audio.js 的总线上）
// 平时用 sc/audio/sfx.mp3 里录好的（所有音效拼成一个文件，js/audio_data.js 记着每个在哪、多大声）；没取到时用下面的配方实时合成。
//   sfx('pickup', { x, y })   在世界坐标 (x, y) 处响一声：越靠画面边上越偏左 / 右，跑出画面、镜头拉远就变轻
//   sfx('click')              不给坐标 = 界面的声音，居中
//   其他参数：delay 晚几秒响、vol 再乘一个音量、k 变体（打捞：wood 木 / metal 铁 / glass 玻璃 / data 数据）
// 每种声音有最短间隔，连续打捞、多门炮齐射、8 倍速时不会糊成一片；同时在响的数量也有上限。
'use strict';

window.Sfx = {
  MAX: 24, live: [], last: {},
  // [音量, 最短间隔（秒）, 大约多长（秒）]
  LV: {
    click: [0.5, 0.04, 0.1], deny: [0.6, 0.12, 0.3],
    cast: [1, 0.08, 0.3], splash: [0.6, 0.08, 0.4], pickup: [0.7, 0.07, 0.4], catch: [0.7, 0.1, 0.4], miss: [0.6, 0.2, 0.3],
    place: [0.8, 0.06, 0.4], tile: [0.6, 0.05, 0.2], done: [0.7, 0.25, 1.2], demolish: [0.7, 0.1, 0.8], craft: [0.7, 0.12, 0.5], turn: [0.7, 0.3, 1.2],
    research: [0.8, 0.3, 1.6], relic: [0.9, 0.5, 2.6], rescue: [0.8, 0.2, 0.9], trade: [0.6, 0.1, 0.5], horn: [0.7, 0.8, 1.6],
    warn: [0.7, 2, 0.6], alarm: [0.8, 1.5, 1.2],
    bow: [0.6, 0.09, 0.3], cannon: [0.65, 0.09, 0.7], missile: [0.8, 0.12, 0.9], drone: [0.9, 0.09, 0.3], plasma: [0.8, 0.12, 0.7], enemy: [0.75, 0.09, 0.6],
    hit: [0.6, 0.09, 0.4], hurt: [0.8, 0.12, 0.5], column: [0.6, 0.1, 0.7], explode: [0.62, 0.2, 1.8],
    win: [0.8, 1, 1.8], lose: [0.8, 1, 2.2], thunder: [0.9, 0.8, 3],
    pdc: [0.9, 0.09, 0.3], rail: [0.65, 0.09, 0.7], emp: [0.8, 0.12, 0.7], lance: [0.8, 0.12, 0.8], cat: [0.7, 2, 0.6],   // 这几个只有录好的
  },
  // 没有录好的声音时，第二部的武器借用相近的合成音
  ALIAS: { pdc: 'drone', rail: 'cannon', emp: 'plasma', lance: 'plasma', cat: 'warn' },

  // ------------------------------------------------------------ 录好的
  buf: null, off: 0, _v: {},
  load() {
    const d = window.Beds && Beds.on && AUDIO_DATA.sfx;
    if (!d || !d.src || Sfx.buf || Sfx._loading || !/^http/.test(location.protocol)) return;   // 双击打开时读不了文件，用合成的
    Sfx._loading = true;
    fetch(d.src).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => new Promise((y, n) => Snd.ctx.decodeAudioData(b, y, n))).then(b => {
      // 各家浏览器解 MP3，开头多出来的空白不一样长：找到对时用的短音，算出差多少
      const x = b.getChannelData(0), n = Math.min(x.length, b.sampleRate); let i = 0;
      while (i < n && Math.abs(x[i]) < 0.2) i++;
      if (i >= n) throw new Error('没有对时音');
      Sfx.off = i / b.sampleRate - d.sync; Sfx.buf = b;
    }).catch(e => { console.warn('[海洋崛起] 音效文件没取到，用合成的：', e); }).then(() => { Sfx._loading = false; });
  },
  // 放一个录好的：同一种有几个版本就换着放。没有返回 false
  clip(name, dest, at, vol) {
    const L = Sfx.buf && AUDIO_DATA.sfx.clips[name];
    if (!L) return false;
    let i = Math.floor(Math.random() * L.length);
    if (L.length > 1 && i === Sfx._v[name]) i = (i + 1) % L.length;
    Sfx._v[name] = i;
    const c = Snd.ctx, s = c.createBufferSource(), g = c.createGain(), [t, d, k] = L[i];
    s.buffer = Sfx.buf; g.gain.value = k * vol; s.connect(g); g.connect(dest); s.start(at, Math.max(0, t + Sfx.off - 0.001), d + 0.004);
    return true;
  },

  play(name, p) {
    p = p || {};
    const file = name === 'pickup' ? 'pickup_' + (p.k || 'wood') : name, rec = !!Sfx.buf && !!AUDIO_DATA.sfx.clips[file];
    if (!rec) name = Sfx.ALIAS[name] || name;
    const L = Sfx.LV[name];
    if (!L || !Snd.ready || Snd.cfg.mute || !(Snd.cfg.sfx > 0) || Snd.ctx.state !== 'running') return;
    if (window.Cut && Cut.on) return;                       // 过场动画有自己的声音
    const c = Snd.ctx, now = c.currentTime;
    const at = now + 0.005 + (p.delay || 0);
    if (at - (Sfx.last[name] === undefined ? -9 : Sfx.last[name]) < L[1] && at >= Sfx.last[name] - 3) return;
    let v = (rec ? 1 : L[0]) * (p.vol === undefined ? 1 : p.vol), pan = 0;   // 录好的已经按合成音的响度校准过
    if (p.x !== undefined) {
      const s = Sfx.place(p.x, p.y);
      if (!s) return;
      v *= s.v; pan = s.pan;
    }
    Sfx.live = Sfx.live.filter(t => t > now);
    if (Sfx.live.length >= Sfx.MAX) return;
    Sfx.last[name] = at; Sfx.live.push(at + L[2]);
    const g = c.createGain(); g.gain.value = v;
    if (pan && c.createStereoPanner) { const s = c.createStereoPanner(); s.pan.value = pan; g.connect(s); s.connect(Snd.sfxBus); } else g.connect(Snd.sfxBus);
    if (rec) Sfx.clip(file, g, at, 1); else Sfx.R[name]({ c, out: g, nb: Sfx.noise(c) }, at, p);
  },
  // 世界坐标 → 左右位置和远近；离得太远返回 null
  place(x, y) {
    const q = R.P(x, y, 0), dx = (q.x - R.W / 2) / (R.W / 2), dy = (q.y - R.H / 2) / (R.H / 2), off = Math.max(Math.abs(dx), Math.abs(dy)) - 1;
    if (!(off < 2.5)) return null;
    return { v: (off > 0 ? 1 / (1 + off * 2.4) : 1) * clamp(0.62 + R.cam.zoom * 0.25, 0.62, 1.05), pan: clamp(dx * 0.65, -0.8, 0.8) };
  },
  noise(c) { // 白噪声（音乐那边的噪声偏闷，打击声要亮一点的）
    if (Sfx._nb && Sfx._nb.sampleRate === c.sampleRate) return Sfx._nb;
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return Sfx._nb = b;
  },

  // ------------------------------------------------------------ 零件
  // 一个音：f 起始频率、d 时长、v 音量；p.to 滑到哪、p.gl 滑多久、p.a 起音、p.type 波形、p.lp 低通
  tone(o, t, f, d, v, p) {
    const c = o.c, os = c.createOscillator(), g = c.createGain(), a = (p && p.a) || 0.004;
    p = p || {};
    os.type = p.type || 'sine'; os.frequency.setValueAtTime(f, t);
    if (p.to) os.frequency.exponentialRampToValueAtTime(p.to, t + (p.gl || d));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    let n = os;
    if (p.lp) { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = p.lp; os.connect(b); n = b; }
    n.connect(g); g.connect(o.out); os.start(t); os.stop(t + a + d + 0.03);
  },
  // 一段过了滤波的噪声：f → p.to 是滤波频率
  hiss(o, t, f, d, v, p) {
    const c = o.c, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), a = (p && p.a) || 0.004;
    p = p || {};
    s.buffer = o.nb; s.loop = true;
    b.type = p.type || 'bandpass'; b.Q.value = p.q || 0.8; b.frequency.setValueAtTime(f, t);
    if (p.to) b.frequency.exponentialRampToValueAtTime(p.to, t + (p.gl || d));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    s.connect(b); b.connect(g); g.connect(o.out); s.start(t, Math.random()); s.stop(t + a + d + 0.03);
  },
  bell(o, t, f, d, v) { Sfx.tone(o, t, f, d, v); Sfx.tone(o, t, f * 2.01, d * 0.5, v * 0.28); Sfx.tone(o, t, f * 3.98, d * 0.22, v * 0.12); },
  clank(o, t, f, v) { Sfx.tone(o, t, f, 0.16, v, { type: 'triangle' }); Sfx.tone(o, t, f * 1.51, 0.11, v * 0.6); Sfx.tone(o, t, f * 2.33, 0.07, v * 0.4); },

  // ------------------------------------------------------------ 配方
  R: {
    click(o, t) { Sfx.tone(o, t, 1250, 0.04, 0.2, { to: 880, type: 'triangle' }); Sfx.hiss(o, t, 3800, 0.02, 0.1); },
    deny(o, t) { Sfx.tone(o, t, 208, 0.08, 0.3, { type: 'square', lp: 900 }); Sfx.tone(o, t + 0.1, 165, 0.13, 0.3, { type: 'square', lp: 900 }); },
    // ---- 打捞、钓鱼
    cast(o, t) { Sfx.hiss(o, t, 700, 0.2, 0.3, { to: 2600, q: 1.2, a: 0.05 }); Sfx.tone(o, t, 300, 0.12, 0.07, { to: 520 }); },
    splash(o, t) { Sfx.hiss(o, t, 1800, 0.3, 0.32, { to: 500, q: 0.7 }); Sfx.hiss(o, t, 4600, 0.14, 0.1); Sfx.tone(o, t, 210, 0.12, 0.14, { to: 110 }); },
    pickup(o, t, p) {
      const k = p.k || 'wood';
      if (k === 'data') { [1174.7, 1396.9, 1760, 2349.3].forEach((f, i) => Sfx.bell(o, t + i * 0.055, f, 0.32, 0.13)); return; }
      if (k === 'metal') { Sfx.clank(o, t, 620, 0.16); Sfx.clank(o, t + 0.075, 830, 0.12); Sfx.hiss(o, t, 3200, 0.05, 0.1); return; }
      if (k === 'glass') { Sfx.tone(o, t, 2100, 0.16, 0.13); Sfx.tone(o, t + 0.05, 2790, 0.13, 0.1); Sfx.hiss(o, t, 1400, 0.12, 0.08, { to: 600 }); return; }
      Sfx.tone(o, t, 420, 0.06, 0.32, { to: 330, type: 'triangle' }); Sfx.tone(o, t + 0.075, 560, 0.07, 0.3, { to: 440, type: 'triangle' }); Sfx.hiss(o, t, 1500, 0.05, 0.14);
    },
    catch(o, t) { Sfx.tone(o, t, 420, 0.09, 0.26, { to: 880 }); Sfx.tone(o, t + 0.09, 880, 0.13, 0.17, { to: 1180 }); Sfx.hiss(o, t, 2000, 0.25, 0.2, { to: 700, q: 0.7 }); },
    miss(o, t) { Sfx.tone(o, t, 520, 0.2, 0.17, { to: 260, type: 'triangle' }); Sfx.hiss(o, t, 1000, 0.18, 0.14, { to: 420 }); },
    // ---- 建造
    place(o, t) { Sfx.tone(o, t, 120, 0.16, 0.6, { to: 56 }); Sfx.hiss(o, t, 1000, 0.1, 0.36, { to: 300, type: 'lowpass' }); Sfx.clank(o, t + 0.03, 520, 0.09); },
    tile(o, t) { Sfx.tone(o, t, 190, 0.07, 0.36, { to: 125, type: 'triangle' }); Sfx.hiss(o, t, 1500, 0.04, 0.2); Sfx.hiss(o, t + 0.03, 1700, 0.12, 0.08, { to: 700 }); },
    done(o, t) { Sfx.bell(o, t, 587.3, 0.5, 0.2); Sfx.bell(o, t + 0.12, 880, 0.75, 0.2); Sfx.hiss(o, t, 3600, 0.32, 0.06, { to: 1700, a: 0.03 }); },
    demolish(o, t) { Sfx.hiss(o, t, 1400, 0.5, 0.5, { to: 200, type: 'lowpass' }); Sfx.tone(o, t, 95, 0.25, 0.4, { to: 48 }); for (let i = 0; i < 4; i++) Sfx.clank(o, t + 0.05 + i * 0.09 + Math.random() * 0.04, 360 + Math.random() * 520, 0.08); },
    craft(o, t) { for (let i = 0; i < 3; i++) { Sfx.clank(o, t + i * 0.13, 900 + i * 60, 0.13); Sfx.hiss(o, t + i * 0.13, 2600, 0.03, 0.16); } },
    turn(o, t) { Sfx.tone(o, t, 62, 0.9, 0.34, { to: 48, a: 0.15, type: 'sawtooth', lp: 260 }); Sfx.hiss(o, t, 420, 0.9, 0.28, { to: 800, a: 0.2, q: 0.6 }); },
    // ---- 好消息
    research(o, t) { [587.3, 698.5, 880, 1174.7, 1318.5].forEach((f, i) => Sfx.bell(o, t + i * 0.09, f, 0.75, 0.15)); },
    relic(o, t) { for (const f of [146.8, 220, 329.6]) Sfx.tone(o, t, f, 1.9, 0.12, { a: 0.3, type: 'triangle' }); [880, 1318.5, 1760, 2093, 2637].forEach((f, i) => Sfx.bell(o, t + 0.25 + i * 0.17, f, 0.8, 0.07)); },
    rescue(o, t) { Sfx.tone(o, t, 440, 0.4, 0.17, { type: 'triangle', a: 0.02 }); Sfx.tone(o, t + 0.17, 587.3, 0.6, 0.19, { type: 'triangle', a: 0.02 }); Sfx.tone(o, t + 0.17, 293.7, 0.6, 0.12, { a: 0.03 }); },
    trade(o, t) { Sfx.bell(o, t, 1568, 0.2, 0.13); Sfx.bell(o, t + 0.09, 2093, 0.32, 0.13); },
    horn(o, t) { for (const f of [98, 147.2]) Sfx.tone(o, t, f, 1.3, 0.24, { type: 'sawtooth', lp: 520, a: 0.14 }); },
    // ---- 警告
    warn(o, t) { Sfx.tone(o, t, 740, 0.22, 0.2); Sfx.tone(o, t + 0.2, 587.3, 0.32, 0.2); },
    alarm(o, t) { for (let i = 0; i < 3; i++) { Sfx.tone(o, t + i * 0.36, 466, 0.16, 0.26, { type: 'square', lp: 1300, a: 0.01 }); Sfx.tone(o, t + i * 0.36 + 0.17, 349, 0.16, 0.26, { type: 'square', lp: 1300, a: 0.01 }); } },
    // ---- 开火
    bow(o, t) { Sfx.tone(o, t, 330, 0.12, 0.3, { to: 200, type: 'sawtooth', lp: 1400 }); Sfx.hiss(o, t, 2400, 0.15, 0.2, { to: 900, q: 1.5 }); },
    cannon(o, t) { Sfx.tone(o, t, 150, 0.36, 0.85, { to: 42 }); Sfx.hiss(o, t, 1800, 0.42, 0.8, { to: 160, type: 'lowpass' }); Sfx.hiss(o, t, 3000, 0.05, 0.3); },
    missile(o, t) { Sfx.hiss(o, t, 420, 0.7, 0.6, { to: 2400, a: 0.08, q: 0.9 }); Sfx.tone(o, t, 90, 0.6, 0.26, { to: 190, type: 'sawtooth', lp: 700, a: 0.03 }); },
    drone(o, t) { Sfx.tone(o, t, 1500, 0.13, 0.15, { to: 420, type: 'sawtooth', lp: 3200 }); Sfx.tone(o, t, 2200, 0.09, 0.07, { to: 640, type: 'square', lp: 4000 }); },
    plasma(o, t) { Sfx.tone(o, t, 250, 0.5, 0.45, { to: 66, type: 'sawtooth', lp: 900 }); Sfx.tone(o, t, 1800, 0.3, 0.12, { to: 300 }); Sfx.hiss(o, t, 5000, 0.4, 0.22, { to: 900 }); },
    enemy(o, t) { Sfx.tone(o, t, 122, 0.28, 0.6, { to: 46 }); Sfx.hiss(o, t, 1100, 0.3, 0.55, { to: 190, type: 'lowpass' }); },
    // ---- 落点
    hit(o, t) { Sfx.tone(o, t, 240, 0.12, 0.36, { to: 90, type: 'triangle' }); Sfx.hiss(o, t, 2600, 0.14, 0.4, { to: 700 }); Sfx.clank(o, t, 880, 0.06); },
    hurt(o, t) { Sfx.tone(o, t, 96, 0.22, 0.65, { to: 48 }); Sfx.hiss(o, t, 900, 0.26, 0.6, { to: 220, type: 'lowpass' }); Sfx.tone(o, t + 0.04, 310, 0.2, 0.06, { to: 250, type: 'sawtooth', lp: 900 }); },
    column(o, t) { Sfx.hiss(o, t, 950, 0.55, 0.5, { to: 280, a: 0.02, q: 0.6 }); Sfx.hiss(o, t + 0.02, 3600, 0.4, 0.17, { to: 1800, a: 0.03 }); Sfx.tone(o, t, 92, 0.2, 0.3, { to: 50 }); },
    explode(o, t) { Sfx.tone(o, t, 112, 1.1, 0.9, { to: 27 }); Sfx.hiss(o, t, 2400, 1.3, 1, { to: 90, type: 'lowpass' }); Sfx.hiss(o, t, 5000, 0.2, 0.3, { to: 1200 }); for (let i = 0; i < 4; i++) Sfx.clank(o, t + 0.35 + i * 0.17 + Math.random() * 0.1, 300 + Math.random() * 500, 0.04); },
    // ---- 胜负、雷
    win(o, t) { [293.7, 440, 587.3, 740, 880].forEach((f, i) => { Sfx.tone(o, t + i * 0.13, f, i > 3 ? 0.95 : 0.24, 0.2, { type: 'sawtooth', lp: 1700, a: 0.015 }); Sfx.tone(o, t + i * 0.13, f / 2, i > 3 ? 0.95 : 0.24, 0.14, { type: 'triangle', a: 0.015 }); }); },
    lose(o, t) { [293.7, 233.1, 220, 146.8].forEach((f, i) => Sfx.tone(o, t + i * 0.34, f, i > 2 ? 1.2 : 0.42, 0.26, { type: 'triangle', a: 0.03 })); Sfx.tone(o, t + 1.02, 73.4, 1.2, 0.3, { a: 0.05 }); },
    thunder(o, t) { Sfx.hiss(o, t, 5000, 0.14, 0.4, { to: 900 }); Sfx.hiss(o, t + 0.03, 900, 2.6, 0.95, { to: 60, type: 'lowpass', a: 0.06 }); Sfx.tone(o, t + 0.05, 56, 2.2, 0.5, { to: 30, a: 0.1 }); },
  },
};
