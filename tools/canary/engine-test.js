// tomten canary, part 1 (K-019): runs the kit engine (engine/Code.gs from the tomten-kit skill) in Node against
// in-memory sheets. Usage: node engine-test.js <path to Code.gs> [--bound]
// --bound runs it as if it lived inside the System sheet (no SYSTEM_SHEET_ID; K-018). Exit code 1 on any unexpected failure.
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const src = fs.readFileSync(process.argv[2], 'utf8');
const BOUND = process.argv.includes('--bound');

function Sheet(name, rows) {
  this.name = name; this.v = rows.map((r) => r.slice());
}
Sheet.prototype = {
  width() { return Math.max(...this.v.map((r) => r.length), 1); },
  getDataRange() { const s = this; return { getValues: () => s.v.map((r) => { const o = r.slice(); while (o.length < s.width()) o.push(''); return o; }), getDisplayValues: () => s.v.map((r) => r.map(String)) }; },
  getLastColumn() { return this.v[0].length; },
  getMaxRows() { return Math.max(this.v.length, 1000); },
  insertRowsAfter() {},
  getRange(r, c, nr = 1, nc = 1) {
    const s = this;
    return {
      getValue: () => ((s.v[r - 1] || [])[c - 1]) ?? '',
      getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(((s.v[r - 1 + i] || [])[c - 1 + j]) ?? ''); out.push(row); } return out; },
      setValues: (vals) => vals.forEach((row, i) => { while (s.v.length < r + i) s.v.push([]); row.forEach((x, j) => { s.v[r - 1 + i][c - 1 + j] = x; }); }),
      setValue: (x) => { while (s.v.length < r) s.v.push([]); s.v[r - 1][c - 1] = x; }
    };
  },
  appendRow(row) { this.v.push(row); },
  setFrozenRows() {}, getMaxColumns() { return 26; }, insertColumnsAfter() {},
  getLastRow() { return this.v.length; }, getName() { return this.name; }
};
const ADMIN_HEAD = ['Item', 'Category', 'For', 'Due', 'Status', 'Next step', 'Source', 'ID', 'Visibility', 'Who does it', 'Waiting on'];
const LOG_HEAD = ['Logged at', 'Run', 'Tab', 'Item', 'What changed', 'Attention', 'Source', 'Before', 'After', 'Row ID'];
const today = new Date().toISOString().slice(0, 10);
const books = {
  SYS: { Schema: new Sheet('Schema', [['Table ID', 'Workbook', 'Spreadsheet ID', 'Tab'], ['x', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Admin'], ['y', 'Private', 'PRIVATE_ID_xxxxxxxxxxxxxx', 'Tasks']]),
         Keys: new Sheet('Keys', [['Key SHA-256', 'Who', 'Code', 'Scope', 'Label', 'Status', 'Notes']]), 'Read me': new Sheet('RM', [['System: the map'], ['What this is', 'x'], ['Your tomten’s name', 'Hearth']]), 'Ask first': new Sheet('AF', [['Rule ID', 'When Claude is about to...', 'Ask first?', 'Status'], ['AF-01', 'Buy anything', 'Always', 'Active']]), 'App opens': new Sheet('AO', [['Date', 'Who', 'Device']]), Switches: new Sheet('SW', [['Switch', 'On/Off', 'What it does', 'Who reads it', 'Changed on'], ['Morning brief', 'On', 'A note', 'Morning routine', '']]) },
  HOUSEHOLD_ID_xxxxxxxxxxxx: { Admin: new Sheet('Admin', [ADMIN_HEAD, ['Pay water bill', 'To-do', 'PK', '', 'Waiting', '', '', 'H-water', 'Household', 'You', 'H-paperwork']]), Projects: new Sheet('Projects', [['Project', 'Status', 'ID', 'Waiting on']]), 'Change log': new Sheet('CL', [LOG_HEAD]) },
  PRIVATE_ID_xxxxxxxxxxxxxx: { Tasks: new Sheet('Tasks', [ADMIN_HEAD, ['Find the house paperwork', 'To-do', 'PK', '', 'To do', '', '', 'H-paperwork', 'Private', 'You', '']]),
    Schedule: new Sheet('Schedule', [['Date', 'Start', 'What to do'], [today, '09:00', 'Find house paperwork in the filing box']]), 'Change log': new Sheet('CL', [LOG_HEAD]), Projects: new Sheet('P', [['Project', 'Status', 'ID', 'Waiting on']]) }
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
books.SYS.Keys.v.push([sha('aaaaaaaaaaaaaaaa'), 'PK', 'PK', 'all', 'PK phone', 'Active', '']);
books.SYS.Keys.v.push([sha('bbbbbbbbbbbbbbbb'), 'Sarah', 'SJ', 'household', 'Sarah phone', 'Active', '']);
const ss = (id) => ({ getId: () => id, getSheets: () => Object.values(books[id] || {}), getSpreadsheetTimeZone: () => 'UTC', getSheetByName: (n) => (books[id] || {})[n] || null, insertSheet: (n) => { books[id][n] = new Sheet(n, [[]]); return books[id][n]; } });
const CACHE_PUTS = [], LOGS = [];
const ctx = {
  console, Date, JSON, Math, Set, Object, String, Number, Array, RegExp, BigInt, Error,
  SpreadsheetApp: { openById: ss, getActiveSpreadsheet: () => (BOUND ? ss('SYS') : null) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (!BOUND && k === 'SYSTEM_SHEET_ID' ? 'SYS' : null) }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put(k) { CACHE_PUTS.push(k); }, getAll: () => ({}), remove() {} }) },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
  Logger: { log: (x) => LOGS.push(String(x)) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) },
  Session: { getScriptTimeZone: () => 'UTC', getEffectiveUser: () => ({ getEmail: () => 'x@y' }) },
  Utilities: {
    formatDate: (d, tz, f) => { const i = d.toISOString(); return f === 'yyyy-MM-dd' ? i.slice(0, 10) : f === 'HH:mm' ? (ctx.FAKE_HM || i.slice(11, 16)) : i.slice(0, 16).replace('T', ' '); },
    computeDigest: (a, s) => [...crypto.createHash('sha256').update(String(s)).digest()].map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, base64Decode: (s) => [...Buffer.from(s, 'base64')]
  },
  ContentService: { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: {} },
  HtmlService: {}
};
vm.createContext(ctx);
vm.runInContext(src + '\n;this.__ = { bookChanged_: typeof bookChanged === "function" ? bookChanged : null, readTouched_: typeof READ_TOUCHED_ === "object" ? READ_TOUCHED_ : null, readGenBump_: typeof readGenBump_ === "function" ? readGenBump_ : null, workbooksFn_: typeof workbooks_ === "function" ? workbooks_ : null, wbKeyFn_: typeof wbKey_ === "function" ? wbKey_ : null, write_, member_, safe_, KIT_APP_BUILD, STATEMENT, read_, makeTabs_, lifeRead, phoneLink: typeof phoneLink === "function" ? phoneLink : () => {}, nextDue_: typeof nextDue_ === "function" ? nextDue_ : null, sha_, bug_: typeof bug_ === "function" ? bug_ : null, drift: typeof drift === "function" ? drift : null, driftDaily_: typeof driftDaily_ === "function" ? driftDaily_ : null, sizes: typeof sizes === "function" ? sizes : null, sizesDaily_: typeof sizesDaily_ === "function" ? sizesDaily_ : null, speedDaily_: typeof speedDaily_ === "function" ? speedDaily_ : null, screens_: typeof screens_ === "function" ? screens_ : null, PKG_: typeof PKG_ === "function" ? PKG_ : null, upkeep: typeof upkeep === "function" ? upkeep : null };', ctx);
const E = ctx.__;
const pk = E.member_({ parameter: { k: 'aaaaaaaaaaaaaaaa' } }), sj = E.member_({ parameter: { k: 'bbbbbbbbbbbbbbbb' } });
const res = [];
const ok = (name, cond, detail) => res.push([cond ? 'PASS' : 'FAIL', name, detail || '']);
const H = books.HOUSEHOLD_ID_xxxxxxxxxxxx, P = books.PRIVATE_ID_xxxxxxxxxxxxxx;
const rowOf = (sh, i) => Object.fromEntries(sh.v[0].map((h, j) => [h, sh.v[i][j]]));

// K-050 capture routing in the engine
let r = E.write_(pk, { action: 'todo', text: 'I ate a turkey wrap for lunch' });
let last = rowOf(P.Tasks, P.Tasks.v.length - 1);
ok('K-050 statement goes to Private Tasks as Capture', last.Category === 'Capture' && last.Visibility === 'Private' && H.Admin.v.length === 2, r);
// K-051 Who does it + Next step
ok('K-051 capture row has Who does it = Claude and a Next step', last['Who does it'] === 'Claude' && !!last['Next step']);
r = E.write_(pk, { action: 'todo', text: 'Book the plumber', now: true });
last = rowOf(H.Admin, H.Admin.v.length - 1);
ok('K-051 Needs-action to-do has Who does it and Next step', last['Who does it'] === 'You' && last['Next step'] === 'Book the plumber' && last.Status === 'Needs action');
// K-052 Run = App
const cl = rowOf(H['Change log'], H['Change log'].v.length - 1);
ok('K-052 app writes log Run "App"', cl.Run === 'App', cl.Run);
// K-058 formula injection
E.write_(pk, { action: 'todo', text: '=IMAGE("http://x")' });
last = rowOf(H.Admin, H.Admin.v.length - 1);
ok('K-058 leading = is stored as text', String(last.Item).startsWith("'="), last.Item);
E.write_(pk, { action: 'todo', text: '+1 eggs' });
ok('K-058 leading + is stored as text', String(rowOf(H.Admin, H.Admin.v.length - 1).Item).startsWith("'+"));
// K-050 close ripple: schedule block and unblock
r = E.write_(pk, { action: 'done', id: 'H-paperwork' });
const sched = P.Schedule.v[1][2];
ok('K-050 closing a to-do marks today\'s matching Schedule block done', /\(done/.test(sched), sched);
ok('Waiting-on row unblocked', H.Admin.v[1][4] === 'Needs action' && H.Admin.v[1][10] === '');
{ const n0 = H['Change log'].v.length + P['Change log'].v.length; const r2 = E.write_(pk, { action: 'done', id: 'H-paperwork' });
  ok('K-093 tapping Done on a to-do already Done is a no-op (no second Change log row)', r2 === 'ok' && H['Change log'].v.length + P['Change log'].v.length === n0, r2); }
// K-053 / B-036 / D-018: a household key's note about a person is refused, never written to the shared list
const sjCapture = E.write_(sj, { action: 'todo', text: 'weigh-in 148' });
last = rowOf(H.Admin, H.Admin.v.length - 1);
ok('K-053 household-key capture is refused, never shared (D-018)', /^refused/.test(sjCapture) && last.Item !== 'weigh-in 148', 'landed on ' + (last.Item === 'weigh-in 148' ? 'Household Admin, Visibility ' + last.Visibility : 'elsewhere'));
// household key cannot close a private item
ok('Household key cannot close a private to-do', E.write_(sj, { action: 'done', id: P.Tasks.v[2] && P.Tasks.v[2][7] }) === 'not found');
ok('Household key cannot revoke', E.write_(sj, { action: 'revoke', label: 'PK phone' }) === 'bad request');
// B-043 (from Ragnar): switching off a key closes the open to-dos about that key, and only those.
if (/function closeKeyTodos_\(/.test(src)) {
  books.SYS.Keys.v.push([sha('cccccccccccccccc'), 'PK', 'PK', 'all', 'Old tablet', 'Active', '']);
  P.Tasks.v.push(['Switch off the Old tablet key', 'To-do', 'PK', '', 'Needs action', '', '', 'A-oldtab', 'Private', 'You', '']);
  P.Tasks.v.push(['Clean the old tablet stand', 'To-do', 'PK', '', 'Needs action', '', '', 'A-stand', 'Private', 'You', '']);
  const rk = E.write_(pk, { action: 'revoke', label: 'Old tablet' });
  const t = (id) => P.Tasks.v.find((x) => x[7] === id);
  ok('B-043 switching off a key closes the to-do about it, with Before and After', rk === 'ok' && t('A-oldtab')[4] === 'Done' && P['Change log'].v.some((x) => x[9] === 'A-oldtab' && x[7] === 'Needs action' && x[8] === 'Done'), rk + ' ' + JSON.stringify(t('A-oldtab')));
  ok('B-043 a to-do that only shares the words stays open', t('A-stand')[4] === 'Needs action');
}
const rp = E.read_(pk), rs = E.read_(sj);
ok('K-071 full-access read includes rules', (rp.rulesAsk || []).length === 1 && (rp.rulesSwitches || []).length === 1 && Array.isArray(rp.ripples));
ok('K-068 read sends the owner\'s name', rp.name === 'Hearth', rp.name);
ok('K-071 household read has no rules', !('rulesAsk' in rs) && !('rulesSwitches' in rs) && !('ripples' in rs));
books.SYS.Schema.v[0].push('Columns'); books.SYS.Schema.v[1].push(ADMIN_HEAD.join(' | ') + ' | Extra col'); books.SYS.Schema.v[2].push('Item | Category');
books.SYS.Schema.v.push(['z', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Pantry', 'Item | Quantity | Unit | Amount ($)']);
books.SYS.Schema.v.push(['z2', '(rule)', '', '(rules, not a tab)', '']);
const before = H.Admin.v.length, adminRow1 = H.Admin.v[1].slice();
const mk = E.makeTabs_();
ok('K-063 missing tab created with Schema header', H.Pantry && H.Pantry.v[0].join('|') === 'Item|Quantity|Unit|Amount ($)', JSON.stringify(mk));
ok('K-063 missing column added at the right edge only', H.Admin.v[0][11] === 'Extra col' && H.Admin.v[0].slice(0, 11).join('|') === ADMIN_HEAD.join('|'));
ok('K-063 no rows touched', H.Admin.v.length === before && H.Admin.v[1].slice(0, 11).join('|') === adminRow1.slice(0, 11).join('|'));
ok('K-063 second run changes nothing', E.makeTabs_().length === 0);
ok('K-071 switch off from app', E.write_(pk, { action: 'switch', name: 'Morning brief', to: 'off' }) === 'ok' && books.SYS.Switches.v[1][1] === 'Off' && books.SYS.Switches.v[1][4] !== '');
const lastLog = P['Change log'].v[P['Change log'].v.length - 1];
ok('K-071 switch logged privately with before/after', lastLog[2] === 'Switches' && lastLog[7] === 'On' && lastLog[8] === 'Off');
ok('K-071 household key cannot switch', E.write_(sj, { action: 'switch', name: 'Morning brief', to: 'on' }) === 'bad request' && books.SYS.Switches.v[1][1] === 'Off');
ok('K-071 bad value refused', E.write_(pk, { action: 'switch', name: 'Morning brief', to: 'maybe' }) === 'bad request');
E.write_(pk, { action: 'seen' }); E.write_(pk, { action: 'seen' }); E.write_(sj, { action: 'seen' });
ok('B-022 one open row per owner device per day; household use never recorded', books.SYS['App opens'].v.length === 2 && books.SYS['App opens'].v[1][2] === 'PK phone', JSON.stringify(books.SYS['App opens'].v));
ok('B-022 only the owner\'s app reports opens', /^newkey(,pantry)?(,undo)?$/.test((E.read_(sj).can || []).join()) && /^switch,seen,newkey(,rhythm)?(,pantry)?(,undo)?(,device)?(,block)?$/.test((E.read_(pk).can || []).join()));
// seen_ name collision (found Dec 4): the read path must keep the access record and never crash on a wrong key
const opensBefore = books.SYS['App opens'].v.length;
let denied; try { denied = E.lifeRead('cccccccccccccccc'); } catch (err) { denied = 'threw ' + err.message; }
ok('Read with a wrong key says denied (no crash)', denied && denied.error === 'denied', JSON.stringify(denied));
E.lifeRead('bbbbbbbbbbbbbbbb'); E.lifeRead('aaaaaaaaaaaaaaaa');
ok('Reads never write App opens (only the seen action does)', books.SYS['App opens'].v.length === opensBefore, books.SYS['App opens'].v.length + ' vs ' + opensBefore);
ok('Reads keep the access record (last use per key)', CACHE_PUTS.some((k) => /^seen:PK phone$/.test(k)), CACHE_PUTS.join(','));
// D-016 new key for this phone
const rot = E.write_(sj, { action: 'newkey' }), newK = String(rot).split(' ')[1];
ok('D-016 new key works and keeps its scope', /^ok [0-9a-f]{48} https:\/\/\S+$/.test(rot) && E.member_({ parameter: { k: newK } }) && E.member_({ parameter: { k: newK } }).scope === 'household', rot);
ok('D-016 the old key is switched off at once', !E.member_({ parameter: { k: 'bbbbbbbbbbbbbbbb' } }));
// D-017 phoneLink fills Pending rows; the link only goes to the run log
books.SYS.Keys.v.push(['', 'PK', 'PK', 'all', 'Kitchen tablet', 'Pending', '']);
E.phoneLink();
const tab = books.SYS.Keys.v[books.SYS.Keys.v.length - 1];
const link = LOGS.filter((l) => /Kitchen tablet: https:\/\/script\.google\.com\/macros\/s\/TEST\/exec\?k=[0-9a-f]{48}$/.test(l))[0];
ok('D-017 phoneLink makes the pending key Active and logs its link once', tab[5] === 'Active' && /^[0-9a-f]{64}$/.test(tab[0]) && !!link && E.member_({ parameter: { k: link.split('?k=')[1] } }), tab.join('|'));
// K-081 tap Done on something that repeats (RP-17)
const nd = E.nextDue_ || (() => '');
ok('K-081 next due: weekly on a weekday, done on that day or late', nd('Week (Monday)', '2026-12-07') === '2026-12-14' && nd('Week (Monday)', '2026-12-08') === '2026-12-14', nd('Week (Monday)', '2026-12-07'));
ok('K-081 next due: 4 weeks (Monday), days, months, plain weeks', nd('4 weeks (Monday)', '2026-11-30') === '2026-12-28' && nd('3 days', '2026-12-04') === '2026-12-07' && nd('Month', '2026-12-04') === '2027-01-04' && nd('2 weeks', '2026-12-04') === '2026-12-18' && nd('whenever', '2026-12-04') === '', [nd('4 weeks (Monday)', '2026-11-30'), nd('Month', '2026-12-04')].join());
P.Rhythms = new Sheet('Rhythms', [['Item', 'Every', 'Last done', 'Next due', 'Late after (days)', 'Who', 'Notes', 'ID', 'Visibility'], ['Weigh-in', 'Week (Monday)', '', today, '2', 'PK', '', 'R-weighin', 'Private']]);
P.Tasks.v.push(['Weigh-in: step on the scale', 'Fitness', 'PK', today, 'To do', 'Say weigh-in', 'Chat', 'PK-weighin-' + today, 'Private', 'You', '']);
P.Schedule.v.push([today, '07:00', 'Weigh-in before breakfast']);
const rr = E.write_(pk, { action: 'rhythm', id: 'R-weighin' }), rrow = P.Rhythms.v[1];
ok('K-081 Done sets Last done today and moves Next due on', /^ok \d{4}-\d{2}-\d{2}$/.test(rr) && rrow[2] === today && rrow[3] === rr.split(' ')[1] && rrow[3] > today, rr + ' ' + rrow.join('|'));
const wt = P.Tasks.v.filter((x) => /^PK-weighin-/.test(x[7]));
ok('K-081 the dated to-do closes and the next one is added', wt.length === 2 && wt[0][4] === 'Done' && wt[1][7] === 'PK-weighin-' + rrow[3] && wt[1][4] === 'To do' && wt[1][3] === rrow[3], wt.map((x) => x[7] + ':' + x[4]).join(','));
ok('K-081 today\'s plan block is marked done', /\(done: Weigh-in\)/.test(P.Schedule.v[P.Schedule.v.length - 1][2]), P.Schedule.v[P.Schedule.v.length - 1][2]);
// K-023 point 5: a block naming two to-dos gets a mark for each as each closes (the admin block names up to three)
P.Tasks.v.push(['Ask the vet about NexGard', 'Admin', 'PK', today, 'To do', '', 'Chat', 'A-vet-two', 'Private', 'You', ''], ['Pay the water bill', 'Admin', 'PK', today, 'To do', '', 'Chat', 'A-water-two', 'Private', 'You', '']);
P.Schedule.v.push([today, '13:00', 'Admin: ask the vet about NexGard; pay the water bill']);
E.write_(pk, { action: 'done', id: 'A-vet-two' }); E.write_(pk, { action: 'done', id: 'A-water-two' }); E.write_(pk, { action: 'done', id: 'A-water-two' });
{ const blk = P.Schedule.v[P.Schedule.v.length - 1][2];
  ok('K-023 a block naming two to-dos is marked for each, once', /\(done: Ask the vet about NexGard\)/.test(blk) && (blk.match(/\(done: Pay the water bill\)/g) || []).length === 1, blk); }
ok('K-081 logged privately with before and after', P['Change log'].v.some((x) => x[2] === 'Rhythms' && /^Last done , next due /.test(x[7]) && x[9] === 'R-weighin'));
ok('K-081 household key cannot tick a repeat', E.write_(sj, { action: 'rhythm', id: 'R-weighin' }) === 'bad request' && !('rhythms' in E.read_(sj)));
// K-090: done early (before Next due) rolls past the one that was due; the dated to-do is never added twice
P.Rhythms.v.push(['Plants', 'week on Sunday', '', '2099-01-03', '1', 'Alex', '', 'R-plants', 'Private']);
P.Tasks.v.push(['Water the plants', 'Home', 'Alex', '2099-01-03', 'To do', '', '', 'PK-plants-2099-01-03', 'Private', 'You', '']);
const r90 = String(E.write_(pk, { action: 'rhythm', id: 'R-plants' })), pr = P.Rhythms.v.find((x) => x[7] === 'R-plants');
ok('K-090 a repeat done early moves Next due past the one that was due', /^ok /.test(r90) && pr[3] > '2099-01-03', r90 + ' ' + pr[3]);
P.Tasks.v.push(['Water the plants', 'Home', 'Alex', '2099-01-11', 'To do', '', '', 'PK-plants-2099-01-11', 'Private', 'You', '']); // already there
const n90 = P.Tasks.v.filter((x) => /^PK-plants-/.test(x[7]));
E.write_(pk, { action: 'rhythm', id: 'R-plants' }); // moves to 01-11, which already has a to-do
ok('K-090 the same dated to-do is never added twice', P.Tasks.v.filter((x) => /^PK-plants-/.test(x[7])).length === n90.length && new Set(P.Tasks.v.filter((x) => /^PK-plants-/.test(x[7])).map((x) => x[7])).size === P.Tasks.v.filter((x) => /^PK-plants-/.test(x[7])).length);
// K-080 tap Low or Out on a Pantry item (RP-04)
H.Pantry = new Sheet('Pantry', [['Item', 'Quantity', 'Unit', 'Bought', 'Use by', 'Status', 'Source'], ['Milk', '1', 'gal', '', '', 'In stock', 'Order Dec 1'], ['Eggs', '6', '', '', '', 'Low', '']]);
const pl = E.write_(pk, { action: 'pantry', item: 'Milk', to: 'low' });
ok('K-080 Low from the app sets Status and dates the Source note', pl === 'ok' && H.Pantry.v[1][5] === 'Low' && /^Order Dec 1; Low in tomten \d{4}-\d{2}-\d{2} \(PK\)$/.test(H.Pantry.v[1][6]), H.Pantry.v[1].join('|'));
ok('K-080 logged on the shared Change log with before and after', H['Change log'].v.some((x) => x[2] === 'Pantry' && x[7] === 'In stock' && x[8] === 'Low' && x[9] === 'Pantry: Milk'));
ok('K-080 a household key can mark Out (the Pantry is shared)', E.write_(sj, { action: 'pantry', item: 'Eggs', to: 'Out' }) === 'ok' && H.Pantry.v[2][5] === 'Out' && /^Out in tomten/.test(H.Pantry.v[2][6]));
ok('K-080 unknown item and bad status refused', E.write_(pk, { action: 'pantry', item: 'Caviar', to: 'Low' }) === 'not found' && E.write_(pk, { action: 'pantry', item: 'Milk', to: 'gone' }) === 'bad request');
// K-085 Undo from the app (RP-16)
const logRow = (sh, pred) => { for (let i = sh.v.length - 1; i >= 1; i--) if (pred(sh.v[i])) return i + 1; return 0; };
if (typeof E.write_ === 'function') {
  const HL = H['Change log'], PL = P['Change log'];
  const milkRow = logRow(HL, (x) => x[2] === 'Pantry' && x[9] === 'Pantry: Milk' && x[8] === 'Low');
  const u1 = E.write_(pk, { action: 'undo', log: 'H', row: milkRow });
  ok('K-085 undo puts a Pantry status back', u1 === 'ok' && H.Pantry.v[1][5] === 'In stock', u1 + ' ' + H.Pantry.v[1][5]);
  ok('K-085 an undo is logged and can\'t run twice', HL.v.some((x) => /\(change log row \d+\)$/.test(x[4]) && x[7] === 'Low' && x[8] === 'In stock') && /^refused: already undone/.test(E.write_(pk, { action: 'undo', log: 'H', row: milkRow })));
  const eggRow = logRow(HL, (x) => x[2] === 'Pantry' && x[9] === 'Pantry: Eggs'); H.Pantry.v[2][5] = 'In stock';
  ok('K-085 a value changed since is left alone', /^refused: it has changed since/.test(E.write_(sj, { action: 'undo', log: 'H', row: eggRow })) && H.Pantry.v[2][5] === 'In stock');
  const rhRow = logRow(PL, (x) => x[2] === 'Rhythms' && x[9] === 'R-weighin');
  const u2 = E.write_(pk, { action: 'undo', log: 'P', row: rhRow });
  ok('K-085 undo puts a repeat\'s dates back', u2 === 'ok' && P.Rhythms.v[1][2] === '' && P.Rhythms.v[1][3] === today, u2 + ' ' + P.Rhythms.v[1].join('|'));
  const addRow = logRow(HL, (x) => x[2] === 'Admin' && x[3] === 'Book the plumber');
  const u3 = E.write_(pk, { action: 'undo', log: 'H', row: addRow }), plumber = H.Admin.v.find((x) => x[0] === 'Book the plumber');
  ok('K-085 undoing an added to-do marks it Skipped', u3 === 'ok' && plumber && plumber[4] === 'Skipped', u3);
  const keyRow = logRow(HL, (x) => x[2] === 'Keys');
  ok('K-085 a household key can\'t undo private changes, and keys are never undone', keyRow > 0 && E.write_(sj, { action: 'undo', log: 'P', row: rhRow }) === 'bad request' && /^refused: that change can't be undone/.test(E.write_(pk, { action: 'undo', log: 'H', row: keyRow })), 'keys log row ' + keyRow);
  const ch = E.read_(pk).changes || [];
  ok('K-085 the app gets recent changes with what is already undone', ch.length > 0 && ch.some((x) => x.row === milkRow && x.log === 'H' && x.undone) && ch.every((x) => x.tab !== 'Keys') && !(E.read_(sj).changes || []).some((x) => x.log === 'P'), JSON.stringify(ch.slice(0, 2)));
}
// K-082 move, snooze or skip a block in today's plan, then re-flow the rest of today (RP-08). Runs once the engine offers 'block'.
if ((E.read_(pk).can || []).includes('block')) {
  ctx.FAKE_HM = '08:50';
  const S = new Sheet('Schedule', [['Date', 'Start', 'End', 'Block', 'Kind', 'What to do'],
    [today, '09:00', '09:30', 'Admin time', 'Admin', ''], [today, '09:30', '10:30', 'Focus: tax folder', 'Focus', ''],
    [today, '10:30', '11:00', 'Dentist', 'Fixed', ''], [today, '11:00', '11:30', 'Walk', 'Exercise', ''], [today, '12:00', '12:30', 'Lunch', 'Meal', ''],
    [today, '23:00', '23:45', 'Read', 'Wind-down', '']]);
  const keep = P.Schedule; P.Schedule = S;
  const blk = (row, extra) => E.write_(pk, Object.assign({ action: 'block', row, date: today, start: S.v[row - 1][1], name: S.v[row - 1][3] }, extra));
  ok('K-082 only full-access keys may change the plan', !(E.read_(sj).can || []).includes('block') && E.write_(sj, { action: 'block', row: 2, date: today, start: '09:00', do: 'skip' }) === 'bad request');
  const r1 = blk(2, { do: 'later', minutes: 30 });
  ok('K-082 30 min later moves the block and slides the next one past the fixed dentist', /^ok 3 moved$/.test(r1) && S.v[1][1] === '09:30' && S.v[1][2] === '10:00' && /\(was 09:00\)$/.test(S.v[1][3]) && S.v[2][1] === '11:00' && S.v[2][2] === '12:00', r1 + ' ' + S.v.slice(1, 4).map((x) => x.join('/')).join(' ; '));
  ok('K-082 fixed and meal blocks never move; the walk slides only as far as it must', S.v[3][1] === '10:30' && S.v[5][1] === '12:00' && S.v[4][1] === '12:30' && S.v[4][2] === '13:00', S.v.slice(3, 6).map((x) => x.join('/')).join(' ; '));
  ok('K-082 each change is logged privately with Start before and after', P['Change log'].v.some((x) => x[2] === 'Schedule' && x[7] === '09:00' && x[8] === '09:30' && x[9] === 'Schedule row 2') && P['Change log'].v.some((x) => x[2] === 'Schedule' && x[7] === '09:30' && x[8] === '11:00'));
  ok('K-082 a fixed block cannot be moved from the app', /^refused: that one is at a fixed time/.test(blk(4, { do: 'later', minutes: 15 })) && S.v[3][1] === '10:30');
  ok('K-082 a stale tap is refused (the plan changed since)', /^refused: the plan changed since/.test(E.write_(pk, { action: 'block', row: 3, date: today, start: '09:30', name: 'Focus', do: 'later', minutes: 15 })));
  ok('K-082 moving into the past is refused', /^refused: that time has already passed/.test(blk(5, { do: 'move', to: '08:00' })));
  const r2 = blk(7, { do: 'move', to: '23:30' });
  ok('K-082 a block with no room left today is marked, never dropped', /no time today/.test(r2) && S.v[6][1] === '23:00' && /\(no time today\)$/.test(S.v[6][3]), r2 + ' ' + S.v[6].join('/'));
  const r3 = blk(5, { do: 'skip' });
  ok('K-082 skip marks the block skipped and it cannot be moved after', r3 === 'ok skipped' && /\(skipped\)$/.test(S.v[4][3]) && /^refused: that block is already done or skipped/.test(blk(5, { do: 'later', minutes: 15 })), r3);
  P.Schedule = keep; ctx.FAKE_HM = '';
} else res.push(['SKIP', 'K-082 block re-flow (this engine does not offer it yet)', '']);
// K-088 read cache: a real in-memory script cache for these tests only
if (/READ_CACHE_SECONDS/.test(src)) {
  const store = new Map(), real = ctx.CacheService;
  ctx.CacheService = { getScriptCache: () => ({ get: (k) => (store.has(k) ? store.get(k) : null), put: (k, v) => store.set(k, String(v)), putAll: (o) => Object.keys(o).forEach((k) => store.set(k, String(o[k]))), getAll: (ks) => { const o = {}; ks.forEach((k) => { if (store.has(k)) o[k] = store.get(k); }); return o; }, remove: (k) => store.delete(k), removeAll: (ks) => ks.forEach((k) => store.delete(k)) }) };
  const pkm = pk, sjm = sj;
  const strip = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.at; return c; };
  const a1 = strip(E.read_(pkm)), stored = [...store.keys()].filter((k) => /^read:/.test(k)).length;
  const a2 = strip(E.read_(pkm));
  ok('K-088 a cached read equals the fresh read', stored > 0 && JSON.stringify(a1) === JSON.stringify(a2), stored + ' cache entries');
  const h = strip(E.read_(sjm));
  ok('K-088 a household key never gets the full read from the cache', JSON.stringify(h) !== JSON.stringify(a1) && !('access' in h));
  E.write_(pkm, { action: 'todo', text: 'Cache test to-do', private: true });
  const a3 = E.read_(pkm);
  ok('K-088 a write through the engine shows on the next read', JSON.stringify(a3.admin || []).indexOf('Cache test to-do') !== -1);
  if (/function readGenCarry_/.test(src)) { // B-091 step 1a: a write carries the stored read forward, re-reading only the tabs it opened
    const HP = books.HOUSEHOLD_ID_xxxxxxxxxxxx.Pantry, milk = HP.v[1][1], milkRow = HP.v[1].slice();
    E.readGenBump_(); E.read_(pkm); // a full stored read
    HP.v[1][1] = '9'; // a hand edit straight into a tab the next write does not open
    const fresh = () => Object.keys(E.readTouched_).forEach((k) => delete E.readTouched_[k]); // each app tap is its own execution in Apps Script
    fresh(); E.write_(pkm, { action: 'todo', text: 'Carry test to-do', private: true });
    const c1 = E.read_(pkm), pm = (c1.pantry || []).filter((r) => r.Item === 'Milk')[0] || {};
    const carry = JSON.parse(store.get('readcarry') || '[]');
    ok('B-091 a write carries the stored read: the new to-do shows and an unopened tab is reused as stored', JSON.stringify(c1.admin || []).indexOf('Carry test to-do') !== -1 && pm.Quantity === milk && carry.length === 2 && carry[1].d.some((k) => /^Private\|/.test(k)) && !carry[1].d.some((k) => /Pantry/.test(k)), 'milk ' + pm.Quantity + ', hops ' + JSON.stringify(carry.map((h) => h.d.length)));
    fresh(); E.write_(pkm, { action: 'pantry', item: 'Milk', to: 'low' });
    const c2 = E.read_(pkm), pm2 = (c2.pantry || []).filter((r) => r.Item === 'Milk')[0] || {};
    ok('B-091 a write that opens a tab re-reads it (and so picks up the hand edit too)', pm2.Status === 'Low' && pm2.Quantity === '9' && JSON.stringify(c2.admin || []).indexOf('Carry test to-do') !== -1, JSON.stringify(pm2));
    HP.v[1][1] = '7'; E.readGenBump_();
    const c3 = E.read_(pkm), pm3 = (c3.pantry || []).filter((r) => r.Item === 'Milk')[0] || {};
    ok('B-091 the hard reset (warm-up) still gives a full read', pm3.Quantity === '7' && !store.get('readcarry'), JSON.stringify(pm3));
    // a carried read whose full read is older than the stored read's life is not reused
    const gen = store.get('readgen'), n = Number(store.get('read:' + gen + ':all:n'));
    let js = ''; for (let i = 0; i < n; i++) js += store.get('read:' + gen + ':all:' + i);
    const o = JSON.parse(js); o.base = Date.now() - 3600 * 1000; const s2 = JSON.stringify(o);
    for (let i = 0; i < n; i++) store.delete('read:' + gen + ':all:' + i);
    const parts = Math.ceil(s2.length / 30000); for (let i = 0; i < parts; i++) store.set('read:' + gen + ':all:' + i, s2.slice(i * 30000, (i + 1) * 30000)); store.set('read:' + gen + ':all:n', String(parts));
    HP.v[1][1] = '5';
    fresh(); E.write_(pkm, { action: 'todo', text: 'Old base to-do', private: true });
    const c4 = E.read_(pkm), pm4 = (c4.pantry || []).filter((r) => r.Item === 'Milk')[0] || {};
    ok('B-091 a stored read older than its life is never carried: the next read is full', pm4.Quantity === '5', JSON.stringify(pm4));
    if (E.bookChanged_) { // B-091 1c: a change typed into a workbook marks that whole workbook changed
      E.readGenBump_(); E.read_(pkm); HP.v[1][1] = '3'; fresh();
      E.bookChanged_({ source: { getId: () => 'HOUSEHOLD_ID_xxxxxxxxxxxx' } });
      const c5 = E.read_(pkm), pm5 = (c5.pantry || []).filter((r) => r.Item === 'Milk')[0] || {};
      const hop = JSON.parse(store.get('readcarry') || '[]').pop() || { d: [] };
      ok('B-091 a hand edit in a workbook (onChange) shows on the next read', pm5.Quantity === '3' && hop.d.indexOf('Household|*') !== -1, JSON.stringify(hop.d));
    }
    HP.v[1] = milkRow;
    const T = books.PRIVATE_ID_xxxxxxxxxxxxxx.Tasks; T.v = T.v.filter((r) => ['Carry test to-do', 'Old base to-do'].indexOf(r[0]) === -1);
    E.readGenBump_();
  } else res.push(['SKIP', 'B-091 carried read (this engine does not have it yet)', '']);
  if (/READ_CLIP/.test(src)) { // K-023 row 2: Ragnar's per-scope stored read and 'send less', in the kit
    store.clear();
    const pk2 = Object.assign({}, pkm, { label: 'PK laptop', code: 'PK' });
    const b1 = strip(E.read_(pkm)), b2 = strip(E.read_(pk2));
    const n = [...store.keys()].filter((k) => /^read:.*:n$/.test(k));
    ok('K-023 two full-access keys share one stored read', n.length === 1 && /:all:n$/.test(n[0]) && JSON.stringify(b1.admin) === JSON.stringify(b2.admin) && b2.me.label === 'PK laptop', n.join(','));
    E.read_(sjm);
    ok('K-023 a household key still gets its own stored read', [...store.keys()].filter((k) => /^read:.*:n$/.test(k)).length === 2);
    store.clear();
    books.SYS.Backlog = new Sheet('Backlog', [['Backlog ID', 'Idea', 'Notes'], ['K-900', 'Short idea', 'x'.repeat(2000)]]);
    const T = books.PRIVATE_ID_xxxxxxxxxxxxxx.Tasks;
    T.v.push(['Old closed to-do', 'To-do', 'PK', '', 'Done', 'Done 2020-01-02', '', 'H-old', 'Private', 'You', '']);
    T.v.push(['Closed with no date', 'To-do', 'PK', '', 'Done', '', '', 'H-nodate', 'Private', 'You', '']);
    T.v.push(['Closed today', 'To-do', 'PK', today, 'Done', '', '', 'H-today', 'Private', 'You', '']);
    const c1 = E.read_(pkm), bl = (c1.backlog || [])[0] || {}, ids = (c1.admin || []).map((r) => r.ID);
    ok('K-023 long system text is cut to 500 characters on the read', String(bl.Notes || '').length === 501 && bl.Idea === 'Short idea', String(bl.Notes || '').length);
    ok('K-023 a to-do closed over 7 days ago is left out of the read', ids.indexOf('H-old') === -1, ids.join(','));
    ok('K-023 a closed to-do with no date, or closed today, stays in the read', ids.indexOf('H-nodate') !== -1 && ids.indexOf('H-today') !== -1 && ids.indexOf('H-paperwork') !== -1, ids.join(','));
    ok('K-023 the sheet itself keeps the full text and the old row', books.SYS.Backlog.v[1][2].length === 2000 && T.v.some((r) => r[7] === 'H-old'));
    books.SYS['Backlog archive'] = new Sheet('Backlog archive', [['Backlog ID', 'Idea', 'Notes'], ['K-001', 'Closed long ago', '']]); store.clear();
    const c2 = E.read_(pkm), c3 = E.read_(sjm), arc = (c2.backlog || []).filter((r) => r.archived);
    ok('K-023 archived Backlog rows come back in the same list, marked archived, full-access only', arc.length === 1 && arc[0]['Backlog ID'] === 'K-001' && (c2.backlog || []).length === 2 && !('backlog' in c3), JSON.stringify(arc));
    delete books.SYS['Backlog archive'];
    T.v = T.v.filter((r) => ['H-old', 'H-nodate', 'H-today'].indexOf(r[7]) === -1); delete books.SYS.Backlog; store.clear();
  }
  if (E.bug_) { // K-023 section 2: the engine's bug log (Ragnar's rgBug_)
    const none = E.bug_('upkeep', new Error('no Friction tab yet'));
    books.SYS.Friction = new Sheet('Friction', [['Logged at', 'Kind', 'Surface', 'What happened', 'Feature', 'Minutes lost (est.)', 'Source', 'Backlog ID']]);
    const a = E.bug_('upkeep', new Error('Sheet not found')), b = E.bug_('upkeep', new Error('Sheet not found')), c = E.bug_('inbox', new Error('Sheet not found'));
    const F = books.SYS.Friction.v;
    ok('K-023 an engine error is logged once as a Friction Bug row', a === 'logged' && b === 'seen' && c === 'logged' && F.length === 3 && F[1][1] === 'Bug' && F[1][2] === 'Engine' && F[1][3] === 'upkeep: Sheet not found' && F[1][4] === 'upkeep', [a, b, c, F.length].join(' '));
    ok('K-023 the bug log never throws when there is no Friction tab', none === 'no Friction tab', none);
    delete books.SYS.Friction;
  } else res.push(['SKIP', 'K-023 bug log (this engine does not have it yet)', '']);
  ctx.CacheService = real;
}
if (/function projectNext_/.test(src)) { // K-023 section 2: projects follow their to-dos (RP-06, Ragnar's rgProjectNext_)
  const HH = books.HOUSEHOLD_ID_xxxxxxxxxxxx, keepP = HH.Projects;
  HH.Projects = new Sheet('Projects', [['Project', 'Status', 'ID', 'Waiting on', 'Next step', 'Updated'],
    ['Garden', 'Active', 'P-garden', 'H-rp06', 'Plant once the soil is in', ''],
    ['Garage', 'Active', 'P-garage', '', 'Clear shelves after H-rp06 is done', ''],
    ['Attic', 'Done', 'P-attic', '', 'Was waiting on H-rp06', ''],
    ['Shed', 'Active', 'P-shed', '', 'Waits on H-rp066, not this one', '']]);
  HH.Admin.v.push(['Buy soil', 'To-do', 'PK', '', 'Needs action', '', '', 'H-rp06', 'Household', 'You', '']);
  const n0 = HH['Change log'].v.length, r = E.write_(pk, { action: 'done', id: 'H-rp06' }), PV = HH.Projects.v;
  const marked = /^H-rp06 done \d{4}-\d{2}-\d{2}\. Plant/.test(PV[1][4]) && /^H-rp06 done .*Clear shelves/.test(PV[2][4]) && PV[1][5] === today;
  ok('K-023 closing a to-do marks the projects about it (RP-06)', r === 'ok' && marked && PV[1][3] === '', r + ' | ' + PV[1][4] + ' | ' + PV[2][4]);
  ok('K-023 a finished project and a near-miss ID are left alone', PV[3][4] === 'Was waiting on H-rp06' && PV[4][4] === 'Waits on H-rp066, not this one');
  const logs = HH['Change log'].v.slice(n0).filter((x) => x[2] === 'Projects' && /RP-06/.test(x[4]));
  ok('K-023 each project change is logged with Before and After', logs.length === 2 && logs[0][7] === 'Plant once the soil is in' && /^H-rp06 done/.test(logs[0][8]), logs.length);
  HH.Projects = keepP; HH.Admin.v = HH.Admin.v.filter((x) => x[7] !== 'H-rp06');
} else res.push(['SKIP', 'K-023 projects follow their to-dos (this engine does not have it yet)', '']);
if (E.workbooksFn_ && E.wbKeyFn_ && E.wbKeyFn_('tomten template - Business (kit starter)') !== 'Business') { // K-023 swap: a starter row on Schema never stands in for the real workbook
  const keepS = books.SYS.Schema, SH = ['Table ID', 'Workbook', 'Spreadsheet ID', 'Tab', 'One row per', 'Columns'];
  books.SYS.Schema = new Sheet('Schema', [SH,
    ['B-start', 'tomten template - Business (kit starter)', 'STARTER_BIZ_ID_xxxxxxxxxx', 'Owners', 'owner', 'Name | Email'],
    ['B-owners', 'tomten - Business', 'REAL_BIZ_ID_xxxxxxxxxxxxx', 'Owners', 'owner', 'Name | Email'],
    ['H-admin', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Admin', 'to-do', 'Item']]);
  const wb = E.workbooksFn_(true);
  ok('K-023 a kit starter row listed first on Schema never becomes the Business workbook', wb.Business === 'REAL_BIZ_ID_xxxxxxxxxxxxx' && wb['tomten template - Business (kit starter)'] === 'STARTER_BIZ_ID_xxxxxxxxxx', JSON.stringify(wb));
  ok('K-023 plain workbook names still map as before', E.wbKeyFn_('PK private') === 'Private' && E.wbKeyFn_('Fitness Database') === 'Fitness' && E.wbKeyFn_('Household (was Household admin)') === 'Household' && E.wbKeyFn_('Business') === 'Business' && E.wbKeyFn_('System') === 'System');
  books.SYS.Schema = keepS;
} else res.push(['SKIP', 'K-023 kit starter rows on Schema (this engine maps them by name order)', '']);
if (E.drift) { // K-023 section 2: the daily drift check (Ragnar's rgDrift, B-052): Schema columns against real headers
  const keepS = books.SYS.Schema, HH = books.HOUSEHOLD_ID_xxxxxxxxxxxx, PV = books.PRIVATE_ID_xxxxxxxxxxxxxx, adminHead = HH.Admin.v[0].join('|');
  const SH = ['Table ID', 'Workbook', 'Spreadsheet ID', 'Tab', 'One row per', 'Columns'];
  books.SYS.Schema = new Sheet('Schema', [SH,
    ['H-admin', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Admin', 'to-do', HH.Admin.v[0].filter((h) => h !== '').join(' | ')],
    ['P-tasks', 'Private', 'PRIVATE_ID_xxxxxxxxxxxxxx', 'Tasks', 'to-do', ADMIN_HEAD.map((h) => (h === 'Due' ? 'Due (date)' : h)).join(' | ')],
    ['B-sales', 'Business', '', 'Sales', 'sale', 'Date | Amount'],
    ['S-now', 'System', '', 'Now', '(layout) formulas', 'A | B'],
    ['P-sched', 'Private', 'PRIVATE_ID_xxxxxxxxxxxxxx', 'Schedule', 'block', 'Date | Start | What to do']]);
  books.SYS.Checks = new Sheet('Checks', [['Check ID', 'What it checks', 'Last result', 'Last run', 'Note'], ['C07', 'Sheets match Schema', '', '', '']]);
  books.SYS.Friction = new Sheet('Friction', [['Logged at', 'Kind', 'Surface', 'What happened', 'Feature', 'Minutes lost (est.)', 'Source', 'Backlog ID']]);
  const r1 = E.drift(), C = books.SYS.Checks.v[1];
  ok('K-023 drift: matching headers pass, "(date)" notes and skipped rows ignored', r1 === 'Pass 3 checked, 0 differ' && C[2] === 'Pass' && /3 tables checked, all match/.test(C[4]) && books.SYS.Friction.v.length === 1, r1 + ' | ' + C[4]);
  const keepT = PV.Tasks.v[0].slice(); PV.Tasks.v[0][3] = 'Due by'; PV.Tasks.v[0][4] = 'State';
  const keepSched = PV.Schedule; delete PV.Schedule;
  const r2 = E.drift(), F = books.SYS.Friction.v;
  ok('K-023 drift: a renamed column and a missing tab fail C07 with each difference', /^Fail 2 checked, 2 differ/.test(r2) && C[2] === 'Fail' && /P-tasks column 5: Schema "Status", sheet "State"/.test(C[4]) && /P-sched: no tab "Schedule"/.test(C[4]), r2 + ' | ' + C[4]);
  ok('K-023 drift: a difference adds one Friction Bug row', F.length === 2 && F[1][1] === 'Bug' && F[1][4] === 'drift' && /2 tables differ from the Schema tab/.test(F[1][3]), F.length + ' ' + (F[1] || [])[3]);
  const sheetsSame = HH.Admin.v[0].join('|') === adminHead && PV.Tasks.v[0][4] === 'State';
  ok('K-023 drift reads only: no header is changed', sheetsSame);
  PV.Tasks.v[0] = keepT; PV.Schedule = keepSched;
  ok('K-023 drift: the daily run waits for 9 PM and never runs on an unreadable clock', E.driftDaily_() === '', 'ran');
  books.SYS.Schema = keepS; delete books.SYS.Checks; delete books.SYS.Friction;
} else res.push(['SKIP', 'K-023 drift check (this engine does not have it yet)', '']);
if (E.sizes) { // K-023 section 2: the daily data size count (Ragnar's rgSizes, B-068)
  const none = E.sizes();
  books.SYS.Health = new Sheet('Health', [['Date', 'Indicator', 'Value', 'Target', 'Signal', 'Note']]);
  const PV = books.PRIVATE_ID_xxxxxxxxxxxxxx, keepT = PV.Tasks.v.length;
  PV.Tasks.v.push(['', '', '', '', '', '', '', '', '', '', ''], ['', '', '', '', '', '', '', '', '', '', '']); // a formula's blank results
  const want = PV.Tasks.v.slice(1).filter((r) => r.some((x) => String(x) !== '')).length;
  const r = E.sizes(), Hv = books.SYS.Health.v, row = Hv.find((x) => x[1] === 'Data size: Private') || [];
  ok('K-023 sizes: one Health row per workbook the Schema tab names', /^ok /.test(r) && ['System', 'Household', 'Private'].every((n) => Hv.some((x) => x[1] === 'Data size: ' + n && x[0] === today)), r);
  const tasksPart = (String(row[5]).match(/Tasks (\d+)/) || [])[1];
  ok('K-023 sizes: blank rows (a formula\'s empty results) are not counted', tasksPart === undefined || Number(tasksPart) === want, row[5]);
  ok('K-023 sizes: the note gives tabs, cells against 10 million and the longest cell', /rows in \d+ tabs; \d+ cells allocated of 10,000,000; longest cell \d+ characters/.test(row[5]), row[5]);
  ok('K-023 sizes: no Health tab means nothing written and no error', none === 'no Health tab', none);
  ok('K-023 sizes: the daily run waits for 9 PM and for the upkeep after the drift check', E.sizesDaily_(false) === '' && E.sizesDaily_(true) === '');
  PV.Tasks.v.length = keepT; delete books.SYS.Health;
} else res.push(['SKIP', 'K-023 data size count (this engine does not have it yet)', '']);
if (E.screens_) { // K-023 section 2: Screens move into the kit (Ragnar's D-048 pick list, owner design in engine-split.md)
  const SC = books.SYS, HH = books.HOUSEHOLD_ID_xxxxxxxxxxxx, PV = books.PRIVATE_ID_xxxxxxxxxxxxxx;
  const keepSchema = SC.Schema.v.length, keepHLog = HH['Change log'].v.length, keepPLog = PV['Change log'].v.length;
  SC.Schema.v.push(['H-gifts', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Gifts'], ['H-ideas', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Gift ideas'], ['P-gifts', 'Private', 'PRIVATE_ID_xxxxxxxxxxxxxx', 'Gifts'], ['H-log', 'Household', 'HOUSEHOLD_ID_xxxxxxxxxxxx', 'Change log']);
  HH.Gifts = new Sheet('Gifts', [['Person', 'Gift', 'Status', 'Link', 'Visibility'], ['Jack (12)', '', 'Idea', '', 'Household'], ['Nan', 'Scarf', 'Bought', '', 'Household'], ['Secret', '', 'Idea', '', 'Private']]);
  HH['Gift ideas'] = new Sheet('Gift ideas', [['For', 'Idea', 'Why', 'Price', 'Link', 'Picked', 'Visibility'], ['Jack', 'Lego set', 'loves building', '$40', 'https://x.test/lego', '', 'Household'], ['Jack', 'Book', 'reads a lot', '$15', 'No product link yet', 'Yes', 'Household'], ['Nan', 'Tea', 'likes tea', '$10', '', '', 'Household'], ['Secret', 'Ring', '', '', '', '', 'Private']]);
  PV.Gifts = new Sheet('Gifts', [['Person', 'Gift', 'Status'], ['Sarah', '', 'Idea']]);
  SC.Lifecycles = new Sheet('Lifecycles', [['Thing', 'Step', 'Status'], ['Gift', '1', 'Idea'], ['Gift', '2', 'Picked'], ['Gift', '3', 'Bought'], ['Gift', '4', 'Wrapped / Given']]);
  const shows = JSON.stringify({ main: { name: 'Person', status: 'Status', title: 'Gift', link: 'Link' }, option: { name: 'For', title: 'Idea', why: 'Why', sub: ['Price'], link: 'Link', picked: 'Picked' }, open: ['Idea', 'Picked'], pick: { Gift: 'Idea', Link: 'Link', Status: '=Picked' } });
  const SH = ['Screen ID', 'Project ID', 'Title', 'Shape', 'Tables', 'Thing', 'Shows', 'Who sees', 'On/Off', 'Changed on'];
  ok('Screens: no Screens tab means no screens and no error', E.screens_('all').length === 0 && !('screens' in E.read_(pk)));
  SC.Screens = new Sheet('Screens', [SH, ['SC-1', 'PR-1', 'Christmas', 'Pick list', 'H-gifts, H-ideas', 'Gift', shows, 'Household', 'On', today], ['SC-2', 'PR-2', 'Sarah', 'Pick list', 'P-gifts', 'Gift', '{}', 'Owner', 'On', today], ['SC-3', '', 'Old', 'Pick list', 'H-gifts', 'Gift', '{}', 'Household', 'Off', today], ['SC-4', '', 'Ragnar word', 'Pick list', 'P-gifts', 'Gift', '{}', 'PK', 'On', today], ['SC-5', '', 'Leaky', 'Pick list', 'P-gifts', 'Gift', '{}', 'Household', 'On', today], ['SC-6', '', 'Log', 'Pick list', 'H-log', 'Gift', '{}', 'Owner', 'On', today]]);
  const all = E.read_(pk), hh = E.read_(sj), ids = (o) => (o.screens || []).map((x) => x.id).join(',');
  ok('Screens: a full-access key sees On screens for Owner, PK and Household; Off rows never', ids(all) === 'SC-1,SC-2,SC-4,SC-5,SC-6', ids(all));
  ok('Screens: a household key sees only Household screens', ids(hh) === 'SC-1,SC-5', ids(hh));
  const s1 = all.screens[0], jack = (s1.items || []).find((x) => x.name === 'Jack (12)') || {};
  ok('Screens: the pick list joins options to their person ignoring a bracketed note', s1.items.length === 3 && jack.options.length === 2 && jack.options[1].picked === true && jack.options[0].sub[0] === '$40', JSON.stringify(jack).slice(0, 200));
  ok('Screens: the Lifecycles steps come in order, "A / B" counted as two', s1.steps.join(',') === 'Idea,Picked,Bought,Wrapped,Given' && s1.done.join(',') === 'Wrapped,Given', s1.steps.join(','));
  const hs1 = hh.screens[0];
  ok('Screens: a household key gets only shared rows and no pick action', hs1.items.length === 2 && !hs1.items.some((x) => x.name === 'Secret') && hs1.can.length === 0 && s1.can[0] === 'pick');
  ok('Screens: a Household screen naming a Private table is refused with a reason', /not in the Household workbook/.test((all.screens.find((x) => x.id === 'SC-5') || {}).error || '') && all.errors.some((x) => /screen SC-5/.test(x)));
  ok('Screens: a log tab is never shown', /never shown/.test((all.screens.find((x) => x.id === 'SC-6') || {}).error || ''));
  ok('Screens: a household key cannot pick', E.write_(sj, { action: 'pick', screen: 'SC-1', row: 2 }) === 'denied');
  let r = E.write_(pk, { action: 'pick', screen: 'SC-1', row: 2 });
  const jackRow = HH.Gifts.v[1], cl = HH['Change log'].v[HH['Change log'].v.length - 1];
  ok('Screens: a pick marks the option, clears the earlier pick and fills the main row', r === 'ok picked' && HH['Gift ideas'].v[1][5] === 'Yes' && HH['Gift ideas'].v[2][5] === '' && jackRow[1] === 'Lego set' && jackRow[2] === 'Picked' && jackRow[3] === 'https://x.test/lego', r + ' ' + jackRow.join('|'));
  ok('Screens: a pick logs one Household Change log row with Before and After', HH['Change log'].v.length === keepHLog + 1 && /Picked "Lego set" for Jack/.test(cl[4]) && /"Status":"Idea"/.test(cl[7]) && /"Status":"Picked"/.test(cl[8]) && cl[9] === 'Gifts: Jack (12)', cl.join(' | ').slice(0, 200));
  r = E.write_(pk, { action: 'pick', screen: 'SC-1', row: 3 });
  ok('Screens: a "link" that is not a web address is left blank', r === 'ok picked' && HH.Gifts.v[1][1] === 'Book' && HH.Gifts.v[1][3] === '', HH.Gifts.v[1].join('|'));
  ok('Screens: refusals (past picking, unknown screen, bad row, no options table)', /already past picking/.test(E.write_(pk, { action: 'pick', screen: 'SC-1', row: 4 })) && /no such screen/.test(E.write_(pk, { action: 'pick', screen: 'SC-9', row: 2 })) && /no such option/.test(E.write_(pk, { action: 'pick', screen: 'SC-1', row: 99 })) && /takes no picks/.test(E.write_(pk, { action: 'pick', screen: 'SC-2', row: 2 })));
  // B-096 part 1: a 'home' row names the screen the app opens to; it reads no table and only plain screen words pass
  const keepSc = SC.Screens.v.length;
  SC.Screens.v.push(['SC-h1', '', 'Home', 'Home', '', '', '{"opens":"Dev"}', 'Owner', 'On', today], ['SC-h2', '', 'Bad home', 'home', '', '', '{"opens":"javascript:alert(1)"}', 'Owner', 'On', today]);
  const hAll = E.read_(pk), hHh = E.read_(sj), h1 = (hAll.screens || []).find((x) => x.id === 'SC-h1') || {}, h2 = (hAll.screens || []).find((x) => x.id === 'SC-h2') || {};
  ok('Screens: a home row carries the screen it opens (lower case), no error and no items', h1.shape === 'home' && h1.opens === 'dev' && !h1.error && !(h1.items || []).length, JSON.stringify(h1));
  ok('Screens: a home row whose opens is not a plain screen word opens nothing', h2.opens === '' && !h2.error, JSON.stringify(h2));
  ok('Screens: an Owner home row never reaches a household key', !(hHh.screens || []).some((x) => x.shape === 'home'), ids(hHh));
  SC.Screens.v.length = keepSc;
  SC.Schema.v.length = keepSchema; HH['Change log'].v.length = keepHLog; PV['Change log'].v.length = keepPLog;
  delete SC.Screens; delete SC.Lifecycles; delete HH.Gifts; delete HH['Gift ideas']; delete PV.Gifts;
} else res.push(['SKIP', 'Screens (this engine does not have them yet)', '']);
if (E.PKG_) { // K-023 the swap: a personal package (PK's Ragnar first) adds reads, actions and upkeep steps without editing Code.gs
  const HH = books.HOUSEHOLD_ID_xxxxxxxxxxxx, PV = books.PRIVATE_ID_xxxxxxxxxxxxxx, SW = books.SYS.Switches;
  ok('Package: none means nothing extra (unknown action is a bad request)', E.write_(pk, { action: 'yeats', text: 'x' }) === 'bad request' && !('yeats' in E.read_(pk)));
  HH.Yeats = new Sheet('Yeats', [['Room', 'Note', 'Visibility'], ['Kitchen', 'tidy', 'Household'], ['Study', 'mine', 'Private']]);
  PV.Book = new Sheet('Book', [['Chapter', 'Status'], ['1', 'Draft']]);
  const calls = [];
  ctx.PACKAGE = {
    reads: { yeats: ['Household', 'Yeats', 0], book: ['Private', 'Book', 0], admin: ['Private', 'Book', 0] },
    householdReads: ['yeats'],
    actions: { yeats: (b, m) => { calls.push('yeats:' + m.label); return 'ok yeats'; }, book: (b, m) => 'ok book', todo: () => 'hijacked' },
    householdActions: ['yeats'],
    upkeep: [['package step', () => { calls.push('upkeep'); return 'ran'; }], ['broken step', () => { throw new Error('package step broke'); }]]
  };
  const rp = E.read_(pk), rs = E.read_(sj);
  ok('Package: its reads reach a full-access key', (rp.yeats || []).length === 2 && (rp.book || []).length === 1, JSON.stringify(rp.yeats));
  ok('Package: a household key gets only householdReads, shared rows only', (rs.yeats || []).length === 2 && !('book' in rs), JSON.stringify(rs.yeats));
  ok('Package: a read the kit already has is not replaced', (rp.admin || []).some((r) => r.ID === 'H-water'));
  ok('Package: its actions run, and show in can', E.write_(pk, { action: 'book' }) === 'ok book' && E.write_(sj, { action: 'yeats' }) === 'ok yeats' && rp.can.indexOf('book') !== -1 && rs.can.indexOf('yeats') !== -1 && rs.can.indexOf('book') === -1);
  ok('Package: a household key cannot run a full-access action', E.write_(sj, { action: 'book' }) === 'bad request');
  ok('Package: a kit action cannot be replaced', E.write_(pk, { action: 'todo', text: 'Call the vet' }) !== 'hijacked' && rp.can.filter((x) => x === 'todo').length === 0);
  if (E.upkeep) {
    const keepSW = SW.v.length;
    SW.v.push(['Engine upkeep', 'On', '', '', '']);
    books.SYS.Friction = new Sheet('Friction', [['Logged at', 'Kind', 'Surface', 'What happened', 'Feature', 'Minutes lost (est.)', 'Source', 'Backlog ID']]);
    books.SYS.Runs = new Sheet('Runs', [['Run ID', 'Adapter', 'Trigger', 'Started', 'Ended', 'Rows written', 'Errors', 'Tool calls', 'Status', 'Sources read', 'Note']]);
    const out = E.upkeep(), F = books.SYS.Friction.v;
    ok('Package: its upkeep steps run after the kit\'s; a broken one is one Friction Bug, not a stopped tick', calls.indexOf('upkeep') !== -1 && /^ok/.test(out) && F.length === 2 && F[1][1] === 'Bug' && F[1][4] === 'broken step' && /package step broke/.test(F[1][3]), out + ' ' + JSON.stringify(F[1]));
    SW.v.length = keepSW; delete books.SYS.Friction; delete books.SYS.Runs;
  } else res.push(['SKIP', 'Package upkeep (this engine has no upkeep)', '']);
  // onDone runs after the kit's own Done ripples; a broken one is a Bug row, never a failed tap
  const seen = []; ctx.PACKAGE = { onDone: [(tab, row, m, priv, id) => seen.push(tab + ':' + id + ':' + row.Item), () => { throw new Error('onDone broke'); }] };
  books.SYS.Friction = new Sheet('Friction', [['Logged at', 'Kind', 'Surface', 'What happened', 'Feature', 'Minutes lost (est.)', 'Source', 'Backlog ID']]);
  E.write_(pk, { action: 'todo', text: 'Feed the fish', now: true }); const fid = HH.Admin.v[HH.Admin.v.length - 1][7];
  const dr = E.write_(pk, { action: 'done', id: fid });
  ok('Package: onDone sees the closed row; a broken step is one Bug row and the tap still says ok', dr === 'ok' && seen[0] === 'Admin:' + fid + ':Feed the fish' && books.SYS.Friction.v.length === 2 && /onDone broke/.test(books.SYS.Friction.v[1][3]), dr + ' ' + seen.join());
  delete books.SYS.Friction;
  delete ctx.PACKAGE; delete HH.Yeats; delete PV.Book;
} else res.push(['SKIP', 'Personal package hooks (this engine does not have them yet)', '']);
console.log('KIT_APP_BUILD', E.KIT_APP_BUILD);
res.forEach((x) => console.log(x.join(' | ')));
if (E.speedDaily_) { // B-092: speed has a number
  ok('B-092: no Speed tab, the app is not told and a report keeps nothing', (E.read_(pk).can || []).indexOf('speed') === -1 && E.write_(pk, { action: 'speed', kind: 'open', ms: 900 }) === 'ok');
  books.SYS.Speed = new Sheet('Speed', [['Logged at', 'Device', 'Kind', 'Ms', 'Copy age (s)']]);
  if (!books.SYS.Health) books.SYS.Health = new Sheet('Health', [['Date', 'Indicator', 'Value', 'Target', 'Signal', 'Note']]);
  ok('B-092: with a Speed tab the owner\'s app is told, a household key never', (E.read_(pk).can || []).indexOf('speed') !== -1 && (E.read_(sj).can || []).indexOf('speed') === -1);
  const r1 = E.write_(pk, { action: 'speed', kind: 'open', ms: 812.4, age: 95 }), r2 = E.write_(pk, { action: 'speed', kind: 'warp', ms: 5 }), r3 = E.write_(sj, { action: 'speed', kind: 'open', ms: 5 }), Sv = books.SYS.Speed.v;
  ok('B-092: an owner report is one Speed row (device, kind, whole ms, copy age); a bad kind or a household key adds nothing', r1 === 'ok' && r2 === 'bad request' && r3 !== 'ok' && Sv.length === 2 && Sv[1][1] === 'PK phone' && Sv[1][2] === 'open' && Number(Sv[1][3]) === 812 && Number(Sv[1][4]) === 95, JSON.stringify([r1, r2, r3, Sv]));
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  [100, 200, 300, 400, 1000].forEach((ms) => Sv.push([y + ' 09:00:00', 'PK phone', 'open', String(ms), '30']));
  Sv.push([y + ' 09:05:00', 'PK phone', 'read', '2500', '']);
  const hb = books.SYS.Health.v.length, d1 = E.speedDaily_(), Hn = books.SYS.Health.v.slice(hb);
  const get = (ind) => (Hn.find((x) => x[1] === ind) || [])[2];
  ok('B-092: once a day, yesterday\'s median and 90th percentile per kind go to Health (today\'s rows wait)', /^ok /.test(d1) && Hn.length === 4 && Number(get('Speed: open (ms)')) === 300 && Number(get('Speed: open p90 (ms)')) === 760 && Number(get('Speed: read (ms)')) === 2500 && Hn.every((x) => x[0] === y), d1 + ' ' + JSON.stringify(Hn));
}
// Known open bugs, expected to fail until their Backlog row is decided. Anything else failing fails the canary.
const EXPECTED = [];
const bad = res.filter((x) => x[0] === 'FAIL' && !EXPECTED.some((re) => re.test(x[1])));
console.log((bad.length ? 'CANARY FAIL: ' : 'CANARY OK: ') + res.filter((x) => x[0] === 'PASS').length + ' passed, ' + bad.length + ' unexpected failures' + (BOUND ? ' (bound mode)' : ''));
process.exit(bad.length ? 1 : 0);
