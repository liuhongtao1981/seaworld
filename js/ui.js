// 海洋崛起 —— 界面
'use strict';

const $ = s => document.querySelector(s);

window.UI = {
  cat: 'survive',
  hoverBuild: null,

  init() {
    document.body.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      e.stopPropagation();
      UI.shift = e.shiftKey;
      UI.act(el.dataset.act, el.dataset.arg, el);
    });
    $('#build-list').addEventListener('mouseover', e => {
      const el = e.target.closest('[data-arg]');
      if (el && el.dataset.act === 'pickBuild') { UI.hoverBuild = el.dataset.arg; UI.renderBuildInfo(); }
    });
    $('#logbox').addEventListener('click', () => UI.showLog());
    // 登录/创建表单里按回车 = 点主按钮
    $('#modal').addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !e.target.closest('.loginform')) return;
      const btn = $('.loginform [data-primary]');
      if (btn) { e.preventDefault(); btn.click(); }
    });
    // 按下鼠标时暂停面板刷新，避免按钮在点击过程中被替换
    window.addEventListener('mousedown', () => UI.down = true, true);
    window.addEventListener('mouseup', () => setTimeout(() => UI.down = false, 0), true);
    UI.renderBuild();
    setInterval(() => { if (G.s) { UI.renderTop(); } }, 250);
    setInterval(() => { if (G.s) { UI.refreshSide(); UI.renderBuild(); UI.renderBattle(); UI.refreshModal(); } }, 700);
  },

  // ------------------------------------------------------------ 画面缩放
  // [显示的倍数, 镜头 zoom]。1× 是最小尺寸，4× 是最大；滚轮也只能在这个范围里缩放
  ZOOMS: [[1, 0.5], [2, 1], [4, 2]],
  setZoom(z) { R.cam.zoom = clamp(+z, UI.ZOOMS[0][1], UI.ZOOMS[UI.ZOOMS.length - 1][1]); UI.renderZoom(); Input.rehover(); },
  renderZoom() {
    const z = R.cam.zoom;
    const h = UI.ZOOMS.map(([n, v]) => `<button class="${Math.abs(z - v) < v * 0.03 ? 'on' : ''}" data-act="zoom" data-arg="${v}" title="画面放大 ${n} 倍${n === 1 ? '（最小尺寸）' : ''}">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M15.6 15.6 21.5 21.5"/><text x="10" y="13.4" text-anchor="middle" font-size="9.5" font-weight="700" fill="currentColor" stroke="none">${n}</text></svg><small>${n}×</small></button>`).join('');
    if (h !== UI._zoom) { $('#zoombar').innerHTML = h; UI._zoom = h; }
  },

  // ------------------------------------------------------------ 动作分发
  act(a, arg, el) {
    const s = G.s;
    switch (a) {
      case 'cat': UI.cat = arg; UI.renderBuild(true); break;
      case 'pickBuild': {
        const d = D.BUILD[arg];
        if (!techOk(d.tech)) { toast(`需要科技「${D.TECH[d.tech].name}」`); return; }
        G.mode = 'build'; G.buildType = arg; G.selected = null; G.buildRot = 0; G.moveId = null;
        toast(`放置 ${d.name}：点击平台空地${d.w !== d.h ? '，R 键旋转' : ''}，右键/ESC 取消`);
        UI.renderActions();
        break;
      }
      case 'fish': World.fish(); break;
      case 'expand':
        G.mode = G.mode === 'expand' ? null : 'expand'; G.moveId = null;
        if (G.mode && s.res.floats < 1) toast('没有浮力单元：在工作台制作，或由造船厂生产');
        UI.renderActions(); break;
      case 'demolish': G.mode = G.mode === 'demolish' ? null : 'demolish'; G.moveId = null; if (G.mode) toast('拆除：点击建筑拆掉它；点击空的浮力单元把它收回库存'); UI.renderActions(); break;
      case 'movepick': {
        const on = G.mode === 'movepick' || G.mode === 'move';
        G.mode = on ? null : 'movepick'; G.moveId = null; G.buildType = null;
        if (G.mode) toast('搬迁：点击一座已建成的建筑，再点击新位置');
        UI.renderActions(); UI.renderBuild(true); break;
      }
      case 'move': startMove(G.bmap.get(+arg)); break;
      case 'stop': s.base.nav = null; toast('已停船，随洋流漂泊'); break;
      case 'rotate': rotateBase(UI.shift ? -1 : 1); break;
      case 'tech': UI.showTech(); break;
      case 'pop': UI.showPop(); break;
      case 'fleet': UI.showFleet(); break;
      case 'help': UI.showHelp(); break;
      case 'launch': UI.showLaunch(); break;
      case 'save': save(); break;
      case 'mute': toast(Snd.toggleMute() ? '已静音' : '声音已开启'); UI.renderActions(); break;
      case 'speed': s.speed = +arg; G.paused = s.speed === 0; UI.renderTop(true); break;
      case 'close': UI.closeModal(); break;
      case 'research': {
        const t = D.TECH[arg];
        if (!techAvailable(arg)) return;
        if (s.rp < t.cost) { toast('科研点不足'); return; }
        s.rp -= t.cost; s.tech[arg] = true;
        log(`科技「${t.name}」研究完成！解锁：${t.desc}`, 'good');
        UI.showTech(); UI.renderBuild(true);
        break;
      }
      case 'craft': {
        const c = D.CRAFT.find(x => x.id === arg);
        if (!techOk(c.tech)) return;
        if (!pay(c.cost)) { toast('材料不足'); return; }
        if (c.give) for (const r in c.give) addR(r, c.give[r]);
        if (c.tool) { s.hero.tool = c.tool; log(`你做出了${c.name}。`, 'good'); }
        if (c.hook) { s.hero.hook = Math.max(s.hero.hook, c.hook); log(`你做出了${c.name}，打捞距离提升到 ${D.HOOK_RANGE[s.hero.hook]} 格。`, 'good'); }
        UI.refreshSide(true);
        break;
      }
      case 'queue': {
        const [q, id] = arg.split(':');
        const src = (q === 'shipyard' ? D.SHIPYARD : D.MILITARY).find(x => x.id === id);
        if (!techOk(src.tech)) return;
        if (s.queues[q].length >= 8) { toast('队列已满'); return; }
        if (!pay(src.cost)) { toast('材料不足'); return; }
        s.queues[q].push({ id, prog: 0, time: src.time });
        UI.refreshSide(true);
        break;
      }
      case 'unqueue': {
        const [q, i] = arg.split(':');
        const it = s.queues[q][+i]; if (!it) return;
        const src = (q === 'shipyard' ? D.SHIPYARD : D.MILITARY).find(x => x.id === it.id);
        for (const r in src.cost) addR(r, src.cost[r]);
        s.queues[q].splice(+i, 1); UI.refreshSide(true);
        break;
      }
      case 'toggle': { const b = G.bmap.get(+arg); if (b) { b.on = !b.on; UI.refreshSide(true); } break; }
      case 'raze': { const b = G.bmap.get(+arg); if (b) demolish(b); break; }
      case 'train': {
        const n = +arg;
        if (!s.base.buildings.some(b => D.BUILD[b.type].trainer)) { toast('需要先建造兵营'); return; }
        s.train.soldier = Math.max(0, Math.min(s.pop.worker, s.train.soldier + n));
        UI.refreshSide(true); UI.refreshModal(true);
        break;
      }
      case 'enroll': {
        const n = +arg;
        const seats = Sim.universitySeats();
        if (!seats) { toast('需要先建造大学'); return; }
        if (n > 0) { const k = Math.min(n, s.pop.worker, seats - s.pop.scholar); if (k <= 0) { toast('没有空余席位或工人'); return; } s.pop.worker -= k; s.pop.scholar += k; }
        else { const k = Math.min(-n, s.pop.scholar); s.pop.scholar -= k; s.pop.worker += k; }
        UI.refreshSide(true); UI.refreshModal(true);
        break;
      }
      case 'disband': { const k = Math.min(+arg, s.pop.soldier); s.pop.soldier -= k; s.pop.worker += k; UI.refreshModal(true); break; }
      // 实体
      case 'salvage': { const e = World.get(+arg); if (e) World.salvage(e); break; }
      case 'rescue': { const e = World.get(+arg); if (e) World.rescue(e); break; }
      case 'land': { const e = World.get(+arg); if (e) World.land(e); break; }
      case 'gift': { const e = World.get(+arg); if (e) World.recruitNatives(e, false); break; }
      case 'force': { const e = World.get(+arg); if (e) World.recruitNatives(e, true); break; }
      case 'relic': { const e = World.get(+arg); if (e) World.studyRelic(e); break; }
      case 'trade': { const [id, i] = arg.split(':'); const e = World.get(+id); if (e) World.trade(e, +i); break; }
      case 'attack': {
        const e = World.get(+arg); if (!e) return;
        if (s.battle) { toast('正在战斗中'); return; }
        if (!World.inRange(e)) { toast('太远了，进攻需要靠近到 6 格内'); return; }
        if (Combat.dps() <= 0) { toast('你没有可用的武器！建造弓箭塔等武器并配置战士'); return; }
        Combat.start(e, false); break;
      }
      case 'tribute': { const e = World.get(+arg); if (e) World.payTribute(e); break; }
      case 'scavenge': { const e = World.get(+arg); if (e) World.scavengeRuin(e); break; }
      case 'annex': { const e = World.get(+arg); if (e) { World.annex(e); UI.closeModal(); } break; }
      case 'dismantle': { const e = World.get(+arg); if (e) { if (!World.inRange(e)) { toast('太远了'); return; } World.dismantle(e); UI.closeModal(); } break; }
      case 'goto': { const e = World.get(+arg); if (e) { s.base.nav = { x: e.x, y: e.y }; s.base.steer = null; toast('航向已设定：' + e.name); } break; }
      case 'retreat': Combat.retreat(); break;
      // 船
      case 'upgradeShip': {
        const sh = s.fleet.find(x => x.id === +arg); if (!sh) return;
        const tbl = sh.type === 'fish' ? D.FISH_GEAR : D.MINE_LVL;
        const nx = tbl[sh.lvl + 1]; if (!nx) return;
        if (!techOk(nx.tech)) { toast(`需要科技「${D.TECH[nx.tech].name}」`); return; }
        if (!pay(nx.cost)) { toast('材料不足'); return; }
        sh.lvl++; log(`船只升级为 ${nx.name}。`, 'good'); UI.refreshSide(true); UI.refreshModal(true);
        break;
      }
      case 'recall': { const sh = s.fleet.find(x => x.id === +arg); if (sh) World.recall(sh); UI.refreshModal(true); break; }
      case 'recallAll': { for (const sh of s.fleet) if (sh.type === 'energy' && sh.charge > 10) World.recall(sh); UI.refreshModal(true); break; }
      case 'scrapShip': {
        const i = s.fleet.findIndex(x => x.id === +arg); if (i < 0) return;
        s.fleet.splice(i, 1); addR('steel', 8); addR('scrap', 10); G.selected = null; UI.refreshSide(true); UI.refreshModal(true);
        break;
      }
      case 'doLaunch': startLaunch(); break;
      // 在当前小岛上重新开始（结局画面的按钮）
      case 'newgame':
        if (!G.island) { UI.showTitle(); break; }
        if (el.dataset.confirm === '1' || confirm(`重新开始会覆盖「${G.island}」现在的存档，确定吗？`)) { newGame(); save(true); UI.afterStart(); UI.showIntro(); }
        break;
      case 'titleView': UI.showTitle(arg); break;
      case 'zoom': UI.setZoom(arg); break;
      case 'quit': UI.showQuit(); break;
      case 'rank': UI.showRank(arg); break;
      case 'closeModal': UI.closeModal(); break;
      case 'createIsland': UI.createIsland(); break;
      case 'login': {
        const err = Saves.login($('#isl-name').value, $('#isl-pw').value);
        if (err) { UI.titleErr(err); $('#isl-pw').value = ''; $('#isl-pw').focus(); break; }
        UI.inTitle = false; UI.closeModal(); UI.afterStart(); log(`欢迎回到「${G.island}」，舰长。`, 'story');
        break;
      }
      case 'logout': save(true); Saves.logout(); newGame(); UI.afterStart(); UI.showTitle(); break;
      case 'introDone': UI.closeModal(); break;
      case 'autoShip': { const sh = s.fleet.find(x => x.id === +arg); if (sh) { sh.order = null; UI.refreshSide(true); } break; }
      case 'toggleLeft': $('#left').classList.toggle('collapsed'); break;
      case 'center': R.cam.offX = R.cam.offY = 0; break;
      case 'deselect': G.selected = null; UI.refreshSide(true); break;
    }
  },
  afterStart() {
    $('#hud').classList.remove('hidden');
    G.launchT = 0; G.fx = []; G.particles = []; G.selected = null; G.mode = null; G.rates = {}; G.rateSnap = null;
    R.reset();
    if (window.innerWidth < 900) $('#left').classList.add('collapsed');
    R.cam.x = baseCenter().x; R.cam.y = baseCenter().y; R.cam.offX = R.cam.offY = 0;
    $('#logbox').innerHTML = '';
    for (const l of G.s.log.slice(-6)) UI.pushLog(l.msg, l.type);
    UI.renderBuild(true); UI.renderActions(); UI.refreshSide(true); UI.renderTop(true); UI.renderZoom();
  },

  // ------------------------------------------------------------ 顶栏
  renderTop(force) {
    const s = G.s;
    R.drawMinimap($('#minimap'));
    if (UI.down && !force) return;
    const order = ['water', 'fish', 'meat', 'veg', 'grain', 'fruit', 'meal', 'wood', 'scrap', 'gas', 'coal', 'iron', 'steel', 'power', 'reore', 'rare', 'uranium', 'nuke', 'seeds', 'animals', 'floats', 'w_cannon', 'w_missile', 'w_drone', 'w_plasma'];
    let html = '';
    const pc = popTotal(), hs = housing();
    html += chip('👥', `${pc}/${hs}`, '人口 / 住房', pc > hs ? 'bad' : '');
    html += chip('❤️', Math.round(s.health), `健康度${G.thirst ? '（缺水！）' : ''}${G.hunger ? '（缺粮！）' : ''}`, s.health < 40 ? 'bad' : (G.thirst || G.hunger) ? 'warn' : '');
    html += chip('🍽️', fmt(foodTotal()), `食物合计（每人每分钟消耗 ${D.PER_CAPITA.food}）`, G.hunger ? 'bad' : '');
    html += chip('🔬', fmt(s.rp), `科研点 · ${fmt(G.rates.rp || 0)}/分`, '', G.rates.rp);
    const groupEnd = { meal: 1, gas: 1, nuke: 1, animals: 1 };
    html += '<i class="sep"></i>';
    for (const r of order) {
      if (groupEnd[r]) html += '<i class="sep"></i>';
      if (!s.seen[r]) continue;
      const v = s.res[r], c = capC(r), rate = G.rates[r] || 0;
      const full = v >= c - 0.01;
      html += chip(D.RES[r].icon, fmt(v), `${D.RES[r].name}：${fmt(v)} / ${fmt(c)}　${rate >= 0 ? '+' : ''}${fmt(rate)}/分`, full ? 'full' : (r === 'water' && G.thirst) ? 'bad' : '', rate);
    }
    if (force || html !== UI._top) {
      $('#res').innerHTML = UA.html(html); UI._top = html;
      const h = Math.max(60, $('#res').offsetHeight + 16);
      if (h !== UI._topH) { UI._topH = h; document.documentElement.style.setProperty('--top', h + 'px'); }
    }
    const W = { clear: '☀️ 晴', cloudy: '⛅ 多云', rain: '🌧️ 雨', storm: '⛈️ 暴风雨' }[s.world.weather];
    const night = daylight(s.t) < 0.35;
    const sp = [0, 1, 2, 4, 8].map(v => `<button class="spd ${s.speed === v ? 'on' : ''}" data-act="speed" data-arg="${v}">${v === 0 ? '⏸' : v + '×'}</button>`).join('');
    let era = D.ERAS[0][1], eraT = D.ERAS[0][0];
    for (const [t, n] of D.ERAS) if (s.tech[t]) { era = n; eraT = t; }
    const nt = Object.keys(s.tech).length, tt = Object.keys(D.TECH).length;
    const clk = `<div class="day">第 ${dayOf(s.t)} 天 <b>${clockStr(s.t)}</b> ${night ? '🌙' : ''}</div><div class="wx">${G.island ? `<span class="isl" title="当前小岛">${escHtml(G.island)}</span> · ` : ''}${W} · 风力 ${s.world.wind.toFixed(1)}</div>
      <div class="era" data-act="tech" title="打开科技树">${UA.on ? UA.ico('ico_era_' + UA.ERA[eraT]) : '◈'} ${era}<span>科技 ${nt}/${tt}</span><div class="bar"><i style="width:${nt / tt * 100}%"></i></div></div><div class="spds">${sp}</div>`;
    if (force || clk !== UI._clk) { $('#clock').innerHTML = UA.html(clk); UI._clk = clk; }
  },

  // ------------------------------------------------------------ 建造栏
  renderBuild(force) {
    if (!G.s || (UI.down && !force)) return;
    let tabs = '';
    for (const c of D.CATS) tabs += `<button class="tab ${UI.cat === c.id ? 'on' : ''}" data-act="cat" data-arg="${c.id}">${UA.on ? UA.ico('ico_cat_' + UA.CAT[c.id]) : ''}${c.name}</button>`;
    let list = '';
    for (const id in D.BUILD) {
      const d = D.BUILD[id];
      if (d.cat !== UI.cat) continue;
      const ok = techOk(d.tech);
      const afford = canPay(d.cost);
      list += `<div class="bitem ${ok ? '' : 'locked'} ${afford ? '' : 'poor'} ${G.buildType === id && G.mode === 'build' ? 'on' : ''}" data-act="pickBuild" data-arg="${id}">
        <div class="bi">${UA.on ? UA.bld(id) : d.icon}</div><div class="bn">${d.name}<small>${d.w}×${d.h}</small></div>
        <div class="bc">${ok ? UA.html(costStr(d.cost)) : '🔒 ' + D.TECH[d.tech].name}</div></div>`;
    }
    const html = tabs + '|' + list;
    if (!force && html === UI._build) return;
    UI._build = html;
    $('#build-tabs').innerHTML = tabs;
    $('#build-list').innerHTML = list;
    UI.renderBuildInfo();
  },
  renderBuildInfo() {
    const id = UI.hoverBuild || (G.mode === 'build' && G.buildType);
    const d = id && D.BUILD[id];
    if (!d) { $('#build-info').innerHTML = '<span class="dim">将鼠标移到建筑上查看说明</span>'; return; }
    let io = '';
    if (d.in) io += '输入 ' + Object.entries(d.in).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ') + '/分　';
    if (d.out) io += '产出 ' + Object.entries(d.out).map(([r, n]) => `${r === 'rp' ? '🔬' : D.RES[r].icon}${n}`).join(' ') + '/分';
    $('#build-info').innerHTML = UA.html(`<b>${d.name}</b> <span class="dim">占地 ${d.w * d.h}${d.workers ? ` · 工人 ${d.workers}` : ''}</span><br>${d.desc}${io ? '<br><span class="io">' + io + '</span>' : ''}`);
  },

  // ------------------------------------------------------------ 底部动作栏
  renderActions() {
    const s = G.s;
    const m = G.mode;
    const canLaunch = s.tech.skycarrier;
    const ai = (n, e) => (UA.on ? UA.ico('ico_action_' + n, 'big') : e);
    $('#actions').innerHTML = `
      <button data-act="fish" title="快捷键 F">${ai('fish', '🎣')} 捕鱼<small>${D.TOOLS[s.hero.tool].name}</small></button>
      <button class="${m === 'expand' ? 'on' : ''}" data-act="expand" title="快捷键 E">${ai('expand', '🧱')} 扩建<small>浮力单元 ×${Math.floor(s.res.floats)}</small></button>
      <button class="${m === 'movepick' || m === 'move' ? 'on' : ''}" data-act="movepick" title="快捷键 G">${UA.on ? '<span class="glyph">✥</span>' : '✥'} 搬迁<small>${m === 'move' ? '选新位置' : '免费'}</small></button>
      <button class="${m === 'demolish' ? 'on' : ''}" data-act="demolish" title="快捷键 X">${ai('demolish', '🔨')} 拆除<small>返还 50%</small></button>
      <button data-act="tech" title="快捷键 T">${ai('tech', '🧬')} 科技树<small>科研点 ${fmt(s.rp)}</small></button>
      <button data-act="pop" title="快捷键 P">${ai('crew', '👥')} 人员<small>${popTotal()} 人</small></button>
      <button data-act="fleet" title="快捷键 V">${ai('fleet', '⛵')} 船队<small>${s.fleet.length} 艘</small></button>
      <button data-act="rotate" title="整座基地顺时针转 90°（快捷键 Q）；按住 Shift 逆时针">${UA.on ? '<span class="glyph">⟳</span>' : '⟳'} 转向<small>转 90°</small></button>
      <button data-act="stop">⚓ 停船<small>${s.base.nav ? '航行中' : '漂泊中'}</small></button>
      ${canLaunch ? `<button class="launch" data-act="launch">${ai('launch', '🚀')} 升空</button>` : ''}
      <button class="sm" data-act="mute" title="音乐与环境声 开/关（M）">${Snd.cfg.mute ? '🔇' : '🔊'}</button>
      <button class="sm" data-act="rank" title="排行榜（L）">🏆</button>
      <button class="sm" data-act="help" title="航海手册（H）">${ai('help', '❓')}</button>
      <button class="sm" data-act="save" title="保存">${ai('save', '💾')}</button>`;
  },

  // ------------------------------------------------------------ 侧栏（选中信息）
  refreshSide(force) {
    if (!G.s || (UI.down && !force)) return;
    const html = UI.sideHTML();
    if (!force && html === UI._side) return;
    UI._side = html;
    $('#side').innerHTML = UA.html(html);
    if (Math.random() < 0.5 || force) UI.renderActions();
  },
  sideHTML() {
    const s = G.s, sel = G.selected;
    if (sel && sel.kind === 'building') {
      const b = G.bmap.get(sel.id);
      if (b) return UI.buildingHTML(b);
    }
    if (sel && sel.kind === 'entity') {
      const e = World.get(sel.id);
      if (e) return UI.entityHTML(e);
    }
    if (sel && sel.kind === 'ship') {
      const sh = s.fleet.find(x => x.id === sel.id);
      if (sh) return UI.shipHTML(sh);
    }
    // 概览
    const sp = Sim.speed();
    const thr = Sim.thrust(true);
    const hp = s.base.hp, mhp = maxBaseHP();
    return `<h3>⚓ 海上基地</h3>
      <div class="kv"><span>浮力单元</span><b>${tileCount()} 块（库存 ${Math.floor(s.res.floats)}）</b></div>
      <div class="kv"><span>耐久</span><b>${Math.round(hp)} / ${mhp}</b></div>
      ${bar(hp / mhp, '#7dff6a')}
      <div class="kv"><span>推力 / 航速</span><b>${thr.toFixed(1)} / ${sp.toFixed(2)} 格/秒</b></div>
      <div class="kv"><span>航行距离</span><b>${Math.round(s.world.dist)} 格</b></div>
      <div class="kv"><span>海域危险度</span><b>Lv ${World.levelAt(baseCenter().x, baseCenter().y)}</b></div>
      <div class="kv"><span>火力</span><b>${Combat.dps()} /秒</b></div>
      <div class="kv"><span>闲置工人</span><b>${G.idleWorkers || 0}</b></div>
      <hr>
      <div class="hint">${UI.hint()}</div>`;
  },
  hint() {
    const s = G.s;
    if (!countB('workbench')) return '💡 打捞木材和废料，在「求生」分类里建造<b>工作台</b>——它会慢慢产出科研点。';
    if (!countB('rain')) return '💡 淡水很宝贵。建造<b>集雨器</b>，下雨时就能收集淡水。';
    if (s.hero.tool === 'stick') return '💡 选中工作台，制作<b>鱼叉</b>提高捕鱼成功率。';
    if (!countB('shelter') && !s.pop.worker) return '💡 建造<b>草棚</b>，才能收留海上的求救者。';
    if (tileCount() < 8) return '💡 在工作台制作<b>简易浮力单元</b>，再点「扩建」把平台变大。';
    if (!s.tech.sailing) return '💡 打开<b>科技树</b>研究「航海术」，建造风帆，主动驶向远方的岛屿。';
    if (!s.tech.coal1) return '💡 登上岛屿收集资源。研究「高压火电」，开启工业时代。';
    if (!countB('pp1') && !countB('pp2')) return '💡 矿脉岛和油桶能提供煤。建造<b>高压火电厂</b>获得电力。';
    if (!s.tech.shipyard) return '💡 研究「冶金学」「造船工业」，建造造船厂生产<b>采矿船</b>，从海底获取煤和铁矿石。';
    if (!countB('rnd')) return '💡 研发中心能大幅加快科研。大学能培养学者与科学家。';
    return '💡 目标：点亮科技树尽头的「空天母舰」，让基地腾空而起，飞向太空！';
  },
  buildingHTML(b) {
    const s = G.s, d = D.BUILD[b.type];
    let h = `<h3>${UA.on ? UA.bld(b.type) : d.icon} ${d.name}<button class="x" data-act="deselect">✕</button></h3><p class="desc">${d.desc}</p>`;
    if (d.workers) h += `<div class="kv"><span>工人</span><b class="${b.staff < d.workers ? 'no' : ''}">${b.staff || 0} / ${d.workers}</b></div>`;
    if (d.in || d.out || d.workers) h += `<div class="kv"><span>运转效率</span><b>${Math.round((b.eff || 0) * 100)}%</b></div>${bar(b.eff || 0, '#00f0ff')}`;
    if (d.in) h += `<div class="kv"><span>输入/分</span><b>${Object.entries(d.in).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
    if (d.out) h += `<div class="kv"><span>产出/分</span><b>${Object.entries(d.out).map(([r, n]) => `${r === 'rp' ? '🔬' : D.RES[r].icon}${n}`).join(' ')}</b></div>`;
    if (d.idle) h += `<div class="kv"><span>常驻耗电/分</span><b>⚡${d.idle.power}</b></div>`;
    if (b.unpowered) h += `<p class="no">⚡ 电力不足，停止运转！</p>`;
    else if (b.starved && d.in) h += `<p class="warn">⚠ 原料不足或仓库已满。</p>`;
    if (d.workers && b.staff < d.workers) h += `<p class="warn">👷 工人不足：救援求救者、征召土著或俘虏敌人。</p>`;
    if (d.thrust) h += `<div class="kv"><span>推力</span><b>${d.thrust}${d.wind ? ' × 风力' : ''}</b></div>`;
    if (d.fuel) h += `<div class="kv"><span>航行燃料/分</span><b>${Object.entries(d.fuel).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
    if (d.weapon) {
      const t = Combat.turrets().find(t => t.b === b);
      h += `<div class="kv"><span>伤害</span><b>${d.weapon.dmg}/秒</b></div><div class="kv"><span>操纵</span><b class="${t && t.manned ? '' : 'no'}">${t && t.manned ? '已配备战士' : `需 ${d.weapon.crew} 名战士`}</b></div>`;
    }
    if (d.storage) h += `<div class="kv"><span>储量</span><b>${Object.entries(d.storage).map(([c, n]) => `${{ general: '通用', food: '食物', water: '淡水', coal: '煤', iron: '铁矿石', power: '电力' }[c]}+${n}`).join(' ')}</b></div>`;
    if (d.housing) h += `<div class="kv"><span>住房</span><b>${d.housing} 人</b></div>`;
    // 专属功能
    if (b.type === 'workbench') {
      h += `<h4>🛠 制作</h4>`;
      for (const c of D.CRAFT) {
        if (!techOk(c.tech)) continue;
        const owned = (c.tool && (c.tool === s.hero.tool || (c.tool === 'spear' && s.hero.tool === 'rod'))) || (c.hook && s.hero.hook >= c.hook);
        h += `<div class="row"><span>${c.icon} ${c.name}<small>${c.desc}</small></span>${owned ? '<i class="dim">已拥有</i>' : `<button data-act="craft" data-arg="${c.id}">${costStr(c.cost)}</button>`}</div>`;
      }
    }
    if (d.queue) h += UI.queueHTML(d.queue);
    if (d.trainer) h += `<h4>💂 训练战士</h4><div class="kv"><span>待训练</span><b>${s.train.soldier}</b></div>${bar(s.train.prog, '#ff5470')}
      <div class="btns"><button data-act="train" data-arg="1">+1</button><button data-act="train" data-arg="5">+5</button><button data-act="train" data-arg="-100">清空</button></div>`;
    if (d.seats) h += `<h4>🎓 学者</h4><div class="kv"><span>学者 / 席位</span><b>${s.pop.scholar} / ${Sim.universitySeats()}</b></div>
      <div class="btns"><button data-act="enroll" data-arg="1">入学 +1</button><button data-act="enroll" data-arg="10">+10</button><button data-act="enroll" data-arg="-1">退学 -1</button></div>
      <p class="dim">下次产生科学家：第 ${(Math.floor((dayOf(s.t) - 1) / 10) + 1) * 10 + 1} 天（需 ≥100 学者）</p>`;
    if (d.research) h += `<div class="kv"><span>当前科研速度</span><b>🔬 ${fmt(Sim.researchRate())}/分</b></div>`;
    h += `<hr><div class="btns">${d.workers || d.in || d.idle || d.thrust || d.weapon || d.autoSalvage ? `<button data-act="toggle" data-arg="${b.id}">${b.on ? '⏸ 停工' : '▶ 开工'}</button>` : ''}<button data-act="move" data-arg="${b.id}" title="也可以直接双击建筑">✥ 搬迁</button><button class="danger" data-act="raze" data-arg="${b.id}" title="快捷键 Del">🔨 拆除</button></div>`;
    return h;
  },
  queueHTML(q) {
    const s = G.s;
    const src = q === 'shipyard' ? D.SHIPYARD : D.MILITARY;
    let h = `<h4>${q === 'shipyard' ? '⚓ 船坞生产' : '🎖 军工生产'}</h4>`;
    for (const it of src) {
      if (!techOk(it.tech)) continue;
      h += `<div class="row"><span>${it.icon} ${it.name}<small>${it.time}秒 ${it.desc || ''}</small></span><button data-act="queue" data-arg="${q}:${it.id}">${costStr(it.cost)}</button></div>`;
    }
    const list = s.queues[q];
    if (list.length) {
      h += `<h4>队列</h4>`;
      list.forEach((it, i) => {
        const sr = src.find(x => x.id === it.id);
        h += `<div class="row"><span>${sr.icon} ${sr.name}</span><button class="mini" data-act="unqueue" data-arg="${q}:${i}">✕</button></div>${i === 0 ? bar(it.prog / it.time, '#ffd23f') : ''}`;
      });
    }
    return h;
  },
  entityHTML(e) {
    const s = G.s;
    const inR = World.inRange(e);
    const dist = Math.max(0, distToBase(e.x, e.y) - (e.kind === 'debris' ? 0 : e.r));
    let h = `<h3>${UI.entIcon(e)} ${e.name}<button class="x" data-act="deselect">✕</button></h3>`;
    h += `<div class="kv"><span>距离</span><b class="${inR ? 'ok' : 'no'}">${dist.toFixed(1)} 格 ${inR ? '（可交互）' : ''}</b></div>`;
    if (e.lvl && e.kind !== 'debris' && e.kind !== 'school') h += `<div class="kv"><span>等级</span><b>Lv ${e.lvl}</b></div>`;
    const go = inR ? '' : `<button data-act="goto" data-arg="${e.id}">🧭 驶向这里</button>`;
    if (e.kind === 'debris') {
      h += `<p class="desc">漂浮的${e.name}。用你的${['木棍', '打捞钩', '机械臂'][s.hero.hook]}把它勾过来（${D.HOOK_RANGE[s.hero.hook]} 格内）。</p><div class="btns"><button data-act="salvage" data-arg="${e.id}">⛓️ 打捞</button>${go}</div>`;
    } else if (e.kind === 'survivor') {
      h += `<p class="desc">有人在海上挥手求救！（${e.data.people} 人）</p><div class="btns"><button data-act="rescue" data-arg="${e.id}">⚓ 救援</button>${go}</div>`;
    } else if (e.kind === 'school') {
      h += `<p class="desc">一群银光闪闪的鱼。捕鱼船会自动来这里作业，效率 ×2.5；在附近手动捕鱼也更容易。</p><div class="kv"><span>剩余</span><b>${Math.round(e.stock)}</b></div><div class="btns">${go}</div>`;
    } else if (e.kind === 'island') {
      const I = D.ISLANDS[e.sub];
      h += `<p class="desc">${I.desc}。</p>`;
      if (e.data.pool) {
        h += `<div class="kv"><span>剩余资源</span><b>${Object.entries(e.data.pool).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
        h += `<div class="btns">${e.data.depleted ? '<i class="dim">已采尽</i>' : `<button data-act="land" data-arg="${e.id}" ${e.data.busy ? 'disabled' : ''}>${e.data.busy ? '⏳ 探索中…' : '🏝 登岛采集'}</button>`}${go}</div>`;
      }
      if (e.sub === 'natives') {
        const n = e.data.people;
        h += n > 0 ? `<p class="desc">岛上住着 ${n} 名土著。可以赠送食物邀请他们加入，也可以武力征召。</p>
          <div class="btns"><button data-act="gift" data-arg="${e.id}">🎁 赠礼征召（🍽️${n * 3}）</button><button class="danger" data-act="force" data-arg="${e.id}">⚔ 武力征召</button>${go}</div>` : '<p class="dim">土著已全部离开了这座岛。</p>';
      }
      if (e.sub === 'relic') {
        h += e.data.studied ? '<p class="dim">遗迹已经考察完毕。</p>' : `<p class="desc">霓虹灯管仍在闪烁的旧文明废墟。科学家越多，能破译的文明知识越多。</p>
          <div class="btns"><button data-act="relic" data-arg="${e.id}">📜 考察遗迹（约 🔬${Math.round(e.data.rp * (1 + s.pop.scientist * 0.25 + s.pop.scholar * 0.005))}）</button>${go}</div>`;
      }
    } else if (e.kind === 'ship' || e.kind === 'base') {
      if (!e.maxhp) Combat.arm(e);
      if (e.sub !== 'ruin') h += `<div class="kv"><span>战力</span><b>耐久 ${Math.round(e.hp)} · 伤害 ${e.atk.toFixed(1)}/秒</b></div><div class="kv"><span>我方火力</span><b>${Combat.dps()}/秒 · 耐久 ${Math.round(s.base.hp)}</b></div>`;
      if (e.kind === 'base') h += `<div class="kv"><span>浮力单元</span><b>${e.data.tiles} 块</b></div>`;
      if (e.data.offers) {
        h += `<h4>🤝 交易</h4>`;
        e.data.offers.forEach((o, i) => {
          const give = Object.entries(o.give).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ');
          h += `<div class="row"><span>获得 <b>${give}</b> <small>剩余 ${o.left} 次</small></span>${o.left > 0 ? `<button data-act="trade" data-arg="${e.id}:${i}">付 ${costStr(o.want)}</button>` : '<i class="dim">售罄</i>'}</div>`;
        });
      }
      if (e.sub === 'refugee') h += `<p class="desc">船上挤满了逃难的人（${e.data.people} 人）。</p><div class="btns"><button data-act="rescue" data-arg="${e.id}">⚓ 接纳难民</button></div>`;
      if (e.sub === 'ruin') {
        h += `<p class="desc">无人的废弃平台，可以拖回拼接到你的基地上。</p><div class="btns">${e.data.loot ? `<button data-act="scavenge" data-arg="${e.id}">🔦 搜刮</button>` : ''}<button data-act="annex" data-arg="${e.id}">🧩 拼接</button><button data-act="dismantle" data-arg="${e.id}">🔨 拆解</button></div>`;
      } else {
        h += `<div class="btns">${e.hostile ? `<button data-act="tribute" data-arg="${e.id}">💰 保护费（${costStr({ fish: 5 * e.lvl, scrap: 5 * e.lvl })}）</button>` : ''}
          <button class="danger" data-act="attack" data-arg="${e.id}">⚔ ${e.hostile ? '进攻' : '抢夺'}</button>${go}</div>`;
        if (e.kind === 'base') h += `<p class="dim">击败后可将它拼接到你的基地上。</p>`;
      }
    }
    return h;
  },
  entIcon(e) {
    if (UA.on) {
      const n = { survivor: 'distress', school: 'school', island: 'island' }[e.kind] || (e.kind === 'ship' || e.kind === 'base' ? { pirate: 'pirate', trader: 'trader', refugee: 'refugee', ruin: 'ruin' }[e.sub] : null);
      if (n) return UA.ico('ico_entity_' + n);
    }
    return { debris: '📦', survivor: '🆘', school: '🐟', island: '🏝️', ship: e.sub === 'pirate' ? '🏴‍☠️' : e.sub === 'trader' ? '⛵' : '🚣', base: e.sub === 'pirate' ? '🏴‍☠️' : e.sub === 'trader' ? '🏪' : '🏚️' }[e.kind];
  },
  shipHTML(sh) {
    const s = G.s;
    const name = { fish: '🚤 捕鱼船', mine: '🛥️ 采矿船', energy: '🔆 新能源收集发电船' }[sh.type];
    let h = `<h3>${name}<button class="x" data-act="deselect">✕</button></h3>`;
    h += UI.shipRow(sh, true);
    void s;
    return h;
  },
  shipRow(sh, detail) {
    let h = '';
    if (sh.type === 'fish') {
      const g = D.FISH_GEAR[sh.lvl], nx = D.FISH_GEAR[sh.lvl + 1];
      h += `<div class="kv"><span>捕鱼设备</span><b>${g.name}（${g.rate}/分${sh.inSchool ? ' ×2.5 鱼群中' : ''}）</b></div>`;
      h += `<div class="kv"><span>船员</span><b class="${sh.crewed ? 'ok' : 'no'}">${sh.crewed ? '2 名工人' : '缺少船员'}</b></div>`;
      if (nx) h += `<div class="row"><span>升级：${nx.name}${techOk(nx.tech) ? '' : `<small>🔒 ${D.TECH[nx.tech].name}</small>`}</span><button data-act="upgradeShip" data-arg="${sh.id}">${costStr(nx.cost)}</button></div>`;
      h += `<div class="kv"><span>航行</span><b>${sh.order ? '🎯 手动操纵中' : '自动寻找鱼群'}</b></div>`;
      if (detail) h += `<p class="dim">选中这艘船后，<b>右键海面或鱼群</b>可亲自指挥它去捕鱼。</p>`;
      if (sh.order) h += `<div class="btns"><button data-act="autoShip" data-arg="${sh.id}">↺ 恢复自动寻鱼</button></div>`;
    } else if (sh.type === 'mine') {
      const g = D.MINE_LVL[sh.lvl], nx = D.MINE_LVL[sh.lvl + 1];
      h += `<div class="kv"><span>型号</span><b>${g.name}</b></div><div class="kv"><span>产出/分</span><b>${Object.entries(g.out).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
      if (nx) h += `<div class="row"><span>升级：${nx.name}${techOk(nx.tech) ? '' : `<small>🔒 ${D.TECH[nx.tech].name}</small>`}</span><button data-act="upgradeShip" data-arg="${sh.id}">${costStr(nx.cost)}</button></div>`;
    } else {
      h += `<div class="kv"><span>电池</span><b>⚡${fmt(sh.charge)} / ${D.ENERGY_SHIP.cap}</b></div>${bar(sh.charge / D.ENERGY_SHIP.cap, '#7dff6a')}`;
      h += `<div class="kv"><span>状态</span><b>${sh.state === 'return' ? '返航卸载中' : '收集风能/太阳能'}</b></div>`;
      if (sh.state !== 'return') h += `<div class="btns"><button data-act="recall" data-arg="${sh.id}">↩ 召回卸载</button></div>`;
    }
    if (detail) h += `<hr><div class="btns"><button class="danger" data-act="scrapShip" data-arg="${sh.id}">拆解（返还 🔗8 🔩10）</button></div>`;
    return h;
  },

  // ------------------------------------------------------------ 弹窗
  modal(html, cls, key, bg) {
    $('#modal-body').innerHTML = UA.html(html);
    $('#modal').className = 'modal ' + (cls || '') + (bg && UA.on ? ' hasbg' : '');
    $('#modal').style.backgroundImage = bg && UA.on ? `url(${UA.art(bg)})` : '';
    UI.modalKey = key || null;
  },
  closeModal() {
    if (UI.modalKey === 'intro') UI.inTitle = false;
    $('#modal').className = 'modal hidden'; UI.modalKey = null;
    $('#modal').style.backgroundImage = '';
  },
  showIntro() {
    UI.inTitle = true;
    const lines = ['海浪声。咸涩的风。', '你睁开眼，发现自己躺在一座漂泊的小平台上。', '你不记得自己是谁，也不记得这是哪里。', '身边只有一瓶淡水，和一根带尖的木棍。', '远处的海面上，漂着旧世界的残骸……'];
    const step = UA.on ? 2.4 : 1.3;
    const pics = UA.on ? `<div class="introbg">${lines.map((l, i) => `<img src="${UA.art('art_intro_0' + (i + 1))}" style="animation-delay:${0.2 + i * step}s" alt="">`).join('')}</div>` : '';
    UI.modal(`${pics}<div class="title intro">${lines.map((l, i) => `<p style="animation-delay:${0.4 + i * step}s">${l}</p>`).join('')}
      <div class="btns col" style="animation-delay:${0.6 + lines.length * step}s"><button class="big" data-act="introDone">站起来</button></div></div>`, 'titlecard introcard', 'intro');
  },
  refreshModal(force) {
    if (UI.down && !force) return;
    if (!UI.modalKey || (!force && Math.random() < 0.3)) return;
    if (UI.modalKey === 'pop') UI.showPop(true);
    else if (UI.modalKey === 'fleet') UI.showFleet(true);
    else if (UI.modalKey === 'launch') UI.showLaunch(true);
  },
  showTech() {
    const s = G.s;
    const cols = {};
    for (const id in D.TECH) { const t = D.TECH[id]; (cols[t.col] = cols[t.col] || []).push(id); }
    const pos = {};
    const CW = 200, RH = 96;
    let maxRows = 0;
    for (const c in cols) { cols[c].forEach((id, i) => pos[id] = { x: 20 + c * CW, y: 20 + i * RH }); maxRows = Math.max(maxRows, cols[c].length); }
    let svg = '';
    for (const id in D.TECH) for (const p of D.TECH[id].pre) {
      const a = pos[p], b = pos[id];
      const done = s.tech[p];
      svg += `<path d="M${a.x + 170} ${a.y + 38} C ${a.x + 190} ${a.y + 38}, ${b.x - 20} ${b.y + 38}, ${b.x} ${b.y + 38}" stroke="${done ? '#00f0ff' : '#3a4a6a'}" stroke-width="${done ? 2 : 1.5}" fill="none" opacity="${done ? 0.8 : 0.5}"/>`;
    }
    let nodes = '';
    for (const id in D.TECH) {
      const t = D.TECH[id], p = pos[id];
      const st = s.tech[id] ? 'done' : techAvailable(id) ? 'avail' : 'locked';
      nodes += `<div class="tnode ${st}" style="left:${p.x}px;top:${p.y}px" title="${t.desc}">
        <div class="tn">${UA.on && UA.TECH[id] ? UA.ico('ico_' + UA.TECH[id]) : ''}${t.name}</div><div class="td">${t.desc}</div>
        ${st === 'done' ? '<div class="tc">✔ 已掌握</div>' : st === 'avail' ? `<button class="tc ${s.rp >= t.cost ? '' : 'poor'}" data-act="research" data-arg="${id}">🔬 ${fmt(t.cost)} 研究</button>` : `<div class="tc">🔒 🔬${fmt(t.cost)}</div>`}
      </div>`;
    }
    const W = 20 + 15 * CW, H = 40 + maxRows * RH;
    UI.modal(`<h2>🧬 科技树 <span class="dim">科研点 🔬 ${fmt(s.rp)} · ${fmt(Sim.researchRate())}/分</span></h2>
      <div class="techwrap"><div class="techcanvas" style="width:${W}px;height:${H}px"><svg width="${W}" height="${H}">${svg}</svg>${nodes}</div></div>`, 'wide', 'tech');
  },
  showPop(refresh) {
    const s = G.s;
    const p = s.pop;
    const seats = Sim.universitySeats();
    const hasBarracks = s.base.buildings.some(b => D.BUILD[b.type].trainer);
    let needWorkers = 0;
    for (const b of s.base.buildings) if (b.on) needWorkers += D.BUILD[b.type].workers || 0;
    needWorkers += s.fleet.filter(x => x.type === 'fish').length * 2;
    const nextSci = (Math.floor((dayOf(s.t) - 1) / 10) + 1) * 10 + 1;
    const html = `<h2>👥 人员管理</h2>
      <div class="popgrid">
        <div class="pcard"><div class="pi">${UA.on ? UA.avatar('hero') : '🧭'}</div><b>你</b><small>失忆的舰长<br>可操纵一座武器</small></div>
        ${Object.entries(D.PEOPLE).map(([k, v]) => `<div class="pcard" style="--c:${v.color}"><div class="pi">${UA.on ? UA.avatar(k) : v.icon}</div><b>${p[k]}</b><small>${v.name}</small></div>`).join('')}
      </div>
      <div class="kv"><span>住房</span><b>${popTotal()} / ${housing()}</b></div>
      <div class="kv"><span>工人需求（建筑 + 船员）</span><b class="${needWorkers > p.worker ? 'no' : ''}">${needWorkers} / ${p.worker}</b></div>
      <div class="kv"><span>每分钟消耗</span><b>💧${(popTotal() * D.PER_CAPITA.water).toFixed(1)} 🍽️${(popTotal() * D.PER_CAPITA.food).toFixed(1)}</b></div>
      <div class="kv"><span>健康度</span><b>${Math.round(s.health)}%</b></div>${bar(s.health / 100, s.health > 50 ? '#7dff6a' : '#ff3b6b')}
      <h4>💂 兵营训练（工人 → 战士）</h4>
      ${hasBarracks ? `<div class="kv"><span>待训练</span><b>${s.train.soldier}</b></div>${bar(s.train.prog, '#ff5470')}
      <div class="btns"><button data-act="train" data-arg="1">+1</button><button data-act="train" data-arg="5">+5</button><button data-act="train" data-arg="10">+10</button><button data-act="train" data-arg="-100">清空</button><button data-act="disband" data-arg="1">战士退役 -1</button></div>` : '<p class="dim">需要建造兵营（科技：军事训练）。</p>'}
      <h4>🎓 大学（工人 → 学者 → 科学家）</h4>
      ${seats ? `<div class="kv"><span>学者 / 席位</span><b>${p.scholar} / ${seats}</b></div>
      <div class="btns"><button data-act="enroll" data-arg="1">入学 +1</button><button data-act="enroll" data-arg="10">+10</button><button data-act="enroll" data-arg="-1">退学 -1</button></div>
      <p class="dim">每 10 游戏天，每 100 名学者中产生 1 名科学家；学者不足 100 人不能产生科学家。下次结算：第 ${nextSci} 天。</p>` : '<p class="dim">需要建造大学（科技：现代教育）。</p>'}
      <p class="dim">人员来源：救援海上求救者、击败敌人获得俘虏、登岛征召土著。所有人最初都是工人。</p>`;
    if (refresh && UI.modalKey !== 'pop') return;
    UI.modal(html, '', 'pop');
  },
  showFleet(refresh) {
    const s = G.s;
    let h = `<h2>⛵ 船队 <span class="dim">${s.fleet.length} 艘</span></h2>`;
    if (!s.fleet.length) h += `<p class="dim">还没有船。研究「造船工业」并建造造船厂后，可以生产捕鱼船、采矿船和新能源收集发电船。</p>`;
    const energy = s.fleet.filter(x => x.type === 'energy');
    if (energy.length) h += `<div class="btns"><button data-act="recallAll">↩ 召回所有新能源船</button></div>`;
    for (const sh of s.fleet) h += `<div class="fcard"><b>${{ fish: '🚤 捕鱼船', mine: '🛥️ 采矿船', energy: '🔆 新能源船' }[sh.type]} #${sh.id}</b>${UI.shipRow(sh)}</div>`;
    if (refresh && UI.modalKey !== 'fleet') return;
    UI.modal(h, '', 'fleet');
  },
  showLaunch(refresh) {
    const s = G.s, L = D.LAUNCH;
    const checks = [
      ['反重力引擎', countB('agrav'), L.agrav],
      ['空天母舰舰桥', countB('bridge'), L.bridge],
      ['储存电力', Math.floor(s.res.power), L.power],
      ['浮力单元', tileCount(), L.tiles],
      ['人口', popTotal(), L.pop],
    ];
    const ok = checks.every(c => c[1] >= c[2]);
    const h = `<h2>🚀 空天母舰 · 升空准备</h2>
      ${checks.map(c => `<div class="kv"><span>${c[0]}</span><b class="${c[1] >= c[2] ? 'ok' : 'no'}">${fmt(c[1])} / ${fmt(c[2])}</b></div>`).join('')}
      <p class="desc">当一切就绪，整座海上帝国将挣脱重力，穿过云层，飞向群星。</p>
      <div class="btns"><button class="launch" data-act="doLaunch" ${ok ? '' : 'disabled'}>🚀 升空！</button></div>`;
    if (refresh && UI.modalKey !== 'launch') return;
    UI.modal(h, '', 'launch');
  },
  showAnnex(e) {
    UI.modal(`<h2>🧩 ${e.name}</h2><p class="desc">敌方基地已被击溃。你可以把它的 ${e.data.tiles} 个浮力单元拼接到自己的基地上，或者拆解成材料。（需在 6 格内）</p>
      <div class="btns"><button data-act="annex" data-arg="${e.id}">🧩 拼接到基地</button><button data-act="dismantle" data-arg="${e.id}">🔨 拆解</button><button data-act="close">稍后决定</button></div>`, '', 'annex');
  },
  showHelp() {
    UI.modal(`<h2>❓ 航海手册</h2>
      <div class="help">
      <p><b>目标：</b>从一座漂流的小平台起步，打捞、捕鱼、作战、开采、生产，获取足够电力，升级科技，最终把基地改造成腾空而起的<b>空天母舰</b>飞向太空。</p>
      <p><b>时间：</b>游戏 1 天 = 现实 24 分钟。所有「/分」都指现实分钟。可用右上角调速。</p>
      <h4>操作</h4>
      <ul>
        <li><b>左键</b>：点击漂浮物打捞 / 选择建筑、船只、海岛等</li>
        <li><b>右键海面</b>：设定航向（需要风帆或发动机）；<b>WASD</b>：手动驾驶</li>
        <li><b>拖动</b>：平移视角；<b>滚轮</b>：缩放；<b>空格</b>：回到基地</li>
        <li><b>F</b> 捕鱼 · <b>E</b> 扩建 · <b>G</b> 搬迁 · <b>X</b> 拆除 · <b>T</b> 科技树 · <b>P</b> 人员 · <b>V</b> 船队 · <b>L</b> 排行榜</li>
        <li><b>ESC</b> 取消当前操作；没有操作时弹出「退出到首页」，确认后保存并回到首页</li>
        <li>雷达左边的 <b>1× / 2× / 4×</b> 放大镜切换画面大小（1× 最小），滚轮可以在这之间连续缩放</li>
        <li>放置建筑时按 <b>R</b> 旋转 90°</li>
        <li><b>双击建筑</b>或按 <b>G</b> 搬迁：再点新位置放下（免费，可旋转，不影响生产进度）</li>
        <li>底部「转向」或按 <b>Q</b>：整座基地顺时针转 90°（<b>Shift+Q</b> 逆时针）；转完会撞上海岛或其他浮台时转不了</li>
        <li>漂浮物、船只碰到基地会被挡在外面；基地也开不进海岛和其他浮台</li>
        <li>选中建筑后按 <b>Del</b> 直接拆除（返还一半材料）</li>
        <li>拆除模式下点击<b>空的浮力单元</b>可以把它收回库存，再用"扩建"铺到别处</li>
        <li>选中<b>捕鱼船</b>后右键海面/鱼群：亲自指挥它去捕鱼</li>
        <li>点击右上角雷达可以直接设定航向</li>
      </ul>
      <h4>生存</h4>
      <ul><li>每人每分钟消耗 💧0.3 淡水和 🍽️0.3 食物。缺水缺粮会降低健康度，健康归零时有人死去。</li>
      <li>下雨时集雨器收集淡水；有电后可建海水淡化中心。</li></ul>
      <h4>人员</h4>
      <ul><li>人员来自救援求救者、击败敌人俘虏、登岛征召土著，最初都是工人。</li>
      <li>兵营：工人 → 战士（操纵武器）。大学：工人 → 学者；每 10 游戏天，每 100 名学者产生 1 名科学家。</li>
      <li>居民白天在各自的建筑旁工作、学习，夜里回住处休息。</li>
      <li>研发中心的科研速度、遗迹岛获得的文明知识，都与科学家数量正相关。</li></ul>
      <h4>产业链</h4>
      <ul><li>采矿船（海底）→ 煤、铁矿石 → 炼钢厂 → 钢材 → 造船厂 → 浮力单元 → 扩建基地</li>
      <li>煤 / 核燃料 → 发电厂 → 电力 → 几乎一切</li>
      <li>击败敌方浮城后可将其拼接到你的基地上。</li></ul>
      <h4>声音</h4>
      <p class="dim">背景音乐与环境声由程序实时合成，会随昼夜、天气、战斗变化。按 <b>M</b> 或底部的 🔊 可以静音。</p>
      <div class="kv"><span>音乐</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.music * 100)}" oninput="Snd.setMusic(this.value / 100)"></div>
      <div class="kv"><span>海浪与风</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.amb * 100)}" oninput="Snd.setAmb(this.value / 100)"></div>
      <h4>小岛与存档</h4>
      <p class="dim">当前小岛：<b>${escHtml(G.island || '未登录')}</b>。每 60 秒和关闭页面时自动保存到这座小岛的档位，也可点底部的保存按钮。</p>
      <div class="btns"><button data-act="logout">保存并切换小岛</button></div>
      <h4>画面</h4>
      <p class="dim">渲染器：${G.renderer || ''}<br>显卡：${G.gpuName || '未知'}<br>
      有显卡加速时使用 PixiJS (WebGL)；没有时自动改用 Canvas2D。地址后加 <b>?pixi</b> 或 <b>?canvas</b> 可强制指定。</p>
      </div>`, '', 'help');
  },
  showLog() {
    UI.modal(`<h2>📜 航海日志</h2><div class="loglist">${G.s.log.slice().reverse().map(l => `<div class="l ${l.type}"><span class="dim">D${dayOf(l.t)} ${clockStr(l.t)}</span> ${l.msg}</div>`).join('')}</div>`, '', 'log');
  },
  // view：'login' 登录已有小岛 | 'create' 创建新小岛。没有任何小岛时只能创建
  showTitle(view) {
    UI.inTitle = true;
    const list = Saves.list();
    if (!list.length || (view !== 'create' && view !== 'login')) view = list.length ? 'login' : 'create';
    const last = Saves.last();
    const form = view === 'login' ? `
        <select id="isl-name" aria-label="选择小岛">${list.map(i => `<option value="${escHtml(i.name)}" ${i.name === last ? 'selected' : ''}>${escHtml(i.name)}（第 ${i.day || 1} 天 · ${i.pop || 1} 人）</option>`).join('')}</select>
        <input id="isl-pw" type="password" maxlength="3" placeholder="登录密码（3 位）" autocomplete="off" aria-label="登录密码">
        <p class="err" id="isl-err"></p>
        <button class="big" data-act="login" data-primary>登录小岛</button>
        <button class="big ghost" data-act="titleView" data-arg="create">创建新小岛</button>
        <button class="big ghost" data-act="rank">排行榜</button>` : `
        <input id="isl-new" type="text" maxlength="${Saves.NAME_MAX}" placeholder="小岛的名字（不能重复）" autocomplete="off" aria-label="小岛的名字">
        <input id="isl-newpw" type="password" maxlength="3" placeholder="登录密码（3 位数字或字母）" autocomplete="off" aria-label="登录密码">
        <p class="err" id="isl-err"></p>
        <button class="big" data-act="createIsland" data-primary>创建并启航</button>
        ${list.length ? '<button class="big ghost" data-act="titleView" data-arg="login">返回登录</button><button class="big ghost" data-act="rank">排行榜</button>' : ''}
        <p class="dim hint">存档以小岛名字保存在这台设备的浏览器里，密码之后登录要用，忘了无法找回。</p>`;
    UI.modal(`<div class="title">
      ${UA.on ? '<img class="logoimg" src="sc/ui/logo.png" alt="海洋崛起 OCEAN · RISE" draggable="false">' : '<div class="logo">海洋崛起</div><div class="sub">OCEAN · RISE</div>'}
      <p class="desc">失去记忆的你，在一座漂泊的小平台上醒来……</p>
      <div class="loginform">${form}</div>
      <p class="dim">单机 · 2.5D · 赛博朋克 × 宫崎骏</p></div>`, 'titlecard', 'title', 'art_title');
    const first = $(view === 'login' ? '#isl-pw' : '#isl-new');
    if (first) first.focus();
  },
  // ------------------------------------------------------------ 排行榜
  // 这台设备这个浏览器里所有小岛的历史最高分。没登录时显示在标题卡片里，游戏中是普通弹窗
  // 创建小岛。开了在线排行榜时先去登记名字：全网不能重名；连不上服务器就只在本机创建
  async createIsland() {
    if (UI.creating) return;
    const name = $('#isl-new').value, pw = $('#isl-newpw').value;
    let err = Saves.checkName(name) || Saves.checkPw(pw);
    if (err) { UI.titleErr(err); return; }
    let extra = null;
    await Online.ready; // 等“有没有排行榜服务器”的探测结束
    if (Online.on()) {
      const n = Saves.norm(name), token = Online.token();
      UI.creating = true; UI.titleErr('正在登记小岛名字……');
      const res = await Online.register(n, token);
      UI.creating = false;
      if (!$('#isl-new') || G.island) return; // 等待期间界面已经切走
      if (res === 'taken') { UI.titleErr(`「${n}」已被服务器上的其他玩家使用，换个名字`); return; }
      extra = { token };
      if (res === 'ok') extra.online = 'ok';
    }
    err = Saves.create(name, pw, extra);
    if (err) { UI.titleErr(err); return; }
    UI.afterStart(); UI.showIntro();
  },

  // ------------------------------------------------------------ 排行榜
  // view：'online' 在线榜（连得上游戏服务器时的默认）| 'local' 本机的小岛。
  // 没登录时显示在标题卡片里，游戏中是普通弹窗
  rankTable(rows, mine) {
    if (!rows.length) return '<p class="dim">还没有小岛上榜。</p>';
    return `<div class="rankscroll"><table class="ranktbl"><thead><tr><th>名次</th><th>小岛</th><th>通关了吗</th><th>分数</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${mine && r.name === mine ? 'me' : ''}"><td>${i + 1}</td><td class="nm">${escHtml(r.name)}</td>
        <td class="${r.cleared ? 'ok' : 'dim'}">${r.cleared ? `已通关 · 第 ${r.clearDay} 天` : '未通关'}</td><td class="sc">${r.score.toLocaleString('en-US')}</td></tr>`).join('')}
      </tbody></table></div>`;
  },
  showRank(view) {
    if (G.island && !G.s.over) save(true); // 先把当前小岛的最新成绩记进去
    const online = Online.on();
    view = online && view !== 'local' ? 'online' : 'local';
    const inTitle = !G.island, seq = UI._rankSeq = (UI._rankSeq || 0) + 1;
    const formula = `分数 = 科技 ×${SCORE.tech} + 人口 ×${SCORE.pop} + 浮力单元 ×${SCORE.tile} + 击败敌人 ×${SCORE.kill} + 拼接基地 ×${SCORE.annex} + 救援 ×${SCORE.rescue}；通关再加 ${SCORE.clear}，${SCORE.fastDays} 天内每提前 1 天多加 ${SCORE.fastPerDay}。每座小岛记历史最高分。`;
    const tabs = online ? `<div class="ranktabs"><button class="${view === 'online' ? 'on' : ''}" data-act="rank" data-arg="online">在线榜</button><button class="${view === 'local' ? 'on' : ''}" data-act="rank" data-arg="local">本机</button></div>` : '';
    const render = (inner, note) => {
      const body = `<div class="rankbox"><h2>🏆 排行榜</h2>${tabs}${inner}<p class="dim rankhint">${formula}<br>${note}</p></div>`;
      if (inTitle) UI.modal(`<div class="title rank">${body}<div class="btns col"><button class="big ghost" data-act="titleView">返回</button></div></div>`, 'titlecard', 'title', 'art_title');
      else UI.modal(body, '', 'rank');
    };
    const localNote = online ? '「本机」只统计这台设备这个浏览器里的小岛。' : '只统计这台设备这个浏览器里的小岛。';
    if (view === 'local') {
      render(UI.rankTable(Saves.rank(), G.island), localNote);
      // 刚打开页面、服务器还没探测完：探测到了就换成在线榜
      if (!Online.checked) Online.ready.then(ok => { if (ok && seq === UI._rankSeq && $('#modal .rankbox') && !$('#modal').classList.contains('hidden')) UI.showRank(); });
      return;
    }
    const onlineNote = `在线榜是连到这台游戏服务器的所有玩家的小岛，显示前 ${Online.TOP} 名。提交的只有小岛名字和成绩，密码和存档不会提交。`;
    render('<p class="dim rankload">正在读取在线排行榜……</p>', onlineNote);
    const still = () => seq === UI._rankSeq && !!$('#modal .rankbox') && !$('#modal').classList.contains('hidden');
    (async () => {
      const me = G.island, meta = me && Saves.idx[me];
      // 先把自己的最新成绩传上去，再读榜
      const mine = meta && meta.online !== 'taken' ? await Online.submit(me) : (meta ? 'taken' : 'off');
      let rows;
      try { rows = await Online.top(); } catch (e) {
        if (still()) render(`<p class="warn">连不上排行榜服务器，先显示本机的小岛。</p>${UI.rankTable(Saves.rank(), G.island)}`, localNote);
        return;
      }
      let extra = '';
      if (me && mine === 'taken') extra = `<p class="warn">「${escHtml(me)}」这个名字在在线榜上已被其他玩家占用，这座小岛的成绩无法上榜。</p>`;
      else if (me && mine === 'ok' && !rows.some(r => r.name === me)) {
        const pos = await Online.myRank(me);
        if (pos) extra = `<p class="rankme">你的小岛「${escHtml(me)}」目前排第 <b>${pos}</b> 名。</p>`;
      } else if (me && mine !== 'ok') extra = '<p class="warn">这次没能上传你的成绩，榜上显示的可能是之前的分数。</p>';
      if (still()) render(UI.rankTable(rows, mine === 'ok' ? me : null) + extra, onlineNote);
    })();
  },
  // ESC 弹出：确认后保存并回到首页（标题画面）
  showQuit() {
    UI.modal(`<h2>退出到首页？</h2>
      <p>${G.island ? `当前进度会先保存到小岛「<b>${escHtml(G.island)}</b>」，再回到首页。` : '将回到首页。'}</p>
      <div class="btns"><button class="danger" data-act="logout">保存并退出</button><button data-act="closeModal">继续游戏</button></div>
      <p class="dim">按 <b>Enter</b> 确认，按 <b>ESC</b> 继续游戏。</p>`, 'quitcard', 'quit');
  },
  titleErr(msg) { const el = $('#isl-err'); if (el) el.textContent = msg; },
  showGameOver() {
    UI.modal(`<div class="title"><div class="logo bad">漂流终结</div>
      <p class="desc">你在第 ${dayOf(G.s.t)} 天倒下了。本次得分 <b>${scoreOf(G.s).toLocaleString('en-US')}</b></p>
      <div class="btns col"><button class="big" data-act="newgame" data-confirm="1">重新开始</button></div></div>`, 'titlecard', 'over', 'art_gameover');
  },
  showVictory() {
    const s = G.s;
    UI.modal(`<div class="title"><div class="logo">飞向群星</div><div class="sub">THE SKY CARRIER HAS RISEN</div>
      <p class="desc">第 ${dayOf(s.t)} 天，曾经只有一瓶淡水和一根木棍的小平台，化作 ${tileCount()} 块浮力单元组成的空天母舰，载着 ${popTotal()} 人冲破云层。<br>
      你终于想起了自己是谁——你是星辰的旅人。</p>
      <div class="kv"><span>救援人数</span><b>${s.stats.rescued}</b></div>
      <div class="kv"><span>击败敌人</span><b>${s.stats.kills}</b></div>
      <div class="kv"><span>拼接基地</span><b>${s.stats.annexed}</b></div>
      <div class="kv"><span>打捞次数</span><b>${s.stats.salvaged}</b></div>
      <div class="kv"><span>得分（已记入排行榜）</span><b>${scoreOf(s).toLocaleString('en-US')}</b></div>
      <div class="btns col"><button class="big" data-act="newgame">再次启航</button></div></div>`, 'titlecard', 'victory', 'art_victory');
  },

  // ------------------------------------------------------------ 战斗 HUD
  onBattle() { UI.renderBattle(); UI.refreshSide(true); },
  renderBattle() {
    const s = G.s, el = $('#battle');
    if (!s || !s.battle) { el.classList.add('hidden'); return; }
    const e = World.get(s.battle.eid);
    if (!e) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = `<div class="bt">⚔ 战斗：${e.name} Lv${e.lvl}</div>
      <div class="bside"><span>敌方</span>${bar(e.hp / e.maxhp, '#ff3b6b')}<small>${Math.max(0, Math.round(e.hp))}/${e.maxhp} · ${e.atk.toFixed(1)}/秒</small></div>
      <div class="bside"><span>我方</span>${bar(s.base.hp / maxBaseHP(), '#7dff6a')}<small>${Math.max(0, Math.round(s.base.hp))}/${maxBaseHP()} · ${Combat.dps()}/秒</small></div>
      <div class="btns">${e.hostile ? `<button data-act="tribute" data-arg="${e.id}">💰 保护费</button>` : ''}<button data-act="retreat">🏳 撤退</button></div>`;
  },

  // ------------------------------------------------------------ 日志 / 提示
  pushLog(msg, type) {
    const box = $('#logbox');
    if (!box) return;
    const d = document.createElement('div');
    d.className = 'l ' + (type || 'info');
    d.innerHTML = UA.html(msg);
    box.appendChild(d);
    while (box.children.length > 6) box.removeChild(box.firstChild);
    setTimeout(() => d.classList.add('old'), 12000);
  },
};

function chip(icon, val, title, cls, rate) {
  const arrow = rate === undefined || Math.abs(rate) < 0.05 ? '' : rate > 0 ? '<i class="up">▲</i>' : '<i class="dn">▼</i>';
  return `<div class="chip ${cls || ''}" title="${title}"><span>${icon}</span>${val}${arrow}</div>`;
}
function bar(f, c) { return `<div class="bar"><i style="width:${clamp(f, 0, 1) * 100}%;background:${c}"></i></div>`; }
let _toastT = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(_toastT); _toastT = setTimeout(() => t.classList.remove('show'), 2200);
}
