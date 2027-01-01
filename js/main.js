// 海洋崛起 —— 主循环与输入
'use strict';

// ---------------------------------------------------------------- 建造动作
// moveId：正在搬迁的建筑 id。搬迁时它自己占的格子算空位，也不检查科技、数量和造价。
function canPlace(type, x, y, rot, moveId) {
  const d = rdef(type, rot);
  if (!moveId) {
    if (!techOk(d.tech)) return false;
    if (d.unique && countB(type) > 0) return false;
    if (d.max && countB(type) >= d.max) return false;
  }
  for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) if (!cellFree(key(x + i, y + j), moveId, d)) return false;
  if (!roomLeft(type, rot, moveId)) return false;
  return moveId ? true : canPay(d.cost);
}
// 建完之后还剩不剩空的浮力块：至少要留一块给人站
function roomLeft(type, rot, moveId) {
  const d = rdef(type, rot), mb = moveId ? G.bmap.get(moveId) : null, own = mb ? bdef(mb).w * bdef(mb).h : 0;
  return tileCount() - G.occ.size + own - d.w * d.h >= 1;
}
// 放下或搬动建筑之后：没有通路的要提醒（before = 动之前没有通路的建筑数）
function pathWarn(b, before) {
  if (!D.BUILD[b.type].armor && !Path.reach(b)) toast(`这里没有通路，它没法工作：四周要留一块能走到的空${D.T.tile}`);
  else { const n = Path.blocked() - before; if (n > 0) toast(`这样摆挡住了 ${n} 座建筑的通路，它们会停工`); }
}
function needSteel(d) { return !P2() && d.w * d.h > D.WOOD.big && !d.anyTile; }
// 放不下是不是因为底下有木块
function onWood(d, x, y) { if (!needSteel(d)) return false; for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) if (isWood(G.s.base.tiles[key(x + i, y + j)])) return true; return false; }
// d：要放的建筑。占地大的只能放在钢制的地块上
function cellFree(k, moveId, d) {
  if (!G.s.base.tiles[k]) return false;
  if (d && needSteel(d) && isWood(G.s.base.tiles[k])) return false;
  const o = G.occ.get(k);
  return !o || o === moveId;
}
// ---------------------------------------------------------------- 搬迁已建成的建筑
function startMove(b) {
  if (!b) return;
  G.mode = 'move'; G.moveId = b.id; G.buildType = b.type; G.buildRot = b.rot ? 1 : 0;
  G.selected = { kind: 'building', id: b.id };
  const d = D.BUILD[b.type];
  toast(`搬迁 ${d.name}：点击新位置放下${d.w !== d.h ? '，R 键旋转' : ''}，右键/ESC 取消`);
  Input.rehover();
  UI.renderActions(); UI.refreshSide(true);
}
function moveBuilding(x, y) {
  const s = G.s, b = G.bmap.get(G.moveId);
  if (!b) { G.mode = null; G.moveId = null; return false; }
  if (!canPlace(b.type, x, y, G.buildRot, b.id)) { toast(onWood(rdef(b.type, G.buildRot), x, y) ? '这座建筑占地大，要放在钢制浮力块上' : roomLeft(b.type, G.buildRot, b.id) ? `这里放不下（需要空的${D.T.tile}）` : `至少要留一块空的${D.T.tile}给人站`); return false; }
  const d0 = D.BUILD[b.type], lost = Path.blocked();
  b.x = x; b.y = y;
  if (G.buildRot && d0.w !== d0.h) b.rot = 1; else delete b.rot;
  rebuildMaps();
  pathWarn(b, lost);
  const d = bdef(b);
  G.fx.push({ type: 'boom', x: s.base.x + x + d.w / 2, y: s.base.y + y + d.h / 2, life: 0.6, max: 0.6, soft: true });
  sfx('place', { x: s.base.x + x + d.w / 2, y: s.base.y + y + d.h / 2 });
  G.mode = null; G.moveId = null; G.buildType = null;
  UI.renderActions(); UI.refreshSide(true); UI.renderBuild(true);
  return true;
}
// 回收一块空的浮力块（放回库存，可以重新铺到别处）。不能把基地拆成两半。
function canReclaim(x, y) {
  const tiles = G.s.base.tiles, k = key(x, y);
  if (!tiles[k] || G.occ.has(k)) return false;
  const list = tileList();
  if (list.length <= 1) return false;
  const start = list[0].k === k ? list[1] : list[0];
  const seen = new Set([k, start.k]), stack = [start];
  let n = 1;
  while (stack.length) {
    const q = stack.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const kk = key(q.x + dx, q.y + dy);
      if (tiles[kk] && !seen.has(kk)) { seen.add(kk); stack.push({ x: q.x + dx, y: q.y + dy }); n++; }
    }
  }
  return n === list.length - 1;
}
function reclaimTile(x, y) {
  const s = G.s, k = key(x, y);
  if (!s.base.tiles[k]) return false;
  if (G.occ.has(k)) return false;
  if (!canReclaim(x, y)) { toast(tileCount() <= 1 ? `这是最后一块${D.T.tile}` : '拆掉这块会让基地断成两半'); return false; }
  const fresh = Raft.fresh(k), wood = !P2() && isWood(s.base.tiles[k]);   // 木块：刚铺错的原样收回，泡过水的只剩几根木头
  if (wood && !fresh) addR('wood', 3);
  else {
    const r = wood ? 'wfloats' : 'floats';
    if (s.res[r] + 1 > cap(r)) { toast(`仓库放不下更多${D.T.tile}`); return false; }
    s.res[r] += 1; s.seen[r] = true;
  }
  delete s.base.tiles[k]; if (s.base.sink) delete s.base.sink[k];
  tilesChanged();
  sfx('tile', { x: s.base.x + x, y: s.base.y + y });
  UI.renderActions();
  return true;
}
function placeBuilding(type, x, y, rot) {
  const s = G.s, d = rdef(type, rot);
  if (!canPlace(type, x, y, rot)) {
    if (d.unique && countB(type) > 0) toast(`${d.name}只能建造一座`);
    else if (d.max && countB(type) >= d.max) toast(`${d.name}最多建造 ${d.max} 座`);
    else if (!canPay(d.cost)) toast('材料不足');
    else if (!roomLeft(type, rot)) toast(`至少要留一块空的${D.T.tile}给人站，先扩建`);
    else if (onWood(d, x, y)) toast(`${d.name}占地 ${d.w * d.h} 格，要建在钢制浮力块上。用「扩建」拿钢制的点木块，可以就地换掉`);
    else toast(`这里放不下（需要空的${D.T.tile}）`);
    return false;
  }
  const lost = Path.blocked();
  pay(d.cost);
  let bt = buildTime(type);
  if (s.ev && s.ev.fast) { bt = Math.round(bt / 2); delete s.ev.fast; log(`老技师带着大家盖${d.name}，只要一半时间。`, 'info'); }   // 随机事件「难民中的技师」
  const b = { id: s.base.nextId++, type, x, y, on: true, staff: 0, eff: 0, bt, build: bt, down: true };
  if (window.Reveal && !(s.seenBuilt && s.seenBuilt[type])) Reveal.preload(type);   // 头一回建这种建筑：先把建成亮相的全景图读进来
  if (rot && d.w !== d.h) b.rot = 1;
  s.base.buildings.push(b);
  rebuildMaps();
  pathWarn(b, lost);
  G.fx.push({ type: 'boom', x: s.base.x + x + d.w / 2, y: s.base.y + y + d.h / 2, life: 0.6, max: 0.6, soft: true });
  sfx('place', { x: s.base.x + x + d.w / 2, y: s.base.y + y + d.h / 2 });
  if (d.housing && !s.flags_housing) { s.flags_housing = true; }
  if (!canPay(d.cost)) { G.mode = null; UI.renderActions(); }
  UI.renderBuild(true);
  return true;
}
function demolish(b) {
  const s = G.s, d = D.BUILD[b.type];
  if (d.keep) { toast(`${d.name}不能拆`); return; }
  const i = s.base.buildings.indexOf(b);
  if (i < 0) return;
  s.base.buildings.splice(i, 1);
  sfx('demolish', { x: s.base.x + b.x, y: s.base.y + b.y });
  const half = !(b.build > 0); // 还没建好就取消：材料全额退回
  const c = spentOn(b);
  for (const r in c) addR(r, half ? Math.floor(c[r] * 0.5) : c[r]);
  rebuildMaps();
  if (G.selected && G.selected.id === b.id) G.selected = null;
  log(half ? `拆除了${d.name}，返还一半材料。` : `取消建造${d.name}，材料全部退回。`, 'info');
  UI.refreshSide(true); UI.renderBuild(true);
}
function expandCandidates() {
  if (G._cand && G._candVer === G.tileVer) return G._cand;
  const s = G.s, set = new Set();
  for (const q of tileList()) {
    if (!q.edge) continue;
    if (q.ex) set.add(key(q.x + 1, q.y));
    if (q.bx) set.add(key(q.x - 1, q.y));
    if (q.ey) set.add(key(q.x, q.y + 1));
    if (q.by) set.add(key(q.x, q.y - 1));
  }
  G._cand = set; G._candVer = G.tileVer;
  void s;
  return set;
}
function placeTile(x, y) {
  const s = G.s, k = key(x, y), mat = P2() ? 's' : Raft.mat(), r = mat === 'w' ? 'wfloats' : 'floats';
  if (s.base.tiles[k]) return Raft.swap(x, y);   // 拿着钢制的点木块：就地换掉
  if (!expandCandidates().has(k)) return false;
  if (s.res[r] < 1) { toast(P2() ? `${D.T.tile}不足` : `${D.RES[r].name}用完了`); return false; }
  const blk = Hit.tileBlocked(x, y);
  if (blk) { toast(`这里被${blk.name}挡住了`); return false; }
  s.res[r] -= 1;
  s.base.tiles[k] = mat;
  if (mat === 'w') Raft.age(k);
  tilesChanged();
  sfx('tile', { x: s.base.x + x, y: s.base.y + y });
  Hit.eject();
  UI.renderActions();
  return true;
}
// ---------------------------------------------------------------- 主基地转向
// 整座基地绕中心转 90°（dir：1 顺时针，-1 逆时针，都是屏幕上看到的方向），瞬间完成。
// 转完会压到海岛或其他浮台就不能转；漂浮物、求救者、船只会被挤到基地外面。
function rotateBase(dir) {
  const s = G.s, base = s.base;
  if (!s || s.over || s.launched || G.launchT) return false;
  if (s.battle) { toast('战斗中不能转向'); return false; }
  const cw = !(dir < 0);
  const c = baseCenter();
  const old = { x: base.x, y: base.y, tiles: base.tiles, b: base.buildings.map(b => [b.x, b.y, b.rot]) };
  // 本地坐标的点：顺时针 (x, y) → (−y, x)，逆时针 (x, y) → (y, −x)。占 w×h 格的东西要再减去转过去之后的宽度
  const tiles = {}, sink = {};
  for (const k in base.tiles) {
    const i = k.indexOf(','), x = +k.slice(0, i), y = +k.slice(i + 1), to = cw ? key(-y - 1, x) : key(y, -x - 1);
    tiles[to] = base.tiles[k];
    if (base.sink && base.sink[k]) sink[to] = base.sink[k];   // 木块还能撑多久跟着走
  }
  old.sink = base.sink; if (base.sink) base.sink = sink;
  for (const b of base.buildings) {
    const d = bdef(b), d0 = D.BUILD[b.type], x = b.x, y = b.y;
    if (cw) { b.x = -y - d.h; b.y = x; } else { b.x = y; b.y = -x - d.w; }
    if (d0.w !== d0.h) { if (b.rot) delete b.rot; else b.rot = 1; }
  }
  base.tiles = tiles;
  tilesChanged();
  const bb = baseBounds();
  base.x = c.x - bb.cx; base.y = c.y - bb.cy; // 基地中心在海上的位置不变
  const hit = Hit.heavyHit();
  if (hit) {
    base.x = old.x; base.y = old.y; base.tiles = old.tiles; if (old.sink) base.sink = old.sink;
    base.buildings.forEach((b, i) => { b.x = old.b[i][0]; b.y = old.b[i][1]; if (old.b[i][2]) b.rot = old.b[i][2]; else delete b.rot; });
    tilesChanged();
    toast(`转不过去：会撞上${hit.name}`);
    return false;
  }
  rebuildMaps();
  // 甲板上的人跟着一起转
  const pt = (x, y) => cw ? [-y, x] : [y, -x];
  for (const w of C2.walkers) { [w.x, w.y] = pt(w.x, w.y); w.tx = w.x; w.ty = w.y; w.path = null; w.plan = null; }
  if (G.hero && G.hero.ref === base) { const H = G.hero; [H.x, H.y] = pt(H.x, H.y); H.path.length = 0; H.goal = null; }
  if (s.hero.busy) { delete s.hero.busy.spot; s.hero.busy.at = false; }
  G.mode = null; G.moveId = null; G.buildType = null;
  Hit.eject();
  G.fx.push({ type: 'boom', x: c.x, y: c.y, life: 0.8, max: 0.8, soft: true });
  sfx('turn');
  toast(`基地已${cw ? '顺' : '逆'}时针转过 90°`);
  Input.rehover();
  UI.renderActions(); UI.refreshSide(true); UI.renderBuild(true);
  return true;
}
function startLaunch() {
  const s = G.s, L = D.LAUNCH;
  if (countDone('agrav') < L.agrav || countDone('bridge') < L.bridge || s.res.power < L.power || tileCount() < L.tiles || popTotal() < L.pop) { toast('升空条件尚未满足'); return; }
  s.res.power -= L.power;
  UI.closeModal();
  log('全体就位。反重力引擎点火——空天母舰，升空！', 'story');
  Cut.preload('fall');   // 升空要 9 秒，「坠落」的成片趁这会儿先缓冲
  G.launchT = 0.001;
  $('#hud').classList.add('hidden');
  R.cam.follow = true;
}

// ---------------------------------------------------------------- 输入
const Input = {
  down: null, dragged: false, keys: {},
  init(cv) {
    cv.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      Input.down = { x: e.clientX, y: e.clientY, cx: R.cam.offX, cy: R.cam.offY };
      Input.dragged = false;
      const de = !G.mode && G.s && Input.pickEntity(e.clientX, e.clientY);   // 从够得着的漂浮物上按住拖：一路排进打捞队列，不移动镜头
      Input.haul = de && de.kind === 'debris' && World.inRange(de) ? de : null;
      Input.noFloat = false;
      if (G.mode === 'expand') Input.paint(e);
    });
    window.addEventListener('mousemove', e => {
      Input.hover(e.clientX, e.clientY);
      if (!Input.down) return;
      const dx = e.clientX - Input.down.x, dy = e.clientY - Input.down.y;
      if (G.mode === 'expand') { Input.paint(e); return; }
      if (!Input.dragged && Math.hypot(dx, dy) > 6) Input.dragged = true;
      if (Input.dragged && Input.haul) {
        Ease.add(Input.haul);
        const de = Input.pickEntity(e.clientX, e.clientY);
        if (de && de.kind === 'debris' && World.inRange(de)) { Input.haul = de; Ease.add(de); }
        return;
      }
      if (Input.dragged) {
        const k = R.cam.zoom;
        const a = -dx / (TW / 2 * k), b = -dy / (TH / 2 * k);
        R.cam.offX = Input.down.cx + (a + b) / 2;
        R.cam.offY = Input.down.cy + (b - a) / 2;
      }
    });
    window.addEventListener('mouseup', e => {
      if (e.button !== 0 || !Input.down) return;
      if (!Input.dragged && G.mode !== 'expand' && e.target === cv) Input.click(e.clientX, e.clientY);
      Input.down = null;
    });
    cv.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (G.mode) { G.mode = null; G.buildType = null; G.moveId = null; UI.renderActions(); UI.renderBuild(true); return; }
      const w = R.S2W(e.clientX, e.clientY);
      const ent = Input.pickEntity(e.clientX, e.clientY);
      // 选中捕鱼船时，右键是指挥这艘船
      const selShip = G.selected && G.selected.kind === 'ship' && G.s.fleet.find(x => x.id === G.selected.id);
      if (selShip && selShip.type === 'fish') {
        selShip.order = ent && ent.kind === 'school' ? { x: ent.x, y: ent.y } : { x: w.x, y: w.y };
        toast(ent && ent.kind === 'school' ? '捕鱼船驶向鱼群' : '捕鱼船驶向指定海域');
        UI.refreshSide(true);
        return;
      }
      G.s.base.nav = ent ? { x: ent.x, y: ent.y } : { x: w.x, y: w.y };
      if (ent && !P2() && (ent.kind === 'hulk' || ent.kind === 'ship')) G.s.base.nav.eid = ent.id;   // 会动的：追着它走
      G.s.base.steer = null;
      const why = Sim.stall();   // 开不动的话当场说清楚原因
      if (why === 'none') toast(P2() ? '基地没有能用的推进器——先研究「电解」，建造冷气推进器' : '基地没有推进装置——先研究「航海术」建造风帆');
      else if (why) toast(P2() && why === D.RES.prop.name ? '推进器没有反应质量，开不动——先建电解舱' : `推进器没有${why}，开不动`);
      UI.renderActions();
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const z = R.cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12);
      R.cam.zoom = clamp(z, UI.ZOOMS[0][1], UI.ZOOMS[UI.ZOOMS.length - 1][1]);
      UI.renderZoom();
    }, { passive: false });
    $('#minimap').addEventListener('click', e => {
      const r = e.target.getBoundingClientRect();
      if (!G.minimapToWorld) return;
      const sx = (e.clientX - r.left) * e.target.width / r.width, sy = (e.clientY - r.top) * e.target.height / r.height;
      const foe = !P2() && G.minimapPick(sx, sy);
      if (foe) { G.selected = { kind: 'entity', id: foe.id }; UI.refreshSide(true); return; }   // 点敌人的光点：看战力；面板里有「驶向这里」
      G.s.base.nav = G.minimapToWorld(sx, sy); G.s.base.steer = null;
      toast('航向已设定');
    });
    window.addEventListener('keydown', e => {
      if (Cut.on) { // 过场动画：ESC 跳过，回车 / 空格 = 点画面上的按钮，其他按键不响应
        const ck = e.key.toLowerCase();
        if (ck === 'escape') { Cut.skip(); e.preventDefault(); }
        else if (ck === 'enter' || ck === ' ') { Cut.go(); e.preventDefault(); }
        return;
      }
      if (!G.s || e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      Input.keys[k] = true;
      // ESC：先关弹窗，再取消建造/搬迁等操作；什么都没有时询问是否退出到首页
      if (k === 'escape') {
        const fixed = UI.modalKey === 'title' || UI.modalKey === 'over' || UI.modalKey === 'victory';
        if (UI.modalKey && !fixed) UI.closeModal();
        else if (!UI.modalKey && G.mode) { G.mode = null; G.moveId = null; G.buildType = null; UI.renderActions(); UI.refreshSide(true); UI.renderBuild(true); }
        else if (!UI.modalKey) UI.showQuit();
        return;
      }
      if (k === 'enter' && UI.modalKey === 'quit') { UI.act('logout'); return; }
      if (UI.modalKey === 'title' || UI.modalKey === 'over' || UI.modalKey === 'intro') return;
      if (k === ' ') { R.cam.offX = R.cam.offY = 0; e.preventDefault(); }
      if (k === 'f') World.fish();
      if (k === 'c' && !P2() && !e.ctrlKey && !e.metaKey) UI.act('autoHaul');
      if (k === 'z' && !P2() && !e.ctrlKey && !e.metaKey) UI.act('autoAtk');
      if (k === 'b') UI.act('toggleLeft');
      if (k === 'm') UI.act('mute');
      if (k === 'g') UI.act('movepick');
      if (k === 'r' && (G.mode === 'build' || G.mode === 'move')) { G.buildRot = G.buildRot ? 0 : 1; Input.rehover(); }
      if (k === 'e') UI.act('expand');
      if (k === 'q' && !UI.modalKey) rotateBase(e.shiftKey ? -1 : 1);
      if (k === 'x') UI.act('demolish');
      // Del：拆除当前选中的建筑（Mac 键盘的 Delete 报告为 Backspace）
      if ((k === 'delete' || k === 'backspace') && !UI.modalKey && G.selected && G.selected.kind === 'building') {
        const b = G.bmap.get(G.selected.id);
        if (b) { G.mode = null; G.moveId = null; G.buildType = null; demolish(b); UI.renderActions(); e.preventDefault(); }
      }
      if (k === 't') UI.modalKey === 'tech' ? UI.closeModal() : UI.showTech();
      if (k === 'p') UI.modalKey === 'pop' ? UI.closeModal() : UI.showPop();
      if (k === 'v') UI.modalKey === 'fleet' ? UI.closeModal() : UI.showFleet();
      if (k === 'h') UI.modalKey === 'help' ? UI.closeModal() : UI.showHelp();
      if (k === 'l') UI.modalKey === 'rank' ? UI.closeModal() : UI.showRank();
      Input.updateSteer();
    });
    window.addEventListener('keyup', e => { Input.keys[e.key.toLowerCase()] = false; Input.updateSteer(); });
  },
  updateSteer() {
    const K = Input.keys;
    // 屏幕方向 → 世界方向
    let sx = 0, sy = 0;
    if (K.w || K.arrowup) sy -= 1; if (K.s || K.arrowdown) sy += 1;
    if (K.a || K.arrowleft) sx -= 1; if (K.d || K.arrowright) sx += 1;
    if (!sx && !sy) { G.s.base.steer = null; return; }
    // 屏幕 (sx, sy*2) 对应世界 x = (sx + 2sy)/2 ...
    const wx = sx + sy * 2, wy = -sx + sy * 2;
    G.s.base.steer = { x: wx, y: wy };
    G.s.base.nav = null;
  },
  cellAt(sx, sy) {
    const w = R.S2W(sx, sy);
    return { x: Math.floor(w.x - G.s.base.x), y: Math.floor(w.y - G.s.base.y) };
  },
  pickEntity(sx, sy) {
    let best = null, bd = 1e9;
    const k = R.cam.zoom;
    for (const e of G.s.world.entities) {
      const p = R.P(e.x, e.y, e.kind === 'island' ? 10 : 4);
      const rr = e.kind === 'debris' ? (P2() ? 18 : Math.max(22, 15 * C2.debR(k, e.sub) * k)) : e.kind === 'school' ? e.r * TW * 0.5 * k : e.r * TW * 0.55 * k + 10;
      const d = Math.hypot((p.x - sx), (p.y - sy) * (e.kind === 'debris' ? 1 : 1.8));
      if (d < rr) {
        const pri = d / rr + (e.kind === 'island' || e.kind === 'base' ? 1 : e.kind === 'school' ? 1.5 : 0);
        if (pri < bd) { bd = pri; best = e; }
      }
    }
    return best;
  },
  pickShip(sx, sy) {
    const k = R.cam.zoom;
    for (const sh of G.s.fleet) {
      if (sh.type === 'mine') continue;
      const p = R.P(sh.x, sh.y, 4);
      if (Math.hypot(p.x - sx, p.y - sy) < 26 * k) return sh;
    }
    for (const sh of G.s.fleet) {
      if (sh.type !== 'mine') continue;
      const p = R.P(sh.x, sh.y, -3);
      if (Math.hypot(p.x - sx, p.y - sy) < 20 * k) return sh;
    }
    return null;
  },
  hover(sx, sy) {
    if (!G.s) return;
    const cell = Input.cellAt(sx, sy);
    let bx = cell.x, by = cell.y;
    Input.last = { x: sx, y: sy };
    if ((G.mode === 'build' || G.mode === 'move') && G.buildType) {
      const d = rdef(G.buildType, G.buildRot);
      const w = R.S2W(sx, sy);
      bx = Math.round(w.x - G.s.base.x - d.w / 2); by = Math.round(w.y - G.s.base.y - d.h / 2);
    }
    const bid = G.occ.get(key(cell.x, cell.y));
    const e = G.mode ? null : Input.pickEntity(sx, sy);
    G.hover = { cell: { x: bx, y: by }, b: bid, e: e ? e.id : null };
    const cur = e ? ['interact', 'pointer'] : G.mode === 'movepick' ? ['interact', 'grab'] : G.mode === 'move' ? ['build', 'grabbing'] : G.mode === 'build' ? ['build', 'copy'] : G.mode === 'demolish' ? ['demolish', 'not-allowed'] : G.mode === 'expand' ? ['expand', 'crosshair'] : ['default', 'default'];
    const cs = UA.on ? `url(sc/ui/cursors/cursor_${cur[0]}.png) 4 4, ${cur[1]}` : cur[1];
    if (Input._cur !== cs) { Input._cur = cs; R.cv.style.cursor = cs; }
  },
  rehover() { if (Input.last) Input.hover(Input.last.x, Input.last.y); },
  paint(e) {
    const c = Input.cellAt(e.clientX, e.clientY);
    if (G.s.res[P2() || Raft.mat() === 's' ? 'floats' : 'wfloats'] < 1) { if (Input.noFloat) return; Input.noFloat = true; }   // 用完了：一次拖动只提示一遍
    placeTile(c.x, c.y);
  },
  click(sx, sy) {
    const s = G.s;
    Input.hover(sx, sy); // 确保悬停格子与点击位置一致
    if (G.mode === 'build') {
      placeBuilding(G.buildType, G.hover.cell.x, G.hover.cell.y, G.buildRot);
      return;
    }
    if (G.mode === 'move') { moveBuilding(G.hover.cell.x, G.hover.cell.y); return; }
    const cell = Input.cellAt(sx, sy);
    const bid = G.occ.get(key(cell.x, cell.y));
    if (G.mode === 'movepick') {
      if (bid) startMove(G.bmap.get(bid)); else toast('点击一座已建成的建筑来搬迁它');
      return;
    }
    if (G.mode === 'demolish') {
      if (bid) demolish(G.bmap.get(bid)); else reclaimTile(cell.x, cell.y);
      return;
    }
    const e = Input.pickEntity(sx, sy);
    if (e && (!bid || e.kind === 'debris' || e.kind === 'survivor')) {
      if (e.kind === 'debris' && World.inRange(e)) { Ease.click(e); return; }
      G.selected = { kind: 'entity', id: e.id };
      UI.refreshSide(true);
      return;
    }
    const sh = Input.pickShip(sx, sy);
    if (sh) {
      if (sh.type === 'energy' && sh.charge >= D.ENERGY_SHIP.cap * 0.99 && sh.state !== 'return') World.recall(sh);
      G.selected = { kind: 'ship', id: sh.id }; UI.refreshSide(true); return;
    }
    if (bid) {
      // 双击建筑 = 直接进入搬迁；第一下照常选中
      const now = performance.now(), lp = Input.lastPick;
      if (lp && lp.id === bid && now - lp.t < 400 && Math.hypot(sx - lp.x, sy - lp.y) < 12) { Input.lastPick = null; startMove(G.bmap.get(bid)); return; }
      Input.lastPick = { id: bid, t: now, x: sx, y: sy };
      G.selected = { kind: 'building', id: bid }; UI.refreshSide(true); return;
    }
    if (s.base.tiles[key(cell.x, cell.y)]) { G.selected = null; UI.refreshSide(true); return; }
    G.selected = null; UI.refreshSide(true);
  },
};

// ---------------------------------------------------------------- 主循环
let last = performance.now(), saveT = 0;
const perf = { ema: 0.016, n: 0, bad: 0 };
function frame(now) {
  const raw = (now - last) / 1000;
  const rdt = clamp(raw, 0, 0.1);
  last = now;
  // 自适应画质：连续几秒帧率偏低时，先降一档渲染分辨率，再关掉光影特效，还不够就继续降分辨率
  if (raw < 0.5 && document.visibilityState === 'visible' && !Cut.on) { // 过场动画的帧率不算数
    perf.ema = perf.ema * 0.95 + raw * 0.05;
    if (++perf.n >= 90) {
      perf.n = 0;
      perf.bad = perf.ema > 0.036 ? perf.bad + 1 : 0;
      if (perf.bad >= 2 && (R.q > 0.55 || (FX.live && !FX.force))) {
        if (FX.live && !FX.force && R.q < 0.9) { FX.set(false, true); FX.autoOff = true; toast('帧率偏低，已自动关闭光影特效（按 H 可以在帮助里重新打开）'); console.info('[海洋崛起] 帧率偏低，已关闭光影特效'); }
        else { R.q = Math.max(0.5, R.q - 0.17); R.resize(); console.info('[海洋崛起] 帧率偏低，渲染质量降至', R.q.toFixed(2)); }
        perf.bad = 0; perf.ema = 0.02;
      }
    }
  }
  G.frame = (G.frame || 0) + 1;
  G.frameDt = rdt;
  if (G.s && !UI.inTitle) {
    const sp = G.s.speed || 0;
    G.paused = sp === 0;
    if (!G.s.over && !G.s.launched && sp > 0 && !G.launchT && !Cut.on) {   // 播过场动画（记忆回放、星区转移）时时间停住
      // 大倍速时拆分步长，保证稳定
      let t = rdt * sp;
      while (t > 0) { const st = Math.min(t, 0.1); Sim.tick(st); t -= st; }
      Ev.frame(rdt);
      War.wrecks(rdt);
    }
    if (G.s.over && UI.modalKey !== 'over') UI.showGameOver();
    if (G.launchT) {
      G.launchT += rdt;
      // 升空之后接过场动画「坠落」，播完（或跳过）再出第一部的结算卡
      if (G.launchT > 9 && !G.s.launched) { G.s.launched = true; G.s.launchDay = dayOf(G.s.t); save(true); Cut.play('fall', { onDone: UI.showVictory }); }
    }
    saveT += rdt;
    if (saveT > 60 && !G.s.over) { saveT = 0; save(true); }
  }
  // 过场动画盖住整个画面，播放期间不用再画游戏
  if (Cut.on) { try { Cut.update(rdt); } catch (err) { console.error(err); Cut.stop(); } }
  else try {
    const q = G.s ? BX.frame(rdt) : null;   // 战斗的镜头、方向箭头；挨打时画面抖一下
    if (q) { R.cam.x += q.x; R.cam.y += q.y; }
    try { R.draw(now); } finally { if (q) { R.cam.x -= q.x; R.cam.y -= q.y; } }
  } catch (err) { console.error(err); }
  Snd.update();
  requestAnimationFrame(frame);
}

// 开局之后图集才下完：收下、让渲染器把已经画好缓存的画面作废重画
function artArrived(list) {
  // 双击打开（file://）又用了 WebGL 时不能换：浏览器不允许把本地图片上传成纹理
  if ((location.protocol === 'file:' && R === PX) || A.ready || !A.adopt(list)) return;
  G.renderer = G.renderer.replace(' · 程序化画面', ' · 美术素材已加载');
  if (R.artChanged) R.artChanged();
  if (P2()) A.loadSpace();   // 已经在第二部里了：它的图集进第二部时没读成，现在补上
  console.info('[海洋崛起] 美术素材下完了，已换上');
}

window.addEventListener('load', async () => {
  if (Boot.bad.length) return;   // 有脚本没下成：index.html 里的 Boot 会自动重来，或者写明缺什么
  // 优先使用 PixiJS (WebGL)；不可用时退回 Canvas2D。地址加 ?canvas 可强制使用 Canvas2D。
  let cv = $('#game');
  // 美术素材（sc/）。加载失败时自动使用程序化画面。
  const artOk = await A.load();
  // 双击打开（file://）时，浏览器不允许把本地图片上传成 WebGL 纹理，所以带素材时只能用 Canvas2D。
  const fileArt = artOk && location.protocol === 'file:';
  // 如果 WebGL 只是由 CPU 模拟（没有显卡驱动），Canvas2D 实测更快，自动改用它；?pixi 可强制使用 PixiJS。
  const q = location.search, gi = window.PIXI ? PX.glInfo() : { ok: false, name: '' };
  const wantPixi = !fileArt && /[?&]pixi\b/.test(q) || (!fileArt && !/[?&]canvas\b/.test(q) && gi.ok && !gi.software);
  let tried = false;
  if (wantPixi) { tried = true; if (await PX.init(cv)) window.R = PX; }
  if (R !== PX) {
    if (tried) { const fresh = cv.cloneNode(false); cv.replaceWith(fresh); cv = fresh; } // WebGL 试过的画布不能再取 2D 上下文
    window.R = C2; C2.init(cv);
  }
  G.renderer = (R === PX ? 'PixiJS ' + PIXI.VERSION + ' · WebGL' : 'Canvas2D' + (gi.software ? '（未检测到显卡加速）' : fileArt ? '（双击打开时不能用 WebGL 贴图；想用 PixiJS 请运行 serve.py）' : '')) + (artOk ? ' · 美术素材已加载' : ' · 程序化画面');
  G.gpuName = gi.name;
  console.info('[海洋崛起] 渲染器：' + G.renderer + ' | 显卡：' + (gi.name || '未知'));
  UI.init();
  Input.init(cv);
  Snd.init();
  BX.init();
  // 标题画面背景：一个临时世界。登录小岛之前不读任何存档
  Saves.init();
  newGame();
  UI.afterStart();
  UI.showTitle();
  // 地址加 ?part2：不登录直接试玩第二部（不存档）；再加 &sector=2 直接从月球开始看（黑匣子算已经找到）
  if (/[?&]part2\b/.test(q)) {
    enterPart2();
    const m = /[?&]sector=(\d+)/.exec(q), n = m ? +m[1] : 1;
    if (n > 1 && D.SECTORS[n]) { for (let i = 1; i < n; i++) G.s.relics[D.SECTORS[i].relic] = true; S2.goSector(n); }
  }
  // 地址加 ?cut：直接试播过场动画（不动存档）。?cut=opening / mem1 / mem2 / transfer 试播别的几段；再加 &novideo 不播成片、看代码画的
  const cm = /[?&]cut(?:=(\w+))?(?:&|$)/.exec(q);
  if (cm) Cut.play(Cut.SEQ[cm[1]] || Cut.VIDEO[cm[1]] ? cm[1] : 'fall', cm[1] === 'transfer' ? { vars: { from: D.SECTORS[1].name, fromBg: D.SECTORS[1].bg, to: D.SECTORS[2].name, toBg: D.SECTORS[2].bg, ord: D.SECTORS[2].ord } } : undefined);
  Boot.done();
  requestAnimationFrame(frame);
  // 网络慢、开局时图集还没下完：下完了再换上
  if (!artOk && A._late) A._late.then(artArrived);
  window.addEventListener('beforeunload', () => { if (G.s && !G.s.over && UI.modalKey !== 'title') save(true); });
});
