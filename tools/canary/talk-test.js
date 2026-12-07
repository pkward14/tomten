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
  await ctx.route('https://backend.example/**', (rt) => rt.fulfill({ contentType: 'application/json', body: rt.request().method() === 'POST' ? 'ok' : JSON.stringify(sample) }));
  await ctx.addInitScript(() => {
    window.__sr = { made: 0, stops: 0, aborts: 0 };
    class FakeSR { constructor() { window.__sr.made++; } start() {} stop() { window.__sr.stops++; } abort() { window.__sr.aborts++; } } // like iOS: never fires onend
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
  await b.close(); srv.close(); console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
