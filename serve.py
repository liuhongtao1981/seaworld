# 本地开发服务器（禁用缓存）。也可以直接双击 index.html 打开游戏。
import http.server, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8642
http.server.ThreadingHTTPServer(('127.0.0.1', port), NoCache).serve_forever()
