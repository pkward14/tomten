/* tomten dev board: one view of both stacks (tomten = K- Backlog rows, Ragnar = B- rows), PK's Business and Life
   system to-dos, and Releases. Shared by the Ragnar app (Projects > tomten dev) and the Claude page of the same name,
   so the two can never disagree. It reads rows and stores nothing: every number is worked out from Backlog
   (Status, Release ID, Target, Done on, Added on), Releases (Date, Result, Landed on) and Tasks (Status, Due, Who does it,
   Waiting on). Statuses come from System Lists > Backlog status; check C27 keeps the dates filled.
   Usage: TomtenDev.render(element, { backlog, releases, tasks, health, lists, usage, today: 'YYYY-MM-DD', launch: 'YYYY-MM-DD' }) */
(function () {
  'use strict';
  const CSS = `
.tdv-ev{margin:4px 0 2px}
.tdv-gauges{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tdv-gauge{font:inherit;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:12px 10px;display:flex;flex-direction:column;align-items:center;cursor:pointer}
.tdv-gauge .k{font-size:13px;font-weight:600;color:var(--muted)}
.tdv-gauge svg{width:100%;max-width:150px;margin:4px 0 -6px}
.tdv-gauge b{font-family:var(--serif);font-size:24px;font-variant-numeric:tabular-nums}

.tdv-fold>summary{cursor:pointer;font-weight:600}
.tdv-fold>.tdv-card>h3:first-child{display:none}
.tdv-needs{padding:2px 14px}
.tdv-needs .need .acts{display:flex;gap:8px;margin-top:10px}
.tdv-needs .need{padding:12px 0}
.tdv-fold[open]>summary{margin-bottom:10px}
.tdv-fold .tdv-card{border:0;padding:0;background:none}

.tdv{display:grid;gap:14px}
.tdv-seg{display:flex;gap:6px;flex-wrap:wrap}
.tdv-seg button{font:inherit;font-size:14px;padding:6px 14px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--fg);cursor:pointer;min-height:36px}
.tdv-seg button[aria-pressed=true]{background:var(--fg);color:var(--bg);border-color:var(--fg)}
.tdv-head{font-family:var(--serif);font-weight:600;font-size:clamp(22px,4.4vw,28px);line-height:1.2;letter-spacing:-.01em;margin:0}
.tdv-sub{color:var(--muted);font-size:14px;margin:0}
.tdv-mode{margin:4px 0 8px;padding:6px 10px;border-radius:10px;background:var(--tint)}
.tdv-mode.manual{color:var(--fg);border-left:3px solid var(--accent)}
.tdv-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px}
.tdv-card h3{font-size:13px;color:var(--muted);font-weight:600;margin:0 0 10px}
.tdv-claude summary{cursor:pointer;list-style:none;padding:0;margin:0;min-height:0}.tdv-claude summary::-webkit-details-marker{display:none}.tdv-claude summary h3{display:inline;margin:0}.tdv-claude[open] summary{margin-bottom:10px}.tdv-claude summary::before{content:'▸ ';color:var(--muted)}.tdv-claude[open] summary::before{content:'▾ '}
.tdv-two{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
.tdv-stack h4{font-family:var(--serif);font-weight:600;font-size:22px;margin:0 0 2px;letter-spacing:-.01em}
.tdv-big{font-family:var(--serif);font-weight:600;font-size:40px;line-height:1;font-variant-numeric:tabular-nums}
.tdv-bar{display:flex;height:22px;border-radius:6px;overflow:hidden;margin:12px 0 8px;background:var(--tint)}
.tdv-bar i{display:block;height:100%}
.tdv-key{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px;color:var(--muted)}
.tdv-key span{white-space:nowrap}
.tdv-key b{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.tdv-list{list-style:none;margin:0;padding:0}
.tdv-list li{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)}
.tdv-list li:first-child{border-top:0;padding-top:2px}
.tdv-list .g{flex:1}
.tdv-list .s{display:block;color:var(--muted);font-size:13px;margin-top:2px}
.tdv-n{flex:none;font-family:var(--serif);font-weight:600;font-size:18px;width:1.6em;color:var(--muted);font-variant-numeric:tabular-nums}
.tdv-pill{flex:none;font-size:12px;padding:2px 8px;border-radius:999px;border:1px solid var(--line);color:var(--muted);white-space:nowrap}
.tdv-pill.you{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 45%,transparent)}
.tdv-pill.bad{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 45%,transparent)}
.tdv-late{color:var(--bad);font-weight:600}
.tdv-kpis{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(9em,1fr));margin-bottom:12px}
.tdv-kpi b{display:block;font-family:var(--serif);font-weight:600;font-size:26px;line-height:1.1;font-variant-numeric:tabular-nums}
.tdv-kpi span{font-size:13px;color:var(--muted)}
.tdv-days{display:grid;gap:6px}
.tdv-day{display:grid;grid-template-columns:5.8em minmax(0,1fr) 3.4em;gap:8px;align-items:center;font-size:13px}
.tdv-day .d{color:var(--muted);white-space:nowrap}
.tdv-day .r{text-align:right;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.tdv-pair{display:grid;gap:3px}
.tdv-pair i{display:block;height:9px;border-radius:3px;min-width:2px}
.tdv-tl{display:grid;gap:4px}
.tdv-tlrow{display:grid;grid-template-columns:minmax(0,13em) minmax(0,1fr);gap:10px;align-items:center;font-size:13px}
.tdv-tlrow .t{position:relative;height:16px;background:var(--tint);border-radius:4px}
.tdv-tlrow .t i{position:absolute;top:3px;height:10px;border-radius:3px;min-width:4px}
.tdv-tlrow .t .now,.tdv-tlrow .t .go{position:absolute;top:-2px;bottom:-2px;width:0;border-left:2px solid var(--fg)}
.tdv-tlrow .t .go{border-left:2px dashed var(--accent)}
.tdv details:not(.tdv-fold){border-top:1px solid var(--line);padding:8px 0}
.tdv details:first-of-type{border-top:0}
.tdv summary{cursor:pointer;font-weight:600;padding:4px 0;min-height:32px}
.tdv-ok{color:var(--ok)}
.tdv-dial{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;align-items:center}
.tdv-dial svg{width:120px;height:auto;display:block}
.tdv-eff-line{width:100%;height:auto;display:block;margin-top:12px}
.tdv-eff-t{font-size:10px;fill:var(--muted);font-variant-numeric:tabular-nums}
.tdv-eff-bars{display:grid;gap:10px;margin-top:12px}
.tdv-units-fold{margin-top:12px;font-size:13px}
.tdv-units-fold>summary{cursor:pointer;color:var(--muted);min-height:32px;padding:6px 0}
.tdv-units{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.tdv-units th,.tdv-units td{padding:5px 4px;border-bottom:1px solid var(--line);text-align:right}
.tdv-units th[scope=row],.tdv-units thead th:first-child{text-align:left;font-weight:500}
.tdv-units thead th{color:var(--muted);font-weight:600}
.tdv-eff-say{margin:0 0 8px;font-size:15px}
.tdv-eff-more{margin-top:10px}
.tdv-eff-more>summary{cursor:pointer;color:var(--muted);font-size:13px}
.tdv-eff-bar{font-size:13px}
.tdv-eff-bar .h{display:flex;justify-content:space-between;gap:8px}
.tdv-eff-bar .h b{font-variant-numeric:tabular-nums}
.tdv-eff-bar .t{position:relative;height:10px;background:var(--tint);border-radius:4px;margin-top:4px}
.tdv-eff-bar .t i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;min-width:2px}
.tdv-eff-bar .t u{position:absolute;left:50%;top:-3px;bottom:-3px;border-left:2px solid var(--fg)}
.tdv-dial .v{font-family:var(--serif);font-weight:600;font-size:40px;line-height:1;font-variant-numeric:tabular-nums}
.tdv-dial .t{font-size:13px;color:var(--muted);margin-top:4px}
.tdv-dial .up{color:var(--ok);font-weight:600}.tdv-dial .down{color:var(--bad);font-weight:600}
.tdv-launch-top{display:grid;grid-template-columns:112px minmax(0,1fr);gap:16px;align-items:center}
.tdv-ring{width:112px;height:auto;display:block}
.tdv-ring-n{font-family:var(--serif);font-weight:600;font-size:28px;fill:var(--fg);font-variant-numeric:tabular-nums}
.tdv-launch-l{margin:0;font-size:15px}.tdv-launch-l b{font-variant-numeric:tabular-nums}
.tdv-launch-m{margin:6px 0 4px;font-family:var(--serif);font-size:22px;line-height:1.2}
.tdv-warn{color:var(--warn)}
.tdv-kpis3{grid-template-columns:repeat(3,minmax(0,1fr))}
.tdv-launch .tdv-sub{margin:2px 0 0}
.tdv-burn{width:100%;height:auto;display:block;margin-top:4px}
.tdv-burn-t{font-size:10px;fill:var(--muted);font-variant-numeric:tabular-nums}
@media(max-width:600px){.tdv-tlrow{grid-template-columns:minmax(0,1fr)}.tdv-big{font-size:34px}}
`;
  // Stages, in the order work moves through them. Colours come from the host's tokens.
  const STAGES = [
    ['done', 'Done', 'var(--ok)'],
    ['test', 'Built, untested', 'color-mix(in srgb,var(--ok) 45%,var(--panel))'],
    ['doing', 'Doing', 'var(--warn)'],
    ['wait', 'Waiting', 'var(--accent)'],
    ['next', 'Up next', 'color-mix(in srgb,var(--fg) 30%,var(--panel))'],
    ['later', 'Later', 'color-mix(in srgb,var(--fg) 12%,var(--panel))'],
  ];
  const STATUS = { 'built': 'done', 'done': 'done', 'decided': 'done', 'merged': 'done', 'skipped': 'done', 'shipped': 'done',
    'built (needs test)': 'test', 'in progress': 'doing', 'done (part)': 'doing', 'waiting': 'wait', 'later': 'later',
    'proposed': 'next', 'to build': 'next' };
  const OPEN_TASK = (s) => !/^(done|skipped|handled|parked)$/i.test(String(s || '').trim());
  const DAY = 864e5;

  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'text') n.textContent = v; else if (k === 'style') n.style.cssText = v; else n.setAttribute(k, v); }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
    return n;
  };
  const dateOf = (v) => {
    const s = String(v || '').trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : '';
  };
  const ms = (d) => new Date(d + 'T12:00:00').getTime();
  const addDays = (d, n) => { const x = new Date(ms(d) + n * DAY); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const nice = (d) => d ? new Date(ms(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  const wk = (d) => new Date(ms(d)).toLocaleDateString('en-US', { weekday: 'short' });
  const short = (t, n) => { let s = String(t || '').replace(/^['"]+/, '').split(/:\s/)[0].split(' (')[0]; n = n || 70; return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };

  function model(input) {
    const today = input.today, launch = input.launch || '2027-01-17';
    const relDate = {};
    const releases = (input.releases || []).filter((r) => /^R-\d+/.test(r['Release ID'] || '')).map((r) => {
      const o = { id: r['Release ID'].trim(), date: dateOf(r.Date), what: r['What changed'] || '', result: r.Result || '', landed: dateOf(r['Landed on']), ind: String(r['Indicator it should move'] || '') };
      relDate[o.id] = o.date; return o;
    });
    const bad = [];
    const items = (input.backlog || []).filter((r) => /^[BK]-\d+/.test(r['Backlog ID'] || '')).map((r) => {
      const id = r['Backlog ID'].trim(), status = String(r.Status || '').trim();
      let stage = STATUS[status.toLowerCase()];
      if (!stage) { stage = 'next'; bad.push(id + ' has status "' + status + '"'); }
      // The worker parks a row on PK by starting its Notes with "WAITING ON PK" and leaving Status alone;
      // such a row can't move until he acts, so it belongs in Waiting, never in Claude's Up next (B-047).
      if (stage !== 'done' && /^\s*WAITING ON PK/i.test(String(r.Notes || ''))) stage = 'wait';
      const rels = (String(r['Release ID'] || '').match(/R-\d+/g) || []).map((x) => relDate[x]).filter(Boolean).sort();
      const o = { id, stack: id[0] === 'K' ? 'tomten' : 'Ragnar', idea: r.Idea || '', notes: r.Notes || '', status, stage,
        ver: r.Version || '', start: dateOf(r.Start), target: dateOf(r.Target), done: dateOf(r['Done on']), added: dateOf(r['Added on']),
        lastRel: rels[rels.length - 1] || '' };
      if (stage === 'done' && !o.done) bad.push(id + ' is ' + status + ' with no Done on');
      o.open = stage !== 'done';
      o.late = o.open && stage !== 'later' && o.target && o.target < today;
      o.launch = stage !== 'later'; // D-032: every open row not marked Later is launch work, both stacks
      o.moved = o.done || (stage === 'test' ? o.lastRel : '');
      return o;
    });
    const tasks = (input.tasks || []).filter((t) => /^(A|PK)-/.test(t.ID || '') && /^(business|life system)$/i.test(t.Category || '') && OPEN_TASK(t.Status)).map((t) => {
      const id = t.ID.trim();
      const o = { id, stack: /^A-ragnar/i.test(id) || /^life system$/i.test(t.Category) ? 'Ragnar' : 'tomten', item: t.Item || '', status: t.Status || '',
        next: t['Next step'] || '', due: dateOf(t.Due), who: String(t['Who does it'] || '').trim(), waiting: String(t['Waiting on'] || '') };
      o.you = /^you$/i.test(o.who); o.late = o.due && o.due < today;
      return o;
    });
    // How much a to-do unblocks: Backlog rows still open that name it, plus to-dos waiting on it
    for (const t of tasks) {
      t.unblocks = items.filter((i) => i.open && (i.notes + ' ' + i.idea).includes(t.id)).length + tasks.filter((x) => x.waiting.includes(t.id)).length;
    }
    // A to-do is blocked while its Status says it waits, or its Waiting on names something still open (B-047)
    const openIds = new Set(tasks.map((t) => t.id).concat(items.filter((i) => i.open).map((i) => i.id)));
    for (const t of tasks) {
      t.blocked = /^(waiting|booked)$/i.test(t.status.trim()) || (t.waiting.match(/\b(?:A|PK|H|B|K)-[\w-]+/g) || []).some((w) => openIds.has(w));
    }
    return { today, launch, items, tasks, releases, bad, now: input.now && typeof input.now === 'object' && !input.now.error ? input.now : null };
  }

  function stageBar(list) {
    const n = (k) => list.filter((i) => i.stage === k).length, tot = list.length || 1;
    const bar = el('div', { class: 'tdv-bar', role: 'img', 'aria-label': STAGES.map(([k, l]) => l + ' ' + n(k)).join(', ') },
      STAGES.filter(([k]) => n(k)).map(([k, l, c]) => el('i', { style: 'width:' + (n(k) / tot * 100) + '%;background:' + c, title: l + ': ' + n(k) })));
    const key = el('div', { class: 'tdv-key' }, STAGES.filter(([k]) => n(k)).map(([k, l, c]) => el('span', null, el('b', { style: 'background:' + c }), l + ' ' + n(k))));
    return [bar, key];
  }

  function stackCard(M, stack, list) {
    const done = list.filter((i) => i.stage === 'done').length;
    const pct = list.length ? Math.round(done / list.length * 100) : 0;
    const test = list.filter((i) => i.stage === 'test').length;
    const later = M.items.filter((i) => i.stack === stack && !i.launch).length;
    const line = [test ? test + ' untested' : '', later ? later + ' after launch' : ''].filter(Boolean).join(' · ');
    return el('div', { class: 'tdv-card tdv-stack' },
      el('h4', { text: stack }),
      el('div', { style: 'display:flex;align-items:baseline;gap:10px;margin-top:10px' }, el('span', { class: 'tdv-big', text: pct + '%' }), el('span', { class: 'tdv-sub', text: done + ' of ' + list.length })),
      stageBar(list),
      line ? el('p', { class: 'tdv-sub', style: 'margin-top:8px', text: line }) : null);
  }

  function taskLi(t, i) {
    const sub = [t.due ? (t.late ? 'was due ' : 'due ') + nice(t.due) : '', t.unblocks ? 'unblocks ' + t.unblocks : '', t.stack].filter(Boolean).join(' · ');
    return el('li', null, el('span', { class: 'tdv-n', text: String(i + 1) }),
      el('span', { class: 'g' }, t.item, el('span', { class: 's' + (t.late ? ' tdv-late' : ''), text: sub })),
      el('span', { class: 'tdv-pill you', text: t.status }));
  }

  // One ranked queue across Backlog rows and Claude's to-dos. Late and launch-critical first, then what it unblocks.
  function queue(M, scope) {
    const t = M.today, soon = addDays(t, 3);
    const rank = (x) => (x.late ? 40 : 0) + (x.due && x.due <= soon ? 20 : 0) + (x.unblocks || 0) * 10 + (x.launch ? 10 : 0) + (x.stage === 'doing' ? 6 : x.stage === 'test' ? 4 : 0);
    const rows = M.items.filter((i) => i.open && i.stage !== 'later' && i.stage !== 'wait' && scope(i))
      .map((i) => ({ kind: 'row', id: i.id, title: short(i.idea), due: i.target, late: i.late, launch: i.launch, stage: i.stage, who: i.stage === 'test' ? 'Test' : 'Claude', stack: i.stack, unblocks: 0 }))
      .concat(M.tasks.filter((x) => !x.you && !x.blocked && scope(x)).map((x) => ({ kind: 'todo', id: x.id, title: x.item, due: x.due, late: x.late, launch: x.stack === 'tomten', stage: 'doing', who: x.who || 'Claude', stack: x.stack, unblocks: x.unblocks })));
    return rows.sort((a, b) => rank(b) - rank(a) || String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 8);
  }

  // Launch pace (PK, Dec 5, D-042): how much of the launch list is done, how fast rows close against how fast new ones
  // arrive, and the day the two lines meet. Same numbers as the System Now tab's Launch pace block (T38:U46):
  // the launch list is every row not marked Later (D-032), a 3-day window, archived rows included.
  function launchPace(M, scope) {
    const L = M.items.filter((i) => i.stage !== 'later' && scope(i));
    const first = L.map((i) => i.added || i.done).filter(Boolean).sort()[0] || M.today;
    const addedOn = (i) => i.added || first, doneOn = (i) => i.stage === 'done' ? (i.done || first) : '';
    const days = [];
    for (let d = first; d <= M.today && days.length < 90; d = addDays(d, 1)) {
      days.push({ d, scope: L.filter((i) => addedOn(i) <= d).length, done: L.filter((i) => doneOn(i) && doneOn(i) <= d).length });
    }
    const from = addDays(M.today, -2), n = 3;
    const rate = L.filter((i) => doneOn(i) >= from).length / n, inflow = L.filter((i) => addedOn(i) >= from).length / n;
    const total = L.length, done = L.filter((i) => i.stage === 'done').length, open = total - done;
    const test = L.filter((i) => i.stage === 'test').length;
    const net = rate - inflow;
    const ready = net > 0 ? addDays(M.today, Math.ceil(open / net)) : '';
    const ifStill = rate > 0 ? addDays(M.today, Math.ceil(open / rate)) : '';
    // Close ratio (D-105, B-106): every row closed (Done on) over every row added (Added on) in the last 7 days, Later
    // rows included, the same count as the System Now tab's Close ratio block (T54:U58). Target 1.3.
    const from7 = addDays(M.today, -6), A = M.items.filter(scope);
    let closed7 = A.filter((i) => i.done && i.done >= from7).length, added7 = A.filter((i) => i.added && i.added >= from7).length;
    let ratio = added7 ? closed7 / added7 : null;
    // B-106 (Ragnar · Tester Dec 7): the board counted only Backlog and any Done on, so it read 0.57 where the Now tab
    // read 0.56. When the engine sends Now's own measures (package p80) and the board shows every row, it quotes Now.
    const N = M.now, nr = N ? parseFloat(N['Close ratio (7 days)']) : NaN;
    if (!isNaN(nr) && L.length && scope({ stack: '__all__' })) {
      ratio = nr; const nc = parseInt(N['Closed (last 7 days)'], 10), na = parseInt(N['Added (last 7 days)'], 10);
      if (!isNaN(nc)) closed7 = nc; if (!isNaN(na)) added7 = na;
    }
    return { days, rate, inflow, net, total, done, open, test, ready, ifStill, closed7, added7, ratio, pct: total ? Math.round(done / total * 100) : 0 };
  }

  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); for (const c of kids) if (c != null) n.append(c); return n; };

  function ring(pct, label) {
    const r = 46, c = 2 * Math.PI * r;
    return sv('svg', { viewBox: '0 0 120 120', class: 'tdv-ring', role: 'img', 'aria-label': label },
      sv('circle', { cx: 60, cy: 60, r, fill: 'none', stroke: 'var(--tint)', 'stroke-width': 12 }),
      sv('circle', { cx: 60, cy: 60, r, fill: 'none', stroke: 'var(--ok)', 'stroke-width': 12, 'stroke-linecap': 'round',
        'stroke-dasharray': (c * pct / 100) + ' ' + c, transform: 'rotate(-90 60 60)' }),
      sv('text', { x: 60, y: 60, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'tdv-ring-n' }, pct + '%'));
  }

  // Burn-up: the scope line (everything on the launch list) and the done area under it. Dashed lines carry both at
  // today's pace; where they meet is the ready day. If new work arrives faster than it closes, they never meet.
  function burnup(M, P) {
    const W = 320, H = 150, pl = 4, pr = 4, pt = 14, pb = 22;
    const hist = Math.max(1, P.days.length - 1);
    const ahead = P.ready ? Math.min(21, Math.max(3, Math.round((ms(P.ready) - ms(M.today)) / DAY) + 1)) : Math.max(3, Math.min(7, hist));
    const start = P.days.length ? P.days[0].d : M.today, end = addDays(M.today, ahead);
    const span = Math.max(1, (ms(end) - ms(start)) / DAY);
    const last = P.days[P.days.length - 1] || { scope: P.total, done: P.done };
    const top = Math.max(1, last.scope + P.inflow * ahead, P.total) * 1.06;
    const x = (d) => pl + (ms(d) - ms(start)) / DAY / span * (W - pl - pr);
    const y = (v) => pt + (1 - v / top) * (H - pt - pb);
    const pts = (k) => P.days.map((p) => x(p.d).toFixed(1) + ',' + y(p[k]).toFixed(1)).join(' ');
    const g = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'tdv-burn', role: 'img',
      'aria-label': 'Launch list over time: ' + P.done + ' of ' + P.total + ' rows done; ' + P.rate.toFixed(1) + ' closed and ' + P.inflow.toFixed(1) + ' added a day' + (P.ready ? '; lines meet ' + nice(P.ready) : '; not converging yet') });
    for (const f of [0.5, 1]) g.append(sv('line', { x1: pl, x2: W - pr, y1: y(top / 1.06 * f), y2: y(top / 1.06 * f), stroke: 'var(--line)', 'stroke-width': 1 }));
    if (P.days.length > 1) {
      g.append(sv('polygon', { points: x(start) + ',' + y(0) + ' ' + pts('done') + ' ' + x(M.today) + ',' + y(0), fill: 'var(--ok)', opacity: 0.16 }));
      g.append(sv('polyline', { points: pts('done'), fill: 'none', stroke: 'var(--ok)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      g.append(sv('polyline', { points: pts('scope'), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
    const proj = (v0, per, color) => g.append(sv('line', { x1: x(M.today), y1: y(v0), x2: x(end), y2: y(v0 + per * ahead), stroke: color, 'stroke-width': 2, 'stroke-dasharray': '4 4', opacity: 0.8 }));
    proj(last.scope, P.inflow, 'var(--accent)');
    proj(last.done, P.rate, 'var(--ok)');
    if (P.ready && P.ready <= end) {
      const yr = y(last.done + P.rate * (ms(P.ready) - ms(M.today)) / DAY);
      g.append(sv('circle', { cx: x(P.ready), cy: yr, r: 5, fill: 'var(--ok)', stroke: 'var(--panel)', 'stroke-width': 2 }));
      g.append(sv('text', { x: Math.min(x(P.ready), W - 30), y: yr - 9, 'text-anchor': 'middle', class: 'tdv-burn-t' }, nice(P.ready)));
    }
    g.append(sv('line', { x1: x(M.today), x2: x(M.today), y1: pt - 6, y2: H - pb, stroke: 'var(--fg)', 'stroke-width': 1, opacity: 0.35 }));
    g.append(sv('text', { x: pl, y: H - 6, class: 'tdv-burn-t' }, nice(start)));
    g.append(sv('text', { x: x(M.today), y: H - 6, 'text-anchor': 'middle', class: 'tdv-burn-t' }, 'Today'));
    g.append(sv('text', { x: W - pr, y: H - 6, 'text-anchor': 'end', class: 'tdv-burn-t' }, nice(end)));
    return g;
  }

  function launchCard(M, P) {
    const meets = P.ready ? el('span', null, 'Ready ', nice(P.ready)) : el('span', { class: 'tdv-warn', text: 'Not shrinking yet' });
    const why = P.ready ? 'at the last 3 days\u2019 pace' : (P.ifStill ? nice(P.ifStill) + ' if nothing new is added' : '');
    return el('div', { class: 'tdv-card tdv-launch' },
      el('h3', { text: 'Launch pace' }),
      el('div', { class: 'tdv-launch-top' },
        ring(P.pct, P.pct + ' percent of the launch list done'),
        el('div', null,
          el('p', { class: 'tdv-launch-l' }, el('b', { text: P.done }), ' of ', el('b', { text: P.total }), ' done · ', el('b', { text: P.open }), ' to go'),
          el('p', { class: 'tdv-launch-m' }, meets),
          why ? el('p', { class: 'tdv-sub', text: why }) : null,
          P.test ? el('p', { class: 'tdv-sub', text: P.test + ' only need a test' }) : null,
          P.ratio != null ? el('p', { class: 'tdv-sub' + (P.ratio >= 1.3 ? '' : ' tdv-warn'), text: 'Close ratio ' + P.ratio.toFixed(2) + ' (7 days: ' + P.closed7 + ' closed, ' + P.added7 + ' added; target 1.3)' }) : null)),
      el('div', { class: 'tdv-kpis tdv-kpis3', style: 'margin:14px 0 6px' },
        el('div', { class: 'tdv-kpi' }, el('b', { class: 'tdv-ok', text: P.rate.toFixed(1) }), el('span', { text: 'closed a day' })),
        el('div', { class: 'tdv-kpi' }, el('b', { text: P.inflow.toFixed(1) }), el('span', { text: 'added a day' })),
        el('div', { class: 'tdv-kpi' }, el('b', { class: P.net > 0 ? 'tdv-ok' : 'tdv-warn', text: Math.abs(P.net).toFixed(1) }), el('span', { text: P.net > 0 ? 'shrinking a day' : 'growing a day' }))),
      burnup(M, P),
      el('div', { class: 'tdv-key', style: 'margin-top:6px' },
        el('span', null, el('b', { style: 'background:var(--ok)' }), 'done'),
        el('span', null, el('b', { style: 'background:var(--accent)' }), 'everything on the list'),
        el('span', { text: '- - - at the last 3 days’ pace' })));
  }

  function limbo(M, scope) {
    const out = [];
    for (const i of M.items.filter((x) => x.open && scope(x))) {
      if (i.late) out.push({ t: short(i.idea), s: i.id + ' · target was ' + nice(i.target), p: 'Past target', bad: true, o: 0 });
      else if (i.stage === 'test') out.push({ t: short(i.idea), s: i.id + (i.lastRel ? ' · built ' + nice(i.lastRel) : ''), p: 'Built, untested', o: 2 });
      else if (i.stage === 'doing') out.push({ t: short(i.idea), s: i.id + (i.added ? ' · open since ' + nice(i.added) : ''), p: 'In progress', o: 1 });
    }
    for (const r of M.releases) {
      // A release with 'Landed on' set has landed, whatever its Result text said when it was logged (B-053).
      if (!r.landed && /live once|once pk|not yet|waits on|until pk/i.test(r.result)) out.push({ t: r.id + ' · ' + short(r.what, 80), s: 'Shipped ' + nice(r.date) + ' · ' + short(r.result, 90), p: 'Not landed', o: 1 });
    }
    return out.sort((a, b) => a.o - b.o);
  }

  // Token efficiency dial (K-089, B-055): one number out of 100 against its target. The number is the latest Health row
  // for "I20 Token efficiency" (the Nightly routine copies it from Indicators, which works it out from the Usage tab:
  // 100 when a useful write costs 2K tokens or less). The target comes from the Lists row's Target text, so moving the
  // target is one cell. Nothing here is estimated: no Health row yet means the card says so.
  function dial(input) {
    const rows = (input.health || []).filter((h) => h.Indicator === 'I20 Token efficiency' && h.Value !== '' && !isNaN(Number(h.Value))).sort((a, b) => String(a.Date).localeCompare(String(b.Date)));
    const last = rows[rows.length - 1];
    const list = (input.lists || []).find((r) => r.List === 'Indicator' && r.Value === 'I20 Token efficiency');
    const target = list && String(list.Target || '').match(/\d+/) ? Number(String(list.Target).match(/\d+/)[0]) : 80;
    const v = last ? Math.max(0, Math.min(100, Math.round(Number(last.Value)))) : null;
    const ns = 'http://www.w3.org/2000/svg', s = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const pos = (x, r) => { const a = Math.PI * (1 - x / 100); return [60 + r * Math.cos(a), 64 - r * Math.sin(a)]; };
    const svg = s('svg', { viewBox: '0 0 120 70', role: 'img', 'aria-label': v == null ? 'Token efficiency: no data yet' : 'Token efficiency ' + v + ' of 100, target ' + target });
    svg.append(s('path', { d: 'M12 64 A48 48 0 0 1 108 64', fill: 'none', stroke: 'var(--tint)', 'stroke-width': 10, 'stroke-linecap': 'round' }));
    if (v != null) svg.append(s('path', { d: 'M12 64 A48 48 0 0 1 108 64', fill: 'none', stroke: v >= target ? 'var(--ok)' : 'var(--warn)', 'stroke-width': 10, 'stroke-linecap': 'round', pathLength: 100, 'stroke-dasharray': v + ' 100' }));
    const ti = pos(target, 41), to = pos(target, 55);
    svg.append(s('line', { x1: ti[0], y1: ti[1], x2: to[0], y2: to[1], stroke: 'var(--fg)', 'stroke-width': 2, 'stroke-linecap': 'round' }));
    if (v != null) { const d = pos(v, 48); svg.append(s('circle', { cx: d[0], cy: d[1], r: 4.5, fill: 'var(--accent)' })); }
    const extra = effParts(input, rows, target);
    // B-081 redraw (PK, Dec 5 20:14: 'way too busy and wordy'): one sentence saying whether anything needs him, the
    // dial, and everything else folded behind 'Details'. The bands are D-040's: under 60 once or under 70 three days
    // running and Nightly checks slows Night Shift to every 4 hours on its own; it never needs PK.
    const say = effSay(rows, v, target);
    return el('div', { class: 'tdv-card tdv-eff' }, el('h3', { text: 'Token efficiency' }),
      el('p', { class: 'tdv-eff-say' + (say.warn ? ' tdv-warn' : ''), text: say.text }),
      el('div', { class: 'tdv-dial' }, svg,
        el('div', null, el('div', { class: 'v', text: v == null ? '—' : String(v) }),
          el('div', { class: 't', text: v == null ? 'No score yet' : 'target ' + target + ' · ' + nice(dateOf(last.Date)) }))),
      el('details', { class: 'tdv-eff-more' }, el('summary', { text: 'Details' }),
        extra.cost ? el('p', { class: 'tdv-sub', style: 'margin-top:6px', text: extra.cost }) : null,
        extra.line, extra.key, extra.bars, staffUnits(input.usage)));
  }
  function effSay(rows, v, target) {
    if (v == null) return { text: 'Nothing to do: the first score comes tomorrow.' };
    const last3 = rows.slice(-3).map((r) => Number(r.Value));
    if (v < 60 || (last3.length === 3 && last3.every((x) => x < 70))) return { text: 'Running heavy: Night Shift is slowed to every 4 hours until two days at 70 or more. Nothing for you to do.', warn: true };
    if (v < target) return { text: 'A little heavy, being watched. Nothing for you to do.' };
    return { text: 'Fine. Nothing for you to do.' };
  }

  // B-081 part 4: Claude units by staff member, today and this week, with usage-limit hits in the last 7 days. The
  // engine (v25) adds them up from the Usage tab's Units column and Lists > Staff name; PK's chats are one line.
  // Folded under the card, so the dial stays the headline. Engine older than v25: no usage in the read, nothing drawn.
  function staffUnits(u) {
    if (!u) return null;
    if (u.error) return el('p', { class: 'tdv-sub', style: 'margin-top:10px', text: 'Units by staff member: ' + u.error });
    const rows = u.staff || [], fmt = (x) => (Math.round(Number(x) * 10) / 10).toLocaleString();
    const hits = (u.limits || []).length;
    const sum = 'Units by staff member: ' + fmt(u.today) + ' today, ' + fmt(u.week) + ' this week' + (hits ? ' · ' + hits + (hits === 1 ? ' limit hit' : ' limit hits') + ' in 7 days' : '');
    const tbl = el('table', { class: 'tdv-units' },
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Who' }), el('th', { scope: 'col', text: 'Today' }), el('th', { scope: 'col', text: 'This week' }), el('th', { scope: 'col', text: 'Limit hits (7 days)' }))),
      el('tbody', null, ...rows.map((r) => el('tr', null, el('th', { scope: 'row', text: r.who }), el('td', { text: fmt(r.today) }), el('td', { text: fmt(r.week) }),
        el('td', { class: r.limits ? 'tdv-warn' : '', text: r.limits ? String(r.limits) : '—' })))));
    return el('details', { class: 'tdv-units-fold' }, el('summary', { text: sum }),
      rows.length ? tbl : el('p', { class: 'tdv-sub', text: 'No Usage rows this week yet.' }),
      el('p', { class: 'tdv-sub', style: 'margin-top:6px', text: 'Thousand tokens read, weighted by model (Opus-class 5, Sonnet 1, Haiku 1/3). Week from ' + nice(u.weekFrom) + '; as of ' + String(u.asOf || '').slice(11) + '.' + (hits ? ' Last limit hit ' + u.limits[hits - 1] + '.' : '') }));
  }

  // B-081 parts 2 and 3 (PK yes, Dec 5): the score day by day against its target and the efficiency throttle lines
  // (D-040: Nightly turns the throttle on under 70 three days running, or under 60 once), a dot under each day a
  // release aimed at I20 went out, and the score's two halves as bars: reading per useful change (I19, thousand
  // tokens) and read overhead (I27). All from Health rows the Nightly routine copies; nothing is estimated here, and
  // a half with no Health row yet says so instead of drawing a guess.
  function effParts(input, rows, target) {
    const num = (ind) => (input.health || []).filter((h) => h.Indicator && String(h.Indicator).indexOf(ind + ' ') === 0 && h.Value !== '' && !isNaN(Number(h.Value)))
      .map((h) => ({ d: dateOf(h.Date), v: Number(h.Value) })).filter((h) => h.d).sort((a, b) => a.d.localeCompare(b.d));
    const tgt = (ind, dflt) => { const l = (input.lists || []).find((r) => r.List === 'Indicator' && String(r.Value || '').indexOf(ind + ' ') === 0); const m = l && String(l.Target || '').match(/\d+(\.\d+)?/); return m ? Number(m[0]) : dflt; };
    const i19 = num('I19'), i27 = num('I27');
    const out = {};
    const l19 = i19[i19.length - 1];
    if (l19) out.cost = 'A useful change costs about ' + (Math.round(l19.v * 10) / 10) + ' thousand tokens to read (' + nice(l19.d) + ').';
    const pts = rows.map((h) => ({ d: dateOf(h.Date), v: Math.max(0, Math.min(100, Number(h.Value))) })).filter((p) => p.d);
    if (pts.length) {
      const W = 320, H = 120, pl = 26, pr = 6, pt = 8, pb = 18, lo = 40;
      const first = pts[0].d, lastD = pts[pts.length - 1].d, span = Math.max(1, (ms(lastD) - ms(first)) / DAY);
      const x = (d) => pts.length === 1 ? (pl + W - pr) / 2 : pl + (ms(d) - ms(first)) / DAY / span * (W - pl - pr);
      const y = (v) => pt + (1 - (Math.max(lo, v) - lo) / (100 - lo)) * (H - pt - pb);
      const g = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'tdv-eff-line', role: 'img',
        'aria-label': 'Token efficiency by day: ' + pts.map((p) => nice(p.d) + ' ' + Math.round(p.v)).join(', ') + '; target ' + target + ', throttle lines 70 and 60' });
      for (const [v, col, dash, lab] of [[target, 'var(--ok)', '', 'target ' + target], [70, 'var(--warn)', '4 4', '70'], [60, 'var(--bad)', '4 4', '60']]) {
        g.append(sv('line', { x1: pl, x2: W - pr, y1: y(v), y2: y(v), stroke: col, 'stroke-width': 1.5, 'stroke-dasharray': dash, opacity: 0.8 }));
        g.append(sv('text', { x: pl - 4, y: y(v) + 3, 'text-anchor': 'end', class: 'tdv-eff-t' }, String(v)));
      }
      if (pts.length > 1) g.append(sv('polyline', { points: pts.map((p) => x(p.d).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      for (const p of pts) g.append(sv('circle', { cx: x(p.d), cy: y(p.v), r: 3.5, fill: 'var(--accent)' }));
      for (const r of (input._effRel || [])) if (r.date >= first && r.date <= lastD) g.append(sv('circle', { cx: x(r.date), cy: H - pb + 6, r: 3, fill: 'var(--fg)' }));
      g.append(sv('text', { x: pl, y: H - 2, class: 'tdv-eff-t' }, nice(first)));
      if (pts.length > 1) g.append(sv('text', { x: W - pr, y: H - 2, 'text-anchor': 'end', class: 'tdv-eff-t' }, nice(lastD)));
      out.line = g;
      out.key = el('div', { class: 'tdv-key', style: 'margin-top:4px' },
        el('span', null, el('b', { style: 'background:var(--accent)' }), 'score'),
        el('span', null, el('b', { style: 'background:var(--ok)' }), 'target'),
        el('span', null, el('b', { style: 'background:var(--warn)' }), 'throttle under 70 for 3 days, or 60 once'),
        (input._effRel || []).length ? el('span', null, el('b', { style: 'background:var(--fg);border-radius:50%' }), 'a release aimed at it') : null,
        pts.length < 7 ? el('span', { text: pts.length + (pts.length === 1 ? ' day' : ' days') + ' of data so far; one point a night' }) : null);
    }
    const bar = (label, pts, goal) => {
      const last = pts[pts.length - 1];
      if (!last) return el('div', { class: 'tdv-eff-bar' }, el('div', { class: 'h' }, el('span', { text: label }), el('span', { class: 'tdv-sub', text: 'no data yet' })));
      const w = Math.max(1, Math.min(100, last.v / (goal * 2) * 100)), over = last.v > goal;
      return el('div', { class: 'tdv-eff-bar' },
        el('div', { class: 'h' }, el('span', { text: label }), el('b', { class: over ? 'tdv-warn' : 'tdv-ok', text: (Math.round(last.v * 10) / 10) + ' (aim ' + goal + ' or less)' })),
        el('div', { class: 't', role: 'img', 'aria-label': label + ': ' + last.v + ', aim ' + goal + ' or less' }, el('i', { style: 'width:' + w + '%;background:' + (over ? 'var(--warn)' : 'var(--ok)') }), el('u')));
    };
    out.bars = el('div', { class: 'tdv-eff-bars' }, bar('Reading per useful change (I19, thousand tokens)', i19, tgt('I19', 2)), bar('Read overhead (I27)', i27, tgt('I27', 4)));
    return out;
  }

  // B-056: Manual (PK live in a chat; scheduled tasks wait) or Automatic, from Switches 'Manual mode' and unexpired Live rows 'Manual: ...'
  function modeLine(input) {
    const sw = (input.switches || []).find((r) => /^manual mode$/i.test(String(r.Switch || '').trim()));
    if (!sw) return null;
    const when = (x) => { const t = String(x || '').trim(); let d = /^\d{4}-\d{2}-\d{2}/.test(t) ? new Date(t.replace(' ', 'T')) : new Date(t); return isNaN(d) ? null : d; };
    const now = new Date();
    const live = (input.live || []).filter((r) => /^manual:/i.test(String(r.Who || '').trim())).map((r) => when(r.Expires)).filter((d) => d && d > now).sort((a, b) => b - a);
    const on = /^on$/i.test(String(sw['On/Off'] || '').trim()) && live.length > 0;
    const until = on ? live[0].toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    return el('p', { class: 'tdv-sub tdv-mode ' + (on ? 'manual' : 'auto'), text: on ? 'Manual until ' + until + ': you\u2019re working live, scheduled tasks are waiting.' : 'Automatic: scheduled tasks are running the backlog.' });
  }

  function timeline(M, list) {
    const dated = list.filter((i) => i.target).sort((a, b) => a.target.localeCompare(b.target));
    if (!dated.length) return el('p', { class: 'tdv-sub', text: 'No targets set.' });
    const lo = [M.today, ...dated.map((i) => i.start || i.target)].sort()[0], hi = [M.launch, ...dated.map((i) => i.target)].sort().pop();
    const span = Math.max(DAY, ms(hi) - ms(lo)), x = (d) => (ms(d) - ms(lo)) / span * 100;
    const col = Object.fromEntries(STAGES.map(([k, , c]) => [k, c]));
    return el('div', { class: 'tdv-tl' },
      
      dated.map((i) => { const s = i.start || i.target, l = x(s), w = Math.max(x(i.target) - l, 1.2);
        return el('div', { class: 'tdv-tlrow', title: i.status },
          el('span', { class: i.late ? 'tdv-late' : '', text: i.id + ' ' + short(i.idea, 40) }),
          el('span', { class: 't' }, el('i', { style: 'left:' + l + '%;width:' + w + '%;background:' + col[i.stage] }), el('b', { class: 'now', style: 'left:' + x(M.today) + '%' }), el('b', { class: 'go', style: 'left:' + x(M.launch) + '%' }))); }));
  }

  // which stack a to-do belongs to, for the Both / tomten / Ragnar switch
  const stackOf = (r) => /^life system$/i.test(String(r.Category || '').trim()) || /^A-ragnar/i.test(r.ID || '') ? 'Ragnar' : /^business$/i.test(String(r.Category || '').trim()) ? 'tomten' : '';

  function render(root, input) {
    if (!root) return;
    if (!document.getElementById('tdv-css')) document.head.append(el('style', { id: 'tdv-css', text: CSS }));
    const M = model(input);
    let view = store.get('tdv.view') || 'all';
    const openF = new Set();
    const draw = () => {
      const scope = (x) => view === 'all' || x.stack === view;
      const tom = M.items.filter((i) => i.stack === 'tomten' && i.launch), rag = M.items.filter((i) => i.stack === 'Ragnar');
      const taps = M.tasks.filter((t) => t.you && scope(t)).sort((a, b) => (b.late - a.late) || (b.unblocks - a.unblocks) || String(a.due || '9').localeCompare(String(b.due || '9')));
      const tomDone = tom.filter((i) => i.stage === 'done').length, tomOpen = tom.length - tomDone;
      const late = M.items.filter((i) => i.late && scope(i)).length;
      const Q = queue(M, scope), P = launchPace(M, scope), L = limbo(M, scope);
      const seg = el('div', { class: 'tdv-seg', role: 'group', 'aria-label': 'Stack' }, [['all', 'Both'], ['tomten', 'tomten'], ['Ragnar', 'Ragnar']].map(([k, l]) => {
        const b = el('button', { type: 'button', 'aria-pressed': String(view === k), text: l });
        b.addEventListener('click', () => { view = k; store.set('tdv.view', k); draw(); }); return b; }));
      const stages = el('div', { class: 'tdv-card' }, el('h3', { text: 'All' }),
        STAGES.map(([k, l]) => { const rows = M.items.filter((i) => i.stage === k && scope(i)); if (!rows.length) return null;
          return el('details', k === 'wait' ? { open: '' } : null, el('summary', { text: l + ' (' + rows.length + ')' }),
            el('ul', { class: 'tdv-list' }, rows.map((i) => el('li', null, el('span', { class: 'g' }, short(i.idea, 110), el('span', { class: 's', text: [i.id, i.target ? nice(i.target) : ''].filter(Boolean).join(' · ') })))))); }));
      const health = M.bad.length
        ? el('p', { class: 'tdv-sub', text: 'To tidy: ' + M.bad.slice(0, 6).join('; ') + (M.bad.length > 6 ? '; +' + (M.bad.length - 6) : '') })
        : null;
      // D-057, D-058: answer first (does anything need PK), one grey evidence line, the two gauges (speedometer: pace;
      // rev counter: token efficiency), then what needs him. Everything else is one tap down, folded.
      const mine = input.next && input.row ? input.next.filter((x) => /^you$/i.test(String(x.r['Who does it'] || '').trim()) && (view === 'all' || stackOf(x.r) === view)) : null;
      const nYou = mine ? mine.length : taps.filter((t) => !t.blocked).length;
      const mode = modeLine(input);
      const evidence = [P.pct + '% of the launch list done', P.ready ? 'ready ' + nice(P.ready) : 'not shrinking yet', late ? late + ' past target' : '', mode ? (/manual/.test(mode.className) ? 'Manual until ' + (mode.textContent.match(/until ([^:]+)/) || [, ''])[1] : 'Automatic') : '', input.checked ? 'checked ' + String(input.checked.textContent || input.checked).replace(/^\s*·\s*/, '').trim() : ''].filter(Boolean).join(' · ');
      const effRows = (input.health || []).filter((h) => h.Indicator === 'I20 Token efficiency' && h.Value !== '' && !isNaN(Number(h.Value))).sort((x, y) => String(x.Date).localeCompare(String(y.Date)));
      // B-092: yesterday's open-to-data median and 90th percentile (the engine's daily Health rows), beside pace
      const spLast = (ind) => { const r = (input.health || []).filter((h) => h.Indicator === ind && h.Value !== '' && !isNaN(Number(h.Value))).sort((x, y) => String(x.Date).localeCompare(String(y.Date))); return r.length ? Number(r[r.length - 1].Value) : null; };
      const spO = spLast('Speed: open (ms)'), spP = spLast('Speed: open p90 (ms)'), sec = (ms) => (Math.round(ms / 100) / 10) + ' s';
      const spTxt = spO == null ? '' : ' · opens in ' + sec(spO) + (spP != null ? ' (slowest tenth ' + sec(spP) + ')' : '');
      const effV = effRows.length ? Math.round(Number(effRows[effRows.length - 1].Value)) : null;
      const effL = (input.lists || []).find((r) => r.List === 'Indicator' && r.Value === 'I20 Token efficiency');
      const effT = effL && String(effL.Target || '').match(/\d+/) ? Number(String(effL.Target).match(/\d+/)[0]) : 80;
      const r1 = (x) => String(Math.round(x * 10) / 10).replace(/\.0$/, '');
      const fold = (id, title, ...kids) => { const dd = el('details', { class: 'card fold tdv-fold', id: 'tdv-f-' + id }, el('summary', { text: title }), ...kids);
        if (openF.has(id)) dd.open = true; dd.addEventListener('toggle', () => { dd.open ? openF.add(id) : openF.delete(id); }); return dd; };
      const jump = (id) => { const dd = root.querySelector('#tdv-f-' + id); if (dd) { dd.open = true; openF.add(id); dd.scrollIntoView({ block: 'nearest' }); } };
      const gauge = (label, v, max, mark, big, sub, good, to) => {
        const pt = (x, r) => { const an = Math.PI * (1 - Math.max(0, Math.min(1, x / max))); return [60 + r * Math.cos(an), 62 - r * Math.sin(an)]; };
        const g = sv('svg', { viewBox: '0 0 120 68', role: 'img', 'aria-label': label + ': ' + big + '. ' + sub });
        g.append(sv('path', { d: 'M12 62 A48 48 0 0 1 108 62', fill: 'none', stroke: 'var(--tint)', 'stroke-width': 9, 'stroke-linecap': 'round' }));
        if (v != null) g.append(sv('path', { d: 'M12 62 A48 48 0 0 1 108 62', fill: 'none', stroke: good ? 'var(--fg)' : 'var(--warn)', 'stroke-width': 9, 'stroke-linecap': 'round', pathLength: 100, 'stroke-dasharray': Math.round(Math.max(0, Math.min(1, v / max)) * 100) + ' 100' }));
        if (mark != null) { const i = pt(mark, 40), o = pt(mark, 56); g.append(sv('line', { x1: i[0], y1: i[1], x2: o[0], y2: o[1], stroke: 'var(--accent)', 'stroke-width': 2.5, 'stroke-linecap': 'round' })); }
        const btn = el('button', { class: 'tdv-gauge', type: 'button' }, el('span', { class: 'k', text: label }), g, el('b', { text: big }), el('span', { class: 'tdv-sub', text: sub }));
        btn.addEventListener('click', () => jump(to)); return btn; };
      const gauges = el('div', { class: 'tdv-gauges' },
        gauge('Pace', P.rate, Math.max(P.rate, P.inflow, 1) * 1.25, P.inflow, r1(P.rate) + ' a day', P.net > 0 ? r1(P.inflow) + ' added a day' : r1(P.inflow) + ' added a day: not gaining', P.net > 0, 'pace'),
        gauge('Efficiency', effV, 100, effT, effV == null ? '—' : String(effV), 'target ' + effT, effV == null || effV >= effT, 'eff'));
      const needs = mine
        ? (mine.length ? el('ul', { class: 'list card tdv-needs' }, mine.slice(0, 6).map((x) => input.need ? input.need(x.r) : input.row(x))) : null)
        : (nYou ? el('div', { class: 'tdv-card' }, el('ul', { class: 'tdv-list' }, taps.filter((t) => !t.blocked).slice(0, 6).map(taskLi))) : null);
      root.replaceChildren(el('div', { class: 'tdv' },
        el('p', { class: 'tdv-head', text: nYou ? nYou + (nYou === 1 ? ' thing needs you.' : ' things need you.') : 'Nothing needs you.' }),
        el('p', { class: 'tdv-sub tdv-ev', text: evidence + spTxt }),
        gauges,
        needs,
        fold('pace', 'Launch pace', launchCard(M, P)),
        fold('eff', 'Token efficiency', dial(Object.assign({}, input, { _effRel: M.releases.filter((r) => /\bI20\b/.test(r.ind) && r.date) }))),
        fold('claude', 'Claude is on · ' + Q.length, el('ul', { class: 'tdv-list' }, Q.map((q, i) => el('li', null, el('span', { class: 'tdv-n', text: String(i + 1) }),
          el('span', { class: 'g' }, q.title, el('span', { class: 's' + (q.late ? ' tdv-late' : ''), text: [q.id, q.due ? (q.late ? 'was due ' : 'due ') + nice(q.due) : '', q.unblocks ? 'unblocks ' + q.unblocks : '', view === 'all' ? q.stack : ''].filter(Boolean).join(' · ') })),
          el('span', { class: 'tdv-pill' + (q.late ? ' bad' : ''), text: q.who }))))),
        fold('flight', 'In flight · ' + L.length, L.length ? el('ul', { class: 'tdv-list' }, L.slice(0, 20).map((x) => el('li', null, el('span', { class: 'g' }, x.t, el('span', { class: 's', text: x.s })), el('span', { class: 'tdv-pill' + (x.bad ? ' bad' : ''), text: x.p })))) : el('p', { class: 'tdv-sub', text: 'Nothing.' })),
        fold('stacks', 'Stacks and timeline', seg, el('div', { class: 'tdv-two' }, view !== 'Ragnar' ? stackCard(M, 'tomten', tom) : null, view !== 'tomten' ? stackCard(M, 'Ragnar', rag) : null),
          view !== 'Ragnar' ? el('div', null, el('h3', { text: 'Timeline' }), timeline(M, tom.filter((i) => i.open))) : null),
        fold('all', 'Every row', ...stages.childNodes.length ? [...stages.childNodes].slice(1) : [], health)));
    };
    draw();
  }

  // B-096 (blank slate): the two numbers the home view says in words, from the same model the board draws.
  function glance(input) {
    const M = model(input), P = launchPace(M, () => true);
    const effRows = (input.health || []).filter((h) => h.Indicator === 'I20 Token efficiency' && h.Value !== '' && !isNaN(Number(h.Value))).sort((x, y) => String(x.Date).localeCompare(String(y.Date)));
    const effL = (input.lists || []).find((r) => r.List === 'Indicator' && r.Value === 'I20 Token efficiency');
    const effT = effL && String(effL.Target || '').match(/\d+/) ? Number(String(effL.Target).match(/\d+/)[0]) : 80;
    return { rate: P.rate, inflow: P.inflow, net: P.net, pct: P.pct, open: P.open, ready: P.ready, eff: effRows.length ? Math.round(Number(effRows[effRows.length - 1].Value)) : null, effT };
  }
  window.TomtenDev = { render, model, glance };
})();
