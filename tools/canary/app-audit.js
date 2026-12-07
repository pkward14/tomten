// tomten canary, part 2 (K-019, K-039): loads the app with made-up sample data and runs axe-core on every screen,
// light and dark, morning, day and evening tints. Usage: node app-audit.js [repo root]. Exit code 1 on any violation.
// Needs: npm install (axe-core) in this folder; Playwright with Chromium on the machine.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const today = new Date().toISOString().slice(0, 10);
const sample = {
  at: today + 'T10:00:00', today, me: { who: 'Alex', code: 'AB', scope: 'all', label: 'Alex phone' },
  admin: [
    { Item: 'Book the plumber', Category: 'To-do', For: 'Alex', Due: today, Status: 'Needs action', 'Next step': 'Call Mon', ID: 'H-plumber', Visibility: 'Household', 'Who does it': 'You' },
    { Item: 'Renew passport', Category: 'Documents', For: 'Alex', Due: '', Status: 'To do', ID: 'AB-passport', Visibility: 'Private', 'Who does it': 'Claude starts' }],
  projects: [{ Project: 'Kitchen', Area: 'Home', Status: 'Active', 'Next step': 'Get quotes', Updated: today, ID: 'P-kitchen', Visibility: 'Household' }],
  meals: [{ Date: today, Day: 'Fri', Breakfast: 'Oats', Lunch: 'Soup', Notes: '', Dinner: 'Meatballs (RC-007) + rice (RC-047)' }],
  pkQueue: [{ line: 'A-test-save: Save three skill cards (45 seconds)', frees: 'frees 2 build days (B-104)' }],
  nekoMeals: [{ Date: today, Day: 'Fri', Breakfast: 'Yogurt', Lunch: 'Pasta', 'PM snack': 'Pear', Dinner: 'Our dinner (Meatballs)' }],
  pantry: [{ Item: 'Milk', Quantity: '1', Unit: 'gal', Status: 'Low' }, { Item: 'Oats', Quantity: '1', Unit: 'bag', Status: 'In stock' }],
  balances: [{ Account: 'Checking', Owner: 'Joint', Kind: 'Bank', Balance: '$4,200', 'As of': today }],
  schedule: [{ _row: 2, Date: today, Start: '9:00 AM', End: '10:00 AM', Block: 'Admin', 'What to do': 'Bills and email' }, { _row: 3, Date: today, Start: '10:00 AM', End: '11:30 AM', Block: 'Deep work', 'What to do': 'Write' }],
  subscriptions: [], monthly: [], transactions: [], week: [], todayPlan: [], food: [], sessions: [],
  sources: [{ 'Source ID': 'S01', Source: 'Gmail', Status: 'Live', 'Fresh?': 'Fresh', 'Last success': today + ' 09:00' }],
  runs: [{ 'Run ID': 'm-1', Adapter: 'Morning', Started: today + ' 06:51', Status: 'OK' }],
  health: [], friction: [], releases: [], backlog: [], lists: [], members: [],
  timer: { day: today, minutes: 74, runs: 120, limit: 90 }, // K-106 part 4: the budget line, drawn amber (over 80%) so its contrast is audited
  bizWeekly: [{ 'Week of': today, 'Sales ($)': '1200', Orders: '8', 'Expenses ($)': '340' }], bizExpenses: [{ Date: today, Vendor: 'Square', Category: 'Payment fees', 'Amount ($)': '36', 'Business use %': '100', 'Deductible ($)': '36' }, { Date: today, Vendor: 'Adobe', Category: 'Software', 'Amount ($)': '60' }], bizSales: [], bizInvoices: [], bizBookings: [], bizReviews: [],
  rulesAsk: [{ 'Rule ID': 'AF-01', 'When Claude is about to...': 'Buy anything, or place an order', 'Ask first?': 'Always: say the item and the total, wait for yes', Limit: '', Status: 'Active' }],
  rulesQuiet: [{ 'Rule ID': 'Q-01', Rule: 'No notifications during quiet hours', Value: '9 PM to 7 AM', Status: 'Active' }],
  rulesSwitches: [{ Switch: 'Morning brief', 'On/Off': 'On', 'What it does': "A short note each morning" }, { Switch: 'Weekly review', 'On/Off': 'Off', 'What it does': 'A look back each Sunday' }],
  rulesWho: [{ 'Kind of record': 'Meals, Pantry, groceries', You: 'Yes', 'Others at home': 'Yes', Helpers: 'No' }],
  rulesLifecycles: [{ Thing: 'To-do', Step: '1', Status: 'Needs action', Means: 'Open', 'Moves on when': 'Someone starts it', 'Stalled after (days)': '7' }],
  rulesKeep: [{ 'Kind of record': 'Logs', 'Keep for': 'Forever', Then: 'A dated copy each January' }],
  ripples: [{ 'Ripple ID': 'RP-01', "When this comes in (from any surface: chat, voice, the app's box, email, a routine)": 'A meal eaten at home', 'Also update, in the same turn, before replying or finishing': 'Pantry, Meals notes' }],
  yeats: [{ Section: 'Appointment', Item: 'Vet visit', Status: 'Booked', 'Next date': today }, { Section: 'Medication', Item: 'Ear drops', Status: 'Active' }],
  rhythms: [{ Item: 'Weigh-in', Every: 'Week (Monday)', 'Next due': today, ID: 'R-weighin' }, { Item: 'Batch prep', Every: 'Week (Sunday)', 'Next due': '2026-01-01', ID: 'R-prep' }],
  changes: [{ log: 'H', row: 9, at: today + ' 09:40', tab: 'Pantry', item: 'Milk', what: 'Marked Low in tomten by Alex.', undone: false }, { log: 'P', row: 4, at: today + ' 09:10', tab: 'Tasks', item: 'Call the dentist', what: 'Marked Done in tomten by Alex.', undone: true }],
  // an elevated project (D-048): one made-up 'pick list' screen, so the Projects switch and the drawing are audited
  screens: [{ id: 'SC-sample', title: 'Gifts', shape: 'pick list', project: 'P-gifts', steps: ['Need idea', 'Idea', 'Picked', 'Ordered', 'Given'], done: ['Given'], open: ['Need idea', 'Idea', 'Picked'], can: ['pick'], items: [
    { name: 'Sam', status: 'Idea', title: '', sub: [], link: '', options: [{ row: 2, title: 'A puzzle', why: 'Likes puzzles', sub: ['$16', 'Toy shop'], link: 'https://example.com/puzzle', picked: false }, { row: 3, title: 'A book', why: '', sub: ['$12'], link: 'No link yet', picked: false }] },
    { name: 'Kim', status: 'Picked', title: 'A scarf', sub: ['$40', 'Wool shop'], link: 'https://example.com/scarf', options: [{ row: 4, title: 'A scarf', why: 'Cold winters', sub: ['$40'], link: 'https://example.com/scarf', picked: true }] },
    { name: 'Lee', status: 'Given', title: 'A mug', sub: ['$18', today], link: '', options: [] }, { name: 'Pat', status: 'Need idea', title: '', sub: [], link: '', options: [] }] }],
  can: ['switch', 'newkey', 'rhythm', 'pantry', 'undo', 'block', 'weighin', 'yeats'], access: [{ key: 'Alex phone', status: 'Active', scope: 'all', last: today + ' 09:58', today, reads: 3 }, { key: 'Old laptop', status: 'Active', scope: 'all', last: '', today: '', reads: 0 }], license: { ok: true, to: 'Alex (sample)' }, kit: '1.2.2', errors: []
};
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(8765);
(async () => {
  const b = await chromium.launch();
  const out = {};
  for (const [scheme, part] of [['light','morning'],['light','day'],['light','evening'],['dark','morning'],['dark','day'],['dark','evening']]) {
    const ctx = await b.newContext({ colorScheme: scheme, viewport: { width: 390, height: 844 } });
    await ctx.route('https://backend.example/**', (rt) => rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
    await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p = await ctx.newPage();
    // B-090's Today check needs the day's own plan, which the app shows only before evening (after that Today shows tomorrow): pin the clock to 10 AM so the check does not depend on when the canary runs
    if (scheme === 'light' && part === 'morning') await p.clock.setFixedTime(new Date(today + 'T10:00:00'));
    await p.goto('http://localhost:8765/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p.waitForTimeout(1500);
    const screens = await p.$$eval('section.screen', (s) => s.map((x) => x.id));
    if (scheme === 'light' && part === 'morning') { // B-090: tonight's dinner shows on Today, without the sheet's recipe codes
      const hero = await p.$eval('#today-hero', (h) => h.textContent).catch(() => '');
      if (!/Dinner tonight: Meatballs \+ rice/.test(hero) || /RC-\d/.test(hero) || !/Neko: .*dinner ours \(Meatballs\)/.test(hero)) { out['b090-dinner'] = { impact: 'test', help: "Today's hero should say 'Dinner tonight: Meatballs + rice' with no RC- codes", where: { today: 1 } }; }
    }
    for (const s of screens) {
      await p.evaluate((id) => { location.hash = id; }, s);
      await p.evaluate((id) => { document.querySelectorAll('section.screen').forEach((x) => { x.hidden = x.id !== id; }); }, s);
      await p.evaluate((pt) => { document.body.dataset.part = pt; }, part); await p.waitForTimeout(200);
      await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const res = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, eg: v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n')[1]) })));
      for (const v of res) { const k = v.id; out[k] = out[k] || { impact: v.impact, help: v.help, where: {} }; out[k].where[scheme + '/' + part + ':' + s] = v.n; out[k].eg = (out[k].eg || []).concat(v.eg.map((e) => scheme + ':' + s + ' ' + e)).slice(0, 8); }
    }
    if (false) { await p.evaluate(() => { document.querySelectorAll('section.screen').forEach((x) => { x.hidden = x.id !== 'business'; }); document.querySelectorAll('details.rules').forEach((d) => { d.open = true; }); var c=document.getElementById('biz-kpis'); if(c) c.scrollIntoView(); }); await p.waitForTimeout(200); await p.evaluate(() => { document.querySelectorAll('section.screen').forEach((x) => { x.hidden = x.id !== 'system'; }); document.querySelectorAll('details.rules').forEach((d) => { d.open = true; }); document.getElementById('sys-rules-card').scrollIntoView(); }); await p.waitForTimeout(200); await p.screenshot({ path: path.join(__dirname, 'rules.png') }); }
    await ctx.close();
  }
  { // B-080: System's headline leads with the PK queue's first line, without its ID
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('https://backend.example/**', (rt) => rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
    await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p = await ctx.newPage();
    await p.goto('http://localhost:8765/#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p.waitForTimeout(1500);
    const st = await p.$eval('#sys-status', (e) => e.textContent).catch(() => '');
    if (!/First: Save three skill cards \(45 seconds\) \(frees 2 build days/.test(st) || /A-test-save/.test(st)) out['b080-queue'] = { impact: 'test', help: 'System headline should lead with the PK queue line; got ' + JSON.stringify(st), where: { system: 1 } };
    await ctx.close();
  }
  { // B-095 part 6 / K-103: ?do=tell opens the app with the capture box focused, and the address is tidied
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('https://backend.example/**', (rt) => rt.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
    await ctx.route('https://fonts.googleapis.com/**', (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    const p = await ctx.newPage();
    await p.goto('http://localhost:8765/?do=tell#u=' + encodeURIComponent('https://backend.example/exec') + '&k=abcdef0123456789');
    await p.waitForTimeout(1500);
    const got = await p.evaluate(() => ({ id: document.activeElement && document.activeElement.id, search: location.search }));
    if (got.id !== 'add-text' || /do=/.test(got.search)) out['do-tell'] = { impact: 'test', help: '?do=tell should focus #add-text and drop ?do from the address; got ' + JSON.stringify(got), where: { today: 1 } };
    await ctx.close();
  }
  await b.close(); srv.close();
  console.log(JSON.stringify(out, null, 1));
  const n = Object.keys(out).length;
  console.log(n ? 'CANARY FAIL: ' + n + ' kinds of accessibility violation' : 'CANARY OK: 0 accessibility violations');
  process.exit(n ? 1 : 0);
})();
