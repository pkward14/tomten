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
  screens: [home], can: ['view', 'ask', 'todo', 'here', 'show', 'device'] };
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
      if (body.action === 'ask') return rt.fulfill({ body: 'ok ' + JSON.stringify({ mode: 'words', memories: /daycare|skylight/.test(body.q) ? [{ id: 'M-2', when: today + ' 08:00', text: /skylight/.test(body.q) ? 'Warranty claim filed for the skylight leak.' : 'Orinda Montessori is the first choice.', link: '' }] : [],
        ragnar: /skylight/.test(body.q) ? { say: 'You filed a warranty claim on Dec 2. The roofers broke it, naturally.', answer: 'The skylight started leaking after the roof job, and you filed a warranty claim on Dec 2.', used: ['M-2'], sure: 'yes' }
          : /low on/.test(body.q) && (body.views || []).includes('pantry') ? { say: 'Oat milk is gone and eggs are low. Have a look.', show: 'pantry', used: [], sure: 'yes' }
          : /efficien/.test(body.q) && (body.views || []).includes('efficiency') ? { say: 'Eighty-five. Above target, for once.', show: 'efficiency', used: [], sure: 'yes' }
          : /are you there/.test(body.q) ? { say: 'Fine. I am here.', answer: 'Fine. I am here.', used: [], sure: 'yes', show: '', audio: 'SUQzBA==' }
          : /^hi ragnar/i.test(body.q) ? { say: 'What now.', show: '', used: [], sure: 'yes' } : null }) });
      if (body.action === 'device') return rt.fulfill({ body: 'ok ' + 'a'.repeat(48) + ' https://backend.example/exec' });
      if (body.action === 'todo') return rt.fulfill({ body: /out of/.test(body.text) ? 'ok said: Oat milk is marked out on the Pantry.' : 'ok PK-cap-1' });
      return rt.fulfill({ body: 'ok' }); });
    await p.goto('http://localhost:8798/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789'); await p.waitForTimeout(1500);
    return { p, ctx, errs, posts };
  };
  const lines = (p) => p.evaluate(() => [...document.querySelectorAll('#slate-lines > *')].map((x) => (x.classList.contains('v-card') ? 'card:' : '') + x.textContent.trim()));
  { // NeoHippo cards, the step-4 drop, and the shown report naming the cards
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    const home = await p.evaluate(() => [document.getElementById('slate-hello').textContent, document.getElementById('slate-say').textContent, document.getElementById('slate-lines').children.length]);
    ok('tomten home (PK Dec 6 21:36): nothing on screen but the tomten; the question is there for screen readers only', home[0] === '' && home[1] === 'What would you like to see?' && home[2] === 0 && await p.evaluate(() => getComputedStyle(document.getElementById('slate-say')).width === '1px' && !!document.querySelector('#slate-talk svg')), JSON.stringify(home));
    await p.evaluate(() => { localStorage.setItem('life.slateQuiet', '1'); window.TomtenSlate.input("what's up"); }); await p.waitForTimeout(400);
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
  { // Mac: any letter opens a box to type to Ragnar, Enter asks him, Esc closes it (PK Dec 6 22:09)
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    await p.keyboard.press('h'); await p.waitForTimeout(100);
    ok('mac: a letter opens the type box with it', await p.evaluate(() => { const b = document.getElementById('ask-input'); return !!b && !!b.offsetParent && b.value === 'h' && document.activeElement === b; }));
    await p.keyboard.type('ow are you'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    ok('mac: Enter asks Ragnar what was typed', posts.some((x) => x.action === 'ask' && /how are you/i.test(x.q || '')), JSON.stringify(posts.map((x) => x.action)));
    await p.keyboard.press('x'); await p.keyboard.press('Escape'); ok('mac: Esc clears the box and lets go of it', await p.evaluate(() => { const b = document.getElementById('ask-input'); return b.value === '' && document.activeElement !== b; }));
    ok('mac: no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // a real voice (PK Dec 6 22:55): the engine's MP3 is played on one audio element; the words show too
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    await p.evaluate(() => { window.__played = []; HTMLMediaElement.prototype.play = function () { window.__played.push(String(this.src).slice(0, 30)); return Promise.resolve(); }; });
    await p.evaluate(() => window.TomtenSlate.input('are you there')); await p.waitForTimeout(600);
    ok('voice: the ask says a voice is wanted', posts.some((x) => x.action === 'ask' && x.voice === true), JSON.stringify(posts.filter((x) => x.action === 'ask')));
    ok('voice: Ragnar\'s MP3 is played', await p.evaluate(() => window.__played.some((x) => /^data:audio\/mpeg;base64,SUQz/.test(x))), JSON.stringify(await p.evaluate(() => window.__played)));
    ok('voice: his words show as well', await p.evaluate(() => document.body.classList.contains('slate-words') && /Fine\. I am here\./.test(document.getElementById('slate-say').textContent)));
    ok('voice: no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // every screen (PK Dec 7 06:58): a box to type a question and a line saying the app is up to date
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    await p.evaluate(() => { location.hash = '#today'; }); await p.waitForTimeout(100); await p.evaluate(() => document.querySelector('#tabs button[data-tab="today"], #tabs button') && null);
    const names = await p.evaluate(() => [...document.querySelectorAll('.screen')].map((x) => x.id).filter((id) => !/^(setup|slate)$/.test(id)).slice(0, 4));
    await p.evaluate(() => document.getElementById('slate-more') && (document.getElementById('slate-more').hidden = false, document.getElementById('slate-more').click())); await p.waitForTimeout(200);
    const onOther = await p.evaluate(() => !document.body.classList.contains('blank'));
    ok('ask box: shows on a screen that is not the home', onOther && await p.evaluate(() => { const b = document.getElementById('ask-input'); return !!b.offsetParent; }), JSON.stringify(names));
    ok('up to date: every screen says which build and that it is current', /^Up to date · build \d+$/.test(await p.evaluate(() => document.getElementById('app-state').textContent)) && await p.evaluate(() => !!document.getElementById('app-state').offsetParent), await p.evaluate(() => document.getElementById('app-state').textContent));
    await p.fill('#ask-input', 'what is on today'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    ok('ask box: sending from another screen asks Ragnar and goes to the tomten home', posts.some((x) => x.action === 'ask' && x.q === 'what is on today') && await p.evaluate(() => document.body.classList.contains('blank')), JSON.stringify(posts.map((x) => x.action)));
    ok('ask box: no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // ask and tell: Talk is the only control; an answer takes over the whole slate (PK Dec 6 17:52)
    const { p, ctx, errs, posts } = await open(Object.assign({}, base, { slateHabits: mem }));
    const say = () => p.evaluate(() => document.getElementById('slate-say').textContent), body = () => p.evaluate(() => document.getElementById('slate-lines').textContent);
    const ask = async (t) => { await p.evaluate((x) => window.TomtenSlate.input(x), t); await p.waitForTimeout(500); };
    ok('On the slate: the tomten, and the one ask box at the foot (PK Dec 7); no Everything else while speech works', await p.evaluate(() => ![...document.querySelectorAll('#slate input, #slate form')].some((x) => x.offsetParent) && !!document.getElementById('ask-input').offsetParent && [...document.querySelectorAll('#slate .slate-foot button')].filter((x) => x.offsetParent).map((x) => x.className).join(',') === (window.webkitSpeechRecognition || window.SpeechRecognition ? 'slate-talk' : 'slate-talk,slate-more')));
    await ask('what are we low on?');
    let a = await body(); const q = posts.find((x) => x.action === 'ask');
    ok('p41: Ragnar answers a pantry question in his words and chooses to show the low-or-out list', /Oat milk is gone/.test(await say()) && /Low or out/.test(a) && /Oat milk/.test(a) && !/Rice/.test(a) && !/Pace/.test(a), (await say()) + ' | ' + a);
    const last = posts.filter((x) => x.action === 'ask').pop();
    ok('p41: the views on offer go with the question', last && (last.views || []).includes('pantry') && (last.views || []).includes('today') === false, JSON.stringify(last && last.views));
    ok('2b: the ask goes to the engine (recall first, remembered there) naming what the app drew', q && q.q === 'what are we low on?' && q.shown === 'list: Low or out (2 low or out: Oat milk, Eggs.)', JSON.stringify(q));
    await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(300);
    ok('morph: the answer holds the screen (a re-render does not wipe it)', /Low or out/.test(await body()));
    await ask('what do we know about daycare?');
    await p.waitForTimeout(1700);
    ok('if the voice never starts (no voices here), Ragnar\'s words show on screen', await p.evaluate(() => document.body.classList.contains('slate-words') && getComputedStyle(document.getElementById('slate-say')).width !== '1px'));
    ok('voice: a question only memory answers is said, with nothing on screen but the tomten', /Orinda Montessori/.test(await say()) && (await body()) === '' && await p.evaluate(() => !document.body.classList.contains('slate-visual')), (await say()) + ' | ' + (await body()));
    await p.evaluate(() => localStorage.setItem('life.slateQuiet', '1')); // the rest of this block reads the words, as quiet mode shows them
    await ask('how is efficiency?');
    ok('3: efficiency answers with the ring renderer', await p.locator('#slate-lines svg.v-ring').count() === 1);
    ok('what PK said shows above the answer', /“how is efficiency\?”/.test(await p.evaluate(() => document.getElementById('slate-hello').textContent)));
    await ask('hi ragnar'); await ask('what are we low on?');
    const h2 = posts.filter((x) => x.action === 'ask').pop();
    ok('p41: the conversation so far goes with each turn', h2 && (h2.history || []).some((x) => /hi ragnar/i.test(x.q) && x.a === 'What now.'), JSON.stringify(h2 && h2.history));
    await ask('never mind'); await ask('is the moon made of cheese?');
    ok('p41: "never mind" starts a fresh conversation', ((posts.filter((x) => x.action === 'ask').pop() || {}).history || []).length === 0);
    await ask('what do we know about daycare?'); await ask('what about last year?');
    const fq = posts.filter((x) => x.action === 'ask').pop();
    ok('glasses: a follow-up builds on the last question', fq && fq.q === 'what do we know about daycare?. what about last year?', JSON.stringify(fq));
    await ask('quiet');
    ok('glasses: "quiet" answers on screen only (kept on this device)', /Quiet/.test(await say()) && await p.evaluate(() => localStorage.getItem('life.slateQuiet') === '1'));
    await ask('talk to me');
    await ask('what do our disclosures say about the skylights?');
    ok('p34/p40: Ragnar answers in his own words, said out loud; nothing but the tomten on screen', /roofers broke it, naturally/.test(await say()) && (await body()) === '', (await say()) + ' | ' + (await body()));
    await ask('is the moon made of cheese?');
    ok('an ask nothing answers says so plainly', /nothing on that/i.test(await say()), await say());
    await ask('we are out of oat milk');
    const td = posts.filter((x) => x.action === 'todo').pop();
    ok('a statement is a capture: private, through the recognizer, its sentence becomes the slate', td && td.private === true && td.text === 'we are out of oat milk' && /Oat milk is marked out/.test(await say()), JSON.stringify(td) + ' ' + (await say()));
    await ask('never mind');
    ok('saying "never mind" puts the home back', (await say()) === 'What would you like to see?', await say());
    await ask('open money');
    ok('"open <screen>" goes there by voice (money has no data here, so Today)', await p.evaluate(() => !document.getElementById('slate').offsetParent || document.getElementById('slate').hidden));
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // K-104: tomten follows PK. Phone commands, and the answer sent on to the screen where he is
    const { p, ctx, errs, posts } = await open(Object.assign({}, base));
    const ask = async (t) => { await p.evaluate((x) => window.TomtenSlate.input(x), t); await p.waitForTimeout(500); };
    await ask("I'm in the kitchen");
    ok('K-104: "I\'m in the kitchen" tells the engine where PK is', posts.some((x) => x.action === 'here' && x.place === 'kitchen'), JSON.stringify(posts.slice(-2)));
    await ask('what are we low on?');
    const sh = posts.filter((x) => x.action === 'show').pop();
    ok('K-104: an answer follows PK to the screen in his room (the same view, data only, marked as the phone\'s echo)', sh && sh.follow === true && sh.echo === true && !sh.place && sh.view.kind === 'list' && !sh.view.to && /Oat milk is gone/.test(sh.say), JSON.stringify(sh));
    await ask('what are we low on on the office tv?');
    const sh2 = posts.filter((x) => x.action === 'show').pop();
    ok('K-104: "on the office TV" sends it to that screen and says so', sh2 && sh2.place === 'office' && sh2.follow === false && /On the office screen/.test(await p.evaluate(() => document.getElementById('slate-say').textContent)), JSON.stringify(sh2));
    await ask('add a screen in the living room');
    const dv = posts.filter((x) => x.action === 'device').pop(), card = await p.evaluate(() => document.getElementById('slate-lines').textContent);
    ok('K-104: "add a screen in the living room" makes a show key and shows its link once', dv && dv.kind === 'show' && dv.place === 'Living Room' && /#surface&su=https%3A%2F%2Fbackend\.example%2Fexec&sk=a{48}/.test(card), JSON.stringify(dv) + ' ' + card);
    await ask('add a tag for the kitchen');
    const tg = posts.filter((x) => x.action === 'device').pop(), tc = await p.evaluate(() => document.getElementById('slate-lines').textContent);
    ok('K-104: "add a tag for the kitchen" makes a tell key and gives the Shortcut link and steps', tg && tg.kind === 'tell' && tg.place === 'Kitchen' && /\?api=tell&k=a{48}/.test(tc) && /here = true/.test(tc), tc);
    await ask("I'm heading out");
    ok('K-104: "I\'m heading out" says PK left', posts.some((x) => x.action === 'here' && x.away === true));
    await ask('stop following me');
    ok('K-104: "stop following me"', posts.some((x) => x.action === 'here' && x.follow === false));
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // K-104: the full app on a Mac or iPad can be a room's screen ('this is the office')
    const S = { view: { kind: 'text', title: 'Flights to Miami', text: '$312' }, by: 'PK', until: new Date(Date.now() + 600000).toISOString(), follow: true, echo: true };
    const { p, ctx, errs } = await open(Object.assign({}, base, { slateShow: S, here: { place: 'office' } }));
    ok('K-104: without a place, a device never draws an answer that followed PK (the asking phone\'s echo)', await p.locator('#slate-show .v-card').count() === 0);
    await p.evaluate(() => window.TomtenSlate.input('this is the office')); await p.evaluate(() => window.TomtenSlate.home());
    ok('K-104: once "this is the office", a view following PK shows here when he is in the office', /Flights to Miami/.test(await p.evaluate(() => document.getElementById('slate-show').textContent)));
    ok('no page errors', !errs.length, errs.join('; ')); await ctx.close();
  }
  { // K-104: a screen in surface mode
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, colorScheme: 'dark' }), p = await ctx.newPage(), errs = [], hits = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    let stg = { place: 'Living room', here: false, view: null };
    await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await ctx.route('https://backend.example/**', (rt) => { const u = new URL(rt.request().url()); hits.push(u.search); if (u.searchParams.get('api') === 'stage') { if (u.searchParams.get('here')) stg.here = true; return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(u.searchParams.get('k') === 'bad' ? { error: 'denied' } : stg) }); } return rt.fulfill({ status: 500, body: '' }); });
    await p.goto('http://localhost:8798/#surface&su=' + encodeURIComponent('https://backend.example/exec') + '&sk=' + 's'.repeat(48)); await p.waitForTimeout(1200);
    let t = await p.evaluate(() => document.getElementById('surface') && document.getElementById('surface').textContent);
    ok('K-104 screen: idle is a clock and the place, nothing else of the app', /\d{1,2}:\d{2}/.test(t || '') && /Living room/.test(t) && await p.evaluate(() => [...document.body.children].filter((x) => x.id !== 'surface' && x.offsetParent).length === 0) && await p.evaluate(() => location.hash === '#surface' && localStorage.getItem('life.key') === null), t);
    stg = { place: 'Living room', here: true, view: { kind: 'big', title: 'Flights to Miami', value: '312', unit: 'USD' }, say: 'Cheapest is 312 dollars.', id: 'v1' };
    await p.waitForTimeout(3600); t = await p.evaluate(() => document.getElementById('surface').textContent);
    ok('K-104 screen: a view sent here takes the whole screen within a few seconds', /Cheapest is 312 dollars/.test(t) && /Flights to Miami/.test(t) && /312/.test(t), t);
    await p.mouse.click(600, 400); await p.waitForTimeout(400);
    ok('K-104 screen: a tap says "I\'m here"', hits.some((h) => /here=1/.test(h)), hits.slice(-3).join(' '));
    ok('K-104 screen: no sideways scroll at TV size', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
    await p.reload(); await p.waitForTimeout(1200);
    ok('K-104 screen: it remembers itself after a reload (key kept on that device only)', /Cheapest|Flights|Living room/.test(await p.evaluate(() => (document.getElementById('surface') || {}).textContent || '')));
    ok('no page errors (screen)', !errs.length, errs.join('; ')); await ctx.close();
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
