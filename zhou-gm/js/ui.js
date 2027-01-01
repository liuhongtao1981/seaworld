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
      sfx('click');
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
    UI.tipInit();
    UI.renderBuild();
    setInterval(() => { if (G.s) { UI.renderTop(); UI.renderEvent(); } }, 250);
    setInterval(() => { if (G.s) { UI.refreshSide(); UI.renderBuild(); UI.renderBattle(); UI.refreshModal(); UI.tidy(); } }, 700);
  },

  // ------------------------------------------------------------ 提示框
  // 带 data-tip 的元素，鼠标停在上面就显示。浏览器自带的 title 提示在元素被重画时会消失
  // （顶栏每秒重画好几次），所以自己画一个：按鼠标位置找元素，重画之后再找一次。
  tipInit() {
    const tip = document.createElement('div');
    tip.id = 'tip'; tip.className = 'hidden';
    document.body.appendChild(tip);
    UI._mx = -1; UI._my = -1; UI._tipTxt = null;
    UI.tipRefresh = () => {
      const el = UI._mx < 0 ? null : document.elementFromPoint(UI._mx, UI._my);
      const t = el && el.closest ? el.closest('[data-tip]') : null;
      if (!t || !t.dataset.tip) { if (UI._tipTxt !== null) { tip.className = 'hidden'; UI._tipTxt = null; } return; }
      if (t.dataset.tip !== UI._tipTxt) { tip.textContent = UI._tipTxt = t.dataset.tip; tip.className = ''; }
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let x = UI._mx + 14, y = UI._my + 18;
      if (x + w > innerWidth - 6) x = innerWidth - 6 - w;
      if (y + h > innerHeight - 6) y = UI._my - h - 10;
      tip.style.left = Math.max(6, x) + 'px'; tip.style.top = Math.max(6, y) + 'px';
    };
    window.addEventListener('mousemove', e => { UI._mx = e.clientX; UI._my = e.clientY; UI.tipRefresh(); });
    document.addEventListener('mouseleave', () => { UI._mx = -1; UI.tipRefresh(); });
    window.addEventListener('blur', () => { UI._mx = -1; UI.tipRefresh(); });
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
        if (G.mode && s.res.floats < 1 && !(s.res.wfloats >= 1)) toast(D.T.noFloats);
        else if (G.mode && !P2() && Sim.thrust(true) > 0) toast(`基地越大越慢：现在 ${Sim.speed().toFixed(2)} 格/秒，再铺 10 块变成 ${Sim.speed(10).toFixed(2)}`);
        UI.renderActions(); break;
      case 'mat': G.tileMat = Raft.mat() === 's' ? 'w' : 's'; toast(G.tileMat === 's' ? '改铺钢制浮力块；点木块可以就地换掉' : '改铺木制浮力块：15 天后会沉'); UI.renderActions(); break;
      case 'sinkgo': Raft.go(); break;
      case 'demolish': G.mode = G.mode === 'demolish' ? null : 'demolish'; G.moveId = null; if (G.mode) toast(`拆除：点击建筑拆掉它；点击空的${D.T.tile}把它收回库存`); UI.renderActions(); break;
      case 'movepick': {
        const on = G.mode === 'movepick' || G.mode === 'move';
        G.mode = on ? null : 'movepick'; G.moveId = null; G.buildType = null;
        if (G.mode) toast('搬迁：点击一座已建成的建筑，再点击新位置');
        UI.renderActions(); UI.renderBuild(true); break;
      }
      case 'move': startMove(G.bmap.get(+arg)); break;
      case 'stop': s.base.nav = null; toast(D.T.stopToast); break;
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
        if (s.projects && s.projects[arg]) { UI.showProj(arg); return; }   // 已经开工的工程
        if (!techAvailable(arg)) return;
        if (s.rp < t.cost) { toast('科研点不足'); return; }
        s.rp -= t.cost;
        if (Proj.def(arg)) { Proj.start(arg); log(`「${t.name}」开工：交材料、稳定供电、顶住袭击，三步做完才算掌握。`, 'story'); sfx('research'); UI.showProj(arg); return; }
        s.tech[arg] = true;
        log(`科技「${t.name}」研究完成！解锁：${t.desc}`, 'good'); sfx('research');
        UI.showTech(); UI.renderBuild(true);
        break;
      }
      case 'craft': {
        const c = D.CRAFT.find(x => x.id === arg);
        if (!techOk(c.tech)) return;
        if (!pay(c.cost)) { toast('材料不足'); return; }
        sfx('craft');
        if (!P2() && !s.hero.busy) World.hero().craft = 1.3;   // 主角敲几下锤子
        if (c.give) for (const r in c.give) addR(r, c.give[r]);
        if (c.tool) { s.hero.tool = c.tool; log(`你做出了${c.name}。`, 'good'); }
        if (c.hook) { if (!s.hero.hook && P2()) { s.hero.auto = true; log('自动打捞已打开：手空着就会去捞够得着的漂浮物，底栏可以关。', 'tip'); } s.hero.hook = Math.max(s.hero.hook, c.hook); log(`你做出了${c.name}，打捞距离提升到 ${D.HOOK_RANGE[s.hero.hook]} 格。`, 'good'); }
        UI.refreshSide(true);
        break;
      }
      case 'queue': {
        const [q, id] = arg.split(':');
        const src = (q === 'shipyard' ? D.SHIPYARD : D.MILITARY).find(x => x.id === id);
        if (!techOk(src.tech) || (src.at && !countDone(src.at))) return;
        if (s.queues[q].length >= 8) { toast('队列已满'); return; }
        if (src.pop && freeHousing() - s.queues[q].filter(it => it.id === id).length < 1) { toast('没有空的充电位：先建造充电坞'); return; }
        const cost = queueCost(src);
        if (!pay(cost)) { toast('材料不足'); return; }
        s.queues[q].push(cost === src.cost ? { id, prog: 0, time: src.time } : { id, prog: 0, time: src.time, cost });
        UI.refreshSide(true);
        break;
      }
      case 'unqueue': {
        const [q, i] = arg.split(':');
        const it = s.queues[q][+i]; if (!it) return;
        const src = (q === 'shipyard' ? D.SHIPYARD : D.MILITARY).find(x => x.id === it.id);
        const paid = it.cost || src.cost;
        for (const r in paid) addR(r, paid[r]);
        s.queues[q].splice(+i, 1); UI.refreshSide(true);
        break;
      }
      case 'toggle': { const b = G.bmap.get(+arg); if (b) { b.on = !b.on; UI.refreshSide(true); } break; }
      case 'shifts': { const [id, n] = arg.split(':'), b = G.bmap.get(+id); if (b) { b.shifts = clamp(+n, 1, 3); if (G.s.autoShift) b.shiftLock = 1; Sim.staff(); UI.refreshSide(true); } break; }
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
      case 'rope': { const e = World.get(+arg); if (e) Hulk.rope(e); break; }
      case 'goclue': { const e = World.get(+arg); if (e) { UI.closeModal(); UI.act('goto', arg); UI.renderActions(); } break; }
      case 'gosite': { const q = World.site(arg); if (q) { s.base.nav = { x: q.x, y: q.y }; s.base.steer = null; const why = Sim.stall(); toast(why === 'none' ? '基地没有推进装置——先研究「航海术」建造风帆' : why ? `推进器没有${why}，开不动` : `航向已设定：遗迹岛·${D.RELICS[arg].site.at}`); UI.renderActions(); } break; }
      case 'trade': { const [id, i] = arg.split(':'); const e = World.get(+id); if (e) World.trade(e, +i); break; }
      case 'autoAtk': {
        if (P2() || !UI.can('autoAtk')) { if (!P2()) toast('先研究「军事训练」，有了武器才能自动攻击'); break; }
        War.cycleAtk(); UI.renderActions(); break;
      }
      case 'attack': {
        const e = World.get(+arg); if (!e) return;
        if (s.battle) { toast('正在战斗中'); return; }
        if (!World.inRange(e)) { toast('太远了，进攻需要靠近到 6 格内'); return; }
        if (Combat.dps() <= 0) { toast(D.T.noWeapon); return; }
        Combat.start(e, false); break;
      }
      case 'tribute': { const e = World.get(+arg); if (e) World.payTribute(e); break; }
      case 'scavenge': { const e = World.get(+arg); if (e) World.scavengeRuin(e); break; }
      case 'annex': { const e = World.get(+arg); if (e) { World.annex(e); UI.closeModal(); } break; }
      case 'keepWreck': War.keep(World.get(+arg)); UI.refreshSide(true); break;
      case 'dismantle': { const e = World.get(+arg); if (e) { if (!World.inRange(e)) { toast('太远了'); return; } World.dismantle(e); UI.closeModal(); } break; }
      case 'goto': { const e = World.get(+arg); if (e) { s.base.nav = { x: e.x, y: e.y }; if (!P2() && (e.kind === 'hulk' || e.kind === 'ship')) s.base.nav.eid = e.id; s.base.steer = null; toast('航向已设定：' + e.name); } break; }
      case 'retreat': Combat.retreat(); break;
      case 'aim': War.aim(+arg); break;
      case 'fix': War.fix(); break;
      case 'goal': Goals.claim(arg); UI.refreshSide(true); break;
      case 'ev': Ev.choose(+arg); break;
      case 'proj': UI.showProj(arg); break;
      case 'projGive': Proj.give(arg); UI.showProj(arg); break;
      case 'projHold': { const p = s.projects && s.projects[arg]; if (p) { p.hold = !p.hold; UI.showProj(arg); } break; }
      case 'projRaid': Proj.raid(arg); if (Proj.active()) UI.closeModal(); break;
      case 'autoShift': Ease.setAuto(!G.s.autoShift); toast(G.s.autoShift ? '自动排班已打开' : '自动排班已关掉，班次保持现在的样子'); UI.refreshSide(true); UI.refreshModal(); break;
      case 'allShift': Ease.setAll(+arg); UI.refreshSide(true); UI.refreshModal(); break;
      case 'autoHaul': if (!P2()) { Ease.cycle(); UI.renderActions(); break; } G.s.hero.auto = !G.s.hero.auto; toast(G.s.hero.auto ? '自动打捞：手空着就捞够得着的漂浮物' : '自动打捞已关掉'); UI.renderActions(); break;
      case 'jam': Ease.go(arg); UI.refreshSide(true); break;
      case 'none': break;
      case 'sideOpen': UI.pref.side = !UI.pref.side; UI.savePref(); UI.refreshSide(true); break;
      case 'pinLeft': UI.pref.pin = !UI.pref.pin; UI.savePref(); if (UI.pref.pin) $('#left').classList.remove('collapsed'); $('#left').classList.toggle('pinned', UI.pref.pin); break;
      case 'lookAt': { const e = World.get(+arg); if (e) BX.look(e); break; }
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
      case 'upgrade': {   // 防护罩、淡化厂：马上升好
        const b = G.bmap.get(+arg), nx = b && !(b.build > 0) && nextLvl(b); if (!nx) return;
        if (s.battle && b.type === 'armor') { toast('战斗中不能升级防护罩'); return; }
        if (!techOk(nx.tech)) { toast(`需要科技「${D.TECH[nx.tech].name}」`); return; }
        if (!pay(nx.cost)) { toast('材料不足'); return; }
        b.lvl = (b.lvl || 1) + 1; rebuildMaps(); War.hull();
        const d = bdef(b);
        G.fx.push({ type: 'shine', x: s.base.x + b.x + d.w / 2, y: s.base.y + b.y + d.h / 2, w: d.w, h: d.h, ht: d.ht, life: 0.9, max: 0.9 });
        sfx('place', { x: s.base.x + b.x, y: s.base.y + b.y });
        log(b.type === 'armor' ? `防护罩升到 ${b.lvl} 级，基地耐久上限 ${maxBaseHP()}。` : `${d.name}升到 ${b.lvl} 级。`, 'good'); UI.refreshSide(true);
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
      case 'part2': enterPart2(); break;         // 从第一部的结算卡进入第二部；第二部里的「重新开始」
      case 'doTransfer': S2.transfer(); break;
      case 'signal': UI2.showSignal(); break;
      // 在当前小岛上重新开始（结局画面的按钮）
      case 'newgame':
        if (!G.island) { UI.showTitle(); break; }
        if (el.dataset.confirm === '1' || confirm(`重新开始会覆盖「${G.island}」现在的存档，确定吗？`)) { newGame(); save(true); UI.afterStart(); UI.startIntro(); }
        break;
      case 'restartAsk': if (G.island) UI.showRestart(); break;
      case 'techGo': UI.showTech(arg); break;
      case 'titleView': UI.showTitle(arg); break;
      case 'zoom': UI.setZoom(arg); break;
      case 'quit': UI.showQuit(); break;
      case 'rank': UI.showRank(arg); break;
      case 'closeModal': UI.closeModal(); break;
      case 'createIsland': UI.createIsland(); break;
      case 'login': {
        const err = Saves.login($('#isl-name').value, $('#isl-pw').value);
        if (err) { UI.titleErr(err); if (!Saves.why) { $('#isl-pw').value = ''; $('#isl-pw').focus(); } break; }   // 存档打不开时密码留着，好接着点「导出存档」
        UI.enterIsland();
        break;
      }
      case 'exportSave': UI.exportSave(arg === 'title'); break;
      case 'importDo': {
        if (!UI._imp) { UI.titleErr('先选择一个存档文件'); break; }
        const name = $('#isl-new').value, pw = $('#isl-newpw').value, err = Saves.importAs(UI._imp, name, pw) || Saves.login(name, pw);
        if (err) { UI.titleErr(err); break; }
        UI._imp = null;
        UI.enterIsland();
        break;
      }
      case 'logout': save(true); Saves.logout(); newGame(); UI.afterStart(); UI.showTitle(); break;
      case 'introDone': UI.closeModal(); break;
      case 'replayCut': UI.closeModal(); Cut.play('fall', { onDone: UI.showVictory }); break;
      case 'replayEnd': UI.closeModal(); Cut.play('jump', { onDone: UI2.showEnding }); break;   // 第二部的结局动画
      case 'replayMem': { const r = D.RELICS[arg]; if (r && r.mem) { UI.closeModal(); Cut.play(r.mem); } break; }   // 重看一段记忆回放
      case 'autoShip': { const sh = s.fleet.find(x => x.id === +arg); if (sh) { sh.order = null; UI.refreshSide(true); } break; }
      case 'toggleLeft': $('#left').classList.toggle('collapsed'); UI._leftT = performance.now(); break;
      case 'center': R.cam.offX = R.cam.offY = 0; break;
      case 'deselect': G.selected = null; UI.refreshSide(true); break;
    }
  },
  // 登录 / 导入成功之后进到小岛里
  enterIsland() {
    UI.inTitle = false; UI.closeModal(); UI.afterStart(); log(`欢迎回到「${G.island}」，舰长。`, 'story');
    if (G.s.launched) { $('#hud').classList.add('hidden'); UI.showVictory(); } // 已经通关的小岛：直接回到结算卡
  },
  // 把小岛的存档下载成一个文件。标题画面里要先输对密码（和登录一个规矩）
  exportSave(fromTitle) {
    let name = G.island;
    if (fromTitle) {
      name = Saves.find($('#isl-name').value);
      if (!name) return;
      if (Saves.idx[name].pw !== Saves.hash(name, $('#isl-pw').value || '')) { UI.titleErr('先输入这座小岛的密码，再导出'); return; }
    } else if (!name) { toast('还没有登录小岛，没有可以导出的存档'); return; }
    else if (!G.s.over) save(true);   // 先把眼下的进度存进去
    const text = Saves.exportText(name);
    if (!text) { if (fromTitle) UI.titleErr('这座小岛还没有存档'); else toast('没有可以导出的存档'); return; }
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.href = url; a.download = `海洋崛起_${name.replace(/[\\/:*?"<>|]/g, '_')}_第${Saves.idx[name].day || 1}天.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    if (fromTitle) UI.titleErr(''); else toast('存档已导出，换电脑或换浏览器时在标题画面「导入存档」');
  },
  // 选好了要导入的文件：读一遍，把名字填进表单
  async importRead(file) {
    UI._imp = null;
    const info = $('#imp-info');
    if (!file) return;
    if (file.size > 8e6) { UI.titleErr('文件太大了，不像是存档'); return; }
    const x = Saves.readExport(await file.text());
    if (!info || !document.contains(info)) return;   // 读的时候界面已经切走
    if (x.err) { info.textContent = ''; UI.titleErr(x.err); return; }
    UI._imp = x; UI.titleErr('');
    let nm = x.name || '导入的小岛';
    for (let i = 2; Saves.find(nm) && i < 99; i++) nm = [...(x.name || '导入的小岛')].slice(0, Saves.NAME_MAX - String(i).length).join('') + i;   // 本机已经有同名的：另起一个名字，不覆盖
    $('#isl-new').value = nm;
    info.textContent = `「${x.name}」 · ${x.part === 2 ? '第二部 · ' : ''}第 ${x.day} 天 · ${x.pop} 人${nm !== x.name && x.name ? '（本机已有同名小岛，改名导入）' : ''}`;
    $('#isl-newpw').focus();
  },
  // ------------------------------------------------------------ 界面收放（这台设备上记住）
  pref: (() => { try { return Object.assign({ side: false, pin: false, events: true }, JSON.parse(localStorage.getItem('ocean_rise_ui') || '{}')); } catch (e) { return { side: false, pin: false, events: true }; } })(),
  savePref() { try { localStorage.setItem('ocean_rise_ui', JSON.stringify(UI.pref)); } catch (e) { /* 忽略 */ } },
  // 建造面板：没钉住、没在放建筑、鼠标也不在上面，过 15 秒自己收起来。刚开局还没建工作台时一直开着
  tidy(now) {
    const el = $('#left');
    if (UI.pref.pin || el.classList.contains('collapsed')) return;
    if (!now && (G.mode === 'build' || !countB('workbench') || el.matches(':hover'))) { UI._leftT = performance.now(); return; }
    if (now || performance.now() - (UI._leftT || 0) > 15000) el.classList.add('collapsed');
  },
  // 底栏按钮：用得上了才出现。快捷键一直有效
  can(n) {
    const s = G.s;
    if (P2()) return n !== 'autoHaul' || s.hero.hook > 0;
    switch (n) {
      case 'autoAtk': return !!s.tech.drill || s.base.buildings.some(b => D.BUILD[b.type].weapon);
      case 'expand': return s.res.floats >= 1 || s.res.wfloats >= 1 || !!s.seen.floats || !!s.seen.wfloats || tileCount() > 4;
      case 'edit': return s.base.buildings.length > 0;
      case 'tech': return s.rp >= 1 || s.base.buildings.some(b => b.type === 'workbench');
      case 'pop': return popTotal() > 1 || s.base.buildings.some(b => D.BUILD[b.type].workers);
      case 'fleet': return s.fleet.length > 0 || !!s.tech.shipyard;
      case 'rotate': return tileCount() >= 8;
      case 'stop': return !!s.base.nav || !!s.tech.sailing || s.base.buildings.some(b => D.BUILD[b.type].thrust);
    }
    return true;
  },
  // 刚出现的按钮亮几秒
  fresh(n) {
    const A = UI._acts || (UI._acts = {}), t = performance.now();
    if (A[n] === undefined) A[n] = UI._actsInit ? -1e9 : t;
    return t - A[n] < 8000 ? ' fresh' : '';
  },
  afterStart() {
    Ease.reset(); UI._acts = {}; UI._actsInit = true; UI._leftT = performance.now();
    $('#left').classList.toggle('pinned', UI.pref.pin); $('#left').classList.toggle('collapsed', !UI.pref.pin && countB('workbench') > 0);
    $('#hud').classList.remove('hidden');
    G.launchT = 0; G.fx = []; G.particles = []; G.selected = null; G.mode = null; G.rates = {}; G.rateSnap = null;
    if (!D.CATS.some(c => c.id === UI.cat)) UI.cat = D.CATS[0].id;
    R.reset();
    if (window.innerWidth < 900) $('#left').classList.add('collapsed');
    R.cam.x = baseCenter().x; R.cam.y = baseCenter().y; R.cam.offX = R.cam.offY = 0;
    $('#logbox').innerHTML = '';
    for (const l of G.s.log.slice(-6)) UI.pushLog(l.msg, l.type);
    UI.renderBuild(true); UI.renderActions(); UI.refreshSide(true); UI.renderTop(true); UI.renderZoom();
    UI._actsInit = false;
  },

  // ------------------------------------------------------------ 顶栏
  renderTop(force) {
    const s = G.s;
    R.drawMinimap($('#minimap'));
    if (UI.down && !force) return;
    const order = D.T.order;
    let html = '';
    const pc = popTotal(), hs = housing();
    html += chip(D.T.popIcon, `${pc}/${hs}`, D.T.popTip, pc > hs ? 'bad' : '');
    html += chip(D.T.hpIcon, Math.round(s.health), `${D.T.hpName}${G.thirst ? D.T.thirst : ''}${G.hunger ? D.T.hunger : ''}`, s.health < 40 ? 'bad' : (G.thirst || G.hunger) ? 'warn' : '');
    if (D.FOODS.length) html += chip('🍽️', fmt(foodTotal()), `食物合计（每人每分钟消耗 ${D.PER_CAPITA.food}）`, G.hunger ? 'bad' : '');
    html += chip('🔬', fmt(s.rp), `科研点 · ${fmt(G.rates.rp || 0)}/分`, '', G.rates.rp);
    if (P2()) html += UI2.sigChip();
    const groupEnd = D.T.groupEnd;
    html += '<i class="sep"></i>';
    for (const r of order) {
      if (groupEnd[r]) html += '<i class="sep"></i>';
      if (!s.seen[r]) continue;
      const v = s.res[r], c = capC(r), rate = G.rates[r] || 0;
      const full = v >= c - 0.01;
      html += chip(D.RES[r].icon, fmt(v), `${D.RES[r].name}：${fmt(v)} / ${fmt(c)}　${rate >= 0 ? '+' : ''}${fmt(rate)}/分`, full ? 'full' : (r === 'water' && G.thirst) || (r === 'power' && G.hunger && P2()) ? 'bad' : '', rate);
    }
    if (force || html !== UI._top) {
      $('#res').innerHTML = UA.html(html); UI._top = html;
      UI.tipRefresh();
      const h = Math.max(60, $('#res').offsetHeight + 16);
      if (h !== UI._topH) { UI._topH = h; document.documentElement.style.setProperty('--top', h + 'px'); }
    }
    const W = UA.wx(s.world.weather);
    const night = daylight(s.t) < 0.35;
    const sp = [0, 1, 2, 4, 8].map(v => `<button class="spd ${s.speed === v ? 'on' : ''}" data-act="speed" data-arg="${v}">${v === 0 ? '⏸' : v + '×'}</button>`).join('');
    let era = D.ERAS[0][1], eraT = D.ERAS[0][0];
    for (const [t, n] of D.ERAS) if (s.tech[t]) { era = n; eraT = t; }
    const nt = Object.keys(s.tech).length, tt = Object.keys(D.TECH).length;
    const clk = `<div class="day">第 ${dayOf(s.t)} 天 <b>${clockStr(s.t)}</b> ${night ? '🌙' : ''}</div><div class="wx">${G.island ? `<span class="isl" title="当前小岛">${escHtml(G.island)}</span> · ` : ''}${P2() ? SEC().name + ' · ' : ''}${W}${P2() ? '' : ` · 风力 ${s.world.wind.toFixed(1)}`} · <span data-tip="现在的班次：${D.SHIFTS[Sim.shiftNow()].hours}。建筑只在自己开的班次里工作">${D.SHIFTS[Sim.shiftNow()].name}</span></div>
      <div class="era" data-act="tech" title="打开科技树">${UA.eraIco(eraT) || '◈'} ${era}<span>科技 ${nt}/${tt}</span><div class="bar"><i style="width:${nt / tt * 100}%"></i></div></div><div class="spds">${sp}</div>`;
    if (force || clk !== UI._clk) { $('#clock').innerHTML = UA.html(clk); UI._clk = clk; }
  },

  // ------------------------------------------------------------ 建造栏
  renderBuild(force) {
    if (!G.s || (UI.down && !force)) return;
    let tabs = '';
    for (const c of D.CATS) tabs += `<button class="tab ${UI.cat === c.id ? 'on' : ''}" data-act="cat" data-arg="${c.id}">${UA.on ? UA.ico(UA.cat(c.id)) : ''}${c.name}</button>`;
    let list = '';
    for (const id in D.BUILD) {
      const d = D.BUILD[id];
      if (d.cat !== UI.cat || d.hidden) continue;
      const ok = techOk(d.tech);
      const afford = canPay(d.cost);
      list += `<div class="bitem ${ok ? '' : 'locked'} ${afford ? '' : 'poor'} ${G.buildType === id && G.mode === 'build' ? 'on' : ''}" data-act="pickBuild" data-arg="${id}">
        <div class="bi">${UA.on && (!d.sp || UA.sp) ? UA.bld(id, d.sp) : d.icon}</div><div class="bn">${d.name}<small>${d.w}×${d.h}</small></div>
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
    $('#build-info').innerHTML = UA.html(`<b>${d.name}</b> <span class="dim">占地 ${d.w * d.h}${needSteel(d) ? '，要建在钢制浮力块上' : ''}${d.workers ? ` · ${D.T.worker} ${d.workers}/班` : ''} · 建造 ${gameDur(buildTime(id))}</span><br>${d.desc}${io ? '<br><span class="io">' + io + '</span>' : ''}`);
  },

  // ------------------------------------------------------------ 底部动作栏
  renderActions() {
    const s = G.s;
    const m = G.mode;
    const canLaunch = P2() ? s.tech.transfer : s.tech.skycarrier;
    const ai = (n, e) => (UA.on ? UA.ico(UA.action(n), 'big') : e);
    $('#actions').innerHTML = `
      <button data-act="fish" title="快捷键 F">${UA.on && UA.p2() ? ai('ice', D.T.gatherIcon) : D.T.gatherAi ? ai(D.T.gatherAi, D.T.gatherIcon) : D.T.gatherIcon} ${D.T.gatherBtn}<small>${(D.TOOLS[s.hero.tool] || {}).name || ''}</small></button>
      ${P2() ? '' : `<button class="${Ease.mode()[0] ? 'on' : ''}" data-act="autoHaul" data-tip="点一下换一种：关 → 自动收集（够不着东西时钓鱼）→ 自动钓鱼（快捷键 C）。战斗时停下；你自己点的优先">${UA.on ? '<span class="glyph">⟲</span>' : '⟲'} 自动<small>${Ease.mode()[1]}</small></button>`}
      ${P2() || !UI.can('autoAtk') ? '' : `<button class="${War.atk()[0] ? 'on' : ''}${UI.fresh('autoAtk')}" data-act="autoAtk" data-tip="点一下换一种：关 → 海盗 → 所有能进攻的（守军、商船、商队浮台、难民船也打）。进到 6 格内、估计有把握才打；正在修船或伤得重不打（快捷键 Z）">${UA.on ? '<span class="glyph">⚔</span>' : '⚔'} 自动攻击<small>${War.atk()[1]}</small></button>`}
      ${P2() && UI.can('autoHaul') ? `<button class="${s.hero.auto ? 'on' : ''}${UI.fresh('autoHaul')}" data-act="autoHaul" title="手空着就自动打捞够得着的漂浮物">${UA.on ? '<span class="glyph">⛓</span>' : '⛓️'} 自动打捞<small>${s.hero.auto ? '开着' : '关着'}</small></button>` : ''}
      ${!UI.can('expand') ? '' : `<button class="${m === 'expand' ? 'on' : ''}${UI.fresh('expand')}" data-act="expand" title="快捷键 E">${ai('expand', '🧱')} 扩建<small>${P2() ? `${D.T.tile} ×${Math.floor(s.res.floats)}` : `钢 ${Math.floor(s.res.floats)} · 木 ${Math.floor(s.res.wfloats)}`}</small></button>`}
      ${m === 'expand' && !P2() ? `<button class="on" data-act="mat" data-tip="点一下换另一种">${UA.on ? UA.ico('ico_res_' + (Raft.mat() === 's' ? 'float' : 'wfloat'), 'big') : Raft.mat() === 's' ? '🧱' : '🪵'} ${Raft.mat() === 's' ? '铺钢制' : '铺木制'}<small>${Raft.mat() === 's' ? '不会沉' : '15 天后沉'}</small></button>` : ''}
      ${!UI.can('edit') ? '' : `<button class="${m === 'movepick' || m === 'move' ? 'on' : ''}${UI.fresh('edit')}" data-act="movepick" title="快捷键 G">${UA.on ? '<span class="glyph">✥</span>' : '✥'} 搬迁<small>${m === 'move' ? '选新位置' : '免费'}</small></button>
      <button class="${m === 'demolish' ? 'on' : ''}" data-act="demolish" title="快捷键 X">${ai('demolish', '🔨')} 拆除<small>返还 50%</small></button>`}
      ${!UI.can('tech') ? '' : `<button class="${UI.fresh('tech')}" data-act="tech" title="快捷键 T">${ai('tech', '🧬')} 科技树<small>科研点 ${fmt(s.rp)}</small></button>`}
      ${!UI.can('pop') ? '' : `<button class="${UI.fresh('pop')}" data-act="pop" title="快捷键 P">${ai('crew', '👥')} ${D.T.popBtn}<small>${popTotal()} ${D.T.popUnit}</small></button>`}
      ${P2() || !UI.can('fleet') ? '' : `<button class="${UI.fresh('fleet')}" data-act="fleet" title="快捷键 V">${ai('fleet', '⛵')} 船队<small>${s.fleet.length} 艘</small></button>`}
      ${!UI.can('rotate') ? '' : `<button class="${UI.fresh('rotate')}" data-act="rotate" title="整座基地顺时针转 90°（快捷键 Q）；按住 Shift 逆时针">${UA.on ? '<span class="glyph">⟳</span>' : '⟳'} 转向<small>转 90°</small></button>`}
      ${!UI.can('stop') ? '' : `<button class="${UI.fresh('stop')}" data-act="stop">${D.T.stopIcon} ${D.T.stopBtn}<small>${s.base.nav ? D.T.moving : D.T.drifting}</small></button>`}
      ${canLaunch ? `<button class="launch" data-act="launch">${ai('launch', '🚀')} ${P2() ? (SEC().final ? '跃迁' : '转移') : '升空'}</button>` : ''}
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
    $('#side').innerHTML = UA.html(html); $('#side').classList.toggle('mini', !UI.pref.side && html.startsWith('<div class="mini'));
    if (Math.random() < 0.5 || force) UI.renderActions();
  },
  sideHTML() {
    const s = G.s, sel = G.selected;
    if (sel && sel.kind === 'building') {
      const b = G.bmap.get(sel.id);
      if (b) return UI.buildingHTML(b) + Ease.nextBtn(b);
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
    const hint = `<div class="hint">${P2() ? UI2.hint() : UI.hint()}</div>`;
    const jam = Ease.jamHTML(UI.pref.side ? 6 : 2), goals = P2() ? '' : Goals.html(UI.pref.side ? 9 : 3);
    if (!UI.pref.side) {   // 没选中东西时只留一小条：耐久、航速，加上最要紧的卡点（没有卡点就给提示）
      return `<div class="mini-row" data-act="sideOpen" data-tip="展开基地概况"><b>${D.T.baseTitle}</b><span class="${hp < mhp * 0.5 ? 'no' : ''}">❤️ ${Math.round(hp)}/${mhp}</span>${sp > 0 ? `<span>${sp.toFixed(2)} 格/秒</span>` : ''}<i>▾</i></div>${jam}${UI.siteHTML()}${P2() ? '' : UI.clueHTML()}${goals}${!jam && !goals || !countB('workbench') || tileCount() < 8 ? hint : ''}`;
    }
    return `<h3>${D.T.baseTitle}<button class="x" data-act="sideOpen" data-tip="收起">▴</button></h3>
      <div class="kv"><span>${D.T.tile}</span><b>${tileCount()} 块（库存 ${P2() ? Math.floor(s.res.floats) : `钢 ${Math.floor(s.res.floats)}、木 ${Math.floor(s.res.wfloats)}`}）</b></div>
      <div class="kv"><span>耐久</span><b>${Math.round(hp)} / ${mhp}</b></div>
      ${bar(hp / mhp, '#7dff6a')}${P2() ? '' : UI.fixHTML()}${War.quiet() && !s.battle ? `<div class="kv" data-tip="刚打完一仗，海盗暂时不会找上门，正好修船。自己去打不受限制"><span>海面平静</span><b class="ok">还有 ${gameDur(s.base.calm - s.t)}</b></div>` : ''}
      <div class="kv" data-tip="${P2() ? '' : `航速 = 推力 ÷ 基地重量，最快 6 格/秒。基地重量 ${Sim.weight().toFixed(1)} = 6 + 浮力块 ${tileCount()} × 0.6；再铺 10 块，航速变成 ${Sim.speed(10).toFixed(2)}`}"><span>推力 / 航速</span><b>${thr.toFixed(1)} / ${sp.toFixed(2)} 格/秒${thr > 0 && Sim.stall() ? ` <span class="no">缺${Sim.stall()}</span>` : ''}</b></div>
      <div class="kv"><span>航行距离</span><b>${Math.round(s.world.dist)} 格</b></div>
      <div class="kv"><span>${D.T.danger}</span><b>Lv ${World.levelAt(baseCenter().x, baseCenter().y)}</b></div>
      <div class="kv"><span>火力</span><b>约 ${fmt(Combat.dps())} /秒</b></div>${!P2() && War.ammo().length ? `<div class="kv"><span>弹药</span><b>${War.ammoStr()}</b></div>` : ''}
      <div class="kv"><span>${D.T.idle}</span><b>${G.idleWorkers || 0}</b></div>
      <hr>
      ${jam}${UI.siteHTML()}${P2() ? '' : UI.clueHTML()}${goals}${hint}`;
  },
  hint() {
    const s = G.s;
    const lost = UI.pref.side ? 0 : Path.blocked();   // 展开时卡点列表里已经有了
    if (lost) return `🚧 有 <b>${lost}</b> 座建筑没有通路，已经停工。每座建筑至少要有一边挨着连成片的空浮力块：用「搬迁」把它挪到路边，或者扩建出新的空地。`;
    if (!countB('workbench')) return '💡 打捞木材和废料，在「求生」分类里建造<b>工作台</b>——它会慢慢产出科研点。';
    if (!countB('rain')) return '💡 淡水很宝贵。建造<b>集雨器</b>，下雨时就能收集淡水。';
    if (s.hero.tool === 'stick') return '💡 选中工作台，制作<b>鱼叉</b>提高捕鱼成功率。';
    if (!countB('shelter') && !s.pop.worker) return '💡 建造<b>简易棚屋</b>，才能收留海上的求救者。';
    if (tileCount() < 8) return '💡 在工作台制作<b>木制浮力块</b>，再点「扩建」把平台变大。';
    if (!s.tech.sailing) return '💡 打开<b>科技树</b>研究「航海术」，建造风帆，主动驶向远方的岛屿。';
    if (!s.tech.coal1) return '💡 登上岛屿收集资源。研究「高压火电」，开启工业时代。';
    if (!countB('pp1') && !countB('pp2')) return '💡 煤矿岛和油桶能提供煤。建造<b>高压火电厂</b>获得电力。';
    if (!s.tech.shipyard) return '💡 研究「冶金学」「造船工业」，建造造船厂生产<b>采矿船</b>，从海底获取煤和铁矿石。';
    if (!countB('rnd')) return '💡 研发中心能大幅加快科研。大学能培养学者与科学家。';
    if (!countB('univ') && !countB('univ2')) return '💡 研究「现代教育」，建造<b>大学</b>。学者和科学家是科研的主力，光靠研发中心很慢。';
    return '💡 目标：点亮科技树尽头的「空天母舰」，让基地腾空而起，飞向太空！';
  },
  buildingHTML(b) {
    const s = G.s, d = ldef(b);
    let h = `<h3>${UA.on && (!d.sp || UA.sp) ? UA.bld(b.type, d.sp) : d.icon} ${d.name}<button class="x" data-act="deselect">✕</button></h3><p class="desc">${d.desc}</p>`;
    if (b.build > 0) h += `<div class="kv"><span>🔨 施工中</span><b>${Math.round((1 - b.build / b.bt) * 100)}% · 还要 ${gameDur(b.build)}</b></div>${bar(1 - b.build / b.bt, '#ffd23f')}
      <p class="dim">建好之前不提供产出、容量和住房${b.nopath ? '；没有通路时也不会施工' : ''}。现在拆除会全额退回材料。</p>`;
    if (d.workers) {
      const n = b.shifts || 1, c = b.crew || [0, 0, 0], now = Sim.shiftNow();
      h += `<div class="kv"><span>到岗${D.T.worker}（${D.SHIFTS[now].name}）</span><b class="${b.resting ? 'dim' : b.staff < d.workers ? 'no' : ''}">${b.resting ? '休息中' : (b.staff || 0) + ' / ' + d.workers}</b></div>
        <div class="shifts">${D.SHIFTS.map((sh, i) => `<span class="${i >= n ? 'off' : c[i] >= d.workers ? 'ok' : 'short'}${i === now ? ' now' : ''}" data-tip="${sh.name} ${sh.hours}${i >= n ? '：没开这一班' : `：排了 ${c[i]} 人，需要 ${d.workers} 人`}"><i>${sh.name}</i><b>${i >= n ? '—' : c[i] + '/' + d.workers}</b></span>`).join('')}</div>
        ${d.seats ? '<p class="dim">大学不分班，教职工只上早班，学者一直在读。</p>' : `<div class="btns shiftbtn">${[1, 2, 3].map(k => `<button class="${k === n ? 'on' : ''}" data-act="shifts" data-arg="${b.id}:${k}" data-tip="${['只在早班（8–16 点）开工', '早班和中班（8–24 点）开工，需要 2 倍工人', '全天开工，需要 3 倍工人'][k - 1]}">${['只开早班', '早 + 中', '三班全天'][k - 1]}</button>`).join('')}</div>`}`;
    }
    if (d.in || d.out || d.workers) h += `<div class="kv"><span>运转效率</span><b>${Math.round((b.eff || 0) * 100)}%</b></div>${bar(b.eff || 0, '#00f0ff')}`;
    if (d.in) h += `<div class="kv"><span>输入/分</span><b>${Object.entries(d.in).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
    if (d.out) h += `<div class="kv"><span>产出/分</span><b>${Object.entries(d.out).map(([r, n]) => `${r === 'rp' ? '🔬' : D.RES[r].icon}${n}`).join(' ')}</b></div>`;
    if (d.idle) h += `<div class="kv"><span>常驻耗电/分</span><b>⚡${d.idle.power}</b></div>`;
    if (b.nopath) h += `<p class="no">🚧 没有通路，已停工：四周要留一块空的${D.T.tile}，并且能从那里走到别的空地。把它搬到路边，或者挪开挡路的建筑。</p>`;
    if (b.unpowered) h += `<p class="no">⚡ 电力不足，停止运转！</p>`;
    else if (b.starved && d.in) h += `<p class="warn">⚠ 原料不足或仓库已满。</p>`;
    if (s.base.fix && d.workers) h += `<p class="warn">🔧 全员修船中，还要 ${gameDur(s.base.fix.t)}。修好自动开工。</p>`;
    else if (b.resting) h += `<p class="dim">💤 现在是${D.SHIFTS[Sim.shiftNow()].name}，这座建筑没开这一班，${D.T.worker}回去休息了。想多干几个小时就加开班次（每多一班要多配 ${d.workers} 名${D.T.worker}）。</p>`;
    else if (d.workers && !b.nopath && b.on && b.staff < d.workers) h += `<p class="warn">${D.T.shortStaff}</p>`;
    if (d.thrust) h += `<div class="kv"><span>推力</span><b>${d.thrust}${d.wind ? ' × 风力' : ''}</b></div>`;
    if (d.fuel) h += `<div class="kv"><span>航行燃料/分</span><b>${Object.entries(d.fuel).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
    if (d.weapon) {
      const t = Combat.turrets().find(t => t.b === b);
      const w = d.weapon;
      h += w.every ? `<div class="kv"><span>射击</span><b>${w.every} 秒一${b.type === 'drone' ? '批' : '发'}，每${b.type === 'drone' ? '批' : '发'}伤害 ${w.shot}</b></div>` : `<div class="kv"><span>伤害</span><b>${w.dmg}/秒</b></div>`;
      if (w.ammo) { const a = War.ammo().find(q => q.r === w.ammo); h += `<div class="kv"><span>${D.RES[w.ammo].name}库存</span><b class="${a.n < 1 ? 'no' : ''}">${D.RES[w.ammo].icon}${a.n} / ${cap(w.ammo)}${a.guns && a.n ? `，${a.guns} 座一起打能打 ${Math.round(a.sec)} 秒` : ''}</b></div>`; }
      if (w.power) h += `<div class="kv"><span>战斗耗电/分</span><b>⚡${w.power}</b></div>`;
      h += t && t.dry ? `<p class="no">${t.dry === 'power' ? '⚡ 没电，开不了火。' : `${D.RES[t.dry].icon} 没有${D.RES[t.dry].name}，开不了火。到兵工厂生产。`}</p>` : `<div class="kv"><span>操纵</span><b class="${t && t.manned ? '' : 'no'}">${t && t.manned ? '已配备战士' : `需 ${w.crew} 名战士`}</b></div>`;
    }
    if (d.storage) h += `<div class="kv"><span>储量</span><b>${Object.entries(d.storage).map(([c, n]) => `${D.T.capName[c] || c}+${n}`).join(' ')}</b></div>`;
    if (d.store) h += `<div class="kv"><span>储量</span><b>${Object.entries(d.store).map(([r, n]) => `${D.RES[r].icon}+${n}`).join(' ')}</b></div>`;
    if (d.housing) h += `<div class="kv"><span>住房</span><b>${d.housing} 人</b></div>`;
    if (b.type === 'armor' && !(b.build > 0)) {
      const lv = b.lvl || 1, nx = P2() ? null : nextLvl(b);
      h += `<div class="kv"><span>等级</span><b>${lv} / ${D.SHIELD_LVL.length} 级</b></div><div class="kv"><span>基地耐久</span><b class="${b.dead ? 'no' : ''}">+${shieldLvl(b).armor}${b.dead ? '（没生效）' : ''}</b></div>${P2() ? '' : `<div class="kv"><span>耗电/分</span><b>平时 ⚡${+(shieldLvl(b).power * D.SHIELD_IDLE).toFixed(1)} · 迎敌 ⚡${shieldLvl(b).power}</b></div><div class="kv"><span>现在</span><b>${b.dead ? '没生效' : G.shieldHot ? '迎敌，开足' : '待机'}</b></div>`}`;
      if (nx) h += `<div class="row"><span>升到 ${lv + 1} 级：耐久 +${nx.armor}${P2() ? '' : `，迎敌耗电 ${nx.power}/分`}${techOk(nx.tech) ? '' : `<small>🔒 ${D.TECH[nx.tech].name}</small>`}</span><button data-act="upgrade" data-arg="${b.id}">${costStr(nx.cost)}</button></div>`;
    }
    if (d.lv && !(b.build > 0)) {
      const lv = b.lvl || 1, nx = nextLvl(b), io = o => Object.entries(o).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ');
      h += `<div class="kv"><span>等级</span><b>${lv} / ${d.lv.length} 级</b></div>`;
      if (nx) h += `<div class="row"><span>升到 ${lv + 1} 级<small>${io(nx.in)} → ${io(nx.out)} /分</small></span><button data-act="upgrade" data-arg="${b.id}">${costStr(nx.cost)}</button></div>`;
    }
    // 专属功能
    if (b.type === 'workbench' || d.craft) {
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
      <p class="dim">第 ${s.world.sciNext || dayOf(s.t) + D.SCIENTIST_PERIOD_DAYS} 天结算：每 ${D.SCHOLARS_PER_SCIENTIST} 名学者里出 1 名科学家，以后每 ${D.SCIENTIST_PERIOD_DAYS} 天一次。</p>`;
    if (d.research) h += `<div class="kv"><span>当前科研速度</span><b>🔬 ${fmt(Sim.researchRate())}/分</b></div>`;
    h += `<hr><div class="btns">${d.workers || d.in || d.idle || d.thrust || d.weapon || d.autoSalvage || (b.type === 'armor' && !P2()) ? `<button data-act="toggle" data-arg="${b.id}">${b.on ? '⏸ 停工' : '▶ 开工'}</button>` : ''}<button data-act="move" data-arg="${b.id}" title="也可以直接双击建筑">✥ 搬迁</button>${d.keep ? '' : `<button class="danger" data-act="raze" data-arg="${b.id}" title="快捷键 Del">🔨 拆除</button>`}</div>`;
    return h;
  },
  queueHTML(q) {
    const s = G.s;
    const src = q === 'shipyard' ? D.SHIPYARD : D.MILITARY;
    let h = `<h4>${q === 'shipyard' ? D.T.yardTitle : D.T.armsTitle || '🎖 军工生产'}</h4>`;
    for (const it of src) {
      if (!techOk(it.tech) || (it.at && !countDone(it.at))) continue;   // at：只有建好了那座建筑才能生产
      h += `<div class="row"><span>${it.icon} ${it.name}<small>${it.time}秒 ${it.desc || ''}</small></span><button data-act="queue" data-arg="${q}:${it.id}">${queueCost(it) !== it.cost ? '第一艘 ' : ''}${costStr(queueCost(it))}</button></div>`;
    }
    const list = s.queues[q];
    if (list.length) {
      h += `<h4>队列</h4>`;
      list.forEach((it, i) => {
        const sr = src.find(x => x.id === it.id);
        h += `<div class="row"><span>${sr.icon} ${sr.name}</span><button class="mini" data-act="unqueue" data-arg="${q}:${i}">✕</button></div>${i === 0 ? bar(it.prog / it.time, '#ffd23f') + (it.full ? '<p class="no">做好了，弹药放不下。打掉一些，或者加建军火库。</p>' : '') : ''}`;
      });
    }
    return h;
  },
  entityHTML(e) {
    if (P2()) return UI2.entityHTML(e);
    const s = G.s;
    const inR = World.inRange(e);
    const dist = Math.max(0, distToBase(e.x, e.y) - (e.kind === 'debris' ? 0 : e.r));
    let h = `<h3>${UI.entIcon(e)} ${e.name}<button class="x" data-act="deselect">✕</button></h3>`;
    h += `<div class="kv"><span>距离</span><b class="${inR ? 'ok' : 'no'}">${dist.toFixed(1)} 格 ${inR ? '（可交互）' : ''}</b></div>`;
    if (e.lvl && e.kind !== 'debris' && e.kind !== 'school') h += `<div class="kv"><span>等级</span><b>Lv ${e.lvl}</b></div>`;
    const go = inR ? '' : `<button data-act="goto" data-arg="${e.id}">🧭 驶向这里</button>`;
    if (e.kind === 'debris') {
      h += `<p class="desc">漂浮的${e.name}。用你的${['钓竿', '打捞钩', '机械臂'][s.hero.hook]}把它勾过来（${D.HOOK_RANGE[s.hero.hook]} 格内）。</p><div class="btns"><button data-act="salvage" data-arg="${e.id}">⛓️ 打捞</button>${go}</div>`;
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
      if (e.guard) h += UI.garrisonHTML(e, go);
      else if (e.sub === 'natives') {
        const n = e.data.people, q = World.giftOf(e);
        h += n > 0 ? `<p class="desc">岛上住着 ${n} 名土著。送食物请他们加入，不一定答应；武力征召，有一半的机会他们会打上门来。</p>
          <div class="btns"><button data-act="gift" data-arg="${e.id}" data-tip="被拒绝一次，下次礼物贵一半，成功率 +${Math.round(D.NATIVES.more * 100)}%。礼物不退">🎁 赠礼征召（🍽️${q.cost} · 成功率 ${Math.round(q.p * 100)}%）</button><button class="danger" data-act="force" data-arg="${e.id}" data-tip="要有 ${Math.ceil(n / 3)} 名战士（含你自己）。动起手来：耐久 ${n * D.NATIVES.hp}、伤害 ${(n * D.NATIVES.atk).toFixed(1)}/秒">⚔ 武力征召</button>${go}</div>` : '<p class="dim">土著已全部离开了这座岛。</p>';
      }
      if (e.data.site && !e.guard) {
        const R = D.RELICS[e.data.site];
        h += e.data.studied ? '<p class="dim">这里已经搜过了。</p>' : `<p class="desc">${R.site.at}的残骸立在岛中间，守军已经打掉了。派一队工人上去，绕着它搜一圈。科学家越多，破译出来的知识越多。</p>
          <div class="btns"><button data-act="land" data-arg="${e.id}" ${e.data.busy ? 'disabled' : ''}>${e.data.busy ? '⏳ 搜索中…' : `📜 上岛搜索（${R.icon} ${R.name}，约 🔬${World.studyRP(e)}）`}</button>${go}</div>`;
      }
    } else if (e.kind === 'hulk') {
      const H = D.HULK[e.sub], v = Math.hypot(e.vx, e.vy), my = Sim.speed(), on = s.haul && s.haul.eid === e.id, near = Hulk.near(e);
      h += `<p class="desc">${H.desc}。它不会自己漂过来，要追上去拴缆绳。</p>
        <div class="kv"><span>上面有</span><b>${Object.entries(e.data.loot).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>
        <div class="kv"><span>漂向</span><b>${World.bearing(e.vx, e.vy)}，${v.toFixed(2)} 格/秒</b></div><div class="kv"><span>我们最快</span><b class="${my > v * 1.15 ? 'ok' : 'no'}">${my.toFixed(2)} 格/秒${my > v * 1.15 ? '，追得上' : '，追不上，加推进器'}</b></div>
        ${on ? `<p class="ok">正在搬东西……</p>${bar(1 - s.haul.t / s.haul.max, '#ffd23f')}` : `<div class="btns"><button data-act="rope" data-arg="${e.id}" ${near ? '' : 'disabled'}>⚓ 拴缆绳、搬东西${near ? '' : `（追到 ${D.HULK_RULE.reach} 格内）`}</button><button data-act="goto" data-arg="${e.id}">🧭 追上去</button></div>`}`;
    } else if (e.kind === 'ship' || e.kind === 'base') {
      if (!e.maxhp) Combat.arm(e);
      if (e.sub !== 'ruin') h += `<div class="kv"><span>战力</span><b>耐久 ${Math.round(e.hp)} · 伤害 ${e.atk.toFixed(1)}/秒</b></div><div class="kv"><span>我方</span><b>约 ${fmt(Combat.dps())}/秒 · 耐久 ${Math.round(s.base.hp)}</b></div>${War.ammo().length ? `<div class="kv"><span>弹药</span><b>${War.ammoStr()}</b></div>` : ''}${e.defeated ? '' : War.odds(War.band(e))}`;
      if (e.kind === 'base') h += `<div class="kv"><span>浮力块</span><b>${e.data.tiles} 块</b></div>`;
      if (e.data.offers) {
        h += `<h4>🤝 交易</h4>`;
        e.data.offers.forEach((o, i) => {
          const give = Object.entries(o.give).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ');
          h += `<div class="row"><span>获得 <b>${give}</b> <small>剩余 ${o.left} 次</small></span>${o.left > 0 ? `<button data-act="trade" data-arg="${e.id}:${i}">付 ${costStr(o.want)}</button>` : '<i class="dim">售罄</i>'}</div>`;
        });
      }
      if (e.sub === 'refugee') h += `<p class="desc">船上挤满了逃难的人（${e.data.people} 人）。</p><div class="btns"><button data-act="rescue" data-arg="${e.id}">⚓ 接纳难民</button></div>`;
      if (e.sub === 'ruin') {
        h += `<p class="desc">无人的废弃平台，可以拖回拼接到你的基地上。</p>${e.data.scrap > 0 ? `<p class="warn">${Math.ceil(e.data.scrap)} 秒后自动拆解。</p>` : ''}<div class="btns">${e.data.loot ? `<button data-act="scavenge" data-arg="${e.id}">🔦 搜刮</button>` : ''}<button data-act="annex" data-arg="${e.id}">🧩 拼接</button><button data-act="dismantle" data-arg="${e.id}">🔨 拆解</button>${e.data.scrap > 0 ? `<button data-act="keepWreck" data-arg="${e.id}">先留着</button>` : ''}</div>`;
      } else {
        h += `<div class="btns">${e.hostile ? `<button data-act="tribute" data-arg="${e.id}">💰 保护费（${costStr({ fish: 5 * e.lvl, scrap: 5 * e.lvl })}）</button>` : ''}
          <button class="danger" data-act="attack" data-arg="${e.id}">⚔ ${e.hostile ? '进攻' : '抢夺'}</button>${go}</div>`;
        if (e.kind === 'base') h += `<p class="dim">击败后可将它拼接到你的基地上。</p>`;
      }
    }
    return h;
  },
  // 有守军的岛：战力、我方战力、进攻
  garrisonHTML(e, go) {
    const s = G.s, R = e.data.site && D.RELICS[e.data.site];
    return `<p class="desc">${R ? `${R.site.at}的残骸立在岛中间，「${R.name}」就藏在里面。一伙武装占着这座岛，不会追出来，不打掉他们就上不去。` : '他们拿起了武器，不会再和你谈了。打赢了，大半人会跟你走。'}</p>
      <div class="kv"><span>守军</span><b>耐久 ${Math.round(e.hp)} / ${e.maxhp} · 伤害 ${e.atk.toFixed(1)}/秒</b></div>
      <div class="kv"><span>我方</span><b>约 ${fmt(Combat.dps())}/秒 · 耐久 ${Math.round(s.base.hp)}</b></div>${War.ammo().length ? `<div class="kv"><span>弹药</span><b>${War.ammoStr()}</b></div>` : ''}
      ${War.odds([e])}
      <div class="btns"><button class="danger" data-act="attack" data-arg="${e.id}">⚔ 进攻</button>${go}</div><p class="dim">撤下来以后守军会慢慢补员。</p>`;
  },
  // 修船：按钮，或者修到哪了
  fixHTML() {
    const B = G.s.base;
    if (B.fix) return `<div class="kv"><span>🔧 全员修船中</span><b>还要 ${gameDur(B.fix.t)}</b></div>${bar(1 - B.fix.t / B.fix.max, '#ffd23f')}`;
    if (!War.canFix()) return '';
    return `<div class="btns"><button data-act="fix" data-tip="所有工人都去修船，要用工人的设施全部停工，修好之前停不下来。帆和发动机照常，可以边走边修">🔧 修船（约 ${gameDur(War.fixTime())}，全员投入）</button></div>`;
  },
  // 还没去看的线索
  clueHTML() {
    const l = Clue.active().slice(0, UI.pref.side ? 4 : 2);
    return l.length ? `<div class="goals">${l.map(e => { const w = Clue.where(e); return `<button class="goal" data-act="goclue" data-arg="${e.id}" data-tip="有人说起过它。点一下把航向定过去"><b>${UI.entIcon(e)} ${e.kind === 'school' ? '鱼群' : e.kind === 'island' ? D.ISLANDS[e.sub].name : e.name}</b><small>${w.dir}边 ${w.d} 格</small></button>`; }).join('')}</div>` : '';
  },
  // 救起人的时候：场景图（sc/zhou/rescue/，名单在 D.CLUE.art）加上他带来的消息
  showClue(e, txt, n, boat) {
    const l = D.CLUE.art[boat ? 'boat' : 'one'], img = UA.on && l.length ? `sc/zhou/rescue/${pick(l)}` : '';
    UI.modal(`<div class="clue">${img ? `<img src="${img}" alt="">` : `<div class="cart">${UA.on ? UA.avatar('hero') : '🧭'}${Array.from({ length: Math.min(3, n) }, () => UA.on ? UA.avatar('worker') : '👷').join('')}</div>`}
      <small>${boat ? `${n} 名难民上了船` : n > 1 ? `救起了 ${n} 个人` : '救起了一个人'}</small><p class="say">${txt}</p>
      <div class="btns"><button data-act="goclue" data-arg="${e.id}">🧭 驶向那里</button><button data-act="close">记下了</button></div></div>`, 'cluecard', 'clue');
  },
  // 下一件科技文献在哪：前置科技齐了就一直挂着；展开侧栏时总能看到
  siteHTML() {
    const n = World.nextSite();
    if (!n) return '';
    const R = D.RELICS[n.id], want = D.TECH[R.tech].pre.every(p => G.s.tech[p]);
    if (!want && !UI.pref.side) return '';
    return `<div class="goals"><button class="goal${want ? ' proj' : ''}" data-act="gosite" data-arg="${n.id}" data-tip="${escHtml(`研究「${D.TECH[R.tech].name}」要先找到它\n遗迹岛·${R.site.at}，守军 Lv${R.site.lvl}（耐久 ${R.site.hp}，伤害 ${R.site.atk}/秒）\n点一下把航向定过去`)}"><b>${R.icon} ${R.name}</b><small>${n.dir}边 ${Math.round(n.d)} 格 · ${n.q.clr ? '守军已打掉' : '有守军 Lv' + R.site.lvl}</small></button></div>`;
  },
  entIcon(e) {
    if (P2() && UA.on && UA.sp && UA.entity(e)) return UA.entity(e);
    if (P2()) return { debris: '🛰️', survivor: '📡', school: '🧊', island: (D.ISLANDS[e.sub] || {}).icon || '🛸', ship: { hunter: '◆', hive: '⬢', depot: '🏪' }[e.sub] || '◇' }[e.kind] || '❔';
    if (UA.on) {
      const n = { survivor: 'distress', school: 'school', island: 'island' }[e.kind] || (e.kind === 'ship' || e.kind === 'base' ? { pirate: 'pirate', trader: 'trader', refugee: 'refugee', ruin: 'ruin' }[e.sub] : null);
      if (n) return UA.ico('ico_entity_' + n);
    }
    if (e.kind === 'hulk') return D.HULK[e.sub].icon;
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
    if (UI.modalKey === 'annex' && UI._annex && !P2()) War.keep(World.get(UI._annex));   // 关掉卡片 = 先留着，不再自动拆
    if (UI.modalKey === 'intro') UI.inTitle = false;
    $('#modal').className = 'modal hidden'; UI.modalKey = null;
    $('#modal').style.backgroundImage = '';
  },
  // 开场：有成片就播成片（播完、跳过都直接开始游戏）；成片播不了，还是下面那几行字
  startIntro() {
    if (!Cut.videoOk('opening')) { UI.showIntro(); return; }
    UI.closeModal(); UI.inTitle = true;
    Cut.play('opening', { onDone: () => { if (Cut.sawVideo) UI.inTitle = false; else UI.showIntro(); } });
  },
  showIntro() {
    UI.inTitle = true;
    const lines = ['海浪声。咸涩的风。', '你睁开眼，发现自己躺在一座漂泊的小平台上。', '你不记得自己是谁，也不记得这是哪里。', '身边只有一瓶淡水，和一把钓竿。', '远处的海面上，漂着旧世界的残骸……'];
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
    else if (UI.modalKey === 'proj') UI.showProj(UI._proj, true);
    else if (UI.modalKey === 'signal') UI2.showSignal(true);
  },
  // 一项科技解锁的东西：[{ html, tip }]。建筑用缩略图，其余（制作、造船、军工、渔具、采矿船型号）用小标签
  techUnlocks(id) {
    const out = [];
    for (const k in D.BUILD) {
      const d = D.BUILD[k];
      if ((d.tech || Object.keys(D.TECH)[0]) !== id) continue;   // 不需要科技的建筑算在第一项科技名下
      out.push({ html: UA.on && (!d.sp || UA.sp) ? UA.bld(k, d.sp) : `<span class="tu">${d.icon}</span>`, tip: `${d.name}：${d.desc}` });
    }
    const tag = (name, tip) => out.push({ html: `<span class="tu">${name}</span>`, tip });
    for (const c of D.CRAFT) if (c.tech === id) tag(c.name, `${D.T.craftAt} · ${c.name}：${c.desc}`);
    for (const c of D.SHIPYARD) if (c.tech === id) tag(c.name, `${D.T.yard} · ${c.name}：${c.desc || ''}`);
    for (const c of D.MILITARY) if (c.tech === id) tag(c.name, `${D.T.arms || '兵工厂'} · ${c.name}`);
    for (const c of D.FISH_GEAR) if (c.tech === id) tag(c.name, `捕鱼船升级 · ${c.name}（${c.rate}/分）`);
    for (const c of D.MINE_LVL) if (c.tech === id) tag(c.name.split(' ')[0], `采矿船升级 · ${c.name}`);
    return out;
  },
  showTech(focus) {
    const s = G.s;
    const keep = UI.modalKey === 'tech' && $('.techwrap') ? [$('.techwrap').scrollLeft, $('.techwrap').scrollTop] : null; // 研究完重画时留在原地
    const cols = {};
    for (const id in D.TECH) { const t = D.TECH[id]; (cols[t.col] = cols[t.col] || []).push(id); }
    const pos = {};
    const CW = 214, RH = 124, NW = 184, NH = 108, TOP = 44, MID = NH / 2;
    let maxRows = 0, maxCol = 0;
    for (const c in cols) { cols[c].forEach((id, i) => pos[id] = { x: 20 + c * CW, y: TOP + i * RH }); maxRows = Math.max(maxRows, cols[c].length); maxCol = Math.max(maxCol, +c); }
    const W = 40 + (maxCol + 1) * CW, H = TOP + 20 + maxRows * RH;
    // 顶上的时代标尺：每个时代从它的标志科技那一列开始
    let eras = '';
    D.ERAS.forEach(([tid, name], i) => {
      const c0 = D.TECH[tid].col, c1 = i + 1 < D.ERAS.length ? D.TECH[D.ERAS[i + 1][0]].col : maxCol + 1;
      const cur = s.tech[tid] && !(i + 1 < D.ERAS.length && s.tech[D.ERAS[i + 1][0]]);
      eras += `<div class="tera${s.tech[tid] ? ' in' : ''}${cur ? ' cur' : ''}" style="left:${14 + c0 * CW}px;width:${(c1 - c0) * CW - 8}px">${UA.eraIco(tid)}${name}</div>`;
    });
    let svg = '';
    for (const id in D.TECH) for (const p of D.TECH[id].pre) {
      const a = pos[p], b = pos[id];
      const st = s.tech[id] ? 'done' : s.tech[p] ? 'open' : 'shut';
      svg += `<path class="tl ${st}" data-a="${p}" data-b="${id}" d="M${a.x + NW} ${a.y + MID} C ${a.x + NW + 18} ${a.y + MID}, ${b.x - 18} ${b.y + MID}, ${b.x} ${b.y + MID}"/>`;
    }
    let nodes = '';
    const avail = [];
    for (const id in D.TECH) {
      const t = D.TECH[id], p = pos[id], miss = techMissing(id);
      const st = s.tech[id] ? 'done' : techAvailable(id) ? 'avail' : 'locked';
      if (st === 'avail') avail.push(id);
      const relicOnly = st === 'locked' && !miss.pre.length && miss.need;
      const un = UI.techUnlocks(id).map(u => `<span data-tip="${escHtml(u.tip)}">${u.html}</span>`).join('');
      let foot;
      if (st === 'done') foot = '<div class="tc ok">✔ 已掌握</div>';
      else if (s.projects && s.projects[id]) foot = `<button class="tc" data-act="proj" data-arg="${id}">⚙ 继续工程</button><small class="tw">${Proj.brief(id)}</small>`;
      else if (st === 'avail') {
        const lack = t.cost - s.rp, rate = Sim.researchRate();
        foot = `<button class="tc ${lack > 0 ? 'poor' : ''}" data-act="research" data-arg="${id}">🔬 ${fmt(t.cost)} ${Proj.def(id) ? '开工' : '研究'}</button>${lack > 0 ? `<small class="tw">还差 ${fmt(lack)}${rate > 0 ? `，约 ${Math.ceil(lack / rate)} 分钟` : ''}</small>` : ''}`;
      } else {
        const need = [];
        if (miss.pre.length) need.push('还需：' + miss.pre.map(q => D.TECH[q].name).join('、'));
        if (miss.need) need.push(`${D.RELICS[miss.need].icon} 要先找到「${D.RELICS[miss.need].name}」`);
        foot = `<div class="tneed">${need.join('<br>')}</div><div class="tc">🔒 🔬${fmt(t.cost)}</div>`;
      }
      const tip = `${t.name}（🔬 ${fmt(t.cost)}）\n解锁：${t.desc}${Proj.def(id) ? '\n分段工程：付完科研点后还要交材料、稳定供电、顶住袭击' : ''}${t.need ? `\n需要遗物：${D.RELICS[t.need].name}（${s.relics[t.need] ? '已找到' : D.T.relicHow2}）` : ''}`;
      nodes += `<div class="tnode ${st}${relicOnly ? ' relic' : ''}" data-id="${id}" style="left:${p.x}px;top:${p.y}px">
        <div class="tn" data-tip="${escHtml(tip)}">${UA.techIco(id)}${t.name}${t.need ? `<i class="trel${s.relics[t.need] ? ' got' : ''}">${D.RELICS[t.need].icon}</i>` : ''}</div>
        <div class="tun">${un}</div>${foot}</div>`;
    }
    const relics = Object.entries(D.RELICS).map(([id, r]) => `<span class="${s.relics[id] ? 'got' : ''}" data-tip="${escHtml(`${r.name}${s.relics[id] ? '（已找到）' : '（还没找到）'}\n解开科技「${D.TECH[r.tech].name}」\n${s.relics[id] ? r.story.replace(/<br>/g, ' ') : D.T.relicHow}`)}">${r.icon}</span>`).join('');
    const quick = avail.length ? avail.map(id => `<button class="tq${s.rp >= D.TECH[id].cost ? ' can' : ''}" data-act="techGo" data-arg="${id}">${D.TECH[id].name} <small>🔬${fmt(D.TECH[id].cost)}</small></button>`).join('') : '<span class="dim">暂时没有可研究的科技——看看哪些还缺前置科技或遗物。</span>';
    UI.modal(`<h2>🧬 科技树 <span class="dim">科研点 🔬 ${fmt(s.rp)} · ${fmt(Sim.researchRate())}/分</span></h2>
      <div class="techbar"><div class="tquick"><b>可研究 ${avail.length} 项</b>${quick}</div>
        <div class="trelics" data-tip="${D.T.relicBar}">遗物 ${relics}</div></div>
      <div class="tlegend"><span class="lg done">已掌握</span><span class="lg avail">可以研究</span><span class="lg locked">还缺前置科技</span><span class="lg relic">只差一件遗物</span><i>鼠标移到科技上：高亮它的来龙去脉；移到小图上：看解锁的内容</i></div>
      <div class="techwrap"><div class="techcanvas" style="width:${W}px;height:${H}px"><div class="teras">${eras}</div><svg width="${W}" height="${H}">${svg}</svg>${nodes}</div></div>`, 'wide', 'tech');
    // 定位：重画时留在原地；否则滚到要看的那一项（默认第一个可研究的）
    const wrap = $('.techwrap'), go = focus || avail[0];
    if (keep && !focus) { wrap.scrollLeft = keep[0]; wrap.scrollTop = keep[1]; }
    else if (go && pos[go]) { wrap.scrollLeft = Math.max(0, pos[go].x - 120); wrap.scrollTop = Math.max(0, pos[go].y - 140); }
    if (focus) { const el = wrap.querySelector(`.tnode[data-id="${focus}"]`); if (el) { el.classList.add('flash'); } }
    // 鼠标移到某项科技上：高亮它的所有前置和后续，其余变暗
    const canvas = $('.techcanvas');
    const chain = id => {
      const set = new Set([id]), up = [id], down = [id];
      while (up.length) for (const p of D.TECH[up.pop()].pre) if (!set.has(p)) { set.add(p); up.push(p); }
      while (down.length) { const c = down.pop(); for (const k in D.TECH) if (D.TECH[k].pre.includes(c) && !set.has(k)) { set.add(k); down.push(k); } }
      return set;
    };
    let cur = null;
    const light = id => {
      if (id === cur) return;
      cur = id;
      canvas.classList.toggle('focus', !!id);
      const set = id ? chain(id) : null;
      canvas.querySelectorAll('.tnode').forEach(n => n.classList.toggle('hl', !!set && set.has(n.dataset.id)));
      canvas.querySelectorAll('.tl').forEach(l => l.classList.toggle('hl', !!set && set.has(l.dataset.a) && set.has(l.dataset.b)));
    };
    canvas.addEventListener('mouseover', e => { const n = e.target.closest('.tnode'); light(n ? n.dataset.id : null); });
    canvas.addEventListener('mouseleave', () => light(null));
  },
  showPop(refresh) {
    if (P2()) return UI2.showPop(refresh);
    const s = G.s;
    const p = s.pop;
    const seats = Sim.universitySeats();
    const hasBarracks = s.base.buildings.some(b => D.BUILD[b.type].trainer);
    let needWorkers = 0;
    for (const b of s.base.buildings) if (b.on && !b.nopath) needWorkers += (D.BUILD[b.type].workers || 0) * (D.BUILD[b.type].seats ? 1 : b.shifts || 1);
    needWorkers += s.fleet.filter(x => x.type === 'fish').length * 2;
    const nextSci = s.world.sciNext || dayOf(s.t) + D.SCIENTIST_PERIOD_DAYS;
    const html = `<h2>👥 人员管理</h2>
      <div class="popgrid">
        <div class="pcard"><div class="pi">${UA.on ? UA.avatar('hero') : '🧭'}</div><b>你</b><small>失忆的舰长<br>可操纵一座武器</small></div>
        ${Object.entries(D.PEOPLE).map(([k, v]) => `<div class="pcard" style="--c:${v.color}"><div class="pi">${UA.on ? UA.avatar(k) : v.icon}</div><b>${p[k]}</b><small>${v.name}</small></div>`).join('')}
      </div>
      <div class="kv"><span>住房</span><b>${popTotal()} / ${housing()}</b></div>
      <div class="kv"><span>工人需求（建筑各班 + 船员）</span><b class="${needWorkers > p.worker ? 'no' : ''}">${needWorkers} / ${p.worker}</b></div>
      <div class="kv"><span>现在的班次</span><b>${D.SHIFTS[Sim.shiftNow()].name}（${D.SHIFTS[Sim.shiftNow()].hours}）</b></div>
      <p class="dim">每名工人每天只上一班（8 小时），下班回住处休息。建筑默认只开早班；在建筑面板里加开中班、夜班，就要多配一倍、两倍的工人。</p>
      ${Ease.shiftBtns()}
      <div class="kv"><span>每分钟消耗</span><b>💧${(popTotal() * D.PER_CAPITA.water).toFixed(1)} 🍽️${(popTotal() * D.PER_CAPITA.food).toFixed(1)}</b></div>
      <div class="kv"><span>健康度</span><b>${Math.round(s.health)}%</b></div>${bar(s.health / 100, s.health > 50 ? '#7dff6a' : '#ff3b6b')}
      <h4>💂 兵营训练（工人 → 战士）</h4>
      ${hasBarracks ? `<div class="kv"><span>待训练</span><b>${s.train.soldier}</b></div>${bar(s.train.prog, '#ff5470')}
      <div class="btns"><button data-act="train" data-arg="1">+1</button><button data-act="train" data-arg="5">+5</button><button data-act="train" data-arg="10">+10</button><button data-act="train" data-arg="-100">清空</button><button data-act="disband" data-arg="1">战士退役 -1</button></div>` : '<p class="dim">需要建造兵营（科技：军事训练）。</p>'}
      <h4>🎓 大学（工人 → 学者 → 科学家）</h4>
      ${seats ? `<div class="kv"><span>学者 / 席位</span><b>${p.scholar} / ${seats}</b></div>
      <div class="btns"><button data-act="enroll" data-arg="1">入学 +1</button><button data-act="enroll" data-arg="10">+10</button><button data-act="enroll" data-arg="-1">退学 -1</button></div>
      <p class="dim">每 3 游戏天，每 25 名学者中产生 1 名科学家；学者不足 25 人不能产生科学家。学者每人每分钟科研 +0.8（要有研发中心开工）。下次结算：第 ${nextSci} 天。</p>` : '<p class="dim">需要建造大学（科技：现代教育）。</p>'}
      <p class="dim">人员来源：救援海上求救者、击败敌人获得俘虏、登岛征召土著。所有人最初都是工人。</p>`;
    if (refresh && UI.modalKey !== 'pop') return;
    UI.modal(html, '', 'pop');
  },
  showFleet(refresh) {
    if (P2()) { if (!refresh) toast('第二部暂时没有船队'); return; }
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
    if (P2()) return UI2.showTransfer(refresh);
    const s = G.s, L = D.LAUNCH;
    const checks = [
      ['反重力引擎', countDone('agrav'), L.agrav],
      ['空天母舰舰桥', countDone('bridge'), L.bridge],
      ['储存电力', Math.floor(s.res.power), L.power],
      ['浮力块', tileCount(), L.tiles],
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
  // 捡到遗物时的小故事
  showRelic(id, rp, where, seen) {
    const R = D.RELICS[id], t = D.TECH[R.tech], miss = techMissing(R.tech);
    sfx('relic');
    // 第二部：每件遗物带一段记忆回放，先播完再出这张卡
    if (R.mem && !seen && Cut.SEQ[R.mem]) { UI.closeModal(); Cut.play(R.mem, { onDone: () => UI.showRelic(id, rp, where, true) }); return; }
    UI.modal(`<div class="relic"><div class="ri">${R.icon}</div><small>在${escHtml(where)}发现${R.frag ? ` · 真相碎片「${R.frag}」` : ''}</small><h2>${R.name}</h2>
      <p class="desc">${R.story}</p>
      <div class="kv"><span>科研点</span><b class="ok">+${rp}</b></div>
      <div class="kv"><span>解开的科技</span><b>${t.name}</b></div>
      <p class="dim">${miss.pre.length ? `研究「${t.name}」还需要先掌握：${miss.pre.map(p => D.TECH[p].name).join('、')}。` : `现在可以去科技树研究「${t.name}」了。`}</p>
      <div class="btns"><button data-act="tech">打开科技树</button>${R.mem ? `<button data-act="replayMem" data-arg="${id}">重看回放</button>` : ''}<button data-act="closeModal">收好</button></div></div>`, 'reliccard', 'relic');
  },
  // 打垮了海盗浮城：拼接、拆解还是先留着。D.FOE.wreck 秒不选就自动拆
  annexTime(e) {
    const t = UI.modalKey === 'annex' && UI._annex === e.id && $('#annex-t'), n = Math.ceil(e.data.scrap);
    if (t && t.textContent !== String(n)) t.textContent = n;
  },
  annexGone(e) { if (UI.modalKey === 'annex' && UI._annex === e.id) { UI._annex = 0; UI.closeModal(); } UI.refreshSide(true); },
  showAnnex(e) {
    UI._annex = e.id;
    UI.modal(`<h2>🧩 ${e.name}</h2><p class="desc">敌方基地已被击溃。你可以把它的 ${e.data.tiles} 个浮力块拼接到自己的基地上，或者拆解成材料。（需在 6 格内）</p>${e.data.scrap > 0 ? `<p class="warn"><b id="annex-t">${Math.ceil(e.data.scrap)}</b> 秒不选就自动拆解。</p>` : ''}
      <div class="btns"><button data-act="annex" data-arg="${e.id}">🧩 拼接到基地</button><button data-act="dismantle" data-arg="${e.id}">🔨 拆解</button><button data-act="close">先留着</button></div>`, '', 'annex');
  },
  showHelp() {
    if (P2()) return UI2.showHelp();
    const fxRow = R !== PX ? '<b>只在 PixiJS 模式下可用</b>' : FX.err ? '<b>这台设备上用不了</b>'
      : `<input type="checkbox" ${FX.live ? 'checked' : ''} onchange="FX.set(this.checked)">`;
    UI.modal(`<h2>❓ 航海手册</h2>
      <div class="help">
      <p><b>目标：</b>从一座漂流的小平台起步，打捞、捕鱼、作战、开采、生产，获取足够电力，升级科技，最终把基地改造成腾空而起的<b>空天母舰</b>飞向太空。这是三部曲的第一部；升空之后的故事是第二部「群星余烬」（制作中）。</p>
      <p><b>时间：</b>游戏 1 天 = 现实 24 分钟。所有「/分」都指现实分钟。可用右上角调速。</p>
      <h4>操作</h4>
      <ul>
        <li><b>左键</b>：点击漂浮物打捞 / 选择建筑、船只、海岛等</li>
        <li><b>连续打捞</b>：忙着的时候接着点会排队（青色圈，再点一下取消）；按住漂浮物<b>拖过一串</b>，一次全排上。想省手就造<b>打捞网</b>，它会自己捞</li>
        <li><b>大型漂浮物</b>（货轮残骸、粮仓、油驳……）东西很多，但会一直往远处漂：选中它点「追上去」，开得比它快，追到 3 格内拴上缆绳</li>
        <li><b>B</b>：收起 / 展开建造栏（不用时会自己收起，点 📌 钉住）；右侧小条会告诉你<b>现在卡在哪</b>，点一下跳过去</li>
        <li><b>右键海面</b>：设定航向（需要风帆或发动机），基地会自己绕开海岛和浮台；航线是青色的，变成橙色说明水路堵住了，只能开到最近的地方。<b>WASD</b>：手动驾驶，碰到岸会顺着滑过去</li>
        <li><b>拖动</b>：平移视角；<b>滚轮</b>：缩放；<b>空格</b>：回到基地</li>
        <li>底栏「自动」或按 <b>C</b>：让主角<b>自动收集</b>（手空着就捞够得着的漂浮物，够不着东西时钓鱼）或<b>自动钓鱼</b>，再点一次关掉。战斗时停下，你自己点的优先</li>
        <li><b>F</b> 捕鱼 · <b>E</b> 扩建 · <b>G</b> 搬迁 · <b>X</b> 拆除 · <b>T</b> 科技树 · <b>P</b> 人员 · <b>V</b> 船队 · <b>L</b> 排行榜</li>
        <li><b>ESC</b> 取消当前操作；没有操作时弹出「退出到首页」，确认后保存并回到首页；那里也可以<b>重新开始</b>这座小岛</li>
        <li>雷达左边的 <b>1× / 2× / 4×</b> 放大镜切换画面大小（1× 最小），滚轮可以在这之间连续缩放</li>
        <li>放置建筑时按 <b>R</b> 旋转 90°</li>
        <li><b>双击建筑</b>或按 <b>G</b> 搬迁：再点新位置放下（免费，可旋转，不影响生产进度）</li>
        <li>底部「转向」或按 <b>Q</b>：整座基地顺时针转 90°（<b>Shift+Q</b> 逆时针）；转完会撞上海岛或其他浮台时转不了</li>
        <li>漂浮物、船只碰到基地会被挡在外面；基地也开不进海岛和其他浮台</li>
        <li>选中建筑后按 <b>Del</b> 直接拆除（返还一半材料）</li>
        <li>拆除模式下点击<b>空的浮力块</b>可以把它收回库存，再用"扩建"铺到别处</li>
        <li>选中<b>捕鱼船</b>后右键海面/鱼群：亲自指挥它去捕鱼</li>
        <li>点击右上角雷达可以直接设定航向</li>
      </ul>
      <h4>生存</h4>
      <ul><li>每人每分钟消耗 💧0.3 淡水和 🍽️0.3 食物。缺水缺粮会降低健康度，健康归零时有人死去。</li>
      <li>下雨时集雨器收集淡水；有电后可建海水淡化厂，能升到三级。</li></ul>
      <h4>人员</h4>
      <ul><li>人员来自救援求救者、击败敌人俘虏、登岛征召土著，最初都是工人。人多了以后求救者会少很多。</li>
      <li>救上来的人会带来一条<b>海上的消息</b>：哪个方向、大约多远有什么。雷达上用橙色的圈或箭头做记号，留一天。</li>
      <li>兵营：工人 → 战士（操纵武器）。大学：工人 → 学者；每 3 游戏天，每 25 名学者产生 1 名科学家。</li>
      <li><b>阶段目标</b>：每个时代三个（造船时代建好研发中心后再来三个），做到了在右侧小条点一下领奖；仓库放不下时先留着。</li>
      <li><b>随机事件</b>：每隔几分钟一张二选一的卡片，不暂停游戏，60 秒不选就按不花钱的处理。</li>
      <li>最后三项科技是<b>分段工程</b>：付完科研点还要交材料、稳定供电，再顶住试车引来的海盗。</li>
      <li><b>三班制</b>：一天分早班（8–16 点）、中班（16–24 点）、夜班（0–8 点）。每名工人每天只上一班，下班走回住处休息。建筑默认只开早班；选中建筑可以加开中班、夜班，每多一班要多配一批工人。捕鱼船船员、战士、学者、科学家不轮班。</li>
      <li>研发中心的科研速度、遗迹岛获得的文明知识，都与科学家数量正相关。</li></ul>
      <h4>作战</h4>
      <ul><li>武器<b>一发一发地打</b>：炮塔用炮弹，导弹垂发单元用导弹，打光了就没有火力。弹药在<b>兵工厂</b>生产，存在<b>军火库</b>里。弓箭塔、步枪不用弹药；无人机平台、等离子炮塔有电就行。</li>
      <li>没在操炮的战士每人拿一支<b>步枪</b>就能一起打，工作台和兵工厂都能做。</li>
      <li>底栏<b>「自动攻击」</b>（快捷键 <b>Z</b>），点一下换一种：关 → <b>海盗</b> → <b>所有目标</b>（遗迹岛守军、动了手的土著、商船、商队浮台、难民船也打）。进到 6 格内、估计有把握才打；正在修船或伤得超过三成不打。每一仗照样有伤亡、用弹药。</li>
      <li>雷达上的三角是敌人：绿色有把握，黄色很悬，红色打不过；<b>点一下看战力</b>。离得近的敌人会一起上来，开打之前先看好周围、想好往哪边撤。</li>
      <li>每一仗不论输赢都有<b>伤亡</b>，敌人越强伤亡越大；打赢了能俘虏更多人。后期人口主要靠作战和土著岛。</li>
      <li>耐久<b>不会自己恢复</b>：打完要下令<b>修船</b>，所有工人都去修，要工人的设施全部停工，修好才恢复。</li>
      <li>打完一仗，海盗至少 <b>4 小时</b>不会找上门，够修好船；自己去打不受限制。</li>
      <li><b>防护罩</b>要用电：敌人靠近或开战时一级 10、二级 30、三级 100 /分，平时待机只要一成。断电 5 秒就失效。</li></ul>
      <h4>建造与通路</h4>
      <ul><li>建筑放下后要<b>施工一段时间</b>才建好（越大越久，最长一个游戏日），期间不提供产出、容量和住房；这时拆除会全额退回材料。</li>
      <li>人只能走<b>没有建筑的浮力块</b>。每座建筑至少要有一边挨着连成片的空地（通路），否则头顶出现 🚧 并停工——搬迁它，或者挪开挡路的建筑。仓库和住房的容量不受影响，防护罩不需要通路。</li>
      <li><b>木制浮力块</b>（工作台做的）铺下去 15 天后会沉，上面的设施一起沉；<b>钢制的</b>（造船厂造的）不会沉。扩建时拿着钢制的点木块，就地换掉，上面有建筑也能换。开局那 4 块不会沉。</li>
      <li>占地<b>超过 4 格</b>的建筑只能建在钢制浮力块上，造船厂除外。</li>
      <li>基地越大越慢：航速 = 推力 ÷（6 + 浮力块数 × 0.6），最快每秒 6 格。</li>
      <li>至少要留一块空的浮力块；钓鱼时你会走到通路边缘，面朝大海。</li></ul>
      <h4>遗物</h4>
      <ul><li>有几项科技要先找到旧世界的手稿才能研究（达·芬奇手稿、牛顿的《原理》……），科技树里会写明还缺哪一件。</li>
      <li>六件文献各在一座<b>遗迹岛</b>上，位置固定，别处找不到。雷达边上的紫色箭头和右侧小条会告诉你下一件在哪个方向、多远。</li>
      <li>遗迹岛有<b>武装驻守</b>，越往后的科技守得越严。他们不会追出来；打掉以后派工人上岛，绕着中间的遗迹搜一圈，就能带回文献和一些科研点。</li>
      <li><b>土著</b>不一定肯来：送礼可能被拒，武力征召可能打起来。</li>
      <li>登岛采集时探索队会划木筏上岛走一圈；研究「内燃机」后带上运输车，每次多带回一半。</li></ul>
      <h4>产业链</h4>
      <ul><li>采矿船（海底）→ 煤、铁矿石 → 炼钢厂 → 钢材 → 造船厂 → 浮力块 → 扩建基地</li>
      <li>煤 / 核燃料 → 发电厂 → 电力 → 几乎一切</li>
      <li>击败敌方浮城后可将其拼接到你的基地上，也能拆成材料；<b>10 秒</b>不选就自动拆解，想晚点再说就点「先留着」。</li></ul>
      <h4>声音</h4>
      <p class="dim">背景音乐与环境声由程序实时合成，会随昼夜、天气、战斗变化。按 <b>M</b> 或底部的 🔊 可以静音。</p>
      <div class="kv"><span>音乐</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.music * 100)}" oninput="Snd.setMusic(this.value / 100)"></div>
      <div class="kv"><span>海浪与风</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.amb * 100)}" oninput="Snd.setAmb(this.value / 100)"></div>
      <div class="kv"><span>音效</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.sfx * 100)}" oninput="Snd.setSfx(this.value / 100)" onchange="sfx('pickup')"></div>
      <h4>小岛与存档</h4>
      <p class="dim">当前小岛：<b>${escHtml(G.island || '未登录')}</b>。每 60 秒和关闭页面时自动保存到这座小岛的档位，也可点底部的保存按钮。</p>
      <p class="dim">存档只在这个浏览器里，清除浏览数据或换电脑就没有了。隔一阵子<b>导出</b>一份留底；在标题画面可以把它<b>导入</b>回来。</p>
      <div class="btns"><button data-act="logout">保存并切换小岛</button>${G.island ? '<button data-act="exportSave">⬇ 导出存档</button><button data-act="restartAsk">↺ 重新开始</button>' : ''}</div>
      <h4>画面</h4>
      <p class="dim">渲染器：${G.renderer || ''}<br>显卡：${G.gpuName || '未知'}<br>
      有显卡加速时使用 PixiJS (WebGL)；没有时自动改用 Canvas2D。地址后加 <b>?pixi</b> 或 <b>?canvas</b> 可强制指定。</p>
      <div class="kv"><span>光影特效：泛光、调色、倒影、投影、朝向受光、天气光效${FX.autoOff ? '（帧率偏低，已自动关闭）' : ''}</span>${fxRow}</div>
      <div class="kv"><span>随机事件</span><input type="checkbox" ${UI.pref.events ? 'checked' : ''} onchange="UI.pref.events = this.checked; UI.savePref()"></div>
      <div class="kv"><span>挨打时画面震动</span><input type="checkbox" ${BX.quake ? 'checked' : ''} onchange="BX.setQuake(this.checked)"></div>
      </div>`, '', 'help');
  },
  showLog() {
    UI.modal(`<h2>${D.T.logTitle}</h2><div class="loglist">${G.s.log.slice().reverse().map(l => `<div class="l ${l.type}"><span class="dim">D${dayOf(l.t)} ${clockStr(l.t)}</span> ${l.msg}</div>`).join('')}</div>`, '', 'log');
  },
  // view：'login' 登录已有小岛 | 'create' 创建新小岛。没有任何小岛时只能创建
  showTitle(view) {
    UI.inTitle = true;
    const list = Saves.list();
    if (view !== 'import' && (!list.length || (view !== 'create' && view !== 'login'))) view = list.length ? 'login' : 'create';
    const last = Saves.last();
    UI._imp = null;
    const form = view === 'import' ? `
        <label class="filebtn">选择存档文件<input id="imp-file" type="file" accept=".json,application/json" aria-label="选择存档文件"></label>
        <p class="dim impinfo" id="imp-info">选一个之前「导出存档」得到的 .json 文件。</p>
        <input id="isl-new" type="text" maxlength="${Saves.NAME_MAX}" placeholder="小岛的名字" autocomplete="off" aria-label="小岛的名字">
        <input id="isl-newpw" type="password" maxlength="3" placeholder="给它设一个登录密码（3 位）" autocomplete="off" aria-label="登录密码">
        <p class="err" id="isl-err"></p>
        <button class="big" data-act="importDo" data-primary>导入并登录</button>
        <button class="big ghost" data-act="titleView">返回</button>
        <p class="dim hint">导入会新建一座小岛，不会覆盖本机已有的存档。</p>` : view === 'login' ? `
        <select id="isl-name" aria-label="选择小岛">${list.map(i => `<option value="${escHtml(i.name)}" ${i.name === last ? 'selected' : ''}>${escHtml(i.name)}（第 ${i.day || 1} 天 · ${i.pop || 1} 人）</option>`).join('')}</select>
        <input id="isl-pw" type="password" maxlength="3" placeholder="登录密码（3 位）" autocomplete="off" aria-label="登录密码">
        <p class="err" id="isl-err"></p>
        <button class="big" data-act="login" data-primary>登录小岛</button>
        <button class="big ghost" data-act="titleView" data-arg="create">创建新小岛</button>
        <button class="big ghost" data-act="rank">排行榜</button>
        <div class="saveio"><button data-act="exportSave" data-arg="title">导出存档</button><button data-act="titleView" data-arg="import">导入存档</button></div>` : `
        <input id="isl-new" type="text" maxlength="${Saves.NAME_MAX}" placeholder="小岛的名字（不能重复）" autocomplete="off" aria-label="小岛的名字">
        <input id="isl-newpw" type="password" maxlength="3" placeholder="登录密码（3 位数字或字母）" autocomplete="off" aria-label="登录密码">
        <p class="err" id="isl-err"></p>
        <button class="big" data-act="createIsland" data-primary>创建并启航</button>
        ${list.length ? '<button class="big ghost" data-act="titleView" data-arg="login">返回登录</button><button class="big ghost" data-act="rank">排行榜</button>' : ''}
        <div class="saveio"><button data-act="titleView" data-arg="import">导入存档</button></div>
        <p class="dim hint">存档以小岛名字保存在这台设备的浏览器里，密码之后登录要用，忘了无法找回。</p>`;
    UI.modal(`<div class="title">
      ${UA.on ? '<img class="logoimg" src="sc/ui/logo.png" alt="海洋崛起 RISE FROM THE OCEAN" draggable="false">' : '<div class="logo">海洋崛起</div><div class="sub">RISE FROM THE OCEAN</div>'}
      <p class="desc">失去记忆的你，在一座漂泊的小平台上醒来……</p>
      <div class="loginform">${form}</div>
      <p class="dim">三部曲 · 第一部　|　单机 · 2.5D · 赛博朋克 × 宫崎骏</p></div>`, 'titlecard', 'title', 'art_title');
    if (view === 'import') { $('#imp-file').addEventListener('change', e => UI.importRead(e.target.files[0])); return; }
    const first = $(view === 'login' ? '#isl-pw' : '#isl-new');
    if (first) first.focus();
    if (first && view !== 'login') first.addEventListener('input', () => Cut.preload('opening'), { once: true });   // 开始起名字了：开场成片先缓冲着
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
    UI.afterStart(); UI.startIntro();
  },

  // ------------------------------------------------------------ 排行榜
  // view：'online' 在线榜（连得上游戏服务器时的默认）| 'local' 本机的小岛。
  // 没登录时显示在标题卡片里，游戏中是普通弹窗
  rankTable(rows, mine) {
    if (!rows.length) return '<p class="dim">还没有小岛上榜。</p>';
    return `<div class="rankscroll"><table class="ranktbl"><thead><tr><th>名次</th><th>小岛</th><th>通关了吗</th><th>分数</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${mine && r.name === mine ? 'me' : ''}"><td>${i + 1}</td><td class="nm">${escHtml(r.name)}</td>
        <td class="${r.cleared ? 'ok' : 'dim'}">${r.cleared ? `已通关 · 第 ${r.clearDay} 天` : '未通关'}${r.p2 ? `<br><small>第二部 · ${r.p2 > 6 ? '已跃迁' : D.SECTORS[r.p2].name}</small>` : ''}</td><td class="sc">${r.score.toLocaleString('en-US')}</td></tr>`).join('')}
      </tbody></table></div>`;
  },
  showRank(view) {
    if (G.island && !G.s.over) save(true); // 先把当前小岛的最新成绩记进去
    const online = Online.on();
    view = online && view !== 'local' ? 'online' : 'local';
    const inTitle = !G.island, seq = UI._rankSeq = (UI._rankSeq || 0) + 1;
    const formula = `分数 = 科技 ×${SCORE.tech} + 人口 ×${SCORE.pop} + 浮力块 ×${SCORE.tile} + 击败敌人 ×${SCORE.kill} + 拼接基地 ×${SCORE.annex} + 救援 ×${SCORE.rescue}；通关再加 ${SCORE.clear}，${SCORE.fastDays} 天内每提前 1 天多加 ${SCORE.fastPerDay}。每座小岛记历史最高分。`;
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
      <p class="dim">按 <b>Enter</b> 确认，按 <b>ESC</b> 继续游戏。</p>
      ${G.island ? '<hr><div class="btns"><button data-act="exportSave">⬇ 导出存档</button><button data-act="restartAsk">↺ 重新开始</button></div><p class="dim">导出的文件可以在别的电脑上导入。对现在这一局不满意，也可以在这座小岛上从头再来。</p>' : ''}`, 'quitcard', 'quit');
  },
  // 重新开始前再确认一次
  showRestart() {
    if (P2()) { // 第二部：默认只重来第二部，也可以整座小岛回到第一部
      UI.modal(`<h2>重新开始？</h2>
        <p>小岛「<b>${escHtml(G.island || '')}</b>」第二部的进度会被清空，回到在残骸带里刚醒来的时候。</p>
        <p class="dim">第一部的通关成绩、小岛的名字和登录密码都会保留。</p>
        <div class="btns"><button class="danger" data-act="part2">重新开始第二部</button><button data-act="closeModal">算了，继续游戏</button></div>
        <hr><div class="btns"><button data-act="newgame" data-confirm="1">回到第一部，从第 1 天再来</button></div>`, 'quitcard', 'restart');
      return;
    }
    UI.modal(`<h2>重新开始？</h2>
      <p>小岛「<b>${escHtml(G.island || '')}</b>」现在的进度会被清空，从第 1 天重新醒来。</p>
      <p class="dim">小岛的名字、登录密码和排行榜上的历史最高分都会保留。</p>
      <div class="btns"><button class="danger" data-act="newgame" data-confirm="1">确定重新开始</button><button data-act="closeModal">算了，继续游戏</button></div>`, 'quitcard', 'restart');
  },
  titleErr(msg) { const el = $('#isl-err'); if (el) el.textContent = msg; },
  showGameOver() {
    if (P2()) return UI2.showGameOver();
    UI.modal(`<div class="title"><div class="logo bad">漂流终结</div>
      <p class="desc">你在第 ${dayOf(G.s.t)} 天倒下了。本次得分 <b>${scoreOf(G.s).toLocaleString('en-US')}</b></p>
      <div class="btns col"><button class="big" data-act="newgame" data-confirm="1">重新开始</button></div></div>`, 'titlecard', 'over', 'art_gameover');
  },
  // 第一部的结算卡：升空后的过场动画播完时显示；登录一座已经通关的小岛时也显示
  showVictory() {
    if (P2()) return UI2.showEnding();   // 第二部的结局
    const s = G.s;
    UI.modal(`<div class="title"><div class="sub">第一部 · 完</div><div class="logo">海洋崛起</div>
      <p class="desc">第 ${s.launchDay || dayOf(s.t)} 天，曾经只有一瓶淡水和一把钓竿的小平台，化作 ${tileCount()} 块浮力块组成的空天母舰，载着 ${popTotal()} 人冲破云层。<br>
      然后，星星熄灭了。</p>
      <div class="kv"><span>救援人数</span><b>${s.stats.rescued}</b></div>
      <div class="kv"><span>击败敌人</span><b>${s.stats.kills}</b></div>
      <div class="kv"><span>拼接基地</span><b>${s.stats.annexed}</b></div>
      <div class="kv"><span>打捞次数</span><b>${s.stats.salvaged}</b></div>
      <div class="kv"><span>得分（已记入排行榜）</span><b>${scoreOf(s).toLocaleString('en-US')}</b></div>
      <p class="next"><b>第二部 · 群星余烬</b><br>只剩你和潮汐，在一颗行星的残骸里重新醒来。现在可以玩第一星区「地球残骸带」。</p>
      <div class="btns col"><button class="big" data-act="part2">进入第二部</button><button class="big ghost" data-act="replayCut">重看过场动画</button><button class="big ghost" data-act="newgame">再次启航（第一部从头再来）</button></div></div>`, 'titlecard', 'victory', 'art_victory');
  },

  // ------------------------------------------------------------ 战斗 HUD
  onBattle() { UI.renderBattle(); UI.refreshSide(true); },
  // 随机事件的小卡片。内容只在换了一件或者买不买得起变了时重画，倒计时单独走，免得点到一半按钮被换掉
  renderEvent() {
    const el = $('#event'), v = G.s && !P2() && G.s.ev, cur = v && v.cur, e = cur && Ev.get(cur.id);
    const show = !!e && !G.s.battle && !UI.inTitle && !G.s.over;
    el.classList.toggle('hidden', !show);
    if (!show) { UI._ev = ''; return; }
    const l = Ev.opts(cur), key = cur.id + l.map(o => +Ev.can(o)).join('');
    if (UI._ev !== key && !UI.down) {
      UI._ev = key;
      const cs = o => Object.entries(o.cost || {}).map(([r, n]) => `<span class="${(r === 'food' ? foodTotal() : getR(r)) >= n ? 'ok' : 'no'}">${r === 'food' ? '🍽️' : D.RES[r].icon}${fmt(n)}</span>`).join(' ');
      el.innerHTML = UA.html(`<div class="et">${e.icon} ${e.name}</div><p>${e.txt}</p><div class="eo">${l.map((o, i) => `<button data-act="ev" data-arg="${i}" ${Ev.can(o) ? '' : 'disabled'}><b>${o.txt}${o.cost ? ' · ' + cs(o) : ''}</b><small>${o.ok && !o.ok() ? o.why : o.note}${i === e.def ? ' · 不选就按这个' : ''}</small></button>`).join('')}</div><div class="ebar"><i></i></div>`);
    }
    const b = el.querySelector('.ebar i'); if (b) b.style.width = clamp(cur.left / Ev.WAIT, 0, 1) * 100 + '%';
  },
  // 后期科技的分段工程
  showProj(id, refresh) {
    const s = G.s, d = Proj.def(id), p = s.projects && s.projects[id], t = D.TECH[id];
    if (!d) return;
    if (!p) { if (UI.modalKey === 'proj') UI.showTech(id); return; }
    UI._proj = id;
    const st = i => p.step > i ? '<b class="ok">✔ 完成</b>' : p.step === i ? '<b class="warn">进行中</b>' : '<b class="dim">还没到</b>', net = G.rates.power || 0, L = Proj.level(id);
    const foe = { ship: '海盗船', base: '海盗浮城' };
    const h = `<h2>⚙ 工程 · ${t.name}</h2><p class="desc">科研点已经付清。三步做完才算掌握，解锁：${t.desc}</p>
      <h4>① 交材料</h4><div class="kv"><span>有多少交多少，可以分几次</span>${st(0)}</div>
      ${Object.entries(d.mat).map(([r, n]) => `<div class="kv"><span>${D.RES[r].icon} ${D.RES[r].name}（库存 ${fmt(s.res[r])}）</span><b>${fmt(p.got[r] || 0)} / ${fmt(n)}</b></div>${bar((p.got[r] || 0) / n, '#ffd23f')}`).join('')}
      ${p.step === 0 ? `<div class="btns"><button data-act="projGive" data-arg="${id}">交上现有的材料</button></div>` : ''}
      <h4>② 稳定供电</h4><div class="kv"><span>每分钟 ⚡${fmt(d.power)}，合计 ${d.secs} 秒</span>${st(1)}</div>${bar(p.step > 1 ? 1 : p.prog / d.secs, '#7df9ff')}
      ${p.step === 1 ? `<p class="${p.hold || p.on ? 'dim' : 'warn'}">${p.hold ? '已暂停，不用电。' : p.on ? '正在供电。' : '电不够，先停着，进度不会丢。'} 存电 ${fmt(s.res.power)} / ${fmt(cap('power'))}，净 ${net >= 0 ? '+' : ''}${fmt(net)}/分。</p><div class="btns"><button data-act="projHold" data-arg="${id}">${p.hold ? '▶ 继续供电' : '⏸ 暂停供电'}</button></div>` : ''}
      <h4>③ 顶住袭击</h4><div class="kv"><span>${d.raid.map(k => foe[k]).join(' → ')}${d.raid.length > 1 ? '，依次来' : ''}</span>${st(2)}</div>
      ${p.step === 2 ? (p.wave < 0 ? `<p class="desc">试车的动静会把海盗引来，等级 Lv${L}。现在的火力约 ${fmt(Combat.dps())}/秒，耐久 ${Math.round(s.base.hp)} / ${maxBaseHP()}。打输或撤退可以重来，前两步不用重做。</p>${Proj.guess(id)}<div class="btns"><button class="danger" data-act="projRaid" data-arg="${id}">⚠ 下令试车</button></div>` : `<p class="warn">第 ${p.wave + 1} / ${d.raid.length} 波正在过来。</p>`) : ''}`;
    if (refresh && UI.modalKey !== 'proj') return;
    UI.modal(h, '', 'proj');
  },
  renderBattle() {
    const s = G.s, el = $('#battle');
    if (!s || !s.battle) { el.classList.add('hidden'); return; }
    const e = World.get(s.battle.eid);
    if (!e) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const more = (s.battle.more || []).map(id => World.get(id)).filter(Boolean);
    el.innerHTML = UA.html(`<div class="bt">⚔ 战斗：${e.name} Lv${e.lvl}</div>
      <div class="bside"><span>敌方</span>${bar(e.hp / e.maxhp, '#ff3b6b')}<small>${Math.max(0, Math.round(e.hp))}/${e.maxhp} · ${(more.reduce((a, o) => a + o.atk, e.atk)).toFixed(1)}/秒${more.length ? `（${more.length + 1} 个敌人合计）` : ''}</small></div>
      ${more.length ? `<div class="btns foes">${more.map(o => `<button class="mini" data-act="aim" data-arg="${o.id}" data-tip="先打它">🎯 ${o.name} Lv${o.lvl} · ${Math.round(Math.max(0, o.hp) / o.maxhp * 100)}%</button>`).join('')}</div>` : ''}
      <div class="bside"><span>我方</span>${bar(s.base.hp / maxBaseHP(), '#7dff6a')}<small>${Math.max(0, Math.round(s.base.hp))}/${maxBaseHP()} · 约 ${fmt(Combat.dps())}/秒 ${P2() ? '' : War.ammoStr()}</small></div>
      <div class="btns">${e.hostile && !P2() ? `<button data-act="tribute" data-arg="${e.id}">💰 保护费</button>` : ''}<button data-act="retreat">🏳 撤退</button></div>`);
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
  return `<div class="chip ${cls || ''}" data-tip="${escHtml(title)}"><span>${icon}</span>${val}${arrow}</div>`;
}
function bar(f, c) { return `<div class="bar"><i style="width:${clamp(f, 0, 1) * 100}%;background:${c}"></i></div>`; }
let _toastT = null;
// 说「不行」的短提示：配一声低低的否定音
const TOAST_NO = /不足|不能|不了|没法|太远|需要|放不下|只能|最多|最后一|已满|满了|正忙|没有|挡|不够|至少|断成|尚未|开不动/;
function toast(msg) {
  if (TOAST_NO.test(msg)) sfx('deny');
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(_toastT); _toastT = setTimeout(() => t.classList.remove('show'), 2200);
}
