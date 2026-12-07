// Usage: node slate-test.js [repo root]. Needs Playwright with Chromium. Last line CANARY OK or CANARY FAIL.
// B-096 steps 2b-5 (Dec 6; build 94: Talk the only control, the answer morphs the whole slate): the blank slate draws NeoHippo's cards and an assistant's 'show' with the shared renderers,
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
    const home = await p.evaluate(() => [document.getElementById('slate-hello').textContent, document.getElementById('slate-say').textContent, document.getElementById('slate-lines').children.length]);
    ok('glasses: the home is a greeting and one question, nothing else until asked', /^Good (morning|afternoon|evening), Alex\.$/.test(home[0]) && home[1] === 'What would you like to see?' && home[2] === 0, JSON.stringify(home));
    await p.evaluate(() => window.TomtenSlate.input("what's up")); await p.waitForTimeout(400);
    const t = await lines(p);
    const iO = t.findIndex((x) => /^card:On this day, 3 years ago/.test(x)), iF = t.findIndex((x) => /^card:About daycare/.test(x));
    ok('2b: NeoHippo cards join the slate as cards (on this day, then the fact about today), after a list that is growing', iO > 0 && iF > iO && /^Pace/.test(t[0] || '') && await p.locator('#slate-lines .v-photo').count() === 1, t.join(' / '));
    ok('4: a card shown 10+ times and never tapped drops below one that gets tapped', t.findIndex((x) => /^Pace/.test(x)) !== -1 && (t.findIndex((x) => /^Efficiency/.test(x)) === -1 || t.findIndex((x) => /^Efficiency/.test(x)) > t.findIndex((x) => /^Pace/.test(x))), t.join(' / '));
    const sh = posts.filter((x) => x.action === 'view' && Array.isArray(x.shown)).pop();
    ok('1: what "what\'s up" showed goes back to memory, memory cards included', sh && sh.shown.includes('memory: on this day') && sh.shown.includes('memory: today'), JSON.stringify(sh));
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
  { // ask and tell: Talk is the only control; an answer takes over the whole slate (PK Dec 6 17:52)
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    const say = () => p.evaluate(() => document.getElementById('slate-say').textContent), body = () => p.evaluate(() => document.getElementById('slate-lines').textContent);
    const ask = async (t) => { await p.evaluate((x) => window.TomtenSlate.input(x), t); await p.waitForTimeout(500); };
    ok('Talk is the only control: no text box, no Everything else while speech works', await p.evaluate(() => !document.querySelector('#slate input, #slate form') && [...document.querySelectorAll('#slate .slate-foot button')].filter((x) => x.offsetParent).map((x) => x.className).join(',') === (window.webkitSpeechRecognition || window.SpeechRecognition ? 'slate-talk' : 'slate-talk,slate-more')));
    await ask('what are we low on?');
    let a = await body(); const q = posts.find((x) => x.action === 'ask');
    ok('morph: a pantry question turns the slate into the low-or-out list, its sentence on top', /low or out: Oat milk, Eggs/.test(await say()) && /Low or out/.test(a) && /Oat milk/.test(a) && !/Rice/.test(a) && !/Pace/.test(a), (await say()) + ' | ' + a);
    ok('2b: the ask goes to the engine (recall first, remembered there) naming what the app drew', q && q.q === 'what are we low on?' && q.shown === 'list: Low or out', JSON.stringify(q));
    await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(300);
    ok('morph: the answer holds the screen (a re-render does not wipe it)', /Low or out/.test(await body()));
    await ask('what do we know about daycare?');
    ok('2b: a question only memory answers: the slate becomes the memory card', /From memory/.test(await body()) && /Orinda Montessori/.test((await say()) + (await body())), (await say()) + ' | ' + (await body()));
    await ask('how is efficiency?');
    ok('3: efficiency answers with the ring renderer', await p.locator('#slate-lines svg.v-ring').count() === 1);
    ok('glasses: an answer ends by asking "Anything else?" and shows what was said', /Anything else\?/.test(await body()) && /“how is efficiency\?”/.test(await p.evaluate(() => document.getElementById('slate-hello').textContent)));
    await ask('what do we know about daycare?'); await ask('what about last year?');
    const fq = posts.filter((x) => x.action === 'ask').pop();
    ok('glasses: a follow-up builds on the last question', fq && fq.q === 'what do we know about daycare?. what about last year?', JSON.stringify(fq));
    await ask('quiet');
    ok('glasses: "quiet" answers on screen only (kept on this device)', /Quiet/.test(await say()) && await p.evaluate(() => localStorage.getItem('life.slateQuiet') === '1'));
    await ask('talk to me');
    await ask('is the moon made of cheese?');
    ok('an ask nothing answers says so plainly', /nothing on that yet/i.test(await say()), await say());
    await ask('we are out of oat milk');
    const td = posts.filter((x) => x.action === 'todo').pop();
    ok('a statement is a capture: private, through the recognizer, its sentence becomes the slate', td && td.private === true && td.text === 'we are out of oat milk' && /Oat milk is marked out/.test(await say()), JSON.stringify(td) + ' ' + (await say()));
    await ask('never mind');
    ok('saying "never mind" puts the home back', (await say()) === 'What would you like to see?', await say());
    await ask('open money');
    ok('"open <screen>" goes there by voice (money has no data here, so Today)', await p.evaluate(() => !document.getElementById('slate').offsetParent || document.getElementById('slate').hidden));
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  // every renderer, light and dark, a phone width with no sideways scroll
  for (const scheme of ['light', 'dark']) {
    const { p, ctx, errs } = await open(Object.assign({}, base), scheme);
    const r = await p.evaluate(() => { const box = document.getElementById('slate-lines'); window.TomtenSlate.input('how is efficiency?'); const V = window.TomtenViews;
      const vs = [{ kind: 'big', title: 'Big', value: 12345, unit: 'USD' }, { kind: 'spark', title: 'Spark', series: [1, 3, 2, 5] }, { kind: 'ring', title: 'Ring', value: 72, target: 80 }, { kind: 'list', title: 'List', items: ['a', { text: 'b', sub: 'c' }] }, { kind: 'photo', title: 'Photo', link: 'https://drive.google.com/file/d/abcdefghijkl/view' }, { kind: 'text', title: 'Text', text: 'Hello' }, { kind: 'html', title: 'No' }];
      const got = vs.map((v) => V.draw(v)); got.filter(Boolean).forEach((n) => box.append(n));
      return { kinds: V.kinds.join(','), drawn: got.map((g) => !!g).join(','), wide: document.documentElement.scrollWidth > window.innerWidth }; });
    ok('3: every renderer draws (' + scheme + '); an unknown kind draws nothing; no sideways scroll', r.kinds === 'big,spark,ring,list,photo,text' && r.drawn === 'true,true,true,true,true,true,false' && !r.wide, JSON.stringify(r));
    await p.waitForTimeout(400); ok('no page errors (' + scheme + ')', !errs.length, errs.join('; ')); await ctx.close();
  }
  console.log(fail ? 'CANARY FAIL: slate ' + fail + ' failed, ' + pass + ' passed' : 'CANARY OK: slate ' + pass + ' passed');
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
