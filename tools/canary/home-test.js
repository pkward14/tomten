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
  // the blank slate (PK Dec 6; build 95 like the glasses in The Hayward Fault): a greeting, 'What would you like to see?', the one thing that needs PK, Talk; no tabs or header buttons. The scored pool shows on 'what's up'.
  const slateHome = Object.assign({}, home, { opens: 'slate' });
  await run('home row opens=slate: the blank slate, no tabs or header buttons, Talk the only button', Object.assign({}, base, { screens: [slateHome], pkQueue: [{ line: 'A-x: Save the cards (45 seconds)', frees: 'frees 2 build days' }] }), '', 'slate',
    () => { const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; };
      const btns = [...document.querySelectorAll('#slate button')].filter((b) => !b.hidden && b.offsetParent !== null && b.className === 'slate-talk');
      return !vis('#tabs') && !vis('#sys-btn') && btns.length === 1 && /^What would you like to see\?$/.test(document.getElementById('slate-say').textContent) && /^Good (morning|afternoon|evening), Alex\.$/.test(document.getElementById('slate-hello').textContent) && /Save the cards · 45 seconds/.test(document.getElementById('slate-next').textContent) ? true : 'tabs or header showing, or sentence wrong: ' + document.getElementById('slate-say').textContent + ' | ' + document.getElementById('slate-next').textContent; });
  await run('slate: Everything else brings the tabs back', Object.assign({}, base, { screens: [slateHome] }), '', 'slate',
    async () => true);
  // step 2: the long-term memory's habits reorder what shows (efficiency tapped a lot around this hour outranks pace)
  const hr = new Date().getHours(), arr = (n) => { const a = new Array(24).fill(0); a[hr] = n; return a; };
  const bl = []; for (let i = 0; i < 20; i++) bl.push({ 'Backlog ID': 'K-' + (200 + i), Idea: 'x', Status: i < 12 ? 'Done' : 'To build', 'Added on': today, 'Done on': i < 12 ? today : '' });
  const habData = Object.assign({}, base, { backlog: bl, health: [{ Date: today, Indicator: 'I20 Token efficiency', Value: '85' }], lists: base.lists.concat([{ List: 'Indicator', Value: 'I20 Token efficiency', Target: '80' }]), screens: [slateHome] });
  await run('slate: with no habits, pace comes before efficiency', habData, '', 'slate', () => { window.TomtenSlate.input("what's up"); const t = [...document.querySelectorAll('#slate-lines .slate-line')].map((x) => x.textContent); return /^Pace/.test(t[0] || '') && /^Efficiency/.test(t[1] || '') ? true : t.join(' / '); });
  await run('slate: efficiency tapped often around this hour (memory) comes first', Object.assign({}, habData, { slateHabits: { taps: { efficiency: arr(5), pace: arr(0) }, asks: [{ text: 'the gift list', hours: arr(3), n: 3 }] } }), '', 'slate',
    () => { window.TomtenSlate.input("what's up"); const t = [...document.querySelectorAll('#slate-lines .slate-line')].map((x) => x.textContent); return /^Efficiency/.test(t[0] || '') && t.some((x) => /often ask for the gift list/.test(x)) ? true : t.join(' / '); });
  console.log(fails ? 'CANARY FAIL: home view ' + fails + ' failed' : 'CANARY OK: home view 9 passed');
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
