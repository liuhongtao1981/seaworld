// 海洋崛起 —— 背景音乐与环境声：决定现在该放什么、多大声
// 平时放 sc/audio/ 里的声音文件（audio_files.js）；文件没有、放不出来时，用下面这套 Web Audio 实时合成的顶上。
// 主题：末日之后的海上求生。孤独、空旷，但留着一点希望。
//   · 环境声：海浪、风、雨，远处偶尔传来的浮标钟
//   · 音乐：D 小调的慢速铺底和弦 + 稀疏的"八音盒"旋律（白天）；有电之后，夜里加入合成器琶音（赛博朋克的一面）
//   · 随游戏状态变化：昼夜、天气、战斗（鼓点与紧张的和声）、升空（转为 D 大调）
// 浏览器规定必须在用户第一次点击/按键之后才能发声，所以音乐从你点下"新的旅程"那一刻开始。
'use strict';

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// 和弦进行：pad 为铺底和弦的音，bass 为低音根音（MIDI 音高）
const PROGS = {
  day: [ // Dm9 – B♭maj7 – Fmaj7 – C6/9：忧伤里带着暖意
    { pad: [50, 57, 64, 65], bass: 38 }, { pad: [46, 53, 57, 62], bass: 34 }, { pad: [53, 60, 64, 69], bass: 41 }, { pad: [48, 55, 62, 64], bass: 36 }],
  night: [ // Dm – Gm7 – B♭maj7 – Asus4：更暗、更空
    { pad: [50, 57, 62, 65], bass: 38 }, { pad: [43, 50, 58, 65], bass: 31 }, { pad: [46, 53, 57, 62], bass: 34 }, { pad: [45, 52, 57, 62], bass: 33 }],
  tense: [ // Dm – Dm/C – B♭ – A：下行低音，属和弦带来紧张感（暴风雨、战斗）
    { pad: [50, 57, 62, 65], bass: 38 }, { pad: [48, 57, 62, 65], bass: 36 }, { pad: [46, 53, 58, 62], bass: 34 }, { pad: [45, 52, 57, 61], bass: 33 }],
  launch: [ // D – A – Bm – G：升空时转入大调
    { pad: [50, 57, 62, 66], bass: 38 }, { pad: [45, 52, 61, 64], bass: 33 }, { pad: [47, 54, 59, 62], bass: 35 }, { pad: [43, 50, 59, 62], bass: 31 }],
  void: [ // Dsus2 – B♭(#11) – Gm(add9) – Asus4：没有三音的空和弦，冷而空（过场动画里的太空）
    { pad: [50, 57, 64, 69], bass: 38 }, { pad: [46, 53, 64, 69], bass: 34 }, { pad: [43, 50, 57, 62], bass: 31 }, { pad: [45, 52, 57, 62], bass: 33 }],
};
const SCALE_MINOR = [0, 2, 3, 5, 7, 8, 10], SCALE_MAJOR = [0, 2, 4, 5, 7, 9, 11];
// 主题旋律：每个和弦 16 个半拍，[位置, 音高, 力度]
const THEME = [
  [[0, 69, 0.8], [4, 74, 0.9], [8, 77, 1], [12, 76, 0.7]],
  [[0, 74, 0.9], [4, 70, 0.7], [8, 74, 0.8], [12, 72, 0.8]],
  [[0, 69, 0.8], [4, 72, 0.8], [8, 77, 1], [10, 76, 0.6], [12, 72, 0.8]],
  [[0, 67, 0.8], [4, 72, 0.8], [8, 76, 0.9], [12, 74, 1]],
];

window.Snd = {
  ctx: null, ready: false, KEY: 'ocean_rise_audio',
  cfg: { music: 0.55, amb: 0.5, sfx: 0.7, mute: false },
  beat: 60 / 66, stepI: 0, nextT: 0, mood: 'day', arpLv: 0, battleLv: 0, mel: 7, _u: 0,

  init() {
    try { Object.assign(Snd.cfg, JSON.parse(localStorage.getItem(Snd.KEY) || '{}')); } catch (e) { /* 用默认值 */ }
    const go = () => Snd.unlock();
    window.addEventListener('pointerdown', go, true);
    window.addEventListener('keydown', go, true);
    document.addEventListener('visibilitychange', () => {
      if (!Snd.ctx) return;
      if (document.hidden) { Snd.ctx.suspend(); Beds.hide(); } else Snd.ctx.resume();
    });
  },
  save() { try { localStorage.setItem(Snd.KEY, JSON.stringify(Snd.cfg)); } catch (e) { /* 忽略 */ } },
  setMusic(v) { Snd.cfg.music = clamp(+v, 0, 1); Snd.save(); Snd._u = 0; },
  setAmb(v) { Snd.cfg.amb = clamp(+v, 0, 1); Snd.save(); Snd._u = 0; },
  setSfx(v) { Snd.cfg.sfx = clamp(+v, 0, 1); Snd.save(); if (Snd.ready) Snd.sfxBus.gain.value = Snd.cfg.sfx; },
  toggleMute() { Snd.cfg.mute = !Snd.cfg.mute; Snd.save(); Beds.setMute(Snd.cfg.mute); if (Snd.ready) Snd.master.gain.setTargetAtTime(Snd.cfg.mute ? 0 : 1, Snd.ctx.currentTime, 0.05); return Snd.cfg.mute; },

  unlock() {
    Beds.mute = Snd.cfg.mute; Beds.unlock();
    if (Snd.ctx) { if (Snd.ctx.state === 'suspended' && !document.hidden) Snd.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { Snd.ctx = new AC(); Snd.build(); } catch (e) { console.warn('[海洋崛起] 音频初始化失败：', e); Snd.ctx = null; return; }
    Snd.ready = true;
    if (window.Sfx) Sfx.load();
    Snd.nextT = Snd.ctx.currentTime + 0.3;
    setInterval(Snd.schedule, 100);
  },

  // ------------------------------------------------------------ 信号链
  build() {
    const c = Snd.ctx, G_ = v => { const g = c.createGain(); g.gain.value = v; return g; };
    Snd.master = G_(Snd.cfg.mute ? 0 : 1);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.02; comp.release.value = 0.4;
    Snd.master.connect(comp); comp.connect(c.destination);
    Snd.an = c.createAnalyser(); Snd.an.fftSize = 2048; comp.connect(Snd.an); // 仅用于测量输出电平
    Snd.musicBus = G_(Snd.cfg.music); Snd.musicBus.connect(Snd.master);
    Snd.ambBus = G_(Snd.cfg.amb); Snd.ambBus.connect(Snd.master);
    Snd.sfxBus = G_(Snd.cfg.sfx); Snd.sfxBus.connect(Snd.master);   // 操作和战斗的音效（sfx.js）

    // 混响（合成的脉冲响应：像空旷的海面与铁皮船舱）与延迟
    const len = Math.floor(c.sampleRate * 3.4), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    Snd.reverb = c.createConvolver(); Snd.reverb.buffer = ir;
    const revOut = G_(0.55); Snd.reverb.connect(revOut); revOut.connect(Snd.musicBus);
    Snd.delay = c.createDelay(2); Snd.delay.delayTime.value = Snd.beat * 0.75;
    const fb = G_(0.34), dOut = G_(0.45), dRev = G_(0.3);
    Snd.delay.connect(fb); fb.connect(Snd.delay); Snd.delay.connect(dOut); dOut.connect(Snd.musicBus); Snd.delay.connect(dRev); dRev.connect(Snd.reverb);

    // 各声部总线
    Snd.padFilter = c.createBiquadFilter(); Snd.padFilter.type = 'lowpass'; Snd.padFilter.frequency.value = 900; Snd.padFilter.Q.value = 0.4;
    const padOut = G_(0.9), padRev = G_(0.5);
    Snd.padFilter.connect(padOut); padOut.connect(Snd.musicBus); Snd.padFilter.connect(padRev); padRev.connect(Snd.reverb);
    Snd.pluckBus = G_(0.5);
    const plRev = G_(0.5), plDel = G_(0.3);
    Snd.pluckBus.connect(Snd.musicBus); Snd.pluckBus.connect(plRev); plRev.connect(Snd.reverb); Snd.pluckBus.connect(plDel); plDel.connect(Snd.delay);
    Snd.arpFilter = c.createBiquadFilter(); Snd.arpFilter.type = 'lowpass'; Snd.arpFilter.frequency.value = 1700; Snd.arpFilter.Q.value = 3;
    Snd.arpBus = G_(0); const arpDel = G_(0.5);
    Snd.arpFilter.connect(Snd.arpBus); Snd.arpBus.connect(Snd.musicBus); Snd.arpBus.connect(arpDel); arpDel.connect(Snd.delay);
    Snd.drumBus = G_(0); Snd.drumBus.connect(Snd.musicBus);
    const drRev = G_(0.25); Snd.drumBus.connect(drRev); drRev.connect(Snd.reverb);
    Snd.bassBus = G_(0.9); Snd.bassBus.connect(Snd.musicBus);
    Snd.ostFilter = c.createBiquadFilter(); Snd.ostFilter.type = 'lowpass'; Snd.ostFilter.frequency.value = 700; Snd.ostFilter.connect(Snd.drumBus); // 战斗低音固定音型

    // 噪声源（海浪、风、雨共用）
    const nb = c.createBuffer(1, c.sampleRate * 5, c.sampleRate), nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) { const wn = Math.random() * 2 - 1; last = (last + 0.02 * wn) / 1.02; nd[i] = last * 3.2 + wn * 0.12; } // 偏棕色的噪声，更像水声
    Snd.noiseBuf = nb;
    const noise = (rate) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const lfo = (freq, depth, param) => { const o = c.createOscillator(); o.frequency.value = freq; const g = G_(depth); o.connect(g); g.connect(param); o.start(); return o; };
    // 海浪：低频的涌动 + 高频的碎浪
    const wLp = c.createBiquadFilter(); wLp.type = 'lowpass'; wLp.frequency.value = 520;
    Snd.waveG = G_(0.5);
    Snd.seaBus = G_(1); Snd.seaBus.connect(Snd.ambBus);
    noise(1).connect(wLp); wLp.connect(Snd.waveG); Snd.waveG.connect(Snd.seaBus);
    lfo(0.085, 0.3, Snd.waveG.gain); lfo(0.031, 0.12, Snd.waveG.gain); lfo(0.07, 230, wLp.frequency);
    const fBp = c.createBiquadFilter(); fBp.type = 'bandpass'; fBp.frequency.value = 2600; fBp.Q.value = 0.6;
    Snd.foamG = G_(0.07);
    noise(1.31).connect(fBp); fBp.connect(Snd.foamG); Snd.foamG.connect(Snd.seaBus);
    lfo(0.085, 0.06, Snd.foamG.gain);
    // 风
    const wBp = c.createBiquadFilter(); wBp.type = 'bandpass'; wBp.frequency.value = 520; wBp.Q.value = 1.4;
    Snd.windG = G_(0.05);
    noise(0.8).connect(wBp); wBp.connect(Snd.windG); Snd.windG.connect(Snd.ambBus);
    lfo(0.05, 260, wBp.frequency); lfo(0.13, 110, wBp.frequency);
    // 雨
    const rHp = c.createBiquadFilter(); rHp.type = 'highpass'; rHp.frequency.value = 3800;
    Snd.rainG = G_(0);
    noise(1.7).connect(rHp); rHp.connect(Snd.rainG); Snd.rainG.connect(Snd.ambBus);
    Snd.bellBus = G_(0.5); Snd.bellBus.connect(Snd.ambBus); const bRev = G_(0.6); Snd.bellBus.connect(bRev); bRev.connect(Snd.reverb);
    // 第二部的环境声：舱体的低频嗡鸣、远处的无线电噪声；信号高了混进一个不协和音；裁定瞄准时是一个持续的高音
    const osc = (type, f, det) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det || 0; o.start(); return o; };
    const hLp = c.createBiquadFilter(); hLp.type = 'lowpass'; hLp.frequency.value = 180;
    Snd.humG = G_(0); osc('sawtooth', 55).connect(hLp); osc('sine', 82.5, 6).connect(hLp); hLp.connect(Snd.humG); Snd.humG.connect(Snd.ambBus);
    lfo(0.07, 0.012, Snd.humG.gain);
    const sBp = c.createBiquadFilter(); sBp.type = 'bandpass'; sBp.frequency.value = 1800; sBp.Q.value = 5;
    Snd.radioG = G_(0); noise(2.3).connect(sBp); sBp.connect(Snd.radioG); Snd.radioG.connect(Snd.ambBus);
    lfo(0.11, 700, sBp.frequency); lfo(0.37, 0.004, Snd.radioG.gain);
    Snd.dissG = G_(0); osc('sine', 293.66).connect(Snd.dissG); osc('sine', 311.13, -8).connect(Snd.dissG); Snd.dissG.connect(Snd.ambBus);   // D 上面压一个降 E
    Snd.aimG = G_(0); osc('sine', 2093).connect(Snd.aimG); Snd.aimG.connect(Snd.ambBus);
  },

  // ------------------------------------------------------------ 乐器
  chord(t, ch, dur, major) {
    const c = Snd.ctx, live = Snd.padVoices = [];
    for (const n of ch.pad) for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.034, t + 2.4); g.gain.setTargetAtTime(0, t + dur, 1.3);
      o.connect(g); g.connect(Snd.padFilter); o.start(t); o.stop(t + dur + 7); live.push(g);
    }
    // 高八度的一点泛音微光
    const sh = c.createOscillator(); sh.type = 'sine'; sh.frequency.value = mtof(ch.pad[ch.pad.length - 1] + 12);
    const sg = c.createGain(); sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(major ? 0.03 : 0.016, t + 3); sg.gain.setTargetAtTime(0, t + dur, 1.2);
    sh.connect(sg); sg.connect(Snd.padFilter); sh.start(t); sh.stop(t + dur + 6); live.push(sg);
    // 低音
    for (const [type, semi, lv] of [['sine', 0, 0.2], ['triangle', 12, 0.035]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(ch.bass + semi);
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + 1.2); g.gain.setTargetAtTime(0, t + dur, 0.9);
      o.connect(g); g.connect(Snd.bassBus); o.start(t); o.stop(t + dur + 5); live.push(g);
    }
  },
  // 八音盒 / 卡林巴般的拨音
  pluck(t, midi, vel) {
    const c = Snd.ctx, f = mtof(midi);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.006); g.gain.setTargetAtTime(0, t + 0.02, 0.5);
    g.connect(Snd.pluckBus);
    for (const [mul, lv, type] of [[1, 1, 'sine'], [2.003, 0.28, 'sine'], [4.02, 0.1, 'triangle']]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const og = c.createGain(); og.gain.setValueAtTime(lv, t); if (mul > 1) og.gain.setTargetAtTime(0, t, 0.18 / mul);
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 3.5);
    }
  },
  // 合成器琶音（夜晚 / 有电之后）
  arp(t, midi, vel, dest) {
    const c = Snd.ctx;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.005); g.gain.setTargetAtTime(0, t + 0.03, 0.11);
    g.connect(dest || Snd.arpFilter);
    for (const [type, det] of [['sawtooth', -5], ['square', 6]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(midi); o.detune.value = det;
      o.connect(g); o.start(t); o.stop(t + 0.9);
    }
  },
  // 战鼓
  drum(t, f0, f1, vel, noiseLv) {
    const c = Snd.ctx;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.16);
    const g = c.createGain(); g.gain.setValueAtTime(0.7 * vel, t); g.gain.setTargetAtTime(0, t + 0.02, 0.11);
    o.connect(g); g.connect(Snd.drumBus); o.start(t); o.stop(t + 0.9);
    if (noiseLv) {
      const s = c.createBufferSource(); s.buffer = Snd.noiseBuf; s.playbackRate.value = 2.2;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.8;
      const ng = c.createGain(); ng.gain.setValueAtTime(noiseLv * vel, t); ng.gain.setTargetAtTime(0, t + 0.01, 0.05);
      s.connect(bp); bp.connect(ng); ng.connect(Snd.drumBus); s.start(t, Math.random() * 3); s.stop(t + 0.4);
    }
  },
  // 远处的浮标钟
  bell(t) {
    if (Sfx.clip('amb_buoy_bell', Snd.ambBus, t, 1)) return;
    const c = Snd.ctx, f = pick([392, 440, 523.25]);
    for (const [mul, lv, tc] of [[1, 0.1, 1.4], [2.76, 0.05, 0.8], [5.4, 0.025, 0.4]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
      const g = c.createGain(); g.gain.setValueAtTime(lv, t); g.gain.setTargetAtTime(0, t + 0.01, tc);
      o.connect(g); g.connect(Snd.bellBus); o.start(t); o.stop(t + 7);
    }
  },

  // ------------------------------------------------------------ 过场动画用
  // 接管气氛：{ mood, music, wind, sea, pad, arp, theme }，传 null 交还给游戏状态。
  // 正在响的铺底和弦提前收掉，下一拍就按新的气氛起和弦，不等这一轮走完
  setCue(q) {
    const had = Snd.cue;
    Snd.cue = q || null; Snd._u = 0;
    if (!Snd.ready || (!q && !had)) return;
    const t = Snd.ctx.currentTime;
    for (const g of Snd.padVoices || []) { // 停在当前音量再收，免得正在渐强的音突然跳一下
      if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t); else g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, 0.5);
    }
    Snd.padVoices = [];
    Snd.stepI = Math.ceil(Snd.stepI / 16) * 16;
  },
  // 一声很低的轰鸣（地球碎裂）
  boom() {
    if (!Snd.ready || Sfx.clip('cut_boom', Snd.ambBus, Snd.ctx.currentTime, 1)) return;
    const c = Snd.ctx, t = c.currentTime + 0.02;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(26, t + 2.8);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.03); g.gain.setTargetAtTime(0, t + 0.3, 1.1);
    o.connect(g); g.connect(Snd.ambBus); o.start(t); o.stop(t + 8);
    const s = c.createBufferSource(); s.buffer = Snd.noiseBuf; s.playbackRate.value = 0.5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(90, t + 4);
    const ng = c.createGain(); ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(1.1, t + 0.05); ng.gain.setTargetAtTime(0, t + 0.4, 1.3);
    s.connect(lp); lp.connect(ng); ng.connect(Snd.ambBus); s.start(t, Math.random() * 2); s.stop(t + 8);
  },
  // 心跳：咚、咚两下
  thump(vel) {
    if (!Snd.ready || Sfx.clip('cut_heart', Snd.ambBus, Snd.ctx.currentTime, vel || 1)) return;
    const c = Snd.ctx;
    for (const [dt, lv] of [[0, 1], [0.17, 0.6]]) {
      const t = c.currentTime + 0.02 + dt;
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      const g = c.createGain(); g.gain.setValueAtTime(lv * (vel || 1), t); g.gain.setTargetAtTime(0, t + 0.02, 0.09);
      o.connect(g); g.connect(Snd.ambBus); o.start(t); o.stop(t + 0.8);
    }
  },

  // ------------------------------------------------------------ 编曲：按半拍推进
  schedule() {
    const c = Snd.ctx;
    if (!c || c.state !== 'running') return;
    if (Snd.fileMusic) { Snd.nextT = c.currentTime + 0.1; return; }   // 配乐在放文件，合成的不用编了
    if (Snd.nextT < c.currentTime - 1) Snd.nextT = c.currentTime + 0.1; // 页面被挂起很久之后重新对齐
    while (Snd.nextT < c.currentTime + 0.4) { Snd.step(Snd.stepI++, Snd.nextT); Snd.nextT += Snd.beat / 2; }
  },
  step(i, t) {
    const pos = i % 16, ci = Math.floor(i / 16);
    if (pos === 0) { // 新的和弦：根据当前气氛选择和弦进行
      const m = Snd.mood;
      Snd.prog = PROGS[m === 'launch' ? 'launch' : m === 'void' ? 'void' : m === 'battle' || m === 'storm' ? 'tense' : m === 'night' ? 'night' : 'day'];
      Snd.major = m === 'launch';
      Snd.cur = Snd.prog[ci % 4];
      Snd.chord(t, Snd.cur, Snd.beat * 8, Snd.major);
      Snd.themeOn = Snd.cue ? !!Snd.cue.theme : m !== 'battle' && Math.floor(ci / 4) % 3 === 1; // 每三轮出现一次主题
      if (Math.random() < 0.3 && m !== 'battle' && !Snd.cue && !P2()) Snd.bell(t + Math.random() * 5);   // 太空里没有浮标钟
    }
    const ch = Snd.cur, m = Snd.mood;
    // 旋律
    if (Snd.themeOn && !Snd.major) {
      for (const [p, n, v] of THEME[ci % 4]) if (p === pos) Snd.pluck(t, n, v);
    } else if (m !== 'battle') {
      const p = (m === 'void' ? (Snd.cue ? 0.05 : 0.16) : m === 'night' ? 0.2 : m === 'storm' ? 0.14 : m === 'launch' ? 0.42 : 0.3) * (pos % 2 ? 0.3 : 1);
      if (Math.random() < p) {
        const sc = Snd.major ? SCALE_MAJOR : SCALE_MINOR;
        Snd.mel = clamp(Snd.mel + pick([-2, -1, -1, 1, 1, 2]), 2, 16);
        let n = 62 + Math.floor(Snd.mel / 7) * 12 + sc[Snd.mel % 7];
        if (pos % 8 === 0) { // 强拍落在和弦音上
          const pcs = ch.pad.map(x => x % 12);
          for (let d = 0; d < 4 && pcs.indexOf(n % 12) < 0; d++) n -= 1;
        }
        Snd.pluck(t, n, 0.55 + Math.random() * 0.4);
      }
    }
    // 琶音（电气时代的夜晚、升空）
    if (Snd.arpLv > 0.04) {
      const tones = [ch.pad[0] + 12, ch.pad[1] + 12, ch.pad[2] + 12, ch.pad[3] + 12, ch.pad[2] + 12, ch.pad[1] + 12, ch.pad[3] + 24, ch.pad[2] + 12];
      if (pos % 8 !== 7 && Math.random() < 0.9) Snd.arp(t, tones[pos % 8], 0.6 + (pos % 4 === 0 ? 0.4 : 0));
    }
    // 战斗：鼓点 + 低音固定音型
    if (Snd.battleLv > 0.04) {
      if (pos % 4 === 0) Snd.drum(t, 120, 42, 1, 0);
      if (pos % 8 === 6 || pos === 13) Snd.drum(t, 190, 90, 0.7, 0.25);
      if (pos % 2 === 1 && Math.random() < 0.5) Snd.drum(t, 150, 70, 0.35, 0.1);
      Snd.arp(t, ch.bass + 12 + (pos % 4 === 3 ? 7 : 0), 1.6, Snd.ostFilter);
    }
  },

  // ------------------------------------------------------------ 放哪一首（声音文件）
  track(o) {
    const s = G.s, q = o.q;
    if (q) return q.music === 0 ? null : q.track || (q.mood === 'night' && q.theme ? 'title' : { launch: 'launch', void: 'void', storm: 'storm', night: 'night' }[q.mood] || 'void');
    if (o.title) return 'title';
    if (o.launch) return 'launch';
    if (o.over) return 'gameover';
    if (UI.modalKey === 'victory' || UI.modalKey === 'ending' || s.launched) return 'victory';
    if (o.sp) return o.battle || s.strike || s.jump ? 'strike' : o.dl < 0.35 ? 'night' : 'void';
    if (o.battle) return 'battle';
    if (o.w === 'storm') return 'storm';
    return o.dl < 0.35 ? (s.tech.coal1 && isPowered() ? 'night_neon' : 'night') : 'day';
  },
  // ------------------------------------------------------------ 跟随游戏状态（每帧调用，内部限流）
  update() {
    if (!Snd.ready) return;
    const now = performance.now();
    if (now - Snd._u < 250) return;
    Snd._u = now;
    const s = G.s, c = Snd.ctx, t = c.currentTime;
    const title = UI.inTitle || !s;
    const dl = title ? 0.42 : daylight(s.t), w = title ? 'clear' : s.world.weather; // 标题画面是黄昏
    const battle = !title && !!s.battle, launch = !!G.launchT, over = !title && !!s.over;
    const q = Snd.cue; // 过场动画播放时，气氛由它说了算
    const sp = !title && P2(); // 第二部：没有海浪、风和雨，白天用那组空和弦
    Snd.mood = q ? q.mood : launch ? 'launch' : battle ? 'battle' : sp ? (dl < 0.35 ? 'night' : 'void') : w === 'storm' ? 'storm' : dl < 0.35 ? 'night' : 'day';
    const set = (p, v, tc) => p.setTargetAtTime(v, t, tc || 1.5);
    // 环境声：先看声音文件管不管得了，管得了就把合成的那份收掉（amb 返回要给合成的留多大）
    const amb = (k, g, synth, tc) => (Beds.set('amb', k, g * Snd.cfg.amb, tc) ? 0 : synth);
    const storm = w === 'storm', land = !q && !sp && !launch;   // land：第一部、平时
    set(Snd.windG.gain, amb('wind', q ? (q.wind || 0) * 1.4 : sp ? 0 : launch ? 0.8 : { clear: 0.2, cloudy: 0.35, rain: 0.55, storm: 1 }[w],
      q ? q.wind || 0 : sp ? 0.015 : launch ? 0.3 : { clear: 0.05, cloudy: 0.1, rain: 0.2, storm: 0.42 }[w], q ? 0.8 : 3), q ? 0.6 : 1.5);
    set(Snd.rainG.gain, amb('rain', land ? (storm ? 0.9 : w === 'rain' ? 0.6 : 0) : 0, land ? (storm ? 0.28 : w === 'rain' ? 0.13 : 0) : 0, 3));
    set(Snd.waveG.gain, launch ? 0.1 : storm ? 0.75 : 0.5);
    const sea = amb('sea', q ? q.sea || 0 : sp ? 0 : launch ? 0.25 : storm ? 0 : 1, q ? q.sea || 0 : sp ? 0 : 1, q || launch ? 0.8 : 4);
    set(Snd.seaBus.gain, storm && land && amb('storm_sea', 1.1, 1, 4) === 0 ? 0 : sea, 0.5);
    if (!storm || !land) Beds.set('amb', 'storm_sea', 0, 4);
    // 只有文件、没有合成的两种：选中正在开工的钢厂、火电厂时的炉火；人多起来之后的人声
    const sb = land && !title && G.selected && G.selected.kind === 'building' && G.bmap.get(G.selected.id);
    Beds.set('amb', 'furnace', sb && /^(sm|pp)\d/.test(sb.type) && sb.eff > 0 ? 0.35 : 0, 0.8);
    Beds.set('amb', 'crowd', land && !title && !battle && !storm && popTotal() >= 12 && R.cam.zoom >= 1 ? 0.16 : 0, 4);
    if (Snd.fileMusic && land && !title && !battle && Math.random() < 0.006) Snd.bell(t);   // 合成配乐会自己敲浮标钟，放文件时在这里敲
    set(Snd.padFilter.frequency, q ? q.pad || 700 : 430 + 720 * dl + (launch ? 900 : 0), q ? 1.2 : 3);
    // 合成器琶音：有电之后的夜晚才出现——从孤独的木筏，到霓虹的浮城
    const arpT = q ? q.arp || 0 : launch ? 0.75 : (!title && (s.tech.coal1 || s.tech.smelt) && dl < 0.45 ? (isPowered() ? 0.8 : 0.35) : 0);
    Snd.arpLv += (arpT - Snd.arpLv) * (q ? 0.5 : 0.2); set(Snd.arpBus.gain, Snd.arpLv, 1);
    Snd.battleLv += ((battle && !q ? 1 : 0) - Snd.battleLv) * 0.35; set(Snd.drumBus.gain, Snd.battleLv * 0.9, 0.4);
    set(Snd.pluckBus.gain, battle ? 0.2 : dl < 0.35 ? 0.38 : 0.5);
    const mv = q ? (q.music === undefined ? 1 : q.music) : 1;
    Snd.fileMusic = Beds.music(Snd.track({ q, title, launch, over, battle, sp, dl, w }), Math.min(1, Snd.cfg.music * 1.25) * mv, q ? 0.9 : battle ? 0.8 : 3);
    set(Snd.musicBus.gain, Snd.fileMusic ? 0 : Snd.cfg.music * (over ? 0.35 : mv), q ? 0.3 : 0.6);
    // 说来就来的那几首先下载好
    if (!title && !q && !over && t > 25) { if (sp) { if (s.sig > 20) Beds.prefetch('music', 'strike'); } else if (s.t > 500) Beds.prefetch('music', 'battle'); }
    set(Snd.ambBus.gain, Snd.cfg.amb, 0.3);
    const sg = sp && !q ? s.sig || 0 : 0;
    const sig = clamp((sg - 40) / 60, 0, 1), aim = sp && !q && !!s.strike;
    set(Snd.humG.gain, amb('hull', sp && !q ? 0.5 : 0, sp && !q ? 0.05 : 0, 3), 2);
    set(Snd.radioG.gain, amb('radio', sp && !q ? 0.16 : 0, sp && !q ? 0.012 : 0, 3), 2);
    set(Snd.dissG.gain, amb('signal', sig * 0.35, sig * 0.022, 4), 3);
    set(Snd.aimG.gain, amb('strike_aim', aim ? 0.3 : 0, aim ? 0.012 : 0, 0.6), 0.4);
  },
  // 输出电平（调试 / 测试用）
  level() {
    if (!Snd.ready) return 0;
    const b = new Float32Array(Snd.an.fftSize); Snd.an.getFloatTimeDomainData(b);
    let pk = 0, sum = 0; for (const v of b) { pk = Math.max(pk, Math.abs(v)); sum += v * v; }
    return { peak: +pk.toFixed(3), rms: +Math.sqrt(sum / b.length).toFixed(3) };
  },
};
