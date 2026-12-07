// tomten canary, part 5 (K-044): the assistant connector (one door for ChatGPT and any other assistant) against
// in-memory sheets. Usage: node connector-test.js <path to Code.gs> [--bound]. Engines without the connector skip it.
// Proves: connector keys open only the connector, the switch gates everything, writes go by ID with Before/After,
// formula columns, keys and logs are protected, and a private fact never lands on the shared sheet (Who sees).
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const src = fs.readFileSync(process.argv[2], 'utf8');
const BOUND = process.argv.includes('--bound');
if (!/function connector_\(/.test(src)) { console.log('CANARY OK: skipped (this engine has no assistant connector)'); process.exit(0); }

function Sheet(name, rows, formulas) { this.name = name; this.v = rows.map((r) => r.slice()); this.f = formulas || {}; }
Sheet.prototype = {
  width() { return Math.max(...this.v.map((r) => r.length), 1); },
  getDataRange() { const s = this; return { getValues: () => s.v.map((r) => { const o = r.slice(); while (o.length < s.width()) o.push(''); return o; }), getDisplayValues: () => s.v.map((r) => r.map(String)) }; },
  getLastColumn() { return this.v[0].length; },
  getLastRow() { return this.v.length; },
  getMaxRows() { return Math.max(this.v.length, 1000); },
  insertRowsAfter() {},
  getRange(r, c, nr = 1, nc = 1) {
    const s = this;
    return {
      getValue: () => ((s.v[r - 1] || [])[c - 1]) ?? '',
      getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(((s.v[r - 1 + i] || [])[c - 1 + j]) ?? ''); out.push(row); } return out; },
      getFormulas: () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(s.f[(r + i) + ':' + (c + j)] || ''); out.push(row); } return out; },
      setValues: (vals) => vals.forEach((row, i) => { while (s.v.length < r + i) s.v.push([]); row.forEach((x, j) => { s.v[r - 1 + i][c - 1 + j] = x; }); }),
      setValue: (x) => { while (s.v.length < r) s.v.push([]); s.v[r - 1][c - 1] = x; }
    };
  },
  appendRow(row) { this.v.push(row); },
  setFrozenRows() {}, getMaxColumns() { return 26; }, insertColumnsAfter() {}
};
const ADMIN_HEAD = ['Item', 'Category', 'For', 'Due', 'Status', 'Next step', 'Source', 'ID', 'Visibility', 'Who does it', 'Waiting on'];
const LOG_HEAD = ['Logged at', 'Run', 'Tab', 'Item', 'What changed', 'Attention', 'Source', 'Before', 'After', 'Row ID'];
const today = new Date().toISOString().slice(0, 10);
const H_ID = 'HOUSEHOLD_ID_xxxxxxxxxxxx', P_ID = 'PRIVATE_ID_xxxxxxxxxxxxxx';
const books = {
  SYS: {
    Schema: new Sheet('Schema', [['Table ID', 'Workbook', 'Spreadsheet ID', 'Tab', 'Kind', 'Columns', 'Notes'],
      ['t1', 'Household', H_ID, 'Admin', 'Record', ADMIN_HEAD.join(' | '), ''],
      ['t2', 'Private', P_ID, 'Tasks', 'Record', ADMIN_HEAD.join(' | '), ''],
      ['t3', 'Household', H_ID, 'Pantry', 'Record', 'Item | Status | ID | Last 4 | Days left', 'Days left is a formula'],
      ['t4', 'Private', P_ID, 'Journal', 'Log', 'Date | Entry | ID', ''],
      ['t5', 'System', '', 'Keys', 'Record', 'Key SHA-256 | Who', ''],
      ['t6', 'System', '', 'Switches', 'Rules', 'Switch | On/Off', ''],
      ['t7', 'Private', P_ID, 'Schedule', 'Record', 'Date | Start | What to do', '']]),
    Keys: new Sheet('Keys', [['Key SHA-256', 'Who', 'Code', 'Scope', 'Label', 'Status', 'Notes']]),
    'Read me': new Sheet('RM', [['System: the map'], ['Your tomten’s name', 'Hearth']]),
    Ripples: new Sheet('RP', [['Ripple ID', 'When this comes in', 'Record', 'Also update'], ['RP-06', 'A to-do done', 'Its row', 'Schedule, Projects']]),
    'Who sees': new Sheet('WS', [['What', 'Owner', 'Household', 'Helpers'], ['Money', 'Yes', 'No', 'No']]),
    Switches: new Sheet('SW', [['Switch', 'On/Off', 'What it does', 'Who reads it', 'Changed on'], ['Assistant connector', 'Off', 'Lets an assistant use tomten', 'Engine', ''], ['Morning brief', 'On', '', '', ''], ['Engine upkeep', 'Off', 'Hourly mechanical upkeep', 'Engine', '']]),
    Runs: new Sheet('Runs', [['Run ID', 'Adapter', 'Trigger', 'Started', 'Ended', 'Rows written', 'Errors', 'Tool calls', 'Status', 'Sources read', 'Note']])
  },
  [H_ID]: {
    Admin: new Sheet('Admin', [ADMIN_HEAD, ['Pay water bill', 'To-do', 'PK', '', 'Waiting', '', '', 'H-water', 'Household', 'You', 'H-paperwork']]),
    Pantry: new Sheet('Pantry', [['Item', 'Status', 'ID', 'Last 4', 'Days left'], ['Milk', 'In stock', 'P-milk', '1234', '3']], { '2:5': '=TODAY()-1' }),
    Projects: new Sheet('Projects', [['Project', 'Status', 'ID', 'Waiting on']]), 'Change log': new Sheet('CL', [LOG_HEAD])
  },
  [P_ID]: {
    Tasks: new Sheet('Tasks', [ADMIN_HEAD, ['Find the house paperwork', 'To-do', 'PK', '', 'To do', '', '', 'H-paperwork', 'Private', 'You', '']]),
    Journal: new Sheet('Journal', [['Date', 'Entry', 'ID'], [today, 'A good day', 'J-1']]),
    Schedule: new Sheet('Schedule', [['Date', 'Start', 'What to do'], [today, '09:00', 'Find house paperwork in the filing box']]),
    'Change log': new Sheet('CL', [LOG_HEAD]), Projects: new Sheet('P', [['Project', 'Status', 'ID', 'Waiting on']])
  }
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const APP = 'aaaaaaaaaaaaaaaa', CONN = 'cccccccccccccccccccccccc', OLD = 'dddddddddddddddddddddddd';
books.SYS.Keys.v.push([sha(APP), 'PK', 'PK', 'all', 'PK phone', 'Active', '']);
books.SYS.Keys.v.push([sha(CONN), 'PK', 'PK', 'connector', 'ChatGPT', 'Active', '']);
books.SYS.Keys.v.push([sha(OLD), 'PK', 'PK', 'connector', 'Old ChatGPT', 'Revoked', '']);
const TELL = 'tttttttttttttttttttttttt'; books.SYS.Keys.v.push([sha(TELL), 'PK', 'PK', 'tell', 'Kitchen mic', 'Active', '']);
const ss = (id) => ({ getId: () => id, getSpreadsheetTimeZone: () => 'UTC', getSheetByName: (n) => (books[id] || {})[n] || null, insertSheet: (n) => { books[id][n] = new Sheet(n, [[]]); return books[id][n]; } });
const ctx = {
  console, Date, JSON, Math, Set, Object, String, Number, Array, RegExp, BigInt, Error,
  SpreadsheetApp: { openById: ss, getActiveSpreadsheet: () => (BOUND ? ss('SYS') : null) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (!BOUND && k === 'SYSTEM_SHEET_ID' ? 'SYS' : (k === 'KIT_TICK_LAST' || k === 'KIT_TIMER_DAY') ? (ctx.__props[k] ?? null) : null), setProperty(k, v) { if (k === 'KIT_TICK_LAST' || k === 'KIT_TIMER_DAY') ctx.__props[k] = String(v); else throw new Error('no setProperty in this test'); } }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {}, getAll: () => ({}), remove() {}, removeAll() {}, putAll() {} }) },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }), TRIGGERS: [],
    getProjectTriggers() { return this.TRIGGERS.map((h) => ({ getHandlerFunction: () => h })); },
    deleteTrigger(t) { const i = this.TRIGGERS.indexOf(t.getHandlerFunction()); if (i !== -1) this.TRIGGERS.splice(i, 1); },
    newTrigger(h) { const S = this; const b = { timeBased: () => b, everyHours: () => b, everyMinutes: () => b, create: () => { S.TRIGGERS.push(h); } }; return b; } },
  Logger: { log() {} },
  LockService: { getScriptLock: () => ({ waitLock() { ctx.__locks++; }, tryLock() { ctx.__locks++; return true; }, releaseLock() { ctx.__locks--; } }) },
  Session: { getScriptTimeZone: () => 'UTC', getEffectiveUser: () => ({ getEmail: () => 'x@y' }) },
  Utilities: {
    formatDate: (d, tz, f) => { const i = d.toISOString(); return f === 'yyyy-MM-dd' ? i.slice(0, 10) : i.slice(0, 16).replace('T', ' '); },
    computeDigest: (a, s) => [...crypto.createHash('sha256').update(String(s)).digest()].map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, base64Decode: (s) => [...Buffer.from(s, 'base64')]
  },
  ContentService: { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: {} },
  HtmlService: {}, __locks: 0, __props: {}
};
// The Schema in the test lists the two workbooks by ID, like an owner's after setup.
vm.createContext(ctx);
vm.runInContext(src + '\n;this.__ = { member_, lifeRead, doPost, doGet, write_, upkeep: typeof upkeep === "function" ? upkeep : null, installUpkeep: typeof installUpkeep === "function" ? installUpkeep : null, inbox: typeof inbox === "function" ? inbox : null, installInbox: typeof installInbox === "function" ? installInbox : null, timings: typeof timings === "function" ? timings : null, tickDone_: typeof tickDone_ === "function" ? tickDone_ : null, bug_: typeof bug_ === "function" ? bug_ : null, timerToday: typeof timerToday === "function" ? timerToday : null };', ctx);
const E = ctx.__;
const call = (k, body) => JSON.parse(E.doPost({ parameter: { api: 'connector', k: k }, postData: { contents: JSON.stringify(body) } }));
const res = [];
const ok = (name, cond, detail) => res.push([cond ? 'PASS' : 'FAIL', name, detail || '']);
const H = books[H_ID], P = books[P_ID];
const lastLog = (book) => { const v = book['Change log'].v, r = v[v.length - 1]; return Object.fromEntries(LOG_HEAD.map((h, j) => [h, r[j]])); };
const logCount = () => H['Change log'].v.length + P['Change log'].v.length;

// Keys: a connector key opens only the connector, and an app key never opens the connector.
ok('Connector key cannot open the app or its data', !E.member_({ parameter: { k: CONN } }) && E.lifeRead(CONN).error === 'denied');
ok('Connector key cannot use app actions (new key, switches)', E.doPost({ parameter: { k: CONN }, postData: { contents: '{"action":"newkey"}' } }) === 'denied');
ok('App key cannot open the connector', call(APP, { tool: 'map' }).error === 'denied');
ok('Switched-off connector key is refused', call(OLD, { tool: 'map' }).error === 'denied');
ok('A wrong key is refused', call('eeeeeeeeeeeeeeeeeeeeeeee', { tool: 'map' }).error === 'denied');
// The switch gates everything, and nothing is written while it is off.
const n0 = logCount();
let r = call(CONN, { tool: 'log', kind: 'todo', text: 'Book the plumber' });
ok('Off by default: the switch says Off, so every tool is refused', r.error === 'off' && /Switches/.test(r.say) && logCount() === n0 && H.Admin.v.length === 2, JSON.stringify(r));
books.SYS.Switches.v[1][1] = 'On';
// 1. map
r = call(CONN, { tool: 'map' });
ok('map: Schema, Ripples and rules, with no sheet IDs and no Keys row', Array.isArray(r.schema) && r.schema.length === 6 && !r.schema.some((x) => 'Spreadsheet ID' in x || x.Tab === 'Keys') && r.ripples.length === 1 && r.rules.whoSees.length === 1 && r.rules.switches.length === 3 && r.name === 'Hearth', JSON.stringify(r).slice(0, 200));
// 2. read
r = call(CONN, { tool: 'read', workbook: 'Household', tab: 'Pantry' });
ok('read: rows of a mapped table, never the Last 4 column', r.rows && r.rows.length === 1 && r.rows[0].Item === 'Milk' && !('Last 4' in r.rows[0]) && !('_row' in r.rows[0]), JSON.stringify(r));
ok('read: one row by ID', call(CONN, { tool: 'read', workbook: 'Private', tab: 'Tasks', id: 'H-paperwork' }).rows.length === 1);
ok('read: Keys is refused even though Schema lists it', call(CONN, { tool: 'read', workbook: 'System', tab: 'Keys' }).error === 'not on the map');
ok('read: a tab not on the map is refused', call(CONN, { tool: 'read', workbook: 'Private', tab: 'Secrets' }).error === 'not on the map');
// 3. write by ID
r = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Status: 'Low' } });
let cl = lastLog(H);
ok('write: changes the cell by ID', r.ok && H.Pantry.v[1][1] === 'Low', JSON.stringify(r));
ok('write: Change log row has Run Connector, Before, After and Row ID', cl.Run === 'Connector' && cl.Before === '{"Status":"In stock"}' && cl.After === '{"Status":"Low"}' && cl['Row ID'] === 'P-milk' && /assistant connector/.test(cl.Source), JSON.stringify(cl));
ok('write: the lock is held and released', ctx.__locks === 0);
r = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Item: '=IMPORTXML("http://x")' } });
ok('write: text starting with = is stored as text, never a formula', String(H.Pantry.v[1][0]).startsWith("'="), H.Pantry.v[1][0]);
r = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { 'Days left': '9' } });
ok('write: formula columns are refused and left alone', r.error === 'formula columns' && H.Pantry.v[1][4] === '3', JSON.stringify(r));
ok('write: unknown columns are refused', call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Colour: 'red' } }).error === 'unknown columns');
ok('write: the ID itself cannot be changed', /ID/.test(call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { ID: 'P-x' } }).error));
ok('write: a missing ID is not found unless add is sent', call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-eggs', set: { Item: 'Eggs' } }).error === 'not found' && H.Pantry.v.length === 2);
r = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-eggs', set: { Item: 'Eggs', Status: 'Out' }, add: true });
ok('write: add puts a new row with its ID and logs it', r.added && H.Pantry.v[2][0] === 'Eggs' && H.Pantry.v[2][2] === 'P-eggs' && lastLog(H)['Row ID'] === 'P-eggs', JSON.stringify(H.Pantry.v[2]));
const adminBefore = JSON.stringify(H.Admin.v);
r = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Admin', id: 'H-water', set: { Visibility: 'Private' } });
ok('Who sees: a private fact never goes on the shared Household sheet', r.error === 'refused' && JSON.stringify(H.Admin.v) === adminBefore, JSON.stringify(r));
r = call(CONN, { tool: 'write', workbook: 'Private', tab: 'Journal', id: 'J-1', set: { Entry: 'rewritten' } });
ok('Logs only grow: an existing log row is never changed', r.error === 'refused' && P.Journal.v[1][1] === 'A good day', JSON.stringify(r));
ok('Logs only grow: a new log row can be added', call(CONN, { tool: 'write', workbook: 'Private', tab: 'Journal', id: 'J-2', set: { Date: today, Entry: 'Second' }, add: true }).added && P.Journal.v.length === 3);
r = call(CONN, { tool: 'write', workbook: 'System', tab: 'Switches', id: 'Assistant connector', set: { 'On/Off': 'Off' } });
ok('The connector cannot flip its own switch', !r.ok && books.SYS.Switches.v[1][1] === 'On', JSON.stringify(r));
ok('The connector cannot write Keys', call(CONN, { tool: 'write', workbook: 'System', tab: 'Keys', id: 'x', set: { Who: 'me' }, add: true }).error === 'not on the map' && books.SYS.Keys.v.length === (/function tell_\(/.test(src) ? 5 : 4));
// 4. log this
r = call(CONN, { tool: 'log', kind: 'todo', text: 'Book the plumber', now: true });
let a = H.Admin.v[H.Admin.v.length - 1];
ok('log todo: lands on the shared list, logged as Connector', r.ok && a[0] === 'Book the plumber' && a[4] === 'Needs action' && lastLog(H).Run === 'Connector', JSON.stringify(r));
r = call(CONN, { tool: 'log', kind: 'todo', text: "we're out of oat milk" });
a = P.Tasks.v[P.Tasks.v.length - 1];
ok('log todo: a statement is kept as a private Capture for the routine to file', r.ok && r.capture && a[1] === 'Capture' && a[8] === 'Private' && /^assistant connector/.test(a[6]), JSON.stringify(a));
r = call(CONN, { tool: 'log', kind: 'done', id: 'H-paperwork' });
ok('log done: closes it and ripples (Schedule block marked, waiting row unblocked)', r.ok && P.Tasks.v[1][4] === 'Done' && /\(done/.test(P.Schedule.v[1][2]) && H.Admin.v[1][4] === 'Needs action' && H.Admin.v[1][10] === '', JSON.stringify(r));
ok('log: unknown kinds are refused with the list', call(CONN, { tool: 'log', kind: 'meal', text: 'x' }).error === 'unknown kind');
if (/LOG_KINDS_/.test(src)) { // B-094: one call per input, and the table that says which Ripples row each kind carries out
  const unk = call(CONN, { tool: 'log', kind: 'meal', text: 'x' });
  ok('log: the refusal lists every kind, from the one table', JSON.stringify(unk.kinds) === '["todo","done","pantry","groceries"]', JSON.stringify(unk));
  ok('map: logKinds names each kind\'s Ripples row', JSON.stringify(call(CONN, { tool: 'map' }).logKinds) === '{"todo":"RP-05","done":"RP-06","pantry":"RP-04","groceries":"RP-03"}');
  const eggs = H.Pantry.v.findIndex((x) => x[0] === 'Eggs'), pb = H.Pantry.v[eggs][1];
  r = call(CONN, { tool: 'log', kind: 'pantry', item: 'Eggs', to: 'in stock' });
  ok('log pantry: marks the Pantry row by its name, Change log Run Connector with Before and After', r.ok && r.ripple === 'RP-04' && H.Pantry.v[eggs][1] === 'In stock' && lastLog(H).Run === 'Connector' && lastLog(H).Before === pb && lastLog(H).After === 'In stock', JSON.stringify(r) + JSON.stringify(lastLog(H)));
  r = call(CONN, { tool: 'log', kind: 'pantry', item: 'Eggs', to: 'out' });
  ok('log pantry: Out says the reorder is left for the next routine', r.ok && H.Pantry.v[eggs][1] === 'Out' && r.left.length === 1, JSON.stringify(r));
  ok('log pantry: a missing item or a bad status is refused, nothing changed', call(CONN, { tool: 'log', kind: 'pantry', item: 'Caviar', to: 'out' }).error === 'not found' && /item/.test(call(CONN, { tool: 'log', kind: 'pantry', item: 'Eggs', to: 'gone' }).error) && H.Pantry.v[eggs][1] === 'Out');
  const pn = H.Pantry.v.length, lg0 = logCount();
  r = call(CONN, { tool: 'log', kind: 'groceries', items: ['  eggs ', { item: 'Oat milk', quantity: 2 }, 'eggs', ''], source: 'Test order 1' });
  const oat = H.Pantry.v.find((x) => x[0] === 'Oat milk');
  ok('log groceries: a known item goes In stock by name (no second row), a new one gets a row with an ID, duplicates and blanks skipped, one Change log row each', r.ok && r.ripple === 'RP-03' && r.updated.join() === 'Eggs' && r.added.join() === 'Oat milk' && r.skipped.length === 2 && H.Pantry.v[eggs][1] === 'In stock' && H.Pantry.v.length === pn + 1 && oat && oat[1] === 'In stock' && oat[2] === 'P-oat-milk' && logCount() === lg0 + 2 && lastLog(H).Run === 'Connector' && r.left.length === 3, JSON.stringify(r) + JSON.stringify(oat));
  ok('log groceries: no items, or too many, is refused and nothing changes', /items/.test(call(CONN, { tool: 'log', kind: 'groceries' }).error) && /items/.test(call(CONN, { tool: 'log', kind: 'groceries', items: new Array(61).fill('x') }).error) && H.Pantry.v.length === pn + 1);
  books.SYS.Speed = new Sheet('Speed', [['Logged at', 'Device', 'Kind', 'Ms', 'Copy age (s)']]);
  call(CONN, { tool: 'log', kind: 'pantry', item: 'Eggs', to: 'low' }); call(CONN, { tool: 'log', kind: 'pantry', item: 'Caviar', to: 'low' });
  const spd = books.SYS.Speed.v;
  ok('log: each input that lands is timed on Speed (Kind log, the key\'s label); a refused one is not', spd.length === 2 && spd[1][1] === 'ChatGPT' && spd[1][2] === 'log' && Number(spd[1][3]) >= 0, JSON.stringify(spd));
  delete books.SYS.Speed;
  const dr = vm.runInContext('drift_()', ctx);
  ok('drift: a log kind whose Ripples row is missing fails the drift check; one that is there does not', dr.fails.some((f) => /log kind todo: the Ripples tab has no RP-05/.test(f)) && !dr.fails.some((f) => /log kind done/.test(f)), JSON.stringify(dr.fails));
  const keepPkg = ctx.PACKAGE, seenWho = [];
  ctx.PACKAGE = { logKinds: { stamp: { ripple: 'RP-06', run: (b, m) => { seenWho.push(m.who + '/' + m.scope); return b.n ? 'ok stamped ' + b.n : 'refused: no n'; } }, bad: { ripple: 'nope', run: () => 'ok' }, todo: { ripple: 'RP-06', run: () => 'ok hijacked' } } };
  r = call(CONN, { tool: 'log', kind: 'stamp', n: 3 });
  ok('log: a package kind runs in one call with the owner\'s key and names its Ripples row', r.ok && r.ripple === 'RP-06' && r.said === 'ok stamped 3' && /\/all$/.test(seenWho[0]), JSON.stringify(r) + seenWho);
  ok('log: a package kind\'s refusal comes back as an error', call(CONN, { tool: 'log', kind: 'stamp' }).error === 'refused: no n');
  ok('log: a package cannot replace a kit kind or add one without an RP ID', call(CONN, { tool: 'log', kind: 'bad' }).error === 'unknown kind' && !!call(CONN, { tool: 'log', kind: 'todo', text: 'Kit todo still' }).id && JSON.stringify(call(CONN, { tool: 'map' }).logKinds) === '{"todo":"RP-05","done":"RP-06","pantry":"RP-04","groceries":"RP-03","stamp":"RP-06"}');
  ctx.PACKAGE = keepPkg;
}
const HAS_APPEND = /function cAppend_\(/.test(src);
ok('Unknown tools are refused with the tool names', call(CONN, { tool: 'delete' }).tools.join() === (HAS_APPEND ? 'map,read,write,log,append' : 'map,read,write,log'));
ok('After connector calls, the app still logs Run App', (E.write_(E.member_({ parameter: { k: APP } }), { action: 'todo', text: 'Call the vet' }), lastLog(H).Run === 'App'));
ok('A connector key shows on the app\'s Devices list so the owner can switch it off', (E.lifeRead(APP).access || []).some((x) => x.key === 'ChatGPT' && x.scope === 'connector'));

// append: tomten hands out the ID and the time (K-023 step d2, Ragnar's Inbox 'append' moved into the kit), when the engine has it.
if (HAS_APPEND) {
  books.SYS.Releases = new Sheet('Rel', [['Release ID', 'Date', 'What changed', 'Result', 'Landed on'], ['R-009', '2026-12-01', 'Old', '', ''], ['R-010', '2026-12-02', 'Newer', '', '']]);
  books.SYS.Backlog = new Sheet('BL', [['Backlog ID', 'Idea', 'Status', 'Added on'], ['K-004', 'a', 'To build', ''], ['B-007', 'b', 'To build', '']]);
  books.SYS['Backlog archive'] = new Sheet('BA', [['Backlog ID', 'Idea'], ['K-012', 'closed long ago']]);
  books.SYS.Schema.v.push(['t8', 'System', '', 'Releases', 'Log', 'Release ID | Date | What changed | Result | Landed on', ''], ['t9', 'System', '', 'Backlog', 'Record', 'Backlog ID | Idea | Status | Added on', ''], ['t10', 'System', '', 'Runs', 'Log', 'Run ID | Adapter', '']);
  r = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': 'New thing' } });
  const rel = books.SYS.Releases.v[3] || [];
  ok('append: hands out the next ID and stamps the date', r.ok && r.id === 'R-011' && rel[0] === 'R-011' && rel[1] === today && r.at === today, JSON.stringify([r, rel]));
  ok('append: logged with Run Connector, Row ID and After', lastLog(P).Run === 'Connector' && lastLog(P)['Row ID'] === 'R-011' && /New thing/.test(lastLog(P).After), JSON.stringify(lastLog(P)));
  ok('append: the lock is held and released', ctx.__locks === 0);
  ok('append: an ID sent in set is refused (tomten hands it out)', call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'Release ID': 'R-999', 'What changed': 'x' } }).error === 'refused' && books.SYS.Releases.v.length === 4);
  ok('append: a tab that mixes series needs a prefix', call(CONN, { tool: 'append', workbook: 'System', tab: 'Backlog', set: { Idea: 'c' } }).error === 'refused' && books.SYS.Backlog.v.length === 3);
  r = call(CONN, { tool: 'append', workbook: 'System', tab: 'Backlog', prefix: 'K-', set: { Idea: 'c', Status: 'To build' } });
  ok('append: IDs in Backlog archive are never handed out again', r.ok && r.id === 'K-013' && books.SYS.Backlog.v[3][3] === today, JSON.stringify([r, books.SYS.Backlog.v[3]]));
  r = call(CONN, { tool: 'append', workbook: 'System', tab: 'Runs', set: { Adapter: 'Morning' } });
  ok('append: Runs needs its own Run ID', r.error === 'no id' && books.SYS.Runs.v.length === 1, JSON.stringify(r));
  r = call(CONN, { tool: 'append', workbook: 'System', tab: 'Runs', set: { 'Run ID': 'morning-20261205-0651', Adapter: 'Morning' } });
  ok('append: Runs keeps the writer\'s Run ID and stamps Ended', r.ok && r.id === 'morning-20261205-0651' && books.SYS.Runs.v[1][4] !== '', JSON.stringify([r, books.SYS.Runs.v[1]]));
  ok('append: the same Run ID twice is refused', call(CONN, { tool: 'append', workbook: 'System', tab: 'Runs', set: { 'Run ID': 'morning-20261205-0651', Adapter: 'Morning' } }).error === 'refused' && books.SYS.Runs.v.length === 2);
  books.SYS.Runs.v.splice(1); // leave Runs as the upkeep checks below expect it
  { const future = new Date(Date.now() + 60 * 60000).toISOString().slice(0, 16).replace('T', ' ');
    const rr = call(CONN, { tool: 'append', workbook: 'System', tab: 'Runs', set: { 'Run ID': 'evening-x', Adapter: 'Evening', Started: future } });
    ok('append: a time an hour ahead of the clock is replaced with the engine\'s time and says so', rr.ok && books.SYS.Runs.v[1][3] !== future && /ahead of the engine clock/.test(rr.clock || ''), JSON.stringify([rr, books.SYS.Runs.v[1]]));
    books.SYS.Runs.v.splice(1); }
  if (/B-088 guard/.test(src)) { // the same row sent twice is refused, naming the row already there (B-088)
    const long = 'Engine v27: Briefs stamps rows by the zone offset, asked once per clock hour instead of per row';
    const n0 = books.SYS.Releases.v.length, a1 = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': long, Result: 'Live' } });
    const a2 = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': '  ' + long.replace(/ /g, '  ') + ' ', Result: 'live', Date: '2026-12-01' } });
    ok('append: the same row sent twice is refused, naming the row already there (spaces, case and dates ignored)', a1.ok && a2.error === 'duplicate' && a2.id === a1.id && books.SYS.Releases.v.length === n0 + 1, JSON.stringify([a1, a2]));
    const a3 = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': long, Result: 'Waits on A-x' } });
    const a4 = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': 'Old' } });
    ok('append: a row that differs in any column, or has no real text, still goes in', a3.ok && a4.ok && books.SYS.Releases.v.length === n0 + 3, JSON.stringify([a3, a4]));
    books.SYS.Releases.v.splice(n0); // leave Releases as the checks below expect it
  } else console.log('SKIP | Duplicate appends (this engine does not have the guard yet)');
  ok('append: formula columns are refused', call(CONN, { tool: 'append', workbook: 'Household', tab: 'Pantry', set: { Item: 'Rice', 'Days left': '4' } }).error === 'formula columns');
  if (/getRange\(1, 1, Math\.min\(n, 200\) \+ 1/.test(src)) { // Dec 7: a header-row ARRAYFORMULA owns its column (Runs L showed #REF! after a run typed into it)
    H.Pantry.f['1:4'] = '={"Last 4";ARRAYFORMULA(IF(A2:A<>"",1,))}';
    const hf = call(CONN, { tool: 'append', workbook: 'Household', tab: 'Pantry', set: { Item: 'Rice', 'Last 4': '9' } }), hw = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { 'Last 4': '9' } });
    delete H.Pantry.f['1:4'];
    ok('append and write: a column whose header cell is an ARRAYFORMULA is refused as a formula column', hf.error === 'formula columns' && hw.error === 'formula columns' && H.Pantry.v[1][3] === '1234', JSON.stringify([hf, hw]));
  } else console.log('SKIP | Header-row formula columns (this engine checks rows 2 and down only)');
  ok('append: a private fact never goes on the shared Household sheet', call(CONN, { tool: 'append', workbook: 'Household', tab: 'Admin', set: { Item: 'Gift', Visibility: 'Private' } }).error === 'refused');
  ok('append: Keys and Switches are refused', call(CONN, { tool: 'append', workbook: 'System', tab: 'Keys', set: { Who: 'me' } }).error === 'not on the map' && call(CONN, { tool: 'append', workbook: 'System', tab: 'Switches', set: { Switch: 'Assistant connector', 'On/Off': 'On' } }).error === 'refused' && books.SYS.Keys.v.length === (/function tell_\(/.test(src) ? 5 : 4));
  // Logs: Result and Landed on may be filled in later; Landed on only once; nothing else changes.
  r = call(CONN, { tool: 'write', workbook: 'System', tab: 'Releases', id: 'R-011', set: { 'Landed on': today, Result: 'Live' } });
  ok('write on a log: Landed on and Result may be filled in later', r.ok && books.SYS.Releases.v[3][4] === today && books.SYS.Releases.v[3][3] === 'Live', JSON.stringify(r));
  ok('write on a log: Landed on is filled only once', call(CONN, { tool: 'write', workbook: 'System', tab: 'Releases', id: 'R-011', set: { 'Landed on': '2030-01-01' } }).error === 'refused' && books.SYS.Releases.v[3][4] === today);
  ok('write on a log: any other column stays add-only', call(CONN, { tool: 'write', workbook: 'System', tab: 'Releases', id: 'R-011', set: { 'What changed': 'rewritten' } }).error === 'refused' && books.SYS.Releases.v[3][2] === 'New thing');
  // D-098: a Decision's 'Superseded by' is filled in when a later Decision replaces it; the rest of the row stays as written.
  books.SYS.Decisions = new Sheet('Dec', [['Decision ID', 'Date', 'Decision', 'Supersedes', 'Superseded by'], ['D-001', '2026-12-01', 'Old rule', '', '']]);
  books.SYS.Schema.v.push(['t11', 'System', '', 'Decisions', 'Log', 'Decision ID | Date | Decision | Supersedes | Superseded by', '']);
  r = call(CONN, { tool: 'write', workbook: 'System', tab: 'Decisions', id: 'D-001', set: { 'Superseded by': 'D-002' } });
  ok('write on a log: a Decision\'s Superseded by may be filled in later (D-098)', r.ok && books.SYS.Decisions.v[1][4] === 'D-002', JSON.stringify(r));
  ok('write on a log: a Decision\'s own text stays add-only', call(CONN, { tool: 'write', workbook: 'System', tab: 'Decisions', id: 'D-001', set: { Decision: 'rewritten' } }).error === 'refused' && books.SYS.Decisions.v[1][2] === 'Old rule');
  const long = 'x'.repeat(900);
  r = call(CONN, { tool: 'write', workbook: 'System', tab: 'Backlog', id: 'K-004', set: { Idea: long } });
  ok('write: a long After is cut to 300 characters in the Change log, the cell keeps it all', r.ok && books.SYS.Backlog.v[1][1] === long && /\[cut: 900 characters\]/.test(lastLog(P).After) && lastLog(P).After.length < 400, String(lastLog(P).After).length);
}

// read by several IDs with chosen columns (K-023 d2, Ragnar's Inbox 'read'), when the engine has it.
if (/READ_MAX_IDS/.test(src)) {
  r = call(CONN, { tool: 'read', workbook: 'Household', tab: 'Pantry', ids: ['P-milk', 'P-eggs', 'P-none'], cols: ['Item', 'Status', 'Last 4'] });
  ok('read ids: just those rows, just those columns, never Last 4, missing IDs named', r.rows && r.rows.length === 2 && Object.keys(r.rows[0]).join() === 'Item,Status' && r.missing && r.missing.join() === 'P-none', JSON.stringify(r));
  ok('read ids: a comma list works too', call(CONN, { tool: 'read', workbook: 'Household', tab: 'Pantry', ids: 'P-milk, P-eggs' }).rows.length === 2);
  ok('read ids: more than 20 is refused', call(CONN, { tool: 'read', workbook: 'Household', tab: 'Pantry', ids: Array.from({ length: 21 }, (_, i) => 'P-' + i) }).error === 'too many ids');
  if (books.SYS.Backlog) ok('read ids: a cell under 1,500 characters comes back whole', String(call(CONN, { tool: 'read', workbook: 'System', tab: 'Backlog', ids: ['K-004'] }).rows[0].Idea).length === 900);
  if (books.SYS.Backlog) { books.SYS.Backlog.v[1][1] = 'y'.repeat(2000); ok('read ids: a cell over 1,500 characters is cut and says so', /\[cut: 2000 characters\]$/.test(call(CONN, { tool: 'read', workbook: 'System', tab: 'Backlog', ids: ['K-004'] }).rows[0].Idea)); }
}

// The same tools spoken as MCP (ChatGPT developer mode), when the engine has it.
if (/function mcp_\(/.test(src)) {
  const rpc = (k, body) => { const out = E.doPost({ parameter: { api: 'mcp', k: k }, postData: { contents: JSON.stringify(body) } }); return out === '' ? '' : JSON.parse(out); };
  let q = rpc(CONN, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  ok('MCP initialize names tomten and offers tools', q.result && q.result.serverInfo.name === 'tomten' && q.result.capabilities.tools && q.result.protocolVersion === '2025-06-18', JSON.stringify(q));
  ok('MCP notifications get no answer', rpc(CONN, { jsonrpc: '2.0', method: 'notifications/initialized' }) === '');
  q = rpc(CONN, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tl = (q.result && q.result.tools) || [];
  ok('MCP tools/list: every tool; map and read marked read-only, the writers not', tl.map((t) => t.name).join() === (HAS_APPEND ? 'map,read,write,append,log' : 'map,read,write,log') && tl[0].annotations.readOnlyHint === true && tl[1].annotations.readOnlyHint === true && tl.slice(2).every((t) => t.annotations.readOnlyHint === false) && tl.every((t) => t.inputSchema && t.inputSchema.type === 'object'), JSON.stringify(tl.map((t) => [t.name, t.annotations])));
  q = rpc(APP, { jsonrpc: '2.0', id: 3, method: 'tools/list' });
  ok('MCP refuses an app key', q.error && q.error.code === -32001);
  q = rpc(CONN, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'write', arguments: { workbook: 'Household', tab: 'Pantry', id: 'P-eggs', set: { Status: 'In stock' } } } });
  ok('MCP tools/call write goes through the same rules and logs', q.result && !q.result.isError && H.Pantry.v[2][1] === 'In stock' && lastLog(H).Run === 'Connector' && JSON.parse(q.result.content[0].text).ok, JSON.stringify(q));
  q = rpc(CONN, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'write', arguments: { workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { 'Days left': '1' } } } });
  ok('MCP refusals come back as tool errors the assistant can read', q.result && q.result.isError && /never typed over/.test(q.result.content[0].text));
  q = rpc(CONN, { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'delete', arguments: {} } });
  ok('MCP unknown tool is an error', q.error && q.error.code === -32602);
  ok('MCP unknown method is an error', rpc(CONN, { jsonrpc: '2.0', id: 7, method: 'resources/list' }).error.code === -32601);
  books.SYS.Switches.v[1][1] = 'Off';
  const nOff = logCount();
  q = rpc(CONN, { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'log', arguments: { kind: 'todo', text: 'Should not land' } } });
  ok('MCP with the switch off: the call says how to switch it on and writes nothing', q.result && q.result.isError && /Switches/.test(q.result.content[0].text) && logCount() === nOff);
  const g = E.doGet({ parameter: { api: 'mcp', k: CONN } });
  ok('MCP over GET is refused, never the app page', /POST only/.test(String(g)), String(g).slice(0, 60));
  ok('Bad JSON is a parse error', E.doPost({ parameter: { api: 'mcp', k: CONN }, postData: { contents: '{nope' } }).includes('-32700'));
}

// The engine's own hourly upkeep (K-044 step 4), when the engine has it.
if (E.upkeep) {
  const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  P.Tasks.v.push(['Send the forms', 'To-do', 'PK', '', 'Done', '', '', 'A-forms', 'Private', 'You', '']);
  P.Tasks.v.push(['Pay the fee', 'To-do', 'PK', '', 'Skipped', '', '', 'A-fee', 'Private', 'You', '']);
  P.Tasks.v.push(['File the return', 'To-do', 'PK', '', 'Waiting', '', '', 'A-return', 'Private', 'You', 'A-forms A-fee']);
  P.Tasks.v.push(['Open the account', 'To-do', 'PK', '', 'Waiting', '', '', 'A-account', 'Private', 'You', 'A-forms A-open-one']);
  P.Tasks.v.push(['Book the trip', 'To-do', 'PK', '', 'Waiting', '', '', 'A-trip', 'Private', 'You', 'A-no-such-id']);
  P.Tasks.v.push(['Renew the car registration', 'To-do', 'PK', '', 'To do', '', '', 'A-open-one', 'Private', 'You', '']);
  P.Tasks.v.push(['Call the bank about wire', 'To-do', 'PK', '', 'Done', '', '', 'A-bank', 'Private', 'You', '']);
  P.Schedule.v.push([today, '14:00', 'Call the bank about the wire transfer']);
  P['Change log'].v.push([nowStamp, 'Chat', 'Tasks', 'Call the bank about wire', 'Marked Done in chat', 'FYI', 'Chat', 'Needs action', 'Done', 'A-bank']);
  const tasksBefore = JSON.stringify(P.Tasks.v), runsBefore = books.SYS.Runs.v.length;
  ok('Upkeep does nothing while its switch is Off', E.upkeep() === 'off' && JSON.stringify(P.Tasks.v) === tasksBefore && books.SYS.Runs.v.length === runsBefore);
  books.SYS.Switches.v[3][1] = 'On';
  const out = E.upkeep();
  const row = (id) => P.Tasks.v.find((r) => r[7] === id);
  ok('Upkeep unblocks a row when every ID it waits on is finished', row('A-return')[4] === 'Needs action' && row('A-return')[10] === '', String(out) + ' ' + JSON.stringify(row('A-return')));
  ok('Upkeep leaves a row waiting while any of its IDs is open', row('A-account')[4] === 'Waiting' && row('A-account')[10] === 'A-forms A-open-one');
  ok('Upkeep leaves a row waiting on an ID that does not exist', row('A-trip')[4] === 'Waiting' && row('A-trip')[10] === 'A-no-such-id');
  ok('Upkeep marks the plan block for a to-do finished in a chat', /\(done: Call the bank about wire\)/.test(P.Schedule.v[P.Schedule.v.length - 1][2]), P.Schedule.v[P.Schedule.v.length - 1][2]);
  const ul = P['Change log'].v.filter((r) => r[1] === 'Upkeep');
  ok('Upkeep logs each change with Run Upkeep, Before and After', ul.length === 2 && ul.every((r) => r[7] !== '' && r[8] !== '' && /tomten upkeep/.test(r[6])), JSON.stringify(ul));
  const run = books.SYS.Runs.v[books.SYS.Runs.v.length - 1];
  ok('Upkeep adds one Runs row when it changed something', books.SYS.Runs.v.length === runsBefore + 1 && run[1] === 'tomten engine upkeep' && String(run[5]) === '2' && run[8] === 'OK', JSON.stringify(run));
  ok('Upkeep run twice changes nothing more and adds no Runs row', E.upkeep() === 'ok 0' && books.SYS.Runs.v.length === runsBefore + 1 && P['Change log'].v.filter((r) => r[1] === 'Upkeep').length === 2);
  ok('Upkeep releases its lock', ctx.__locks === 0);
  E.installUpkeep(); E.installUpkeep();
  ok('installUpkeep makes exactly one hourly trigger, however often it runs', ctx.ScriptApp.TRIGGERS.join() === 'upkeep');
}

// The Inbox (K-023 d2): changes queued as rows on System > Inbox, applied by the hourly upkeep, when the engine has it.
if (E.upkeep && /function inboxHere_\(/.test(src)) {
  books.SYS.Switches.v[3][1] = 'On';
  const IH = ['Queued at', 'Who', 'Action', 'Workbook', 'Tab', 'Row ID', 'Set', 'Body', 'Add', 'Status', 'Result', 'Applied at'];
  books.SYS.Inbox = new Sheet('Inbox', [IH,
    ['2026-12-05 10:00', 'Claude', 'write', 'Household', 'Pantry', 'P-milk', '{"Status":"Out"}', '', '', '', '', ''],
    ['2026-12-05 10:01', 'Claude', 'append', 'System', 'Releases', '', '{"What changed":"Queued release"}', '', '', '', '', ''],
    ['2026-12-05 10:02', 'Claude', 'read', 'Household', 'Pantry', 'P-milk,P-eggs', '["Item","Status"]', '', '', '', '', ''],
    ['2026-12-05 10:03', 'Claude', 'todo', '', '', '', '', '{"text":"Buy stamps","now":true}', '', '', '', ''],
    ['2026-12-05 10:04', 'Claude', 'write', 'System', 'Keys', 'x', '{"Who":"me"}', '', 'yes', '', '', ''],
    ['2026-12-05 10:05', 'Claude', 'write', 'Household', 'Pantry', 'P-milk', 'not json', '', '', '', '', ''],
    ['2026-12-05 10:06', 'Claude', 'delete', 'Household', 'Pantry', 'P-milk', '', '', '', '', '', ''],
    ['2026-12-05 10:07', 'Claude', 'write', 'Household', 'Pantry', 'P-eggs', '{"Status":"Low"}', '', '', 'Done', 'ok earlier', '2026-12-05 10:08']]);
  if (!books.SYS.Releases) { books.SYS.Releases = new Sheet('Rel', [['Release ID', 'Date', 'What changed', 'Result', 'Landed on'], ['R-001', '2026-12-01', 'Old', '', '']]); books.SYS.Schema.v.push(['t8', 'System', '', 'Releases', 'Log', 'Release ID | Date | What changed | Result | Landed on', '']); }
  const eggsBefore = H.Pantry.v.find((x) => x[2] === 'P-eggs')[1], runsBefore = books.SYS.Runs.v.length;
  const out = E.upkeep();
  const ib = books.SYS.Inbox.v, st = (i) => ib[i][9], res = (i) => String(ib[i][10]);
  ok('Inbox write: applied by ID, Done, with Applied at', st(1) === 'Done' && H.Pantry.v[1][1] === 'Out' && ib[1][11] !== '' && lastLog(H).Run !== '', JSON.stringify([out, ib[1]]));
  ok('Inbox write: Change log says Run Inbox with Before and After', H['Change log'].v.some((r) => r[1] === 'Inbox' && r[9] === 'P-milk' && r[8] === '{"Status":"Out"}' && r[7] !== ''));
  ok('Inbox append: the engine hands out the ID and the Result names it', st(2) === 'Done' && /"id":"R-\d+"/.test(res(2)), res(2));
  ok('Inbox read: Result holds just those rows and columns', st(3) === 'Done' && /"rows":\[\{"Item":[^}]*"Status":"Out"\},\{"Item":"Eggs"/.test(res(3)) && !/Last 4|Days left/.test(res(3)), res(3));
  ok('Inbox todo: lands on the list', st(4) === 'Done' && H.Admin.v.some((r) => r[0] === 'Buy stamps'), res(4));
  ok('Inbox: Keys can never be written', st(5) === 'Refused' && books.SYS.Keys.v.length === (/function tell_\(/.test(src) ? 5 : 4), res(5));
  ok('Inbox: bad JSON and unknown actions are refused and say why', st(6) === 'Refused' && /not JSON/.test(res(6)) && st(7) === 'Refused' && /unknown action/.test(res(7)));
  ok('Inbox: a refusal carries its request', /\[request: write \| System \| Keys \| x \| Set \{"Who":"me"\} \| by Claude\]/.test(res(5)), res(5));
  ok('Inbox: a row already applied is left alone', ib[8][10] === 'ok earlier' && H.Pantry.v.find((x) => x[2] === 'P-eggs')[1] === eggsBefore);
  ok('Inbox: upkeep counts its changes (reads not counted) and logs one Runs row', /^ok 3$/.test(String(out)) && books.SYS.Runs.v.length === runsBefore + 1 && /inbox 4 done, 3 refused/.test(books.SYS.Runs.v[books.SYS.Runs.v.length - 1][10]), String(out) + ' ' + JSON.stringify(books.SYS.Runs.v[books.SYS.Runs.v.length - 1]));
  ok('Inbox: a second upkeep applies nothing twice', E.upkeep() === 'ok 0' && ib.filter((r) => r[9] === 'Done').length === 5);
  ok('Inbox: the connector can never read or write the Inbox itself', (books.SYS.Schema.v.push(['t11', 'System', '', 'Inbox', 'Log', IH.join(' | '), '']), books.SYS.Switches.v[1][1] = 'On', call(CONN, { tool: 'read', workbook: 'System', tab: 'Inbox' }).error === 'not on the map'));
  ok('Inbox: lock released', ctx.__locks === 0);
  if (E.timings) { // K-023 row 2: tick timings (Ragnar's rgTimed_, B-070)
    const runNote = String(books.SYS.Runs.v[books.SYS.Runs.v.length - 1][10]);
    ok('Timings: the upkeep\'s Runs Note says how long it took, step by step', /upkeep took \d+(\.\d)? s \(inbox \d+(\.\d)? s/.test(runNote), runNote);
    ok('Timings: timings() reads back the last tick', /^\d{4}-\d\d-\d\d \d\d:\d\d upkeep took /.test(E.timings()), E.timings());
    const hadF = books.SYS.Friction; books.SYS.Friction = new Sheet('Friction', [['Logged at', 'Kind', 'Surface', 'What happened', 'Feature', 'Minutes lost (est.)', 'Source', 'Backlog ID']]);
    const fast = E.tickDone_('inbox', Date.now() - 500), slow = E.tickDone_('upkeep', Date.now() - 130000), Fv = books.SYS.Friction.v;
    ok('Timings: a tick over 2 minutes logs one Friction Bug row, a quick one none', Fv.length === 2 && Fv[1][1] === 'Bug' && Fv[1][4] === 'upkeep slow' && /upkeep took 13\d(\.\d)? s/.test(Fv[1][3]) && /^inbox took 0\.5 s$/.test(fast), JSON.stringify([fast, slow, Fv.slice(1)]));
    if (hadF) books.SYS.Friction = hadF; else delete books.SYS.Friction;
  } else console.log('SKIP | Tick timings (this engine does not have them yet)');
  if (E.timerToday) { // K-106 part 4: the day's timer time, for the budget line on System
    const tt = E.timerToday(), rd = E.lifeRead(APP);
    ok('Timer time: each upkeep and Inbox run adds to today\'s count against Google\'s 90 minutes', tt.runs >= 2 && tt.limit === 90 && typeof tt.minutes === 'number' && tt.minutes >= 0 && /^\d{4}-\d\d-\d\d$/.test(tt.day), JSON.stringify(tt));
    const before = tt.runs; E.upkeep(); const t2 = E.timerToday();
    ok('Timer time: one more upkeep is one more run, never fewer minutes', t2.runs === before + 1 && t2.minutes >= tt.minutes, JSON.stringify([tt, t2]));
    ok('Timer time: a full-access read carries it for the app', rd.timer && rd.timer.limit === 90 && rd.timer.runs >= 2, JSON.stringify(rd.timer));
  } else console.log('SKIP | Timer time (this engine does not have it yet)');
  if (E.inbox) {
    ok('5-minute Inbox: an empty queue stops at the peek', E.inbox() === 'nothing queued');
    ib.push(['2026-12-05 11:00', 'Claude', 'write', 'Household', 'Pantry', 'P-milk', '{"Status":"Low"}', '', '', '', '', '']);
    ok('5-minute Inbox: a queued row is applied', E.inbox() === 'ok 1 done, 0 refused' && H.Pantry.v[1][1] === 'Low' && ib[ib.length - 1][9] === 'Done' && ctx.__locks === 0);
    if (/INBOX_BUDGET_MS/.test(src)) { // B-070 guard: a tick stops taking new rows past its time budget, never before its first row
      const nB = ib.length;
      ib.push(['now', 'Claude', 'pantry', '', '', '', '', '{"item":"Eggs","to":"out"}', '', '', '', ''], ['now', 'Claude', 'pantry', '', '', '', '', '{"item":"Eggs","to":"low"}', '', '', '', '']);
      vm.runInContext('INBOX_BUDGET_MS = -1', ctx);
      const o1 = E.inbox(), s1 = [ib[nB][9], ib[nB + 1][9]];
      vm.runInContext('INBOX_BUDGET_MS = 150000', ctx);
      const o2 = E.inbox();
      ok('5-minute Inbox: past its time budget a tick applies one row and leaves the rest, in order, for the next tick', /1 done, 0 refused, 1 left for the next tick/.test(o1) && s1[0] === 'Done' && !s1[1] && o2 === 'ok 1 done, 0 refused' && ib[nB + 1][9] === 'Done', o1 + ' / ' + o2 + ' / ' + JSON.stringify(s1));
    } else console.log('SKIP | Inbox time budget (this engine does not have it yet)');
    books.SYS.Switches.v[3][1] = 'Off';
    ib.push(['2026-12-05 11:01', 'Claude', 'write', 'Household', 'Pantry', 'P-milk', '{"Status":"Out"}', '', '', '', '', '']);
    ok('5-minute Inbox: does nothing while Engine upkeep is Off', E.inbox() === 'off' && H.Pantry.v[1][1] === 'Low');
    books.SYS.Switches.v[3][1] = 'On';
    ctx.ScriptApp.TRIGGERS.length = 0; E.installInbox(); E.installInbox();
    ok('installInbox makes exactly one trigger, however often it runs', ctx.ScriptApp.TRIGGERS.join() === 'inbox');
  }
  if (E.inbox && /function clockBug_\(/.test(src)) { // K-023 the swap: what Ragnar's Inbox did that the kit's now does too
    const hadF = books.SYS.Friction; books.SYS.Friction = new Sheet('Friction', [['Logged at', 'Kind', 'Surface', 'What happened', 'Feature', 'Minutes lost (est.)', 'Source', 'Backlog ID']]);
    H.Admin.v.push(['Sign the lease', 'To-do', 'PK', '', 'Needs action', '', '', 'H-lease', 'Household', 'You', ''], ['Move the boxes', 'To-do', 'PK', '', 'Waiting', '', '', 'H-boxes', 'Household', 'You', 'H-lease']);
    P.Schedule.v.push([today, '12:00', 'Sign the lease at the office']);
    const n0 = ib.length;
    ib.push(['2026-12-05 11:02', 'Claude', 'write', 'Household', 'Admin', 'H-lease', '{"Status":"Done"}', '', '', '', '', ''],
      ['2026-12-05 11:03', 'Claude', 'pantry', '', '', '', '', '{"item":"Eggs","to":"low"}', '', '', '', ''],
      ['2026-12-05 11:04', 'Claude', 'read', 'Household', 'Pantry', 'P-milk', '["Status","Nope"]', '', '', '', '', ''],
      ['2099-01-01 00:00', 'Fast clock chat', 'read', 'Household', 'Pantry', 'P-milk', '', '', '', '', '', ''],
      ['2099-01-01 00:01', 'Fast clock chat', 'read', 'Household', 'Pantry', 'P-milk', '', '', '', '', '', '']);
    const out2 = E.inbox(), got = ib.slice(n0), bugs = books.SYS.Friction.v.slice(1).filter((r) => r[1] === 'Bug');
    ok('Inbox write of Status Done: the plan block is marked and the row waiting on it unblocked', got[0][9] === 'Done' && /\(done: Sign the lease\)/.test(P.Schedule.v[P.Schedule.v.length - 1][2]) && H.Admin.v.find((r) => r[7] === 'H-boxes')[4] === 'Needs action', out2 + ' | ' + got[0][10]);
    ok('Inbox runs the app\'s pantry tap by the same Body', got[1][9] === 'Done' && H.Pantry.v.find((x) => x[0] === 'Eggs')[1] === 'Low', got[1][10]);
    ok('Inbox read: an unknown column is refused, named', got[2][9] === 'Refused' && /unknown columns/.test(got[2][10]) && /Nope/.test(got[2][10]), got[2][10]);
    ok('Inbox: rows queued ahead of the clock are applied, and the writer is named in a Bug row (once per 6 hours: the cache here forgets, ragnar-test --kit checks that)', got[3][9] === 'Done' && got[4][9] === 'Done' && bugs.length >= 1 && bugs.every((b) => /Fast clock chat/.test(b[3])), JSON.stringify(bugs));
    if (/\^now\$/.test(src)) { // B-061 guard: Queued at 'now' is stamped by the engine's own clock, never ahead of it
      const n1 = ib.length; ib.push(['now', 'Slow clock run', 'read', 'Household', 'Pantry', 'P-milk', '', '', '', '', '', '']);
      const b0 = books.SYS.Friction.v.length, out3 = E.inbox(), q = ib[n1];
      ok('Inbox: Queued at \'now\' is stamped with the engine clock and applied, with no ahead-of-clock Bug', q[9] === 'Done' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(q[0])) && String(q[0]) === String(q[11]) && books.SYS.Friction.v.length === b0, out3 + ' | ' + JSON.stringify(q));
    } else console.log('SKIP | Inbox Queued at now (this engine does not have it yet)');
    if (hadF) books.SYS.Friction = hadF; else delete books.SYS.Friction;
  } else console.log('SKIP | Inbox parity with Ragnar (this engine does not have it yet)');
}

// K-023 the swap: a personal package's beforeAppend fills only blank columns the tab has, never the ID or over the writer's value.
if (HAS_APPEND && /function pkgBeforeAppend_\(/.test(src)) {
  books.SYS.Releases = new Sheet('Rel', [['Release ID', 'Date', 'What changed', 'Result', 'Landed on'], ['R-001', '2026-12-01', 'Old', '', '']]);
  if (!books.SYS.Schema.v.some((r) => r[3] === 'Releases')) books.SYS.Schema.v.push(['t8', 'System', '', 'Releases', 'Log', 'Release ID | Date | What changed | Result | Landed on', '']);
  ctx.PACKAGE = { beforeAppend: [(wb, tab) => (tab === 'Releases' ? { 'Landed on': '2026-12-06', 'Release ID': 'R-999', Nope: 'x' } : null), () => { throw new Error('beforeAppend broke'); }] };
  const a1 = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': 'y' } });
  const a2 = call(CONN, { tool: 'append', workbook: 'System', tab: 'Releases', set: { 'What changed': 'z', 'Landed on': '2026-01-01' } }), RV = books.SYS.Releases.v;
  ok('package beforeAppend: fills a blank column, never the ID or an unknown column, never over the writer\'s value; a broken one does not stop the append', a1.ok && a1.id === 'R-002' && RV[2][4] === '2026-12-06' && RV[2].length === 5 && a2.ok && RV[3][4] === '2026-01-01', JSON.stringify([a1, a2, RV.slice(2)]));
  delete ctx.PACKAGE;
} else res.push(['SKIP', 'package beforeAppend (this engine has no hook yet)', '']);
// K-023 the swap: a personal package's own connector tools (PK's 'note'): listed by the MCP door, run under the same
// key and switch, a kit tool name is never replaced, and a broken tool is an error, not a crash.
if (/const pkgTools_ = /.test(src)) {
  const rpc = (k, body) => JSON.parse(E.doPost({ parameter: { api: 'mcp', k: k }, postData: { contents: JSON.stringify(body) } }));
  const got = [];
  ctx.PACKAGE = { tools: { echo: { def: { title: 'Echo', description: 'x', inputSchema: { type: 'object', properties: {} } }, run: (b, m) => { got.push(m && m.who); return b.say === 'no' ? 'refused: said no' : 'ok echoed ' + b.say; } },
    write: { def: { title: 'Fake write' }, run: () => 'ok hijacked' }, boom: { def: { title: 'Boom' }, run: () => { throw new Error('tool broke'); } } } };
  const list = rpc(CONN, { jsonrpc: '2.0', id: 1, method: 'tools/list' }).result.tools.map((t) => t.name);
  const e1 = call(CONN, { tool: 'echo', say: 'hi' }), e2 = call(CONN, { tool: 'echo', say: 'no' }), e3 = call(CONN, { tool: 'boom' });
  const mc = rpc(CONN, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { say: 'mcp' } } }).result;
  const w = call(CONN, { tool: 'write', workbook: 'Nope', tab: 'Nope', id: 'x', set: {} });
  ok('package tools: listed by the MCP door after the kit\'s, run through the connector and MCP, refusals are errors, a broken tool is an error, a kit name is never replaced', list.indexOf('echo') !== -1 && list.indexOf('boom') !== -1 && list.filter((n) => n === 'write').length === 1 && e1.ok && e1.result === 'ok echoed hi' && /said no/.test(e2.error || '') && /broke/.test(e3.error || '') && !mc.isError && mc.structuredContent.result === 'ok echoed mcp' && w.result !== 'ok hijacked' && got.length === 3, JSON.stringify([list, e1, e2, e3, mc.structuredContent, w]));
  delete ctx.PACKAGE;
} else res.push(['SKIP', 'package tools (this engine has no hook yet)', '']);
// Row holds (K-022 stage 3): a row someone else lists on System > Live, not yet expired, is theirs until then.
if (/function tell_\(/.test(src)) { // B-095 step 1 (D-050): a device key that may only tell
  const tell = (k, body) => JSON.parse(E.doPost({ parameter: { api: 'tell', k: k }, postData: { contents: JSON.stringify(body) } }));
  const n0 = P.Tasks.v.length;
  const t1 = tell(TELL, { text: 'we are out of dish soap' });
  const row = P.Tasks.v[P.Tasks.v.length - 1];
  ok('tell: a tell key puts the words on the owner\'s private list as a Capture, naming the device, and answers only ok', JSON.stringify(t1) === '{"ok":true}' && P.Tasks.v.length === n0 + 1 && row[0] === 'we are out of dish soap' && row[1] === 'Capture' && row[8] === 'Private' && /tomten device \(PK \(Kitchen mic\)\)/.test(row[6]) && lastLog(P).Run === 'Device', JSON.stringify(t1) + JSON.stringify(row));
  ok('tell: a tell key opens nothing else (app read, app actions, connector)', !E.member_({ parameter: { k: TELL } }) && E.lifeRead(TELL).error === 'denied' && E.doPost({ parameter: { k: TELL }, postData: { contents: '{"action":"todo","text":"x"}' } }) === 'denied' && call(TELL, { tool: 'map' }).error === 'denied');
  ok('tell: other keys cannot use it, and empty or long text is refused with nothing written', tell(APP, { text: 'x' }).error === 'denied' && tell(CONN, { text: 'x' }).error === 'denied' && tell('eeeeeeeeeeeeeeeeeeeeeeee', { text: 'x' }).error === 'denied' && tell(TELL, { text: '  ' }).error === 'empty' && /too long/.test(tell(TELL, { text: 'x'.repeat(501) }).error) && P.Tasks.v.length === n0 + 1);
  if (/function tellPantry_\(/.test(src)) { // B-095 step 3: plain 'out of' / 'low on' words do the Pantry ripple at once
    const pm = H.Pantry.v.find((x) => x[2] === 'P-oat-milk'); if (!pm) H.Pantry.v.push(['Oat milk', 'In stock', 'P-oat-milk', '', '']);
    const st = () => H.Pantry.v.find((x) => x[2] === 'P-oat-milk')[1], was = st(), nT = P.Tasks.v.length, nL = logCount();
    const a = tell(TELL, { text: "We're out of oat milk." });
    ok('tell: "we\'re out of oat milk" marks the Pantry row Out (any case), logs Before/After, adds no to-do and says one sentence', a.ok && a.said === 'Oat milk is marked out on the Pantry.' && st() === 'Out' && P.Tasks.v.length === nT && logCount() === nL + 1, JSON.stringify(a) + ' ' + st());
    const b2 = tell(TELL, { text: 'running low on oat milks' });
    ok('tell: "running low on oat milks" marks it Low (plural and running low understood)', b2.ok && st() === 'Low' && /low/.test(b2.said || ''), JSON.stringify(b2) + ' ' + st());
    const c = tell(TELL, { text: 'out of oat milk and eggs' }), d = tell(TELL, { text: 'we are out of saffron' });
    ok('tell: two items, or an item the Pantry lacks, go on the list as before and touch no Pantry row', JSON.stringify(c) === '{"ok":true}' && JSON.stringify(d) === '{"ok":true}' && st() === 'Low' && P.Tasks.v.length === nT + 2, JSON.stringify([c, d]));
    if (/todoForNow_/.test(src)) { // B-095 step 3b: the app's box (typed or Talk) goes through the same recognizer
      const appM = E.member_({ parameter: { k: APP } }), nA = P.Tasks.v.length, hA = H.Admin.v.length;
      const w1 = E.write_(appM, { action: 'todo', text: 'we are out of oat milk' });
      ok('app box: "we are out of oat milk" marks the Pantry row Out and answers "ok said: <sentence>", adding no to-do', w1 === 'ok said: Oat milk is marked out on the Pantry.' && st() === 'Out' && P.Tasks.v.length === nA && H.Admin.v.length === hA, w1 + ' ' + st());
      const w2 = E.write_(appM, { action: 'todo', text: 'out of oat milk', now: true }), w3 = E.write_(appM, { action: 'todo', text: 'out of saffron' });
      ok('app box: a to-do for today stays a to-do whatever its words, and an item the Pantry lacks is added as before', /^ok /.test(w2) && !/said/.test(w2) && /^ok /.test(w3) && !/said/.test(w3) && P.Tasks.v.length + H.Admin.v.length === nA + hA + 2, w2 + ' | ' + w3);
      if (/one name holding them as whole words/.test(src)) { // long Pantry names match by whole words when only one holds them
        H.Pantry.v.push(['Organic bananas', 'In stock', 'P-ban', '', ''], ['365 oat milk barista', 'In stock', 'P-oat2', '', '']);
        const st2 = (id) => H.Pantry.v.find((x) => x[2] === id)[1], n2 = P.Tasks.v.length + H.Admin.v.length;
        const w4 = E.write_(appM, { action: 'todo', text: "we're out of bananas" }), w5 = E.write_(appM, { action: 'todo', text: 'out of milk barista' }), w6 = E.write_(appM, { action: 'todo', text: 'low on milk' });
        ok('app box: "out of bananas" finds the one Pantry name holding the word (Organic bananas); an exact name still wins; two names holding it go on the list', w4 === 'ok said: Organic bananas is marked out on the Pantry.' && st2('P-ban') === 'Out' && /365 oat milk barista is marked out/.test(w5) && !/said/.test(w6) && P.Tasks.v.length + H.Admin.v.length === n2 + 1, [w4, w5, w6].join(' | '));
        H.Pantry.v = H.Pantry.v.filter((x) => x[2] !== 'P-ban' && x[2] !== 'P-oat2'); P.Tasks.v.length = nA; H.Admin.v.length = hA;
      }
      P.Tasks.v.length = nA; H.Admin.v.length = hA;
    }
    H.Pantry.v.find((x) => x[2] === 'P-oat-milk')[1] = was; P.Tasks.v.length = nT;
  }
}
if (/function heldBy_\(/.test(src)) {
  books.SYS.Switches.v[1][1] = 'On';
  const at = (min) => new Date(Date.now() + min * 60000).toISOString().slice(0, 16).replace('T', ' ');
  const pm = () => H.Pantry.v.find((x) => x[2] === 'P-milk')[1];
  books.SYS.Live = new Sheet('Live', [['Who', 'Link', 'Working on', 'Started', 'Last seen', 'Expires'],
    ['Manual: pantry restock (Dec 6)', '', 'P-milk, the Pantry tab', '', '', at(60)],
    ['Old chat', '', 'P-milk', '', '', at(-60)]]);
  const was = pm(), n1 = logCount();
  let h = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Status: 'Gone' } });
  ok('Row holds: a write to a row someone else holds is refused, naming who and until when', h.error === 'held' && /Manual: pantry restock/.test(h.say) && h.until === at(60) && pm() === was && logCount() === n1, JSON.stringify(h));
  books.SYS.Live.v[1][2] = 'P-milkshake, P-milk-old';
  h = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Status: 'Gone' } });
  ok('Row holds: only the whole ID counts (P-milkshake does not hold P-milk), and an expired holder holds nothing', h.ok && pm() === 'Gone' && was !== 'Gone', JSON.stringify(h));
  books.SYS.Live.v[1][2] = 'P-milk'; books.SYS.Live.v[1][0] = 'Chat: PK (phone)';
  h = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Status: was } });
  ok('Row holds: the holder\'s own writes go through (Who compared without Manual:/Chat: and brackets)', h.ok && pm() === was && was !== 'Gone', JSON.stringify(h));
  if (/b\.as \|\|/.test(src)) { // a staff member names itself with 'as' to write the rows it holds through the door
    books.SYS.Live.v[1][0] = 'Night Shift'; books.SYS.Live.v[1][2] = 'P-milk';
    const h1 = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Status: 'Low' } });
    const h2 = call(CONN, { tool: 'write', workbook: 'Household', tab: 'Pantry', id: 'P-milk', set: { Status: 'Low' }, as: 'Night Shift' });
    ok('Row holds: a door caller that names itself as the holder ("as") writes its own row; without it, it is held', h1.error === 'held' && h2.ok && pm() === 'Low', JSON.stringify([h1, h2]));
    H.Pantry.v.find((x) => x[2] === 'P-milk')[1] = was;
  }
  delete books.SYS.Live;
} else console.log('SKIP | Row holds (this engine does not have them yet)');
const fails = res.filter((x) => x[0] === 'FAIL');
res.forEach((x) => console.log(x.join(' | ')));
console.log((fails.length ? 'CANARY FAIL: ' : 'CANARY OK: ') + (res.length - fails.length) + ' passed, ' + fails.length + ' failed' + (BOUND ? ' (bound mode)' : ''));
process.exit(fails.length ? 1 : 0);
