# 海洋崛起 —— 游戏服务器：提供游戏文件（禁用缓存）+ 在线排行榜接口。只用 Python 标准库。
#
# 用法：python serve.py [端口] [--public]
#   默认只有本机能访问（127.0.0.1）。
#   加 --public 后监听所有网卡：别的玩家用 http://这台电脑的IP:端口/ 来玩，大家共用同一个排行榜。
#
# 排行榜数据存在 data/leaderboard.json（不进 git）。接口：
#   GET  /api/rank/ping              -> {"service": "ocean-rank"}
#   POST /api/rank/submit  JSON 体   -> {"result": "ok" | "taken" | "bad_name" | ...}
#   GET  /api/rank/top?limit=100     -> [{name, score, cleared, clear_day, day, pop}, ...]
#   GET  /api/rank/me?name=小岛名    -> {"rank": 名次或 null}
#
# 规则：
#   * 小岛名字不分大小写、全服唯一。
#   * 每座小岛在玩家浏览器里有一个随机口令，第一次提交时登记；之后只有带着同一个口令才能更新成绩。
#     服务器只存口令的 SHA-256。小岛的 3 位登录密码和存档不会提交上来。
#   * 成绩只增不减：分数取历史最高，通关记录保留，通关天数取最快的一次。
import hashlib, hmac, http.server, json, os, sys, threading, time
from urllib.parse import urlsplit, parse_qs, unquote

# 有些终端的编码显示不了中文：换成 ? 输出，不要因为一句提示就崩溃
for _st in (sys.stdout, sys.stderr):
    try:
        _st.reconfigure(errors='replace')
    except Exception:
        pass

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(ROOT, 'data', 'leaderboard.json')
MAX_BODY = 4096          # 提交内容的大小上限（字节）
MAX_ISLANDS = 50000      # 榜上最多多少座小岛
MAX_SCORE = 1000000


def _int(v, lo, hi, default):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return default
    return max(lo, min(hi, int(v)))


class RankStore:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.rows = {}    # 名字小写 -> 记录
        self.hits = {}    # (ip, 类别) -> 最近的请求时间，用来限速
        try:
            with open(path, encoding='utf-8') as f:
                self.rows = json.load(f).get('islands', {})
        except FileNotFoundError:
            pass
        except Exception as e:  # 文件坏了：留一份备份，从空榜开始
            print('排行榜数据读取失败，已另存为 .bad：', e)
            try:
                os.replace(path, path + '.bad')
            except OSError:
                pass

    def _save(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump({'islands': self.rows}, f, ensure_ascii=False)
        os.replace(tmp, self.path)

    def _limited(self, ip, kind, count, window):
        now = time.time()
        q = [t for t in self.hits.get((ip, kind), []) if now - t < window]
        if len(q) >= count:
            self.hits[(ip, kind)] = q
            return True
        q.append(now)
        self.hits[(ip, kind)] = q
        if len(self.hits) > 20000:  # 防止限速表无限增长
            self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < 3600}
        return False

    def submit(self, d, ip):
        if not isinstance(d, dict):
            return 'bad_request'
        name = d.get('name')
        if not isinstance(name, str):
            return 'bad_name'
        name = ' '.join(name.split())
        if not 1 <= len(name) <= 12 or any(ord(c) < 32 for c in name):
            return 'bad_name'
        token = d.get('token')
        if not isinstance(token, str) or not 16 <= len(token) <= 128:
            return 'bad_token'
        score = d.get('score')
        if isinstance(score, bool) or not isinstance(score, int) or not 0 <= score <= MAX_SCORE:
            return 'bad_score'
        cleared = d.get('cleared') is True
        day = _int(d.get('day'), 1, 1000000, 1)
        pop = _int(d.get('pop'), 1, 100000000, 1)
        clear_day = _int(d.get('clear_day'), 1, 1000000, day) if cleared else None
        h = hashlib.sha256(token.encode('utf-8')).hexdigest()
        key = name.lower()
        now = int(time.time())
        with self.lock:
            if self._limited(ip, 'submit', 120, 60):
                return 'busy'
            r = self.rows.get(key)
            if r is None:
                if len(self.rows) >= MAX_ISLANDS:
                    return 'full'
                if self._limited(ip, 'new', 30, 3600):  # 同一地址一小时最多登记 30 个新名字
                    return 'busy'
                self.rows[key] = {'name': name, 'token_hash': h, 'score': score, 'cleared': cleared, 'clear_day': clear_day,
                                  'day': day, 'pop': pop, 'created': now, 'updated': now}
                self._save()
                return 'ok'
            if not hmac.compare_digest(r['token_hash'], h):
                return 'taken'
            r['score'] = max(r['score'], score)
            if cleared:
                r['clear_day'] = min(r['clear_day'], clear_day) if r.get('clear_day') else clear_day
                r['cleared'] = True
            r['day'], r['pop'], r['updated'] = day, pop, now
            self._save()
            return 'ok'

    @staticmethod
    def _order(r):
        return (-r['score'], not r['cleared'], r['clear_day'] if r.get('clear_day') else float('inf'), r['updated'])

    def top(self, limit):
        with self.lock:
            rows = sorted(self.rows.values(), key=self._order)[:max(1, min(200, limit))]
            return [{k: r[k] for k in ('name', 'score', 'cleared', 'clear_day', 'day', 'pop')} for r in rows]

    def my_rank(self, name):
        key = ' '.join(str(name or '').split()).lower()
        with self.lock:
            me = self.rows.get(key)
            if me is None:
                return None
            return 1 + sum(1 for r in self.rows.values() if r['score'] > me['score'])


RANK = RankStore(DATA_FILE)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    # 不对外提供的路径：以 . 开头的文件和目录（.git、.claude 等）、排行榜数据目录、Python 源码
    def _blocked(self, path):
        parts = [p for p in unquote(path).replace('\\', '/').split('/') if p]
        return any(p.startswith('.') for p in parts) or (parts and parts[0].lower() in ('data', '__pycache__')) \
            or (parts and parts[-1].lower().endswith(('.py', '.pyc')))

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _api(self, u):
        route = u.path[len('/api/rank/'):].strip('/')
        q = parse_qs(u.query)
        if self.command == 'GET' and route == 'ping':
            return self._json(200, {'service': 'ocean-rank', 'version': 1})
        if self.command == 'GET' and route == 'top':
            try:
                limit = int(q.get('limit', ['100'])[0])
            except ValueError:
                limit = 100
            return self._json(200, RANK.top(limit))
        if self.command == 'GET' and route == 'me':
            return self._json(200, {'rank': RANK.my_rank(q.get('name', [''])[0])})
        if self.command == 'POST' and route == 'submit':
            try:
                n = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                n = -1
            if n <= 0 or n > MAX_BODY:
                return self._json(413, {'result': 'bad_request'})
            try:
                d = json.loads(self.rfile.read(n).decode('utf-8'))
            except Exception:
                return self._json(400, {'result': 'bad_request'})
            return self._json(200, {'result': RANK.submit(d, self.client_address[0])})
        return self._json(404, {'error': 'not_found'})

    def do_GET(self):
        u = urlsplit(self.path)
        if u.path.startswith('/api/rank/'):
            return self._api(u)
        if self._blocked(u.path):
            return self.send_error(404)
        return super().do_GET()

    def do_HEAD(self):
        u = urlsplit(self.path)
        if u.path.startswith('/api/') or self._blocked(u.path):
            return self.send_error(404)
        return super().do_HEAD()

    def do_POST(self):
        u = urlsplit(self.path)
        if u.path.startswith('/api/rank/'):
            return self._api(u)
        return self.send_error(404)

    def do_OPTIONS(self):  # 跨域预检：允许别处的游戏页面（比如 GitHub Pages）连到这台服务器的排行榜
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Max-Age', '86400')
        self.end_headers()

    def log_message(self, fmt, *args):  # 只记录排行榜提交和出错的请求，免得刷屏
        line = fmt % args
        if '/api/rank/submit' in line or '" 4' in line or '" 5' in line:
            sys.stderr.write('%s - %s\n' % (self.address_string(), line))


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # 默认只排 5 个：浏览器一下子并发几十个请求时，多出来的连接会被直接拒绝，页面就加载不全
    daemon_threads = True


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    public = '--public' in sys.argv[1:]
    port = int(args[0]) if args else 8642
    host = '0.0.0.0' if public else '127.0.0.1'
    print('海洋崛起 服务器：http://localhost:%d/  （%s）' % (port, '已对局域网/外网开放' if public else '仅本机可访问；加 --public 让其他玩家连进来'))
    Server((host, port), Handler).serve_forever()
