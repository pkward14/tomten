// tomten canary (B-095): the Talk button must never get stuck. iOS often never fires onend after stop() in a Home Screen
// app (PK's iPhone, Dec 6 15:42). A fake recognizer that never ends checks: a stop tap resets the button at once, a
// stuck one is aborted, a fresh tap starts again, and listening ends by itself after 15 s. Usage: node talk-test.js [repo root].
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const today = new Date().toISOString().slice(0, 10);
const sample = { at: today + 'T10:00:00', today, me: { who: 'Alex', code: 'AB', scope: 'all', label: 'Alex phone' }, admin: [], projects: [], meals: [], pantry: [], balances: [], schedule: [],
  subscriptions: [], monthly: [], transactions: [], week: [], todayPlan: [], food: [], sessions: [], sources: [], runs: [], health: [], friction: [], releases: [], backlog: [], lists: [], members: [], can: [], rhythms: [] };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(8767);
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS | ' : 'FAIL | ') + name + (cond ? '' : ' | ' + (info || ''))); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const posts = []; await ctx.route('https://backend.example/**', (rt) => { if (rt.request().method() === 'POST') { try { posts.push(JSON.parse(rt.request().postData() || '{}')); } catch (_) {} } return rt.fulfill({ contentType: 'application/json', body: rt.request().method() === 'POST' ? 'ok' : JSON.stringify(Object.assign({}, sample, { can: ['ask', 'todo', 'view'] })) }); });
  await ctx.addInitScript(() => {
    window.__sr = { made: 0, stops: 0, aborts: 0 };
    class FakeSR { constructor() { window.__sr.made++; window.__lastSR = this; } start() {} stop() { window.__sr.stops++; } abort() { window.__sr.aborts++; } } // like iOS: never fires onend
    window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  });
  const p = await ctx.newPage(); await p.clock.install();
  await p.goto('http://localhost:8767/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
  const mic = p.locator('#add-mic'); await mic.waitFor({ state: 'attached', timeout: 10000 });
  await p.evaluate(() => { const m = document.getElementById('add-mic'); m.hidden = false; });
  const label = () => mic.evaluate((e) => e.textContent);
  await mic.evaluate((e) => e.click()); ok('tap starts listening', /Listening/.test(await label()), await label());
  await mic.evaluate((e) => e.click()); ok('stop tap resets the button at once, though onend never fires', (await label()) === 'Talk', await label());
  await p.clock.runFor(1000); ok('a stuck recognizer is aborted', (await p.evaluate(() => window.__sr.aborts)) >= 1);
  await mic.evaluate((e) => e.click()); ok('a fresh tap starts a new recognizer', (await p.evaluate(() => window.__sr.made)) === 2 && /Listening/.test(await label()), await label());
  await p.clock.runFor(16000); ok('listening ends by itself after 15 s', (await label()) === 'Talk', await label());
  // the slate's tomten (PK Dec 6 21:50: froze on iOS): a fresh recognizer each tap; 1.5 s of silence sends with no onend; a greeting goes to Ragnar, not the to-do list
  const g = p.locator('#slate-talk'), made0 = await p.evaluate(() => window.__sr.made);
  await g.evaluate((e) => e.click());
  await p.evaluate(() => window.__lastSR.onresult({ results: [Object.assign([{ transcript: 'Hi Ragnar' }], { isFinal: false })] }));
  await p.clock.runFor(2400); await p.clock.runFor(100);
  ok('tomten: 2.3 s after the last words it sends, though onend never fires; a greeting goes to Ragnar', posts.some((x) => x.action === 'ask' && x.q === 'Hi Ragnar') && !posts.some((x) => x.action === 'todo' && x.text === 'Hi Ragnar'), JSON.stringify(posts.slice(-3)));
  await g.evaluate((e) => e.click());
  ok('tomten: the next tap makes a fresh recognizer and listens again', (await p.evaluate(() => window.__sr.made)) === made0 + 2 && (await g.getAttribute('aria-pressed')) === 'true');
  // CTO Dec 7 (B-096): a phone can type too: holding the tomten opens the box, and the hold does not start listening
  await g.evaluate((e) => e.click()); // stop the listen above
  const made1 = await p.evaluate(() => window.__sr.made);
  await g.dispatchEvent('pointerdown'); await p.clock.runFor(700); await g.dispatchEvent('pointerup'); await g.evaluate((e) => e.click());
  ok('tomten: holding it puts the cursor in the ask box and starts no recognizer', (await p.evaluate(() => document.activeElement && document.activeElement.id)) === 'ask-input' && (await p.evaluate(() => window.__sr.made)) === made1, String(await p.evaluate(() => window.__sr.made)) + ' vs ' + made1);
  await p.locator('#ask-input').evaluate((e) => e.blur());
  // the mic refused: the box opens so PK can still ask
  await g.evaluate((e) => e.click()); await p.evaluate(() => window.__lastSR.onerror({ error: 'not-allowed' }));
  ok('tomten: with the mic refused, the cursor goes to the ask box', (await p.evaluate(() => document.activeElement && document.activeElement.id)) === 'ask-input');
  // an engine error is not 'nothing': the slate says it cannot reach memory (the test engine answers a bare 'ok', which is no answer)
  await p.evaluate(() => window.TomtenSlate.input('what did we do last christmas'));
  await p.clock.runFor(500);
  const said = await p.locator('#slate-say').textContent();
  ok('tomten: an ask the engine cannot answer says so, not "nothing"', /reach my memory/.test(said) && posts.some((x) => x.action === 'ask' && /christmas/.test(x.q)), said);
  await b.close(); srv.close(); console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
