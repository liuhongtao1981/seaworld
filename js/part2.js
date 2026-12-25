// 海洋崛起 —— 第二部《群星余烬》里和第一部不一样的规则与界面
// 数据在 data2.js。这里只放「同一个系统，换一条规则」的部分：
//   · 机体不吃不喝，消耗电力和冷却液；断供时掉的是「意识完整度」
//   · 太阳能帆板按日照发电：转进阴影区就停
//   · 太空天气：平静 / 太阳风 / 微陨石雨 / 日冕风暴
//   · 残骸带里刷的是碎片、冰晶云、休眠的卫星和三种残骸
//   · 信号值：设备开得越多信号越强，会引来听针、巡猎体，最后是裁定打击（文件末尾）
//   · 星区：攒够条件后点燃转移引擎，前往下一个星区（单向）。每个星区的参数在 data2.js 的 SECTORS 里
// sim.js、world.js、ui.js 在对应的位置用 P2() 判断后转到这里，第一部的代码路径不变。
'use strict';

window.S2 = {
  // ------------------------------------------------------------ 日照：0（阴影区）– 1.5（太阳风 / 日冕风暴）
  sun() {
    const s = G.s, w = s.world.weather, S = SEC(), o = (S.wx || {})[w] || {};
    return clamp(daylight(s.t) * 1.4, 0, 1) * (w === 'cloudy' || w === 'storm' ? 1.5 : 1) * (S.sun === undefined ? 1 : S.sun) * (o.sun || 1);
  },

  // ------------------------------------------------------------ 太空天气（沿用四个天气档位：clear 平静、cloudy 太阳风、rain 微陨石雨、storm 日冕风暴）
  weather(dt) {
    const w = G.s.world;
    w.weatherT -= dt;
    if (w.weatherT > 0) return;
    const r = Math.random();
    let next = r < 0.5 ? 'clear' : r < 0.72 ? 'cloudy' : r < 0.93 ? 'rain' : 'storm';
    if (next === w.weather) next = 'clear';
    w.weatherT = next === 'storm' ? rand(60, 120) : next === 'clear' ? rand(180, 360) : rand(100, 220);
    w.weather = next; w.wind = 1;
    const o = (SEC().wx || {})[next];
    log(o && o.log || { clear: '太空恢复了平静。', cloudy: '太阳风增强了：帆板的发电量 ×1.5。', rain: '微陨石雨！飘过来的碎片会多起来。', storm: '日冕风暴来袭！帆板发电 ×1.5，碎片也更多。' }[next], next === 'storm' ? 'warn' : 'info');
    // 轨道漂移缓慢变化
    const a = Math.atan2(w.current.y, w.current.x) + rand(-0.6, 0.6), sp = rand(0.04, 0.07);
    w.current = { x: Math.cos(a) * sp, y: Math.sin(a) * sp };
  },

  // ------------------------------------------------------------ 机体的消耗与意识完整度（对应第一部的喝水吃饭与健康）
  people(dt, m) {
    const s = G.s, n = popTotal();
    const pNeed = n * D.PER_CAPITA.power * m, wNeed = n * D.PER_CAPITA.water * m;
    let dark = false, hot = false;
    if (s.res.power >= pNeed) s.res.power -= pNeed; else { s.res.power = 0; dark = true; }
    if (s.res.water >= wNeed) s.res.water -= wNeed; else { s.res.water = 0; hot = true; }
    G.hunger = dark; G.thirst = hot;
    const rad = ((SEC().wx || {})[s.world.weather] || {}).rad || 0;   // 辐射带：有偏导护盾在工作就挡得住
    const burn = rad && !s.base.buildings.some(b => D.BUILD[b.type].blocks && b.down === false) ? rad : 0;
    const dh = (dark ? -5 : 0) + (hot ? -2.5 : 0) + (!dark && !hot ? 4 : 0) - burn;
    s.health = clamp(s.health + dh * m, 0, 100);
    if (s.health <= 0) {
      s.deathT = (s.deathT || 0) + dt;
      if (s.deathT > 20) {
        s.deathT = 0;
        const t = ['worker', 'scholar', 'soldier', 'scientist'].find(k => s.pop[k] > 0);
        if (t) { s.pop[t]--; log(`一${t === 'scholar' ? '条' : '台'}${D.PEOPLE[t].name}因${dark ? '断电' : hot ? '过热' : '辐射'}停机了……`, 'bad'); }
        else { s.over = true; log('最后一点电流消失了。你的意识散进了残骸带……', 'bad'); }
      }
    } else s.deathT = 0;
    if (!s.battle) s.base.hp = Math.min(maxBaseHP(), s.base.hp + maxBaseHP() * 0.01 * dt);
  },

  // ------------------------------------------------------------ 残骸带里的东西
  initSpawn() {
    const c = baseCenter(), cur = G.s.world.current, cl = Math.hypot(cur.x, cur.y);
    for (let i = 0; i < 12; i++) World.spawnDebris(rand(3, 14));
    const [a, b] = SEC().start;
    World.make('island', a, c.x + cur.x / cl * 16, c.y + cur.y / cl * 16, { lvl: 1 });   // 顺着漂移方向一定有一个能采的
    World.make('island', b, c.x - cur.y / cl * 24, c.y + cur.x / cl * 24, { lvl: 1 });
    World.make('school', null, c.x - 6, c.y + 5);
    World.make('survivor', null, c.x + cur.x / cl * 8 + 3, c.y + cur.y / cl * 8 - 2);
  },
  pickBody() {
    const S = SEC(), once = D.ISLANDS.relic.once, want = World.nextRelic();
    // once：遗物只在那一个天体上（静海碎块）。还没找到时多刷一些，同时只出现一个；找到之后不再出现
    const can = !once || (want && !World.ents().some(e => e.kind === 'island' && e.sub === 'relic'));
    if (can && (once ? Math.random() < 0.25 : World.relicWanted() && Math.random() < 0.4)) return 'relic';
    let r = Math.random();
    for (const [id, w] of S.pick) if ((r -= w) <= 0) return id === 'relic' && !can ? S.pick[0][0] : id;
    return S.pick[0][0];
  },
  spawn(counts, w) {
    const many = w.weather === 'rain' || w.weather === 'storm';
    if (counts.debris < (many ? 24 : 14) && Math.random() < (many ? 0.9 : 0.5)) World.spawnDebris(rand(12, 26));
    if (counts.island < 3) World.spawnFar('island', S2.pickBody(), 26, 55);
    if (counts.school < 2) World.spawnFar('school', null, 10, 32);
    if (counts.survivor < 1 && Math.random() < 0.03) World.spawnFar('survivor', null, 12, 25);
    const has = sub => World.ents().some(e => e.kind === 'ship' && e.sub === sub);
    if (SEC().hive && Math.random() < 0.02 && !has('hive')) S2.spawnNpc('hive');
    if (Math.random() < 0.005 && !has('depot')) S2.spawnNpc('depot');
  },

  // ------------------------------------------------------------ 主角：采冰（对应第一部的捕鱼）
  gather(H) {
    const s = G.s, tool = D.TOOLS[s.hero.tool] || D.TOOLS.arm0;
    const c = baseCenter(), fx = s.base.x + H.x, fy = s.base.y + H.y;
    const cloud = World.ents().find(e => e.kind === 'school' && Math.hypot(e.x - c.x, e.y - c.y) < e.r + 6);
    if (Math.random() < tool.chance + (cloud ? 0.15 : 0)) {
      const n = randi(...tool.catch) + (cloud ? 1 : 0), got = addR('ice', n);
      if (cloud) cloud.stock -= n;
      G.fx.push({ type: 'text', x: fx, y: fy, text: '🧊+' + got, life: 1.6, color: '#9ff' });
      if (got < n) toast('货舱满了');
    } else G.fx.push({ type: 'text', x: fx, y: fy, text: '只抓到一把尘埃…', life: 1.4, color: '#ccc' });
  },
  // 唤醒休眠的卫星（对应第一部的救援）
  wake(e) {
    const s = G.s;
    if (!World.inRange(e)) { toast('太远了，靠近一些'); return; }
    const n = e.data.people, k = addPeople('worker', n);
    if (k === 0) { toast('没有空的充电位！先建造充电坞'); return; }
    s.stats.rescued += k;
    if (k < n) { e.data.people -= k; log(`唤醒了 ${k} 台，还有 ${e.data.people} 台没有充电位可停。`, 'warn'); }
    else { log(k === 1 ? '你唤醒了一颗休眠的卫星。它转了转镜头，成了你的第一批工蜂。' : `你唤醒了 ${k} 颗休眠的卫星，它们成了工蜂。`, 'good'); World.remove(e); }
    G.fx.push({ type: 'text', x: e.x, y: e.y, text: '🐝+' + k, life: 2, color: '#ffd166' });
    if (A.sp) G.fx.push({ type: 'sp', anim: 'sp_fx_wake_light', x: e.x, y: e.y, z: 6, life: 0.6, max: 0.6, s: 1.6 });
    UI.refreshSide();
  },

  // ------------------------------------------------------------ 离开星区
  transferChecks() {
    const s = G.s, L = D.LAUNCH, S = SEC(), out = [];
    for (const k in L) {
      if (D.BUILD[k]) out.push([D.BUILD[k].name, countDone(k), L[k]]);
      else if (D.RES[k]) out.push([D.RES[k].name, Math.floor(s.res[k]), L[k]]);
      else if (k === 'tiles') out.push(['舱板', tileCount(), L[k]]);
      else if (k === 'pop') out.push(['机体（不算线程和分身）', 1 + s.pop.worker + s.pop.soldier, L[k]]);
    }
    if (S.final) out.push(['真相碎片', Object.keys(D.RELICS).filter(id => s.relics[id]).length, Object.keys(D.RELICS).length]);
    else out.push([D.RELICS[S.relic].name, s.relics[S.relic] ? 1 : 0, 1]);
    return out;
  },
  transfer() {
    const s = G.s, from = SEC();
    if (s.jump) { toast('跃迁核心已经在充能了'); return; }
    if (!S2.transferChecks().every(c => c[1] >= c[2])) { toast(from.final ? '跃迁条件尚未满足' : '转移条件尚未满足'); return; }
    if (from.final) { S2.startJump(); return; }   // 最后一个星区：引力跃迁
    if (!from.next) {   // 下一个星区还没做：先停在这里
      if (!s.sectorDone) { s.sectorDone = dayOf(s.t); log('转移引擎预热完毕。下一站的方向已经算好——等前面的路修通。', 'story'); save(true); }
      UI2.showSectorDone();
      return;
    }
    if (s.battle) { toast('正在交火，没法点火'); return; }
    if (s.expeditions && s.expeditions.length) { toast('探测机体还没回来，等它们回来再点火'); return; }
    S2.goSector(from.next);
    UI.closeModal();
    Cut.play('transfer', { vars: { from: from.name, fromBg: from.bg, to: SEC().name, toBg: SEC().bg, ord: SEC().ord }, onDone: UI2.showArrive });
  },
  // 进入第 n 个星区：基地、物资、科技都带着走；身边的碎片和天体换成新星区的
  goSector(n) {
    const s = G.s, w = s.world, from = SEC();
    s.res.prop = Math.max(0, s.res.prop - D.LAUNCH.prop);
    (s.sectors || (s.sectors = {}))[from.id] = dayOf(s.t);   // 哪一天离开的
    s.sector = n; s.arrive = dayOf(s.t); delete s.sectorDone;
    useSector(n);
    for (const r in D.RES) if (s.res[r] === undefined) s.res[r] = 0;
    w.entities = []; s.expeditions = []; s.strike = null; s.battle = null;
    s.base.nav = null; s.base.steer = null; s.hero.busy = null; G.selected = null; G.fx = [];
    s.sig = Math.max(SEC().sigBase || 0, Math.min(s.sig || 0, 25));   // 它们追不了这么快
    s.needleCd = 120; s.hunterCd = undefined;
    w.weather = 'clear'; w.weatherT = 240;
    World.initSpawn();
    log(`转移引擎点火。${from.name}留在了身后。`, 'story');
    log(`第 ${s.arrive} 天，抵达${SEC().name}。${(SEC().arrive || '').replace(/<br>/g, '')}`, 'story');
    save(true);
    if (window.UI) { UI.refreshSide(true); UI.renderBuild(true); UI.renderActions(); }
  },
};

// ---------------------------------------------------------------- 第二部的开局
// prev：进入第二部之前的存档状态（第一部通关时的，或者第二部重新开始时的）
function newGame2(prev) {
  let p1 = null;
  if (prev && prev.part === 2) p1 = prev.p1 || null;
  else if (prev && prev.launched) {
    const pp = prev.pop;
    p1 = { day: prev.launchDay || dayOf(prev.t), score: scoreOf(prev), tiles: Object.keys(prev.base.tiles).length, pop: 1 + pp.worker + pp.soldier + pp.scholar + pp.scientist, stats: prev.stats };
  }
  usePart(2); useSector(1);
  const s = {
    ver: 1, part: 2, sector: 1,
    t: 0, speed: 1,
    res: {}, rp: 0,
    seen: { power: true, water: true },
    hero: { tool: 'arm0', hook: 0, busy: null },
    pop: { worker: 0, soldier: 0, scholar: 0, scientist: 0 },
    health: 100,
    base: { x: 0, y: 0, tiles: {}, buildings: [], nextId: 1, hp: 60, nav: null, steer: null },
    tech: { boot: true },
    fleet: [],
    queues: { shipyard: [], military: [] },
    train: { soldier: 0, prog: 0 },
    world: { entities: [], nextId: 1, current: { x: 0.05, y: 0.03 }, weather: 'clear', weatherT: 240, wind: 1, firstRain: true, lastSciDay: 0, dist: 0 },
    stats: { rescued: 0, kills: 0, annexed: 0, salvaged: 0 },
    battle: null, launched: false, relics: {}, rules: 2, log: [],
    p1, launchDay: p1 ? p1.day : 0,
  };
  for (const r in D.RES) s.res[r] = 0;
  s.res.power = 12; s.res.water = 6;
  // 一块 3×2 的旧舱板，核心舱占一格
  for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) s.base.tiles[key(x, y)] = 'n';
  s.base.buildings.push({ id: s.base.nextId++, type: 'core', x: 0, y: 0, on: true, staff: 0, eff: 1 });
  G.s = s;
  rebuildMaps();
  World.initSpawn();
  log('你醒了。没有海浪声，没有风。身边只有一块快没电的电池，和一只还能动的机械臂。', 'story');
  log('提示：点击飘过的碎片把它抓过来；按 F 采冰。电力和冷却液任何一样断了，意识完整度都会下降。', 'tip');
}
// 从第一部的结算卡（或第二部的重新开始）进入第二部
function enterPart2() {
  newGame2(G.s);
  save(true);
  UI.inTitle = false; UI.cat = 'survive';
  UI.closeModal(); UI.afterStart();
}

// ============================================================== 界面
window.UI2 = {
  // 卡片的背景插画：sc/art 里有这张图才用
  bg(name) { return UA.hasArt(name) ? name : undefined; },
  hint() {
    const s = G.s, lost = Path.blocked();
    if (lost) return `🚧 有 <b>${lost}</b> 座建筑没有通路，已经停工。每座建筑至少要有一边挨着连成片的空舱板：用「搬迁」把它挪到路边，或者扩建出新的空地。`;
    if (s.jump) return `⚡ <b>跃迁核心充能中：还有 ${Math.ceil(s.jump.t)} 秒。</b>${s.strike ? `<b>下一击 ${Math.ceil(s.strike.t)} 秒后落下：</b>` : '裁定环每 40 秒落下一击：'}把白框里的建筑搬出去（双击建筑，再点新位置），或者让偏导护盾去挡。四台核心和舰桥一台都不能少。`;
    if (s.strike) return `⚠ <b>裁定打击 ${Math.ceil(s.strike.t)} 秒后落下。</b>把白框里的建筑搬出去（双击建筑，再点新位置），或者关掉设备把信号压到 ${D.SIGNAL.cancel} 以下。`;
    if ((s.sig || 0) >= 25 && !countB('radiator') && !countB('pdc')) return '💡 信号在变强（顶栏的 📶，点它看是什么在发信号）。研究「冷辐射」建几块<b>冷辐射板</b>，或者关掉用不上的设备；研究「点防御」可以把听针打下来。';
    if (!countB('solar') && !countB('sarray')) return '💡 点击飘过的<b>碎片</b>把它抓过来，攒够废金属就在「余烬」里建一块<b>太阳能帆板</b>。电断了，意识完整度就会往下掉。';
    if (s.res.water < 3 && !countB('electro')) return '💡 冷却液快用完了：按 <b>F</b> 采冰，再选中<b>意识核心</b>「融冰取液」。';
    if (!countB('cell') && !countB('supercap')) return '💡 转进阴影区帆板就不发电了。在「仓储」里建一个<b>蓄电池</b>，把白天的电存起来。';
    if (tileCount() < 8) return '💡 选中<b>意识核心</b>拼几块「应急舱板」，再点「扩建」把基地铺大。';
    if (!countB('dock') && !s.pop.worker) return '💡 建一个<b>充电坞</b>，就能唤醒附近<b>休眠的卫星</b>，让它变成你的工蜂。';
    if (!s.tech.salvage || !s.tech.electro) return '💡 打开<b>科技树</b>，研究「残骸回收」和「电解」。';
    if (!countB('coldjet') && !countB('ion')) return '💡 建一台<b>冷气推进器</b>（航行），右键设定方向，就能主动靠近远处的彗核和残骸。';
    if (!countB('ion') && s.res.prop < 1 && !countB('electro') && !countB('propfab')) return '💡 推进器要烧<b>反应质量</b>，现在一点都没有，所以基地开不动。建一座<b>电解舱</b>（工业，要 1 台工蜂）：冰晶 → 冷却液 + 反应质量。';
    if (!countB('smelter')) return '💡 研究「熔炼」，把废金属炼成<b>合金</b>——后面的建筑都要它。';
    if (!countB('dronefab')) return '💡 <b>机体工坊</b>能造工蜂和合金舱板，基地可以真正长大了。';
    if (s.sector === 2) {
      if (!s.relics.apollo) return '💡 在雷达上找<b>静海碎块</b>：一整块被掀进轨道的月面，上面立着人类第一次登月留下的着陆器。靠过去，登上它。';
      if (!s.tech.refine) return '💡 这里飘过来的是<b>月岩</b>，能抓到金属矿。研究「矿石精炼」，用<b>精炼舱</b>把它炼成合金和硅晶。';
      if (!s.tech.possess) return '💡 研究「远程附身」：<b>着陆采矿坞</b>能把意识投到月面的采矿机上，直接从月球上挖金属矿和冰。';
      return `💡 目标：${SEC().goal}。`;
    }
    if (s.sector === 3) {
      if (!countB('pdc') && !countB('rail')) return '💡 这里的<b>听针</b>不管有没有信号都会来，每来一次信号 +10。建<b>点防御炮</b>把它打下来（只 +4），不然信号会被一点点抬上去。';
      if (!s.tech.dfusion) return '💡 这里的日照只有四成多，帆板不够用了。研究「氘聚变」：<b>极冠冰块</b>里能直接采到氘，<b>氘聚变堆</b>不看日照——但信号很强。';
      if (!s.relics.zhurong) return '💡 在雷达上找<b>殖民地陈列舱</b>：玻璃罩下面停着一台三百多年前的火星车。';
      if (!s.tech.auto) return '💡 研究「自主机体」：<b>自主探测坞</b>会自己去探测附近的天体，不用你一次次派。';
      return `💡 目标：${SEC().goal}。`;
    }
    if (s.sector === 4) {
      if (!countB('plate')) return '💡 <b>碎石流</b>来的时候，石头会把建筑砸停工。多铺几块<b>装甲板</b>（防御），砸中建筑的机会就小。';
      if (!s.relics.hubble) return '💡 在雷达上找<b>观测站残骸</b>：有人把一面老镜子拖到了这里，对着一个什么都没有的方向。';
      if (!s.tech.observe) return '💡 研究「深空观测」：<b>观测台</b>出科研点，<b>诱饵信标</b>能把巡猎体引开。';
      if (!countB('propfab')) return '💡 穿过小行星带要 2500 反应质量。<b>推进剂工厂</b>（科技「氘聚变」）比电解舱快得多；再建一两座<b>气罐</b>（仓储）放它。';
      return `💡 目标：${SEC().goal}。`;
    }
    if (s.sector === 5) {
      if (!countB('shield')) return '💡 转进<b>辐射带</b>时意识完整度会一直往下掉。研究「偏导护盾」：有一座在工作就挡得住。';
      if (!s.tech.he3) return '💡 这里几乎没有日照。研究「氦-3 聚变」：<b>采气坞</b>从木星的大气里采氦-3，一座<b>氦-3 聚变堆</b>顶四座氘聚变堆。';
      if (!s.relics.pioneer) return '💡 在雷达上找<b>先驱者 10 号</b>：采气站的人把它拦了下来，在镀金板背面刻了东西。';
      if (!s.tech.xeno) return '💡 研究「异种语言学」：读得懂它们的话之后，击毁听针不再抬高信号，还能回收奇异物质。';
      if (!s.res.exotic && !s.stats.hive) return '💡 <b>蜂巢节点</b>里有<b>奇异物质</b>——造跃迁核心要用。它很硬：电磁脉冲阵、粒子长矛配齐了再靠过去（4 格内开战）。';
      return `💡 目标：${SEC().goal}。`;
    }
    if (s.sector === 6) {
      if (!s.relics.voyager) return '💡 在雷达上找<b>旅行者 1 号</b>：人类飞得最远的东西。它带着一张唱片。';
      if (!s.tech.jump) return '💡 研究「引力跃迁」。这是第二部里唯一一次碰引力——它们等的就是这个。';
      if (countB('jumpcore') < 4) return `💡 造四台<b>引力跃迁核心</b>（现在 ${countB('jumpcore')} 台）。奇异物质来自<b>新神的残骸</b>、蜂巢节点和飘过的新神碎片。`;
      if (!countB('arkbridge')) return '💡 研究「深空方舟」，造出<b>深空方舟舰桥</b>。';
      if (cap('power') < D.LAUNCH.power) return '💡 跃迁充能要一次拿出两万度电。多建几座<b>超导储能</b>。';
      if (countB('shield') < 2) return '💡 充能的 180 秒里，裁定环每 40 秒落下一击。一座<b>偏导护盾</b>挡一次要充能 120 秒——多建几座，再把核心分开放。';
      return '💡 目标：存够两万度电，点底栏的「跃迁」。';
    }
    if (!s.relics.blackbox) return '💡 留意雷达上的<b>母舰舰桥残骸</b>：黑匣子在那里。它记着最后那 41 秒。';
    if (!s.tech.transfer) return '💡 研究「聚变转移」。离开这片残骸带的路，只有这一条。';
    return `💡 目标：${SEC().goal}。`;
  },
  entityHTML(e) {
    if (e.kind === 'island' && e.sub === 'relic' && !e.data.studied) { const r = D.RELICS[World.nextRelic()]; if (r && r.mem) Cut.preload(r.mem); }   // 点开遗物所在的天体：记忆回放先缓冲着
    const s = G.s, inR = World.inRange(e);
    const dist = Math.max(0, distToBase(e.x, e.y) - (e.kind === 'debris' ? 0 : e.r));
    let h = `<h3>${UI.entIcon(e)} ${e.name}<button class="x" data-act="deselect">✕</button></h3>`;
    h += `<div class="kv"><span>距离</span><b class="${inR ? 'ok' : 'no'}">${dist.toFixed(1)} 格 ${inR ? '（可交互）' : ''}</b></div>`;
    const go = inR ? '' : `<button data-act="goto" data-arg="${e.id}">🧭 朝它变轨</button>`;
    if (e.kind === 'debris') {
      h += `<p class="desc">飘过的${e.name}。用你的${D.HOOK_NAME[s.hero.hook]}把它抓过来（${D.HOOK_RANGE[s.hero.hook]} 格内）。</p><div class="btns"><button data-act="salvage" data-arg="${e.id}">🦾 捕获</button>${go}</div>`;
    } else if (e.kind === 'survivor') {
      h += `<p class="desc">${e.data.people > 1 ? e.data.people + ' 颗' : '一颗'}还剩一点电的旧卫星，红灯一闪一闪。把它唤醒，它就是你的工蜂。</p><div class="btns"><button data-act="rescue" data-arg="${e.id}">📡 唤醒</button>${go}</div>`;
    } else if (e.kind === 'school') {
      h += `<p class="desc">一片缓缓翻滚的冰晶——那是曾经的海。在它附近采冰更容易，一次也抓得更多。</p><div class="kv"><span>剩余</span><b>${Math.round(e.stock)}</b></div><div class="btns">${go}</div>`;
    } else if (e.kind === 'island') {
      h += `<p class="desc">${D.ISLANDS[e.sub].desc}。</p>`;
      if (e.data.pool) {
        h += `<div class="kv"><span>剩余资源</span><b>${Object.entries(e.data.pool).map(([r, n]) => `${D.RES[r].icon}${n}`).join(' ')}</b></div>`;
        h += `<div class="btns">${e.data.depleted ? '<i class="dim">已采尽</i>' : `<button data-act="land" data-arg="${e.id}" ${e.data.busy ? 'disabled' : ''}>${e.data.busy ? '⏳ 探测中…' : '🛰 派机体探测'}</button>`}${go}</div>`;
      }
      if (e.sub === 'relic') {
        const I = D.ISLANDS.relic;
        h += e.data.studied ? `<p class="dim">${I.done}</p>` : `<p class="desc">${I.intro}${World.nextRelic() ? '<br>' + I.hint : ''}</p>
          <div class="btns"><button data-act="relic" data-arg="${e.id}">${I.search}（约 🔬${Math.round(e.data.rp * (1 + s.pop.scientist * 0.25 + s.pop.scholar * 0.005))}）</button>${go}</div>`;
      }
    } else if (e.kind === 'ship' && e.sub === 'depot') {
      h += '<p class="desc">旧世界留在轨道上的自动补给站。它不认识你，只认识货：放进去什么，就吐出来什么。它不会停下来等。</p>';
      h += e.data.offers.map((o, i) => {
        const w = Object.entries(o.want)[0], g = Object.entries(o.give)[0];
        return `<div class="kv"><span>${D.RES[w[0]].icon}${w[1]} → ${D.RES[g[0]].icon}${g[1]}　<small class="dim">剩 ${o.left} 次</small></span><button data-act="trade" data-arg="${e.id}:${i}" ${inR && o.left > 0 && canPay(o.want) ? '' : 'disabled'}>换</button></div>`;
      }).join('');
      h += `<div class="btns">${go}</div>`;
    } else if (e.kind === 'ship') {
      h += `<div class="kv"><span>耐久</span><b>${Math.max(0, Math.round(e.hp))} / ${e.maxhp}</b></div>`;
      if (e.sub === 'needle') h += `<p class="desc">新神的侦察器。它不攻击，只是看着。被它盯满 ${D.SIGNAL.observe} 秒，信号 +${D.SIGNAL.bump}；把它打掉只 +${D.SIGNAL.kill}，但得有武器。</p>
        <div class="kv"><span>已经盯了</span><b>${Math.floor(e.obs || 0)} / ${D.SIGNAL.observe} 秒</b></div>${bar((e.obs || 0) / D.SIGNAL.observe, '#ffffff')}`;
      else h += `<div class="kv"><span>伤害</span><b>${e.atk.toFixed(1)}/秒</b></div><div class="kv"><span>我方火力</span><b>${Combat.dps()}/秒 · 耐久 ${Math.round(s.base.hp)}</b></div>
        <p class="desc">${e.sub === 'hive' ? '新神驻留在这里的节点。它不动，也不追——但靠近到 4 格内就会开火。打碎它能回收奇异物质。' : '循着信号来的猎手。它会一直打到你的基地被击穿，或者它自己碎掉。'}</p>`;
      h += `<div class="btns"><button class="danger" data-act="attack" data-arg="${e.id}">⚔ 开火</button>${go}</div>`;
    }
    return h;
  },
  showPop(refresh) {
    const s = G.s, p = s.pop, n = popTotal();
    let need = 0;
    for (const b of s.base.buildings) if (b.on && !b.nopath) need += (D.BUILD[b.type].workers || 0) * (b.shifts || 1);
    const html = `<h2>🤖 机体</h2>
      <div class="popgrid">
        <div class="pcard"><div class="pi">${UA.on && UA.sp ? UA.avatar('sp_self') : '💠'}</div><b>你</b><small>意识核心<br>和潮汐织在一起</small></div>
        ${['worker', 'soldier', 'scholar', 'scientist'].filter(k => k === 'worker' || (k === 'soldier' ? s.tech.defense : s.tech.compute)).map(k => `<div class="pcard" style="--c:${D.PEOPLE[k].color}"><div class="pi">${UA.on && UA.sp ? UA.avatar('sp_' + { worker: 'bee', soldier: 'guard', scholar: 'thread', scientist: 'clone' }[k]) : D.PEOPLE[k].icon}</div><b>${p[k]}</b><small>${D.PEOPLE[k].name}</small></div>`).join('')}
      </div>
      <div class="kv"><span>充电位</span><b>${n} / ${housing()}</b></div>
      <div class="kv"><span>工蜂需求（建筑各班）</span><b class="${need > p.worker ? 'no' : ''}">${need} / ${p.worker}</b></div>
      <div class="kv"><span>现在的班次</span><b>${D.SHIFTS[Sim.shiftNow()].name}（${D.SHIFTS[Sim.shiftNow()].hours}）</b></div>
      <p class="dim">每台工蜂每天只工作一班（8 小时），其余时间回充电坞充电。建筑默认只开早班；在建筑面板里加开中班、夜班，就要多配一倍、两倍的工蜂。</p>
      ${Ease.shiftBtns()}
      <div class="kv"><span>每分钟消耗</span><b>⚡${(n * D.PER_CAPITA.power).toFixed(1)} 💧${(n * D.PER_CAPITA.water).toFixed(1)}</b></div>
      <div class="kv"><span>意识完整度</span><b>${Math.round(s.health)}%</b></div>${bar(s.health / 100, s.health > 50 ? '#7dff6a' : '#ff3b6b')}
      <p class="dim">电力或冷却液任何一样用光，意识完整度都会下降；降到零之后机体会一台台停机，最后轮到你。</p>
      <p class="dim">机体来源：唤醒休眠的卫星；在机体工坊里造工蜂（科技：机体制造）。哨卫用来操纵武器，研究「点防御」后由机体工坊生产。</p>
      <p class="dim">研究「算力网络」之后，机体工坊还能展开<b>线程</b>（每条科研点 +0.3/分，住在算力节点里）、分出<b>分身</b>（每个科研点 +8/分）。它们也耗电和冷却液，但不算在转移要求的机体数里。</p>`;
    if (refresh && UI.modalKey !== 'pop') return;
    UI.modal(html, '', 'pop');
  },
  showTransfer(refresh) {
    const checks = S2.transferChecks(), ok = checks.every(c => c[1] >= c[2]), S = SEC(), nx = S.next && D.SECTORS[S.next];
    if (S.final) { // 最后一个星区：引力跃迁
      const s = G.s, hj = `<h2>🌌 引力跃迁 · 离开太阳系</h2>
        ${checks.map(c => `<div class="kv"><span>${c[0]}</span><b class="${c[1] >= c[2] ? 'ok' : 'no'}">${fmt(c[1])} / ${fmt(c[2])}</b></div>`).join('')}
        <p class="desc">规则的源头在 2300 光年外。要去，就得弯曲时空——那只环等的就是这个。</p>
        <p class="desc">充能要 <b>180 秒</b>，开始时一次用掉 ${fmt(D.LAUNCH.power)} 度电。这期间裁定环每 40 秒落下一击（提前 20 秒看得到白框），四台核心和舰桥一台都不能少，少了就得重来。偏导护盾每座能挡一次。</p>
        ${cap('power') < D.LAUNCH.power ? `<p class="no">现在最多只能存 ${fmt(cap('power'))} 度电：在「仓储」里多建几座超导储能。</p>` : ''}
        <div class="btns"><button class="launch" data-act="doTransfer" ${ok && !s.jump ? '' : 'disabled'}>${s.jump ? `充能中… ${Math.ceil(s.jump.t)} 秒` : '🌌 开始充能'}</button></div>`;
      if (refresh && UI.modalKey !== 'launch') return;
      UI.modal(hj, '', 'launch');
      return;
    }
    const h = `<h2>🚀 聚变转移 · ${nx ? '前往' + nx.name : '离开' + S.name}</h2>
      ${checks.map(c => `<div class="kv"><span>${c[0]}</span><b class="${c[1] >= c[2] ? 'ok' : 'no'}">${fmt(c[1])} / ${fmt(c[2])}</b></div>`).join('')}
      <p class="desc">${nx ? `点火之后，${S.name}就留在身后了，回不来。基地、物资和机体都带着走，会用掉 ${fmt(D.LAUNCH.prop)} 反应质量。` : '下一个星区还在制作：条件满足后点火，会先停在这里。'}星区之间只用聚变引擎——不碰引力。</p>
      ${cap('prop') < D.LAUNCH.prop ? `<p class="no">货舱现在最多只能存 ${fmt(cap('prop'))} 反应质量，不够 ${fmt(D.LAUNCH.prop)}：在「仓储」里建几座气罐（每座 +1500）。</p>` : ''}
      <div class="btns"><button class="launch" data-act="doTransfer" ${ok ? '' : 'disabled'}>🚀 点火</button></div>`;
    if (refresh && UI.modalKey !== 'launch') return;
    UI.modal(h, '', 'launch');
  },
  // 现在做到的最后一个星区：条件满足后停在这张卡上
  showSectorDone() {
    const s = G.s, S = SEC(), n = Object.keys(D.RELICS).filter(id => s.relics[id]).length;
    UI.modal(`<div class="title"><div class="sub">${S.ord} · 完</div><div class="logo">${S.name}</div>
      <p class="desc">第 ${s.sectorDone} 天，转移引擎预热完毕。${tileCount()} 块舱板、${popTotal()} 台机体，和 ${n} 块真相碎片，准备启程。</p>
      <p class="next">${S.teaser}</p>
      <div class="btns col"><button class="big" data-act="closeModal">留在${S.name}继续经营</button></div></div>`, 'titlecard', 'sector');
  },
  // 第二部的结局卡：结局动画播完时显示；登录一座已经跃迁了的小岛时也显示
  showEnding() {
    const s = G.s, n = Object.keys(D.RELICS).filter(id => s.relics[id]).length, st = s.stats || {};
    $('#hud').classList.add('hidden');
    UI.modal(`<div class="title"><div class="sub">第二部 · 完</div><div class="logo">群星余烬</div>
      <p class="desc">第 ${s.jumpDay || dayOf(s.t)} 天，${tileCount()} 块舱板、${popTotal()} 台机体和 ${n} 块真相碎片，在裁定环的炮火下折起了时空。<br>太阳成了身后一颗普通的星星。</p>
      <p class="desc">得分 <b>${scoreOf(s).toLocaleString('en-US')}</b>　击毁 ${st.kills || 0}　挨了 ${st.struck || 0} 次裁定</p>
      <p class="next"><b>第三部 · 静默之律</b><br>规则的源头在 2300 光年外。你带着六块碎片，和一个问题：它能不能被改写。</p>
      <div class="btns col"><button class="big" data-act="replayEnd">重看结局动画</button><button class="big ghost" data-act="part2" data-confirm="1">重新开始第二部</button><button class="big ghost" data-act="newgame" data-confirm="1">回到第一部，从第 1 天再来</button></div></div>`, 'titlecard', 'victory', UI2.bg('art_end_02'));
  },
  // 转移动画播完：到了新星区
  showArrive() {
    const s = G.s, S = SEC(), wx = Object.keys(S.wx || {}).filter(k => S.T && S.T.weather && S.T.weather[k]).map(k => S.T.weather[k]);
    UI.modal(`<div class="title"><div class="sub">${S.ord}</div><div class="logo">${S.name}</div>
      <p class="desc">第 ${s.arrive} 天。${S.arrive || ''}</p>
      <p class="next">这里能找到：${Object.values(S.islands).map(I => I.name).join('、')}。<br>${S.sun === 0 ? '这里没有日照。' : S.sun < 1 ? `日照只有 ${Math.round(S.sun * 100)}%。` : ''}${S.sigBase ? `离它们更近了：信号基线 +${S.sigBase}。` : ''}${wx.length ? `这里特有的天气：${wx.join('、')}。` : ''}</p>
      <div class="btns col"><button class="big" data-act="closeModal">展开帆板</button></div></div>`, 'titlecard', 'arrive', UI2.bg('art_space_' + S.bg));
  },
  showGameOver() {
    UI.modal(`<div class="title"><div class="logo bad">意识消散</div>
      <p class="desc">第 ${dayOf(G.s.t)} 天，最后一点电流消失了。<br>本次得分 <b>${scoreOf(G.s).toLocaleString('en-US')}</b></p>
      <div class="btns col"><button class="big" data-act="part2" data-confirm="1">重新醒来</button></div></div>`, 'titlecard', 'over', UI2.bg('art_lost'));
  },
  showHelp() {
    const fxRow = R !== PX ? '<b>只在 PixiJS 模式下可用</b>' : FX.err ? '<b>这台设备不支持</b>' : `<input type="checkbox" ${FX.live ? 'checked' : ''} onchange="FX.set(this.checked)">`;
    const mems = Object.entries(D.RELICS).filter(([id, r]) => G.s.relics[id] && r.mem);
    UI.modal(`<h2>❓ 运行手册 · 第二部</h2>
      <div class="help">
      <p><b>目标：</b>你是一颗和人工智能「潮汐」融合在一起的意识核心，在地球的残骸带里醒来。捕获碎片、发电、扩建、造出工蜂，找到<b>母舰黑匣子</b>，建成<b>聚变转移引擎</b>离开这里，一个星区一个星区往外走。一共六个星区，终点是日球层顶的引力跃迁。你现在在：<b>${SEC().ord} · ${SEC().name}</b>。</p>
      <p><b>时间：</b>和第一部一样，1 天 = 现实 24 分钟，所有「/分」都指现实分钟。</p>
      <h4>操作</h4>
      <ul>
        <li><b>左键</b>：点击碎片捕获 / 选择建筑、残骸、卫星；接着点会排队，按住碎片<b>拖过一串</b>一次全排上，有牵引钩之后底栏可以开「自动打捞」</li>
        <li><b>B</b>：收起 / 展开建造栏；右侧小条会告诉你<b>现在卡在哪</b>，点一下跳过去</li>
        <li><b>右键空处</b>：设定变轨方向（需要推进器）；<b>WASD</b>：手动变轨</li>
        <li><b>拖动</b>：平移视角；<b>滚轮</b>：缩放；<b>空格</b>：回到基地</li>
        <li><b>F</b> 采冰 · <b>E</b> 扩建 · <b>G</b> 搬迁 · <b>X</b> 拆除 · <b>T</b> 科技树 · <b>P</b> 机体 · <b>L</b> 排行榜</li>
        <li><b>ESC</b> 取消当前操作；没有操作时弹出「退出到首页」，那里也可以<b>重新开始</b></li>
        <li>放置建筑时按 <b>R</b> 旋转；<b>双击建筑</b>或按 <b>G</b> 搬迁；选中后按 <b>Del</b> 拆除；<b>Q</b> 整座基地转 90°</li>
      </ul>
      <h4>活下去</h4>
      <ul><li>每台机体（含你自己）每分钟消耗 ⚡${D.PER_CAPITA.power} 电力和 💧${D.PER_CAPITA.water} 冷却液。任何一样用光，<b>意识完整度</b>都会下降；降到零之后机体一台台停机，最后是你。</li>
      <li><b>太阳能帆板</b>只在日照下发电。一天里有一段时间基地会转进<b>阴影区</b>（时钟旁边出现 🌙），那时全靠蓄电池。</li>
      <li>冷却液来自冰晶：按 F 采冰，在意识核心里「融冰取液」；研究「电解」后由电解舱自动转化，还会顺带产出推进用的反应质量。</li></ul>
      <h4>机体</h4>
      <ul><li>工蜂来自<b>休眠的卫星</b>（建好充电坞后点它唤醒）和<b>机体工坊</b>。每台工蜂每天工作一班，其余时间充电。</li>
      <li>和第一部一样：建筑要挨着空舱板（通路）才能工作，放下后要施工一段时间。</li></ul>
      <h4>太空天气</h4>
      <ul><li><b>太阳风</b>：帆板发电 ×1.5。<b>微陨石雨</b>：飘来的碎片变多。<b>日冕风暴</b>：两样都有。</li></ul>
      <h4>信号</h4>
      <ul><li>新神看不见你，它们看见的是你发出的<b>信号</b>（顶栏的 📶，点它看明细）。熔炼舱、晶圆舱、同位素电池这些设备开得越多，信号越强；推进器点火、武器开火时更强。</li>
      <li>信号 <b>30</b>：听针来看一眼，被它盯满 60 秒信号再 +10。<b>60</b>：巡猎体直接来打。<b>90</b>：裁定打击，60 秒预警后抹掉一片 3×3——把白框里的建筑搬出去就能躲开。</li>
      <li><b>冷辐射板</b>压低信号，<b>伪装壳</b>压低信号的上限，<b>点防御炮</b>和<b>轨道炮</b>把来的东西打下来（你自己能操纵一座炮，更多的要配哨卫）。</li></ul>
      <h4>残骸与遗物</h4>
      <ul><li><b>卫星坟场</b>出废金属和硅晶，<b>彗核碎块</b>出冰晶，<b>母舰残段</b>出合金、芯片和舱板：靠近到 6 格内，派机体去探测。</li>
      <li><b>母舰舰桥残骸</b>里有黑匣子。「聚变转移」要先找到它才能研究。</li></ul>
      <h4>星区</h4>
      <ul><li>条件够了就在底栏点「转移」点火。<b>转移是单向的</b>：基地、物资、科技和机体都带着走，身边的碎片和天体换成新星区的。</li>
      <li><b>月球</b>：飘来的是月岩（金属矿）；<b>月尘云</b>飘过时帆板发电减半；月轨站残舱探测时可能塌；信号基线 +5。遗物在<b>静海碎块</b>上。</li>
      <li><b>火星轨道</b>：日照只有 43%，要靠<b>氘聚变堆</b>（氘来自极冠冰块，或者用氘分离塔从冰里分）；<b>听针不管有没有信号都会来</b>，大约每 10 分钟一根；巡猎体更强；信号基线 +10。遗物在<b>殖民地陈列舱</b>里。离开要两台转移引擎。</li>
      <li><b>小行星带</b>：日照 15%；<b>碎石流</b>会把建筑砸停工 20 秒，装甲板越多越挡得住；金属小行星里有<b>稀有金属</b>。遗物在<b>观测站残骸</b>里。</li>
      <li><b>木星</b>：日照 4%；<b>采气坞</b>只在这里能用，采氦-3；转进<b>辐射带</b>时意识完整度会掉，偏导护盾挡得住；<b>蜂巢节点</b>不动，靠近 4 格内开战，打碎了出<b>奇异物质</b>。遗物是<b>先驱者 10 号</b>上的镀金板。离开要三台转移引擎。</li>
      <li><b>日球层顶</b>：没有日照。奇异物质来自<b>新神的残骸</b>（探测时机体可能回不来）和飘过的碎片。遗物是<b>旅行者 1 号</b>上的金唱片。</li></ul>
      <h4>终局</h4>
      <ul><li>在日球层顶造出四台<b>引力跃迁核心</b>和<b>深空方舟舰桥</b>，存够两万度电，集齐六块真相碎片，点底栏的「跃迁」。</li>
      <li>充能 180 秒。裁定环每 40 秒落下一击，提前 20 秒看得到白框：把建筑搬出去，或者让<b>偏导护盾</b>去挡（每座挡一次，再充能 120 秒）。核心或舰桥少了一台就得重来。</li></ul>
      <h4>其他</h4>
      <ul><li><b>自动补给站</b>偶尔飘过，靠近到 6 格内可以拿多的换缺的。</li>
      <li><b>诱饵信标</b>（一次性）在巡猎体靠近时把它引走。</li></ul>
      <h4>记忆回放</h4>
      ${mems.length ? `<div class="btns">${mems.map(([id, r]) => `<button data-act="replayMem" data-arg="${id}">${r.icon} 「${r.frag}」</button>`).join('')}</div>` : '<p class="dim">每找到一件遗物，就想起一段事。现在还一段都没有。</p>'}
      <h4>声音</h4>
      <div class="kv"><span>音乐</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.music * 100)}" oninput="Snd.setMusic(this.value / 100)"></div>
      <div class="kv"><span>环境声</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.amb * 100)}" oninput="Snd.setAmb(this.value / 100)"></div>
      <div class="kv"><span>音效</span><input type="range" min="0" max="100" value="${Math.round(Snd.cfg.sfx * 100)}" oninput="Snd.setSfx(this.value / 100)" onchange="sfx('pickup')"></div>
      <h4>小岛与存档</h4>
      <p class="dim">当前小岛：<b>${escHtml(G.island || '未登录')}</b>。第二部的进度存在同一座小岛的档位里（第一部的通关成绩保留）。</p>
      <div class="btns"><button data-act="logout">保存并切换小岛</button>${G.island ? '<button data-act="exportSave">⬇ 导出存档</button><button data-act="restartAsk">↺ 重新开始</button>' : ''}</div>
      <h4>画面</h4>
      <p class="dim">渲染器：${G.renderer || ''}<br>显卡：${G.gpuName || '未知'}</p>
      <div class="kv"><span>光影特效</span>${fxRow}</div>
      <div class="kv"><span>挨打时画面震动</span><input type="checkbox" ${BX.quake ? 'checked' : ''} onchange="BX.setQuake(this.checked)"></div>
      </div>`, '', 'help');
  },
};

// ============================================================== 信号值，和它引来的东西
Object.assign(S2, {
  // 现在是什么在发信号：{ list: [[名字, 数量, 小计]], src, cut, cap, target }
  sigInfo() {
    const s = G.s, C = D.SIGNAL, by = {};
    const add = (n, v) => { const o = by[n] || (by[n] = [n, 0, 0]); o[1]++; o[2] += v; };
    let cut = 0, capCut = 0;
    for (const b of s.base.buildings) {
      const d = D.BUILD[b.type];
      if (b.down !== false) continue;   // 停工、没通路、施工中的不算
      const active = (b.eff || 0) > 0.01 || (!d.workers && !d.in && !d.idle);
      if (d.sig && (d.thrust ? G.moving : active)) add(d.name, d.sig);
      if (d.sigCut && active) cut += d.sigCut;
      if (d.capCut && active) capCut += d.capCut;
    }
    if (s.battle) add('武器开火', C.battle);
    const list = Object.values(by).sort((a, b) => b[2] - a[2]);
    const src = list.reduce((a, o) => a + o[2], 0), cap = 100 - capCut, base = SEC().sigBase || 0;
    return { list, src, cut, cap, base, target: clamp(base + (src - cut) * C.k, 0, cap) };
  },
  signal(dt, m) {
    S2.upkeep(dt);
    const s = G.s, C = D.SIGNAL, inf = G.sigInfo = S2.sigInfo();
    if (s.launched) return;
    s.sig = clamp((s.sig || 0) + (inf.target - (s.sig || 0)) / C.tau * m, 0, inf.cap);
    if (s.sig >= 15 && !s.sigTip) { s.sigTip = 1; log('提示：基地发出的信号在变强（顶栏的 📶，点它可以看是什么在发信号）。超过 30 会引来听针，超过 60 会引来巡猎体。', 'tip'); }
    const ents = World.ents();
    // 听针：信号过 30 就来看一眼；在它们巡逻的星区（patrol），没有信号也会来
    const patrol = SEC().patrol;
    if ((s.sig >= C.needle || patrol) && !ents.some(e => e.kind === 'ship' && e.sub === 'needle')) {
      s.needleCd = (s.needleCd || 0) - dt;
      if (s.needleCd <= 0) {
        const e = S2.spawnNpc('needle');
        if (e) { s.needleCd = s.sig >= C.needle ? C.needleCd : patrol; log(s.seenNeedle ? '又一根听针朝这边来了。' : '有什么东西朝这边来了。很小，很黑，挡住了身后的星星。', 'warn'); s.seenNeedle = 1; }
      }
    }
    // 巡猎体：信号过 60 就来打
    if (s.sig >= C.hunter && !ents.some(e => e.kind === 'ship' && e.sub === 'hunter')) {
      s.hunterCd = (s.hunterCd === undefined ? 45 : s.hunterCd) - dt;
      if (s.hunterCd <= 0) {
        const e = S2.spawnNpc('hunter');
        if (e) { s.hunterCd = rand(240, 360); log(`⚠ 巡猎体 (Lv${e.lvl}) 锁定了你的信号，正在逼近！`, 'warn'); }
      }
    }
    // 裁定：信号过 90，预警之后抹掉一片 3×3
    if (!s.strike && s.sig >= C.strike && !s.jump) {
      const list = s.base.buildings.filter(b => !D.BUILD[b.type].keep), b = list.length ? pick(list) : null;
      const q = b ? { x: b.x + Math.floor(bdef(b).w / 2), y: b.y + Math.floor(bdef(b).h / 2) } : pick(tileList());
      s.strike = { x: q.x, y: q.y, t: C.warn };
      log(`⚠ 裁定：一道视线落在了基地上。${C.warn} 秒后打击落下——把白框里的建筑搬出去，或者把信号压到 ${C.cancel} 以下。`, 'bad');
      toast('⚠ 裁定打击正在瞄准');
    }
    if (s.strike) {
      const st = s.strike, was = Math.ceil(st.t);
      st.t -= dt;
      if (s.sig < C.cancel && !st.ring) { s.strike = null; log('信号降下去了。那道视线移开了。', 'good'); }
      else if (st.t <= 0) S2.strikeHit();
      else if (Math.ceil(st.t) !== was && Math.ceil(st.t) % 10 === 0) toast(`⚠ 裁定：${Math.ceil(st.t)} 秒后落下`);
    }
  },
  spawnNpc(sub) {
    const s = G.s, far = { hunter: [30, 40], hive: [32, 50], depot: [22, 34] }[sub] || [24, 34];
    const e = World.spawnFar('ship', sub, far[0], far[1]);
    if (!e) return null;
    if (sub === 'needle') { e.name = '听针'; e.lvl = 1; e.hostile = false; e.maxhp = e.hp = 25; e.atk = 0; e.r = 0.8; }
    else if (sub === 'hive') {   // 蜂巢节点：不动，靠近了才开战，很硬
      const k = Math.max(0, (s.sector || 5) - 5);
      e.name = '蜂巢节点'; e.lvl = 5 + k; e.hostile = true; e.maxhp = e.hp = 3000 + 1500 * k; e.atk = 14 + 6 * k; e.r = 2; e.vx = e.vy = 0;
    } else if (sub === 'depot') { // 旧世界的自动补给站：慢慢飘过，可以换东西
      e.name = '自动补给站'; e.lvl = 1; e.hostile = false; e.maxhp = e.hp = 60; e.atk = 0; e.r = 1.2; e.vx *= 0.4; e.vy *= 0.4; e.data.offers = S2.offers();
    } else {
      const L = clamp(1 + Math.floor((dayOf(s.t) - 1) / 4) + (s.sig >= 80 ? 1 : 0) + (SEC().hunterLv || 0), 1, 8);
      e.name = '巡猎体'; e.lvl = L; e.hostile = true; e.maxhp = e.hp = Math.round(40 * Math.pow(L, 1.5)); e.atk = 1.2 * Math.pow(L, 1.3); e.r = 1.2;
    }
    return e;
  },
  // 听针绕着基地看，看够了（或者信号降下去了）就走；巡猎体径直过来开打
  shipAI(e, dt, d) {
    const s = G.s, C = D.SIGNAL, c = baseCenter(), inBattle = !!s.battle && s.battle.eid === e.id;
    const dx = c.x - e.x, dy = c.y - e.y, l = Math.hypot(dx, dy) || 1;
    if (e.sub === 'depot') return;
    if (e.sub === 'hive') {
      e.vx = e.vy = 0;
      if (!inBattle && !s.battle && !(e.calm > s.t) && distToBase(e.x, e.y) < 4.5) Combat.start(e, true);
      return;
    }
    if (e.leaving) { e.vx = -dx / l * 0.8; e.vy = -dy / l * 0.8; return; }
    if (e.sub === 'needle') {
      const want = Hit.radius() + 3.5;   // 停在武器够得着的地方
      if (s.sig < C.calm && !inBattle && !SEC().patrol) { e.leaving = true; log('信号弱下去了，听针转身离开。', 'info'); return; }
      if (d > want + 1) { e.vx = dx / l * 0.6; e.vy = dy / l * 0.6; return; }
      e.vx = -dy / l * 0.22 + dx / l * (d - want) * 0.2; e.vy = dx / l * 0.22 + dy / l * (d - want) * 0.2;
      if (inBattle) return;
      e.obs = (e.obs || 0) + dt;
      if (e.obs >= C.observe) {
        e.obs = 0; e.leaving = true;
        s.sig = Math.min(G.sigInfo ? G.sigInfo.cap : 100, s.sig + C.bump);
        log(`听针把看到的发了出去：信号 +${C.bump}。它转身离开了。`, 'warn');
        G.fx.push({ type: 'text', x: e.x, y: e.y, text: '📶+' + C.bump, life: 2.2, color: '#ffffff' });
      }
      return;
    }
    if (inBattle) { e.vx = e.vy = 0; return; }
    if (e.calm > s.t) return;
    if (d < 16) { // 诱饵信标：把它引走，自己烧掉
      const b = s.base.buildings.find(b => b.type === 'decoy' && !(b.build > 0));
      if (b) {
        s.base.buildings = s.base.buildings.filter(q => q !== b);
        if (G.selected && G.selected.kind === 'building' && G.selected.id === b.id) G.selected = null;
        rebuildMaps();
        e.leaving = true; s.hunterCd = 300;
        G.fx.push({ type: 'boom', x: s.base.x + b.x + 0.5, y: s.base.y + b.y + 0.5, life: 0.8, max: 0.8, soft: true });
        log('诱饵信标亮了起来，朝远处飞去。巡猎体追着它走了。', 'good');
        if (window.UI) { UI.refreshSide(true); UI.renderBuild(true); }
        return;
      }
    }
    const sp = 0.55 + e.lvl * 0.03;
    e.vx = dx / l * sp; e.vy = dy / l * sp;
    if (distToBase(e.x, e.y) < 3.5 && !s.battle) { e.vx = e.vy = 0; Combat.start(e, true); }
  },
  // 每一帧的杂项：护盾充能、只在特定星区能用的建筑、碎石流、跃迁充能
  upkeep(dt) {
    const s = G.s, S = SEC();
    for (const b of s.base.buildings) {
      const d = D.BUILD[b.type];
      if (b.cd > 0) b.cd -= dt;
      if (d.only && !S[d.only] && b.on) { b.on = false; if (!s.onlyTip) { s.onlyTip = 1; log(`这里没有气态巨行星，${d.name}停工了。`, 'warn'); } }
    }
    const o = (S.wx || {})[s.world.weather];
    if (o && o.hit && !s.launched) { // 碎石流：每隔一阵砸一下，可能把一座建筑砸停工（要修 20 秒）
      if ((s.hitT = (s.hitT === undefined ? o.hit : s.hitT) - dt) <= 0) {
        s.hitT = o.hit * rand(0.7, 1.3);
        const tl = pick(tileList()), guard = countDone('plate') + countDone('shield') * 3;
        G.fx.push({ type: 'boom', x: s.base.x + tl.x + 0.5, y: s.base.y + tl.y + 0.5, life: 0.6, max: 0.6 });
        if (Math.random() < clamp(0.8 - guard * 0.08, 0.1, 0.8)) {
          const list = s.base.buildings.filter(b => !D.BUILD[b.type].keep && !D.BUILD[b.type].armor && !(b.build > 0));
          if (list.length) { const b = pick(list); b.build = 20; b.down = true; log(`碎石砸中了${D.BUILD[b.type].name}，要修 20 秒。`, 'warn'); rebuildMaps(); if (window.UI) UI.refreshSide(true); }
        }
      }
    } else s.hitT = undefined;
    if (s.jump) S2.jumpTick(dt);
  },
  // 自动补给站的三笔交易：放进去什么，吐出来什么
  offers() {
    const n = G.s.sector || 1, P = [[{ scrap: 40 }, { chip: 2 }], [{ ice: 30 }, { prop: 15 }], [{ steel: 20 }, { floats: 3 }], [{ chip: 4 }, { steel: 30 }], [{ scrap: 30 }, { water: 20 }]];
    if (n >= 2) P.push([{ ore: 40 }, { steel: 20 }], [{ steel: 40 }, { chip: 5 }]);
    if (n >= 3) P.push([{ ice: 40 }, { deut: 6 }], [{ deut: 8 }, { chip: 6 }]);
    if (n >= 4) P.push([{ ore: 80 }, { rare: 6 }], [{ rare: 5 }, { chip: 10 }]);
    if (n >= 5) P.push([{ deut: 20 }, { he3: 6 }], [{ he3: 5 }, { rare: 8 }]);
    const out = [];
    while (out.length < 3 && P.length) { const o = P.splice(randi(0, P.length - 1), 1)[0]; out.push({ want: o[0], give: o[1], left: randi(1, 3) }); }
    return out;
  },
  // ------------------------------------------------------------ 终局：引力跃迁
  // 充能 180 秒。裁定环醒来，每 40 秒落下一击（预警 20 秒），偏好瞄准核心和舰桥；任何一台没了就中断
  startJump() {
    const s = G.s;
    s.res.power -= D.LAUNCH.power;
    s.jump = { t: 180, max: 180, next: 18 };
    Cut.preload('jump');   // 充能要三分钟，结局的视频趁这会儿先缓冲
    s.sig = 100; s.strike = null;
    log('四台跃迁核心开始充能。基地周围的时空一点点弯了下去。', 'story');
    log('⚠ 那只环醒了。充能要 180 秒：这期间它每 40 秒落下一击，核心和舰桥一台都不能少。把白框里的建筑搬出去，或者让偏导护盾去挡。', 'bad');
    toast('⚠ 裁定环醒了'); Snd.boom(); G.strikeFlash = 0.6;
    UI.closeModal(); UI.renderActions();
  },
  jumpTick(dt) {
    const s = G.s, j = s.jump;
    if (countDone('jumpcore') < D.LAUNCH.jumpcore || countDone('arkbridge') < 1) {
      s.jump = null; s.strike = null; s.sig = 60;
      log('充能中断：跃迁核心或舰桥没了。那只环重新闭上了眼。补齐之后再存够电，从头再来。', 'bad');
      toast('充能中断'); if (window.UI) UI.renderActions();
      return;
    }
    s.sig = 100;
    if ((j.t -= dt) <= 0) return S2.finishJump();
    if (Math.ceil(j.t) % 30 === 0 && Math.ceil(j.t) !== j.said) { j.said = Math.ceil(j.t); toast(`跃迁充能：还有 ${j.said} 秒`); }
    j.next -= dt;
    if (!s.strike && j.next <= 0) {
      j.next = 40;
      const key = s.base.buildings.filter(b => b.type === 'jumpcore' || b.type === 'arkbridge'), all = s.base.buildings.filter(b => !D.BUILD[b.type].keep);
      const b = Math.random() < 0.6 ? pick(key) : pick(all), d = bdef(b);
      s.strike = { x: b.x + Math.floor(d.w / 2), y: b.y + Math.floor(d.h / 2), t: 20, ring: 1 };
      toast('⚠ 裁定环正在瞄准');
    }
  },
  finishJump() {
    const s = G.s;
    s.jump = null; s.strike = null; s.battle = null; s.launched = true; s.jumpDay = dayOf(s.t);
    log('充能完成。', 'story');
    save(true);
    $('#hud').classList.add('hidden'); UI.closeModal();
    Cut.play('jump', { onDone: UI2.showEnding });
  },
  // 自主探测坞：每座同时派出一队，自己去探测够得着、还有东西、不容易塌的天体
  autoProbe(dt) {
    const s = G.s;
    if ((G.probeT = (G.probeT || 0) - dt) > 0) return;
    G.probeT = 4;
    const bays = s.base.buildings.filter(b => D.BUILD[b.type].autoLand && b.down === false && (b.eff || 0) > 0.5).length;
    if (!bays || (s.expeditions || []).length >= bays) return;
    const room = e => Object.keys(e.data.pool).some(r => e.data.pool[r] > 0 && s.res[r] < capC(r) - 5);   // 货舱装不下的不去
    const e = World.ents().filter(e => e.kind === 'island' && e.data.pool && !e.data.depleted && !e.data.busy && !D.ISLANDS[e.sub].risk && World.inRange(e) && room(e))
      .sort((a, b) => distToBase(a.x, a.y) - distToBase(b.x, b.y))[0];
    if (e) World.land(e, true);
  },
  // 打击落下：3×3 里的建筑没了（意识核心除外），舱板烧黑，信号回到 50
  strikeHit() {
    const s = G.s, st = s.strike, bx = s.base.x, by = s.base.y;
    s.strike = null;
    const cx0 = bx + st.x + 0.5, cy0 = by + st.y + 0.5;
    const sh = s.base.buildings.find(b => D.BUILD[b.type].blocks && b.down === false && !(b.cd > 0));
    if (sh) { // 偏导护盾挡下这一击，然后要充能
      sh.cd = D.BUILD[sh.type].blocks;
      if (A.sp) { const sd = bdef(sh); G.fx.push({ type: 'sp', beam: 1, x: cx0, y: cy0, z: 60, life: 0.9, max: 0.9 }, { type: 'sp', anim: 'sp_fx_shield', x: bx + sh.x + sd.w / 2, y: by + sh.y + sd.h / 2, z: 26, life: 0.7, max: 0.7, s: 1.5 }); }
      else G.fx.push({ type: 'line', from: { x: cx0, y: cy0 - 40 }, to: { x: cx0, y: cy0 - 3 }, life: 1, max: 1, color: '#7df9ff' });
      G.strikeFlash = 0.45; Snd.thump(1);
      log(`裁定落下——偏导护盾把它偏开了。护盾要充能 ${sh.cd} 秒才能再挡一次。`, 'good');
      if (!st.ring) s.sig = 50;
      return;
    }
    const hit = s.base.buildings.filter(b => { const d = bdef(b); return !D.BUILD[b.type].keep && b.x <= st.x + 1 && b.x + d.w - 1 >= st.x - 1 && b.y <= st.y + 1 && b.y + d.h - 1 >= st.y - 1; });
    for (const b of hit) { const d = bdef(b); G.fx.push({ type: 'boom', x: bx + b.x + d.w / 2, y: by + b.y + d.h / 2, life: 1, max: 1 }); }
    s.base.buildings = s.base.buildings.filter(b => !hit.includes(b));
    for (let x = st.x - 1; x <= st.x + 1; x++) for (let y = st.y - 1; y <= st.y + 1; y++) if (s.base.tiles[key(x, y)]) s.base.tiles[key(x, y)] = 'b';   // b：烧黑的舱板
    if (G.selected && G.selected.kind === 'building' && hit.some(b => b.id === G.selected.id)) G.selected = null;
    if (G.moveId && hit.some(b => b.id === G.moveId)) { G.mode = null; G.moveId = null; G.buildType = null; }
    rebuildMaps();
    s.base.hp = Math.max(1, Math.min(s.base.hp, maxBaseHP()) - maxBaseHP() * 0.3); s.health = Math.max(5, s.health - 10);
    if (!st.ring) s.sig = 50;
    s.stats.struck = (s.stats.struck || 0) + 1;
    const cx = bx + st.x + 0.5, cy = by + st.y + 0.5;
    if (A.sp) G.fx.push({ type: 'sp', beam: 1, x: cx, y: cy, z: 2, life: 1.2, max: 1.2 }, { type: 'sp', anim: 'sp_fx_strike_hit', x: cx, y: cy, z: 4, life: 0.9, max: 0.9, s: 1.2 });
    else {
      G.fx.push({ type: 'line', from: { x: cx, y: cy - 40 }, to: { x: cx, y: cy }, life: 1.2, max: 1.2, color: '#ffffff' });
      G.fx.push({ type: 'boom', x: cx, y: cy, life: 1.4, max: 1.4 });
    }
    G.strikeFlash = 1; Snd.boom();
    log(hit.length ? `裁定落下。${[...new Set(hit.map(b => D.BUILD[b.type].name))].join('、')}被抹掉了，意识完整度 −10。${st.ring ? '' : '信号回落到 50。'}` : `裁定落下，打在了空舱板上，意识完整度 −10。${st.ring ? '' : '信号回落到 50。'}`, 'bad');
    if (window.UI) { UI.refreshSide(true); UI.renderBuild(true); UI.renderActions(); }
  },
  // 打赢 / 打输（对应第一部的缴获和被劫）
  win(e) {
    const s = G.s, L = e.lvl || 1;
    s.battle = null; s.stats.kills++;
    if (e.sub === 'needle') {
      const g = addR('rp', 10);
      if (s.tech.xeno) { // 读得懂它们的话了：知道怎么让它来不及发报
        const x = addR('exotic', 1);
        log(`听针碎了，没来得及发报。从残骸里读出科研点 +${g}${x ? '，回收奇异物质 +1' : ''}。`, 'good');
      } else {
        s.sig = Math.min(G.sigInfo ? G.sigInfo.cap : 100, s.sig + D.SIGNAL.kill);
        log(`听针碎了。它最后发出去的那一下，让信号 +${D.SIGNAL.kill}；从残骸里读出科研点 +${g}。`, 'good');
      }
    } else if (e.sub === 'hive') {
      const got = [];
      for (const [r, n] of [['exotic', 12 + 4 * Math.max(0, L - 5)], ['rare', 15], ['chip', 10]]) { const g = addR(r, n); if (g >= 1) got.push(D.RES[r].icon + Math.floor(g)); }
      addR('rp', 80); s.stats.hive = (s.stats.hive || 0) + 1;
      log(`蜂巢节点碎了！回收 ${got.join(' ') || '的东西货舱放不下了'}，科研点 +80。`, 'good');
    } else {
      const got = [];
      for (const [r, n] of [['scrap', 6 * L + 5], ['steel', 3 * L], ['chip', L >= 2 ? L : 0]]) { const g = n > 0 ? addR(r, n) : 0; if (g >= 1) got.push(D.RES[r].icon + Math.floor(g)); }
      addR('rp', 5 * L);
      s.hunterCd = rand(240, 360);
      log(`击毁了巡猎体！回收 ${got.join(' ') || '的东西货舱放不下了'}，科研点 +${5 * L}。`, 'good');
    }
    G.fx.push({ type: 'boom', x: e.x, y: e.y, life: 1.2, max: 1.2 });
    World.remove(e);
    UI.onBattle();
  },
  lose(e) {
    const s = G.s, lost = [];
    s.battle = null;
    for (const r of ['scrap', 'steel', 'silicon', 'chip', 'ice', 'prop', 'floats']) { const n = Math.floor(s.res[r] * 0.3); if (n > 0) { s.res[r] -= n; lost.push(D.RES[r].icon + fmt(n)); } }
    s.base.hp = maxBaseHP() * 0.2; s.health = Math.max(5, s.health - 15);
    if (e.sub === 'hive') { e.calm = s.t + 240; e.hp = e.maxhp; }
    else { e.calm = s.t + 180; e.leaving = true; s.hunterCd = rand(240, 360); }
    log(`基地被${e.name}击穿，${lost.join(' ') || '少量物资'} 散了出去，意识完整度 −15。${e.sub === 'hive' ? '它没有追。趁它还没缓过来，离远一点。' : '它转身离开了……'}`, 'bad');
    UI.onBattle();
  },
});

Object.assign(UI2, {
  // 顶栏的信号值（点它打开明细）
  sigChip() {
    const s = G.s, C = D.SIGNAL, v = s.sig || 0, inf = G.sigInfo || S2.sigInfo(), d = inf.target - v;
    const cls = s.strike || v >= C.hunter ? 'bad' : v >= C.needle ? 'full' : '';
    const arrow = Math.abs(d) < 1.5 ? '' : d > 0 ? '<i class="up">▲</i>' : '<i class="dn">▼</i>';
    const tip = `信号 ${Math.round(v)}，正在走向 ${Math.round(inf.target)}（点击看是什么在发信号）\n${C.needle} 引来听针 · ${C.hunter} 引来巡猎体 · ${C.strike} 招来裁定`;
    return `<div class="chip ${cls}" data-act="signal" data-tip="${escHtml(tip)}"><span>📶</span>${Math.round(v)}${arrow}</div>`;
  },
  showSignal(refresh) {
    const s = G.s, C = D.SIGNAL, v = s.sig || 0, inf = S2.sigInfo();
    const th = (n, name, what) => `<div class="kv"><span>${n} · ${name}</span><b class="${v >= n ? 'no' : inf.target >= n ? 'warn' : ''}">${v >= n ? '已经越过' : inf.target >= n ? '照这样下去会越过' : '安全'}</b></div><p class="dim">${what}</p>`;
    const h = `<h2>📶 信号</h2>
      <p class="desc">新神看不见你，它们看见的是你发出的信号。设备开得越多，信号越强。</p>
      <div class="kv"><span>现在</span><b>${Math.round(v)} / ${inf.cap}</b></div>${bar(v / 100, v >= C.hunter ? '#ff3b6b' : v >= C.needle ? '#ffd23f' : '#7dff6a')}
      <div class="kv"><span>稳定值</span><b>${Math.round(inf.target)}</b></div>
      <p class="dim">这些设备一直开下去，信号会慢慢走到稳定值：大约每 ${C.tau} 分钟走完剩下路程的三分之二。</p>
      ${s.strike ? `<p class="no">⚠ 裁定打击 ${Math.ceil(s.strike.t)} 秒后落下。把白框里的建筑搬出去，或者把信号压到 ${C.cancel} 以下。</p>` : ''}
      <h4>越过之后会怎样</h4>
      ${th(C.needle, '听针', `来看一眼，不攻击。被它盯满 ${C.observe} 秒，信号 +${C.bump}；打掉它 +${C.kill}。${SEC().patrol ? `<b>在${SEC().name}，它不管有没有信号都会来</b>，大约每 ${Math.round(SEC().patrol / 60)} 分钟一根。` : ''}`)}
      ${th(C.hunter, '巡猎体', '循着信号过来，直接开打。')}
      ${th(C.strike, '裁定', `${C.warn} 秒预警后抹掉基地上一片 3×3 的建筑，然后信号回落到 50。`)}
      <h4>是什么在发信号</h4>
      ${inf.list.length ? inf.list.map(o => `<div class="kv"><span>${o[0]}${o[1] > 1 ? ' ×' + o[1] : ''}</span><b>+${(o[2] * C.k).toFixed(1)}</b></div>`).join('') : '<p class="dim">现在几乎没有东西在发信号。</p>'}
      ${inf.base ? `<div class="kv"><span>星区基线（${SEC().name}）</span><b>+${inf.base}</b></div>` : ''}
      ${inf.cut > 0 ? `<div class="kv"><span>冷辐射板</span><b class="ok">−${(inf.cut * C.k).toFixed(1)}</b></div>` : ''}
      ${inf.cap < 100 ? `<div class="kv"><span>伪装壳</span><b class="ok">上限 ${inf.cap}</b></div>` : ''}
      <p class="dim">推进器只在变轨时发信号，武器只在开火时。想压低信号：建冷辐射板（科技「冷辐射」）、伪装壳（科技「伪装」），或者把暂时用不上的建筑停工。</p>`;
    if (refresh && UI.modalKey !== 'signal') return;
    UI.modal(h, '', 'signal');
  },
});
