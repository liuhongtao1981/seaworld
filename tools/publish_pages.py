#!/usr/bin/env python3
"""把线上版本（GitHub Pages，gh-pages 分支）重新拼一遍并推送。

  根目录          = origin/main 的全部内容（主线上版本）
  SUBS 里每一项   = 某条分支的独立试玩版，放在子目录里，只带运行游戏要用的文件（KEEP）

只读远端分支、不碰工作区，所以在哪条分支上运行都一样。先把要发的分支推上去，再运行：

  python tools/publish_pages.py          拼好并推送到 gh-pages
  python tools/publish_pages.py --dry    只拼不推，看看会发什么

gh-pages 从此不再等于 main，`git push origin main main:gh-pages` 会被拒绝（不是快进），
更新主线上版本也用这个脚本。
"""
import os
import subprocess
import sys
import tempfile

REMOTE = 'origin'
ROOT = 'main'
SUBS = {'zhou-gm': 'zhou-gm'}          # 子目录 : 分支
KEEP = ['index.html', 'style.css', 'js', 'lib',
        'sc/ui', 'sc/atlas', 'sc/zhou', 'sc/art', 'sc/tex', 'sc/video', 'sc/audio']

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

for _st in (sys.stdout, sys.stderr):            # 控制台不是 UTF-8 时别因为打印中文崩掉
    if hasattr(_st, 'reconfigure'):
        _st.reconfigure(errors='replace')


def git(*args, env=None, ok=False):
    e = dict(os.environ)
    if env:
        e.update(env)
    r = subprocess.run(['git', *args], cwd=REPO, env=e, capture_output=True, text=True, encoding='utf-8')
    if r.returncode and not ok:
        sys.exit('git %s 失败：\n%s' % (' '.join(args), r.stderr.strip()))
    return r.stdout.strip() if not r.returncode else None


def size_mb(tree, path=''):
    out = git('ls-tree', '-r', '-l', tree, *([path] if path else []))
    return sum(int(l.split()[3]) for l in out.splitlines() if l.split()[3] != '-') / 1048576


def main():
    dry = '--dry' in sys.argv
    trailer = ''
    if '--trailer' in sys.argv:
        trailer = sys.argv[sys.argv.index('--trailer') + 1]

    git('fetch', REMOTE)
    root = '%s/%s' % (REMOTE, ROOT)
    idx = os.path.join(tempfile.gettempdir(), 'seaworld-pages-%d.index' % os.getpid())
    env = {'GIT_INDEX_FILE': idx}
    try:
        git('read-tree', root, env=env)
        parts = ['%s@%s' % (ROOT, git('rev-parse', '--short', root))]
        for sub, br in SUBS.items():
            ref = '%s/%s' % (REMOTE, br)
            if git('rev-parse', '-q', '--verify', '%s:%s' % (root, sub), ok=True):
                sys.exit('%s 里已经有 %s，子目录撞名了' % (ROOT, sub))
            for p in KEEP:
                sha = git('rev-parse', '-q', '--verify', '%s:%s' % (ref, p), ok=True)
                if not sha:
                    print('  （%s 里没有 %s，跳过）' % (br, p))
                    continue
                if git('cat-file', '-t', sha) == 'tree':
                    git('read-tree', '--prefix=%s/%s/' % (sub, p), sha, env=env)
                else:
                    mode = git('ls-tree', ref, '--', p).split()[0]
                    git('update-index', '--add', '--cacheinfo', '%s,%s,%s/%s' % (mode, sha, sub, p), env=env)
            parts.append('%s@%s' % (br, git('rev-parse', '--short', ref)))
        tree = git('write-tree', env=env)
    finally:
        if os.path.exists(idx):
            os.remove(idx)

    pages = '%s/gh-pages' % REMOTE
    old = git('rev-parse', '-q', '--verify', pages, ok=True)
    print('整站 %.0f MB' % size_mb(tree))
    for sub in SUBS:
        print('  /%s/ %.0f MB' % (sub, size_mb(tree, sub + '/')))
    if old and git('rev-parse', pages + '^{tree}') == tree:
        print('和线上一样，没有要发的。')
        return
    msg = '发布：' + ' + '.join(parts)
    if trailer:
        msg += '\n\n' + trailer
    # 把各分支也记成这个提交的来源：它们的文件服务器上已经有了，git 才知道不用重传（否则每次换大素材都要再传一遍，网慢时传不完）
    src = [git('rev-parse', '%s/%s' % (REMOTE, b)) for b in [ROOT, *SUBS.values()]]
    commit = git('commit-tree', tree, *[a for q in ([old] if old else []) + src for a in ('-p', q)], '-m', msg)
    print(msg.splitlines()[0])
    if dry:
        print('--dry：没有推送（提交 %s）' % commit[:7])
        return
    # 默认的 postBuffer 下这一推被 GitHub 回过 408，调大之后才过；网慢时要等几分钟
    # pack.useSparse=false：默认的比对只看相同路径，而这里的文件挪到了子目录下，会认不出来
    git('-c', 'http.postBuffer=524288000', '-c', 'pack.useSparse=false', 'push', REMOTE, '%s:refs/heads/gh-pages' % commit)
    print('已推送到 gh-pages（%s）。GitHub Pages 过一两分钟生效。' % commit[:7])


if __name__ == '__main__':
    main()
