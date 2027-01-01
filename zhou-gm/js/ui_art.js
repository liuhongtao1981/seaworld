// 海洋崛起 —— 界面美术：SVG 图标、建筑缩略图、头像、插画路径
// 界面文字里原来用 emoji 表示资源/职业/天气；这里在写入 DOM 前把它们换成 sc/ui/icons 里的图标。
// 图标文件缺失时浏览器会显示空白，所以只替换确认存在的条目；地址加 ?noart 可整体关闭。
'use strict';

window.UA = {
  on: location.search.indexOf('noart') < 0,
  ico(id, cls) { return `<img class="ico${cls ? ' ' + cls : ''}" src="sc/ui/icons/${id}.svg" alt="" draggable="false">`; },
  // 第二部的界面图标（ico_sp_*）在不在：和图集一起由 tools/build_space.py 拷进 sc/ui
  sp: !!window.SPACE_DATA,
  bld(id, sp) {
    const d0 = D.BUILD[id];
    if (!sp && d0 && d0.like && !(window.A && A.d && (A.d.artZ || []).indexOf(id) >= 0)) id = d0.like[0];   // 还没有自己的图：借用
    // 新建筑图有自己的一套缩略图（sc/zhou/icons，tools/build_zhou.py 生成）
    const dir = !sp && window.A && A.z && (A.d.artZ || []).indexOf(id) >= 0 ? 'sc/zhou/icons' : 'sc/ui/icons';
    return `<img class="ico bldico" src="${dir}/ico_${sp ? 'sp_' : ''}bld_${id}.png" alt="" draggable="false">`;
  },
  // 第一部的人物换了新图之后，头像用从新图里裁出来的那套
  avatar(id) { return `<img class="avatar" src="${A.zn && UA.AVA.includes(id) ? 'sc/zhou/avatar' : 'sc/ui/portraits'}/avatar_${id}.png" alt="" draggable="false">`; },
  AVA: ['hero', 'worker', 'soldier', 'scholar', 'scientist'],
  art(name) { return `sc/art/${name}.webp`; },
  // sc/art 里有没有这张插画（名单由 tools/build_assets.py 写进 js/assets_data.js；放进新图之后要重新运行它）
  hasArt(name) { return UA.on && !!window.ASSET_DATA && (ASSET_DATA.art || []).indexOf(name) >= 0; },

  // 资源键 → 图标文件名
  RES: { water: 'water', fish: 'fish', meat: 'meat', veg: 'veg', grain: 'grain', fruit: 'fruit', meal: 'meal', wood: 'wood', scrap: 'scrap', gas: 'gas', coal: 'coal', iron: 'ore',
    steel: 'steel', power: 'power', reore: 'rare_ore', rare: 'rare', uranium: 'uranium', nuke: 'fuel', seeds: 'seed', animals: 'animal', floats: 'float',
    w_cannon: 'cannon_part', w_missile: 'missile_part', w_drone: 'drone_part', w_plasma: 'plasma_part', rifle: 'rifle', shell: 'shell', rocket: 'rocket', wfloats: 'wfloat' },
  // 科技节点 → 图标
  TECH: { survival: 'tech_survival', sailing: 'tech_sail', woodwork: 'tech_woodwork', drill: 'tech_military', husbandry: 'tech_ranching', fishgear: 'tech_salvage',
    coal1: 'tech_coal1', coal2: 'tech_coal2', coal3: 'tech_coal3', coal4: 'tech_coal4', steel1: 'tech_steel1', steel2: 'tech_steel2', steel3: 'tech_steel3', steel4: 'tech_steel4', steel5: 'tech_steel5', steel6: 'tech_steel6',
    desal: 'tech_desal', shipyard: 'tech_shipyard', hydro: 'tech_hydroponics', engine: 'tech_diesel', research: 'tech_science', education: 'tech_education', city: 'cat_living', cannon: 'res_cannon_part',
    deepmine: 'tech_refinery', newenergy: 'tech_electricity', missile: 'tech_missile', nuke1: 'tech_nuke1', nuke2: 'tech_nuke2', nuke3: 'tech_nuke3', nuke4: 'tech_nuke4', ai: 'tech_ai', plasma: 'tech_plasma',
    fusion: 'tech_fusion', antigrav: 'tech_agrav', skycarrier: 'tech_skycarrier' },
  ERA: { survival: 'drift', woodwork: 'raft', coal1: 'steam', steel1: 'steel', shipyard: 'shipyard', nuke1: 'atom', ai: 'ai', fusion: 'fusion', antigrav: 'agrav', skycarrier: 'skycarrier' },
  CAT: { survive: 'survival', power: 'power', industry: 'industry', life: 'living', science: 'education', storage: 'storage', nav: 'sailing', military: 'military', sky: 'aerospace' },

  // ---- 第二部：分类、科技、时代、动作栏、天气、实体各自对应的图标
  CAT2: { survive: 'ember', power: 'energy', industry: 'industry', science: 'compute', storage: 'storage', nav: 'navigation', military: 'defense' },
  p2() { return UA.sp && window.P2 && P2(); },
  cat(id) { return UA.p2() && UA.CAT2[id] ? 'ico_sp_cat_' + UA.CAT2[id] : 'ico_cat_' + UA.CAT[id]; },
  techIco(id) { return !UA.on ? '' : UA.p2() ? UA.ico('ico_sp_tech_' + id) : UA.TECH[id] ? UA.ico('ico_' + UA.TECH[id]) : ''; },
  eraIco(id) { return !UA.on ? '' : UA.p2() ? UA.ico('ico_sp_era_' + id) : UA.ERA[id] ? UA.ico('ico_era_' + UA.ERA[id]) : ''; },
  action(n) { return UA.p2() && n === 'crew' ? 'ico_sp_action_bots' : UA.p2() && n === 'launch' ? 'ico_sp_action_' + (SEC().final ? 'jump' : 'transfer') : UA.p2() && n === 'ice' ? 'ico_sp_action_ice' : 'ico_action_' + n; },
  // 天气：第二部的日冕风暴和奇异物质用的是同一个 emoji，所以不走下面的替换表，直接按天气取图标。月尘云、碎石流、辐射带是星区里换了规则的天气
  wx(key) {
    const txt = D.T.weather[key];
    if (!UA.on || !UA.p2()) return txt;
    const o = (SEC().wx || {})[key], id = SEC().id;
    const n = o && key === 'rain' ? (id === 2 ? 'dust' : 'rockfall') : o && key === 'storm' ? 'radiation' : { clear: 'calm', cloudy: 'solarwind', rain: 'meteors', storm: 'storm' }[key];
    return UA.ico('ico_sp_wx_' + n) + txt.slice(txt.indexOf(' '));
  },
  entity(e) {
    const n = e.kind === 'survivor' ? 'sat' : e.kind === 'school' ? 'cloud' : e.kind === 'island' ? (e.sub === 'relic' ? 'relic' : 'body') : e.kind === 'ship' && { needle: 1, hunter: 1, hive: 1, depot: 1 }[e.sub] ? e.sub : null;
    return n ? UA.ico('ico_sp_entity_' + n) : null;
  },

  map: null, map2: null,
  // 第二部的替换表：资源、机体、信号、遗物、手工制作的几样
  build2() {
    const P = D.PARTS[2], m = [];
    for (const r in P.RES) m.push([P.RES[r].icon, 'ico_sp_res_' + r]);
    for (const r in P.RELICS) m.push([P.RELICS[r].icon, 'ico_sp_relic_' + r]);
    const pop = { worker: 'bee', soldier: 'guard', scholar: 'thread', scientist: 'clone' };
    for (const k in pop) m.push([P.PEOPLE[k].icon, 'ico_sp_pop_' + pop[k]]);
    m.push(['🔬', 'ico_rp'], [P.T.popIcon, 'ico_sp_action_bots'], [P.T.hpIcon, 'ico_sp_health'], ['📶', 'ico_sp_signal'], ['💠', 'ico_sp_pop_self'],
      ['🦾', 'ico_sp_craft_arm'], ['⛓️', 'ico_sp_craft_hook'], ['📡', 'ico_sp_entity_sat'], ['🌌', 'ico_sp_wx_calm'], ['🌞', 'ico_sp_wx_solarwind'], ['☄️', 'ico_sp_wx_meteors'], ['🌫️', 'ico_sp_wx_dust'], ['☢️', 'ico_sp_wx_radiation']);
    const seen = {};
    UA.map2 = m.filter(([e]) => e && !seen[e] && (seen[e] = 1)).sort((a, b) => b[0].length - a[0].length).map(([e, id]) => [e, UA.ico(id)]);
  },
  build() {
    const m = [];
    const R1 = D.PARTS ? D.PARTS[1].RES : D.RES;   // 图标是照第一部的资源画的
    for (const r in UA.RES) m.push([R1[r].icon, 'ico_res_' + UA.RES[r]]);
    m.push(['🔬', 'ico_rp'], ['👷', 'ico_pop_worker'], ['💂', 'ico_pop_soldier'], ['📚', 'ico_pop_scholar'], ['🧪', 'ico_pop_scientist'], ['🧭', 'ico_pop_hero'], ['👥', 'ico_action_crew'],
      ['☀️', 'ico_weather_clear'], ['⛅', 'ico_weather_cloudy'], ['🌧️', 'ico_weather_rain'], ['⛈️', 'ico_weather_storm']);
    m.sort((a, b) => b[0].length - a[0].length); // 带变体选择符的长串先替换
    UA.map = m.map(([e, id]) => [e, UA.ico(id)]);
  },
  // 把 HTML 文本节点里的 emoji 换成图标（不碰标签和属性）
  html(s) {
    if (!UA.on || !s) return s;
    if (!UA.map) UA.build();
    if (UA.p2() && !UA.map2) UA.build2();
    const map = UA.p2() ? UA.map2 : UA.map;
    return s.replace(/(^|>)([^<]+)/g, (all, lead, txt) => {
      for (const [e, img] of map) if (txt.indexOf(e) >= 0) txt = txt.split(e).join(img);
      return lead + txt;
    });
  },
};
