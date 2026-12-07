// Usage: node slate-test.js [repo root]. Needs Playwright with Chromium. Last line CANARY OK or CANARY FAIL.
// B-096 steps 2b-5 (Dec 6): the blank slate draws NeoHippo's cards and an assistant's 'show' with the shared renderers,
// drops a card shown 10+ times and never tapped, answers an ask with a card from the app's own data plus what the
// engine's 'ask' recalls, keeps anything else as a capture, and every renderer draws in light and dark with no errors.
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..')); const today = new Date().toISOString().slice(0, 10);
const hr = new Date().getHours(), arr = (n) => { const a = new Array(24).fill(0); a[hr] = n; return a; };
const home = { id: 'SC-home', title: 'Home', shape: 'home', steps: [], done: [], open: [], opens: 'slate' };
const bl = []; for (let i = 0; i < 20; i++) bl.push({ 'Backlog ID': 'K-' + (200 + i), Idea: 'x', Status: i < 12 ? 'Done' : 'To build', 'Added on': today, 'Done on': i < 12 ? today : '' });
const base = { at: today + 'T10:00:00', today, me: { who: 'Alex', scope: 'all', label: 'Alex phone' }, admin: [{ Item: 'Call the plumber', Status: 'Needs action', ID: 'PK-plumb', 'Who does it': 'You', Due: today }], projects: [], meals: [],
  pantry: [{ Item: 'Oat milk', Status: 'Out' }, { Item: 'Eggs', Status: 'Low' }, { Item: 'Rice', Status: 'In stock' }], schedule: [], sources: [], runs: [], friction: [], releases: [], members: [], balances: [],
  backlog: bl, health: [{ Date: today, Indicator: 'I20 Token efficiency', Value: '85' }], lists: [{ List: 'Screen', Value: 'tomten dev' }, { List: 'Indicator', Value: 'I20 Token efficiency', Target: '80' }],
  screens: [home], can: ['view', 'ask', 'todo'] };
const mem = { taps: { pace: arr(0) }, asks: [], stats: { efficiency: { shown: 14, tapped: 0, ms: null }, pace: { shown: 14, tapped: 3, ms: 2100 } },
  cards: [{ key: 'memory: on this day', id: 'M-1', title: 'On this day, 3 years ago', text: 'Hiked Tilden with Neko', link: 'https://drive.google.com/file/d/abcdefghijkl/view', when: '2023-12-06', weight: 3 },
    { key: 'memory: today', id: 'M-2', title: 'About daycare, on today’s plan', text: 'Orinda Montessori is the first choice.', link: '', when: today, weight: 4 }] };
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); } }); }).listen(8798);
let pass = 0, fail = 0; const ok = (n, c, info) => { if (c) pass++; else fail++; console.log((c ? 'PASS | ' : 'FAIL | ') + n + (c ? '' : ' | ' + (info || ''))); };
(async () => {
  const b = await chromium.launch();
  const open = async (data, scheme) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme || 'light' }); const p = await ctx.newPage(); const errs = [], posts = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await ctx.route('https://drive.google.com/**', (rt) => rt.fulfill({ status: 404, body: '' }));
    await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await ctx.route('https://backend.example/**', (rt) => { const q = rt.request(); if (q.method() !== 'POST') return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
      const body = JSON.parse(q.postData() || '{}'); posts.push(body);
      if (body.action === 'ask') return rt.fulfill({ body: 'ok ' + JSON.stringify({ mode: 'words', memories: /daycare/.test(body.q) ? [{ id: 'M-2', when: today + ' 08:00', text: 'Orinda Montessori is the first choice.', link: '' }] : [] }) });
      if (body.action === 'todo') return rt.fulfill({ body: /out of/.test(body.text) ? 'ok said: Oat milk is marked out on the Pantry.' : 'ok PK-cap-1' });
      return rt.fulfill({ body: 'ok' }); });
    await p.goto('http://localhost:8798/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789'); await p.waitForTimeout(1500);
    return { p, ctx, errs, posts };
  };
  const lines = (p) => p.evaluate(() => [...document.querySelectorAll('#slate-lines > *')].map((x) => (x.classList.contains('v-card') ? 'card:' : '') + x.textContent.trim()));
  { // NeoHippo cards, the step-4 drop, and the shown report naming the cards
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    const t = await lines(p);
    const iO = t.findIndex((x) => /^card:On this day, 3 years ago/.test(x)), iF = t.findIndex((x) => /^card:About daycare/.test(x));
    ok('2b: NeoHippo cards join the slate as cards (on this day, then the fact about today), after a list that is growing', iO > 0 && iF > iO && /^Pace/.test(t[0] || '') && await p.locator('#slate-lines .v-photo').count() === 1, t.join(' / '));
    ok('4: a card shown 10+ times and never tapped drops below one that gets tapped', t.findIndex((x) => /^Pace/.test(x)) !== -1 && (t.findIndex((x) => /^Efficiency/.test(x)) === -1 || t.findIndex((x) => /^Efficiency/.test(x)) > t.findIndex((x) => /^Pace/.test(x))), t.join(' / '));
    const sh = posts.find((x) => x.action === 'view' && Array.isArray(x.shown));
    ok('1: what showed goes back to memory, memory cards included', sh && sh.shown.includes('memory: on this day') && sh.shown.includes('memory: today'), JSON.stringify(sh));
    await p.locator('#slate-lines button.v-card').first().click(); await p.waitForTimeout(300);
    const tp = posts.find((x) => x.action === 'view' && x.tapped);
    ok('1: a tap on a memory card is remembered with how soon', tp && tp.tapped === 'memory: today' && tp.ms >= 0, JSON.stringify(tp));
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // show: an assistant's view sits on top, with who sent it
    const { p, ctx, errs } = await open(Object.assign({}, base, { slateHabits: mem, slateShow: { view: { kind: 'spark', title: 'Weight, last 2 weeks', series: [188, 187.6, 187.1, 186.4], unit: 'lb' }, by: 'Claude chat', until: new Date(Date.now() + 3600e3).toISOString() } }));
    const s = await p.evaluate(() => { const x = document.querySelector('#slate-show .v-card'); return x ? x.textContent + '|' + !!x.querySelector('svg.v-spark polyline') : ''; });
    ok('show: an assistant\'s view is drawn on top with the shared sparkline, naming who sent it', /Weight, last 2 weeks/.test(s) && /186\.4/.test(s) && /from Claude chat/.test(s) && /\|true$/.test(s), s);
    const { p: p2, ctx: c2 } = await open(Object.assign({}, base, { slateShow: { view: { kind: 'text', title: 'Old', text: 'x' }, by: 'x', until: new Date(Date.now() - 1000).toISOString() } }));
    ok('show: an expired view is not drawn', await p2.locator('#slate-show .v-card').count() === 0); await c2.close();
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // ask and tell
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    await p.fill('#slate-q', 'what are we low on?'); await p.press('#slate-q', 'Enter'); await p.waitForTimeout(800);
    let a = await p.evaluate(() => document.getElementById('slate-answer').textContent);
    const ask = posts.find((x) => x.action === 'ask');
    ok('3/5: a question about the pantry draws the low-or-out list from the app\'s own data', /Low or out/.test(a) && /Oat milk/.test(a) && /Eggs/.test(a) && !/Rice/.test(a), a);
    ok('2b: the ask goes to the engine (recall first, remembered there) naming what the app drew', ask && ask.q === 'what are we low on?' && ask.shown === 'list: Low or out', JSON.stringify(ask));
    await p.fill('#slate-q', 'what do we know about daycare?'); await p.press('#slate-q', 'Enter'); await p.waitForTimeout(800);
    a = await p.evaluate(() => document.getElementById('slate-answer').textContent);
    ok('2b: a question the app has no data for is answered from NeoHippo', /From memory/.test(a) && /Orinda Montessori/.test(a), a);
    await p.fill('#slate-q', 'how is efficiency?'); await p.press('#slate-q', 'Enter'); await p.waitForTimeout(800);
    ok('3: efficiency answers with the ring renderer', await p.locator('#slate-answer svg.v-ring').count() === 1);
    await p.fill('#slate-q', 'is the moon made of cheese?'); await p.press('#slate-q', 'Enter'); await p.waitForTimeout(800);
    a = await p.evaluate(() => document.getElementById('slate-answer').textContent);
    ok('an ask nothing answers says so plainly', /Nothing on that yet/.test(a), a);
    await p.fill('#slate-q', 'we are out of oat milk'); await p.press('#slate-q', 'Enter'); await p.waitForTimeout(800);
    a = await p.evaluate(() => document.getElementById('slate-answer').textContent);
    const td = posts.filter((x) => x.action === 'todo').pop();
    ok('a statement is a capture: private, through the recognizer, its sentence shown', td && td.private === true && td.text === 'we are out of oat milk' && /Oat milk is marked out/.test(a), JSON.stringify(td) + ' ' + a);
    ok('the slate still has one button besides its cards and lines: Talk', await p.evaluate(() => [...document.querySelectorAll('#slate .slate-foot button')].filter((x) => x.offsetParent && x.className === 'slate-talk').length === 1));
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  // every renderer, light and dark, a phone width with no sideways scroll
  for (const scheme of ['light', 'dark']) {
    const { p, ctx, errs } = await open(Object.assign({}, base), scheme);
    const r = await p.evaluate(() => { const box = document.getElementById('slate-answer'); const V = window.TomtenViews;
      const vs = [{ kind: 'big', title: 'Big', value: 12345, unit: 'USD' }, { kind: 'spark', title: 'Spark', series: [1, 3, 2, 5] }, { kind: 'ring', title: 'Ring', value: 72, target: 80 }, { kind: 'list', title: 'List', items: ['a', { text: 'b', sub: 'c' }] }, { kind: 'photo', title: 'Photo', link: 'https://drive.google.com/file/d/abcdefghijkl/view' }, { kind: 'text', title: 'Text', text: 'Hello' }, { kind: 'html', title: 'No' }];
      const got = vs.map((v) => V.draw(v)); got.filter(Boolean).forEach((n) => box.append(n));
      return { kinds: V.kinds.join(','), drawn: got.map((g) => !!g).join(','), wide: document.documentElement.scrollWidth > window.innerWidth }; });
    ok('3: every renderer draws (' + scheme + '); an unknown kind draws nothing; no sideways scroll', r.kinds === 'big,spark,ring,list,photo,text' && r.drawn === 'true,true,true,true,true,true,false' && !r.wide, JSON.stringify(r));
    await p.waitForTimeout(400); ok('no page errors (' + scheme + ')', !errs.length, errs.join('; ')); await ctx.close();
  }
  console.log(fail ? 'CANARY FAIL: slate ' + fail + ' failed, ' + pass + ' passed' : 'CANARY OK: slate ' + pass + ' passed');
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
