// 海洋崛起 —— 经济、人口、舰队、航行、战斗模拟
'use strict';

const PRIORITY = { power: 0, life: 1, survive: 1, industry: 2, science: 3, storage: 4, nav: 5, military: 6, sky: 7 };

window.Sim = {
  tick(dt) {
    const s = G.s;
    if (s.over || s.launched) return;
    s.t += dt;
    const m = dt / 60;
    Sim.weather(dt);
    Sim.staff();
    Sim.construct(dt);
    Sim.produce(m);
    Sim.fleet(dt, m);
    Sim.people(dt, m);
    Sim.queues(dt);
    Sim.movement(dt, m);
    World.tick(dt);
    Combat.tick(dt);
    if (!P2()) Raft.tick(dt);
    if (!P2() && window.Goals) { Goals.tick(dt); Proj.tick(dt); Ev.tick(dt); }   // 第一部：阶段目标、后期工程、随机事件
    if (P2()) S2.signal(dt, m);   // 第二部：信号值和它引来的东西
    Sim.trackRates(dt);
  },

  // ------------------------------------------------------------ 天气
  weather(dt) {
    if (P2()) return S2.weather(dt);
    const w = G.s.world;
    w.weatherT -= dt;
    if (w.weatherT <= 0) {
      let next;
      if (!w.firstRain) { next = 'rain'; w.firstRain = true; w.weatherT = 150; }
      else {
        const r = Math.random();
        next = r < 0.45 ? 'clear' : r < 0.7 ? 'cloudy' : r < 0.92 ? 'rain' : 'storm';
        if (next === w.weather) next = 'clear';
        w.weatherT = next === 'storm' ? rand(60, 120) : rand(120, 300);
      }
      w.weather = next;
      w.wind = { clear: rand(0.7, 1.1), cloudy: rand(1, 1.3), rain: rand(1.2, 1.5), storm: rand(1.8, 2.2) }[next];
      const msg = { clear: '天空放晴了。', cloudy: '云层渐渐聚拢。', rain: '下雨了！集雨器开始收集淡水。', storm: '暴风雨来袭！风浪会冲来更多漂浮物。' }[next];
      log(msg, next === 'storm' ? 'warn' : 'info');
      // 洋流缓慢变化
      const a = Math.atan2(w.current.y, w.current.x) + rand(-0.6, 0.6);
      const sp = rand(0.04, 0.08);
      w.current = { x: Math.cos(a) * sp, y: Math.sin(a) * sp };
    }
  },
  raining() { const w = G.s.world.weather; return !P2() && (w === 'rain' || w === 'storm'); },   // 第二部的这两档是微陨石雨和日冕风暴

  // 排好序的建筑列表（缓存到建筑变化为止）
  ordered() {
    if (Sim._ord && Sim._ordVer === G.buildVer) return Sim._ord;
    const all = G.s.base.buildings;
    const staff = all.slice().sort((a, b) => (PRIORITY[D.BUILD[a.type].cat] - PRIORITY[D.BUILD[b.type].cat]) || (a.id - b.id));
    const isP = b => { const d = D.BUILD[b.type]; return (d.out && d.out.power) || d.solar ? 0 : 1; };
    const produce = all.slice().sort((a, b) => isP(a) - isP(b));
    Sim._ordVer = G.buildVer;
    return Sim._ord = { staff, produce };
  },

  // ------------------------------------------------------------ 工人分配
  // 现在是第几班：0 早班、1 中班、2 夜班
  shiftNow() { return Math.floor((G.s.t % D.DAY_SECONDS) / (D.DAY_SECONDS / 3)); },
  // 每名工人每天只上一班。先按优先级排满所有建筑的早班，再排中班，最后排夜班；
  // b.crew[班次] = 这一班排了几个人，b.staff = 现在这一班到岗的人数，b.resting = 现在这一班没开
  staff() {
    const s = G.s, now = Sim.shiftNow(), fixing = !!s.base.fix;
    let avail = fixing ? 0 : s.pop.worker;   // 全员修船时，哪儿都没人
    // 捕鱼船优先占用 2 名船员
    for (const sh of s.fleet) {
      if (sh.type !== 'fish') continue;
      sh.crewed = avail >= 2;
      if (sh.crewed) avail -= 2;
    }
    for (const b of s.base.buildings) b.nopath = !D.BUILD[b.type].armor && !Path.reach(b);
    const list = Sim.ordered().staff;
    for (const b of list) {
      const d = D.BUILD[b.type], c = b.crew || (b.crew = [0, 0, 0]);
      c[0] = c[1] = c[2] = 0;
      b.down = !b.on || b.nopath || b.build > 0; // 现在不能用：停工、没通路、还在施工
      b.staffed = !!d.workers && !b.down;
      if (!b.staffed) { b.staff = 0; b.resting = false; }
    }
    if (s.autoShift && window.Ease && !fixing) Ease.shifts(list, avail);
    for (let sh = 0; sh < 3; sh++) for (const b of list) {
      if (!b.staffed || sh >= (D.BUILD[b.type].seats ? 1 : b.shifts || 1)) continue;   // 大学不分班：加班没有用
      const k = Math.min(D.BUILD[b.type].workers, avail);
      b.crew[sh] = k; avail -= k;
    }
    for (const b of list) if (b.staffed) { const seat = !!D.BUILD[b.type].seats; b.resting = !seat && now >= (b.shifts || 1); b.staff = b.resting ? 0 : b.crew[seat ? 0 : now]; }
    G.idleWorkers = avail; G.shift = now;
  },

  // ------------------------------------------------------------ 施工
  // 建筑放下后要过一段时间才建好；没有通路时人过不去，不施工
  construct(dt) {
    const s = G.s;
    let done = false;
    for (const b of s.base.buildings) {
      if (!(b.build > 0) || b.nopath) continue;
      b.build -= dt;
      if (b.build > 0) continue;
      delete b.build; b.down = !b.on;
      done = true;
      const d = bdef(b);
      sfx('done', { x: s.base.x + b.x + d.w / 2, y: s.base.y + b.y + d.h / 2 });
      if (window.Reveal) Reveal.done(b);   // 建成亮相：这种建筑头一回建成全屏闪现，之后只在原地闪一下
      else G.fx.push({ type: 'boom', x: s.base.x + b.x + d.w / 2, y: s.base.y + b.y + d.h / 2, life: 0.7, max: 0.7, soft: true });
      G.fx.push({ type: 'text', x: s.base.x + b.x + d.w / 2, y: s.base.y + b.y + d.h / 2, h: d.ht, text: '✔ 建成', life: 2, color: '#7dff6a' });
      log(`${d.name}建好了。`, 'good');
      if (b.type === 'bridge') log('舰桥核心上线。「你好，舰长。我是这座舰桥的管理智能——叫我潮汐就好。」', 'story');
    }
    if (done) { rebuildMaps(); if (window.UI) { UI.refreshSide(true); UI.renderBuild(true); } }
  },
  // 产出动画：正在出货的建筑每隔几秒在头顶飘一个图标。建筑多了就放慢，免得满屏都是
  puff(b, icon, sec) {
    b.pt = (b.pt || 0) + sec;
    if (b.pt < 5 + G.s.base.buildings.length * 0.12) return;
    b.pt = (b.id * 0.37) % 1.5;
    if (G.fx.length > 50) return;
    const d = bdef(b);
    G.fx.push({ type: 'text', x: G.s.base.x + b.x + d.w / 2, y: G.s.base.y + b.y + d.h / 2, h: d.ht * 0.6, text: '+' + icon, life: 1.5, color: '#eaffd0' });
  },

  // ------------------------------------------------------------ 生产
  produce(m) {
    const s = G.s;
    if (m <= 0) return;
    const blds = Sim.ordered().produce;
    if (!P2()) War.shields(m);
    let rndEff = 0, computeEff = 0, rndBase = 0;
    for (const b of blds) {
      const d = ldef(b);
      if (b.down) { b.eff = 0; b.unpowered = false; b.starved = false; b.jamT = 0; continue; }
      let ratio = d.workers ? b.staff / d.workers * (window.Ev ? Ev.work(d) : 1) : 1;
      // 常驻耗电
      if (d.idle) {
        let ok = true;
        for (const r in d.idle) { const need = d.idle[r] * m; if (getR(r) >= need) addR(r, -need); else ok = false; }
        if (!ok) ratio = 0;
        b.unpowered = !ok;
      }
      if (d.in || d.out) {
        let f = ratio, lack = '';   // lack：卡在哪（缺什么 / 什么存满了），给「现在卡在哪」用
        if (d.in) for (const r in d.in) {
          const need = d.in[r] * m;
          if (need > 0 && getR(r) / need < f) { f = getR(r) / need; lack = 'lack:' + r; }
        }
        if (d.out && f > 0) {
          let anyRoom = false;
          for (const r in d.out) if (r === 'rp' || getR(r) < capC(r) - 1e-6) anyRoom = true;
          if (!anyRoom) { f = 0; lack = 'full:' + Object.keys(d.out)[0]; }
        }
        f = clamp(f, 0, Math.max(1, ratio));   // 赶工时能到 1.2
        if (d.in) for (const r in d.in) addR(r, -d.in[r] * m * f);
        if (d.out) for (const r in d.out) { const g = addR(r, d.out[r] * m * f); if (r === 'steel') s.stats.steel = (s.stats.steel || 0) + g; }
        b.eff = f;
        b.starved = f < ratio - 0.01;
        b.jamT = clamp((b.jamT || 0) + m * (b.starved ? 60 : -120), 0, 20);   // 连着卡了几秒：偶尔断一下不算
        if (b.starved) b.lack = lack;
        if (d.out && f > 0.01) { const r0 = Object.keys(d.out)[0]; Sim.puff(b, r0 === 'rp' ? '🔬' : D.RES[r0].icon, m * 60); }
      } else {
        b.eff = ratio;
      }
      if (d.research) { rndBase += d.research * b.eff; rndEff = Math.max(rndEff, b.eff); if (b.eff > 0.01) Sim.puff(b, '🔬', m * 60); }
      if (d.queue && b.eff > 0.01 && s.queues[d.queue].length) Sim.puff(b, '⚙️', m * 60);
      if (d.computeBoost) computeEff += d.computeBoost * b.eff;
      if (d.rain && Sim.raining()) { addR('water', d.rain * (s.world.weather === 'storm' ? 2 : 1) * m); Sim.puff(b, '💧', m * 60); }
      if (d.solar) { const sun = S2.sun(); addR('power', d.solar * sun * m); if (sun > 0.05) Sim.puff(b, '⚡', m * 60); }   // 第二部的太阳能帆板：按日照发电
    }
    // 研发：与科学家数量正相关
    if (rndEff > 0) {
      const per = rndBase + rndEff * Sim.brains();
      addR('rp', per * (1 + computeEff) * m);
    }
    // 主角用瓶子接雨
    if (Sim.raining()) addR('water', 0.4 * m);
  },
  // 科学家和学者的科研 /分（第二部是分身和线程，系数不同）
  brains() { const p = G.s.pop; return p.scientist * 8 + p.scholar * (P2() ? 0.3 : D.SCHOLAR_RP); },
  researchRate() {
    const s = G.s;
    let base = 0, eff = 0, comp = 0, wb = 0;
    for (const b of s.base.buildings) {
      const d = D.BUILD[b.type];
      if (d.research) { base += d.research * (b.eff || 0); eff = Math.max(eff, b.eff || 0); }
      if (d.computeBoost) comp += d.computeBoost * (b.eff || 0);
      if (d.out && d.out.rp) wb += d.out.rp * (b.eff || 0);
    }
    return wb + (eff > 0 ? (base + eff * Sim.brains()) * (1 + comp) : 0);
  },

  // ------------------------------------------------------------ 舰队
  fleet(dt, m) {
    const s = G.s;
    const c = baseCenter();
    const day = daylight(s.t);
    const br = Hit.radius(); // 基地越大，船绕得越远，免得航线穿过基地
    for (const sh of s.fleet) {
      if (sh.x === undefined) { sh.x = c.x + rand(-2, 2); sh.y = c.y + rand(-2, 2); }
      let tx, ty, spd = 1.4;
      if (sh.type === 'fish') {
        // 寻找鱼群
        let best = null, bd = 45;
        for (const e of s.world.entities) {
          if (e.kind !== 'school') continue;
          const d = Math.hypot(e.x - c.x, e.y - c.y);
          if (d < bd) { bd = d; best = e; }
        }
        // 玩家手动操纵：驶向指定位置
        if (sh.order && Math.hypot(sh.order.x - c.x, sh.order.y - c.y) > 60) { sh.order = null; log('捕鱼船离基地太远，已恢复自动寻鱼。', 'info'); }
        if (sh.order && sh.crewed) {
          tx = sh.order.x; ty = sh.order.y;
          best = null;
          for (const e of s.world.entities) if (e.kind === 'school' && Math.hypot(e.x - sh.x, e.y - sh.y) < e.r + 1.5) best = e;
        } else if (best && sh.crewed) {
          const a = sh.id * 1.7 + s.t * 0.05;
          tx = best.x + Math.cos(a) * 1.5; ty = best.y + Math.sin(a) * 1.5;
        } else {
          const a = sh.id * 2.1 + s.t * 0.03, rr = Math.max(7, br + 2.5);
          tx = c.x + Math.cos(a) * rr; ty = c.y + Math.sin(a) * rr;
        }
        const inSchool = best && Math.hypot(sh.x - best.x, sh.y - best.y) < best.r + 1.5;
        sh.inSchool = inSchool;
        if (sh.crewed) {
          const rate = D.FISH_GEAR[sh.lvl].rate * (inSchool ? 2.5 : 1);
          addR('fish', rate * m);
          if (inSchool && best) best.stock -= rate * m;
        }
        if (!sh.crewed) { const a = sh.id * 2.1; tx = c.x + Math.cos(a) * (br + 1.2); ty = c.y + Math.sin(a) * (br + 1.2); } // 没人开：停在基地边上
      } else if (sh.type === 'mine') {
        const a = sh.id * 1.3 + s.t * 0.02;
        tx = c.x + Math.cos(a) * 5; ty = c.y + Math.sin(a) * 5; spd = 0.8;
        const lv = D.MINE_LVL[sh.lvl];
        for (const r in lv.out) addR(r, lv.out[r] * m);
      } else if (sh.type === 'energy') {
        if (sh.state === 'return') {
          tx = c.x; ty = c.y; spd = 2;
          if (distToBase(sh.x, sh.y) < Hit.BOAT + 0.7) {
            const got = addR('power', sh.charge);
            G.fx.push({ type: 'text', x: sh.x, y: sh.y, text: '⚡+' + fmt(got), life: 2, color: '#7df9ff' });
            if (got < sh.charge - 1) log(`新能源船卸载 ${fmt(got)} 电力（电池组已满，浪费 ${fmt(sh.charge - got)}）`, 'warn');
            sh.charge = 0; sh.state = 'out';
          }
        } else {
          const a = sh.id * 2.7 + s.t * 0.015, rr = Math.max(14, br + 6);
          tx = c.x + Math.cos(a) * rr; ty = c.y + Math.sin(a) * rr;
          sh.charge = Math.min(D.ENERGY_SHIP.cap, (sh.charge || 0) + D.ENERGY_SHIP.rate * (0.4 + 0.6 * day) * G.s.world.wind * m);
          if (sh.charge >= D.ENERGY_SHIP.cap && !sh.fullNotified) { sh.fullNotified = true; log('一艘新能源收集发电船电池已满，点击它召回卸载。', 'tip'); }
        }
      }
      // 水面上的船要绕开基地（采矿潜艇从底下过）
      if (sh.type !== 'mine') { const wp = Hit.route(sh.x, sh.y, tx, ty); if (wp) { tx = wp.x; ty = wp.y; } }
      const dx = tx - sh.x, dy = ty - sh.y, d = Math.hypot(dx, dy);
      if (d > 0.05) {
        const step = Math.min(d, spd * dt);
        sh.x += dx / d * step; sh.y += dy / d * step;
        sh.dir = Math.atan2(dy, dx);
        if (sh.type !== 'mine') Hit.settle(sh, Hit.BOAT, { x: dx / d * step, y: dy / d * step }, Hit.BOAT_SHORE);
      } else if (sh.type !== 'mine') Hit.settle(sh, Hit.BOAT, null, Hit.BOAT_SHORE);
    }
  },

  // ------------------------------------------------------------ 人口与生存
  people(dt, m) {
    if (P2()) return S2.people(dt, m);
    const s = G.s;
    const n = popTotal();
    const wNeed = n * D.PER_CAPITA.water * m;
    let thirst = false, hunger = false;
    if (s.res.water >= wNeed) s.res.water -= wNeed; else { s.res.water = 0; thirst = true; }
    if (!eatFood(n * D.PER_CAPITA.food * m)) hunger = true;
    if ((thirst && !G.thirst) || (hunger && !G.hunger)) sfx('warn');
    G.thirst = thirst; G.hunger = hunger;
    const dh = (thirst ? -5 : 0) + (hunger ? -2.5 : 0) + (!thirst && !hunger ? (s.ev && s.ev.cat ? 4.8 : 4) : 0);
    s.health = clamp(s.health + dh * m, 0, 100);
    if (s.health <= 0) {
      s.deathT = (s.deathT || 0) + dt;
      if (s.deathT > 20) {
        s.deathT = 0;
        const order = ['worker', 'scholar', 'soldier', 'scientist'];
        const t = order.find(k => s.pop[k] > 0);
        if (t) { s.pop[t]--; log(`一名${D.PEOPLE[t].name}因${thirst ? '缺水' : '饥饿'}死去了……`, 'bad'); }
        else { s.over = true; log('你倒在了平台上。大海吞没了最后的记忆……', 'bad'); }
      }
    } else s.deathT = 0;

    // 兵营训练
    const tr = s.train;
    if (tr.soldier > 0 && s.pop.worker > 0) {
      let eff = 0;
      for (const b of s.base.buildings) if (D.BUILD[b.type].trainer) eff += b.eff || 0;
      if (eff > 0) {
        tr.prog += dt * eff / 30;
        while (tr.prog >= 1 && tr.soldier > 0 && s.pop.worker > 0) {
          tr.prog -= 1; tr.soldier--;
          s.pop.worker--; s.pop.soldier++;
          eatFood(2);
          log('一名工人完成训练，成为战士。', 'good');
        }
      }
    } else tr.prog = 0;

    // 科学家：大学每 SCIENTIST_PERIOD_DAYS 天，把每 SCHOLARS_PER_SCIENTIST 名学者中的 1 名培养成科学家
    // sciNext = 下次结算是第几天（旧的 sciPeriod 是十天一算的老办法留下的，主线版还在用，不动它）
    const day = dayOf(s.t);
    if (s.world.sciNext === undefined) s.world.sciNext = day + D.SCIENTIST_PERIOD_DAYS;
    if (day >= s.world.sciNext) {
      s.world.sciNext = day + D.SCIENTIST_PERIOD_DAYS;
      const univOk = s.base.buildings.some(b => D.BUILD[b.type].seats && b.staffed && !b.unpowered && (s.base.fix || b.crew[0] + b.crew[1] + b.crew[2] > 0)); // 看有没有排上班，不看结算这一刻
      const k = Math.floor(s.pop.scholar / D.SCHOLARS_PER_SCIENTIST);
      if (univOk && k > 0) {
        s.pop.scholar -= k; s.pop.scientist += k;
        log(`大学培养出 ${k} 名科学家！研发速度提升。`, 'good');
      } else if (s.pop.scholar > 0) log(univOk ? `本期学者不足 ${D.SCHOLARS_PER_SCIENTIST} 人，未能产生科学家。` : '大学没有开课（缺人或缺电），本期没有产生科学家。', 'warn');
    }

    // 基地耐久：不会自己恢复，要下令修船
    War.fixTick(dt); War.hull();
  },
  universitySeats() {
    let n = 0;
    for (const b of G.s.base.buildings) if (D.BUILD[b.type].seats && !(b.build > 0)) n += D.BUILD[b.type].seats;
    return n;
  },

  // ------------------------------------------------------------ 生产队列
  queues(dt) {
    const s = G.s;
    for (const q of ['shipyard', 'military']) {
      const list = s.queues[q];
      if (!list.length) continue;
      let eff = 0;
      for (const b of s.base.buildings) if (D.BUILD[b.type].queue === q) eff += (b.eff || 0) * (D.BUILD[b.type].qrate || 1);   // qrate：舱段船坞一座顶两座
      if (eff <= 0) continue;
      const it = list[0], sr = (q === 'shipyard' ? D.SHIPYARD : D.MILITARY).find(x => x.id === it.id);
      it.full = sr.ammo && it.prog >= it.time && Object.keys(sr.give).some(r => getR(r) + sr.give[r] > capC(r)) ? 1 : 0;   // 军火库满了：做好的弹药等有空位再入库
      if (it.full) continue;
      it.prog = Math.min(it.prog + dt * eff, sr.ammo ? it.time : Infinity);
      if (it.prog >= it.time) {
        if (sr.ammo && Object.keys(sr.give).some(r => getR(r) + sr.give[r] > capC(r))) continue;
        list.shift();
        const src = (q === 'shipyard' ? D.SHIPYARD : D.MILITARY).find(x => x.id === it.id);
        if (src.give) for (const r in src.give) { const got = addR(r, src.give[r]); if (got < src.give[r]) log(`仓库已满，${D.RES[r].name}溢出损失。`, 'warn'); }
        if (src.pop) for (const t in src.pop) { if (addPeople(t, src.pop[t]) < src.pop[t]) log(`没有空的充电位，新造的${src.name}没能启用。`, 'warn'); }
        if (src.ship) {
          const yard = s.base.buildings.find(b => D.BUILD[b.type].queue === 'shipyard');
          let c = yard ? { x: s.base.x + yard.x + bdef(yard).w / 2, y: s.base.y + yard.y + bdef(yard).h / 2 } : baseCenter();
          c = Hit.push(c.x, c.y, Hit.BOAT) || c;
          if (src.ship === 'mine') s.stats.mine = (s.stats.mine || 0) + 1;
          s.fleet.push({ id: s.base.nextId++, type: src.ship, lvl: 0, x: c.x, y: c.y, charge: 0, state: 'out' });
          log(`${src.name} 下水了！`, 'good'); sfx('horn', { x: c.x, y: c.y });
        } else { log(`${src.name} 生产完成。`, 'good'); sfx('craft', { ...baseCenter(), vol: 0.6 }); }
      }
    }
  },

  // ------------------------------------------------------------ 航行
  thrust(dry) {
    const s = G.s;
    let t = 0;
    for (const b of s.base.buildings) {
      const d = D.BUILD[b.type];
      if (!d.thrust || b.down !== false) continue;
      if (d.workers && b.staff < d.workers) continue;
      let ok = true;
      if (d.fuel && !dry) for (const r in d.fuel) if (getR(r) < d.fuel[r] / 60) ok = false;
      if (!ok) continue;
      t += d.thrust * (d.wind ? s.world.wind : 1);
    }
    return t;
  },
  // 基地有多重：推力 ÷ 它 = 航速。第一部浮力块越多拖得越慢（D 里没有单独的配置，就这一处）
  weight(extra) { const n = tileCount() + (extra || 0); return P2() ? 8 + n * 0.4 : 6 + n * 0.6; },
  speed(extra) { return Math.min(6, Sim.thrust(true) / Sim.weight(extra)); },
  // 现在为什么开不动：null = 能开；'none' = 没有能用的推进装置；否则是缺的那种燃料的名字
  stall() {
    let any = false, lack = null;
    for (const b of G.s.base.buildings) {
      const d = D.BUILD[b.type];
      if (!d.thrust || b.down !== false) continue;
      if (d.workers && b.staff < d.workers) continue;
      any = true;
      let miss = null;
      if (d.fuel) for (const r in d.fuel) if (getR(r) < d.fuel[r] / 60) miss = r;
      if (!miss) return null;
      lack = lack || miss;
    }
    return any ? D.RES[lack].name : 'none';
  },
  movement(dt, m) {
    const s = G.s, base = s.base;
    let dir = null, lim = Infinity;   // lim：离航线的下一个拐点多远，一步别冲过头
    if (base.steer && (base.steer.x || base.steer.y)) {
      const l = Math.hypot(base.steer.x, base.steer.y); dir = { x: base.steer.x / l, y: base.steer.y / l };
    } else if (base.nav) {
      const c = baseCenter(), to = base.nav.eid && World.get(base.nav.eid);
      if (to) {   // 会动的目标：往它前头赶；大型漂浮物追到够得着就停
        const k = Math.min(20, Math.hypot(to.x - c.x, to.y - c.y) / Math.max(0.3, Sim.speed()));
        base.nav.x = to.x + to.vx * k * 0.7; base.nav.y = to.y + to.vy * k * 0.7;
        if (to.kind === 'hulk' && Hulk.near(to) && distToBase(to.x, to.y) - to.r < 1.5) { base.nav.x = c.x; base.nav.y = c.y; }
      }
      const dx = base.nav.x - c.x, dy = base.nav.y - c.y, d = Math.hypot(dx, dy);
      if (!P2() && d >= 0.6) { dir = Route.next(); if (dir) lim = dir.d; }   // 第一部：绕开海岛和浮台，见 js/route.js
      else if (d < 0.6) { base.nav = null; log('已抵达目的地。', 'info'); }
      else dir = { x: dx / d, y: dy / d };
    }
    let moved = 0;
    const x0 = base.x, y0 = base.y;
    if (dir) {
      // 消耗燃料
      let thr = 0;
      for (const b of base.buildings) {
        const d = D.BUILD[b.type];
        if (!d.thrust || b.down !== false) continue;
        if (d.workers && b.staff < d.workers) continue;
        let ok = true;
        if (d.fuel) {
          for (const r in d.fuel) if (getR(r) < d.fuel[r] * m) ok = false;
          if (ok) for (const r in d.fuel) addR(r, -d.fuel[r] * m);
        }
        if (ok) thr += d.thrust * (d.wind ? s.world.wind : 1);
      }
      // 一点推力都没有（没有推进装置，或者燃料烧光了）：取消航向并说明原因，免得被漂移顶在岛上时误报「靠上了」
      if (thr <= 0 && base.nav) {
        const why = Sim.stall(), go = P2() ? '变轨' : '航行';
        base.nav = null;
        log(why === 'none' || !why ? `没有能用的推进装置，没法${go}。` : `推进器没有${why}了，${go}停止。${P2() && why === D.RES.prop.name ? '反应质量由电解舱生产（要 1 台工蜂）。' : ''}`, 'warn');
        if (window.UI) UI.renderActions();
      }
      const v = Math.min(6, thr / Sim.weight(), lim / dt);
      base.x += dir.x * v * dt; base.y += dir.y * v * dt;
      moved += v * dt;
      G.moving = v > 0.01; G.heading = dir;
    } else G.moving = false;
    // 洋流漂泊
    const cur = s.world.current;
    base.x += cur.x * dt; base.y += cur.y * dt;
    moved += Math.hypot(cur.x, cur.y) * dt;
    // 不能和海岛、其他浮台重叠：被挡住时先试着只走一个方向（贴着滑过去），都不行才停下
    const hit = Hit.blockedBy(x0, y0);
    if (hit) {
      const nx = base.x, ny = base.y, want = Math.hypot(nx - x0, ny - y0);
      if (!P2() && dir) Route.slide(x0, y0, nx - x0, ny - y0, hit, !base.nav);   // 第一部开着船：顺着岸滑过去
      else {
        base.y = y0;
        if (Hit.blockedBy(x0, y0)) {
          base.x = x0; base.y = ny;
          if (Hit.blockedBy(x0, y0)) base.y = y0;
        }
      }
      moved = Math.hypot(base.x - x0, base.y - y0);
      // 基本走不动了：停船，免得白烧燃料
      if (base.nav && moved < want * 0.2 && !P2()) Route.bump(hit);
      else if (base.nav && moved < want * 0.2) { base.nav = null; G.moving = false; log(`基地靠上了${hit.name}，${P2() ? '停止变轨' : '已停船'}。`, 'info'); }
    }
    s.world.dist += moved;
  },

  // ------------------------------------------------------------ 速率统计
  trackRates(dt) {
    G.rateT = (G.rateT || 0) + dt;
    if (!G.rateSnap) G.rateSnap = { ...G.s.res, rp: G.s.rp, _spent: {} };
    if (G.rateT >= 3) {
      for (const r in G.s.res) {
        const d = (G.s.res[r] - G.rateSnap[r] + (G.spent[r] || 0)) / G.rateT * 60;
        G.rates[r] = G.rates[r] === undefined ? d : G.rates[r] * 0.6 + d * 0.4;
      }
      G.rates.rp = Sim.researchRate();
      G.rateSnap = { ...G.s.res };
      G.spent = {};
      G.rateT = 0;
    }
  },
};
G.spent = {};

// 吃掉 amount 份食物（按食物价值），优先餐食
function eatFood(amount) {
  const s = G.s;
  let need = amount;
  // 按库存比例摄取，保持多样
  let total = 0;
  for (const f of D.FOODS) total += s.res[f] * D.RES[f].food;
  if (total < need) {
    for (const f of D.FOODS) s.res[f] = 0;
    return false;
  }
  for (const f of D.FOODS) {
    const v = s.res[f] * D.RES[f].food;
    if (v <= 0) continue;
    const take = need * v / total;
    s.res[f] = Math.max(0, s.res[f] - take / D.RES[f].food);
  }
  return true;
}

// ============================================================== 战斗
window.Combat = {
  turrets() {
    if (!P2()) return War.turrets();
    // 分配战士给炮塔（主角可以操纵一座）
    const s = G.s;
    let crew = s.pop.soldier + 1;
    const list = s.base.buildings.filter(b => D.BUILD[b.type].weapon && b.down === false)
      .sort((a, b) => D.BUILD[b.type].weapon.dmg - D.BUILD[a.type].weapon.dmg);
    const res = [];
    for (const b of list) {
      const w = D.BUILD[b.type].weapon;
      const manned = crew >= w.crew;
      if (manned) crew -= w.crew;
      res.push({ b, w, manned });
    }
    return res;
  },
  dps() {
    if (!P2()) return War.dps();
    return Combat.turrets().reduce((a, t) => a + (t.manned ? t.w.dmg : 0), 0);
  },
  start(e, byEnemy) {
    const s = G.s;
    if (s.battle) return;
    if (!e.maxhp) Combat.arm(e);
    if (P2()) s.battle = { eid: e.id, t: 0, byEnemy: !!byEnemy }; else War.begin(e, byEnemy);
    log(byEnemy ? `⚠ ${e.name} 向你发起了攻击！` : `向 ${e.name} 发起进攻！`, 'warn');
    if (window.BX) BX.start(e, byEnemy);   // 警报、镜头
    UI.onBattle();
  },
  arm(e) {
    const L = e.lvl || 1;
    if (e.kind === 'base') { e.maxhp = Math.round(120 * Math.pow(L, 1.7)); e.atk = 3 * Math.pow(L, 1.45); }
    else { e.maxhp = Math.round(30 * Math.pow(L, 1.7)); e.atk = 1.5 * Math.pow(L, 1.45); }
    if (!P2() && e.sub === 'pirate') { e.maxhp = Math.round(e.maxhp * D.FOE.hp); e.atk *= D.FOE.atk; }
    if (e.sub === 'trader' || e.sub === 'ruin' || e.sub === 'refugee') e.atk *= 0.5;
    e.hp = e.maxhp;
  },
  tick(dt) {
    if (!P2()) return War.tick(dt);
    const s = G.s, b = s.battle;
    if (!b) return;
    const e = s.world.entities.find(x => x.id === b.eid);
    if (!e) { s.battle = null; UI.onBattle(); return; }
    b.t += dt;
    const dist = distToBase(e.x, e.y) - e.r;
    if (dist > 16) {
      log(`你脱离了与 ${e.name} 的战斗。`, 'info');
      e.calm = s.t + 90; s.battle = null; UI.onBattle(); return;
    }
    // 我方
    const tur = Combat.turrets();
    let dps = 0;
    const m = dt / 60;
    for (const t of tur) {
      if (!t.manned) continue;
      if (t.w.power) { if (getR('power') >= t.w.power * m) addR('power', -t.w.power * m); else continue; }
      dps += t.w.dmg;
      t.b.cool = (t.b.cool || 0) - dt;
      if (t.b.cool <= 0) {
        t.b.cool = 0.6 + Math.random() * 0.6;
        if (window.BX) BX.fire({ e, b: t.b });   // 只是画面和声音，伤害在下面按每秒火力算
      }
    }
    e.hp -= dps * dt;
    s.base.hp -= e.atk * dt;
    G.enemyCool = (G.enemyCool || 0) - dt;
    if (G.enemyCool <= 0 && e.atk > 0) {
      G.enemyCool = 0.5 + Math.random() * 0.5;
      if (window.BX) BX.fire({ e, foe: true });
    }
    if (e.hp <= 0) { if (window.BX) BX.sink(e); Combat.win(e); }
    else if (s.base.hp <= 0) { if (window.BX) BX.lost(); Combat.lose(e); }
  },
  // 打掉了一个敌人：缴获、俘虏。last：这是最后一个（收场在 War.finish）
  win(e, last) {
    if (P2()) return S2.win(e);
    const s = G.s;
    s.stats.kills++;
    const L = e.lvl;
    const loot = {};
    const add = (r, n) => { n = Math.round(n); if (n > 0) loot[r] = (loot[r] || 0) + n; };
    add('scrap', 6 * L + 5); add('wood', 4 * L); add('gas', 2 * L);
    if (L >= 2) add('steel', 3 * L);
    if (L >= 5) add('rare', L);
    if (e.kind === 'base') { add('steel', 10 * L); add('coal', 15 * L); add('iron', 20 * L); add('meal', 5 * L); }
    if (e.sub === 'trader' && e.data.offers) for (const o of e.data.offers) for (const r in o.give) add(r, o.give[r]);
    const got = [];
    if (e.kind === 'island') {   // 遗迹岛的守军、动了手的土著
      const g = Ev.gain({ scrap: Math.round(6 * L + 5), wood: Math.round(4 * L), steel: L >= 2 ? Math.round(6 * L) : 0, rare: L >= 5 ? L * 2 : 0 });
      log(`打赢了！从阵地上缴获 ${g}。`, 'good');
      G.fx.push({ type: 'boom', x: e.x, y: e.y, life: 1.2, max: 1.2 });
      World.guardDown(e);
      return;
    }
    for (const r in loot) { const g = addR(r, loot[r]); if (g >= 1) got.push(D.RES[r].icon + Math.floor(g)); }
    const pris = e.kind === 'base' ? randi(4, 6 + Math.round(L * 1.2)) : randi(2, 3 + Math.floor(L * 0.6));
    const kept = addPeople('worker', pris);
    log(`击败 ${e.name}！缴获 ${got.join(' ') || '的物资仓库放不下了'}，俘虏 ${pris} 人${kept < pris ? `（住房不足，只收编 ${kept} 人）` : '，编入工人'}。`, 'good');
    G.fx.push({ type: 'boom', x: e.x, y: e.y, life: 1.2, max: 1.2 });
    if (e.kind === 'base') {
      e.defeated = true; e.hostile = false; e.sub = 'ruin'; e.name = e.name + '（残骸）';
      e.data.scrap = D.FOE.wreck;   // 倒计时，见 War.wrecks
      if (last) UI.showAnnex(e);
    } else World.remove(e);
    if (e.raid && window.Proj) Proj.won(e);   // 顶住了试车引来的一波
  },
  lose(e) {
    if (P2()) return S2.lose(e);
    const s = G.s, all = War.foes();
    const lost = [];
    for (const r of ['fish', 'meat', 'veg', 'grain', 'fruit', 'meal', 'wood', 'scrap', 'steel', 'gas', 'coal', 'iron']) {
      const n = Math.floor(s.res[r] * 0.3);
      if (n > 0) { s.res[r] -= n; lost.push(D.RES[r].icon + fmt(n)); }
    }
    s.base.dmg -= maxBaseHP() * 0.2; War.hull();   // 剩两成。按眼下的上限算：护罩断着电的时候，没通电的那部分本来就没挨打
    for (const o of all) { o.calm = s.t + 180; if (o.kind === 'ship') o.leaving = true; }
    log(`基地被 ${e.name}${all.length > 1 ? ` 等 ${all.length} 个敌人` : ''} 击破，被劫走 ${lost.join(' ') || '少量物资'}。他们扬长而去……`, 'bad');
    War.finish('lose');
  },
  retreat() {
    const s = G.s, b = s.battle;
    if (!b) return;
    const e = s.world.entities.find(x => x.id === b.eid), all = P2() ? [] : War.foes();
    if (P2()) s.battle = null;
    sfx('horn');
    if (e) {
      e.calm = s.t + 120;
      for (const o of all) { o.calm = s.t + 120; if (o.kind === 'ship' && o.hostile) o.leaving = true; }
      if (b.byEnemy) {
        const lost = [];
        for (const r of ['fish', 'wood', 'scrap', 'gas', 'steel']) {
          const n = Math.floor(s.res[r] * 0.12); if (n > 0) { s.res[r] -= n; lost.push(D.RES[r].icon + fmt(n)); }
        }
        log(P2() ? `你抛下 ${lost.join(' ') || '一些碎片'} 当诱饵，脱离了接触。` : `你丢下 ${lost.join(' ') || '一些杂物'} 作为买路钱，撤出了战斗。`, 'warn');
      } else log('你下令停火撤退。', 'info');
      if (e.kind === 'ship' && e.hostile) e.leaving = true;
    }
    if (!P2()) { War.finish('back'); return; }
    UI.onBattle();
  },
};
