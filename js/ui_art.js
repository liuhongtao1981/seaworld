// 海洋崛起 —— 界面美术：SVG 图标、建筑缩略图、头像、插画路径
// 界面文字里原来用 emoji 表示资源/职业/天气；这里在写入 DOM 前把它们换成 sc/ui/icons 里的图标。
// 图标文件缺失时浏览器会显示空白，所以只替换确认存在的条目；地址加 ?noart 可整体关闭。
'use strict';

window.UA = {
  on: location.search.indexOf('noart') < 0,
  ico(id, cls) { return `<img class="ico${cls ? ' ' + cls : ''}" src="sc/ui/icons/${id}.svg" alt="" draggable="false">`; },
  bld(id) { return `<img class="ico bldico" src="sc/ui/icons/ico_bld_${id}.png" alt="" draggable="false">`; },
  avatar(id) { return `<img class="avatar" src="sc/ui/portraits/avatar_${id}.png" alt="" draggable="false">`; },
  art(name) { return `sc/art/${name}.webp`; },
  // sc/art 里有没有这张插画（名单由 tools/build_assets.py 写进 js/assets_data.js；放进新图之后要重新运行它）
  hasArt(name) { return UA.on && !!window.ASSET_DATA && (ASSET_DATA.art || []).indexOf(name) >= 0; },

  // 资源键 → 图标文件名
  RES: { water: 'water', fish: 'fish', meat: 'meat', veg: 'veg', grain: 'grain', fruit: 'fruit', meal: 'meal', wood: 'wood', scrap: 'scrap', gas: 'gas', coal: 'coal', iron: 'ore',
    steel: 'steel', power: 'power', reore: 'rare_ore', rare: 'rare', uranium: 'uranium', nuke: 'fuel', seeds: 'seed', animals: 'animal', floats: 'float',
    w_cannon: 'cannon_part', w_missile: 'missile_part', w_drone: 'drone_part', w_plasma: 'plasma_part' },
  // 科技节点 → 图标
  TECH: { survival: 'tech_survival', sailing: 'tech_sail', woodwork: 'tech_woodwork', drill: 'tech_military', husbandry: 'tech_ranching', fishgear: 'tech_salvage',
    coal1: 'tech_coal1', coal2: 'tech_coal2', coal3: 'tech_coal3', coal4: 'tech_coal4', steel1: 'tech_steel1', steel2: 'tech_steel2', steel3: 'tech_steel3', steel4: 'tech_steel4', steel5: 'tech_steel5', steel6: 'tech_steel6',
    desal: 'tech_desal', shipyard: 'tech_shipyard', hydro: 'tech_hydroponics', engine: 'tech_diesel', research: 'tech_science', education: 'tech_education', city: 'cat_living', cannon: 'res_cannon_part',
    deepmine: 'tech_refinery', newenergy: 'tech_electricity', missile: 'tech_missile', nuke1: 'tech_nuke1', nuke2: 'tech_nuke2', nuke3: 'tech_nuke3', nuke4: 'tech_nuke4', ai: 'tech_ai', plasma: 'tech_plasma',
    fusion: 'tech_fusion', antigrav: 'tech_agrav', skycarrier: 'tech_skycarrier' },
  ERA: { survival: 'drift', woodwork: 'raft', coal1: 'steam', steel1: 'steel', shipyard: 'shipyard', nuke1: 'atom', ai: 'ai', fusion: 'fusion', antigrav: 'agrav', skycarrier: 'skycarrier' },
  CAT: { survive: 'survival', power: 'power', industry: 'industry', life: 'living', science: 'education', storage: 'storage', nav: 'sailing', military: 'military', sky: 'aerospace' },

  map: null,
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
    return s.replace(/(^|>)([^<]+)/g, (all, lead, txt) => {
      for (const [e, img] of UA.map) if (txt.indexOf(e) >= 0) txt = txt.split(e).join(img);
      return lead + txt;
    });
  },
};
