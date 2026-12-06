// Usage: node home-test.js [repo root]. Needs Playwright with Chromium.
// B-096 part 1 check: with a 'home' Screens row the app opens to that screen; without it, Today; a #screen link wins;
// the home row never shows as a project button.
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..')); const today = new Date().toISOString().slice(0, 10);
const base = { at: today + 'T10:00:00', today, me: { who: 'Alex', scope: 'all' }, admin: [], projects: [], meals: [], pantry: [], schedule: [], sources: [], runs: [], health: [], friction: [], releases: [],
  backlog: [{ 'Backlog ID': 'K-001', Idea: 'x', Status: 'To build', 'Added on': today }], lists: [{ List: 'Screen', Value: 'tomten dev' }], members: [] };
const gifts = { id: 'SC-g', title: 'Gifts', shape: 'pick list', steps: [], done: [], open: [], can: [], items: [] };
const home = { id: 'SC-home', title: 'Home', shape: 'home', steps: [], done: [], open: [], opens: 'dev' };
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); } }); }).listen(8799);
(async () => {
  const b = await chromium.launch(); let fails = 0;
  const run = async (name, data, hash, want, check) => {
    const ctx = await b.newContext(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    await ctx.route('https://backend.example/**', (rt) => rt.fulfill({ contentType: 'application/json', body: JSON.stringify(data) }));
    await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await p.goto('http://localhost:8799/' + '#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p.waitForTimeout(1500);
    if (hash) { await p.evaluate((h) => { location.hash = h; }, hash); await p.reload(); await p.waitForTimeout(1500); }
    const vis = await p.evaluate(() => [...document.querySelectorAll('.screen')].filter((s) => !s.hidden).map((s) => s.id).join(','));
    const extra = check ? await p.evaluate(check) : true;
    const ok = vis === want && extra === true && !errs.length; if (!ok) fails++;
    console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + ' | shown ' + vis + (extra !== true ? ' | ' + extra : '') + (errs.length ? ' | ' + errs.join('; ') : ''));
    await ctx.close();
  };
  await run('no home row: opens to Today', Object.assign({}, base, { screens: [gifts] }), '', 'today');
  await run('home row opens=dev: opens to the dev board', Object.assign({}, base, { screens: [home, gifts] }), '', 'dev',
    () => [...document.querySelectorAll('button[data-screen]')].some((x) => x.dataset.screen === 'SC-home') ? 'home row shown as a project button' : true);
  await run('a #today link wins over the home row', Object.assign({}, base, { screens: [home] }), '#today', 'today');
  await run('home row naming a screen this key cannot see: Today', Object.assign({}, base, { screens: [Object.assign({}, home, { opens: 'book' })] }), '', 'today');
  await run('only a home row: Projects has no project screen', Object.assign({}, base, { lists: [], screens: [home] }), '', 'today',
    () => document.querySelector('#tabs button[data-go="projects"]') && !document.querySelector('#tabs button[data-go="projects"]').hidden ? 'Projects tab shown with nothing in it' : true);
  console.log(fails ? 'CANARY FAIL: home view ' + fails + ' failed' : 'CANARY OK: home view 5 passed');
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
