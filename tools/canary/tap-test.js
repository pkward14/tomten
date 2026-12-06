// tomten canary (B-093): the app answers a done, pantry or capture tap before the engine does. Loads the app with made-up data, ticks a
// to-do whose POST takes 2 s and checks the row leaves the list at once; then ticks one the engine refuses and checks
// the row comes back with one plain line. Usage: node tap-test.js [repo root]. Needs Playwright with Chromium.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const today = new Date().toISOString().slice(0, 10);
const todo = (Item, ID) => ({ Item, Category: 'To-do', For: 'Alex', Due: today, Status: 'Needs action', 'Next step': 'x', ID, Visibility: 'Household', 'Who does it': 'You' });
const sample = { at: today + 'T10:00:00', today, me: { who: 'Alex', code: 'AB', scope: 'all', label: 'Alex phone' },
  admin: [todo('Book the plumber', 'H-plumber'), todo('Return the drill', 'H-drill')], projects: [], meals: [], pantry: [{ Item: 'Milk', Quantity: '1', Unit: 'gal', Status: 'Low' }, { Item: 'Oats', Quantity: '1', Unit: 'bag', Status: 'Low' }], balances: [], schedule: [],
  subscriptions: [], monthly: [], transactions: [], week: [], todayPlan: [], food: [], sessions: [], sources: [], runs: [], health: [], friction: [],
  releases: [], backlog: [], lists: [], members: [], can: ['pantry', 'undo', 'rhythm', 'view'], rhythms: [{ ID: 'R-bins', Item: 'Bins out', Every: 'Week', 'Next due': today, 'Last done': '' }, { ID: 'R-filter', Item: 'Change the water filter', Every: 'Month', 'Next due': today, 'Last done': '' }] };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(8766);
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS | ' : 'FAIL | ') + name + (cond ? '' : ' | ' + (info || ''))); };
const views = []; // B-087 1b: what the app said it showed
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://backend.example/**', async (rt) => {
    const q = rt.request();
    if (q.method() !== 'POST') return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) });
    const body = JSON.parse(q.postData() || '{}');
    if (body.action === 'view') views.push(body);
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
  await b.close(); srv.close();
  console.log((fail ? 'CANARY FAIL: ' : 'CANARY OK: ') + 'taps ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
