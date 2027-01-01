// 海洋崛起 —— 减少重复操作：连续打捞、自动排班、「现在卡在哪」
//   打捞：忙着的时候再点别的漂浮物会排队；按住漂浮物拖过一串，一次全排上。第二部装了机械臂以后可以开「自动打捞」，手空着就捞够得着的
//   自动：第一部的主角可以开「自动收集」（够不着东西时就钓鱼）或「自动钓鱼」，存在 s.hero.auto：'loot' / 'fish' / 没有 = 关
//   排班：s.autoShift 打开后，早班先排满，剩下的工人按优先级补中班、夜班；玩家单独调过班次的建筑（b.shiftLock）不动
//   卡点：把停工、减产的原因归类，点一条就跳到那座建筑，再点跳下一座
'use strict';

window.Ease = {
  MAXQ: 16, q: [], wait: 0, cyc: {}, cur: null,
  reset() { Ease.q = []; Ease.wait = 0; Ease.cyc = {}; Ease.cur = null; },

  // ------------------------------------------------------------ 打捞队列
  queued(e) { return Ease.q.includes(e.id); },
  // 排进队列；手空着就直接开始
  add(e) {
    const h = G.s.hero.busy;
    if (h && h.type === 'salvage' && h.eid === e.id && !h.auto) return;
    if (Ease.queued(e)) return;
    if (!h || h.auto) { World.salvage(e); return; }
    if (Ease.q.length >= Ease.MAXQ) { toast(`最多排 ${Ease.MAXQ} 件`); return; }
    Ease.q.push(e.id);
  },
  // 点一下：没排的排上，排了的取消
  click(e) {
    const i = Ease.q.indexOf(e.id);
    if (i >= 0) { Ease.q.splice(i, 1); return; }
    if (!World.inRange(e)) { World.salvage(e); return; }   // 由它说明太远了
    Ease.add(e);
  },
  room(e) {
    const d = D.DEBRIS.find(x => x.id === e.sub);
    if (!d) return false;
    for (const r in d.loot) if (r === 'rp' || getR(r) < capC(r) - 0.5) return true;
    return false;
  },
  // 主角手空着的时候每帧调一次
  next(dt) {
    const s = G.s;
    while (Ease.q.length) {
      const e = World.get(Ease.q.shift());
      if (e && World.inRange(e)) { World.salvage(e); return; }
    }
    if (!s.hero.auto || s.battle || (P2() ? s.hero.hook < 1 : !Ease.mode()[0])) return;
    if (s.hero.auto === 'fish' && !P2()) { Ease.fish(); return; }
    if ((Ease.wait -= dt) > 0) return;
    Ease.wait = 0.5;
    let best = null, bd = 1e9;
    for (const e of s.world.entities) {
      if (e.kind !== 'debris' || !World.inRange(e) || !Ease.room(e)) continue;
      const d = distToBase(e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) World.salvage(best, true);
    else if (!P2()) Ease.fish();   // 没有够得着的：先钓鱼，钓完这一竿再看
  },
  // 自动钓一竿；食物仓库快满了就歇着
  fish() { if (getR('fish') < capC('fish') - 1) World.fish(true); },
  // 第一部：关 → 自动收集 → 自动钓鱼 → 关
  MODES: [['', '关着', '自动已关掉，主角等你点'], ['loot', '收集', '自动收集：手空着就捞够得着的漂浮物，够不着东西时钓鱼'], ['fish', '钓鱼', '自动钓鱼：手空着就一直钓，食物仓库满了就歇着']],
  mode() { return Ease.MODES.find(m => m[0] === G.s.hero.auto) || Ease.MODES[0]; },
  cycle() {
    const s = G.s, m = Ease.MODES[(Ease.MODES.indexOf(Ease.mode()) + 1) % Ease.MODES.length];
    if (m[0]) s.hero.auto = m[0]; else delete s.hero.auto;
    if (s.hero.busy && s.hero.busy.auto) s.hero.busy = null;   // 换了做法：手上自动做的那件放下
    Ease.wait = 0;
    toast(m[2]);
  },

  // ------------------------------------------------------------ 自动排班
  // 多开一班有没有用：武器、大学这类不靠工时产出的不加班；船坞没订单也不加
  useful(b) {
    const d = D.BUILD[b.type];
    if (d.seats) return false;
    if (d.queue) return !!(G.s.queues[d.queue] && G.s.queues[d.queue].length);
    return !!(d.out || d.research || d.computeBoost);
  },
  // list：按优先级排好的建筑（Sim.staff 里刚算完 staffed）；avail：扣掉船员以后的工人
  shifts(list, avail) {
    const on = list.filter(b => b.staffed);
    for (const b of on) { avail -= D.BUILD[b.type].workers; if (!b.shiftLock) b.shifts = 1; }
    for (let sh = 1; sh < 3; sh++) for (const b of on) {
      const w = D.BUILD[b.type].workers;
      if (b.shiftLock) { if (sh < (b.shifts || 1)) avail -= w; continue; }
      if (b.shifts === sh && avail >= w && Ease.useful(b)) { b.shifts = sh + 1; avail -= w; }
    }
  },
  setAuto(on) {
    const s = G.s;
    s.autoShift = !!on;
    if (on) for (const b of s.base.buildings) delete b.shiftLock;
    Sim.staff();
  },
  setAll(n) {
    const s = G.s;
    s.autoShift = false;
    for (const b of s.base.buildings) { delete b.shiftLock; if (D.BUILD[b.type].workers && !D.BUILD[b.type].seats) b.shifts = n; }
    Sim.staff();
  },
  shiftBtns() {
    const s = G.s;
    return `<div class="btns"><button class="${s.autoShift ? 'on' : ''}" data-act="autoShift">🗓 自动排班：${s.autoShift ? '开' : '关'}</button><button data-act="allShift" data-arg="1">全部只开早班</button><button data-act="allShift" data-arg="3">全部开三班</button></div>
      <p class="dim">自动排班：先排满早班，剩下的${D.T.worker}按优先级补中班、夜班，人数变了会重排。单独调过班次的建筑不动；关掉再打开就全部重排。多开班也会多耗原料和电。</p>`;
  },

  // ------------------------------------------------------------ 现在卡在哪
  // 返回 [{ key, icon, txt, fix, ids, act }]，要紧的在前
  jams() {
    const s = G.s, g = new Map(), out = [];
    const put = (key, b) => { let l = g.get(key); if (!l) g.set(key, l = []); l.push(b); };
    let more = false;
    for (const b of s.base.buildings) {
      const d = D.BUILD[b.type];
      if (b.nopath) { put('path', b); continue; }
      if (b.build > 0 || !b.on) continue;
      if (b.type === 'armor' && !P2()) { if (b.unpowered) put('shield', b); continue; }
      if (b.unpowered) put('lack:power', b);
      else if (b.jamT > 5 && b.lack) put(b.lack, b);
      if (b.staffed && b.crew && b.crew[0] < d.workers && !s.base.fix) put('crew', b);
      if (b.staffed && (b.shifts || 1) < 3 && d.workers <= (G.idleWorkers || 0) && Ease.useful(b)) more = true;
    }
    const nm = l => l.every(b => b.type === l[0].type) ? `座${D.BUILD[l[0].type].name}` : '座建筑';
    if (G.thirst) out.push({ key: 'thirst', icon: '💧', txt: `${D.RES.water.name}用光了`, fix: P2() ? '多采冰、多建冷却液来源' : '下雨时用集雨器接水，或者跟商船换', bad: 1 });
    if (G.hunger && !P2()) out.push({ key: 'hunger', icon: '🍽️', txt: '没有吃的了', fix: '按 F 捕鱼，钓上来就能吃', bad: 1 });
    const add = (key, icon, txt, fix, bad) => { const l = g.get(key); if (l) out.push({ key, icon, txt: txt(l), fix, ids: l.map(b => b.id), bad }); };
    if (!P2()) {
      const sk = Raft.soon();
      if (sk.n) out.push({ key: 'sink', icon: '🪵', txt: `${sk.n} 块木制浮力块快沉了（最快 ${sk.days < 1 ? gameDur(sk.days * D.DAY_SECONDS) : sk.days.toFixed(1) + ' 天'}后）${sk.b ? `，上面有 ${sk.b} 座建筑` : ''}`, fix: s.res.floats >= 1 ? '点这里去换成钢制的：拿着钢块点木块就行' : '到造船厂造钢制浮力块，再用「扩建」点木块换掉', act: 'sinkgo', bad: sk.days < 1 });
      if (s.base.fix) out.push({ key: 'fix', icon: '🔧', txt: `全员修船中，还要 ${gameDur(s.base.fix.t)}`, fix: '要工人的设施都停着，修好自动恢复' });
      else if (!s.battle && s.base.dmg > maxBaseHP() * 0.05) out.push({ key: 'hurt', icon: '🔧', txt: `基地受损，耐久 ${Math.round(s.base.hp)} / ${maxBaseHP()}`, fix: `点这里全员修船，约 ${gameDur(War.fixTime())}，期间设施停工${War.quiet() ? `。海盗 ${gameDur(s.base.calm - s.t)}内不会来` : ''}`, act: 'fix', bad: s.base.hp < maxBaseHP() * 0.5 });
      const dry = War.ammo().filter(q => q.n < 1);
      if (dry.length) out.push({ key: 'ammo', icon: D.RES[dry[0].r].icon, txt: `${dry.map(q => D.RES[q.r].name).join('、')}打光了`, fix: '到兵工厂排产；要先有军火库才放得下', bad: 1 });
    }
    add('shield', '🛡️', l => `${l.length} 座防护罩断电失效`, '迎敌时一级每分钟要 10 度电，二级 30，三级 100；平时只要一成', 1);
    add('path', '🚧', l => `${l.length} ${nm(l)}没有通路，停工了`, '搬到空地旁边，或者扩建出新的空地', 1);
    add('lack:power', '⚡', l => `${l.length} ${nm(l)}缺电`, '多建电源，或先停掉不急用的建筑', 1);
    add('crew', '👷', l => `${l.length} ${nm(l)}早班缺人`, `多收${D.T.worker}，或先停掉次要的建筑`);
    for (const [key, l] of g) {
      const i = key.indexOf(':'), t = key.slice(0, i), r = key.slice(i + 1);
      if (key === 'lack:power' || !D.RES[r]) continue;
      if (t === 'lack') add(key, D.RES[r].icon, () => `${l.length} ${nm(l)}缺${D.RES[r].name}`, `补充${D.RES[r].name}，不然只能干等`);
    }
    for (const [key, l] of g) {
      const r = key.slice(5);
      if (key.startsWith('full:') && D.RES[r]) add(key, D.RES[r].icon, () => `${D.RES[r].name}存满了，${l.length} ${nm(l)}停产`, '加建仓库，或者把它用掉');
    }
    if (more && !s.autoShift && !s.base.fix) out.push({ key: 'idle', icon: '💤', txt: `${G.idleWorkers} 名${D.T.worker}闲着，可以加开班次`, fix: '点这里打开自动排班', act: 'autoShift' });
    return out;
  },
  jamHTML(max) {
    const l = Ease.jams();
    if (!l.length) return '';
    return `<div class="jams">${l.slice(0, max).map(j => `<button class="jam${j.bad ? ' bad' : ''}" ${j.act ? `data-act="${j.act}"` : j.ids ? `data-act="jam" data-arg="${j.key}"` : 'data-act="none"'}><b>${j.icon} ${j.txt}</b><small>${j.fix}</small></button>`).join('')}${l.length > max ? `<button class="jam more" data-act="sideOpen">还有 ${l.length - max} 处…</button>` : ''}</div>`;
  },
  // 跳到这一类卡点的下一座建筑
  go(key) {
    const j = Ease.jams().find(x => x.key === key);
    if (!j || !j.ids) { Ease.cur = null; return; }
    const i = Ease.cyc[key] = ((Ease.cyc[key] === undefined ? -1 : Ease.cyc[key]) + 1) % j.ids.length, b = G.bmap.get(j.ids[i]);
    if (!b) return;
    const d = bdef(b), c = baseCenter();
    Ease.cur = { key, id: b.id, i, n: j.ids.length };
    G.mode = null; G.selected = { kind: 'building', id: b.id };
    R.cam.follow = true; R.cam.offX = G.s.base.x + b.x + d.w / 2 - c.x; R.cam.offY = G.s.base.y + b.y + d.h / 2 - c.y;
  },
  nextBtn(b) {
    const c = Ease.cur;
    return c && c.id === b.id && c.n > 1 ? `<div class="btns"><button data-act="jam" data-arg="${c.key}">下一处 ▸（${c.i + 1}/${c.n}）</button></div>` : '';
  },
};
