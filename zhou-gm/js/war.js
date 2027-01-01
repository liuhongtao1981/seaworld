// 海洋崛起 —— 第一部的作战：一发一发地打、弹药、编队敌人、伤亡、修船、防护罩用电
//   第二部照旧按每秒火力算（sim.js 的 Combat），这里的东西它都不用。
//
//   s.battle = { eid: 正在打的那个, more: [一起打过来的其他敌人], t, byEnemy, lv: 参战敌人等级合计, hurt: 我方挨了多少,
//                fly: [{ t: 还有几秒打到, dmg, eid }] }
//   s.base.dmg = 基地身上的伤。耐久 = 上限 − 伤：护罩断电上限就掉下来，来电再涨回去，伤还在，不会白白回血
//   s.base.fix = { t: 还要几秒, max: 一共几秒, dmg: 开工时的伤 }   全员修船
//   武器（D.BUILD[*].weapon）：every 几秒一发、shot 每发伤害、ammo 用哪种弹药；dmg = shot ÷ every，只用来排序和估算
'use strict';

window.War = {
  FLY: { bow: 0.5, rifle: 0.25, cannon: 0.8, missile: 1.7, drone: 2, plasma: 0.4 },   // 打出去多久才到
  RIFLE: { every: 1.5, shot: 1.5 },
  FAR: 16,            // 敌人离基地边上超过这么远（格）就算脱离战斗
  AMMO: ['shell', 'rocket'],

  // ------------------------------------------------------------ 敌人
  has(e) { const b = G.s.battle; return !!b && (b.eid === e.id || (!!b.more && b.more.includes(e.id))); },
  foes() { const b = G.s.battle; return b ? [b.eid, ...(b.more || [])].map(id => World.get(id)).filter(Boolean) : []; },
  near(e) { return distToBase(e.x, e.y) - e.r; },
  // 刚打完一仗的平静期：海盗不会主动找上门（试车引来的除外），自己去打不受限制。s.base.calm = 到什么时候
  quiet() { return !P2() && G.s.base.calm > G.s.t; },
  rest(b, how) {
    const B = G.s.base;
    if (!b.byEnemy && how !== 'win' && how !== 'lose' && b.hurt < maxBaseHP() * 0.05) return;   // 自己开打又马上撤的不算，免得拿来躲海盗
    B.calm = Math.max(B.calm || 0, G.s.t + D.FOE.quiet);
  },

  // ------------------------------------------------------------ 我方火力
  // 战士先去操炮（威力大的先配人），没弹药、没电的不占人；剩下的人有枪就开枪
  turrets() {
    const s = G.s, out = [];
    let crew = s.pop.soldier + 1;
    const list = s.base.buildings.filter(b => D.BUILD[b.type].weapon && b.down === false)
      .sort((a, b) => D.BUILD[b.type].weapon.dmg - D.BUILD[a.type].weapon.dmg);
    for (const b of list) {
      const w = D.BUILD[b.type].weapon, dry = w.ammo && getR(w.ammo) < 1 ? w.ammo : w.power && getR('power') < w.power / 60 ? 'power' : '';
      const manned = !dry && crew >= w.crew;
      if (manned) crew -= w.crew;
      out.push({ b, w, manned, dry });
    }
    out.rifles = Math.min(Math.floor(s.res.rifle || 0), s.pop.soldier, crew);
    return out;
  },
  dps() { const t = War.turrets(); return t.reduce((a, q) => a + (q.manned ? q.w.dmg : 0), 0) + t.rifles * War.RIFLE.shot / War.RIFLE.every; },
  // 每种弹药：还有几发、几门在用、照现在的射速还能打几秒
  ammo() {
    const t = War.turrets(), all = G.s.base.buildings;
    return War.AMMO.map(r => {
      const guns = t.filter(q => q.w.ammo === r && (q.manned || q.dry === r)), rate = guns.reduce((a, q) => a + 1 / q.w.every, 0), n = Math.floor(getR(r));
      return { r, n, guns: guns.length, has: all.some(b => (D.BUILD[b.type].weapon || {}).ammo === r), sec: rate ? n / rate : Infinity };
    }).filter(q => q.has);
  },
  // 一行字：炮弹 120（还能打 90 秒）
  ammoStr() { return War.ammo().map(q => `<span class="${q.n < 1 ? 'no' : q.sec < 30 ? 'warn' : ''}">${D.RES[q.r].icon}${q.n}${q.guns && q.n ? `（${q.sec < 600 ? Math.round(q.sec) + ' 秒' : '够用'}）` : ''}</span>`).join(' '); },

  // ------------------------------------------------------------ 胜算
  // 依次打掉这几个敌人（活着的都在还手）：要几秒、自己要挨多少。弹药打完了那部分火力就没有了
  est(foes) {
    const t = War.turrets(), q = {}, l = foes.map(e => ({ hp: e.hp, atk: e.atk }));
    let base = t.rifles * War.RIFLE.shot / War.RIFLE.every, hurt = 0, sec = 0;
    for (const g of t) if (g.manned) {
      if (!g.w.ammo) base += g.w.dmg;
      else { const a = q[g.w.ammo] || (q[g.w.ammo] = { dps: 0, rate: 0, n: getR(g.w.ammo) }); a.dps += g.w.dmg; a.rate += 1 / g.w.every; }
    }
    hurt = l.reduce((a, e) => a + e.atk, 0) * 2; sec = 2;   // 装填、飞行的那两秒也在挨打
    while (l.length && sec < 900) {
      let d = base;
      for (const r in q) if (q[r].n > 0) { d += q[r].dps; q[r].n -= q[r].rate; }
      if (d <= 0) break;
      hurt += l.reduce((a, e) => a + e.atk, 0); sec++;
      while (l.length && d > 0) { const k = Math.min(d, l[0].hp); l[0].hp -= k; d -= k; if (l[0].hp <= 0.01) l.shift(); }
    }
    const hp = G.s.base.hp;
    return { win: l.length ? Infinity : sec, hurt, f: l.length ? 9 : hurt / Math.max(1, hp), dry: l.length > 0 && Object.values(q).some(a => a.n <= 0) };
  },
  // 和 e 开打会一起上来的：离它不远的其他敌船
  band(e) {
    if (e.kind === 'island') return [e];
    return [e].concat(World.ents().filter(o => o !== e && o.hostile && o.kind === 'ship' && !o.leaving && Math.hypot(o.x - e.x, o.y - e.y) < 14)).map(o => { if (!o.maxhp) Combat.arm(o); return o; });
  },
  odds(foes, what) {
    const q = War.est(foes), n = foes.length;
    if (!War.dps()) return '<p class="no">现在没有能开火的武器，打不赢。</p>';
    return `<p class="${q.f > 0.95 ? 'no' : q.f > 0.6 ? 'warn' : 'ok'}">估计：打掉${what || (n > 1 ? `它和附近的 ${n - 1} 艘` : '它')}${q.win === Infinity ? '的弹药和火力都不够' : `要 ${Math.ceil(q.win)} 秒，基地会掉 ${Math.round(q.hurt)} 耐久（现在 ${Math.round(G.s.base.hp)}）`}。${q.f > 0.95 ? (q.dry ? '弹药会先打光。' : '') + '打不过，先加武器、弹药、战士和防护罩。' : q.f > 0.6 ? '很悬，想好往哪边撤。' : '有把握。'}</p>`;
  },
  // 雷达上的颜色：0 有把握、1 很悬、2 打不过。每个敌人两秒算一次
  threat(e) {
    const c = War._th || (War._th = new Map()), k = Math.floor(performance.now() / 2000), o = c.get(e.id);
    if (o && o.k === k) return o.v;
    if (!e.maxhp) Combat.arm(e);
    const f = War.est(War.band(e)).f, v = f > 0.95 ? 2 : f > 0.6 ? 1 : 0;
    c.set(e.id, { k, v });
    if (c.size > 60) c.clear();
    return v;
  },

  // ------------------------------------------------------------ 打垮的海盗浮城
  // e.data.scrap = 还有几秒自动拆除（现实时间，暂停和交战时不走；main.js 每帧调用）。玩家在卡片或面板上选了「先留着」就没有这个数了
  wrecks(rdt) {
    const s = G.s;
    if (P2() || s.battle) return;
    for (const e of s.world.entities) {
      if (!(e.data.scrap > 0)) continue;
      if ((e.data.scrap -= rdt) > 0) { UI.annexTime(e); continue; }
      e.data.scrap = 0;
      log(`${e.name}没人处理，自动拆除。`, 'info');
      World.dismantle(e);
      UI.annexGone(e);
      return;   // 列表变了，别的下一帧再看
    }
  },
  keep(e) { if (e && e.data.scrap) { delete e.data.scrap; log(`${e.name}先留着，要用时选中它拼接或拆解。`, 'info'); } },

  // ------------------------------------------------------------ 一场战斗
  begin(e, byEnemy) {
    const s = G.s;
    if (s.base.fix) { s.base.fix = null; log('敌人来了，修船中断！已经修好的部分还在，打完要重新下令。', 'warn'); }
    s.battle = { eid: e.id, more: [], t: 0, byEnemy: !!byEnemy, lv: e.lvl || 1, hurt: 0, fly: [], jt: 0 };
    for (const b of s.base.buildings) if (D.BUILD[b.type].weapon) b.cool = Math.random() * D.BUILD[b.type].weapon.every * 0.6;
    G.rifleCool = 0.5;
  },
  // 16 格内的其他敌人会陆续赶来
  join() {
    const s = G.s, b = s.battle;
    for (const e of s.world.entities) {
      if (!e.hostile || e.leaving || e.defeated || e.calm > s.t || War.has(e) || (e.kind !== 'ship' && e.kind !== 'base')) continue;
      if (War.near(e) > (e.kind === 'base' ? 10 : War.FAR - 2) || (e.raid && b.more.length)) continue;
      if (!e.maxhp) Combat.arm(e);
      b.more.push(e.id); b.lv += e.lvl || 1;
      log(`⚠ ${e.name}（Lv${e.lvl}）也加入了战斗！`, 'warn'); sfx('warn');
    }
  },
  aim(id) { const b = G.s.battle; if (!b || b.eid === id || !b.more.includes(id)) return; b.more = b.more.filter(x => x !== id); b.more.push(b.eid); b.eid = id; UI.onBattle(); },
  // 这个敌人不打了（沉了、跑远了、收了钱）。还有别的就换最近的那个打；都没了返回 true
  drop(e) {
    const b = G.s.battle;
    if (!b) return true;
    const l = War.foes().filter(o => o !== e);
    if (!l.length) return true;
    if (b.eid === e.id || !World.get(b.eid)) { l.sort((p, q) => War.near(p) - War.near(q)); b.eid = l[0].id; }
    b.more = l.filter(o => o.id !== b.eid).map(o => o.id);
    UI.onBattle();
    return false;
  },
  // 自动攻击（底栏，存在 s.autoAtk）：关 → 海盗 → 所有能进攻的 → 关。目标进到 6 格内、连同会一起上来的算在内有把握（绿色），就自己开打。一秒看一次
  // pirate = 海盗船、海盗浮城；all = 面板上有「进攻」「抢夺」按钮的都算：再加遗迹岛守军、动了手的土著、商船、商队浮台、难民船
  // 都不打的：要跑的、刚撤下来或交过钱的；正在修船、伤得超过三成时也不打
  ATK: [['', '关着', '自动攻击已关掉，等你下令'], ['pirate', '海盗', '自动攻击海盗：海盗船、海盗浮城进到 6 格内、有把握就自己开打'], ['all', '所有目标', '自动攻击所有目标：守军、商船、商队浮台、难民船也打，想交易、救人时记得换一档']],
  atk() { const v = G.s.autoAtk === true ? 'pirate' : G.s.autoAtk; return War.ATK.find(m => m[0] === v) || War.ATK[0]; },   // true = 只有开关时存下的
  cycleAtk() {
    const m = War.ATK[(War.ATK.indexOf(War.atk()) + 1) % War.ATK.length];
    if (m[0]) G.s.autoAtk = m[0]; else delete G.s.autoAtk;
    War._at = 0;
    toast(m[2]);
  },
  // 这一档打不打它；2 = 海盗、守军（先打），1 = 其他
  prey(e, mode) {
    if (e.defeated || e.leaving) return 0;
    const ship = e.kind === 'ship' || (e.kind === 'base' && e.sub !== 'ruin');
    if (ship && e.hostile) return 2;
    return mode !== 'all' ? 0 : e.guard ? 2 : ship ? 1 : 0;
  },
  auto(dt) {
    const s = G.s;
    const mode = War.atk()[0];
    if (!mode || (War._at = (War._at || 0) - dt) > 0) return;
    War._at = 1;
    if (s.base.fix || s.base.dmg > maxBaseHP() * 0.3 || War.dps() <= 0) return;
    let best = null, bf = 0.6, bp = 1;
    for (const e of s.world.entities) {
      const p = War.prey(e, mode);
      if (p < bp || e.calm > s.t || !World.inRange(e)) continue;
      if (!e.maxhp) Combat.arm(e);
      const f = War.est(War.band(e)).f;
      if (f <= 0.6 && (p > bp || f <= bf)) { bf = f; bp = p; best = e; }   // 有好几个：海盗、守军先打，同一类里先打最有把握的
    }
    if (!best) return;
    log(`自动攻击：${best.name}，有把握。`, 'info');
    Combat.start(best, false);
  },
  tick(dt) {
    const s = G.s, b = s.battle;
    if (!b) { War.auto(dt); return; }
    b.more = (b.more || []).filter(id => World.get(id)); b.fly = b.fly || [];
    if (!World.get(b.eid)) { if (War.drop({ id: b.eid })) { War.finish(''); return; } }
    b.t += dt;
    for (const e of War.foes()) if (War.near(e) > War.FAR) {
      e.calm = s.t + 90;
      log(`你脱离了与 ${e.name} 的战斗。`, 'info');
      if (War.drop(e)) { War.finish('away'); return; }
    }
    if ((b.jt = (b.jt || 0) - dt) <= 0) { b.jt = 1; War.join(); }
    // 我方：到了间隔就打一发，弹药一发一发地扣
    const e = World.get(b.eid), t = War.turrets(), m = dt / 60;
    for (const q of t) {
      q.b.cool = Math.max(0, (q.b.cool || 0) - dt);
      if (!q.manned) continue;
      if (q.w.power) { if (getR('power') < q.w.power * m) continue; addR('power', -q.w.power * m); }
      if (q.b.cool > 0) continue;
      if (q.w.ammo) { if (getR(q.w.ammo) < 1) continue; addR(q.w.ammo, -1); }
      q.b.cool = q.w.every;
      b.fly.push({ t: War.FLY[q.b.type] || 0.5, dmg: q.w.shot, eid: e.id });
      if (window.BX) BX.fire({ e, b: q.b, life: War.FLY[q.b.type] });
    }
    if (t.rifles && War.near(e) < 12 && (G.rifleCool = (G.rifleCool || 0) - dt) <= 0) {
      G.rifleCool = War.RIFLE.every;
      b.fly.push({ t: War.FLY.rifle, dmg: War.RIFLE.shot * t.rifles, eid: e.id });
      if (window.BX) BX.volley(e, t.rifles);
    }
    for (const f of b.fly) if ((f.t -= dt) <= 0) { const o = [World.get(f.eid), World.get(b.eid)].find(o => o && War.has(o) && o.hp > 0); if (o) o.hp -= f.dmg; }   // 原来的目标已经沉了：落到下一个头上
    b.fly = b.fly.filter(f => f.t > 0);
    // 敌方：照旧按每秒伤害算
    let atk = 0;
    for (const o of War.foes()) if (o.hp > 0) atk += o.atk;
    s.base.dmg += atk * dt; b.hurt += atk * dt;
    War.hull();
    G.enemyCool = (G.enemyCool || 0) - dt;
    if (G.enemyCool <= 0 && atk > 0) {
      const l = War.foes(); G.enemyCool = (0.5 + Math.random() * 0.5) / Math.sqrt(l.length);
      if (window.BX) BX.fire({ e: pick(l), foe: true });
    }
    for (const o of War.foes()) if (o.hp <= 0) {
      if (window.BX) BX.sink(o);
      const last = War.drop(o);
      Combat.win(o, last);
      if (last) { War.finish('win'); return; }
    }
    if (s.base.hp <= 0) { if (window.BX) BX.lost(); Combat.lose(World.get(b.eid)); }
  },
  // 收场：不论输赢都有伤亡，按敌人的强弱和自己挨了多少算。how: win 赢 / lose 输 / back 撤退、脱离
  finish(how) {
    const s = G.s, b = s.battle;
    s.battle = null;
    War.hull();
    if (b && how && (b.t > 3 || b.hurt > 5)) War.toll(b, how);
    if (b) War.rest(b, how);
    if (b && how && s.base.dmg > maxBaseHP() * 0.02) log(`基地受损，耐久 ${Math.round(s.base.hp)} / ${maxBaseHP()}。耐久不会自己恢复，${War.quiet() ? `接下来 ${gameDur(s.base.calm - s.t)}海盗不会找上门，趁现在下令修船` : '找个安全的地方下令修船'}。`, 'tip');
    UI.onBattle();
  },
  toll(b, how) {
    const p = G.s.pop, k = b.lv * 0.22 * (0.6 + 0.8 * Math.min(1, b.hurt / maxBaseHP())) * ({ win: 1, lose: 1.6 }[how] || 0.5) * rand(0.7, 1.3);
    const roll = v => Math.floor(v) + (Math.random() < v % 1 ? 1 : 0), lim = (n, v) => Math.min(n, Math.max(n > 2 ? 1 : 0, Math.floor(n * 0.2)), v);
    const all = Math.max(roll(k), b.lv >= 3 && how !== 'away' && how !== 'back' ? 1 : 0), a = lim(p.soldier, Math.round(all * 0.6 + 0.2)), w = lim(p.worker, all - a);
    if (!a && !w) return;
    p.soldier -= a; p.worker -= w; G.s.stats.dead = (G.s.stats.dead || 0) + a + w;
    log(`这一仗我们失去了 ${[a && `${a} 名战士`, w && `${w} 名工人`].filter(Boolean).join('、')}。`, 'bad');
    const c = baseCenter(); G.fx.push({ type: 'text', x: c.x, y: c.y, text: `${a ? '💂−' + a : ''} ${w ? '👷−' + w : ''}`, life: 2.6, color: '#ff8a8a' });
  },

  // ------------------------------------------------------------ 基地的耐久
  // 算出现在的耐久。不在打仗的时候至少留 1 点
  hull() {
    const B = G.s.base, mx = maxBaseHP();
    if (B.dmg === undefined) B.dmg = Math.max(0, mx - B.hp);
    B.dmg = Math.max(0, Math.min(B.dmg, hullFull()));
    B.hp = mx - B.dmg;
    if (!G.s.battle && B.hp < 1) B.hp = 1;
  },
  // 有没有敌人逼近：正在打、海盗船已经盯上基地、浮城挨得很近、试车引来的。防护罩看它决定开足还是待机
  alert() {
    const s = G.s;
    if (s.battle) return true;
    const q = War.quiet(), c = baseCenter();
    return s.world.entities.some(e => e.hostile && !e.leaving && !e.defeated && !(e.calm > s.t) && (e.raid || (!q && (e.kind === 'base' ? War.near(e) < 10 : e.kind === 'ship' && (e.warned || Math.hypot(e.x - c.x, e.y - c.y) < 24)))));
  },
  // 防护罩吃电：敌人逼近、开战时开足，平时待机只要一成。断电超过 5 秒这一座就不算数了，来电马上恢复。m = 分钟
  shields(m) {
    const l = G.shields || [];
    if (!l.length) { G.shieldOff = 0; return; }
    const k = (G.shieldHot = War.alert()) ? 1 : D.SHIELD_IDLE;
    let off = 0;
    for (const b of l) {
      const need = shieldLvl(b).power * k * m;
      if (b.on && getR('power') >= need) { addR('power', -need); b.cut = 0; } else b.cut = Math.min(99, (b.cut || 0) + m * 60);
      b.dead = !b.on || b.cut > 5;
      b.unpowered = b.on && b.dead;
      if (b.unpowered) off++;
    }
    if (off && !G.shieldOff) { log(`⚡ ${off} 座防护罩断电失效，基地耐久上限降到 ${maxBaseHP()}。`, 'warn'); sfx('warn'); }
    G.shieldOff = off;
  },

  // ------------------------------------------------------------ 修船
  // 修好要几秒（游戏里的分钟）：看伤了几成、基地多大、有多少人
  fixTime() {
    const B = G.s.base, mx = Math.max(1, hullFull());
    return clamp(40 * (B.dmg / mx) * Math.sqrt(mx / (25 * (G.s.pop.worker + 2))), 5, 80);
  },
  canFix() { const B = G.s.base; return !B.fix && !G.s.battle && B.dmg >= 1; },
  fix() {
    const s = G.s, B = s.base;
    if (!War.canFix()) { toast(s.battle ? '战斗中不能修船' : B.fix ? '已经在修了' : '基地完好，不用修'); return; }
    const t = War.fixTime();
    B.fix = { t, max: t, dmg: B.dmg };
    log(`全员修船！${s.pop.worker} 名工人放下手里的活，要工人的设施全部停工，大约 ${gameDur(t)}后修好。修好之前停不下来。`, 'warn');
    sfx('place'); Sim.staff(); UI.refreshSide(true);
  },
  fixTick(dt) {
    const s = G.s, f = s.base.fix;
    if (!f || s.battle) return;
    s.base.dmg = Math.max(0, s.base.dmg - f.dmg / f.max * dt);
    f.t -= dt;
    if (Math.random() < dt * 2.5) { const q = pick(tileList().filter(q => q.edge)); if (q) G.fx.push({ type: 'spark', x: s.base.x + q.x + rand(0.2, 0.8), y: s.base.y + q.y + rand(0.2, 0.8), life: 0.4, max: 0.4 }); }
    if (f.t > 0 && s.base.dmg > 0) return;
    s.base.fix = null; s.base.dmg = 0;
    log('修船完成，基地耐久恢复，各处重新开工。', 'good'); sfx('done', baseCenter());
    if (window.UI) UI.refreshSide(true);
  },
};
