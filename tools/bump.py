#!/usr/bin/env python3
"""B-115: one-command app release. Bumps the app build everywhere the app writes it, then runs the canary.

    python3 tools/bump.py [--kit ../tomten-kit] [--no-canary] [--dry-run]

Writes build N+1 into: version.txt, app.js `const BUILD`, sw.js `tomten-shell-vN` (the cache name). Each shell file
(app.js, style.css, devboard.js) that changed since the last release commit (the last commit that touched
version.txt) gets its `?v=` tag raised by one in BOTH index.html and sw.js, so phones fetch it fresh.

Left alone on purpose: site/latest.json `app_build` and the kit's KIT_APP_BUILD. Those announce a kit release to
buyers, which is paused (D-152); tools/make_update.py and the kit release do them when the kit publishes again. The
canary allows the kit to trail the app (a WARN, not a failure).

Then runs the canary checks that need no browser: versions.py, engine, connector and update tests against the kit's
engine (default ../tomten-kit), plus the browser checks when tools/canary/node_modules exists. Exit 1 if any fails;
the files stay bumped so the failure can be fixed and the canary re-run. Commit and push yourself afterwards, before
bumping again (an uncommitted bump still counts its own app.js edit as a change and would raise ?v twice).
"""
import pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
args = sys.argv[1:]
kit = pathlib.Path(args[args.index('--kit') + 1]) if '--kit' in args else ROOT.parent / 'tomten-kit'
dry, canary = '--dry-run' in args, '--no-canary' not in args
git = lambda *a: subprocess.run(['git', '-C', str(ROOT)] + list(a), capture_output=True, text=True).stdout.strip()

def sub1(text, pattern, repl, what):
    new, n = re.subn(pattern, repl, text, count=1)
    if n != 1: sys.exit(f'stop: could not find {what}')
    return new

files = {n: (ROOT / n).read_text() for n in ('version.txt', 'app.js', 'sw.js', 'index.html')}
old = files['version.txt'].strip()
if not old.isdigit(): sys.exit(f'stop: version.txt is not a build number ({old!r})')
new = str(int(old) + 1)
for what, pat in (('app.js BUILD', r"const BUILD = '(\d+)'"), ('sw.js cache name', r'tomten-shell-v(\d+)')):
    m = re.search(pat, files['app.js' if what.startswith('app') else 'sw.js'])
    if not m or m.group(1) != old: sys.exit(f'stop: {what} is {m.group(1) if m else "missing"}, version.txt is {old}; fix that first (canary versions.py)')

files['version.txt'] = new + '\n'
files['app.js'] = sub1(files['app.js'], r"const BUILD = '\d+'", f"const BUILD = '{new}'", 'BUILD in app.js')
files['sw.js'] = sub1(files['sw.js'], r'tomten-shell-v\d+', f'tomten-shell-v{new}', 'the cache name in sw.js')

base = git('log', '-1', '--format=%H', '--', 'version.txt')
changed = set(git('diff', '--name-only', base).split()) | set(git('ls-files', '--others', '--exclude-standard').split()) if base else set()
raised = []
for tag in ('app.js', 'style.css', 'devboard.js'):
    if tag not in changed: continue
    pat = re.escape(tag) + r'\?v=(\d+)'
    a, b = re.search(pat, files['index.html']), re.search(pat, files['sw.js'])
    if not a or not b: sys.exit(f'stop: {tag}?v= is missing from index.html or sw.js')
    if a.group(1) != b.group(1): sys.exit(f'stop: {tag}?v= differs: index.html {a.group(1)}, sw.js {b.group(1)}')
    v2 = str(int(a.group(1)) + 1)
    for f in ('index.html', 'sw.js'): files[f] = re.sub(pat, f'{tag}?v={v2}', files[f], count=1)
    raised.append(f'{tag}?v={v2}')

print(f'build {old} -> {new}' + (f'; raised {", ".join(raised)}' if raised else '; no shell file changed since the last release, ?v tags kept'))
print('left alone: site/latest.json app_build and the kit KIT_APP_BUILD (kit releases paused, D-152)')
if dry: sys.exit(0)
for n, t in files.items(): (ROOT / n).write_text(t)

if not canary: sys.exit(0)
gs = kit / 'skills' / 'tomten-kit' / 'engine' / 'Code.gs'
C = ROOT / 'tools' / 'canary'
runs = [[sys.executable, str(C / 'versions.py'), str(ROOT), str(gs)]]
if gs.exists():
    runs += [['node', str(C / t), str(gs)] + x for t in ('engine-test.js', 'connector-test.js') for x in ([], ['--bound'])]
    runs += [['node', str(C / 'update-test.js'), str(gs)]]
else:
    print(f'WARN: no kit engine at {gs}: the canary needs it (pass --kit); nothing checked'); runs = []; bad_kit = True
if (C / 'node_modules').exists():
    runs += [['node', str(C / t)] for t in ('app-audit.js', 'tap-test.js', 'home-test.js', 'slate-test.js', 'devboard-test.js', 'talk-test.js') if (C / t).exists()]
else:
    print('note: browser checks skipped (run npm install in tools/canary to include them)')
bad = 1 if 'bad_kit' in dir() else 0
for r in runs:
    p = subprocess.run(r, cwd=str(C), capture_output=True, text=True)
    last = ([l for l in (p.stdout + p.stderr).splitlines() if 'CANARY' in l] or [f'exit {p.returncode}'])[-1]
    ok = p.returncode == 0 and 'CANARY FAIL' not in last
    bad += not ok
    print(('ok    ' if ok else 'FAIL  ') + ' '.join(pathlib.Path(x).name if '/' in x else x for x in r[1:2]) + '  ' + last)
print('BUMP OK: build ' + new if not bad else f'BUMP FAIL: {bad} canary check(s) failed; files are bumped, fix and re-run the canary')
sys.exit(1 if bad else 0)
