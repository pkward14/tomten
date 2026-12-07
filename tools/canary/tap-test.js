// tomten canary (B-093): the app answers a done, pantry or capture tap before the engine does. Loads the app with made-up data, ticks a
// to-do whose POST takes 2 s and checks the row leaves the list at once; then ticks one the engine refuses and checks
// the row comes back with one plain line. Usage: node tap-test.js [repo root]. Needs Playwright with Chromium.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const today = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })(); // local date: the UTC one is tomorrow after 4 PM Pacific
const todo = (Item, ID) => ({ Item, Category: 'To-do', For: 'Alex', Due: today, Status: 'Needs action', 'Next step': 'x', ID, Visibility: 'Household', 'Who does it': 'You' });
const sample = { at: today + 'T10:00:00', today, me: { who: 'Alex', code: 'AB', scope: 'all', label: 'Alex phone' },
  admin: [todo('Book the plumber', 'H-plumber'), todo('Return the drill', 'H-drill')], projects: [], meals: [], pantry: [{ Item: 'Milk', Quantity: '1', Unit: 'gal', Status: 'Low' }, { Item: 'Oats', Quantity: '1', Unit: 'bag', Status: 'Low' }], balances: [], schedule: [],
  subscriptions: [], monthly: [], transactions: [], week: [], todayPlan: [], food: [], sessions: [], sources: [], runs: [], health: [], friction: [],
  releases: [], backlog: [], lists: [], members: [], can: ['pantry', 'undo', 'rhythm', 'view', 'speed'], rhythms: [{ ID: 'R-bins', Item: 'Bins out', Every: 'Week', 'Next due': today, 'Last done': '' }, { ID: 'R-filter', Item: 'Change the water filter', Every: 'Month', 'Next due': today, 'Last done': '' }] };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(8766);
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS | ' : 'FAIL | ') + name + (cond ? '' : ' | ' + (info || ''))); };
const views = []; // B-087 1b: what the app said it showed
const speeds = []; // B-092: what the app said about its own speed
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://backend.example/**', async (rt) => {
    const q = rt.request();
    if (q.method() !== 'POST') return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) });
    const body = JSON.parse(q.postData() || '{}');
    if (body.action === 'view') views.push(body);
    if (body.action === 'speed') speeds.push(body);
    if (['done', 'pantry', 'todo', 'rhythm'].indexOf(body.action) === -1) return rt.fulfill({ body: 'ok' });
    await new Promise((res) => setTimeout(res, 2000));
    if (body.action === 'rhythm') { if (body.id === 'R-filter') return rt.fulfill({ body: 'refused: Rhythms is held by Chat: house (until 11:00)' }); const x = sample.rhythms.find((r) => r.ID === body.id); x['Next due'] = '2099-01-01'; return rt.fulfill({ body: 'ok 2099-01-01' }); }
    if (body.action === 'todo') return rt.fulfill({ body: /refuse me/.test(body.text) ? 'refused: the engine is busy' : 'ok H-new' });
    if (body.action === 'pantry') { if (body.item === 'Oats') return rt.fulfill({ body: 'refused: Pantry is held by Chat: groceries (until 11:00)' }); sample.pantry.find((r) => r.Item === body.item).Status = body.to; return rt.fulfill({ body: 'ok' }); }
    if (body.id === 'H-drill') return rt.fulfill({ body: 'refused: H-drill is held by Chat: tidy (until 11:00)' });
    sample.admin.find((r) => r.ID === body.id).Status = 'Done';
    return rt.fulfill({ body: 'ok' });
  });
  await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
  const p = await ctx.newPage();
  await p.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
  await p.waitForTimeout(1500);
  ok('B-092: on open the app reports once how long data took to show and the read took, as whole milliseconds', speeds.filter((x) => x.kind === 'open').length === 1 && speeds.filter((x) => x.kind === 'read').length === 1 && speeds.every((x) => Number.isInteger(x.ms) && x.ms > 0 && x.ms < 60000), JSON.stringify(speeds));
  ok('B-087 1b: on open the app tells the engine its first view once', views.length === 1 && views[0].view === 'today' && views[0].first === true, JSON.stringify(views));
  await p.click('#tabs button[data-go="home"]'); await p.waitForTimeout(300); await p.click('#tabs button[data-go="today"]'); await p.waitForTimeout(300); await p.click('#tabs button[data-go="home"]'); await p.waitForTimeout(300);
  ok('B-087 1b: a tab change is told once per view per 10 minutes, not as the first view', views.length === 2 && views[1].view === 'home' && views[1].first === false, JSON.stringify(views));
  await p.click('#tabs button[data-go="today"]'); await p.waitForTimeout(300);
  const count = (label) => p.$$eval('button.tick', (bs, l) => bs.filter((x) => x.getAttribute('aria-label') === l && x.offsetParent !== null).length, label);
  const n0 = await count('Done: Book the plumber');
  ok('the sample to-do shows with a tick', n0 > 0, String(n0));
  await p.click('button.tick[aria-label="Done: Book the plumber"] >> visible=true');
  await p.waitForTimeout(250);
  ok('a done tap leaves the list at once, before the engine answers (2 s)', await count('Done: Book the plumber') === 0, String(await count('Done: Book the plumber')));
  await p.waitForTimeout(2600);
  ok('after the engine says ok it stays done', await count('Done: Book the plumber') === 0);
  ok('B-092: a tap the engine accepted reports its time to the engine\'s yes, once', speeds.filter((x) => x.kind === 'tap').length === 1 && speeds.find((x) => x.kind === 'tap').ms >= 1900, JSON.stringify(speeds));
  await p.click('button.tick[aria-label="Done: Return the drill"] >> visible=true');
  await p.waitForTimeout(250);
  ok('a second tap also answers at once', await count('Done: Return the drill') === 0);
  await p.waitForTimeout(2600);
  const banner = await p.$eval('#banner', (x) => (x.hidden ? '' : x.textContent));
  ok('a refusal puts the row back with one plain line naming it', (await count('Done: Return the drill')) > 0 && /back on your list/.test(banner) && /Return the drill/.test(banner) && /held by Chat: tidy/.test(banner) && !/refused:/.test(banner), banner);
  const outs = (label) => p.$$eval('button', (bs, l) => bs.filter((x) => x.getAttribute('aria-label') === l && x.offsetParent !== null).length, label);
  await p.evaluate(() => { const t = document.querySelector('#tabs button[data-go="home"]'); if (t) t.click(); }); await p.waitForTimeout(300);
  if (await outs('Out of Milk')) {
    await p.click('button[aria-label="Out of Milk"] >> visible=true'); await p.waitForTimeout(250);
    ok('a pantry Out tap shows at once, before the engine answers', await outs('Out of Milk') === 0);
    await p.waitForTimeout(2600);
    ok('after the engine says ok the pantry row stays Out', await outs('Out of Milk') === 0);
    await p.click('button[aria-label="Out of Oats"] >> visible=true'); await p.waitForTimeout(250);
    ok('a second pantry tap also shows at once', await outs('Out of Oats') === 0);
    await p.waitForTimeout(2600);
    const ban2 = await p.$eval('#banner', (x) => (x.hidden ? '' : x.textContent));
    ok('a refused pantry tap goes back with one plain line', (await outs('Out of Oats')) > 0 && /Oats is back to Low/.test(ban2) && !/refused:/.test(ban2), ban2);
  } else ok('the pantry Out button shows (engine offers pantry)', false, 'no Out of Milk button on Home');
  await p.evaluate(() => { const t = document.querySelector('#tabs button[data-go="today"]'); if (t) t.click(); }); await p.waitForTimeout(300);
  if (await p.$('#add-text')) {
    const box = () => p.$eval('#add-text', (x) => x.value);
    await p.fill('#add-text', 'Buy stamps'); await p.press('#add-text', 'Enter'); await p.waitForTimeout(250);
    ok('a capture clears the box at once, before the engine answers', await box() === '' && !(await p.$eval('#add-text', (x) => x.disabled)));
    await p.waitForTimeout(2600);
    await p.fill('#add-text', 'please refuse me'); await p.press('#add-text', 'Enter'); await p.waitForTimeout(250);
    const mid = await box(); await p.waitForTimeout(2600);
    const ban3 = await p.$eval('#banner', (x) => (x.hidden ? '' : x.textContent));
    ok('a refused capture comes back into the box with one plain line', mid === '' && await box() === 'please refuse me' && /back in the box: the engine is busy/.test(ban3), mid + ' | ' + (await box()) + ' | ' + ban3);
  } else ok('the capture box shows', false);
  await p.evaluate(() => { const t = document.querySelector('#tabs button[data-go="home"]'); if (t) t.click(); }); await p.waitForTimeout(300);
  if (await outs('Done: Bins out')) {
    await p.click('button[aria-label="Done: Bins out"] >> visible=true'); await p.waitForTimeout(250);
    ok('a repeat Done leaves Repeats at once, before the engine answers', await outs('Done: Bins out') === 0);
    await p.waitForTimeout(2600);
    ok('after the engine says ok the repeat stays off', await outs('Done: Bins out') === 0);
    await p.click('button[aria-label="Done: Change the water filter"] >> visible=true'); await p.waitForTimeout(250);
    const gone = await outs('Done: Change the water filter') === 0; await p.waitForTimeout(2600);
    const ban4 = await p.$eval('#banner', (x) => (x.hidden ? '' : x.textContent));
    ok('a refused repeat goes back on Repeats with one plain line', gone && (await outs('Done: Change the water filter')) > 0 && /back on Repeats: Rhythms is held/.test(ban4), ban4);
  } else ok('the Repeats Done button shows (engine offers rhythm)', false);
  { // on open: the stored copy paints at once and the line says how old it is while the read is on its way
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 } });
    await c2.addInitScript((c) => { try { localStorage.setItem('life.cache', c); } catch (_) {} }, JSON.stringify(Object.assign({}, sample, { at: today + 'T07:05:00' })));
    await c2.route('https://backend.example/**', async (rt) => { await new Promise((res) => setTimeout(res, 3000)); rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }); });
    await c2.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p2 = await c2.newPage();
    await p2.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p2.waitForTimeout(600);
    const fresh = await p2.$eval('#fresh', (x) => x.textContent), rows = await p2.$$eval('button.tick', (bs) => bs.length);
    ok('on open the stored copy is on screen at once, and the line says how old it is while the read is on its way', rows > 0 && /^Updating… showing 7:05/.test(fresh), fresh + ' | ticks ' + rows);
    await c2.close();
  }
  { // B-093: a block tap (15 min later, skip) shows at once; a refusal puts the block back with one plain line.
    // Its own page in a time zone where it is about 10 AM now, so the Today hero shows the plan whatever the hour here.
    const k = ((10 - new Date().getUTCHours()) % 24 + 24) % 24, off = k > 14 ? k - 24 : k; // UTC+off, inside Etc/GMT's range
    const tz = off === 0 ? 'Etc/GMT' : 'Etc/GMT' + (off > 0 ? '-' : '+') + Math.abs(off);
    const loc = new Date(Date.now() + off * 3600e3), day = loc.toISOString().slice(0, 10), nowM = loc.getUTCHours() * 60 + loc.getUTCMinutes();
    const ck = (n) => { const h = Math.floor(n / 60), mm = n % 60; return ((h % 12) || 12) + ':' + String(mm).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
    const s3 = Object.assign({}, sample, { at: day + 'T10:00:00', today: day, can: ['block', 'undo', 'view'], admin: [], rhythms: [],
      schedule: [{ _row: 2, Date: day, Start: ck(nowM + 30), End: ck(nowM + 90), Block: 'Write chapter', 'What to do': 'Draft' }, { _row: 3, Date: day, Start: ck(nowM + 120), End: ck(nowM + 150), Block: 'Email', 'What to do': 'Inbox' }] });
    const c3 = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: tz });
    const asks = [];
    await c3.route('https://backend.example/**', async (rt) => { const q = rt.request();
      if (q.method() !== 'POST') return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(s3) });
      const body = JSON.parse(q.postData() || '{}'); if (body.action !== 'block') return rt.fulfill({ body: 'ok' });
      asks.push(body); await new Promise((res) => setTimeout(res, 2000));
      if (body.do === 'skip') return rt.fulfill({ body: 'refused: Schedule is held by Chat: plan (until 11:00)' });
      const x = s3.schedule.find((r) => r._row === body.row); x.Start = ck(nowM + 45); x.End = ck(nowM + 105); x.Block = 'Write chapter (was ' + body.start + ')';
      return rt.fulfill({ body: 'ok moved' }); });
    await c3.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p3 = await c3.newPage();
    await p3.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p3.waitForTimeout(1500);
    const hero = () => p3.$eval('#today-hero', (x) => x.textContent);
    if (await p3.$('button[aria-label="Push Write chapter 15 minutes later"]')) {
      await p3.click('button[aria-label="Push Write chapter 15 minutes later"]'); await p3.waitForTimeout(250);
      const h1 = await hero();
      ok('B-093: 15 min later shows the block at its new time at once, before the engine answers (2 s)', h1.indexOf(ck(nowM + 45) + '–' + ck(nowM + 105)) !== -1 && asks.length === 1 && asks[0].start === ck(nowM + 30), h1);
      await p3.waitForTimeout(2800);
      ok('B-093: after the engine says ok, the refresh keeps the new time', (await hero()).indexOf(ck(nowM + 45)) !== -1, await hero());
      await p3.click('button[aria-label^="Skip Write chapter"]'); await p3.waitForTimeout(150);
      await p3.click('button[aria-label^="Skip Write chapter"]'); await p3.waitForTimeout(250);
      const h2 = await hero();
      ok('B-093: a skip takes the block off the headline at once; the next block leads', /Email/.test(h2) && !/Write chapter/.test(h2), h2);
      await p3.waitForTimeout(2600);
      const h3 = await hero(), ban5 = await p3.$eval('#banner', (x) => (x.hidden ? '' : x.textContent));
      ok('B-093: a refused skip puts the block back with one plain line', /Write chapter/.test(h3) && /Not changed, so “Write chapter/.test(ban5) && /held by Chat: plan/.test(ban5) && !/refused:/.test(ban5), h3 + ' | ' + ban5);
    } else ok('B-093: the block buttons show on Today (engine offers block)', false, await hero());
    await c3.close();
  }
  { // B-095 part 2: Talk puts the words heard into the box and sends nothing by itself (a pretend recognizer)
    const c4 = await b.newContext({ viewport: { width: 390, height: 844 } }), sent = [];
    await c4.addInitScript(() => { window.webkitSpeechRecognition = function () { const r = this;
      r.start = () => setTimeout(() => { r.onresult({ results: [[{ transcript: 'buy' }], [{ transcript: ' stamps' }]] }); setTimeout(() => r.onend(), 50); }, 50); r.stop = () => r.onend(); }; window.SpeechRecognition = window.webkitSpeechRecognition; });
    await c4.route('https://backend.example/**', async (rt) => { const q = rt.request(); if (q.method() === 'POST') { sent.push(JSON.parse(q.postData() || '{}').action); return rt.fulfill({ body: 'ok' }); } rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }); });
    await c4.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p4 = await c4.newPage(); p4.on('pageerror', (e) => console.log('PAGEERR', e.message)); p4.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
    await p4.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p4.waitForTimeout(1200); await p4.evaluate(() => { const t = document.querySelector('#tabs button[data-go="today"]'); if (t) t.click(); }); await p4.waitForTimeout(200);
    const shown = await p4.$eval('#add-mic', (x) => !x.hidden && x.offsetParent !== null).catch(() => false);
    if (shown) { await p4.click('#add-mic'); await p4.waitForTimeout(400); }
    const val = await p4.$eval('#add-text', (x) => x.value), lab = await p4.$eval('#add-mic', (x) => x.textContent);
    ok('B-095: Talk shows where the device can hear, puts the words in the box and sends nothing by itself', shown && val === 'buy stamps' && lab === 'Talk' && sent.indexOf('todo') === -1, [shown, val, lab, sent].join(' | '));
    await c4.close();
  }
  { // B-095 step 3b/4: words the engine recognised come back 'ok said: ...'; the banner shows it, and Talk words are spoken
    const c7 = await b.newContext({ viewport: { width: 390, height: 844 } });
    await c7.addInitScript(() => { window.__spoken = []; window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { speak: (u) => window.__spoken.push(u.text) } });
      window.webkitSpeechRecognition = function () { const r = this; r.start = () => setTimeout(() => { r.onresult({ results: [[{ transcript: "we're out of milk" }]] }); setTimeout(() => r.onend(), 50); }, 50); r.stop = () => r.onend(); }; window.SpeechRecognition = window.webkitSpeechRecognition; });
    await c7.route('https://backend.example/**', (rt) => { const q = rt.request(); if (q.method() !== 'POST') return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) });
      const bd = JSON.parse(q.postData() || '{}'); return rt.fulfill({ body: bd.action === 'todo' && /out of milk/.test(bd.text) ? 'ok said: Milk is marked out on the Pantry.' : 'ok H-new' }); });
    await c7.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p7 = await c7.newPage();
    await p7.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p7.waitForTimeout(1200); await p7.evaluate(() => { const t = document.querySelector('#tabs button[data-go="today"]'); if (t) t.click(); }); await p7.waitForTimeout(200);
    await p7.click('#add-mic'); await p7.waitForTimeout(400); await p7.press('#add-text', 'Enter'); await p7.waitForTimeout(600);
    const ban = await p7.$eval('#banner', (x) => (x.hidden ? '' : x.textContent)), said = await p7.evaluate(() => window.__spoken.slice());
    await p7.fill('#add-text', 'buy stamps'); await p7.press('#add-text', 'Enter'); await p7.waitForTimeout(600);
    const said2 = await p7.evaluate(() => window.__spoken.length);
    ok('B-095 3b/4: a recognised Pantry line shows its sentence and, said by Talk, is spoken; typed words are not spoken', ban === 'Milk is marked out on the Pantry.' && said.length === 1 && said[0] === ban && said2 === 1, [ban, JSON.stringify(said), said2].join(' | '));
    await c7.close();
  }
  { // B-095 fix: a recognizer whose stop() never fires onend (iOS Home Screen app) must not freeze the button
    const c6 = await b.newContext({ viewport: { width: 390, height: 844 } });
    await c6.addInitScript(() => { window.__aborts = 0; window.webkitSpeechRecognition = function () { const r = this;
      r.start = () => setTimeout(() => r.onresult({ results: [[{ transcript: 'buy stamps' }]] }), 50); r.stop = () => {}; r.abort = () => { window.__aborts++; }; }; window.SpeechRecognition = window.webkitSpeechRecognition; });
    await c6.route('https://backend.example/**', (rt) => rt.request().method() === 'POST' ? rt.fulfill({ body: 'ok' }) : rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
    await c6.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p6 = await c6.newPage();
    await p6.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p6.waitForTimeout(1200); await p6.evaluate(() => { const t = document.querySelector('#tabs button[data-go="today"]'); if (t) t.click(); }); await p6.waitForTimeout(200);
    await p6.click('#add-mic'); await p6.waitForTimeout(200);
    const l1 = await p6.$eval('#add-mic', (x) => x.textContent);
    await p6.click('#add-mic'); await p6.waitForTimeout(100);
    const l2 = await p6.$eval('#add-mic', (x) => x.textContent), v2 = await p6.$eval('#add-text', (x) => x.value);
    await p6.waitForTimeout(900); const ab = await p6.evaluate(() => window.__aborts);
    await p6.click('#add-mic'); await p6.waitForTimeout(150); const l3 = await p6.$eval('#add-mic', (x) => x.textContent);
    ok('B-095 fix: with a recognizer that never ends, the stop tap resets Talk at once, keeps the words, aborts it, and a third tap listens again', /Listening/.test(l1) && l2 === 'Talk' && v2 === 'buy stamps' && ab >= 1 && /Listening/.test(l3), [l1, l2, v2, ab, l3].join(' | '));
    await c6.close();
  }
  { // B-092: a reload onto a new build (?v=) is not an open, so it sends no 'open' row; reads still count
    const c5 = await b.newContext({ viewport: { width: 390, height: 844 } }), sp = [];
    await c5.route('https://backend.example/**', async (rt) => { const q = rt.request(); if (q.method() === 'POST') { const x = JSON.parse(q.postData() || '{}'); if (x.action === 'speed') sp.push(x.kind); return rt.fulfill({ body: 'ok' }); } rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }); });
    await c5.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p5 = await c5.newPage();
    await p5.goto('http://localhost:8766/?v=99#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p5.waitForTimeout(1500);
    ok('B-092: a reload onto a new build sends no open row, only the read', sp.indexOf('open') === -1 && sp.indexOf('read') !== -1, sp.join(','));
    await c5.close();
  }
  { // B-091 1d: a quiet read every 15 s; no redraw when nothing changed; a change shows without a tap
    const c7 = await b.newContext({ viewport: { width: 390, height: 844 } }); let gets = 0;
    const d7 = JSON.parse(JSON.stringify(sample)); d7.admin = [todo('Water the plants', 'H-plants')];
    await c7.route('https://backend.example/**', async (rt) => { const q = rt.request(); if (q.method() === 'POST') return rt.fulfill({ body: 'ok' }); gets++; d7.at = today + 'T10:00:' + String(gets).padStart(2, '0'); return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(d7) }); });
    await c7.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p7 = await c7.newPage();
    await p7.goto('http://localhost:8766/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p7.waitForTimeout(1500);
    await p7.evaluate(() => { const t = document.querySelector('button.tick[aria-label="Done: Water the plants"]'); if (t) t.dataset.mark = 'kept'; });
    const g0 = gets; await p7.waitForTimeout(16000);
    const kept = await p7.evaluate(() => !!document.querySelector('button.tick[data-mark="kept"]'));
    ok('B-091 1d: the open app reads again within 15 s and, with only the stamp changed, does not redraw', gets > g0 && kept, 'gets ' + g0 + '->' + gets + ', kept ' + kept);
    d7.admin.push(todo('Call the vet', 'H-vet')); await p7.waitForTimeout(16000);
    const shown = await p7.$$eval('button.tick', (bs) => bs.some((x) => x.getAttribute('aria-label') === 'Done: Call the vet' && x.offsetParent !== null));
    ok('B-091 1d: a to-do written elsewhere shows within 15 s without a tap', shown, 'gets ' + gets);
    await c7.close();
  }
  await b.close(); srv.close();
  console.log((fail ? 'CANARY FAIL: ' : 'CANARY OK: ') + 'taps ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
