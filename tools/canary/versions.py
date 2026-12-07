"""tomten canary, part 3 (K-019, C16): the app build is the same everywhere it is written.

Usage: python3 versions.py <repo root> <path to the kit's engine/Code.gs>
Checks version.txt, BUILD in app.js, the ?v tags and cache name (all must match), site/latest.json app_build and the
kit's KIT_APP_BUILD (must match each other and not be ahead; trailing is a WARN), and KIT_VERSION (and the kit version shown inside the embedded app). Exit code 1 on any mismatch."""
import json, re, sys, pathlib
root, gs = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]).read_text()
v = (root / 'version.txt').read_text().strip()
app = (root / 'app.js').read_text()
latest = json.loads((root / 'site' / 'latest.json').read_text())
sw = (root / 'sw.js').read_text()
idx = (root / 'index.html').read_text()
got = {
  'app.js BUILD': re.search(r"const BUILD = '(\d+)'", app).group(1),
  'sw.js CACHE': re.search(r"tomten-shell-v(\d+)", sw).group(1),
}
bad = [f'{k} is {x}, version.txt is {v}' for k, x in got.items() if x != v]
# The owner edition (kit KIT_APP_BUILD, announced by latest.json app_build) may trail the app by builds that changed
# only PK's dev board, which build_owner_app.py strips (B-052, Dec 5): those two must agree with each other and never be
# ahead of the app; trailing is a WARN so a dev-board build no longer forces a kit release or a stale app.js BUILD.
kb = re.search(r"const KIT_APP_BUILD = '?(\d+)'?", gs).group(1); lb = str(latest['app_build'])
kv = re.search(r"const KIT_VERSION = '([\d.]+)'", gs).group(1)
def _vt(x): return tuple(int(n) for n in str(x).split('.')[:3])
# D-142 (PK, Dec 6): until the clone, Night Shift keeps the kit current in the repo (embeds the newest app, cuts the
# version) but publishes nothing, so site/latest.json stays on the last published release. A kit cut AHEAD of
# latest.json (newer version and newer embedded build) is that unpublished cut: a WARN, not a failure. latest.json
# ahead of the kit, or a build mismatch on the same version, still fails.
unpublished = _vt(kv) > _vt(latest['version']) and int(kb) > int(lb)
if unpublished:
  print(f"WARN: kit {kv} (app build {kb}) is cut but not published; latest.json still announces {latest['version']} (app build {lb}) (D-142: publish nothing until the clone)")
  if int(kb) > int(v): bad.append(f'kit KIT_APP_BUILD {kb} is ahead of version.txt {v}')
elif kb != lb: bad.append(f'latest.json app_build is {lb}, kit KIT_APP_BUILD is {kb}')
elif int(kb) > int(v): bad.append(f'kit KIT_APP_BUILD {kb} is ahead of version.txt {v}')
elif kb != v:
  # Night Shift, Dec 5 (K-102): don't assume the trailing builds were dev-board only; prove it. Build the owner edition
  # from this repo the same way build_owner_app.py does and compare it with the APP_HTML the kit embeds, ignoring only
  # the build number and the kit version written into it. Equal: the trailing builds changed nothing owners see.
  import subprocess
  m = re.search(r"\nconst APP_HTML = (\".*\");\n", gs)
  subprocess.run([sys.executable, str(root / 'tools' / 'build_owner_app.py')], check=True, capture_output=True)
  built = (root / 'dist' / 'tomten-owner-app.html').read_text()
  norm = lambda h: re.sub(r"const BUILD = '\d+'", "const BUILD = ''", re.sub(r'kit: "[^"]*"', 'kit: ""', h))
  if m and norm(json.loads(m.group(1))) == norm(built):
    print(f'WARN: kit embeds app build {kb}, app is {v}: builds {int(kb) + 1}-{v} changed only the dev board (owner app compared, identical)')
  else:
    print(f'WARN: KIT BEHIND: kit embeds app build {kb}, app is {v}, and the owner app built from this repo differs from the embedded one: owners are missing builds {int(kb) + 1}-{v}; cut a kit release (K-102)')
for tag in ('style.css', 'app.js'):
  a = re.search(tag.replace('.', r'\.') + r'\?v=(\d+)', idx); b = re.search(tag.replace('.', r'\.') + r'\?v=(\d+)', sw)
  if not a or not b or a.group(1) != b.group(1): bad.append(f'{tag} ?v tag differs between index.html and sw.js')
if latest['version'] != kv and not unpublished: bad.append(f"latest.json version is {latest['version']}, kit is {kv}")
# K-094: a release on 1.4.0 or later promises updates by chat; without update_url and update_sha256 the kit falls back
# to the browser once. A warning, not a failure, until the first signed update is published (A-tomten-update-host).
if _vt(latest['version']) >= (1, 4, 0) and not (latest.get('update_url') and latest.get('update_sha256')):
  print(f"WARN: latest.json {latest['version']} has no update_url/update_sha256: owners on 1.4.0+ get the browser update until the first signed release")
# K-023 (D-065 point 2): one rulebook plus an overlay. When the kit engine sits in a tomten-kit checkout, every core file
# copied into a personal skill (ragnar-ops references/routines.md) must match its kit source byte for byte.
import subprocess
_mf = pathlib.Path(sys.argv[2]).resolve().parents[3] / 'tools' / 'manifest.py' if len(pathlib.Path(sys.argv[2]).resolve().parents) > 3 else None
if _mf and _mf.exists():
  _r = subprocess.run([sys.executable, str(_mf), 'core'], cwd=str(_mf.parents[1]), capture_output=True, text=True)
  if _r.returncode != 0 or 'CORE FAIL' in _r.stdout: bad.append('core copies differ from the kit: ' + ' '.join(_r.stdout.split()[2:])[:300])
  else: print('core: every core copy matches the kit')
print('\n'.join(bad) if bad else '')
print(('CANARY FAIL: ' if bad else 'CANARY OK: ') + f'app build {v}, kit {kv}')
sys.exit(1 if bad else 0)
