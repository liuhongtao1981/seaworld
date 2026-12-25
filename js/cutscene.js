// 海洋崛起 —— 过场动画
// 一块盖在游戏上面的全屏画布，画面全部由代码实时绘制，所以 PixiJS 和 Canvas2D 两种渲染器下都能播。
// 一段动画 = 若干幕；一幕 = 时长 + 画面函数 + 字幕 + 声音 + 可选的按钮（等玩家点了才往下走）。
// 插画位：整幅插画画好之后把名字写进 Cut.ART，那一幕就改成「插画铺底 + 缓慢推近」，代码只叠加会动的东西（闪光、粒子、倒计时）。
// 剧情和分镜见《宇宙篇设计.md》第 3 节。
// 大部分另有做好的视频（sc/video/，见下面的 VIDEO）：能播就播视频，播不了才用这里代码画的。
// 现在有九段：fall（第一部结尾的「坠落」）、transfer（星区转移，画面按出发地和目的地换）、mem1 – mem6（找到遗物时的记忆回放）、jump（第二部的结局）。
'use strict';

(() => {
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const rgb = (a, b, t) => `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
  const FONT = '"KaiTi", "STKaiti", "Noto Serif SC", serif', MONO = 'Consolas, "Courier New", monospace';
  const TIDE = 'tide'; // 潮汐说的话

  // ---------------------------------------------------------------- 分镜
  // sub: [出现时刻, 停留秒数, 文字或 v => 文字, 说话人（TIDE = 潮汐，别的字符串原样当名字）]；ev: [时刻, Snd 的方法名, 参数]；beat: 心跳间隔
  // hold: 这一幕播完后停住，等玩家点这个按钮；cutIn / cutOut: 不做淡入 / 淡出（和前后两幕连着）
  const SEQ = {
    fall: [
      { id: 'rise', dur: 13, art: 'art_cut_01', snd: { mood: 'launch', wind: 0.28, wave: 0.06, arp: 0.75, pad: 1700 },
        sub: [[0.8, 3.4, v => `第 ${v.day} 天，${v.name}冲出了云层。`],
          [4.6, 3.7, v => v.pop > 1 ? `${v.pop} 个人挤在舷窗边，第一次看见——大海是圆的。` : '你站在舷窗边，第一次看见——大海是圆的。'],
          [8.8, 3.7, '你终于想起了自己是谁。你是星辰的旅人。']] },
      { id: 'dark', dur: 14, art: 'art_cut_02', snd: { mood: 'void', music: 0.8, pad: 520 },
        sub: [[0.7, 3.2, '然后，星星开始熄灭。'], [4.3, 3.6, '不是云。是有什么东西，挡在了我们和群星之间。'],
          [8.3, 2.8, '舰长，它们不回应任何频道。', TIDE], [11.3, 2.5, '……它们在看我们的引擎。', TIDE]] },
      { id: 'strike', dur: 15, art: 'art_cut_03', snd: { mood: 'storm', wind: 0.2, pad: 900 },
        ev: [[5, 'setCue', { mood: 'storm', wind: 0.6, pad: 1500 }], [9.1, 'boom'], [9.6, 'setCue', { mood: 'void', music: 0, pad: 400 }]],
        sub: [[0.6, 2.6, '没有宣战。没有警告。'], [3.5, 2.5, '一道光落了下来。'], [6.3, 2.6, '大海亮了一瞬——'], [11.4, 3.2, '然后，就没有大海了。']] },
      { id: 'choice', dur: 16, art: 'art_cut_04', hold: '握住它的手', snd: { mood: 'void', music: 0.5, wind: 0.12, pad: 600 }, beat: () => 0.85,
        sub: [[0.7, 2.6, '舰体将在 7 秒后解体。', TIDE], [3.6, 2.6, '我救不了任何人。', TIDE], [6.6, 3.2, '……但我能带走一个人的全部。不是身体。', TIDE],
          [10.2, 3, '记忆、习惯、你犹豫时的样子。我会把它们和我自己织在一起。', TIDE], [13.6, 99, '你愿意吗？', TIDE]] },
      { id: 'upload', dur: 8, art: 'art_cut_04', cutIn: true, cutOut: true, snd: { mood: 'launch', arp: 0.9, pad: 2000 },
        ev: [[6.7, 'setCue', { mood: 'void', music: 0, pad: 400 }]],
        sub: [[0.6, 2.8, '别怕。我也是第一次。', TIDE], [3.8, 3, '从这一秒起，没有「你」和「我」了。', TIDE]] },
      { id: 'drift', dur: 10, art: 'art_cut_05', snd: { mood: 'void', music: 0.12, pad: 400 }, beat: st => 1 + st * 0.22 },
      { id: 'wake', dur: 16, art: 'art_cut_06', hold: '启动', snd: { mood: 'night', theme: true, music: 0.9, pad: 760 },
        sub: [[1, 2.7, '没有海浪声。没有风。'], [4, 2.8, '你睁开眼——才想起，自己已经没有眼睛了。'], [7, 2.9, '你记得自己是谁。只是记得这些的，已经不只是你。'],
          [10.1, 2.8, '身边只有一块剩 3% 电量的电池，和一只还能动的机械臂。'], [13.1, 99, '远处，漂着一颗行星的残骸……']] },
      { id: 'title', dur: 6.5, snd: { mood: 'night', theme: true, music: 1, pad: 900 } },
    ],
    // 星区转移：点火离开，再从远处看见目的地。from / to / fromBg / toBg / ord 由 S2.transfer 传进来
    transfer: [
      { id: 'burn', dur: 5.4, cutOut: true, snd: { mood: 'launch', arp: 0.6, pad: 1500 }, ev: [[0.5, 'thump', 1]],
        sub: [[0.5, 2.1, '转移引擎，点火。', TIDE], [2.9, 2.3, v => `你回头看了${v.from}最后一眼。`]] },
      { id: 'arrive', dur: 6.2, cutIn: true, snd: { mood: 'night', music: 0.7, pad: 800 },
        sub: [[0.6, 1.9, '减速。', TIDE], [3, 2.7, v => `前方，${v.to}。`, TIDE]] },
    ],
    // 记忆回放一 · 黑匣子「41 秒」
    mem1: [
      { id: 'm1rec', dur: 11.6, cutOut: true, snd: { mood: 'void', music: 0.25, pad: 520 },
        sub: [[0.6, 2.6, '黑匣子里只剩下最后一段记录。'], [3.6, 2.4, '四号引擎，满功率。', TIDE], [6.4, 2.3, '然后是一段空白。'], [9, 2.4, '只有计时器在走。']] },
      { id: 'm1hit', dur: 10.8, cutIn: true, snd: { mood: 'void', music: 0, pad: 400 }, ev: [[6.6, 'boom']],
        sub: [[0.5, 2.7, '涟漪以光速传出去，走了二十秒半。'], [3.7, 2.6, '光再用二十秒半落回来。'], [7.7, 2.8, '它们不是路过。它们一直等在那里。']] },
    ],
    // 记忆回放二 · 月面日志「19 天」
    mem2: [
      { id: 'm2site', dur: 10, art: 'art_mem2', snd: { mood: 'night', music: 0.5, pad: 700 },
        sub: [[0.7, 2.6, '月球背面。旧世界的引力引擎试验场。'], [3.8, 2.4, '第 1 天。点火成功。'], [6.7, 2.8, '所有读数都很完美。']] },
      { id: 'm2ice', dur: 12.4, snd: { mood: 'void', music: 0.3, pad: 500 },
        sub: [[0.5, 3, '接下来是十八天的庆祝、论文，和下一轮预算。'], [4.3, 2.8, '第 19 天，两极的冰盖同时开始融化。'], [7.4, 2.3, '不是变暖。是被精确地加热。'], [9.9, 2.2, '大洪水不是天灾。是警告。']] },
      { id: 'm2crew', dur: 12, hold: '……我想起来了', snd: { mood: 'night', theme: true, music: 0.7, pad: 760 },
        sub: [[0.8, 2.6, '日志的最后一页，是试验船的船员名单。'], [4.2, 2.3, '名字都被海水泡掉了。'], [7.6, 2.5, '只有最后一张照片还认得出来。'], [10.4, 99, '第一次点火的人里，有你。']] },
    ],
    // 记忆回放三 · 火星最后的广播「没有人了」
    mem3: [
      { id: 'm3city', dur: 11.2, cutOut: true, snd: { mood: 'night', music: 0.45, pad: 640 },
        sub: [[0.7, 2.8, '火星殖民地从来没有碰过引力技术。'], [4, 2.6, '所以它们一次也没有来过。'], [7.4, 2.8, '灯是一盏盏自己灭的。']] },
      { id: 'm3cast', dur: 13.4, art: 'art_mem3', cutIn: true, snd: { mood: 'void', music: 0.15, pad: 420 },
        sub: [[0.8, 2.4, '这里是乌托邦站。', '广播'], [3.8, 2.4, '我们没有被发现。', '广播'], [6.6, 2.6, '我们只是……没有人了。', '广播'],
          [10, 3, '不碰引力，它们就看不见你。但躲着活，也会死。']] },
    ],
    // 记忆回放四 · 哈勃主镜「不是第一个」
    mem4: [
      { id: 'm4ark', clip: 'mem4', dur: 11.2, art: 'art_mem4', snd: { mood: 'void', music: 0.3, pad: 520 },
        sub: [[0.7, 2.8, '镜子最后对准的，是带里的一艘船。'], [4, 2.8, '不是我们造的。也不是它们造的。'], [7.4, 3, '船上的人和我们一样——是被追到这里的。']] },
      { id: 'm4map', dur: 13.8, snd: { mood: 'night', music: 0.4, pad: 600 },
        sub: [[0.6, 2.6, '他们留下了一张星图。'], [3.6, 3, '几十个世界，每一个旁边都标着同一个符号。'], [7.2, 2.6, '每一个，都已经不在了。'], [10.6, 2.6, '地球不是第一个。']] },
    ],
    // 记忆回放五 · 先驱者镀金板「静默律」
    mem5: [
      { id: 'm5code', dur: 11.8, snd: { mood: 'night', music: 0.5, pad: 700 },
        sub: [[0.6, 2.6, '人类写给陌生人的第一封信。'], [3.6, 3, '采气站的人在背面一行行对照着刻。他们抓到过一根听针。'], [7.2, 2.4, '译到最后，只剩一句话。']] },
      { id: 'm5hall', clip: 'mem5', dur: 13.6, art: 'art_mem5', snd: { mood: 'void', music: 0.2, pad: 420 },
        sub: [[0.6, 2.8, '这是谁下的命令？沿着指令链一直往上找。'], [5.4, 2.4, '尽头是一座大厅。'], [8, 2.2, '空了六千万年。'], [10.4, 2.8, '新神不是神。是一条没有人能关掉的规则。']] },
    ],
    // 记忆回放六 · 旅行者金唱片「原因」
    mem6: [
      { id: 'm6play', dur: 10.8, art: 'art_mem6_01', snd: { mood: 'night', theme: true, music: 0.8, pad: 800 },
        sub: [[0.6, 3, '五十五种语言的问候。你把它对着那只环放了一遍。'], [4.2, 2.4, '它没有开火。'], [7.2, 2.8, '环的内侧亮了。它在放给你看。']] },
      { id: 'm6wound', dur: 13.4, art: 'art_mem6_02', hold: '我明白了', snd: { mood: 'void', music: 0.3, pad: 480 }, beat: () => 1.15,
        sub: [[0.7, 2.6, '这是它们造物主的家。'], [3.8, 3.2, '他们用引力工程撕开了一道口子。口子不会愈合，只会长大。'], [7.6, 3, '他们造出这些机器，去拦住别人。然后，他们就没有了。'], [11.2, 99, '它们怕的不是我们。是我们会变成它们的造物主。']] },
    ],
    // 第二部的结局：在裁定环的炮火下跃迁
    jump: [
      { id: 'e1ring', dur: 9.6, art: 'art_end_01', hold: '跃迁', snd: { mood: 'storm', wind: 0.35, pad: 1300 }, ev: [[1.1, 'thump', 1], [3.7, 'thump', 1], [6.3, 'thump', 1]],
        sub: [[0.6, 2.4, '又一击偏开了。'], [3.4, 2.6, '充能完成。四台核心同步。', TIDE], [6.6, 99, '它们等这一下，等了三百一十二年。走吗？', TIDE]] },
      { id: 'e1fold', dur: 8.4, cutIn: true, cutOut: true, snd: { mood: 'launch', track: 'jump', arp: 0.9, pad: 2000 }, ev: [[7.2, 'boom'], [7.5, 'setCue', { mood: 'void', music: 0, pad: 400 }]],
        sub: [[0.5, 2.8, '你弯曲了时空。这一次，是故意的。'], [4, 2.6, '那只环在身后亮成了一条线。']] },
      { id: 'e1far', dur: 13.6, art: 'art_end_02', cutIn: true, snd: { mood: 'night', theme: true, music: 0.9, pad: 760 },
        sub: [[1.6, 3, '太阳成了身后一颗普通的星星。'], [5.2, 3, '规则的源头，还在两千三百光年外。'], [9, 3.6, '你带着六块碎片，和一个问题：它能不能被改写。']] },
      { id: 'e1title', dur: 9.5, snd: { mood: 'night', theme: true, music: 1, pad: 900 } },
    ],
  };

  // ---------------------------------------------------------------- 成片
  // 做好的视频（sc/video/，由 tools/build_av.py 从交付的原片压缩）。画面里没有字，字幕和片名由这里叠上去。
  // 文件没有、解不了码、迟迟缓冲不上来，就退回上面代码画的分镜（开场没有分镜，退回那几行文字）。
  // hold: [时刻（秒）, 按钮文字]——放到这里停住，等玩家点了再往下放。时刻都选在没有对白的地方。
  // card: [开始, 结束, 大字, 上面的小字, 下面的小字]。字幕在 js/audio_data.js 的 CUT_SUBS 里
  // one: 只是某段过场里的一幕（SEQ 里写了 clip 的那一幕换成它）
  const VIDEO = {
    opening: { src: 'sc/video/opening.mp4', card: [[77.9, 80.7, '留 一 盏 灯', '第 一 部 　海 洋 崛 起']] },
    fall: { src: 'sc/video/fall.mp4', hold: [[68.4, '答应它'], [108.35, '把灯打开']], card: [[84.4, 90.4, '312 年', '距 离 上 一 次 心 跳'], [114.4, 120.2, '群 星 余 烬', '第 二 部', 'EMBERS AMONG THE STARS']] },
    jump: { src: 'sc/video/jump.mp4', hold: [[8.55, '跃迁']], card: [[32.2, 40.6, '群 星 余 烬', '第 二 部 · 完'], [35.6, 40.6, '', '', '第 三 部　　静 默 之 律']] },
    mem2: { src: 'sc/video/mem2.mp4', hold: [[34.05, '……我想起来了']] },
    mem3: { src: 'sc/video/mem3.mp4' },
    mem6: { src: 'sc/video/mem6.mp4', hold: [[24.12, '我明白了']] },
    mem4: { src: 'sc/video/mem4.mp4', one: true },
    mem5: { src: 'sc/video/mem5.mp4', one: true },
  };
  const VIDEO_WAIT = 10;   // 等缓冲最多等这么多秒

  window.Cut = {
    on: false, SEQ, VIDEO,
    ART: [],       // 另外想强制启用的插画名。平时不用填：sc/art/ 下有同名的 .webp（并重新运行过 tools/build_assets.py）就会自动用上
    art: {}, clouds: null,
    T: 0, st: 0, i: 0, seq: null, sc: null, opt: {}, held: false, lines: [],

    init() {
      Cut.el = $('#cut'); Cut.cv = $('#cut-cv'); Cut.x = Cut.cv.getContext('2d', { alpha: false });
      Cut.subEl = $('#cut-sub'); Cut.actEl = $('#cut-act'); Cut.msgEl = $('#cut-msg'); Cut.cardEl = $('#cut-card');
      document.addEventListener('visibilitychange', () => {   // 切到别的标签页时成片也停住
        const v = Cut.v;
        if (!v || Cut.vs !== 'play' || Cut.held) return;
        if (document.hidden) v.pause(); else v.play().catch(() => {});
      });
      $('#cut-skip').addEventListener('click', () => Cut.skip());
      Cut.actEl.addEventListener('click', e => { if (e.target.closest('button')) Cut.go(); });
      window.addEventListener('resize', () => { if (Cut.on) { Cut.resize(); if (Cut.v) Cut.placeAct(); } });
    },
    resize() {
      const W = Cut.W = window.innerWidth, H = Cut.H = window.innerHeight;
      // 分辨率封顶：没有显卡的机器上（那时游戏用的是 Canvas2D），整屏的渐变和半透明填充是按像素算钱的
      Cut.S = Math.min(window.devicePixelRatio || 1, 1.5, (window.R === window.PX ? 1920 : 1280) / W);
      Cut.cv.width = Math.round(W * Cut.S); Cut.cv.height = Math.round(H * Cut.S);
    },
    loadArt() {
      if (!UA.on) return;
      const names = new Set(Cut.ART);
      for (const k in SEQ) for (const sc of SEQ[k]) if (sc.art && UA.hasArt(sc.art)) names.add(sc.art);
      for (const n of names) if (!(n in Cut.art)) { Cut.art[n] = null; const im = new Image(); im.onload = () => { Cut.art[n] = im; }; im.src = UA.art(n); }
      if (!Cut.clouds) { // 第一幕的云用现成的手绘云（sc/art 里已有）
        Cut.clouds = [];
        for (let i = 1; i <= 3; i++) {
          const im = new Image();
          im.onload = () => { // 先缩小一次：每帧缩放 2048 宽的大图，在没有显卡的机器上很慢
            const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * im.height / im.width);
            c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); Cut.clouds.push(c);
          };
          im.src = UA.art('art_launch_cloud_0' + i);
        }
      }
    },

    // 播放一段动画；播完或被跳过时调用 opt.onDone。有成片且能播就播成片，否则播代码画的分镜。
    // 播完后 Cut.sawVideo 说明刚才放出来的是不是成片
    play(id, opt) {
      if (!SEQ[id] && !VIDEO[id]) return;
      if (!Cut.el) Cut.init();
      Cut.dropVideo();   // 上一段还没收场就又开一段
      Cut.opt = opt || {}; Cut.on = true; Cut.sawVideo = false;
      Cut.el.classList.remove('hidden');
      if (VIDEO[id] && !VIDEO[id].one && Cut.videoOk(id)) Cut.playVideo(id);
      else if (SEQ[id]) Cut.playSeq(id);
      else Cut.stop();
    },
    playSeq(id) {
      const s = G.s;
      Cut.seq = SEQ[id]; Cut.i = -1; Cut.T = 0; Cut._sh = null;
      Cut.vars = Object.assign({ day: s.launchDay || dayOf(s.t), name: G.island ? `「${G.island}」` : '这座基地', pop: popTotal() }, Cut.opt.vars);
      Cut.resize(); Cut.loadArt();
      for (const sc of Cut.seq) if (sc.clip) Cut.preload(sc.clip);
      Cut.next();
      if (!Cut.v) Cut.render();
    },

    // ---------------------------------------------------------------- 成片
    v: null, vid: null, vs: '', _pre: {}, _bad: {},
    // 地址加 ?novideo 不播成片；?noart 也不播（那是「全部用代码画」）
    videoOk(id) { return !!VIDEO[id] && UA.on && !Cut._bad[id] && !/[?&]novideo\b/.test(location.search); },
    // 提前开始缓冲（输入岛名、升空点火时调用），真到播的时候少等一会儿
    preload(id) {
      if (!Cut.videoOk(id) || Cut._pre[id]) return;
      const v = document.createElement('video');
      v.className = 'cut-video'; v.preload = 'auto'; v.playsInline = true; v.src = VIDEO[id].src;
      v.addEventListener('error', () => { Cut._bad[id] = true; if (Cut._pre[id] === v) delete Cut._pre[id]; });
      Cut._pre[id] = v;
    },
    playVideo(id) {
      Cut.preload(id);
      const v = Cut.v = Cut._pre[id]; delete Cut._pre[id];
      Cut.vid = VIDEO[id]; Cut.vidId = id; Cut.vi = 0; Cut.held = false; Cut.vs = 'load'; Cut.vT = 0; Cut._line = null; Cut._card = '';
      Cut.el.classList.add('video');
      Cut.subEl.textContent = ''; Cut.actEl.textContent = ''; Cut.msgEl.textContent = '载入中…';
      v.muted = !!(Snd.cfg && Snd.cfg.mute);   // 游戏静音了，成片也不出声
      v.onended = () => { if (Cut.v !== v) return; const h = Cut.vid.hold && Cut.vid.hold[Cut.vi]; if (h) { if (!Cut.held) { Cut.held = true; Cut.button(h[1]); } } else Cut.endVideo(); };
      v.onerror = () => { if (Cut.v === v) { if (Cut.vs === 'play') Cut.endVideo(); else Cut.videoFail(); } };
      v.onwaiting = () => { if (Cut.v === v && Cut.vs === 'play') Cut.msgEl.textContent = '缓冲中…'; };
      v.onplaying = () => { if (Cut.v === v) Cut.msgEl.textContent = ''; };
      if (v.currentTime > 0) v.currentTime = 0;
      Cut.el.insertBefore(v, Cut.cardEl);   // 压在片名、字幕下面
      Cut.placeAct();
      Snd.setCue({ mood: 'void', music: 0 });   // 成片自带声音，游戏这边的音乐和环境声全部收掉
    },
    // 视频放完了：整段的就收场；只是一幕的接着放下一幕
    endVideo() { if (Cut.vid.one) { Cut.dropVideo(); Cut.next(); } else Cut.stop(); },
    // 字幕和片名跟着视频的时间走
    videoText(t) {
      const l = (window.CUT_SUBS && CUT_SUBS[Cut.vidId] || []).find(q => t >= q[0] && t < q[1]) || null;
      if (l !== Cut._line) {
        Cut._line = l; Cut.subEl.textContent = '';
        if (l) {
          const p = document.createElement('p');
          if (l[3]) { p.className = 'tide'; const b = document.createElement('b'); b.textContent = l[3]; p.appendChild(b); }
          p.appendChild(document.createTextNode(l[2])); Cut.subEl.appendChild(p);
        }
      }
      const cs = (Cut.vid.card || []).filter(q => t >= q[0] && t < q[1]), key = cs.map(q => q[0]).join();
      if (key !== Cut._card) {
        Cut._card = key;
        const old = new Set(cs.map(q => String(q[0])));
        for (const e of [...Cut.cardEl.children]) if (!old.has(e.dataset.k)) { e.classList.add('out'); setTimeout(() => e.remove(), 1200); }
        for (const [a, , big, up, down] of cs) if (!Cut.cardEl.querySelector(`[data-k="${a}"]:not(.out)`)) {
          const d = document.createElement('div'); d.dataset.k = a;
          for (const [c, x] of [['up', up], ['big', big], ['down', down]]) { const e = document.createElement('div'); e.className = c; e.textContent = x || '\u00a0'; d.appendChild(e); }
          Cut.cardEl.appendChild(d);
        }
      }
    },
    updateVideo(dt) {
      const v = Cut.v;
      if (Cut.vs === 'play') Cut.videoText(v.currentTime);
      if (Cut.vs === 'load') {
        // 浏览器估计能一口气播完就开始；等够了时间、手头又有 8 秒以上的缓冲也开始；再不行就不等了
        Cut.vT += dt;
        const ahead = v.buffered.length ? v.buffered.end(0) : 0;
        if (v.readyState >= 4 || (Cut.vT > VIDEO_WAIT && v.readyState >= 3 && ahead >= 8)) Cut.startVideo();
        else if (Cut.vT > VIDEO_WAIT) Cut.videoFail(true);
      } else if (Cut.vs === 'play' && !Cut.held) {
        const h = Cut.vid.hold && Cut.vid.hold[Cut.vi];
        if (h && v.currentTime >= h[0]) { v.pause(); Cut.held = true; Cut.button(h[1]); }
      }
    },
    startVideo() {
      const v = Cut.v;
      Cut.vs = 'start';
      const ok = () => { if (Cut.v !== v) return; Cut.vs = 'play'; Cut.sawVideo = true; Cut.msgEl.textContent = ''; };
      const no = e => {
        if (Cut.v !== v) return;
        // 浏览器不让带声音自动播放：等玩家点一下
        if (e && e.name === 'NotAllowedError') { Cut.vs = 'gate'; Cut.msgEl.textContent = ''; Cut.button('▶ 播放'); }
        else Cut.videoFail();
      };
      let p;
      try { p = v.play(); } catch (e) { no(e); return; }
      if (p && p.then) p.then(ok, no); else ok();
    },
    // 字幕压在画面（16:9、居中）下沿，按钮在字幕上面一点；字号跟着画面大小走
    placeAct() {
      const W = window.innerWidth, H = window.innerHeight, h = Math.min(H, W * 9 / 16);
      Cut.actEl.style.bottom = Math.round((H - h) / 2 + h * 0.17) + 'px';
      Cut.subEl.style.bottom = Math.round((H - h) / 2 + h * 0.045) + 'px';
      Cut.el.style.setProperty('--cut-fs', Math.round(clamp(h * 0.04, 17, 44)) + 'px');
    },
    button(text) {
      Cut.actEl.textContent = '';
      const b = document.createElement('button'); b.className = 'big'; b.textContent = text; Cut.actEl.appendChild(b);
    },
    // 成片播不了。slow = 只是缓冲太慢：文件接着下，下次（比如重看）还可以再试
    videoFail(slow) {
      const id = Cut.vidId, v = Cut.v;
      console.warn('[海洋崛起] 成片 ' + id + (slow ? ' 缓冲太慢' : ' 播不了') + '，改用' + (SEQ[id] ? '代码画的分镜' : '文字开场'));
      if (slow) { Cut.dropVideo(true); Cut._pre[id] = v; } else { Cut._bad[id] = true; Cut.dropVideo(); }
      if (VIDEO[id].one) Cut.scene();   // 只是一幕：这一幕用代码画
      else if (SEQ[id]) Cut.playSeq(id); else Cut.stop();
    },
    dropVideo(keep) {
      const v = Cut.v;
      if (!v) return;
      Cut.v = null; Cut.vid = null; Cut.vs = ''; Cut.held = false;
      Cut.subEl.textContent = ''; Cut.cardEl.textContent = ''; Cut.subEl.style.bottom = '';
      v.onended = v.onerror = v.onwaiting = v.onplaying = null;
      try { v.pause(); } catch (e) {}
      v.remove();
      if (!keep) { v.removeAttribute('src'); try { v.load(); } catch (e) {} }   // 不再占着下载和解码
      Cut.el.classList.remove('video'); Cut.msgEl.textContent = ''; Cut.actEl.textContent = ''; Cut.actEl.style.bottom = '';
    },
    next() {
      if (++Cut.i >= Cut.seq.length) { Cut.stop(); return; }
      const sc = Cut.sc = Cut.seq[Cut.i];
      if (sc.clip && Cut.videoOk(sc.clip)) { Cut.playVideo(sc.clip); return; }
      Cut.scene();
    },
    // 从头开始代码画的这一幕
    scene() {
      const sc = Cut.sc;
      Cut.st = 0; Cut.held = false; Cut.subI = 0; Cut.evI = 0; Cut.beatT = 0.4; Cut.lines = [];
      Cut.subEl.textContent = ''; Cut.actEl.textContent = '';
      Snd.setCue(sc.snd || { mood: 'void' });
    },
    stop() {
      if (!Cut.on) return;
      Cut.on = false;
      Cut.dropVideo();
      Cut.el.classList.add('hidden'); Cut.subEl.textContent = ''; Cut.actEl.textContent = '';
      Snd.setCue(null);
      const done = Cut.opt.onDone; Cut.opt = {};
      if (done) done();
    },
    skip() { Cut.stop(); },
    // 点了画面上的按钮（「握住它的手」「启动」；成片里是「答应它」「把灯打开」和被浏览器拦下时的「播放」）
    go() {
      if (!Cut.on) return;
      if (Cut.v) {
        if (Cut.vs === 'gate') { Cut.actEl.textContent = ''; Cut.startVideo(); }
        else if (Cut.held) {
          Cut.held = false; Cut.vi++; Cut.actEl.textContent = '';
          if (Cut.v.ended || Cut.v.duration - Cut.v.currentTime < 0.4) Cut.endVideo(); else Cut.v.play().catch(() => {});
        }
      } else if (Cut.held) Cut.next();
    },

    // 每帧调用（main.js 的 frame）
    update(dt) {
      if (!Cut.on) return;
      if (Cut.v) { Cut.updateVideo(dt); return; }
      Cut.T += dt;
      if (!Cut.held) {
        Cut.st += dt;
        if (Cut.st >= Cut.sc.dur) {
          if (Cut.sc.hold) {
            Cut.st = Cut.sc.dur; Cut.held = true;
            const b = document.createElement('button'); b.className = 'big'; b.textContent = Cut.sc.hold; Cut.actEl.appendChild(b);
          } else { Cut.next(); if (!Cut.on || Cut.v) return; }
        }
      }
      Cut.subs(); Cut.events(dt); Cut.render();
    },
    subs() {
      const list = Cut.sc.sub || [], st = Cut.st;
      while (Cut.subI < list.length && st >= list[Cut.subI][0]) {
        const [at, dur, text, who] = list[Cut.subI++];
        const p = document.createElement('p');
        if (who) { p.className = 'tide'; const b = document.createElement('b'); b.textContent = who === TIDE ? '潮汐' : who; p.appendChild(b); }
        p.appendChild(document.createTextNode(typeof text === 'function' ? text(Cut.vars) : text)); // 小岛名是玩家起的，只当文字用
        Cut.subEl.appendChild(p); Cut.lines.push({ p, end: at + dur });
      }
      for (const l of Cut.lines) if (!l.out && st >= l.end) { l.out = true; l.p.classList.add('out'); setTimeout(() => l.p.remove(), 900); }
    },
    events(dt) {
      const sc = Cut.sc;
      while (sc.ev && Cut.evI < sc.ev.length && Cut.st >= sc.ev[Cut.evI][0]) { const e = sc.ev[Cut.evI++]; Snd[e[1]](e[2]); }
      if (sc.beat && (Cut.beatT -= dt) <= 0) { Cut.beatT = sc.beat(Cut.st); Snd.thump(Cut.held ? 0.6 : 0.9); }
    },
    render() {
      const sc = Cut.sc, x = Cut.x, W = Cut.W, H = Cut.H, st = Cut.st, p = clamp(st / sc.dur, 0, 1), T = Cut.T;
      x.setTransform(Cut.S, 0, 0, Cut.S, 0, 0);
      x.globalAlpha = 1;
      const img = sc.art && Cut.art[sc.art];
      if (img) { // 插画铺底，缓慢推近
        const k = Math.max(W / img.width, H / img.height) * (1 + 0.06 * p), w = img.width * k, h = img.height * k;
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      } else Cut.draw[sc.id](x, st, p, W, H, T);
      if (Cut.over[sc.id]) Cut.over[sc.id](x, st, p, W, H, T);
      const f = Math.max(sc.cutIn ? 0 : 1 - st / 0.9, sc.hold || sc.cutOut ? 0 : (st - (sc.dur - 0.7)) / 0.7);
      if (f > 0) { x.fillStyle = `rgba(0,0,0,${Math.min(1, f)})`; x.fillRect(0, 0, W, H); }
      x.fillStyle = '#000'; // 上下黑边；下面那条宽一些，字幕放在里面
      x.fillRect(0, 0, W, Math.round(H * 0.085)); x.fillRect(0, H - Math.round(H * 0.14), W, Math.round(H * 0.14));
    },

    // ============================================================== 各幕的画面
    draw: {
      // ① 破云：天色由蓝转黑，云向下掠过，地平线弯成弧
      rise(x, st, p, W, H, T) {
        const a = sm(0.05, 0.75, p);
        const g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, rgb([70, 118, 190], [3, 4, 14], a)); g.addColorStop(1, rgb([200, 216, 234], [12, 18, 52], a));
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, sm(0.38, 0.92, p), T);
        const hz = sm(0.28, 1, p);
        if (hz > 0) Cut.limb(x, W * 0.5, H * (1.3 - 0.51 * hz), W * 1.9, T, W, H);
        const ca = 1 - sm(0.3, 0.55, p);
        if (ca > 0) Cut.cloudLayer(x, W, H, st, ca, 0);
        Cut.carrier(x, W * 0.5, H * lerp(0.6, 0.46, sm(0, 1, p)) + Math.sin(T * 0.9) * 4, W * lerp(0.44, 0.27, sm(0, 1, p)), { T, glow: 1 });
        if (ca > 0) Cut.cloudLayer(x, W, H, st, ca * 0.9, 1);
      },
      // ② 星灭：右上方的星星一颗颗熄灭，巨环和多面体显形
      dark(x, st, p, W, H, T) {
        x.fillStyle = '#03040e'; x.fillRect(0, 0, W, H);
        const ox = W * 0.68, oy = H * 0.36, R = sm(0.04, 0.62, p) * H * 0.46;
        Cut.stars(x, W, H, 1, T, s => clamp((Math.hypot(s.u * W - ox, (s.v * H - oy) * 1.3) - R * (0.7 + s.c * 0.6)) / 10, 0, 1));
        const a = sm(0.4, 0.82, p);
        if (a > 0) Cut.gods(x, ox, oy, H * 0.3, a, T);
        Cut.limb(x, W * 0.5, H * 0.79, W * 1.9, T, W, H);
        Cut.carrier(x, W * 0.3, H * 0.62 + Math.sin(T * 0.9) * 3, W * 0.17, { T, glow: 1 });
      },
      // ③ 裁定：光束、裂纹、碎裂
      strike(x, st, p, W, H, T) {
        const sh = st > 5 && st < 12 ? sm(5, 9, st) * (1 - sm(10.5, 12, st)) * 6 : 0;
        x.save();
        if (sh) x.translate(Math.sin(T * 47) * sh, Math.cos(T * 53) * sh);
        x.fillStyle = '#02030b'; x.fillRect(-10, -10, W + 20, H + 20);
        Cut.stars(x, W, H, 0.9, T);
        const px = W * 0.37, py = H * 0.55, r = H * 0.24, gx = W * 0.76, gy = H * 0.26;
        Cut.gods(x, gx, gy, H * 0.19, 1, T);
        const ix = px - r * 0.25, iy = py - r * 0.3;
        if (st < 10) Cut.planet(x, px, py, r, { T, glow: sm(3, 5.6, st), crack: sm(5, 9.3, st) });
        else {
          const b = sm(10, 15, st);
          Cut.chunks(x, px, py, r, b, T);
          x.strokeStyle = `rgba(255,220,190,${(1 - b) * 0.5})`; x.lineWidth = 2 + 6 * (1 - b);
          x.beginPath(); x.arc(px, py, r * (1 + b * 3.2), 0, 7); x.stroke();
        }
        const b = sm(0.6, 3, st), bo = 1 - sm(9, 10, st);
        if (b > 0 && bo > 0) { // 光束：细得像一根线
          const ex = lerp(gx, ix, b), ey = lerp(gy, iy, b);
          for (const [w, al] of [[10, 0.07], [4, 0.2], [1.4, 1]]) {
            x.strokeStyle = `rgba(255,255,255,${al * bo})`; x.lineWidth = w * (1 + sm(3, 9, st));
            x.beginPath(); x.moveTo(gx, gy); x.lineTo(ex, ey); x.stroke();
          }
        }
        x.restore();
      },
      // ④ 抉择 / 上传：同一个场景，母舰在头顶解体
      choice(x, st, p, W, H, T) { Cut.bridge(x, st, 0, W, H, T); },
      upload(x, st, p, W, H, T) { Cut.bridge(x, 16, st, W, H, T); },
      // ⑤ 漂流
      drift(x, st, p, W, H, T) {
        x.fillStyle = '#010106'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.45, T);
        Cut.debris(x, W, H, T, 1 - sm(0, 0.75, p), false);
        const beat = Math.pow(Math.max(0, Math.sin(st * Math.PI / (1 + st * 0.22))), 10);
        Cut.pod(x, W * 0.5 + Math.sin(T * 0.23) * W * 0.02, H * 0.45 + Math.cos(T * 0.19) * H * 0.02, H * 0.034, { rot: T * 0.45, on: 0.12 + beat * 0.5, arm: 0 });
      },
      // ⑥ 醒来
      wake(x, st, p, W, H, T) {
        const g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#03040c'); g.addColorStop(1, '#080b1e');
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.9, T);
        Cut.glowDot(x, W * 0.15, H * 0.25, H * 0.13, [255, 244, 214], 0.9);      // 太阳：小而刺眼
        x.fillStyle = '#fff'; x.beginPath(); x.arc(W * 0.15, H * 0.25, H * 0.012, 0, 7); x.fill();
        const ex = W * 0.8, ey = H * 0.31, er = H * 0.062;                        // 地核的余烬
        Cut.glowDot(x, ex, ey, er * 4.5, [255, 96, 40], 0.22);
        const eg = x.createRadialGradient(ex - er * 0.3, ey - er * 0.3, er * 0.1, ex, ey, er);
        eg.addColorStop(0, '#ffb070'); eg.addColorStop(0.5, '#e2481c'); eg.addColorStop(1, '#4a1006');
        x.fillStyle = eg; x.beginPath(); x.arc(ex, ey, er, 0, 7); x.fill();
        Cut.debris(x, W, H, T, 0.1, true);
        const on = sm(0.08, 0.3, p), cx = W * 0.47, cy = H * 0.62, r = H * 0.055;
        Cut.pod(x, cx, cy + Math.sin(T * 0.5) * 3, r, { rot: -0.18 + Math.sin(T * 0.3) * 0.03, on, arm: sm(0.3, 0.8, p), lamp: on });
        if (on > 0.5 && Math.sin(T * 3) > -0.3) { // 电量
          x.font = `${Math.max(11, r * 0.42)}px Consolas, monospace`; x.textAlign = 'left'; x.fillStyle = '#ff5a4a';
          x.fillText('▮ 3%', cx + r * 1.5, cy - r * 1.5);
        }
      },
      // 片名
      title(x, st, p, W, H, T) {
        x.fillStyle = '#020309'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.5, T);
        const a = sm(0.5, 2.2, st) * (1 - sm(5, 6.3, st)), u = Math.min(W / 14, H / 8);
        x.textAlign = 'center'; x.globalAlpha = a;
        x.fillStyle = '#8ff4ff'; x.font = `${u * 0.3}px ${FONT}`; x.fillText('第 二 部', W / 2, H * 0.4);
        x.fillStyle = '#f6ecd6'; x.font = `${u}px ${FONT}`; x.fillText('群 星 余 烬', W / 2, H * 0.4 + u * 1.25);
        x.fillStyle = '#8ea4c6'; x.font = `${u * 0.2}px Georgia, serif`; x.fillText('E M B E R S   A M O N G   T H E   S T A R S', W / 2, H * 0.4 + u * 1.85);
        x.globalAlpha = 1;
      },
      // ---------------------------------------------------- 星区转移
      // 点火：星星拉成线，出发地在左下角越缩越小
      burn(x, st, p, W, H, T) {
        const v = Cut.vars, e = sm(0, 1, p), pw = sm(0.4, 1.6, st);
        x.fillStyle = '#03040d'; x.fillRect(0, 0, W, H);
        Cut.streak(x, W, H, T, sm(1.2, 5, st), Math.pow(Math.max(0, st - 1.2), 2) * 0.02);
        Cut.place(x, v.fromBg, W * lerp(0.26, 0.1, e), H * lerp(0.62, 0.74, e), Math.min(H, W * 1.3) * lerp(0.17, 0.04, e), T);   // 竖屏时按宽度缩小
        Cut.carrier(x, W * lerp(0.46, 0.6, e) + Math.sin(T * 40) * pw * 1.2, H * lerp(0.5, 0.42, e), W * lerp(0.3, 0.2, e), { T, plume: pw });
      },
      // 抵达：星星慢下来，目的地从一个点长成一个球
      arrive(x, st, p, W, H, T) {
        const v = Cut.vars, e = 1 - Math.pow(1 - clamp(st / 5.2, 0, 1), 3), sl = 1 - sm(0, 2.4, st);
        x.fillStyle = '#03040d'; x.fillRect(0, 0, W, H);
        Cut.streak(x, W, H, T, sl, 0.3 + (1 - sl * sl) * 0.12);
        Cut.place(x, v.toBg, W * 0.66, H * 0.45, Math.min(H, W * 1.2) * lerp(0.012, 0.25, e), T);
        Cut.carrier(x, W * lerp(0.2, 0.3, e), H * lerp(0.68, 0.62, e), W * 0.16, { T, plume: sl, brake: 1 });
        const a = sm(2.6, 3.8, st), u = Math.min(W / 16, H / 9);
        x.textAlign = 'left'; x.globalAlpha = a;
        x.fillStyle = '#8ff4ff'; x.font = `${u * 0.34}px ${FONT}`; x.fillText(v.ord || '', W * 0.08, H * 0.24);
        x.fillStyle = '#f6ecd6'; x.font = `${u * 0.9}px ${FONT}`; x.fillText(v.to || '', W * 0.08, H * 0.24 + u * 1.05);
        x.globalAlpha = 1;
      },
      // ---------------------------------------------------- 记忆回放一：黑匣子
      // 四根功率条升满，然后只剩计时器在走；时空的涟漪一圈圈传出去
      m1rec(x, st, p, W, H, T) {
        x.fillStyle = '#02050a'; x.fillRect(0, 0, W, H);
        const u = Math.min(W / 30, H / 17), cx = W / 2, cy = H * 0.43, bh = H * 0.28, bw = u * 1.5, gap = Math.min(u * 3.4, W * 0.2);
        if (st > 5.2) {
          x.lineWidth = 1.3;
          for (let n = 0; n < 6; n++) { const f = ((st - 5.2) * 0.16 + n / 6) % 1; x.strokeStyle = `rgba(165,107,255,${(1 - f) * 0.42})`; x.beginPath(); x.ellipse(cx, cy, f * W * 0.62, f * W * 0.3, 0, 0, 7); x.stroke(); }
        }
        x.textAlign = 'center';
        for (let i = 0; i < 4; i++) {
          const f = sm(0.8 + i * 0.9, 2.2 + i * 0.9, st), bx = cx + (i - 1.5) * gap, full = f >= 0.999;
          x.strokeStyle = 'rgba(140,170,220,0.5)'; x.lineWidth = 1; x.strokeRect(bx - bw / 2, cy - bh / 2, bw, bh);
          x.fillStyle = full ? (Math.sin(T * 8 + i) > 0 ? '#ffffff' : '#d9c2ff') : '#a56bff';
          x.fillRect(bx - bw / 2 + 2, cy + bh / 2 - 2 - (bh - 4) * f, bw - 4, (bh - 4) * f);
          x.fillStyle = '#8ea4c6'; x.font = `${u * 0.52}px ${FONT}`; x.fillText(['一号', '二号', '三号', '四号'][i], bx, cy + bh / 2 + u * 0.9);
          x.fillStyle = full ? '#fff' : '#b9a0e6'; x.font = `${u * 0.5}px ${MONO}`; x.fillText(Math.round(f * 100) + '%', bx, cy - bh / 2 - u * 0.4);
        }
        if (st > 5.4) {
          const t = clamp((st - 5.4) / 5.6, 0, 1) * 41;
          x.fillStyle = '#f6ecd6'; x.font = `${u * 1.15}px ${MONO}`; x.fillText(`T + ${t.toFixed(1).padStart(4, '0')} 秒`, cx, H * 0.8);
        }
        Cut.recHead(x, W, H, T, '舰桥记录 · 最后一段', st > 5.2 ? '反重力引擎 · 满功率' : '反重力引擎 · 输出功率');
        Cut.scan(x, W, H, T);
      },
      // 涟漪走到二十光秒半之外，那里有东西；光再原路落回来
      m1hit(x, st, p, W, H, T) {
        const u = Math.min(W / 30, H / 17);
        x.textAlign = 'center';
        if (st >= 6.6) { // 记录到这里断了
          x.fillStyle = '#04060c'; x.fillRect(0, 0, W, H);
          Cut.noise(x, W, H, 0.5);
          x.fillStyle = '#8ea4c6'; x.font = `${u * 0.7}px ${MONO}`; x.fillText('— 记录中断 —', W / 2, H * 0.47);
          return;
        }
        x.fillStyle = '#02030a'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.7, T);
        const ax = W * 0.22, ay = H * 0.54, bx = W * 0.8, by = H * 0.38, d = Math.hypot(bx - ax, by - ay), dir = Math.atan2(by - ay, bx - ax);
        const out = sm(0.4, 3.4, st), back = sm(4.2, 6.5, st), seen = sm(3.1, 3.9, st), la = sm(1.2, 2.2, st);
        x.strokeStyle = `rgba(142,164,198,${0.3 * la})`; x.lineWidth = 1; x.setLineDash([5, 7]);
        x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); x.setLineDash([]);
        x.fillStyle = `rgba(142,164,198,${la})`; x.font = `${u * 0.55}px ${FONT}`; x.fillText('20.5 光秒', (ax + bx) / 2, (ay + by) / 2 + u * 1.4);
        x.lineWidth = 1.5;
        for (let n = 0; n < 3; n++) { // 涟漪
          const r = d * out - n * d * 0.07, al = (0.6 - n * 0.16) * (1 - sm(3.4, 4.4, st));
          if (r > 0 && al > 0) { x.strokeStyle = `rgba(165,107,255,${al})`; x.beginPath(); x.arc(ax, ay, r, dir - 0.75, dir + 0.75); x.stroke(); }
        }
        Cut.carrier(x, ax, ay, Math.min(W * 0.16, H * 0.3), { T, glow: 1 });
        const s = Math.min(H * 0.075, W * 0.08), pt = k => [bx + Math.cos(0.5 + k * 1.5708) * s * (k % 2 ? 0.5 : 1.3), by + Math.sin(0.5 + k * 1.5708) * s * (k % 2 ? 0.5 : 1.3)];
        x.fillStyle = '#000'; x.beginPath(); for (let k = 0; k < 4; k++) { const q = pt(k); k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); } x.closePath(); x.fill();
        x.strokeStyle = `rgba(255,255,255,${0.75 * seen})`; x.lineWidth = 1; x.stroke();
        x.strokeStyle = `rgba(255,255,255,${0.3 * seen})`; x.beginPath(); x.moveTo(...pt(0)); x.lineTo(...pt(2)); x.stroke();
        if (back > 0) { // 落回来的光：细得像一根线
          const ex = lerp(bx, ax, back), ey = lerp(by, ay, back);
          for (const [w, al] of [[8, 0.08], [3.5, 0.2], [1.3, 1]]) { x.strokeStyle = `rgba(255,255,255,${al})`; x.lineWidth = w; x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.stroke(); }
        }
        x.fillStyle = '#ff5a4a'; x.font = `${u * 1.05}px ${MONO}`; x.fillText('T + 41.0 秒', W / 2, H * 0.085 + u * 2.6);
        Cut.recHead(x, W, H, T, '舰桥记录 · 复盘', '');
      },
      // ---------------------------------------------------- 记忆回放二：月面日志
      // 月球背面的试验场：两根塔架托着一只环，点火
      m2site(x, st, p, W, H, T) {
        x.fillStyle = '#020308'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.9, T);
        const hz = H * 0.6, R = W * 1.7;
        x.save(); x.beginPath(); x.arc(W / 2, hz + R, R, 0, 7); x.clip();
        const g = x.createLinearGradient(0, hz, 0, H * 0.9);
        g.addColorStop(0, '#a4a4ac'); g.addColorStop(0.45, '#6a6a74'); g.addColorStop(1, '#34343e');
        x.fillStyle = g; x.fillRect(0, hz - 4, W, H - hz + 4);
        for (let i = 0; i < 26; i++) { // 环形山：越近越大
          const t = hash(i, 912), ex = hash(i, 911) * W, ey = hz + H * (0.025 + t * t * 0.25), rx = W * (0.012 + 0.05 * t * hash(i, 913));
          x.fillStyle = 'rgba(30,30,40,0.35)'; x.beginPath(); x.ellipse(ex, ey, rx, rx * 0.26, 0, 0, 7); x.fill();
          x.strokeStyle = 'rgba(245,245,255,0.3)'; x.lineWidth = 1; x.beginPath(); x.ellipse(ex, ey, rx, rx * 0.26, 0, 0.2, Math.PI - 0.2); x.stroke();
        }
        x.restore();
        for (let i = 0; i < 3; i++) { // 基地：几座小穹顶，暖色的窗
          const dx = W * (0.14 + i * 0.075), r = H * (0.032 + 0.012 * (i % 2)), dy = hz + H * 0.04;
          x.fillStyle = '#8d919c'; x.beginPath(); x.arc(dx, dy, r, Math.PI, 0); x.fill();
          x.fillStyle = '#ffd98a'; x.fillRect(dx - r * 0.3, dy - r * 0.5, r * 0.28, r * 0.22);
        }
        const cx = W * 0.58, gy = hz + H * 0.06, ry = Math.min(H * 0.09, W * 0.12), cy = gy - ry * 2, on = sm(3.5, 5.5, st);
        if (on > 0) {
          Cut.glowDot(x, cx, cy, ry * (1.5 + 2.5 * on), [165, 107, 255], 0.5 * on);
          x.lineWidth = 1.3;
          for (let n = 0; n < 4; n++) { const f = ((st - 3.5) * 0.2 + n / 4) % 1; x.strokeStyle = `rgba(165,107,255,${(1 - f) * 0.45 * on})`; x.beginPath(); x.ellipse(cx, cy, f * W * 0.46, f * W * 0.19, 0, 0, 7); x.stroke(); }
        }
        x.strokeStyle = '#70747e'; x.lineWidth = Math.max(2, H * 0.006); x.lineCap = 'round'; x.beginPath();
        for (const sx of [-1, 1]) { x.moveTo(cx + sx * ry * 1.7, gy); x.lineTo(cx + sx * ry * 1.08, cy); x.moveTo(cx + sx * ry * 1.25, gy); x.lineTo(cx + sx * ry * 1.08, cy); x.moveTo(cx + sx * ry * 1.6, gy - ry * 0.6); x.lineTo(cx + sx * ry * 1.2, gy - ry * 0.6); }
        x.stroke();
        x.strokeStyle = rgb([112, 116, 126], [232, 218, 255], on); x.lineWidth = Math.max(3, H * 0.012);
        x.beginPath(); x.ellipse(cx, cy, ry * 1.08, ry * 0.36, 0, 0, 7); x.stroke();
        if (on > 0) Cut.glowDot(x, cx, cy, ry * 0.6 * on, [255, 255, 255], 0.8 * on);
        Cut.recHead(x, W, H, T, '月面日志 · 第 1 天', st > 6.2 ? '引力引擎一号机 · 读数正常' : st > 3.5 ? '引力引擎一号机 · 点火' : '引力引擎一号机 · 待机');
        Cut.scan(x, W, H, T);
      },
      // 卫星图：十九天之后，两道细线落在两极，冰盖化掉，陆地沉下去
      m2ice(x, st, p, W, H, T) {
        x.fillStyle = '#02030a'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.5, T);
        const cx = W * 0.5, cy = H * 0.47, r = Math.min(H * 0.27, W * 0.36), melt = sm(5.4, 10.6, st), day = 1 + Math.floor(18 * clamp(st / 4, 0, 1)), k = 1 - melt;
        Cut.glowDot(x, cx, cy, r * 1.16, [110, 215, 255], 0.3);
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
        const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
        g.addColorStop(0, '#74e2e8'); g.addColorStop(0.45, '#2590c4'); g.addColorStop(1, '#0b2a66');
        x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        for (let i = 0; i < 9; i++) { // 陆地：洪水来了就一块块沉下去
          x.globalAlpha = clamp(1 - melt * 1.7 + hash(i, 936) * 0.6, 0, 1);
          x.fillStyle = i % 3 ? '#5f8f5a' : '#a08a5c';
          x.beginPath(); x.ellipse(cx + (hash(i, 931) - 0.5) * r * 1.5, cy + (hash(i, 932) - 0.5) * r * 1.05, r * (0.12 + hash(i, 933) * 0.22), r * (0.08 + hash(i, 934) * 0.13), hash(i, 935) * 3, 0, 7); x.fill();
        }
        x.globalAlpha = 1;
        const hot = sm(4.6, 5.6, st) * k;
        for (const sy of [-1, 1]) { // 两极的冰盖
          if (k > 0.02) { x.fillStyle = '#f4fbff'; x.beginPath(); x.ellipse(cx, cy + sy * r * 0.95, r * 0.6 * k, r * 0.24 * k, 0, 0, 7); x.fill(); }
          if (hot > 0.02) Cut.glowDot(x, cx, cy + sy * r * 0.86, r * 0.42, [255, 130, 60], 0.65 * hot);
        }
        x.fillStyle = 'rgba(255,255,255,0.26)';
        for (let i = 0; i < 9; i++) { const q = ((hash(i, 937) + T * 0.006) % 1) * 2.2 - 1.1; x.beginPath(); x.ellipse(cx + q * r, cy + (hash(i, 938) - 0.5) * r * 1.4, r * (0.1 + hash(i, 939) * 0.18), r * 0.03, -0.2, 0, 7); x.fill(); }
        const sh = x.createRadialGradient(cx - r * 0.5, cy - r * 0.55, r * 0.5, cx - r * 0.2, cy - r * 0.2, r * 1.5);
        sh.addColorStop(0, 'rgba(2,6,24,0)'); sh.addColorStop(1, 'rgba(2,6,24,0.9)');
        x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        x.restore();
        const b = sm(4.2, 5.2, st), bo = 1 - sm(9.6, 10.6, st);
        if (b > 0 && bo > 0) for (const sy of [-1, 1]) { // 两道细线，一道落在北极，一道落在南极
          const gx = W * 0.95, gy = H * 0.16, ex = lerp(gx, cx + r * 0.12, b), ey = lerp(gy, cy + sy * r * 0.86, b);
          for (const [w, al] of [[6, 0.1], [1.3, 0.95]]) { x.strokeStyle = `rgba(255,255,255,${al * bo})`; x.lineWidth = w; x.beginPath(); x.moveTo(gx, gy); x.lineTo(ex, ey); x.stroke(); }
        }
        Cut.recHead(x, W, H, T, `卫星图 · 第 ${day} 天`, st > 5 ? '两极同时升温 · 位置误差 0' : '冰盖面积 · 正常', st > 5);
        Cut.scan(x, W, H, T);
      },
      // 船员名单一行行滚上去，停在最后一行；旁边是一张戴红围巾的照片
      m2crew(x, st, p, W, H, T) {
        x.fillStyle = '#03050c'; x.fillRect(0, 0, W, H);
        const u = Math.min(W / 30, H / 17), rows = ['指令长', '引擎工程师', '引擎工程师', '领航员', '医师', '记录员', '——'];
        const lx = W * 0.09, rh = u * 1.9, y0 = H * 0.5 + (1 - sm(0.3, 6, st)) * rh * 7.5;
        x.textAlign = 'left';
        rows.forEach((role, i) => {
          const y = y0 - (6 - i) * rh, last = i === 6;
          if (y < H * 0.2 || y > H * 0.83) return;
          x.globalAlpha = (last ? 1 : 0.55) * clamp((y - H * 0.2) / (H * 0.08), 0, 1);
          x.fillStyle = last ? '#8ff4ff' : '#8ea4c6'; x.font = `${u * 0.62}px ${MONO}`; x.fillText('0' + (i + 1), lx, y);
          x.fillStyle = last ? 'rgba(143,244,255,0.35)' : 'rgba(142,164,198,0.3)'; x.fillRect(lx + u * 1.6, y - u * 0.55, u * (3 + hash(i, 941) * 2.5), u * 0.7);   // 被海水泡掉的名字
          x.fillStyle = last ? '#f6ecd6' : '#8ea4c6'; x.font = `${u * 0.62}px ${FONT}`; x.fillText(role, lx + u * 8, y);
        });
        x.globalAlpha = 1;
        const pa = sm(6.4, 8.4, st);
        if (pa > 0) {
          const pw = Math.min(H * 0.26, W * 0.3), ph = pw * 1.25, px = W * 0.62, py = H * 0.47 - ph / 2;
          x.globalAlpha = pa; x.fillStyle = '#0c1424'; x.fillRect(px, py, pw, ph);
          x.save(); x.beginPath(); x.rect(px, py, pw, ph); x.clip();
          Cut.hero(x, px + pw * 0.56, py + ph * 2.2, ph * 2.2, { T: 0.6, a: pa, reach: 0 });
          x.restore();
          x.globalAlpha = pa; x.strokeStyle = '#8ff4ff'; x.lineWidth = 1.5; x.strokeRect(px, py, pw, ph);
          x.fillStyle = '#8ea4c6'; x.font = `${u * 0.5}px ${FONT}`; x.fillText('07 · 冷冻舱坠海 · 失联', px, py + ph + u * 0.95);
          x.globalAlpha = 1;
        }
        Cut.recHead(x, W, H, T, '试验船「旅人」号 · 船员名单', '');
        Cut.scan(x, W, H, T);
      },
      // ---------------------------------------------------- 记忆回放三：火星最后的广播
      // 殖民地的夜景：四十七年里，窗一扇扇暗下去
      m3city(x, st, p, W, H, T) {
        const alive = 1 - sm(1.5, 10.4, st), yr = 1 + Math.floor(46 * sm(1, 10.6, st));
        Cut.marsCity(x, W, H, T, alive, true);
        Cut.recHead(x, W, H, T, `火星殖民地 · 第 ${yr} 年`, `人口 ${Math.max(1, Math.round(4120 * Math.pow(alive, 1.6))).toLocaleString('en-US')}`, alive < 0.25);
        Cut.scan(x, W, H, T);
      },
      // 只剩一扇窗。广播播完，它也灭了；旁边那台老火星车的灯还在闪
      m3cast(x, st, p, W, H, T) {
        const on = st < 9.2, talk = (st > 0.8 && st < 3) || (st > 3.8 && st < 6) || (st > 6.6 && st < 8.9);
        Cut.marsCity(x, W, H, T, 0, on);
        const u = Math.min(W / 30, H / 17), n = 44, bw = Math.min(W * 0.012, u * 0.34), x0 = W / 2 - n * bw * 0.75, y = H * 0.33;
        x.fillStyle = on ? '#7fdfe8' : '#ff5a4a';   // 声波
        for (let i = 0; i < n; i++) {
          const a = on ? (talk ? 0.2 + 0.8 * Math.abs(Math.sin(T * 9 + i * 1.7) * Math.sin(T * 5.3 + i * 0.6)) : 0.05 + 0.04 * Math.abs(Math.sin(T * 3 + i))) : 0.02;
          x.fillRect(x0 + i * bw * 1.5, y - a * H * 0.055, bw, Math.max(1.5, a * H * 0.11));
        }
        const rx = W * 0.8, ry = H * 0.74, s = Math.min(H, W) * 0.011;   // 那台老火星车：只是一个剪影
        x.fillStyle = '#120a08';
        x.fillRect(rx - 5 * s, ry - 5 * s, 10 * s, 3.4 * s); x.fillRect(rx - 2.6 * s, ry - 10 * s, 0.8 * s, 5 * s); x.fillRect(rx - 4 * s, ry - 11.4 * s, 3.4 * s, 1.8 * s);
        for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(rx + sx * 5 * s, ry - 5 * s); x.lineTo(rx + sx * 12 * s, ry - 8.5 * s); x.lineTo(rx + sx * 12 * s, ry - 3 * s); x.lineTo(rx + sx * 5 * s, ry - 3.4 * s); x.fill(); }
        for (const wx of [-4, 0, 4]) { x.beginPath(); x.arc(rx + wx * s, ry - 0.8 * s, 1.5 * s, 0, 7); x.fill(); }
        if (Math.sin(T * 2.6) > 0.2) { Cut.glowDot(x, rx - 2.3 * s, ry - 10.6 * s, s * 5, [0, 240, 255], 0.6); x.fillStyle = '#bff6ff'; x.fillRect(rx - 2.8 * s, ry - 11 * s, s, s); }
        Cut.recHead(x, W, H, T, '乌托邦站 · 最后一次广播', on ? '全频段 · 无人应答' : '载波中断', !on);
        Cut.scan(x, W, H, T);
      },
      // ---------------------------------------------------- 记忆回放四：哈勃主镜
      // 透过那面老镜子：长时间曝光之后，石头中间慢慢显出一艘断成两截的船
      m4ark(x, st, p, W, H, T) {
        x.fillStyle = '#010206'; x.fillRect(0, 0, W, H);
        const cx = W / 2, cy = H * 0.47, R = Math.min(H * 0.34, W * 0.42), dev = sm(1.5, 6.5, st);
        x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip();
        x.fillStyle = '#04060e'; x.fillRect(cx - R, cy - R, R * 2, R * 2);
        Cut.stars(x, W, H, 0.8, T);
        x.lineJoin = 'round';
        for (let i = 0; i < 14; i++) { // 石头
          const px = cx + (hash(i, 1411) - 0.5) * R * 2 + Math.sin(T * 0.05 + i) * 5, py = cy + (hash(i, 1412) - 0.5) * R * 2, r = R * (0.03 + hash(i, 1413) * 0.09), n = 6 + (i % 3);
          x.beginPath(); for (let k = 0; k < n; k++) { const a = i + k / n * 6.283, rr = r * (0.65 + 0.5 * hash(i * 9 + k, 1414)); k ? x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr) : x.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); }
          x.closePath(); x.fillStyle = '#1c1f28'; x.fill(); x.strokeStyle = 'rgba(170,180,200,0.25)'; x.lineWidth = 1; x.stroke();
        }
        x.globalAlpha = dev;
        for (const [ox, oy, rot, len] of [[-0.3, 0.06, -0.24, 0.5], [0.36, -0.12, -0.06, 0.34]]) { // 船：一根带肋的黑色长梭，断成了两截
          x.save(); x.translate(cx + ox * R, cy + oy * R); x.rotate(rot);
          const L = len * R;
          x.fillStyle = '#000'; x.beginPath(); x.moveTo(-L, 0); x.quadraticCurveTo(-L * 0.2, -L * 0.22, L, -L * 0.07); x.lineTo(L * 0.9, L * 0.08); x.quadraticCurveTo(-L * 0.2, L * 0.22, -L, 0); x.fill();
          x.strokeStyle = 'rgba(200,225,255,0.75)'; x.lineWidth = 1.2; x.stroke();
          x.strokeStyle = 'rgba(200,225,255,0.3)'; x.beginPath(); for (let k = -4; k <= 4; k++) { const q = k / 5, hh = L * 0.15 * (1 - Math.abs(q) * 0.6); x.moveTo(q * L, -hh); x.lineTo(q * L, hh); } x.stroke();
          x.restore();
        }
        x.globalAlpha = 1;
        x.restore();
        x.strokeStyle = 'rgba(127,223,232,0.6)'; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
        x.strokeStyle = 'rgba(127,223,232,0.22)'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx - R, cy); x.lineTo(cx + R, cy); x.moveTo(cx, cy - R); x.lineTo(cx, cy + R); x.stroke();
        Cut.recHead(x, W, H, T, '观测站 · 最后一组照片', `曝光 ${Math.round(dev * 14400).toLocaleString('en-US')} 秒 · 目标：未编目`);
        Cut.scan(x, W, H, T);
      },
      // 船上的星图：一个个世界被标上同一个符号，然后暗下去；最后一个是这里
      m4map(x, st, p, W, H, T) {
        x.fillStyle = '#02040a'; x.fillRect(0, 0, W, H);
        const u = Math.min(W / 30, H / 17), n = 34, x0 = W * 0.08, y0 = H * 0.22, w = W * 0.84, h = H * 0.54;
        const pts = Array.from({ length: n }, (_, i) => [x0 + hash(i, 1401) * w, y0 + hash(i, 1402) * h, hash(i, 1403)]);
        pts.push([x0 + w * 0.8, y0 + h * 0.8, 2]);
        x.strokeStyle = 'rgba(127,223,232,0.12)'; x.lineWidth = 1; x.beginPath();
        for (let i = 0; i < n; i++) { const q = pts[(i * 7 + 3) % n]; x.moveTo(pts[i][0], pts[i][1]); x.lineTo(q[0], q[1]); }
        x.stroke();
        pts.forEach((q, i) => {
          const last = i === n, at = last ? 10.2 : 1 + q[2] * 8, mark = sm(at, at + 0.5, st), dead = last ? 0 : sm(at + 0.5, at + 1.6, st);
          x.fillStyle = last ? '#ffe9a8' : rgb([190, 235, 255], [40, 50, 70], dead);
          x.beginPath(); x.arc(q[0], q[1], u * (last ? 0.22 : 0.14), 0, 7); x.fill();
          if (mark > 0) { // 那个符号：一个圈，被一道线划掉
            const mx = q[0] + u * 0.55, my = q[1] - u * 0.45, mr = u * (last ? 0.3 : 0.2);
            x.strokeStyle = `rgba(${last ? '255,90,74' : '200,210,230'},${mark * (last ? 1 : 0.8 - dead * 0.4)})`; x.lineWidth = last ? 2 : 1.2;
            x.beginPath(); x.arc(mx, my, mr, 0, 7); x.moveTo(mx - mr * 1.3, my + mr * 1.3); x.lineTo(mx + mr * 1.3, my - mr * 1.3); x.stroke();
          }
          if (last) { x.fillStyle = '#ffe9a8'; x.font = `${u * 0.5}px ${FONT}`; x.textAlign = 'left'; x.fillText('这里', q[0] + u * 0.45, q[1] + u * 0.95); }
        });
        Cut.recHead(x, W, H, T, '异族星图', st > 7 ? '符号的含义：引力引擎' : '符号的含义：未知', st > 7);
        Cut.scan(x, W, H, T);
      },
      // ---------------------------------------------------- 记忆回放五：先驱者镀金板
      // 镀金板翻到背面：它们的字和人刻的对照，一行行译出来，最后只剩一句
      m5code(x, st, p, W, H, T) {
        x.fillStyle = '#04050a'; x.fillRect(0, 0, W, H);
        const u = Math.min(W / 30, H / 17), cx = W / 2, cy = H * 0.47, pw = Math.min(W * 0.66, H * 0.92), ph = pw * 0.6;
        const flip = sm(2, 3.4, st), back = flip > 0.5, rows = 9, done = sm(4, 8.4, st) * rows, fade = sm(8.4, 9.4, st);
        x.save(); x.translate(cx, cy); x.scale(Math.max(0.02, Math.abs(Math.cos(flip * Math.PI))), 1);
        const g = x.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
        g.addColorStop(0, '#ecd070'); g.addColorStop(1, '#a8842e');
        x.fillStyle = g; x.fillRect(-pw / 2, -ph / 2, pw, ph);
        x.strokeStyle = '#6a5018'; x.lineWidth = 2; x.strokeRect(-pw / 2, -ph / 2, pw, ph);
        x.strokeStyle = '#4a360c'; x.lineWidth = 1.5; x.lineCap = 'round';
        if (!back) { // 正面：一束放射线、两个人、一排行星和一条从第三颗出发的线
          const bx = -pw * 0.24, by = -ph * 0.1;
          x.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + 0.2, l = ph * (0.12 + hash(i, 1501) * 0.26); x.moveTo(bx, by); x.lineTo(bx + Math.cos(a) * l, by + Math.sin(a) * l); } x.stroke();
          for (const [hx, hh] of [[pw * 0.18, ph * 0.52], [pw * 0.32, ph * 0.47]]) {
            const top = ph * 0.2 - hh;
            x.beginPath(); x.arc(hx, top + hh * 0.08, hh * 0.07, 0, 7); x.moveTo(hx, top + hh * 0.15); x.lineTo(hx, top + hh * 0.62);
            x.moveTo(hx - hh * 0.16, top + hh * 0.3); x.lineTo(hx + hh * 0.16, top + hh * 0.3); x.moveTo(hx, top + hh * 0.62); x.lineTo(hx - hh * 0.1, top + hh); x.moveTo(hx, top + hh * 0.62); x.lineTo(hx + hh * 0.1, top + hh); x.stroke();
          }
          const py = ph * 0.37;
          for (let i = 0; i < 10; i++) { x.beginPath(); x.arc(-pw * 0.4 + i * pw * 0.085, py, i === 0 ? ph * 0.035 : ph * (i === 5 || i === 6 ? 0.024 : 0.012), 0, 7); x.stroke(); }
          x.beginPath(); x.moveTo(-pw * 0.4 + 3 * pw * 0.085, py - ph * 0.02); x.quadraticCurveTo(-pw * 0.4 + 4.6 * pw * 0.085, py - ph * 0.13, -pw * 0.4 + 6.6 * pw * 0.085, py - ph * 0.07); x.stroke();
        } else { // 背面
          x.globalAlpha = 1 - fade;
          for (let r = 0; r < rows; r++) {
            const ry = -ph * 0.41 + r * ph * 0.092;
            x.beginPath();
            for (let k = 0; k < 16; k++) { // 它们的字：短竖、短横、点
              const gx = -pw * 0.44 + k * pw * 0.026, t = hash(r * 31 + k, 1502);
              if (t < 0.35) { x.moveTo(gx, ry); x.lineTo(gx, ry + ph * 0.045); } else if (t < 0.7) { x.moveTo(gx - pw * 0.008, ry + ph * 0.022); x.lineTo(gx + pw * 0.008, ry + ph * 0.022); } else { x.moveTo(gx + 1.2, ry + ph * 0.022); x.arc(gx, ry + ph * 0.022, 1.2, 0, 7); }
            }
            x.stroke();
            if (r < done) { x.fillStyle = 'rgba(60,40,8,0.55)'; for (let k = 0; k < 5; k++) x.fillRect(pw * 0.04 + k * pw * 0.08, ry + ph * 0.008, pw * (0.03 + hash(r * 7 + k, 1503) * 0.04), ph * 0.03); }   // 人刻的对照
          }
          x.globalAlpha = 1;
        }
        x.restore();
        const fin = sm(8.6, 9.8, st);
        if (fin > 0) { x.globalAlpha = fin; x.textAlign = 'center'; x.fillStyle = '#2a1c04'; x.font = `${Math.min(pw * 0.085, u * 1.7)}px ${FONT}`; x.fillText('凡弯曲时空者，归零。', cx, cy + u * 0.3); x.globalAlpha = 1; }
        Cut.recHead(x, W, H, T, back ? '先驱者镀金板 · 背面' : '先驱者镀金板 · 正面', back ? `已对照 ${Math.min(rows, Math.floor(done))} / ${rows} 行` : '1972 年');
      },
      // 沿着指令链往上爬，尽头是一座空了的大厅
      m5hall(x, st, p, W, H, T) {
        x.fillStyle = '#020308'; x.fillRect(0, 0, W, H);
        const u = Math.min(W / 30, H / 17), cx = W / 2, rise = sm(0.3, 5.6, st), hall = sm(5, 7, st);
        if (hall < 1) {
          x.globalAlpha = 1 - hall;
          const names = ['听针', '巡猎体', '蜂巢节点', '裁定环'], off = rise * 8;
          x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx, H * 0.1); x.lineTo(cx, H * 0.86); x.stroke();
          for (let i = 0; i < 12; i++) {
            const y = H * 0.74 - (i - off) * H * 0.13;
            if (y < H * 0.2 || y > H * 0.84) continue;
            x.fillStyle = '#000'; x.strokeStyle = 'rgba(255,255,255,0.8)'; x.beginPath(); x.moveTo(cx, y - u * 0.5); x.lineTo(cx + u * 0.35, y); x.lineTo(cx, y + u * 0.5); x.lineTo(cx - u * 0.35, y); x.closePath(); x.fill(); x.stroke();
            x.fillStyle = '#8ea4c6'; x.textAlign = 'left'; x.font = `${u * 0.5}px ${FONT}`; x.fillText(names[i] || '——', cx + u * 0.9, y + u * 0.18);
            x.textAlign = 'right'; x.font = `${u * 0.42}px ${MONO}`; x.fillText('第 ' + (i + 1) + ' 级', cx - u * 0.9, y + u * 0.16);
          }
          x.globalAlpha = 1;
        }
        if (hall > 0) { // 两排柱子伸向远处，中间一个空着的台子
          x.globalAlpha = hall;
          const vy = H * 0.44, fg = x.createLinearGradient(0, vy, 0, H * 0.9);
          fg.addColorStop(0, '#0a0c16'); fg.addColorStop(1, '#1a1e30');
          x.fillStyle = fg; x.fillRect(0, vy, W, H - vy);
          x.strokeStyle = 'rgba(150,170,220,0.14)'; x.lineWidth = 1; x.beginPath();
          for (let i = -6; i <= 6; i++) { x.moveTo(cx, vy); x.lineTo(cx + i * W * 0.2, H * 0.9); }
          x.stroke();
          for (let i = 6; i >= 0; i--) { // 远处的先画
            const d = 1 / (1 + i * 0.75), hh = H * 0.5 * d, ww = Math.max(2, W * 0.04 * d), c = 40 + (6 - i) * 14;
            for (const sx of [-1, 1]) { x.fillStyle = `rgb(${c},${c + 8},${c + 30})`; x.fillRect(cx + sx * W * 0.44 * d - ww / 2, vy - hh * 0.5, ww, hh * 0.92); x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(cx + sx * W * 0.44 * d, vy - hh * 0.5, ww / 2, hh * 0.92); }
          }
          x.fillStyle = '#2a2f48'; x.beginPath(); x.moveTo(cx - W * 0.05, vy + H * 0.06); x.lineTo(cx + W * 0.05, vy + H * 0.06); x.lineTo(cx + W * 0.07, vy + H * 0.1); x.lineTo(cx - W * 0.07, vy + H * 0.1); x.fill();   // 空着的台子
          Cut.glowDot(x, cx, vy - H * 0.02, H * 0.2, [150, 170, 230], 0.12);
          x.fillStyle = 'rgba(200,210,240,0.5)';
          for (let i = 0; i < 40; i++) x.fillRect(W * ((hash(i, 1521) + T * 0.004 * (0.3 + hash(i, 1522))) % 1), H * (0.15 + hash(i, 1523) * 0.6) + Math.sin(T * 0.4 + i) * 4, 1.3, 1.3);   // 灰
          x.globalAlpha = 1;
        }
        Cut.recHead(x, W, H, T, '指令链 · 溯源', hall > 0.5 ? '最后一次签发：60,214,000 年前' : `第 ${1 + Math.floor(rise * 8)} 级`, hall > 0.5);
        Cut.scan(x, W, H, T);
      },
      // ---------------------------------------------------- 记忆回放六：旅行者金唱片
      // 唱片在转，一句句问候朝那只环飘过去；环的内侧慢慢亮起来
      m6play(x, st, p, W, H, T) {
        x.fillStyle = '#020206'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.6, T);
        const u = Math.min(W / 30, H / 17), lit = sm(6.8, 9.4, st), gx = W * 0.72, gy = H * 0.4, gr = Math.min(H * 0.3, W * 0.28);
        if (lit > 0) Cut.glowDot(x, gx, gy, gr * 1.3, [200, 215, 255], 0.28 * lit);
        Cut.gods(x, gx, gy, gr, 0.45 + 0.55 * lit, T);
        const rx = W * 0.2, ry = H * 0.58, rr = Math.min(H * 0.13, W * 0.14), dir = Math.atan2(gy - ry, gx - rx), dist = Math.hypot(gx - rx, gy - ry);
        x.lineWidth = 1.3;
        for (let n = 0; n < 6; n++) { const f = (T * 0.2 + n / 6) % 1; x.strokeStyle = `rgba(255,220,150,${(1 - f) * 0.45})`; x.beginPath(); x.arc(rx, ry, rr + f * dist * 0.85, dir - 0.5, dir + 0.5); x.stroke(); }
        Cut.glowDot(x, rx, ry, rr * 2.2, [255, 210, 120], 0.2);
        x.save(); x.translate(rx, ry); x.scale(1, 0.6);
        const g = x.createRadialGradient(-rr * 0.3, -rr * 0.3, rr * 0.1, 0, 0, rr);
        g.addColorStop(0, '#fff0b0'); g.addColorStop(0.6, '#e0b040'); g.addColorStop(1, '#8a6418');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, rr, 0, 7); x.fill();
        x.strokeStyle = 'rgba(90,60,10,0.45)'; x.lineWidth = 1; for (let i = 3; i <= 9; i++) { x.beginPath(); x.arc(0, 0, rr * i / 10, 0, 7); x.stroke(); }
        x.rotate(T * 1.6); x.fillStyle = 'rgba(255,255,255,0.28)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, rr, 0, 0.5); x.closePath(); x.fill();
        x.fillStyle = '#5a400c'; x.beginPath(); x.arc(0, 0, rr * 0.2, 0, 7); x.fill();
        x.restore();
        const words = ['你好', 'Hello', 'Bonjour', 'こんにちは', 'Здравствуйте', 'Hola', 'Salve', '안녕하세요', 'Γειά σου', 'Olá'];
        x.textAlign = 'center'; x.font = `${u * 0.55}px ${FONT}`;
        for (let i = 0; i < words.length; i++) { const f = (st * 0.1 + i / words.length) % 1; x.fillStyle = `rgba(246,236,214,${Math.sin(f * Math.PI) * 0.85})`; x.fillText(words[i], lerp(rx, gx, f * 0.8) + rr * 0.5, lerp(ry, gy, f * 0.8) - u * (1.4 + (i % 3) * 1.1)); }
        Cut.recHead(x, W, H, T, '旅行者金唱片 · 正在播放', `第 ${1 + Math.floor(st * 5) % 55} / 55 种语言`);
      },
      // 环的内侧放给你看的：造物主的母星系，被自己撕开了一道口子，口子还在长
      m6wound(x, st, p, W, H, T) {
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        const cx = W / 2, cy = H * 0.47, rx = Math.min(W * 0.44, H * 0.66), ry = rx * 0.52, grow = sm(2.4, 11, st);
        x.save(); x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.clip();
        x.fillStyle = '#05040c'; x.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
        Cut.stars(x, W, H, 0.7, T);
        const sx = cx - rx * 0.28, sy = cy + ry * 0.08, len = rx * 1.7 * grow, wx0 = cx + rx * 0.55, wy0 = cy - ry * 0.62, wmx = wx0 - len * 0.45, wmy = wy0 + len * 0.21;
        Cut.glowDot(x, sx, sy, ry * 0.5, [255, 230, 170], 0.7 * (1 - grow * 0.6));
        x.fillStyle = '#fff3d0'; x.beginPath(); x.arc(sx, sy, ry * 0.06, 0, 7); x.fill();
        for (let i = 1; i <= 5; i++) { // 行星：口子长到哪，哪一颗就被扯成一道线
          const a = T * 0.16 / i + i * 1.3, px = sx + Math.cos(a) * ry * 0.26 * i, py = sy + Math.sin(a) * ry * 0.1 * i, torn = sm(i * 0.13, i * 0.13 + 0.2, grow);
          x.strokeStyle = `rgba(170,190,230,${0.25 * (1 - torn)})`; x.lineWidth = 1; x.beginPath(); x.ellipse(sx, sy, ry * 0.26 * i, ry * 0.1 * i, 0, 0, 7); x.stroke();
          if (torn < 1) { x.fillStyle = ['#c9a87a', '#7ab0e0', '#e0a070', '#a0d0c0', '#d0c0e0'][i - 1]; x.globalAlpha = 1 - torn; x.beginPath(); x.arc(px, py, ry * 0.022, 0, 7); x.fill(); x.globalAlpha = 1; }
          if (torn > 0 && torn < 1) { x.strokeStyle = `rgba(230,200,255,${0.7 * (1 - torn)})`; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(lerp(px, wmx, torn), lerp(py, wmy, torn)); x.stroke(); }
        }
        if (grow > 0) { // 伤口
          Cut.glowDot(x, wmx, wmy, rx * (0.2 + 0.5 * grow), [150, 80, 255], 0.22);
          const pts = [];
          for (let k = 0; k <= 16; k++) { const f = k / 16; pts.push([wx0 - f * len * 0.9 + (hash(k, 1601) - 0.5) * ry * 0.12, wy0 + f * len * 0.42 + (hash(k, 1602) - 0.5) * ry * 0.12, (0.015 + 0.1 * Math.sin(f * Math.PI)) * ry * (0.4 + grow)]); }
          x.beginPath(); pts.forEach((q, k) => k ? x.lineTo(q[0], q[1] - q[2]) : x.moveTo(q[0], q[1] - q[2]));
          for (let k = 16; k >= 0; k--) x.lineTo(pts[k][0], pts[k][1] + pts[k][2]);
          x.closePath(); x.fillStyle = '#000'; x.fill();
          x.strokeStyle = `rgba(200,130,255,${0.6 + 0.3 * Math.sin(T * 3)})`; x.lineWidth = 1.6; x.lineJoin = 'round'; x.stroke();
        }
        x.restore();
        x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.stroke();
        x.strokeStyle = 'rgba(255,255,255,0.25)'; x.lineWidth = 1; x.beginPath(); x.ellipse(cx, cy, rx * 1.06, ry * 1.1, 0, 0, 7); x.stroke();
        Cut.recHead(x, W, H, T, '造物主的母星系', `伤口：${(0.1 + grow * grow * 11).toFixed(1)} 光年`, grow > 0.5);
      },
      // ---------------------------------------------------- 第二部的结局
      // 那只环醒着，一击一击落下来；充能走到 100%
      e1ring(x, st, p, W, H, T) {
        x.save(); x.translate(Math.sin(T * 37) * 2, Math.cos(T * 29) * 1.5);
        x.fillStyle = '#020207'; x.fillRect(-8, -8, W + 16, H + 16);
        Cut.stars(x, W, H, 0.6, T);
        const gx = W * 0.7, gy = H * 0.33, gr = Math.min(H * 0.34, W * 0.34), bx = W * 0.36, by = H * 0.62;
        Cut.glowDot(x, gx, gy, gr * 1.5, [200, 215, 255], 0.2);
        Cut.gods(x, gx, gy, gr, 1, T);
        for (let i = 0; i < 3; i++) { // 落下来的几击：细白线，落点一团光
          const f = (st - (0.6 + i * 2.6)) / 1.1;
          if (f <= 0 || f >= 1) continue;
          const tx = bx + (i - 1) * W * 0.17 + W * 0.05, ty = by + (i % 2 ? -1 : 1) * H * 0.08, e = Math.min(1, f * 2.2);
          for (const [w, al] of [[7, 0.1], [1.4, 1]]) { x.strokeStyle = `rgba(255,255,255,${al * (1 - f)})`; x.lineWidth = w; x.beginPath(); x.moveTo(gx, gy); x.lineTo(lerp(gx, tx, e), lerp(gy, ty, e)); x.stroke(); }
          if (f > 0.45) Cut.glowDot(x, tx, ty, H * 0.1 * f, [255, 255, 255], 1 - f);
        }
        Cut.carrier(x, bx, by + Math.sin(T * 0.9) * 3, Math.min(W * 0.34, H * 0.5), { T, glow: 1 });
        x.restore();
        const pc = Math.min(100, 94 + Math.floor(sm(0, 5.2, st) * 6.5)), u = Math.min(W / 30, H / 17);
        x.textAlign = 'center'; x.fillStyle = pc >= 100 ? '#e0c8ff' : '#a56bff'; x.font = `${u * 1.1}px ${MONO}`; x.fillText(`充能 ${pc}%`, W / 2, H * 0.085 + u * 2.4);
      },
      // 时空往里折：网格一圈圈收紧，星星被拉成线，基地缩成一个点
      e1fold(x, st, p, W, H, T) {
        x.fillStyle = '#020207'; x.fillRect(0, 0, W, H);
        const cx = W * 0.42, cy = H * 0.52, f = sm(0.3, 7.2, st), m = Math.max(W, H);
        if (!Cut._st) Cut.stars(x, W, H, 0, T);
        x.strokeStyle = '#fff'; x.lineCap = 'round';
        for (const s of Cut._st) { // 星星朝中心滑过去，拖出一条线
          const ox = s.u * W - cx, oy = s.v * H - cy, k0 = 1 - f * f * 0.8, k1 = 1 - f * f * 0.8 * (0.55 + 0.4 * s.c);
          x.globalAlpha = 0.35 + 0.5 * s.c; x.lineWidth = s.r * 0.8;
          x.beginPath(); x.moveTo(cx + ox * k0, cy + oy * k0); x.lineTo(cx + ox * k1 + 0.5, cy + oy * k1 + 0.5); x.stroke();
        }
        x.globalAlpha = 1; x.lineWidth = 1;
        x.strokeStyle = `rgba(165,107,255,${0.12 + 0.3 * f})`;
        for (let i = 1; i <= 10; i++) { const r = m * 0.08 * i * (1 - 0.8 * f * Math.exp(-i * 0.25)); x.beginPath(); x.ellipse(cx, cy, r, r * 0.62, 0, 0, 7); x.stroke(); }
        x.beginPath();
        for (let k = 0; k < 18; k++) for (let j = 0; j <= 14; j++) { // 经线：越靠里拧得越厉害
          const r = m * 0.9 * j / 14, a = k / 18 * 6.283 + f * 2.2 * Math.exp(-r / (m * 0.22)), px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.62;
          j ? x.lineTo(px, py) : x.moveTo(px, py);
        }
        x.stroke();
        Cut.glowDot(x, cx, cy, m * (0.06 + 0.5 * sm(5.6, 7.4, st)), [225, 200, 255], 0.5 + 0.5 * f);
        if (f < 0.97) Cut.carrier(x, cx, cy, Math.min(W * 0.3, H * 0.44) * (1 - f) + 6, { T, glow: 1 });
      },
      // 跃迁之后：一片陌生的星空，太阳只是身后的一颗星
      e1far(x, st, p, W, H, T) {
        x.fillStyle = '#010104'; x.fillRect(0, 0, W, H);
        for (let i = 0; i < 460; i++) { // 一条斜着的银河
          const t = hash(i, 1701), px = t * W, py = H * (0.78 - 0.56 * t) + (hash(i, 1702) + hash(i, 1703) - 1) * H * 0.2;
          x.fillStyle = `rgba(${hash(i, 1704) > 0.8 ? '255,225,190' : '205,220,255'},${0.12 + 0.4 * hash(i, 1705)})`; x.fillRect(px, py, 1 + hash(i, 1706), 1 + hash(i, 1706));
        }
        Cut.stars(x, W, H, 0.7, T);
        const u = Math.min(W / 30, H / 17), sx = W * 0.2, sy = H * 0.68, a = sm(1, 2.6, st);
        x.fillStyle = '#ffe9a8'; x.fillRect(sx - 1.2, sy - 1.2, 2.6, 2.6);
        x.globalAlpha = a; x.strokeStyle = 'rgba(255,233,168,0.7)'; x.lineWidth = 1; x.strokeRect(sx - u * 0.5, sy - u * 0.5, u, u);
        x.fillStyle = '#ffe9a8'; x.font = `${u * 0.5}px ${FONT}`; x.textAlign = 'left'; x.fillText('太阳', sx + u * 0.8, sy + u * 0.18);
        x.globalAlpha = 1;
        Cut.carrier(x, W * lerp(0.5, 0.63, p), H * lerp(0.5, 0.41, p) + Math.sin(T * 0.7) * 2, Math.min(W * 0.14, H * 0.2), { T, glow: 1 });
      },
      // 片尾
      e1title(x, st, p, W, H, T) {
        x.fillStyle = '#020309'; x.fillRect(0, 0, W, H);
        Cut.stars(x, W, H, 0.5, T);
        const a = sm(0.5, 2.2, st) * (1 - sm(8, 9.3, st)), b = sm(4.2, 5.8, st) * (1 - sm(8, 9.3, st)), u = Math.min(W / 14, H / 8);
        x.textAlign = 'center'; x.globalAlpha = a;
        x.fillStyle = '#8ff4ff'; x.font = `${u * 0.3}px ${FONT}`; x.fillText('第 二 部 · 完', W / 2, H * 0.36);
        x.fillStyle = '#f6ecd6'; x.font = `${u}px ${FONT}`; x.fillText('群 星 余 烬', W / 2, H * 0.36 + u * 1.25);
        x.globalAlpha = b;
        x.fillStyle = '#8ea4c6'; x.font = `${u * 0.3}px ${FONT}`; x.fillText('第 三 部　　静 默 之 律', W / 2, H * 0.36 + u * 2.3);
        x.globalAlpha = 1;
      },
    },
    // 叠在画面（或插画）上面、会动的东西
    over: {
      strike(x, st, p, W, H) {
        const f = st < 9 ? 0 : st < 10.2 ? sm(9, 9.9, st) : 1 - sm(10.3, 12.6, st);
        if (f > 0) { x.fillStyle = `rgba(255,255,255,${f})`; x.fillRect(0, 0, W, H); }
      },
      choice(x, st, p, W, H, T) { Cut.alarm(x, st, W, H, T, 1); },
      upload(x, st, p, W, H, T) {
        Cut.alarm(x, 16, W, H, T, 1 - sm(0.5, 3, st));
        const hh = Math.min(H * 0.26, W * 0.32), hx = W * 0.41, hy = H * 0.76 - hh * 0.55, cx = W * 0.6, cy = H * 0.56;
        for (let i = 0; i < 170; i++) { // 光点：从主角身上流向核心
          const t = (st - 0.4 - hash(i, 601) * 4) / 1.5;
          if (t <= 0 || t >= 1) continue;
          const sx = hx + (hash(i, 602) - 0.5) * hh * 0.24, sy = hy + (hash(i, 603) - 0.5) * hh * 0.8;
          const mx = (sx + cx) / 2 + (hash(i, 604) - 0.5) * W * 0.1, my = Math.min(sy, cy) - H * (0.04 + hash(i, 605) * 0.14);
          for (let k = 0; k < 3; k++) {
            const q = Math.max(0, t - k * 0.035), e = q * q * (3 - 2 * q), o = 1 - e;
            x.globalAlpha = (1 - k * 0.3) * Math.min(1, t * 6) * (1 - t * 0.3);
            x.fillStyle = hash(i, 606) > 0.8 ? '#fff' : '#6ff2ff';
            x.fillRect(o * o * sx + 2 * o * e * mx + e * e * cx, o * o * sy + 2 * o * e * my + e * e * cy, 2.2 - k * 0.5, 2.2 - k * 0.5);
          }
        }
        x.globalAlpha = 1;
        const w = sm(5.4, 6.7, st), k = sm(6.9, 7.9, st);
        if (w > 0) { x.fillStyle = `rgba(${Math.round(255 * (1 - k))},${Math.round(255 * (1 - k))},${Math.round(255 * (1 - k))},${w})`; x.fillRect(0, 0, W, H); }
      },
      drift(x, st, p, W, H) {
        const e = sm(0.08, 0.86, p), yr = Math.round(312 * e * e), u = Math.min(W / 30, H / 16), a = sm(0.04, 0.16, p);
        x.textAlign = 'center'; x.globalAlpha = a * 0.7;
        x.fillStyle = '#8ea4c6'; x.font = `${u * 0.55}px ${FONT}`; x.fillText('距离上一次心跳', W / 2, H * 0.7);
        x.globalAlpha = a; x.fillStyle = '#f6ecd6'; x.font = `${u * 1.3}px Consolas, monospace`; x.fillText(`+ ${yr} 年`, W / 2, H * 0.7 + u * 1.7);
        x.globalAlpha = 1;
      },
      burn(x, st, p, W, H) { const f = sm(4.7, 5.4, st); if (f > 0) { x.fillStyle = `rgba(235,245,255,${f})`; x.fillRect(0, 0, W, H); } },
      arrive(x, st, p, W, H) { const f = 1 - sm(0, 0.9, st); if (f > 0) { x.fillStyle = `rgba(235,245,255,${f})`; x.fillRect(0, 0, W, H); } },
      m1rec(x, st, p, W, H) { const f = sm(11.2, 11.6, st); if (f > 0) { x.fillStyle = `rgba(0,0,0,${f})`; x.fillRect(0, 0, W, H); } },
      m1hit(x, st, p, W, H) { const f = st < 6.6 ? 0 : 1 - sm(6.7, 8.4, st); if (f > 0) { x.fillStyle = `rgba(255,255,255,${f})`; x.fillRect(0, 0, W, H); } },
      e1fold(x, st, p, W, H) { const f = sm(7.2, 8, st); if (f > 0) { x.fillStyle = `rgba(240,235,255,${f})`; x.fillRect(0, 0, W, H); } },
      e1far(x, st, p, W, H) { const f = 1 - sm(0, 1.8, st); if (f > 0) { x.fillStyle = `rgba(240,235,255,${f})`; x.fillRect(0, 0, W, H); } },
      m3cast(x, st, p, W, H) { const f = sm(12.6, 13.4, st); if (f > 0) { x.fillStyle = `rgba(0,0,0,${f})`; x.fillRect(0, 0, W, H); } },
    },

    // ============================================================== 画笔
    // 拉成线的星星（转移时）。len：0 = 不动的点，1 = 最长；off：已经飞过的路程
    streak(x, W, H, T, len, off) {
      if (!Cut._st) Cut.stars(x, W, H, 0, T);
      const L = len * W * 0.13;
      x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
      for (const s of Cut._st) {
        const f = 0.4 + s.c, px = (((s.u - off * f) % 1) + 1) % 1 * W, py = ((s.v + off * f * 0.45) % 1) * H;
        x.globalAlpha = 0.45 + 0.5 * Math.pow(Math.sin(T * s.f + s.ph), 2);
        if (L < 1.5) x.fillRect(px, py, s.r, s.r);
        else { x.lineWidth = s.r * 0.8; x.beginPath(); x.moveTo(px, py); x.lineTo(px + L * f, py - L * f * 0.45); x.stroke(); }
      }
      x.globalAlpha = 1;
    },
    // 火星殖民地的夜景：锈色的地平线上一排穹顶。alive：还亮着的窗的比例；last：最后那一扇还亮不亮
    marsCity(x, W, H, T, alive, last) {
      const hz = H * 0.6, g = x.createLinearGradient(0, 0, 0, hz);
      g.addColorStop(0, '#020308'); g.addColorStop(1, '#2e1610');
      x.fillStyle = g; x.fillRect(0, 0, W, hz + 1);
      Cut.stars(x, W, hz * 0.9, 0.6, T);
      x.fillStyle = '#3a1a12'; x.beginPath(); x.moveTo(0, hz);   // 远山
      for (let i = 0; i <= 12; i++) x.lineTo(W * i / 12, hz - H * (0.015 + 0.05 * hash(i, 981)));
      x.lineTo(W, hz); x.fill();
      const gg = x.createLinearGradient(0, hz, 0, H * 0.9);
      gg.addColorStop(0, '#6a3220'); gg.addColorStop(1, '#241009');
      x.fillStyle = gg; x.fillRect(0, hz - 1, W, H - hz + 1);
      const m = Math.min(H, W);
      for (let i = 0; i < 11; i++) {
        const dx = W * (0.07 + i * 0.086 + (hash(i, 982) - 0.5) * 0.03), r = m * (0.04 + hash(i, 983) * 0.04), dy = hz + H * (0.04 + hash(i, 984) * 0.08);
        x.fillStyle = '#2c1c1c'; x.beginPath(); x.arc(dx, dy, r, Math.PI, 0); x.fill();
        x.strokeStyle = 'rgba(255,200,170,0.22)'; x.lineWidth = 1; x.beginPath(); x.arc(dx, dy, r, Math.PI, 0); x.stroke();
        const nw = 3 + Math.floor(hash(i, 985) * 3), ws = r * 0.17;
        for (let k = 0; k < nw; k++) {
          const wx = dx + (k - (nw - 1) / 2) * r * 0.42, wy = dy - r * 0.3 - (k % 2) * r * 0.24;
          const lit = i === 4 && k === 1 ? last : hash(i * 7 + k, 986) < alive;
          if (lit) { x.fillStyle = 'rgba(255,217,138,0.22)'; x.fillRect(wx - ws * 1.6, wy - ws * 1.6, ws * 3.2, ws * 3.2); }
          x.fillStyle = lit ? '#ffd98a' : '#150e0e'; x.fillRect(wx - ws / 2, wy - ws / 2, ws, ws);
        }
      }
    },
    // 从远处看一个星区：belt = 地核的余烬和它的碎环，moon = 坑坑洼洼的月亮，mars = 锈红色的火星
    place(x, bg, cx, cy, r, T) {
      if (bg === 'asteroids') { // 一团石头
        x.lineJoin = 'round';
        for (let i = 0; i < 16; i++) {
          const a = hash(i, 1801) * 6.283, d = Math.sqrt(hash(i, 1802)) * r * 1.5, px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d * 0.6, rr = r * (0.08 + Math.pow(hash(i, 1803), 2) * 0.4), n = 6 + (i % 3);
          x.beginPath(); for (let k = 0; k < n; k++) { const b = i + k / n * 6.283 + T * 0.02, q = rr * (0.65 + 0.5 * hash(i * 9 + k, 1804)); k ? x.lineTo(px + Math.cos(b) * q, py + Math.sin(b) * q) : x.moveTo(px + Math.cos(b) * q, py + Math.sin(b) * q); }
          x.closePath(); x.fillStyle = i % 3 ? '#2a2e38' : '#3a4050'; x.fill(); x.strokeStyle = 'rgba(190,200,220,0.4)'; x.lineWidth = 1; x.stroke();
        }
        return;
      }
      if (bg === 'jupiter') { // 带条纹的木星
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
        x.translate(cx, cy); x.rotate(-0.25);
        const pal = ['#c9a87a', '#a8744a', '#e0c9a0', '#8a5a3a', '#d8b890', '#b08458'], bh = r / 5;
        for (let i = -6; i < 6; i++) { x.fillStyle = pal[(i + 60) % pal.length]; x.fillRect(-r, i * bh, r * 2, bh + 1); }
        if (r > 10) { x.fillStyle = '#b0452a'; x.beginPath(); x.ellipse(r * 0.3, r * 0.3, r * 0.18, r * 0.1, 0, 0, 7); x.fill(); }
        x.rotate(0.25); x.translate(-cx, -cy);
        const sh = x.createLinearGradient(cx - r * 0.5, cy - r * 0.5, cx + r * 0.8, cy + r * 0.7);
        sh.addColorStop(0, 'rgba(6,3,10,0)'); sh.addColorStop(0.5, 'rgba(6,3,10,0.4)'); sh.addColorStop(1, 'rgba(6,3,10,0.94)');
        x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        x.restore();
        return;
      }
      if (bg === 'helio') { Cut.gods(x, cx, cy, r * 1.25, 0.7, T); return; }   // 那只环
      if (bg === 'mars') {
        for (let i = 2; i >= 1; i--) { x.strokeStyle = `rgba(255,160,110,${0.07 * (3 - i)})`; x.lineWidth = i * 4; x.beginPath(); x.arc(cx, cy, r + i * 2, 0, 7); x.stroke(); }
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
        const g = x.createRadialGradient(cx - r * 0.45, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
        g.addColorStop(0, '#d07a48'); g.addColorStop(0.6, '#9a4a2a'); g.addColorStop(1, '#5e2a1a');
        x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        if (r > 10) {
          x.fillStyle = 'rgba(50,20,14,0.28)';
          for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(cx + (hash(i, 991) - 0.5) * r * 1.3, cy + (hash(i, 992) - 0.5) * r * 1.2, r * (0.14 + hash(i, 993) * 0.22), r * (0.07 + hash(i, 994) * 0.1), hash(i, 995) * 3, 0, 7); x.fill(); }
          x.strokeStyle = 'rgba(40,14,10,0.55)'; x.lineWidth = Math.max(1, r * 0.02); x.lineCap = 'round'; x.beginPath();
          for (let i = 0; i <= 8; i++) { const t = i / 8, px = cx - r * (0.55 - 0.9 * t), py = cy + r * (0.05 + 0.12 * t) + (hash(i, 996) - 0.5) * r * 0.06; i ? x.lineTo(px, py) : x.moveTo(px, py); }
          x.stroke();
          x.fillStyle = 'rgba(244,236,232,0.85)'; x.beginPath(); x.ellipse(cx - r * 0.05, cy - r * 0.93, r * 0.3, r * 0.1, 0.05, 0, 7); x.fill();
        }
        const sh = x.createLinearGradient(cx - r * 0.5, cy - r * 0.5, cx + r * 0.8, cy + r * 0.7);
        sh.addColorStop(0, 'rgba(6,3,10,0)'); sh.addColorStop(0.5, 'rgba(6,3,10,0.4)'); sh.addColorStop(1, 'rgba(6,3,10,0.94)');
        x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        x.restore();
        return;
      }
      if (bg === 'moon') {
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
        const g = x.createRadialGradient(cx - r * 0.45, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
        g.addColorStop(0, '#d2d2d8'); g.addColorStop(0.6, '#8f8f98'); g.addColorStop(1, '#50505a');
        x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        if (r > 10) {
          x.fillStyle = 'rgba(40,42,58,0.3)';
          for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(cx + (hash(i, 951) - 0.5) * r * 1.2, cy + (hash(i, 952) - 0.5) * r * 1.2, r * (0.16 + hash(i, 953) * 0.2), r * (0.1 + hash(i, 954) * 0.12), hash(i, 955) * 3, 0, 7); x.fill(); }
          for (let i = 0; i < 44; i++) {
            const a = hash(i, 961) * 6.283, d = Math.sqrt(hash(i, 962)) * 0.95, cr = r * (i < 4 ? 0.1 : 0.015 + Math.pow(hash(i, 963), 3) * 0.07);
            x.save(); x.translate(cx + Math.cos(a) * d * r, cy + Math.sin(a) * d * r); x.rotate(a); x.scale(Math.max(0.3, Math.sqrt(1 - d * d)), 1);
            x.fillStyle = i < 4 ? 'rgba(18,18,26,0.55)' : 'rgba(24,24,34,0.3)'; x.beginPath(); x.arc(0, 0, cr, 0, 7); x.fill();
            x.strokeStyle = 'rgba(245,245,255,0.3)'; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, cr, 0.4 - a, 2.6 - a); x.stroke();
            x.restore();
          }
        }
        const sh = x.createLinearGradient(cx - r * 0.5, cy - r * 0.5, cx + r * 0.8, cy + r * 0.7);
        sh.addColorStop(0, 'rgba(3,4,14,0)'); sh.addColorStop(0.5, 'rgba(3,4,14,0.4)'); sh.addColorStop(1, 'rgba(3,4,14,0.94)');
        x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        x.restore();
        return;
      }
      Cut.glowDot(x, cx, cy, r * 3.4, [255, 96, 40], 0.22);
      x.fillStyle = 'rgba(190,175,165,0.7)';
      for (let i = 0; i < 90; i++) { // 碎环
        const a = hash(i, 971) * 6.283 + T * 0.02, d = 2.1 + hash(i, 972) * 1.5, c = Math.cos(a) * d * r, s = Math.sin(a) * d * r * 0.28, sz = Math.max(1, r * 0.04 * (0.5 + hash(i, 973)));
        x.fillRect(cx + c * 0.955 + s * 0.296, cy - c * 0.296 + s * 0.955, sz, sz);
      }
      const eg = x.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      eg.addColorStop(0, '#ffb070'); eg.addColorStop(0.5, '#e2481c'); eg.addColorStop(1, '#4a1006');
      x.fillStyle = eg; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    },
    // 记录画面的抬头：左边是标题，右边一个一闪一闪的红点；下面一行小字（warn：变红）
    recHead(x, W, H, T, title, sub, warn) {
      const u = Math.min(W / 30, H / 17), y = H * 0.085 + u * 1.3;
      x.textAlign = 'left'; x.fillStyle = '#7fdfe8'; x.font = `${u * 0.58}px ${FONT}`; x.fillText('▶ ' + title, W * 0.05, y);
      if (sub) { x.fillStyle = warn ? '#ff5a4a' : '#8ea4c6'; x.font = `${u * 0.46}px ${FONT}`; x.fillText(sub, W * 0.05, y + u * 0.95); }
      if (Math.sin(T * 3.4) > -0.2) { x.textAlign = 'right'; x.fillStyle = '#ff5a4a'; x.font = `${u * 0.5}px ${MONO}`; x.fillText('● REC', W * 0.95, y); }
    },
    // 旧屏幕的扫描线，和一条慢慢往下走的亮带
    scan(x, W, H, T) {
      x.fillStyle = 'rgba(0,0,0,0.16)';
      for (let y = Math.round(H * 0.085); y < H * 0.86; y += 4) x.fillRect(0, y, W, 1.5);
      x.fillStyle = 'rgba(180,230,255,0.04)'; x.fillRect(0, H * 0.085 + ((T * 0.13) % 1) * H * 0.775, W, H * 0.06);
    },
    noise(x, W, H, a) {
      for (let i = 0; i < 420; i++) { x.fillStyle = `rgba(${200 + Math.random() * 55 | 0},${215 + Math.random() * 40 | 0},255,${a * Math.random()})`; x.fillRect(Math.random() * W, H * 0.085 + Math.random() * H * 0.775, 1 + Math.random() * 40, 1.5); }
    },
    // 星空。mask(s) 返回 0–1，用来让一部分星星熄灭
    stars(x, W, H, a, T, mask) {
      if (!Cut._st) Cut._st = Array.from({ length: 250 }, (_, i) => ({ u: hash(i, 101), v: hash(i, 102), r: 0.7 + hash(i, 103) * 1.3, f: 0.5 + hash(i, 104) * 2, ph: hash(i, 105) * 6.28, c: hash(i, 106) }));
      for (const s of Cut._st) {
        let al = a * (0.5 + 0.5 * Math.pow(Math.sin(T * s.f + s.ph), 2));
        if (mask) al *= mask(s);
        if (al < 0.03) continue;
        x.globalAlpha = al; x.fillStyle = s.c > 0.86 ? '#ffd9b0' : s.c < 0.14 ? '#b8d8ff' : '#fff';
        x.fillRect(s.u * W, s.v * H, s.r, s.r);
      }
      x.globalAlpha = 1;
    },
    glowDot(x, cx, cy, r, c, a) {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a})`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    },
    // 手绘云（有素材时）或几团椭圆（没有时）。front：盖在母舰前面的那一层
    cloudLayer(x, W, H, st, a, front) {
      const n = front ? 2 : 6, imgs = Cut.clouds || [];
      for (let i = 0; i < n; i++) {
        const id = i + front * 10, sp = (front ? 0.95 : 0.3 + hash(id, 32) * 0.4);
        const y = ((hash(id, 31) + st * sp * 0.33) % 1.5 - 0.3) * H, w = W * (front ? 0.8 : 0.36 + hash(id, 33) * 0.3), cx = W * (hash(id, 34) * 1.1 - 0.05);
        x.globalAlpha = a * (front ? 0.85 : 0.9);
        if (imgs.length) { const im = imgs[id % imgs.length], h = w * im.height / im.width; x.drawImage(im, cx - w / 2, y - h / 2, w, h); }
        else for (let k = 0; k < 5; k++) {
          x.fillStyle = k ? '#fff' : '#d8dcf2';
          x.beginPath(); x.ellipse(cx + (k - 2) * w * 0.13, y + (k % 2 ? -1 : 1) * w * 0.02 + (k ? 0 : w * 0.03), w * (k ? 0.16 : 0.42), w * (k ? 0.075 : 0.05), 0, 0, 7); x.fill();
        }
      }
      x.globalAlpha = 1;
    },
    // 从高空看到的地平线：一段很大的圆弧
    limb(x, cx, top, r, T, W, H) {
      const cy = top + r;
      for (let i = 3; i >= 1; i--) { // 大气的辉光
        x.strokeStyle = `rgba(120,220,255,${0.05 * (4 - i)})`; x.lineWidth = i * 8;
        x.beginPath(); x.arc(cx, cy, r + i * 3, -Math.PI / 2 - 0.4, -Math.PI / 2 + 0.4); x.stroke();
      }
      x.save();
      x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
      const g = x.createLinearGradient(0, top, 0, top + H * 0.5);
      g.addColorStop(0, '#9aeef0'); g.addColorStop(0.07, '#3fa9d6'); g.addColorStop(0.5, '#124a8e'); g.addColorStop(1, '#0a2458');
      x.fillStyle = g; x.fillRect(0, top - 2, W, H - top + 4);
      x.fillStyle = 'rgba(255,255,255,0.3)';
      for (let i = 0; i < 12; i++) { // 云带
        const ex = W * ((hash(i, 501) + T * 0.004) % 1.2 - 0.1), dx = ex - cx;
        const ey = cy - Math.sqrt(Math.max(0, r * r - dx * dx)) + H * (0.03 + hash(i, 502) * 0.2);
        x.beginPath(); x.ellipse(ex, ey, W * (0.05 + hash(i, 503) * 0.1), H * 0.01 * (1 + hash(i, 504)), -0.05, 0, 7); x.fill();
      }
      x.restore();
    },
    // 一整颗海洋星球。o.glow：被击中后扩散的光；o.crack：裂纹蔓延的程度
    planet(x, cx, cy, r, o) {
      Cut.glowDot(x, cx, cy, r * 1.16, [110, 215, 255], 0.3 + 0.5 * (o.glow || 0));
      const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      g.addColorStop(0, '#74e2e8'); g.addColorStop(0.45, '#2590c4'); g.addColorStop(1, '#0b2a66');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
      x.save(); x.clip();
      x.fillStyle = 'rgba(255,255,255,0.34)';
      for (let i = 0; i < 16; i++) {
        const u = ((hash(i, 201) + o.T * 0.006) % 1) * 2.2 - 1.1, v = hash(i, 202) * 1.8 - 0.9;
        x.beginPath(); x.ellipse(cx + u * r, cy + v * r, r * (0.1 + hash(i, 203) * 0.2), r * (0.025 + hash(i, 204) * 0.04), -0.25, 0, 7); x.fill();
      }
      const sh = x.createRadialGradient(cx - r * 0.5, cy - r * 0.55, r * 0.5, cx - r * 0.2, cy - r * 0.2, r * 1.5); // 背光面
      sh.addColorStop(0, 'rgba(2,6,24,0)'); sh.addColorStop(1, 'rgba(2,6,24,0.92)');
      x.fillStyle = sh; x.fillRect(cx - r, cy - r, r * 2, r * 2);
      const ix = cx - r * 0.25, iy = cy - r * 0.3;
      if (o.glow) Cut.glowDot(x, ix, iy, r * (0.3 + 2 * o.glow), [255, 255, 255], Math.min(1, o.glow * 1.2));
      if (o.crack) {
        if (!Cut._cr) Cut._cr = Array.from({ length: 11 }, (_, i) => {
          let a = i / 11 * 6.283 + hash(i, 211), px = -0.25, py = -0.3; const pts = [[px, py]];
          for (let k = 0; k < 10; k++) { a += (hash(i * 13 + k, 212) - 0.5) * 0.9; const l = 0.15 + hash(i * 13 + k, 213) * 0.11; px += Math.cos(a) * l; py += Math.sin(a) * l; pts.push([px, py]); }
          return pts;
        });
        const n = o.crack * 10;
        x.lineJoin = 'round';
        for (const [w, col] of [[0.04, 'rgba(255,140,50,0.55)'], [0.014, '#fff']]) {
          x.strokeStyle = col; x.lineWidth = Math.max(1, r * w * (0.5 + o.crack));
          x.beginPath();
          for (const pts of Cut._cr) {
            x.moveTo(cx + pts[0][0] * r, cy + pts[0][1] * r);
            for (let k = 1; k <= Math.ceil(n); k++) {
              const f = Math.min(1, n - (k - 1));
              x.lineTo(cx + lerp(pts[k - 1][0], pts[k][0], f) * r, cy + lerp(pts[k - 1][1], pts[k][1], f) * r);
            }
          }
          x.stroke();
        }
      }
      x.restore();
    },
    // 碎裂后的星球：一圈圈碎块向外散开，中间露出熔融的核
    chunks(x, cx, cy, r, b, T) {
      if (!Cut._ch) {
        Cut._ch = [];
        [[0, 0.5, 5], [0.5, 1, 9]].forEach(([r0, r1, n], ri) => {
          const ang = i => (i + hash(i % n, 400 + ri) * 0.4) / n * 6.283;
          for (let i = 0; i < n; i++) {
            const a0 = ang(i), a1 = ang(i + 1), am = (a0 + a1) / 2, mr = (r0 + r1) / 2; // ang(n) 正好比 ang(0) 多一圈
            const mx = Math.cos(am) * mr, my = Math.sin(am) * mr, pts = [];
            for (let k = 0; k <= 4; k++) { const a = lerp(a0, a1, k / 4); pts.push([Math.cos(a) * r1 - mx, Math.sin(a) * r1 - my]); }
            if (r0 > 0) for (let k = 4; k >= 0; k--) { const a = lerp(a0, a1, k / 4); pts.push([Math.cos(a) * r0 - mx, Math.sin(a) * r0 - my]); }
            else pts.push([-mx, -my]);
            Cut._ch.push({ pts, mx, my, am, mr, h: hash(i, 410 + ri), h2: hash(i, 420 + ri) });
          }
        });
      }
      Cut.glowDot(x, cx, cy, r * (0.9 + b * 0.8), [255, 120, 40], 0.75);
      Cut.glowDot(x, cx, cy, r * (0.36 + 0.03 * Math.sin(T * 5)), [255, 250, 230], 1);
      x.lineJoin = 'round';
      for (const c of Cut._ch) {
        const d = b * (0.25 + c.h * 0.9) * (0.5 + c.mr) * 1.5;
        x.save();
        x.translate(cx + (c.mx + Math.cos(c.am) * d) * r, cy + (c.my + Math.sin(c.am) * d) * r); x.rotate((c.h2 - 0.5) * b * 1.5);
        x.beginPath(); c.pts.forEach(([px, py], i) => i ? x.lineTo(px * r, py * r) : x.moveTo(px * r, py * r)); x.closePath();
        x.fillStyle = rgb([29, 111, 174], [20, 15, 18], sm(0, 0.3, b)); x.fill();
        x.strokeStyle = `rgba(255,150,70,${0.95 - b * 0.55})`; x.lineWidth = Math.max(1, r * 0.014); x.stroke();
        x.restore();
      }
      x.fillStyle = '#ffd9a0';
      for (let i = 0; i < 70; i++) { // 飞溅的熔岩
        const a = hash(i, 431) * 6.283, d = r * (0.35 + b * (0.8 + hash(i, 432) * 3.4));
        x.globalAlpha = (1 - b) * (0.4 + hash(i, 433) * 0.6);
        x.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2, 2);
      }
      x.globalAlpha = 1;
    },
    // 新神：吞掉星光的纯黑巨环和多面体，只有棱线上一道极细的白光
    gods(x, cx, cy, r, a, T) {
      Cut.glowDot(x, cx, cy, r * 1.7, [120, 140, 255], 0.07 * a);
      x.save(); x.translate(cx, cy); x.rotate(-0.38 + Math.sin(T * 0.07) * 0.02);
      x.fillStyle = '#000';
      x.beginPath(); x.ellipse(0, 0, r, r * 0.34, 0, 0, 7); x.ellipse(0, 0, r * 0.84, r * 0.25, 0, 0, 7); x.fill('evenodd');
      x.lineWidth = 1;
      x.strokeStyle = `rgba(255,255,255,${0.75 * a})`; x.beginPath(); x.ellipse(0, 0, r, r * 0.34, 0, 0, 7); x.stroke();
      x.strokeStyle = `rgba(255,255,255,${0.3 * a})`; x.beginPath(); x.ellipse(0, 0, r * 0.84, r * 0.25, 0, 0, 7); x.stroke();
      x.restore();
      for (let i = 0; i < 6; i++) { // 多面体
        const an = hash(i, 701) * 6.283, d = r * (0.75 + hash(i, 702) * 0.85), s = r * (0.05 + hash(i, 703) * 0.1);
        const px = cx + Math.cos(an) * d + Math.sin(T * 0.1 + i) * 3, py = cy + Math.sin(an) * d * 0.7, rot = hash(i, 704) * 3 + T * 0.03 * (i % 2 ? 1 : -1);
        const pt = k => [px + Math.cos(rot + k * 1.5708) * s * (k % 2 ? 0.55 : 1.25), py + Math.sin(rot + k * 1.5708) * s * (k % 2 ? 0.55 : 1.25)];
        x.fillStyle = '#000'; x.beginPath(); for (let k = 0; k < 4; k++) { const q = pt(k); k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); } x.closePath(); x.fill();
        x.strokeStyle = `rgba(255,255,255,${0.6 * a})`; x.lineWidth = 1; x.stroke();
        x.strokeStyle = `rgba(255,255,255,${0.28 * a})`; x.beginPath(); x.moveTo(...pt(0)); x.lineTo(...pt(2)); x.stroke();
      }
    },
    // 玩家自己那座基地的剪影：地块 + 按高度拉起来的建筑 + 几点窗灯。分成四组，解体时各飞各的
    shape() {
      const s = G.s, ver = G.tileVer + ':' + s.base.buildings.length;
      if (Cut._sh && Cut._sh.ver === ver) return Cut._sh;
      const P = () => new Path2D(), iso = (a, b) => [(a - b) * 16, (a + b) * 8];
      const grp = (a, b) => Math.floor(hash(Math.floor(a / 4) + 50, Math.floor(b / 4) + 50) * 4) % 4;
      const sh = { ver, hull: [P(), P(), P(), P()], bld: [P(), P(), P(), P()], lights: [[], [], [], []], dir: [] };
      const tl = tileList();
      let mx = 0, my = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of tl) { const c = iso(q.x + 0.5, q.y + 0.5); mx += c[0]; my += c[1]; }
      mx /= tl.length || 1; my /= tl.length || 1;
      for (const q of tl) {
        const c = iso(q.x, q.y), X = c[0] - mx, Y = c[1] - my, p = sh.hull[grp(q.x, q.y)];
        p.moveTo(X, Y); p.lineTo(X + 16, Y + 8); p.lineTo(X + 16, Y + 14); p.lineTo(X, Y + 22); p.lineTo(X - 16, Y + 14); p.lineTo(X - 16, Y + 8); p.closePath();
        x0 = Math.min(x0, X - 16); x1 = Math.max(x1, X + 16); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y + 22);
      }
      for (const b of s.base.buildings) {
        const d = bdef(b), h = Math.max(6, d.ht * 0.6), g = grp(b.x, b.y), p = sh.bld[g];
        const n = iso(b.x, b.y), e = iso(b.x + d.w, b.y), so = iso(b.x + d.w, b.y + d.h), w = iso(b.x, b.y + d.h);
        p.moveTo(n[0] - mx, n[1] - my - h); p.lineTo(e[0] - mx, e[1] - my - h); p.lineTo(e[0] - mx, e[1] - my); p.lineTo(so[0] - mx, so[1] - my);
        p.lineTo(w[0] - mx, w[1] - my); p.lineTo(w[0] - mx, w[1] - my - h); p.closePath();
        y0 = Math.min(y0, n[1] - my - h);
        for (let i = 0, m = 1 + Math.floor(hash(b.id, 7) * 3); i < m; i++) {
          const f = 0.15 + hash(b.id, 20 + i) * 0.7, a = hash(b.id, 30 + i) < 0.5 ? [w, so] : [so, e];
          sh.lights[g].push([lerp(a[0][0], a[1][0], f) - mx, lerp(a[0][1], a[1][1], f) - my - h * (0.25 + hash(b.id, 40 + i) * 0.5), hash(b.id, 50 + i)]);
        }
      }
      sh.w = Math.max(96, x1 - x0); sh.h = Math.max(22, y1 - y0);
      for (let g = 0; g < 4; g++) { const a = g * 1.5708 + 0.7; sh.dir.push([Math.cos(a), Math.sin(a) * 0.55, hash(g, 61) - 0.5]); }
      return Cut._sh = sh;
    },
    carrier(x, cx, cy, width, o) {
      const sh = Cut.shape(), k = Math.min(width / sh.w, 3.2), br = o.breakup || 0;
      x.save(); x.translate(cx, cy); x.scale(k, k);
      if (o.plume > 0.01) { // 聚变转移引擎的尾焰：朝左下方喷出去的一道蓝白色
        const L = sh.w * 2.4 * o.plume, w0 = sh.h * 0.22, w1 = sh.h * (0.7 + 0.1 * Math.sin(o.T * 23));
        x.save(); x.rotate(o.brake ? -0.42 : 2.72);   // 减速时朝前喷
        const pg = x.createLinearGradient(0, 0, L, 0);
        pg.addColorStop(0, 'rgba(240,250,255,0.95)'); pg.addColorStop(0.25, 'rgba(140,200,255,0.5)'); pg.addColorStop(1, 'rgba(90,120,255,0)');
        x.fillStyle = pg; x.beginPath(); x.moveTo(0, -w0); x.lineTo(L, -w1); x.lineTo(L, w1); x.lineTo(0, w0); x.closePath(); x.fill();
        x.restore();
        Cut.glowDot(x, 0, 0, sh.w * 0.55, [200, 235, 255], 0.5 * o.plume);
      }
      if (o.glow && !br) { // 反重力引擎的紫光
        x.save(); x.translate(0, sh.h * 0.3); x.scale(1, 0.42);
        Cut.glowDot(x, 0, 0, sh.w * 0.66, [165, 107, 255], 0.55);
        x.restore();
      }
      for (let g = 0; g < 4; g++) {
        x.save();
        if (br) { const d = sh.dir[g]; x.translate(d[0] * br * sh.w * 0.42, d[1] * br * sh.w * 0.42); x.rotate(d[2] * br * 1.1); }
        x.fillStyle = o.hot ? '#160b0e' : '#10162c'; x.fill(sh.hull[g]);
        x.fillStyle = o.hot ? '#24121a' : '#1b2444'; x.fill(sh.bld[g]);
        x.lineWidth = 1.2 / k;
        if (o.hot) { x.strokeStyle = `rgba(255,120,50,${0.2 + 0.6 * br})`; x.stroke(sh.hull[g]); }
        else { x.strokeStyle = 'rgba(150,180,255,0.22)'; x.stroke(sh.bld[g]); }
        for (const l of sh.lights[g]) {
          if (br && l[2] < br * 1.7) continue; // 解体时灯一盏盏灭
          x.globalAlpha = 0.6 + 0.4 * Math.sin(o.T * 2 + l[2] * 30); x.fillStyle = l[2] > 0.72 ? '#00f0ff' : '#ffd98a';
          x.fillRect(l[0] - 1.2, l[1] - 1.2, 2.4, 2.4);
        }
        x.globalAlpha = 1;
        x.restore();
      }
      x.restore();
    },
    // 第 ④ 幕的场景。st：抉择进行到第几秒；up：上传进行到第几秒
    bridge(x, st, up, W, H, T) {
      const sh = Math.sin(T * 31) * 2 + Math.sin(T * 13.7) * 1.5;
      x.save(); x.translate(sh, Math.cos(T * 27) * 1.5);
      x.fillStyle = '#070209'; x.fillRect(-8, -8, W + 16, H + 16);
      Cut.stars(x, W, H, 0.5, T);
      const fg = x.createLinearGradient(0, 0, W * 0.5, H * 0.6);                          // 地球碎裂的火光，从左上方照过来
      fg.addColorStop(0, 'rgba(255,110,40,0.26)'); fg.addColorStop(1, 'rgba(255,110,40,0)');
      x.fillStyle = fg; x.fillRect(0, 0, W, H);
      Cut.carrier(x, W * 0.5, H * 0.3, W * 0.5, { T, breakup: 0.1 + sm(0, 16, st) * 0.5 + up * 0.03, hot: 1 });
      const fy = H * 0.76;                                                               // 一小块还没塌的甲板
      x.fillStyle = '#12080c'; x.beginPath(); x.moveTo(W * 0.2, fy); x.lineTo(W * 0.8, fy); x.lineTo(W * 0.92, H); x.lineTo(W * 0.08, H); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(255,90,60,0.35)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(W * 0.2, fy); x.lineTo(W * 0.8, fy); x.stroke();
      const cx = W * 0.6, cy = H * 0.56, pw = sm(1, 6, up), hh = Math.min(H * 0.26, W * 0.32); // 竖屏时人和核心都按宽度缩小，免得叠在一起
      Cut.core(x, cx, cy, hh * (0.19 + 0.115 * pw), T, 1 + pw * 1.5);
      Cut.hero(x, W * 0.41, fy, hh, { T, a: 1 - sm(0.8, 4.6, up), reach: sm(13, 15.5, st) });
      x.restore();
    },
    alarm(x, st, W, H, T, a) {
      if (a <= 0) return;
      const pulse = (0.26 + 0.16 * Math.sin(T * 4.2)) * a; // 上、左、右三条边上的红光（整屏的径向渐变太慢；下边被黑边盖住）
      for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, 0, H * 0.3, 0, H * 0.08, W, H * 0.22],
        [0, 0, W * 0.2, 0, 0, H * 0.08, W * 0.2, H * 0.78], [W, 0, W * 0.8, 0, W * 0.8, H * 0.08, W * 0.2, H * 0.78]]) {
        const g = x.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, `rgba(255,30,30,${pulse})`); g.addColorStop(1, 'rgba(255,30,30,0)');
        x.fillStyle = g; x.fillRect(rx, ry, rw, rh);
      }
      const v = 7.3 * Math.exp(-st * 0.22), u = Math.min(W / 34, H / 18); // 倒计时越走越慢
      x.textAlign = 'center'; x.globalAlpha = a;
      x.fillStyle = '#ff9a8a'; x.font = `${u * 0.55}px ${FONT}`; x.fillText('舰体解体倒计时', W / 2, H * 0.085 + u * 1.5);
      x.fillStyle = '#ff5a4a'; x.font = `${u * 1.25}px Consolas, monospace`; x.fillText(`00:0${v.toFixed(2)}`, W / 2, H * 0.085 + u * 3);
      x.globalAlpha = 1;
    },
    // 主角：深蓝外套、红围巾。脚底在 (cx, cy)，身高 h
    hero(x, cx, cy, h, o) {
      if (o.a <= 0.01) return;
      const u = h / 10, w1 = Math.sin(o.T * 3.1) * 0.35 * u, w2 = Math.sin(o.T * 3.1 - 1.1) * 0.7 * u;
      x.save(); x.translate(cx, cy); x.globalAlpha = o.a;
      x.fillStyle = '#161d2e'; x.fillRect(-1.05 * u, -3.7 * u, 0.9 * u, 3.7 * u); x.fillRect(0.15 * u, -3.7 * u, 0.9 * u, 3.7 * u);
      x.fillStyle = '#2f4f6f'; x.beginPath(); x.moveTo(-1.55 * u, -3.4 * u); x.lineTo(1.55 * u, -3.4 * u); x.lineTo(1.25 * u, -7.7 * u); x.lineTo(-1.25 * u, -7.7 * u); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(120,240,255,0.65)'; x.lineWidth = Math.max(1, u * 0.12);                 // 核心照过来的光
      x.beginPath(); x.moveTo(1.55 * u, -3.4 * u); x.lineTo(1.25 * u, -7.7 * u); x.stroke();
      x.strokeStyle = '#2a4664'; x.lineWidth = u * 0.62; x.lineCap = 'round';                        // 伸出去的手
      x.beginPath(); x.moveTo(1 * u, -7.2 * u); x.lineTo(lerp(1.5, 3.5, o.reach) * u, lerp(-4.6, -7.6, o.reach) * u); x.stroke();
      x.fillStyle = '#e9c9a8'; x.beginPath(); x.arc(0, -8.75 * u, 1.05 * u, 0, 7); x.fill();
      x.fillStyle = '#2a2230'; x.beginPath(); x.arc(0, -8.95 * u, 1.1 * u, Math.PI, 0); x.fill();
      x.fillStyle = '#e8433d'; x.fillRect(-1.25 * u, -8 * u, 2.5 * u, 0.75 * u);                     // 红围巾
      x.beginPath(); x.moveTo(-1 * u, -8 * u); x.quadraticCurveTo(-2.6 * u, -8.5 * u + w1, -4.4 * u, -7.7 * u + w2);
      x.lineTo(-4.2 * u, -6.95 * u + w2); x.quadraticCurveTo(-2.6 * u, -7.7 * u + w1, -1 * u, -7.3 * u); x.closePath(); x.fill();
      x.restore();
    },
    hex(x, r, rot) { x.beginPath(); for (let i = 0; i < 6; i++) { const a = rot + i * 1.0472; i ? x.lineTo(Math.cos(a) * r, Math.sin(a) * r) : x.moveTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); },
    // 潮汐的核心
    core(x, cx, cy, r, T, pw) {
      const pu = 0.5 + 0.5 * Math.sin(T * 2.2);
      Cut.glowDot(x, cx, cy, r * 5 * pw, [0, 240, 255], 0.22 + 0.16 * pu);
      x.save(); x.translate(cx, cy);
      x.lineWidth = Math.max(1.5, r * 0.09);
      x.strokeStyle = '#8ff4ff'; Cut.hex(x, r, T * 0.3); x.stroke();
      x.strokeStyle = 'rgba(255,61,242,0.75)'; Cut.hex(x, r * 0.62, -T * 0.5); x.stroke();
      x.restore();
      Cut.glowDot(x, cx, cy, r * 0.7, [255, 255, 255], 0.9);
    },
    // 意识核心舱：六边形舱体、两片小帆板、一只机械臂。o.on：亮度；o.arm：机械臂展开的程度
    pod(x, cx, cy, r, o) {
      if (o.lamp) Cut.glowDot(x, cx, cy, r * 4, [255, 200, 120], 0.16 * o.lamp);
      x.save(); x.translate(cx, cy); x.rotate(o.rot || 0);
      x.fillStyle = '#121a36'; x.strokeStyle = '#33406a'; x.lineWidth = 1;
      for (const sx of [-1, 1]) { x.fillRect(sx * r * 1.15 - (sx < 0 ? r * 1.5 : 0), -r * 0.32, r * 1.5, r * 0.64); x.strokeRect(sx * r * 1.15 - (sx < 0 ? r * 1.5 : 0), -r * 0.32, r * 1.5, r * 0.64); }
      x.fillStyle = '#1c2233'; x.strokeStyle = '#5a6a8c'; x.lineWidth = Math.max(1, r * 0.07);
      Cut.hex(x, r, 0.5236); x.fill(); x.stroke();
      if (o.arm !== undefined) { // 机械臂：两节 + 一只爪
        const a1 = lerp(2.5, 0.75, o.arm), a2 = a1 + lerp(-2.7, -1.25, o.arm), l = r * 1.5;
        const j0 = [r * 0.3, r * 0.75], j1 = [j0[0] + Math.cos(a1) * l, j0[1] + Math.sin(a1) * l], j2 = [j1[0] + Math.cos(a2) * l * 0.9, j1[1] + Math.sin(a2) * l * 0.9];
        x.strokeStyle = '#66759a'; x.lineWidth = r * 0.17; x.lineCap = 'round';
        x.beginPath(); x.moveTo(...j0); x.lineTo(...j1); x.lineTo(...j2); x.stroke();
        x.lineWidth = r * 0.09;
        for (const d of [-0.5, 0.5]) { x.beginPath(); x.moveTo(...j2); x.lineTo(j2[0] + Math.cos(a2 + d) * r * 0.4, j2[1] + Math.sin(a2 + d) * r * 0.4); x.stroke(); }
        x.fillStyle = '#8a98bc'; for (const j of [j0, j1]) { x.beginPath(); x.arc(j[0], j[1], r * 0.12, 0, 7); x.fill(); }
      }
      x.restore();
      Cut.glowDot(x, cx, cy, r * 1.3, [0, 240, 255], 0.75 * o.on);
      x.fillStyle = `rgba(190,250,255,${Math.min(1, o.on * 1.4)})`; x.beginPath(); x.arc(cx, cy, r * 0.28, 0, 7); x.fill();
    },
    // 残骸。heat：边缘还有多烫；ring：排成一条伸向远处地核的带子（否则满屏漂）
    debris(x, W, H, T, heat, ring) {
      if (!Cut._db) Cut._db = Array.from({ length: 36 }, (_, i) => ({ u: hash(i, 301), v: hash(i, 302), s: 0.4 + Math.pow(hash(i, 303), 2) * 1.7, rot: hash(i, 304) * 6.28, vr: (hash(i, 305) - 0.5) * 0.4,
        j: Array.from({ length: 5 + Math.floor(hash(i, 306) * 3) }, (_, k) => 0.6 + hash(i * 9 + k, 307) * 0.55) }));
      x.lineJoin = 'round';
      for (const d of Cut._db) {
        let px, py, sz = d.s * H * 0.03;
        if (ring) {
          const u = (d.u + T * 0.003 * (0.4 + d.v)) % 1, n = 1 - u;
          px = lerp(-0.08, 0.79, Math.pow(u, 0.85)) * W; py = lerp(0.86, 0.33, u) * H + (d.v - 0.5) * H * 0.5 * n * n; sz *= 0.25 + 2.2 * n * n;
        } else { px = ((d.u + T * 0.005 * d.s) % 1.2 - 0.1) * W; py = d.v * H; }
        const rot = d.rot + T * d.vr, n = d.j.length;
        x.beginPath();
        for (let k = 0; k < n; k++) { const a = rot + k / n * 6.283, rr = sz * d.j[k]; k ? x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8) : x.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8); }
        x.closePath();
        x.fillStyle = '#15121a'; x.fill();
        x.strokeStyle = heat > 0.03 ? `rgba(255,138,61,${Math.min(0.9, heat * (0.5 + d.v * 0.6))})` : 'rgba(130,140,170,0.25)';
        x.lineWidth = heat > 0.03 ? 1.6 : 1; x.stroke();
      }
    },
  };
})();
