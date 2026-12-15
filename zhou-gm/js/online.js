// 海洋崛起 —— 在线排行榜（连接自己的游戏服务器 serve.py 的 /api/rank 接口）
// 只提交：小岛名字、分数、是否通关、通关天数、当前天数、人口，以及一个随机口令。
// 不提交：登录密码、存档内容。
'use strict';

window.Online = {
  cfg: window.ONLINE || {},
  TIMEOUT: 8000,      // 单次请求最长等多久（毫秒）
  MIN_GAP: 60000,     // 自动上传的最小间隔
  TOP: 100,
  api: null,          // 排行榜接口的地址；null = 没有可用的服务器
  checked: false,     // 是否已经探测过
  _last: 0,
  on() { return !!Online.api; },

  async req(url, body) {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), Online.TIMEOUT);
    try {
      const r = await fetch(url, body === undefined ? { signal: ctl.signal, cache: 'no-store' }
        : { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(tm); }
  },

  // 找排行榜服务器：配置里写了地址就用它；否则看提供游戏页面的这台服务器有没有排行榜接口。
  // GitHub Pages 只能放静态文件、双击打开时根本没有服务器，这两种情况直接跳过。
  async detect() {
    let base = String(Online.cfg.api || '').replace(/\/+$/, '');
    if (!base) {
      if (!/^https?:$/.test(location.protocol) || /\.github\.io$/i.test(location.hostname)) { Online.checked = true; return false; }
      base = new URL('api/rank', location.href).href;
    }
    try {
      const r = await Online.req(base + '/ping');
      if (r && r.service === 'ocean-rank') Online.api = base;
    } catch (e) { /* 没有排行榜服务器：只用本机排行 */ }
    Online.checked = true;
    return Online.on();
  },

  // 每座小岛一个随机口令，只有带着它才能更新这座小岛在榜上的成绩
  token() {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
  },

  // 创建小岛时登记名字。返回 'ok' | 'taken'（被别的玩家占了）| 'offline'（连不上，先在本机创建）
  async register(name, token) {
    if (!Online.on()) return 'off';
    try {
      const res = (await Online.req(Online.api + '/submit', { name, token, score: 0, cleared: false, clear_day: null, day: 1, pop: 1 })).result;
      return res === 'ok' || res === 'taken' ? res : 'offline';
    } catch (e) { return 'offline'; }
  },

  // 上传一座小岛的历史最高成绩。返回 'ok' | 'taken' | 'offline' | 'off' | 服务器的错误码
  async submit(name) {
    const m = Saves.idx[name];
    if (!Online.on() || !m) return 'off';
    if (!m.token) { m.token = Online.token(); try { Saves.write(); } catch (e) { /* 忽略 */ } }
    const score = (m.best && m.best.score) || m.score || 0, cleared = !!m.clearedEver;
    try {
      const res = (await Online.req(Online.api + '/submit', { name, token: m.token, score, cleared, clear_day: m.clearDay || null, day: m.day || 1, pop: m.pop || 1 })).result;
      if (!Saves.idx[name]) return res; // 等待期间小岛没了
      if (res === 'ok' || res === 'taken') m.online = res;
      if (res === 'ok') m.sent = score + ':' + (cleared ? 1 : 0);
      try { Saves.write(); } catch (e) { /* 忽略 */ }
      return res;
    } catch (e) { return 'offline'; }
  },

  // 存档后调用：成绩有变化才上传。同样的通关状态下最多每分钟传一次；刚通关时立刻传
  sync(name) {
    const m = Saves.idx[name];
    if (!Online.on() || !m || m.online === 'taken') return;
    const cleared = m.clearedEver ? 1 : 0, key = ((m.best && m.best.score) || m.score || 0) + ':' + cleared;
    if (m.sent === key) return;
    const sentCleared = m.sent ? +m.sent.split(':')[1] : 0;
    const now = Date.now();
    if (cleared === sentCleared && now - Online._last < Online.MIN_GAP) return;
    Online._last = now;
    Online.submit(name);
  },

  // 在线榜前 TOP 名，格式和 Saves.rank() 一样
  async top() {
    const rows = await Online.req(Online.api + '/top?limit=' + Online.TOP);
    if (!Array.isArray(rows)) throw new Error('bad response');
    return rows.map(r => ({ name: String(r.name), score: +r.score || 0, cleared: !!r.cleared, clearDay: +r.clear_day || 0, day: +r.day || 1, pop: +r.pop || 1 }));
  },
  async myRank(name) {
    try { const r = await Online.req(Online.api + '/me?name=' + encodeURIComponent(name)); return typeof r.rank === 'number' ? r.rank : null; } catch (e) { return null; }
  },
};
Online.ready = Online.detect();
