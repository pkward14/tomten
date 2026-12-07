// tomten canary (B-095, PK Dec 6 19:20 'heard me once then not again'): the slate's Talk works on the second tap.
// After an answer the glasses start listening by themselves; iOS gives a recognizer started without a tap no microphone.
// A fake recognizer hears only when started inside a real tap, like iOS. Checks: the first tap is heard and answered,
// the self-started listen begins, and the next real tap is heard too (two asks reach the engine).
// Usage: node slate-talk-test.js [repo root]. Last line CANARY OK or CANARY FAIL.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const today = new Date().toISOString().slice(0, 10);
const data = { at: today + 'T10:00:00', today, me: { who: 'Alex', scope: 'all', label: 'Alex phone' }, admin: [], projects: [], meals: [],
  pantry: [{ Item: 'Oat milk', Status: 'Out' }, { Item: 'Eggs', Status: 'Low' }], schedule: [], sources: [], runs: [], friction: [], releases: [], members: [], balances: [], backlog: [], health: [], lists: [],
  screens: [{ id: 'SC-home', title: 'Home', shape: 'home', steps: [], done: [], open: [], opens: 'slate' }], can: ['view', 'ask', 'todo'] };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8768);
let pass = 0, fail = 0;
const ok = (n, c, info) => { if (c) pass++; else fail++; console.log((c ? 'PASS | ' : 'FAIL | ') + n + (c ? '' : ' | ' + (info || ''))); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const asks = [], errs = [];
  await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
  await ctx.route('https://backend.example/**', (rt) => { const q = rt.request(); if (q.method() !== 'POST') return rt.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    const x = JSON.parse(q.postData() || '{}'); if (x.action === 'ask') { asks.push(x.q); return rt.fulfill({ body: 'ok ' + JSON.stringify({ mode: 'words', memories: [] }) }); } return rt.fulfill({ body: 'ok' }); });
  await ctx.addInitScript(() => {
    window.__said = ['what are we low on?', 'what is on today?']; window.__sr = { made: 0, deaf: 0 };
    class FakeSR { // like iOS: hears only when started inside a real tap; a deaf one never ends by itself
      constructor() { window.__sr.made++; }
      start() { const live = navigator.userActivation && navigator.userActivation.isActive; if (!live) { window.__sr.deaf++; return; }
        const t = window.__said.shift() || ''; setTimeout(() => { if (this.onresult) this.onresult({ results: [[{ transcript: t }]] }); if (this.onend) this.onend(); }, 50); }
      stop() {} abort() {}
    }
    window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, speak(u) { setTimeout(() => u.onend && u.onend(), 5500); } } }); // a spoken answer takes a few seconds, past the tap's 5 s activation (as on the phone)
  });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://localhost:8768/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
  const talk = p.locator('#slate-talk'); await talk.waitFor({ state: 'visible', timeout: 10000 });
  await talk.click(); await p.waitForTimeout(7000);
  ok('first tap: heard and asked', asks.length === 1 && asks[0] === 'what are we low on?', JSON.stringify(asks));
  ok('after the answer the glasses listen again by themselves (deaf on iOS without a tap)', (await p.evaluate(() => window.__sr.deaf)) >= 1, JSON.stringify(await p.evaluate(() => window.__sr)));
  await talk.click(); await p.waitForTimeout(1500);
  ok('second tap: heard and asked too (not swallowed as a stop of the deaf listen)', asks.length >= 2 && /what is on today/.test(asks[asks.length - 1]), JSON.stringify(asks));
  ok('no page errors', !errs.length, errs.join('; '));
  await b.close(); srv.close(); console.log((fail ? 'CANARY FAIL: ' : 'CANARY OK: ') + 'slate talk ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
