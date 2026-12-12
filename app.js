/* tomten app: one screen per room, all read from PK's record sheets through his Apps Script web app. */
(() => {
  'use strict';
  const POLL_MS = 15 * 1000; // B-091 step 1d (Dec 6): a quiet read every 15 s while the app is open; the screen redraws only when the data changed
  const BUILD = '123'; // bump with version.txt on every release
  // Hosted mode: the owner's own engine serves this page (Apps Script HtmlService) and injects
  // window.LIFE_HOSTED = { key, kit }. Data then goes through google.script.run, there is no version
  // check (the page only changes when the owner says "update tomten"), and nothing loads from anyone else's site.
  const HOSTED = !!(window.LIFE_HOSTED && window.google && google.script && google.script.run);
  const rpc = (fn, ...args) => new Promise((res, rej) => google.script.run
    .withSuccessHandler(res)
    .withFailureHandler((e) => rej(e instanceof Error ? e : new Error(String((e && e.message) || e))))[fn](...args));
  // New release published? Reload onto it (a fresh URL skips any cached copy).
  // Build 113 (PK Dec 7 06:58: every screen needs 'an indication the app is up to date'): the line under the ask box says
  // which build is running and whether it is the newest one published: Up to date, Updating, Update ready (tap), or Can't check.
  let appStateWant = '';
  const appState = (text, to) => { const n = document.getElementById('app-state'); if (!n) return; n.textContent = text; appStateWant = to || ''; n.classList.toggle('act', !!to); };
  const loadBuild = (v) => location.replace(location.pathname + '?v=' + v + location.hash);
  const checkVersion = () => HOSTED ? (appState('Build ' + BUILD), Promise.resolve()) : fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('no version'); return r.text(); })
    .then((v) => { v = v.trim(); if (!v || v === BUILD) { appState('Up to date · build ' + BUILD); return; }
      if (!sessionStorage.getItem('life.reloaded.' + v)) { appState('Updating to build ' + v + '…'); try { sessionStorage.setItem('life.reloaded.' + v, '1'); } catch (_) {} loadBuild(v); }
      else appState('Update ready: tap to load build ' + v + ' (this is ' + BUILD + ')', v); })
    .catch(() => { appState('Can’t check for updates · build ' + BUILD); });
  const $ = (id) => document.getElementById(id);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} },
    del: (k) => { try { localStorage.removeItem(k); } catch (_) {} }
  };

  // ---------- connection ----------
  const hash = new URLSearchParams(location.hash.slice(1));
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  let installHint = false;
  if (hash.get('u') && hash.get('k')) {
    store.set('life.url', hash.get('u')); store.set('life.key', hash.get('k')); store.del('life.passkey');
    // In a browser tab, keep the setup link in the address bar so "Add to Home Screen" / "Add to Dock"
    // saves an icon that opens already connected (installed apps keep their own storage). Installed: tidy it away.
    if (standalone) history.replaceState(null, '', location.pathname + location.search); else installHint = true;
  }
  hash.forEach((v, k) => { if (/^f\.[A-Z]{1,4}$/.test(k) && v) store.set('life.feed.' + k.slice(2), v); });
  if (hash.get('h')) store.set('life.hkey', hash.get('h')); // B-1537: Ragnar device key for Home blocks
  const conn = () => HOSTED ? { url: 'hosted', key: window.LIFE_HOSTED.key || '' } : { url: store.get('life.url'), key: store.get('life.key') };
  // The Coach (at coach/) shares this origin: keep its Sync URL pointed at the same backend.
  const linkCoach = () => {
    const c = conn(); if (HOSTED || !c.url || !c.key) return;
    try {
      const s = JSON.parse(store.get('coachSettings') || '{}');
      const want = c.url + '?k=' + encodeURIComponent(c.key);
      if (s.syncUrl !== want) { s.syncUrl = want; store.set('coachSettings', JSON.stringify(s)); }
    } catch (_) {}
  };
  linkCoach();

  // ---------- helpers ----------
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids) if (k != null) n.append(k);
    return n;
  };
  const fill = (id, nodes, empty) => { const box = $(id); if (!box) return; nodes = nodes.filter(Boolean); box.replaceChildren(...(nodes.length ? nodes : [el('li', { class: 'empty', text: empty || 'Nothing here.' })])); };
  const put = (id, ...kids) => { const box = $(id); if (box) box.replaceChildren(...kids.filter((k) => k != null && k !== false)); };
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const nice = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return s || ''; return new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
  const mins = (x) => { const m = String(x || '').match(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/); if (!m) return null; let h = +m[1]; const ap = (m[3] || '').toUpperCase(); if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0; return h * 60 + +m[2]; };
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return Number.isFinite(n) ? n : null; };
  const money = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const safeUrl = (u) => /^https?:\/\//.test(u || '') ? u : null;
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  // Detail on demand: a row shows its title; tap it to read the next step. What's open stays open across refreshes.
  const opened = new Set();
  const disclose = (key, label, body, cls) => {
    const open = opened.has(key);
    const b = el('button', { class: 'disclose' + (cls ? ' ' + cls : ''), type: 'button', 'aria-expanded': String(open) }, ...[].concat(label));
    body.hidden = !open;
    b.addEventListener('click', () => { const o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(o)); body.hidden = !o; if (o) opened.add(key); else opened.delete(key); });
    return [b, body];
  };
  // the chevron rides on the last word so it never wraps onto a line of its own
  const chev = (t) => { const m = String(t).match(/^(.*\s)?(\S+)$/); return m ? [m[1] || '', el('span', { class: 'nw' }, m[2], el('i', { class: 'chev', 'aria-hidden': 'true' }))] : [t]; };
  const titled = (key, title, detail) => detail ? disclose(key, chev(title), el('span', { class: 'sub', text: detail })) : [title];
  const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/[\s,;:.]+\S*$/, '') + '…' : s; };

  // ---------- data ----------
  let data = null, last = 0, inflight = null;
  try { const c = store.get('life.cache'); if (c) data = JSON.parse(c); } catch (_) {}

  // B-091 1d: what a read says, without the stamps that change every read, so a quiet poll can tell if anything moved
  const readSig = (j) => { try { return JSON.stringify(j, (k, v) => (k === 'at' || k === 'heartbeat' || k === 'timer' ? undefined : v)); } catch (_) { return ''; } };
  let lastSig = '', feedsAt = 0, redrawLater = false;
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
  document.addEventListener('focusout', () => { setTimeout(() => { if (redrawLater && !typing()) { redrawLater = false; render(); } }, 0); });
  async function load(force, quiet) {
    if (!quiet) checkVersion();
    const { url, key } = conn();
    if (!url || !key) return showSetup();
    if (inflight) return inflight;
    // B-093: on open the stored copy is already on screen; say how old it is while the fresh read is on its way
    if (!quiet) $('fresh').textContent = data && !last ? 'Updating… showing ' + (data.today && data.today !== iso(new Date()) ? nice(data.today) + ', ' : '') + stamp(data.at) : 'Updating…';
    const tRead = performance.now();
    inflight = (HOSTED ? rpc('lifeRead', key)
      : fetch(url + (url.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(key) + '&api=1', { cache: 'no-store' }).then((r) => r.json()))
      .then((j) => {
        if (j.error === 'denied') {
          const n = +(store.get('life.denied') || 0) + 1; store.set('life.denied', String(n));
          if (n < 3) throw new Error('the backend refused this device’s key (try ' + n + ' of 3)');
          store.del('life.key'); store.del('life.cache'); store.del('life.denied'); data = null; showSetup(HOSTED ? 'This link was switched off. Ask Claude for a new one.' : 'This key was switched off. Paste a new link.'); return;
        }
        store.del('life.denied');
        if (j.error) throw new Error(j.error);
        const sig = readSig(j), same = quiet && sig === lastSig; lastSig = sig;
        data = j; last = Date.now(); store.set('life.cache', JSON.stringify(j));
        if (pendingDone.size) (data.admin || []).forEach((r) => { if (pendingDone.has(r.ID)) r.Status = 'Done'; }); // a tick still on its way stays ticked (B-093)
        if (pendingPantry.size) (data.pantry || []).forEach((r) => { if (pendingPantry.has(r.Item)) r.Status = pendingPantry.get(r.Item); });
        if (!quiet || Date.now() - feedsAt > POLL_MS * 4) { feedsAt = Date.now(); loadFeeds(); } // members' backends stay at about once a minute
        $('banner').hidden = !installHint;
        if (same) { tellSpeed(Math.round(performance.now() - tRead)); return; } // B-091 1d: nothing moved, so no redraw (focus and VoiceOver stay put)
        markSeen(j); tellView(shown, true);
        if (quiet && typing()) { redrawLater = true; return; } // never redraw under someone typing; redraw when they leave the box
        render();
        tellSpeed(Math.round(performance.now() - tRead));
      })
      .catch((err) => {
        $('banner').hidden = false;
        $('banner').textContent = data ? 'Offline. Showing ' + stamp(data.at) + '.' : 'Can’t reach your sheets: ' + err.message;
        if (data) render();
      })
      .finally(() => { inflight = null; freshLine(); });
    return inflight;
  }
  // ---------- docked members: other people's shared items, read from their own backends ----------
  // A member docks by putting their backend URL in the Members tab (Backend column); this device needs
  // that member's household key once (setup link parameter f.<Code>=<key>). Their backend only ever sends shared rows.
  let feeds = {};
  async function loadFeeds() {
    const mine = me().code;
    const members = (data.members || []).filter((m) => m.Code && m.Code !== mine && /^(https:\/\/|http:\/\/localhost)/.test(m.Backend || ''));
    const got = {};
    await Promise.all(members.map(async (m) => {
      const key = store.get('life.feed.' + m.Code); if (!key) { got[m.Code] = { person: m.Person, state: 'needs key' }; return; }
      try {
        const j = await fetch(m.Backend + (m.Backend.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(key) + '&api=1', { cache: 'no-store' }).then((r) => r.json());
        if (j.error) throw new Error(j.error);
        const tag = (r) => Object.assign(r, { _from: m.Person, Visibility: 'Household' });
        got[m.Code] = { person: m.Person, state: 'ok', at: j.at, admin: (j.admin || []).filter((r) => String(r.Visibility || '').toLowerCase() !== 'private').map(tag), projects: (j.projects || []).filter((r) => String(r.Visibility || '').toLowerCase() !== 'private').map(tag) };
      } catch (e) { got[m.Code] = { person: m.Person, state: 'error: ' + e.message }; }
    }));
    feeds = got; if (members.length) render();
  }
  const fromFeeds = (name) => Object.values(feeds).flatMap((f) => f[name] || []);

  // Tell the engine this device opened the app today, once a day, only if the engine counts opens (B-022, I08).
  function markSeen(j) {
    const d = j && j.today; if (!d || !(j.can || []).includes('seen') || store.get('tomten.seen') === d) return;
    post({ action: 'seen' }).then(() => store.set('tomten.seen', d)).catch(() => {});
  }
  // B-087 1b: tell the engine which view is showing, so Ragnar's first-view guess (D-080) can learn from what is
  // looked at. Only to an engine that keeps views (its read lists 'view' in can); once per view per 10 minutes; in the
  // background, never in the way of a tap. The first one after opening says so.
  let shown = 'today', firstView = true; const toldView = {};
  function tellView(name, fromLoad) {
    if (!name || !data || !(data.can || []).includes('view')) return;
    const sc = $(name), label = PROJ.includes(name) ? 'projects: ' + ((sc && sc.dataset.title) || name) : name;
    const t = Date.now(); if (toldView[label] && t - toldView[label] < 600000) return;
    if (fromLoad && !firstView) return; // a refresh is not a new look
    toldView[label] = t; const first = firstView; firstView = false;
    post({ action: 'view', view: label, first }).catch(() => {});
  }
  // B-093: a done tap answers at once. The row shows Done before the engine replies; the call goes in the background,
  // and a refusal puts the row back with one plain line. IDs still on their way stay Done across a refresh.
  const pendingDone = new Set();
  const pendingRhythm = new Set(); // repeats ticked Done, until the engine answers
  const pendingPantry = new Map(); // pantry item -> the status a tap set, until the engine answers
  function doneNow(r, repaint, before) {
    const was = r.Status; pendingDone.add(r.ID); r.Status = 'Done'; repaint();
    post({ action: 'done', id: r.ID })
      .then(() => { pendingDone.delete(r.ID); load(true); })
      .catch((e) => { pendingDone.delete(r.ID); r.Status = was; repaint(); if (before) before();
        alertBanner('That didn’t save, so “' + clip(String(r.Item || r.ID), 60) + '” is back on your list: ' + String(e.message || e).replace(/^refused:\s*/, '')); });
  }
  // B-092 step 2: a tap's time to the engine's yes ('tap' on System > Speed), for each tap that changes something
  const TIMED_TAPS = ['done', 'pantry', 'todo', 'rhythm', 'block', 'weighin', 'pick'];
  async function post(body) {
    if (TIMED_TAPS.includes(body.action) && data && (data.can || []).includes('speed')) {
      const t0 = performance.now(), res = await postNow(body);
      postNow({ action: 'speed', kind: 'tap', ms: Math.round(performance.now() - t0) }).catch(() => {});
      return res;
    }
    return postNow(body);
  }
  async function postNow(body) {
    const { url, key } = conn();
    if (HOSTED) { const t = String(await rpc('lifeWrite', key, JSON.stringify(body))); if (!/^ok/.test(t)) throw new Error(t); return t; }
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(key), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    const t = await r.text();
    if (!/^ok/.test(t)) throw new Error(t);
    return t;
  }
  const stamp = (s) => { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? s : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
  function freshLine() {
    if (!data) { $('fresh').textContent = ''; return; }
    const age = last ? Math.round((Date.now() - last) / 60000) : null;
    $('fresh').textContent = age == null ? 'as of ' + stamp(data.at) : age < 1 ? 'up to date' : 'updated ' + age + ' min ago';
  }

  // ---------- screens ----------
  const SCREENS = ['slate', 'today', 'home', 'money', 'body', 'book', 'business', 'dev', 'pscreen', 'system'];
  const PROJ = ['book', 'business', 'dev', 'pscreen'];
  // B-096 part 1 (D-072): the view the app opens to is a System Screens row (Shape 'home', Shows {"opens": "<screen>"}),
  // not code. A 'home' row is never a project screen. It applies once per open, only while no screen was asked for
  // (a #screen link or a tap wins), and only to a screen this key can see; with no such row the app opens to Today.
  const projScreens = () => ((data && data.screens) || []).filter((s) => s.shape !== 'home');
  const homeView = () => {
    const h = ((data && data.screens) || []).find((s) => s.shape === 'home' && s.opens);
    return h && SCREENS.includes(h.opens) && h.opens !== 'pscreen' && h.opens !== 'system' && has(h.opens) ? h.opens : '';
  };
  let homeDone = false;
  function go(name, push) {
    if (push && installHint) { installHint = false; $('banner').hidden = true; }
    if (name === 'projects') name = store.get('life.proj') || 'book';
    if (!SCREENS.includes(name)) name = 'today';
    if (!has(name)) name = PROJ.includes(name) ? (PROJ.find(has) || 'today') : 'today';
    if (PROJ.includes(name)) store.set('life.proj', name);
    const tab = PROJ.includes(name) ? 'projects' : name;
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== name; });
    const scr = $(name); if ($('screen-title')) $('screen-title').textContent = 'tomten: ' + ((scr && scr.dataset.title) || name);
    document.querySelectorAll('#tabs button').forEach((b) => { if (b.dataset.go !== tab) b.removeAttribute('aria-current'); else b.setAttribute('aria-current', 'page'); });
    $('sys-btn').setAttribute('aria-pressed', String(name === 'system'));
    if (push) history.replaceState(null, '', '#' + name);
    window.scrollTo(0, 0);
    shown = name; tellView(name);
    document.body.classList.toggle('blank', name === 'slate');
  }
  function showSetup(note) { if (note) $('setup-note').textContent = note; if (HOSTED) { $('setup-form').hidden = true; if (!note) $('setup-note').textContent = 'No key in this link. Ask Claude for a new one.'; } document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== 'setup'; }); $('tabs').hidden = true; $('sys-btn').hidden = true; $('fresh').textContent = 'not connected'; }

  const todayIso = () => (data && data.today) || iso(new Date());
  const isOpen = (r) => r.Status === 'Needs action' || r.Status === 'To do';
  // Claude's own to-dos (Who does it = Claude or Claude starts) stay off PK's lists until there's something only he can do
  const claudes = (r) => !householdOnly() && !r._from && /^claude/i.test(String(r['Who does it'] || '').trim());
  const yours = (r) => !claudes(r);
  // household docking: rows are Household unless marked Private; a household key only ever receives shared rows
  const isPrivate = (r) => String(r.Visibility || '').trim().toLowerCase() === 'private';
  const me = () => (data && data.me) || { who: 'PK', scope: 'all' };
  const householdOnly = () => me().scope === 'household';
  let whoFilter = store.get('life.who') || 'all';
  const whoOk = (r) => whoFilter === 'all' || (whoFilter === 'private' ? isPrivate(r) : !isPrivate(r));

  // Owner mode: a screen shows only when this person's engine sends data for it, so a tomten kit owner
  // never sees PK's Body, Book or kit-business screens, and PK sees everything his engine sends.
  const has = (name) => {
    if (!data) return true;
    if (name === 'projects') return PROJ.some(has);
    // tomten dev: PK's build board, shown only when his System Lists has the row Screen | tomten dev
    if (name === 'dev') return !!window.TomtenDev && (data.lists || []).some((r) => r.List === 'Screen' && r.Value === 'tomten dev') && !!(data.backlog || []).length;
    if (name === 'body') return !!((data.week || []).length || (data.sessions || []).length);
    if (name === 'book') return !!(data.book || []).length;
    // Elevated projects (D-048): shown only when the engine sends a screen for one
    if (name === 'pscreen') return !!projScreens().length;
    if (name === 'slate') return !householdOnly(); // the blank-slate home (B-096); a household key keeps Home
    if (name === 'business') return 'bizOwners' in data || !!((data.bizWeekly || []).length || (data.bizSales || []).length || (data.bizInvoices || []).length);
    return true;
  };
  // B-092: speed has a number. 'open' = ms from opening the app to data on screen (and how old that copy was, in
  // seconds); 'read' = ms for a fresh read to arrive, at most once per 10 minutes. Sent in the background only to an
  // engine that keeps them (its read lists 'speed' in can); never in the way of a tap.
  const speedT = { open: null, sentOpen: false, lastRead: 0 };
  function tellSpeed(readMs) {
    if (!data || !(data.can || []).includes('speed')) return;
    if (speedT.open && !speedT.sentOpen && /[?&]v=/.test(location.search) && !HOSTED) speedT.sentOpen = true; // a reload onto a new build is not an open
    if (speedT.open && !speedT.sentOpen) { speedT.sentOpen = true; post(Object.assign({ action: 'speed', kind: 'open' }, speedT.open)).catch(() => {}); }
    if (readMs != null && Date.now() - speedT.lastRead > 600000) { speedT.lastRead = Date.now(); post({ action: 'speed', kind: 'read', ms: readMs }).catch(() => {}); }
  }
  function render() {
    if (!data) return;
    if (!speedT.open) { const at = new Date(data.at).getTime(); speedT.open = { ms: Math.round(performance.now()), age: isNaN(at) ? null : Math.max(0, Math.round((Date.now() - at) / 1000)) }; }
    const hh = householdOnly();
    document.querySelectorAll('#tabs button').forEach((b) => { b.hidden = (hh && !['home', 'money'].includes(b.dataset.go)) || !has(b.dataset.go); });
    // Projects holds Book, Business and tomten dev; the switch shows when two or more are there
    projSeg();
    document.querySelectorAll('.proj-seg').forEach((g) => { g.hidden = PROJ.filter((x) => x !== 'pscreen').filter(has).length + projScreens().length < 2; g.querySelectorAll('button').forEach((b) => { b.hidden = !has(b.dataset.proj); }); });
    $('sys-btn').hidden = hh;
    const cur = (location.hash || '').slice(1);
    if (cur && SCREENS.includes(cur) && !has(cur)) go('today', true);
    $('home-seg').hidden = hh; $('add-private-wrap').hidden = hh;
    if (hh && !['home', 'money'].includes((location.hash || '').slice(1))) go('home', true);
    if (!homeDone) { homeDone = true; const hv = !hh && !SCREENS.includes((location.hash || '').slice(1)) ? homeView() : ''; if (hv && shown !== hv) go(hv, false); }
    renderName();
    if (!hh) { renderSlate(); renderToday(); renderBody(); renderBook(); renderBusiness(); renderDev(); renderScreens(); renderSystem(); }
    renderHome(); renderMoney();
  }

  // ---------- Your next (B-049): one ranked list of what's on you, the same on Today, Home and the dev board ----------
  // Order (PK, Dec 4): late first; then anything due within 3 days, life dates before tomten work; then what unblocks the
  // most; then the rest by due date. A to-do waiting on something still open isn't yours to move yet, so it sits in Waiting.
  const SNOOZE_KEY = 'next.snooze';
  const snoozed = () => { try { return JSON.parse(store.get(SNOOZE_KEY) || '{}'); } catch (e) { return {}; } };
  const isSnoozed = (r) => { const d = snoozed()[r.ID || r.Item]; return !!d && d >= todayIso(); };
  const snooze = (r) => { const m = snoozed(), t = todayIso(); for (const k in m) if (m[k] < t) delete m[k]; m[r.ID || r.Item] = t; store.set(SNOOZE_KEY, JSON.stringify(m)); };
  const workCat = (r) => /^(business|life system)$/i.test(String(r.Category || '').trim());
  function yourNext(rows) {
    const t = todayIso(), soon = addDays(t, 3), all = data.admin || [], backlog = data.backlog || [];
    const openIds = new Set(all.filter(isOpen).map((r) => r.ID).filter(Boolean)
      .concat(backlog.filter((b) => !/^(built|done|decided|merged|skipped|shipped)$/i.test(String(b.Status || '').trim())).map((b) => b['Backlog ID'])));
    const blocked = (r) => (String(r['Waiting on'] || '').match(/\b(?:A|PK|H|B|K)-[\w-]+/g) || []).some((w) => openIds.has(w));
    const unblocks = (r) => !r.ID ? 0 : backlog.filter((b) => openIds.has(b['Backlog ID']) && String(b.Notes || '').includes(r.ID)).length + all.filter((x) => isOpen(x) && String(x['Waiting on'] || '').includes(r.ID)).length;
    return rows.filter((r) => isOpen(r) && yours(r) && !blocked(r)).map((r) => {
      const due = r.Due || '', n = unblocks(r), late = !!due && due < t;
      const tier = late ? 0 : due && due <= soon ? 1 : n ? 2 : 3;
      const reason = late ? 'Late' : tier === 1 ? (due === t ? 'Due today' : due === addDays(t, 1) ? 'Due tomorrow' : 'Due ' + new Date(due + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })) : n ? 'Unblocks ' + n : due ? nice(due) : '';
      return { r, tier, work: workCat(r) ? 1 : 0, due, n, reason, late, snoozed: isSnoozed(r) };
    }).sort((a, b) => a.snoozed - b.snoozed || a.tier - b.tier || (a.tier === 1 ? a.work - b.work || a.due.localeCompare(b.due) : 0) || b.n - a.n || (a.due || '9999').localeCompare(b.due || '9999') || a.work - b.work);
  }
  // a row in Your next: the usual to-do row, its reason in place of the date, and Not now (hides it here until tomorrow, this device only)
  function nextRow(x, withSnooze) {
    let extra = null;
    if (withSnooze && !x.snoozed) {
      extra = el('button', { class: 'snooze', type: 'button', text: 'Not now', 'aria-label': 'Not now: ' + x.r.Item });
      extra.addEventListener('click', () => { snooze(x.r); render(); });
    }
    return todoRow(x.r, x.reason ? { text: x.snoozed ? 'Not now' : x.reason, cls: x.late ? 'bad' : x.tier === 1 ? 'warn' : '' } : null, { extra, noTag: true });
  }
  // When the hourly reconcile last tested open to-dos against reality (Sources row 'To-do reconcile'); blank until it runs
  function checkedAt() {
    const s = (data.sources || []).find((r) => /to-?do reconcile/i.test(r.Source || ''));
    const at = s && (s['Last success'] || s['Last run'] || '');
    const m = String(at).match(/(\d{1,2}):(\d{2})/);
    if (!m) return '';
    const h = +m[1], txt = ' · checked ' + ((h % 12) || 12) + ':' + m[2] + (h < 12 ? ' AM' : ' PM');
    return el('span', { class: 'checked', text: txt });
  }
  window.TomtenNext = { list: () => (data ? yourNext(data.admin || []) : []), row: (x) => nextRow(x, true) };

  function todoRow(r, chip, opt) {
    opt = opt || {};
    const t = todayIso();
    const due = r.Due || '';
    const late = due && due < t;
    const tick = el('button', { class: 'tick', type: 'button', 'aria-label': 'Done: ' + r.Item, disabled: r.ID && !r._from ? null : true, title: r._from ? r._from + '’s item: they close it in their system' : r.ID ? 'Mark done' : 'No ID yet; close it in Claude' });
    // A weigh-in to-do takes the number itself (build 60): the tick opens a lb box and posts weighin, which writes
    // Weigh-ins and Measurements, moves the repeat on, closes this to-do and adds the next one.
    const weighTodo = /^PK-weighin-/.test(String(r.ID || '')) && !r._from && (data.can || []).includes('weighin');
    let weighBox = null;
    tick.addEventListener('click', async () => {
      if (weighTodo) {
        if (weighBox) { weighBox.querySelector('input').focus(); return; }
        const inp = el('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '80', max: '400', class: 'num', placeholder: 'lb', 'aria-label': 'Weight in pounds' });
        const save = el('button', { class: 'btn small', type: 'button', text: 'Save', 'aria-label': 'Save weigh-in' });
        save.addEventListener('click', async () => { const w = Number(inp.value); if (!(w >= 80 && w <= 400)) { inp.focus(); return; }
          save.disabled = true; save.textContent = 'Saving…';
          try { const res = String(await post({ action: 'weighin', weight: w })); if (/^refused/.test(res)) throw new Error(res.replace(/^refused: /, ''));
            r.Status = 'Done'; render(); load(true); }
          catch (e) { save.disabled = false; save.textContent = 'Save'; alertBanner('That didn’t save: ' + e.message); } });
        weighBox = el('span', { class: 'weigh' }, inp, save);
        tick.parentNode.appendChild(weighBox); inp.focus();
        return;
      }
      tick.disabled = true;
      doneNow(r, render, () => { tick.disabled = false; });
    });
    if (weighTodo) tick.setAttribute('aria-label', 'Enter weight: ' + r.Item);
    // who does it: Claude can do it, Claude can start it (you finish), or only you
    const who = String(r['Who does it'] || '').trim().toLowerCase();
    const byClaude = !householdOnly() && !r._from && (who === 'claude' || who === 'claude starts');
    const ask = byClaude ? 'https://claude.ai/new?q=' + encodeURIComponent((who === 'claude' ? 'Do this tomten to-do for me' : 'Start this tomten to-do for me and tell me the one thing left for me') + ': ' + r.Item + (r.ID ? ' (' + r.ID + ')' : '') + '.') : null;
    return el('li', { class: byClaude ? 'claude' : null }, tick,
      el('span', { class: 'grow' }, ...(() => {
        const key = 'todo:' + (r.ID || r.Item);
        const [t, d] = opt.extra ? disclose(key, chev(r.Item), el('span', { class: 'sub' }, r['Next step'] ? el('span', { class: 'note', text: r['Next step'] }) : null, opt.extra)) : titled(key, r.Item, r['Next step']);
        return [t, r._from ? el('span', { class: 'tag', text: r._from + '’s' }) : !opt.noTag && !householdOnly() && isPrivate(r) ? el('span', { class: 'tag', text: 'just me' }) : null, d]; })(),
        byClaude ? el('a', { class: 'btn small ai', href: ask, target: '_blank', rel: 'noopener', text: who === 'claude' ? 'Give to Claude' : 'Start with Claude' }) : null),
      chip ? el('span', { class: 'pill' + (chip.cls ? ' ' + chip.cls : ''), text: chip.text, title: due ? 'Due ' + nice(due) : null })
        : due ? el('span', { class: 'pill' + (late ? ' bad' : due <= addDays(t, 1) ? ' warn' : ''), text: late ? 'was ' + nice(due) : due === t ? 'Today' : due === addDays(t, 1) ? 'Tomorrow' : nice(due) }) : null);
  }
  function alertBanner(msg) { $('banner').hidden = false; $('banner').textContent = msg; }

  // ---------- Today: the screen changes with the time of day ----------
  // morning 4–11: plan the day · day 11–17: what's left · evening 17–24: tomorrow first, then wrap up today · night 0–4: today (after sleep)
  let focusPick = null, focusPickedAt = 0; // a manual Today/Tomorrow choice lasts 30 minutes
  const partOfDay = (d) => { const h = d.getHours(); return h < 4 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'day' : 'evening'; };
  const GREET = { night: 'Late night', morning: 'Good morning', day: 'Good afternoon', evening: 'Good evening' };

  // K-082: move, snooze or skip the block you're in (or the next one); the engine re-flows the rest of today around
  // fixed times and meals (RP-08). Shown only when the engine offers it, today, and never for fixed times.
  function blockActions(r) {
    const can = (data.can || []).includes('block');
    if (!can || !r._row || r.Date !== todayIso() || /fixed|calendar|appointment|meeting|event|travel|meal|food|lunch|dinner|breakfast/i.test(r.Kind || '')) return null;
    const name = String(r.Block || r['What to do'] || '');
    // B-093: the block shows its new time (or leaves the headline, for a skip) at once; the engine's answer comes in the
    // background and the refresh brings its re-flow of the rest of today. A refusal puts the block back with one plain line.
    const clock = (n) => { n = ((n % 1440) + 1440) % 1440; const h = Math.floor(n / 60), mm = n % 60; return ((h % 12) || 12) + ':' + String(mm).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
    const send = (b, extra, busy) => { b.disabled = true; b.textContent = busy;
      const body = Object.assign({ action: 'block', row: r._row, date: r.Date, start: r.Start, name: name }, extra);
      const keep = { Start: r.Start, End: r.End, Block: r.Block, 'What to do': r['What to do'] }, f = r.Block ? 'Block' : 'What to do';
      if (extra.do === 'skip') r[f] = String(r[f] || '') + ' (skipped)';
      else { const s0 = mins(r.Start), e0 = mins(r.End), d = new Date(), nowM = d.getHours() * 60 + d.getMinutes();
        const ns = extra.do === 'later' ? Math.max(s0, nowM) + (Number(extra.minutes) || 15) : mins(extra.to);
        if (s0 != null && ns != null) { r.Start = clock(ns); if (e0 != null) r.End = clock(ns + (e0 - s0)); } }
      render();
      post(body).then((res) => { if (/no time today/.test(String(res))) alertBanner('Something no longer fits today; your Claude will carry it to tomorrow.'); load(true); })
        .catch((e) => { Object.assign(r, keep); render();
          alertBanner('Not changed, so “' + clip(name, 60) + '” is back at ' + keep.Start + ': ' + String(e.message || e).replace(/^refused:\s*/, '')); }); };
    const later = el('button', { class: 'btn small', type: 'button', text: '15 min later', 'aria-label': 'Push ' + name + ' 15 minutes later' });
    later.addEventListener('click', () => send(later, { do: 'later', minutes: 15 }, 'Moving…'));
    const when = el('input', { type: 'time', step: '300', 'aria-label': 'New start time for ' + name, value: (() => { const n = mins(r.Start); return n == null ? '' : String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); })() });
    const go = el('button', { class: 'btn small', type: 'button', text: 'Move', 'aria-label': 'Move ' + name + ' to the time chosen' });
    go.addEventListener('click', () => { if (!when.value) { when.focus(); return; } send(go, { do: 'move', to: when.value }, 'Moving…'); });
    const skip = el('button', { class: 'btn small ghost', type: 'button', text: 'Skip', 'aria-label': 'Skip ' + name + ' today' });
    skip.addEventListener('click', () => { if (skip.dataset.armed !== '1') { skip.dataset.armed = '1'; skip.textContent = 'Tap again to skip'; return; } send(skip, { do: 'skip' }, 'Skipping…'); });
    return el('div', { class: 'block-acts', role: 'group', 'aria-label': 'Change this block' }, later, el('span', { class: 'move' }, when, go), skip);
  }

  function renderToday() {
    const d = new Date(), part = partOfDay(d), now = d.getHours() * 60 + d.getMinutes();
    const t = todayIso(), tm = addDays(t, 1);
    if (focusPick && Date.now() - focusPickedAt > 30 * 60000) focusPick = null;
    const focus = focusPick || (part === 'evening' ? 'tomorrow' : 'today');
    const D = focus === 'tomorrow' ? tm : t;
    document.body.dataset.part = part;
    document.querySelectorAll('#home-seg button').forEach((b) => b.addEventListener('click', () => { whoFilter = b.dataset.who; store.set('life.who', whoFilter); if (data) renderHome(); }));
  document.querySelectorAll('#today-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.focus === focus)));
    $('today-kick').textContent = GREET[part] + ' · ' + new Date(t + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const admin = data.admin || [];
    const needs = admin.filter((r) => isOpen(r) && yours(r) && (r.Status === 'Needs action' || (r.Due && r.Due <= D)))
      .sort((a, b) => (a.Due || '9999').localeCompare(b.Due || '9999'));
    const dueOn = needs.filter((r) => r.Due === D);
    const byStart = (a, b) => mins(a.Start) - mins(b.Start);
    const sched = (data.schedule || []).filter((r) => r.Date === D && mins(r.Start) != null).sort(byStart);
    const live = focus === 'today';
    const week = (data.week || []).find((w) => w.Date === D) || {};
    const grid = data.todayPlan || [];
    const field = (name) => { const row = grid.find((r) => r[0] === name); return row ? row[1] : ''; };
    const target = (name) => { const row = grid.find((r) => r[3] === name); return row ? row[4] : ''; };
    const session = (live && field('Session')) || week.Session || '';
    const est = (live && field('Est. minutes')) || week['Est. minutes'] || '';
    const done = (live && field('Done today') === 'Yes') || /done/i.test(week.Status || '');
    // a block is behind you once its time has passed or it's marked done (✓ in the Schedule, or today's workout logged)
    const endOf = (r) => { const e = mins(r.End); return e != null ? e : mins(r.Start) + 30; };
    const markedDone = (r) => /✓|\bdone\b|\((skipped|no time today)\)/i.test(r.Block || '') || // B-093: a skipped block leaves the headline too
      (done && /workout/i.test(r.Kind || '') && !/walk|mobility|stretch/i.test(r.Block || ''));
    const behind = (r) => live && (markedDone(r) || endOf(r) <= now);
    const left = live ? sched.filter((r) => !behind(r)) : sched;
    const cur = live ? left.find((r) => mins(r.Start) <= now) || null : null;
    const nxt = live ? left.find((r) => r !== cur) || null : sched[0];
    const meal = (data.meals || []).find((r) => r.Date === D) || {};
    // B-090: tonight's dinner from Meals column H (Dinner Picker, RP-30); recipe codes like (RC-007) are for the sheet, not the screen
    const dinnerText = String(meal.Dinner || '').replace(/\s*\(RC-\d+\)/g, '').replace(/\s+/g, ' ').trim();
    const eaten = (data.food || []).filter((r) => r.Date === t);
    const cal = eaten.reduce((s, r) => s + (num(r['Calories (est.)']) || 0), 0);
    const goalToday = num(target('Calorie target')) || num(((data.week || []).find((w) => w.Date === t) || {})['Calorie target']);
    const goalD = live ? goalToday : num(week['Calorie target']);
    const restDay = /rest/i.test(week['Plan day'] || session);

    // big things: fixed commitments and one-offs, not the routine (meals, family time, admin, book, driving)
    const ROUTINE = /^(family|food|admin|book|travel)$/i;
    const bigBlocks = sched.filter((r) => !ROUTINE.test((r.Kind || '').trim()) && !(/workout/i.test(r.Kind || '') && /walk|rest/i.test(r.Block)));

    // hero: tomorrow card in the evening (or when Tomorrow is picked); morning brief otherwise
    const hero = $('today-hero');
    if (focus === 'tomorrow') {
      hero.hidden = false;
      hero.classList.remove('day');
      const items = bigBlocks.map((r) => el('li', null, el('span', { class: 't', text: r.Start }), el('span', { class: 'grow' }, String(r.Block || '').replace(/\s*\((?:instead of|was)[^)]*\)/i, '').trim(), r['What to do'] ? el('span', { class: 'sub', text: r['What to do'] }) : null)))
        .concat(dueOn.map((r) => el('li', null, el('span', { class: 't', text: 'Due' }), el('span', { class: 'grow' }, r.Item, r['Next step'] ? el('span', { class: 'sub', text: r['Next step'].slice(0, 140) }) : null))))
        .concat(meal['Cooking to-do today'] ? [el('li', null, el('span', { class: 't', text: 'Kitchen' }), el('span', { class: 'grow', text: meal['Cooking to-do today'] }))] : []);
      hero.replaceChildren(...[
        el('p', { class: 'kick', text: nice(tm) }),
        el('h2', { text: session ? (restDay ? 'Rest day' : session + ' day') : 'No workout planned' }),
        items.length ? el('ul', { class: 'list plan' }, ...items) : el('p', { class: 'muted', text: sched.length ? 'A routine day.' : 'Plan lands at 5:07 PM.' }),
        meal.Breakfast ? el('p', { class: 'muted' }, 'Breakfast: ' + meal.Breakfast) : null,
        dinnerText ? el('p', { class: 'muted' }, 'Dinner: ' + dinnerText) : null].filter(Boolean));
    } else {
      // Your day: the block you're in (or the next one) is the headline; it rotates as blocks finish or get marked done
      hero.hidden = false;
      const lead = cur || nxt;
      const until = (m) => { const d = m - now; return d < 60 ? 'in ' + d + ' min' : 'in ' + Math.floor(d / 60) + ' h' + (d % 60 ? ' ' + (d % 60) + ' min' : ''); };
      const span = (r) => r.Start + (r.End ? '–' + r.End : '');
      const travel = (r) => /travel/i.test(r.Kind || '') || /^(drive|leave)/i.test(r.Block || '');
      const leadKick = !lead ? 'Today' : lead === cur ? 'Now' + (lead.End ? ' · until ' + lead.End : '') : (travel(lead) ? 'Leave ' : 'Next · ') + until(mins(lead.Start));
      const how = lead && lead.How ? String(lead.How).split('\n').filter(Boolean) : [];
      const after = left.filter((r) => r !== lead).slice(0, 2);
      const pastN = sched.length - left.length;
      hero.classList.add('day');
      // keep headlines short: the "(instead of …)" note moves down to the when-line
      const bName = (r) => String(r.Block || '').replace(/\s*✓.*$/, '').replace(/\s*\((?:instead of|was)[^)]*\)/i, '').trim();
      const bNote = (r) => { const m = String(r.Block || '').match(/\((instead of[^)]*)\)/i); return m ? m[1] : ''; };
      hero.replaceChildren(...[
        el('p', { class: 'kick', text: leadKick }),
        lead ? el('p', { class: 'up' + (bName(lead).length > 24 ? ' long' : '') }, bName(lead)) : el('p', { class: 'up', text: sched.length ? 'Done for today' : 'Nothing planned' }),
        ...(lead ? (() => { const body = el('div', { class: 'hero-more' }, lead['What to do'] ? el('p', { text: lead['What to do'] }) : null, how.length ? el('ul', { class: 'how' }, ...how.map((s) => el('li', { text: s }))) : null);
          const [b, d] = lead['What to do'] || how.length ? disclose('hero:' + lead.Date + lead.Start, 'Details', body, 'more') : [null, null];
          return [el('p', { class: 'when' }, span(lead), b), d]; })() : []),
        lead && safeUrl(lead.Link) ? el('p', null, el('a', { class: 'btn small', href: safeUrl(lead.Link), target: '_blank', rel: 'noopener', text: 'Open' })) : null,
        lead ? blockActions(lead) : null,
        after.length ? el('ul', { class: 'list plan then' }, ...after.map((r, i) => el('li', null, el('span', { class: 't', text: r.Start }), el('span', { class: 'grow' }, el('span', { class: 'lbl', text: i ? 'Later' : 'Then' }), bName(r))))) : null,
        sched.length ? el('div', { class: 'prog', role: 'img', 'aria-label': pastN + ' of ' + sched.length + ' blocks done' }, ...sched.map((r, i) => el('i', { class: i < pastN ? 'on' : null }))) : null,
        dinnerText && !eaten.some((r) => /dinner/i.test(r.Meal || '')) ? el('p', { class: 'muted dinner' }, 'Dinner tonight: ' + dinnerText) : null,
        /* RAGNAR (Neko's meals on Today, B-090) */ nekoLine(D), /* /RAGNAR */
        null].filter(Boolean));
    }

    // the Your day card above carries now and next
    $('nownext').replaceChildren();

    if (focus === 'tomorrow') { $('needs-title').textContent = 'Due tomorrow'; fill('today-todos', needs.map((r) => todoRow(r)), 'All clear.'); }
    else {
      const nx = yourNext(admin), top = nx.filter((x) => !x.snoozed).slice(0, 3), more = nx.length - top.length;
      $('needs-title').replaceChildren('Your next', checkedAt());
      fill('today-todos', top.map((x) => nextRow(x, true)), 'All clear.');
      if (more > 0) { const a = el('a', { class: 'more-link', href: '#home', text: '+' + more + ' more' }); a.addEventListener('click', (e) => { e.preventDefault(); go('home', true); }); $('today-todos').append(el('li', { class: 'more' }, a)); }
    }

    // workout + food cards
    $('workout-title').textContent = 'Workout';
    put('today-workout', el('p', { class: 'big', text: session || 'No workout planned' }),
      el('p', { class: 'muted', text: [live ? field('Focus') : '', est ? est + ' min' : '', done ? 'done ✓' : (live && part === 'evening' && session && !restDay ? 'not done' : '')].filter(Boolean).join(' · ') }));
    $('food-title').textContent = 'Food';
    put('today-food',
      goalD ? el('p', { class: 'big', text: (live ? Math.round(cal || 0).toLocaleString() + ' / ' : '') + goalD.toLocaleString() + ' kcal' }) : null,
      el('p', { class: 'muted', text: [meal.Breakfast, meal.Lunch].filter(Boolean).join(' · ') || '—' }),
      live && meal['Cooking to-do today'] ? el('p', { class: 'muted', text: meal['Cooking to-do today'] }) : null);

    // evening: wrap up today
    const wrap = $('today-wrap');
    if (part === 'evening' || (part === 'day' && now >= 15 * 60 && focus === 'today')) {
      const todaySched = (data.schedule || []).filter((r) => r.Date === t && mins(r.Start) != null);
      const dinner = todaySched.find((r) => /dinner/i.test(r.Block));
      const dinnerLogged = eaten.some((r) => /dinner/i.test(r.Meal || ''));
      const todayWeek = (data.week || []).find((w) => w.Date === t) || {};
      const todaySession = field('Session') || todayWeek.Session || '';
      const todayDone = field('Done today') === 'Yes' || /done/i.test(todayWeek.Status || '');
      const openNow = admin.filter((r) => isOpen(r) && yours(r) && (r.Status === 'Needs action' || (r.Due && r.Due <= t)));
      // every row here is something to do: a link to act on it, or the to-dos themselves with their tick buttons
      const ask = (q) => 'https://claude.ai/new?q=' + encodeURIComponent(q);
      const act = (href, label) => el('a', { class: 'btn small', href, target: href.startsWith('http') ? '_blank' : null, rel: 'noopener', text: label });
      const status = (ok) => el('span', { class: 'state ' + (ok ? 'ok' : 'warn'), text: ok ? '✓' : '•', 'aria-label': ok ? 'done' : 'needs a look' });
      const rows = [];
      if (todaySession && !/rest/i.test(todaySession)) rows.push(el('li', null, status(todayDone),
        el('span', { class: 'grow' }, todaySession + (todayDone ? ' done' : ' not logged')),
        todayDone ? null : act(ask('I did today’s ' + todaySession + ' workout. Log it.'), 'Log it')));
      const foodOk = cal && goalToday && cal >= goalToday * 0.75;
      const needDinner = dinner && !dinnerLogged && now >= mins(dinner.Start);
      if (needDinner || !cal) rows.push(el('li', null, status(false),
        el('span', { class: 'grow' }, needDinner ? 'Dinner not logged' : cal ? Math.round(cal).toLocaleString() + (goalToday ? ' / ' + goalToday.toLocaleString() : '') + ' kcal' : 'No food logged'),
        needDinner || !cal ? act(ask(needDinner ? 'Log my dinner: ' : 'Log what I ate today: '), needDinner ? 'Log dinner' : 'Log food') : null));
      rows.push(el('li', null, status(!openNow.length), el('span', { class: 'grow' }, openNow.length ? plural(openNow.length, 'to-do', 'to-dos') + ' open' : 'To-dos clear'),
        openNow.length ? act(ask('Move my open to-dos from today to tomorrow.'), 'Move all') : null));
      wrap.hidden = false;
      fill('today-wrap-list', rows);
    } else wrap.hidden = true;

    // hour by hour: open in the morning, for the chosen day
    $('plan-title').textContent = 'Hour by hour';
    const fold = $('plan-fold');
    if (fold.dataset.part !== part + focus) { fold.open = part === 'morning' && focus === 'today'; fold.dataset.part = part + focus; }
    fill('today-plan', sched.map((r) => el('li', { class: behind(r) ? 'past' : r === (cur || nxt) && live ? 'cur' : '' },
      el('span', { class: 't', text: r.Start }), el('span', { class: 'grow' }, r.Block, r['What to do'] ? el('span', { class: 'sub', text: r['What to do'] }) : null))),
      'No plan yet.');
  }

  /* RAGNAR (PK's own app only: build_owner_app.py strips this block, K-023 point 4) */
  // Neko's meals on Today (Household 'Neko meals', written from the Weekly Dinner Picker page, B-090): the meals still ahead
  function nekoLine(D) {
    const n = (data.nekoMeals || []).find((r) => r.Date === D); if (!n) return null;
    const h = new Date().getHours(), live = D === todayIso();
    const parts = [['breakfast', n.Breakfast, 10], ['lunch', n.Lunch, 14], ['snack', n['PM snack'], 17], ['dinner', n.Dinner, 24]]
      .filter((p) => p[1] && (!live || h < p[2])).map((p) => p[0] + ' ' + String(p[1]).replace(/^Our dinner \((.*)\)/i, 'ours ($1)'));
    return parts.length ? el('p', { class: 'muted neko' }, 'Neko: ' + parts.join(' \u00b7 ')) : null;
  }
  // Yeats on Home: what he's taking, what's coming up, what's being watched (Household Yeats tab)
  function renderYeats() {
    const card = $('home-yeats-card'); if (!card) return;
    const rows = (data.yeats || []).filter((r) => r.Item);
    card.hidden = !rows.length; if (!rows.length) return;
    const t = todayIso();
    const sec = (s) => rows.filter((r) => String(r.Section || '').toLowerCase() === s);
    const meds = sec('medication').filter((r) => /active|to buy/i.test(r.Status || ''));
    const appt = (r) => String(r.Section || '').toLowerCase() === 'appointment';
    const dated = rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r['Next date'] || '') && (r['Next date'] >= t || (appt(r) && /booked/i.test(r.Status || ''))) && !/done|stopped|past/i.test(r.Status || ''))
      .sort((a, b) => a['Next date'].localeCompare(b['Next date'])).slice(0, 4);
    const issues = sec('issue').filter((r) => !/resolved/i.test(r.Status || ''));
    const short = (s) => String(s).replace(/\s*\(.*?\)/g, '').trim();
    // K-086: an appointment whose day has come gets Done (any key at home: the Yeats tab is shared)
    const canY = (data.can || []).includes('yeats');
    const doneBtn = (r) => { if (!canY || !appt(r) || r['Next date'] > t) return null;
      const b = el('button', { class: 'btn small ghost', type: 'button', text: 'Done', 'aria-label': 'Done: ' + short(r.Item) });
      b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Saving…';
        try { const res = String(await post({ action: 'yeats', item: r.Item, to: 'Done' })); if (/^refused/.test(res)) throw new Error(res.replace(/^refused: /, ''));
          r.Status = 'Done'; renderYeats(); load(true); }
        catch (e) { b.disabled = false; b.textContent = 'Done'; alertBanner('That didn’t save: ' + e.message); } });
      return b; };
    const line = (r, right, cls) => el('li', null, el('span', { class: 'grow' }, short(r.Item)), right ? el('span', { class: 'pill' + (cls ? ' ' + cls : ''), text: right }) : null, doneBtn(r));
    const group = (label, items) => items.length ? [el('p', { class: 'kick pantry-k', text: label }), el('ul', { class: 'list' }, ...items)] : [];
    put('home-yeats', ...[].concat(
      group('Coming up', dated.map((r) => line(r, nice(r['Next date']), r['Next date'] <= addDays(t, 3) ? 'warn' : ''))),
      group('Taking', meds.map((r) => line(r, /buy/i.test(r.Status) ? r.Status : '', 'warn'))),
      group('Watching', issues.map((r) => line(r, /surgery|active/i.test(r.Status || '') ? r.Status : '', 'warn')))));
  }
  /* /RAGNAR */

  // Pantry on Home: what's running low first, then what's coming, then what's in stock
  function renderPantry() {
    const pan = (data.pantry || []).filter((r) => r.Item);
    const card = $('home-pantry-card'); if (!card) return;
    const short = (s) => String(s).replace(/\s*\(.*?\)/g, '').split(',')[0].replace(/^365 (organic )?/i, '').trim();
    const qty = (r) => [r.Quantity, r.Unit].filter(Boolean).join(' ');
    const low = pan.filter((r) => r.Status === 'Low' || r.Status === 'Out');
    const coming = pan.filter((r) => r.Status === 'On order');
    const have = pan.filter((r) => r.Status === 'In stock');
    const t = todayIso();
    const reorder = (data.meals || []).find((m) => m.Date >= t && /reorder/i.test(m['Cooking to-do today'] || ''));
    const bought = pan.map((r) => r.Bought).filter(Boolean).sort().pop();
    $('home-pantry-note').textContent = reorder ? 'Next order ' + nice(reorder.Date) : '';
    // K-080: tap an In-stock chip twice to mark it Low; Low items get Out. Shown only when the engine offers it.
    const canP = (data.can || []).includes('pantry');
    const mark = (btn, r, to, reset) => { btn.disabled = true; // B-093: shown at once, sent in the background, put back on a refusal
      const was = r.Status; pendingPantry.set(r.Item, to); r.Status = to; renderPantry();
      post({ action: 'pantry', item: r.Item, to })
        .then(() => { pendingPantry.delete(r.Item); load(true); })
        .catch((e) => { pendingPantry.delete(r.Item); r.Status = was; btn.disabled = false; reset(); renderPantry();
          alertBanner('That didn’t save, so ' + short(r.Item) + ' is back to ' + (was || 'its last status') + ': ' + String(e.message || e).replace(/^refused:\s*/, '')); }); };
    const outBtn = (r) => { if (!canP || r.Status !== 'Low') return null; const b = el('button', { class: 'btn small ghost', type: 'button', text: 'Out', 'aria-label': 'Out of ' + short(r.Item) });
      b.addEventListener('click', () => mark(b, r, 'Out', () => {})); return b; };
    const group = (label, rows, cls) => rows.length ? [el('p', { class: 'kick pantry-k', text: label }), el('ul', { class: 'list' }, ...rows.map((r) =>
      el('li', null, el('span', { class: 'grow' }, short(r.Item)), qty(r) ? el('span', { class: 'pill' + (cls ? ' ' + cls : ''), text: qty(r) }) : null, outBtn(r))))] : [];
    const chip = (r) => { const label = short(r.Item);
      if (!canP) return el('span', { class: 'chip ok', title: r.Item + (qty(r) ? ' · ' + qty(r) : '') }, el('i'), label);
      const b = el('button', { class: 'chip ok', type: 'button', title: r.Item + (qty(r) ? ' · ' + qty(r) : ''), 'aria-label': label + ', in stock. Tap twice to mark low' }, el('i'), label);
      b.addEventListener('click', () => { if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.lastChild.textContent = label + ' · low?'; return; }
        mark(b, r, 'Low', () => { b.dataset.armed = ''; b.lastChild.textContent = label; }); }); return b; };
    const nodes = [].concat(
      group('Low', low, 'warn'),
      group('Coming', coming, ''),
      have.length ? [el('p', { class: 'kick pantry-k', text: 'In stock' }), el('div', { class: 'chips' }, ...have.map(chip))] : []);
    $('home-pantry').replaceChildren(...(nodes.length ? nodes : [el('p', { class: 'muted', text: 'Empty.' })]));
  }

  function renderHome() {
    document.querySelectorAll('#home-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.who === whoFilter)));
    const admin = (data.admin || []).concat(fromFeeds('admin')).filter(whoOk), projects = (data.projects || []).concat(fromFeeds('projects')).filter(whoOk);
    const nx = yourNext(admin), open = nx.map((x) => x.r);
    const inNext = new Set(open);
    const waiting = admin.filter((r) => ((r.Status === 'Waiting' || r.Status === 'Booked') || (isOpen(r) && !inNext.has(r))) && yours(r));
    const live = projects.filter((p) => p.Status !== 'Done');
    const stuck = live.filter((p) => p['Stuck on'] && p.Status !== 'Parked');
    $('home-status').textContent = [open.length + ' open', waiting.length ? waiting.length + ' waiting' : '', stuck.length ? stuck.length + ' stuck' : ''].filter(Boolean).join(' · ');
    const mv = stuck.find((p) => p['Unblock it']);
    $('home-next').hidden = true; if (false) $('home-next').replaceChildren(...(mv ? [el('b', { text: mv['Unblock it'] }), document.createTextNode(' · ' + mv.Project)] : []));
    $('home-todos-title').replaceChildren('Your next', checkedAt());
    fill('home-todos', nx.map((x) => nextRow(x, false)), 'All clear.');
    // K-081: things that repeat, shown only when due within two days or late; Done moves them on (RP-17).
    const rt = todayIso(), soon = addDays(rt, 2), canR = (data.can || []).includes('rhythm');
    const reps = (data.rhythms || []).filter((r) => r.ID && r.Item && !pendingRhythm.has(r.ID) && /^\d{4}-\d{2}-\d{2}/.test(String(r['Next due'] || '')) && String(r['Next due']).slice(0, 10) <= soon)
      .sort((x, y) => String(x['Next due']).localeCompare(String(y['Next due'])));
    $('home-repeats-card').hidden = !reps.length;
    fill('home-repeats', reps.map((r) => { const due = String(r['Next due']).slice(0, 10), late = due < rt;
      // K-083: the weigh-in repeat takes the number itself (Weigh-ins, Measurements, repeat moved on) when the engine offers it
      if (r.ID === 'R-weighin' && (data.can || []).includes('weighin')) {
        const inp = el('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '80', max: '400', class: 'num', placeholder: 'lb', 'aria-label': 'Weight in pounds' });
        const save = el('button', { class: 'btn small', type: 'button', text: 'Save', 'aria-label': 'Save weigh-in' });
        save.addEventListener('click', async () => { const w = Number(inp.value); if (!(w >= 80 && w <= 400)) { inp.focus(); return; }
          save.disabled = true; save.textContent = 'Saving…';
          try { const res = String(await post({ action: 'weighin', weight: w })); if (/^refused/.test(res)) throw new Error(res.replace(/^refused: /, ''));
            r['Last done'] = rt; r['Next due'] = res.split(' ')[1] || r['Next due']; render(); load(true); }
          catch (e) { save.disabled = false; save.textContent = 'Save'; alertBanner('That didn’t save: ' + e.message); } });
        return el('li', null, el('span', { class: 'grow' }, r.Item), el('span', { class: 'weigh' }, inp, save)); }
      const b = canR ? el('button', { class: 'btn small', type: 'button', text: 'Done', 'aria-label': 'Done: ' + r.Item }) : null;
      if (b) b.addEventListener('click', () => { b.disabled = true; pendingRhythm.add(r.ID); render(); // B-093: off the list at once
        post({ action: 'rhythm', id: r.ID })
          .then((res) => { const nx = String(res).split(' ')[1]; r['Next due'] = nx || r['Next due']; r['Last done'] = rt; pendingRhythm.delete(r.ID); render(); load(true); })
          .catch((e) => { pendingRhythm.delete(r.ID); render(); alertBanner('That didn’t save, so “' + clip(r.Item, 60) + '” is back on Repeats: ' + String(e.message || e).replace(/^refused:\s*/, '')); }); });
      return el('li', null, el('span', { class: 'grow' }, r.Item),
        el('span', { class: 'pill' + (late ? ' bad' : due <= addDays(rt, 1) ? ' warn' : ''), text: late ? 'was ' + nice(due) : due === rt ? 'Today' : due === addDays(rt, 1) ? 'Tomorrow' : nice(due) }), b); }), '');
    const mineC = admin.filter((r) => claudes(r) && !/^(done|skipped|handled)$/i.test(r.Status || ''));
    $('claude-fold').hidden = !mineC.length;
    $('claude-title').textContent = 'Claude · ' + mineC.length;
    fill('claude-todos', mineC.map((r) => el('li', null, el('span', { class: 'grow' }, ...titled('c:' + (r.ID || r.Item), r.Item, r['Next step'])), el('span', { class: 'pill', text: r.Status }))));
    fill('home-waiting', waiting.map((r) => el('li', null, el('span', { class: 'grow' }, ...titled('w:' + (r.ID || r.Item), r.Item, r['Next step'])), el('span', { class: 'pill', text: r.Status }))), 'Nothing.');
    fill('home-projects', live.map((p) => el('li', null, el('span', { class: 'grow' }, ...titled('p:' + (p.ID || p.Project), String(p.Project).replace(/\s*\(.*?\)/g, ''), [p['Stuck on'] && p.Status !== 'Parked' ? 'Stuck on: ' + p['Stuck on'] : '', p['Unblock it'] && p.Status !== 'Parked' ? 'Next: ' + p['Unblock it'] : p['Next step'] || ''].filter(Boolean).join('\n'))), el('span', { class: 'pill' + (p['Stuck on'] && p.Status !== 'Parked' ? ' warn' : ''), text: p['Stuck on'] && p.Status !== 'Parked' ? 'Stuck' : p.Status }))), 'None.');
    renderPantry(); /* RAGNAR */renderYeats();/* /RAGNAR */
  }

  const kpi = (label, value, sub, cls) => el('div', { class: 'kpi' + (cls ? ' ' + cls : '') }, el('div', { class: 'k', text: label }), el('div', { class: 'v', text: value }), sub ? el('div', { class: 'sub', text: sub }) : null);
  const short = (n) => { const a = Math.abs(n); const t = a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'k' : Math.round(a) + ''; return (n < 0 ? '−$' : '$') + t; };
  function lineChart(pts, opts) {
    // pts: [{x:'2024-01-31', v:123, v2?:456}] ; one or two series, y from 0
    const W = 640, H = 180, L = 44, R = 10, T = 10, B = 22;
    const max = Math.max(...pts.map((p) => Math.max(p.v, p.v2 || 0))) * 1.05 || 1;
    const X = (i) => L + (i / Math.max(1, pts.length - 1)) * (W - L - R), Y = (v) => T + (1 - v / max) * (H - T - B);
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', opts.label);
    const add = (tag, at, txt) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); if (txt != null) n.textContent = txt; svg.append(n); return n; };
    [0, 0.5, 1].forEach((f) => { const y = Y(max / 1.05 * f); add('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }); add('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'tick' }, short(max / 1.05 * f)); });
    const years = []; pts.forEach((p, i) => { const yr = p.x.slice(0, 4); if (!years.length || years[years.length - 1].yr !== yr) years.push({ yr, i }); });
    years.forEach((y) => add('text', { x: X(y.i), y: H - 6, class: 'tick' }, y.yr));
    if (pts.some((p) => p.v2 != null)) add('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(p.v2 || 0)).join(''), class: 'line2' });
    add('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(p.v)).join(''), class: 'line' });
    const last = pts[pts.length - 1]; add('circle', { cx: X(pts.length - 1), cy: Y(last.v), r: 3.5, class: 'dot' });
    return svg;
  }

  function renderMoney() {
    const bal = (data.balances || []).map((r) => ({ r, v: num(r.Balance) })).filter((x) => x.v != null);
    const total = bal.reduce((s, x) => s + x.v, 0);
    const asOf = bal.map((x) => x.r['As of']).filter(Boolean).sort().pop();
    const sum = (f) => bal.filter(f).reduce((s, x) => s + x.v, 0);
    const cash = sum((x) => /cash|savings/i.test(x.r.Kind || '')), invested = sum((x) => /investment|retirement/i.test(x.r.Kind || '')), cards = sum((x) => /credit/i.test(x.r.Kind || ''));
    const netLine = bal.length ? money(total) + ' net worth' : '';
    const t = todayIso(), end = addDays(t, 14);
    const subs = (data.subscriptions || []).filter((s) => s['Next charge'] && s['Next charge'] >= t && s['Next charge'] <= end && s.Status !== 'Cancelled').sort((a, b) => a['Next charge'].localeCompare(b['Next charge']));
    const flagged = (data.subscriptions || []).filter((s) => s.Flag || s.Status === 'Check');
    $('money-next').hidden = !flagged.length; $('money-next').replaceChildren(...(flagged.length ? [el('b', { text: flagged[0].Service }), document.createTextNode(' · ' + (flagged[0].Flag || 'check'))] : []));
    // trend
    const mh = (data.monthly || []).map((r) => ({ x: r['Month end'], v: num(r['Total value']), v2: num(r['Net invested']) })).filter((p) => /^\d{4}-\d{2}/.test(p.x || '') && p.v != null);
    const yearAgo = mh.length > 12 ? mh[mh.length - 13] : null, lastM = mh[mh.length - 1];
    const perMonth = (data.subscriptions || []).filter((s) => s.Status !== 'Cancelled').reduce((a, s) => a + (num(s['Per month']) || 0), 0);
    put('money-kpis',
      kpi('Cash and savings', short(cash)), kpi('Invested', short(invested)),
      kpi('Cards', short(cards), null, cards < -15000 ? 'warn' : ''),
      kpi('Subscriptions', short(perMonth) + '/mo'));
    if (mh.length > 2) {
      put('money-trend', lineChart(mh, { label: 'Total value by month' }));
      $('money-trend-note').replaceChildren(el('span', { class: 'key' }, el('b', { class: 'k1' }), 'Value'), el('span', { class: 'key' }, el('b', { class: 'k2' }), 'Put in'), yearAgo ? el('span', { class: 'key' }, (lastM.v >= yearAgo.v ? '+' : '') + short(lastM.v - yearAgo.v) + ' on the year') : null);
    } else { put('money-trend'); $('money-trend-note').textContent = ''; }
    $('money-trend-card').hidden = mh.length <= 2;
    // spending (lights up once card transactions arrive)
    const tx = (data.transactions || []).map((r) => ({ r, v: num(r.Amount) })).filter((x) => x.v != null && x.v < 0 && /^\d{4}-\d{2}/.test(x.r.Date || ''));
    const ym = t.slice(0, 7), prevYm = addDays(ym + '-01', -1).slice(0, 7);
    const thisM = tx.filter((x) => x.r.Date.slice(0, 7) === ym), prevM = tx.filter((x) => x.r.Date.slice(0, 7) === prevYm);
    $('money-spend-card').hidden = !tx.length;
    if (tx.length) {
      const byCat = {}; thisM.forEach((x) => { const c = x.r.Category || 'Other'; byCat[c] = (byCat[c] || 0) - x.v; });
      const prevCat = {}; prevM.forEach((x) => { const c = x.r.Category || 'Other'; prevCat[c] = (prevCat[c] || 0) - x.v; });
      const rows = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 8), top = rows.length ? rows[0][1] : 1;
      const spent = rows.reduce((a, r) => a + r[1], 0), before = Object.values(prevCat).reduce((a, v) => a + v, 0);
      put('money-spend', el('p', { class: 'big', text: money(spent) + (before ? ' · ' + money(before) + ' last month' : '') }),
        el('div', { class: 'bars' }, ...rows.map(([c, v]) => el('div', { class: 'bar' }, el('span', { class: 'bl', text: c }), el('span', { class: 'bt' }, el('i', { style: 'width:' + Math.max(2, v / top * 100) + '%' })), el('span', { class: 'bv', text: money(v) + (prevCat[c] ? ' (' + money(prevCat[c]) + ')' : '') })))));
    }
    // ---- the joint Finances sheet ----
    const fin = data.finances || {};
    const hasFin = !!data.finances;
    $('fin-card').hidden = !hasFin; $('fin-grid').hidden = !hasFin;
    const rowsOf = (g, from) => (g || []).slice(from).filter((r) => r[0] && !/^total$/i.test(String(r[0]).trim()));
    const totalOf = (g) => (g || []).find((r) => /^total$/i.test(String(r[0]).trim()));
    const spend = rowsOf(fin.spend, 1).map((r) => ({ c: r[0], todate: num(r[4]), should: num(r[5]), over: num(r[6]) })).filter((x) => x.todate != null && x.should != null);
    const spendT = totalOf(fin.spend);
    $('fin-title').textContent = 'Budget pace';
    if (!spend.length) { put('fin-spend', el('p', { class: 'muted', text: 'Can’t read the budget tab.' })); $('money-status').textContent = netLine || (hasFin ? 'No money data yet.' : 'Say “connect my bank to tomten” in Claude.'); }
    else {
      const top = Math.max(...spend.map((x) => Math.max(x.todate, x.should))) || 1;
      const tOver = spendT ? num(spendT[6]) : null;
      const fixT = totalOf(fin.fixed), fOver = fixT ? num(fixT[6]) : null;
      const over = spend.filter((x) => x.over < 0).sort((a, b) => a.over - b.over);
      $('money-status').textContent = tOver == null ? 'Budget not readable yet.' : tOver < 0 ? money(-tOver) + ' over pace' : money(tOver) + ' under pace';
      put('fin-spend',
        el('div', { class: 'bars' }, ...spend.sort((a, b) => (a.over || 0) - (b.over || 0)).map((x) => el('div', { class: 'bar' + (x.over < 0 ? ' over' : '') },
          el('span', { class: 'bl', text: x.c }),
          el('span', { class: 'bt' }, el('i', { style: 'width:' + Math.max(2, x.todate / top * 100) + '%' }), el('b', { class: 'mark', style: 'left:' + (x.should / top * 100) + '%' })),
          el('span', { class: 'bv', text: x.over < 0 ? money(-x.over) + ' over' : money(x.over) + ' left' })))),
        el('p', { class: 'note' }, el('span', { class: 'key' }, el('b', { class: 'tk' }), 'Pace')));
    }
    fill('fin-fixed', rowsOf(fin.fixed, 1).map((r) => { const over = num(r[6]); return el('li', null, el('span', { class: 'grow' }, r[0], el('span', { class: 'sub', text: money(num(r[4]) || 0) + ' of ' + money(num(r[3]) || 0) })), el('span', { class: 'pill ' + (over < 0 ? 'warn' : 'ok'), text: over == null ? '' : over < 0 ? money(-over) + ' over' : money(over) + ' under' })); }), 'None.');
    const bh = (fin.bills || [])[0] || [], tcol = bh.length - 2, budgetRow = (fin.bills || []).find((r) => /monthly budget/i.test(r[0] || ''));
    const budget = budgetRow ? num(budgetRow[tcol]) : null;
    const months = (fin.bills || []).slice(1, 13).map((r) => ({ m: r[0], t: num(r[tcol]), why: r[9] })).filter((x) => x.t);
    if (!months.length) put('fin-bills', el('p', { class: 'muted', text: 'No months yet.' }));
    else { const top = Math.max(budget || 0, ...months.map((x) => x.t));
      put('fin-bills', el('div', { class: 'bars' }, ...months.map((x) => el('div', { class: 'bar' + (budget && x.t > budget ? ' over' : '') }, el('span', { class: 'bl', text: x.m }),
        el('span', { class: 'bt', title: x.why || '' }, el('i', { style: 'width:' + Math.max(2, x.t / top * 100) + '%' }), budget ? el('b', { class: 'mark', style: 'left:' + (budget / top * 100) + '%' }) : null),
        el('span', { class: 'bv', text: money(x.t) })))),
        budget ? el('p', { class: 'note' }, el('span', { class: 'key' }, el('b', { class: 'tk' }), money(budget) + ' budget')) : null); }
    fill('money-charges', subs.map((s) => el('li', null, el('span', { class: 'grow' }, s.Service, el('span', { class: 'sub', text: nice(s['Next charge']) })), el('span', { class: 'pill', text: num(s.Amount) != null ? money(num(s.Amount)) : '' }))), 'Nothing in 14 days.');
    $('money-cards').closest('.card').hidden = !bal.some((x) => /credit/i.test(x.r.Kind || ''));
    fill('money-cards', bal.filter((x) => /credit/i.test(x.r.Kind || '')).sort((a, b) => a.v - b.v).map((x) => el('li', null, el('span', { class: 'grow', text: x.r.Account }), el('span', { class: 'pill warn', text: money(x.v) }))), 'None.');
    fill('money-accounts', bal.sort((a, b) => b.v - a.v).map((x) => el('li', null, el('span', { class: 'grow' }, x.r.Account, el('span', { class: 'sub', text: [x.r.Kind, x.r.Owner].filter(Boolean).join(' · ') })), el('span', { class: 'pill' + (x.v < 0 ? ' warn' : ''), text: money(x.v) }))), 'None.');
  }


  function renderBody() {
    // "Begin workout" opens PK's Workouts chat; its link lives in System > Lists (List "Link", Value "Workout chat", Meaning = URL)
    const wl = (data.lists || []).find((r) => r.List === 'Link' && r.Value === 'Workout chat' && /^https:\/\/claude\.ai\//.test(r.Meaning || ''));
    $('workout-link').href = wl ? wl.Meaning : 'https://claude.ai/new?q=' + encodeURIComponent('begin workout');
    const grid = data.todayPlan || [];
    const field = (name) => { const row = grid.find((r) => r[0] === name); return row ? row[1] : ''; };
    const week = data.week || [];
    const done = week.filter((w) => /done/i.test(w.Status || '')).length;
    const planned = week.filter((w) => !/rest/i.test(w['Plan day'] || '') && w['Plan day']).length;
    $('body-status').textContent = done + ' of ' + (planned || 4) + ' this week';
    $('body-session').textContent = field('Session') || 'Rest day';
    $('body-focus').textContent = [field('Focus'), field('Est. minutes') ? field('Est. minutes') + ' min' : '', field('Done today') === 'Yes' ? 'done ✓' : ''].filter(Boolean).join(' · ');
    const hi = grid.findIndex((r) => r[0] === 'Order');
    const ex = hi >= 0 ? grid.slice(hi + 1).filter((r) => r[1]) : [];
    $('body-ex').replaceChildren(...ex.slice(0, 12).map((r) => el('li', null, el('b', { text: r[1] }), ' ' + [r[2] && r[3] ? r[2] + ' × ' + r[3] : '', num(r[4]) ? r[4] + ' lb' : ''].filter(Boolean).join(' · '))));
    const t = todayIso();
    fill('body-week', week.map((w) => el('li', null, el('span', { class: 'grow' }, w.Session || (/rest/i.test(w['Plan day'] || '') ? 'Rest' : ''), el('span', { class: 'sub', text: nice(w.Date) })), el('span', { class: 'pill' + (/done/i.test(w.Status || '') ? ' ok' : w.Date === t ? ' warn' : ''), text: w.Status || (w.Date === t ? 'Today' : /rest/i.test(w['Plan day'] || '') ? 'Rest' : w.Date < t ? 'Missed' : 'Planned') }))));
    const rank = { Out: 0, Low: 1, 'On order': 2, 'In stock': 3 };
    const pan = (data.pantry || []).filter((r) => r.Item).sort((a, b) => (rank[a.Status] ?? 4) - (rank[b.Status] ?? 4));
    const shown = pan.filter((r) => r.Status !== 'In stock'), rest = pan.filter((r) => r.Status === 'In stock');
    fill('body-pantry', shown.map((r) => el('li', null, el('span', { class: 'grow', text: r.Item }), el('span', { class: 'pill' + (r.Status === 'Low' || r.Status === 'Out' ? ' warn' : ''), text: r.Status }))).concat(rest.length ? [el('li', { class: 'empty', text: rest.length + ' more in stock: ' + rest.slice(0, 5).map((r) => r.Item.split(',')[0]).join(', ') + (rest.length > 5 ? '…' : '') })] : []), 'Pantry is empty.');
    const ses = (data.sessions || []).slice(-8).reverse();
    fill('body-history', ses.map((s) => el('li', null, el('span', { class: 'grow' }, s.Workout, el('span', { class: 'sub', text: [nice(s.Date), s['Duration (min)'] ? s['Duration (min)'] + ' min' : '', s.Sets ? s.Sets + ' sets' : '', s.Source].filter(Boolean).join(' · ') })))), 'None yet.');
  }

  const ORDER = ['Facts to check', 'Author decisions', 'Continuity', 'Typos and slips', 'Bigger writing issues', 'Gut imagery'];
  function bookState(r) { const s = String(r.Status || '').trim(); if (/rewrite later|parked/i.test(s)) return 'Parked'; if (/^open/i.test(s) || s === '') return 'Open'; return 'Settled'; }
  function renderDev() {
    if (!has('dev')) return;
    // The dev board's Your next is tomten and Ragnar work only (Business, Life system); home chores stay on Home (PK, Dec 4 17:17)
    window.TomtenDev.render($('dev-board'), { backlog: data.backlog || [], releases: data.releases || [], tasks: data.admin || [], health: data.health || [], lists: data.lists || [], usage: data.usage || null, now: data.nowMeasures || null, live: data.live || [], switches: data.rulesSwitches || [], today: todayIso(), next: yourNext((data.admin || []).filter((r) => /^(business|life system)$/i.test(String(r.Category || '').trim()))), row: (x) => nextRow(x, false), need: needRow, checked: checkedAt() });
  }
  function renderBook() {
    const rows = (data.book || []).filter((r) => r['#'] || r['As written'] || r.Item);
    const open = rows.filter((r) => bookState(r) === 'Open').sort((a, b) => ORDER.indexOf(a.list) - ORDER.indexOf(b.list) || (num(a['#']) || 0) - (num(b['#']) || 0));
    const parked = rows.filter((r) => bookState(r) === 'Parked').length;
    $('book-status').textContent = rows.length ? (rows.length - open.length - parked) + ' of ' + rows.length + ' settled' : 'Checklist not loaded.';
    const n = open[0];
    $('book-next').textContent = n ? (n['As written'] || n.Item || n.Issue || Object.values(n).find((v) => typeof v === 'string' && v.length > 20) || '') : 'All settled.';
    $('book-where').textContent = n ? n.list + ' ' + (n['#'] || '') + (n.Page ? ' · page ' + n.Page : '') : '';
    fill('book-lists', ORDER.map((l) => { const c = open.filter((r) => r.list === l).length; return el('li', null, el('span', { class: 'grow', text: l }), el('span', { class: 'pill' + (c ? ' warn' : ' ok'), text: c ? c + ' open' : 'clear' })); }));
  }


  // ---------- The blank slate (B-096, D-072; PK Dec 6: 'blank slate', Talk the one button) ----------
  // One sentence that changes with what matters most now, in this order: the list growing faster than it closes, token
  // efficiency below its target, the one thing only PK can do (the PK queue's first line), else that all is on track.
  // Under it, a few quiet lines and cards, scored, not fixed: each gets a 'now' score from rules (off target, waiting
  // on PK) plus a habit score from the long-term memory (data.slateHabits, written by the engine from NeoHippo: taps
  // and asks around this hour in the last 28 days, each counted by its NeoHippo weight and retention, step 2b). The
  // engine's NeoHippo cards (on this day, a fact about today's plan, a recent episode) join the same pool. A card
  // shown 10+ times in 28 days and never tapped drops to a small base (step 4). What showed and every tap, with how
  // soon, go back to Memory (step 1), so the next open knows more. An assistant can put one view on top (show).
  // The ask box and Talk take anything: a question is answered with a card drawn from data the app already has plus
  // what NeoHippo recalls (the engine's 'ask' recalls first and remembers the ask and the answer); anything else is a
  // capture, as before. After Talk, the answer's one sentence is spoken (step 5).

  // Renderers (B-096 step 3): one drawing per kind, from a plain view description; no library. Shared by the slate,
  // the ask answers and assistant 'show'. A view is data, never code: { kind, title, note?, ...what its kind uses }.
  const SVGNS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); Object.entries(attrs || {}).forEach(([k, v]) => { if (v != null) n.setAttribute(k, String(v)); }); return n; };
  const fmtN = (x) => { const n = Number(x); if (!Number.isFinite(n)) return String(x == null ? '' : x); return Math.abs(n) >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(Math.round(n * 10) / 10); };
  const driveId = (u) => { const m = /\/d\/([\w-]{10,})|[?&]id=([\w-]{10,})/.exec(String(u || '')); return m ? m[1] || m[2] : ''; };
  const bigLine = (value, unit) => el('p', { class: 'v-big' }, el('b', { text: fmtN(value) }), unit ? el('span', { class: 'v-unit', text: ' ' + unit }) : null);
  const VIEWS = {
    big: (v) => [bigLine(v.value, v.unit)],
    spark: (v) => {
      const a = (v.series || []).map(Number).filter(Number.isFinite); if (a.length < 2) return [bigLine(a[0], v.unit)];
      const w = 240, h = 48, p = 4, lo = Math.min(...a), hi = Math.max(...a), sx = (i) => p + i * (w - 2 * p) / (a.length - 1), sy = (y) => (hi === lo ? h / 2 : h - p - (y - lo) * (h - 2 * p) / (hi - lo));
      const s = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'v-spark', role: 'img', 'aria-label': v.title + ': from ' + fmtN(a[0]) + ' to ' + fmtN(a[a.length - 1]) + (v.unit ? ' ' + v.unit : '') });
      s.append(svgEl('polyline', { points: a.map((y, i) => sx(i).toFixed(1) + ',' + sy(y).toFixed(1)).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
        svgEl('circle', { cx: sx(a.length - 1).toFixed(1), cy: sy(a[a.length - 1]).toFixed(1), r: 3.5, fill: 'currentColor' }));
      return [bigLine(a[a.length - 1], v.unit), s];
    },
    ring: (v) => {
      const max = Number(v.max) || 100, val = Number(v.value), f = Math.max(0, Math.min(1, val / max)), r = 26, C = 2 * Math.PI * r, low = v.target != null && val < Number(v.target);
      const s = svgEl('svg', { viewBox: '0 0 64 64', class: 'v-ring', role: 'img', 'aria-label': v.title + ': ' + fmtN(val) + ' of ' + fmtN(max) + (v.target != null ? ', target ' + fmtN(v.target) : '') });
      s.append(svgEl('circle', { cx: 32, cy: 32, r, fill: 'none', class: 'v-ring-track', 'stroke-width': 6 }),
        svgEl('circle', { cx: 32, cy: 32, r, fill: 'none', class: low ? 'v-ring-low' : 'v-ring-ok', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-dasharray': (f * C).toFixed(1) + ' ' + C.toFixed(1), transform: 'rotate(-90 32 32)' }));
      if (v.target != null) { const t = 2 * Math.PI * Math.min(1, Number(v.target) / max) - Math.PI / 2; s.append(svgEl('line', { x1: (32 + 21 * Math.cos(t)).toFixed(1), y1: (32 + 21 * Math.sin(t)).toFixed(1), x2: (32 + 31 * Math.cos(t)).toFixed(1), y2: (32 + 31 * Math.sin(t)).toFixed(1), class: 'v-ring-mark', 'stroke-width': 2 })); }
      return [el('div', { class: 'v-ringrow' }, s, el('p', { class: 'v-big' }, el('b', { text: fmtN(val) }), el('span', { class: 'v-unit', text: (v.unit ? ' ' + v.unit : '') + (v.target != null ? ' · target ' + fmtN(v.target) : '') })))];
    },
    list: (v) => [el('ul', { class: 'v-list' }, ...(v.items || []).slice(0, 8).map((i) => (typeof i === 'string' ? el('li', { text: i }) : el('li', null, i.text, i.sub ? el('span', { class: 'muted', text: ' · ' + i.sub }) : null))))],
    photo: (v) => {
      const id = driveId(v.link), a = el('a', { href: v.link, target: '_blank', rel: 'noopener', class: 'v-photo' });
      if (id) { const img = el('img', { src: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w800', alt: v.note || v.title, loading: 'lazy' }); img.addEventListener('error', () => { img.remove(); a.textContent = 'Open the photo'; }); a.append(img); }
      else a.textContent = 'Open the photo';
      return [a];
    },
    text: (v) => [el('p', { class: 'v-text', text: v.text })]
  };
  // A card: title, the kind's drawing, an optional note. tap: called on a tap (a photo opens its link as well).
  function drawView(v, tap) {
    const f = v && VIEWS[v.kind]; if (!f || !v.title) return null;
    const body = [el('p', { class: 'v-title', text: v.title }), ...f(v), v.note ? el('p', { class: 'v-note', text: v.note }) : null];
    if (!tap) return el('div', { class: 'v-card' }, ...body);
    if (v.kind === 'photo') { const box = el('div', { class: 'v-card' }, ...body); box.querySelector('a').addEventListener('click', () => tap()); return box; }
    const b = el('button', { type: 'button', class: 'v-card tap' }, ...body); b.addEventListener('click', () => tap()); return b;
  }
  window.TomtenViews = { kinds: Object.keys(VIEWS), draw: (v) => drawView(v) };

  // Views the app can draw from what it already holds, for an ask (step 3/5). Each gives a card, where a tap goes, and
  // one sentence to say after Talk. Nothing here is fetched; NeoHippo answers the rest.
  const sinceDays = (n) => addDays(todayIso(), -n);
  const ASK_VIEWS = [
    [/\b(pace|launch|clos(e|ed|ing)|backlog|shrink)/i, (G) => {
      if (!G) return null; const days = []; for (let i = 13; i >= 0; i--) days.push(sinceDays(i));
      const done = (data.backlog || []).concat(data.backlogArchive || []).map((r) => String(r['Done on'] || '').slice(0, 10));
      const series = days.map((d) => done.filter((x) => x === d).length);
      return { kind: 'spark', title: 'Rows closed a day, last 14 days', series, note: G.pct + '% of launch done · ' + String(Math.round(G.inflow * 10) / 10) + ' added a day', to: 'dev', say: 'About ' + String(Math.round(G.rate * 10) / 10) + ' closed a day, ' + G.pct + ' percent of launch done.' };
    }],
    [/\b(efficien|token|budget for claude)/i, (G) => (G && G.eff != null ? { kind: 'ring', title: 'Token efficiency', value: G.eff, target: G.effT, max: 100, to: 'dev', say: 'Efficiency is ' + G.eff + ', target ' + G.effT + '.' } : null)],
    [/\b(pantry|out of|low on|grocer|shopping|in stock)/i, () => {
      const low = (data.pantry || []).filter((r) => /^(low|out)$/i.test(String(r.Status || '').trim()));
      return low.length ? { kind: 'list', title: 'Low or out', items: low.slice(0, 8).map((r) => ({ text: r.Item, sub: String(r.Status).toLowerCase() })), to: 'today', say: low.length + ' low or out: ' + low.slice(0, 3).map((r) => r.Item).join(', ') + '.' }
        : { kind: 'text', title: 'Pantry', text: 'Nothing is low or out.', to: 'today', say: 'Nothing is low or out.' };
    }],
    [/\b(today|plan|schedule|agenda|calendar)\b/i, () => {
      const t = todayIso(), b = (data.schedule || []).filter((r) => r.Date === t && r.Block).sort((x, y) => String(x.Start).localeCompare(String(y.Start)));
      return b.length ? { kind: 'list', title: 'Today', items: b.slice(0, 8).map((r) => ({ text: r.Block, sub: r.Start })), to: 'today', say: b.length + ' blocks today, starting with ' + b[0].Block + '.' } : null;
    }],
    [/\b(to-?dos?|tasks?|needs? me|what do i (have|need)|on my list)\b/i, () => {
      const open = (data.admin || []).filter((r) => r.ID && /^(needs action|to do|in progress)$/i.test(String(r.Status || '').trim()) && !/^claude$/i.test(String(r['Who does it'] || '').trim()));
      const due = open.sort((x, y) => String(x.Due || '9999').localeCompare(String(y.Due || '9999')));
      return due.length ? { kind: 'list', title: 'Yours to do', items: due.slice(0, 6).map((r) => ({ text: r.Item, sub: r.Due || r.Status })), to: 'today', say: due.length + ' open. First: ' + due[0].Item + '.' } : null;
    }],
    [/\b(money|balance|net worth|accounts?|savings)\b/i, () => {
      const v = (data.balances || []).map((r) => num(r.Balance)).filter((x) => x != null); if (!v.length) return null;
      const tot = v.reduce((a, b) => a + b, 0); return { kind: 'big', title: 'Balances, all accounts', value: Math.round(tot), unit: 'USD', to: 'money', say: 'About ' + fmtN(Math.round(tot)) + ' dollars across your accounts.' };
    }],
    [/\b(speed|slow|fast|load|open(ing)? time)\b/i, () => {
      const s = (data.health || []).filter((r) => r.Indicator === 'Speed: open (ms)' && r.Value !== '').sort((x, y) => String(x.Date).localeCompare(String(y.Date))).slice(-14).map((r) => Number(r.Value) / 1000).filter(Number.isFinite);
      return s.length >= 2 ? { kind: 'spark', title: 'App open time, by day', series: s, unit: 's', to: 'dev', say: 'The app opens in about ' + fmtN(s[s.length - 1]) + ' seconds.' } : null;
    }]
  ];
  const ASKY = /\?\s*$|^(what|what's|whats|when|where|who|how|why|which|show|tell me|did|do|does|is|are|was|were|have|has|can|could|remind me|find|list|any|pull up|bring up)\b/i;
  // Ragnar's voice (PK Dec 6 20:05: the phone's own voice): Apple's 'Grandpa' when the device has it, else the lowest
  // English male voice it has, slowed and pitched down a little
  let ragnarVoice = null;
  const pickVoice = () => { try { const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang) && v.localService !== false); ragnarVoice = vs.find((v) => /grandpa/i.test(v.name)) || vs.find((v) => /\b(rocko|fred|ralph|reed|eddy|daniel|aaron|arthur|gordon)\b/i.test(v.name)) || vs.find((v) => /male/i.test(v.name)) || null; } catch (_) { ragnarVoice = null; } };
  try { if (window.speechSynthesis) { pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); } } catch (_) {}
  // iOS speaks from script only after a tap has spoken in this page; build 104 unlocked and then cancelled in the same
  // tap, so Ragnar's answer was never heard (PK 22:02). Now: unlock once with a silent word, never cancel the unlock,
  // and if his voice has not started 1.5 s after an answer, his words show on screen instead.
  // Build 106 (PK 22:06: nothing heard, nothing seen): each step of a talk turn leaves a short trail in Memory through the
  // view report (source 'app tap'), so a failure on the iPhone can be read without the phone in hand
  // CTO Dec 7: the trail is for finding where a talk turn fails; routine steps each became a NeoHippo Memory row (about
  // five a turn, kept for good). Failures always go; routine steps only for the first 3 turns of each build on a device.
  const TRAIL_FAIL = /fail|error|silent|no answer|nothing|refus|didn/i;
  const trailOk = (step) => { if (TRAIL_FAIL.test(step)) return true; try { const k = 'life.trailN.' + BUILD, n = Number(localStorage.getItem(k) || 0); if (/^mic on/.test(step)) localStorage.setItem(k, String(n + 1)); return n < 3; } catch (_) { return false; } };
  const trail = (step) => { try { if (trailOk(String(step)) && (data && data.can || []).includes('view')) post({ action: 'view', view: 'slate', tapped: 'voice: ' + String(step).slice(0, 60), shown: ['build ' + BUILD] }).catch(() => {}); } catch (_) {} };
  let voiceUnlocked = false;
  const gnomeSilent = () => { const b = $('slate-talk'); return !(b && b.classList.contains('speaking')); }; // the unlock word is silent; only cut Ragnar off mid-sentence
  // Build 111 (PK 22:55: 'We need a real voice'): the engine sends Ragnar's answer as a small MP3 (ElevenLabs) and one
  // audio element plays it. iOS lets a page play sound from script only on an element that a tap has already played,
  // so each tap plays a moment of silence on it. A media element is also heard with the ringer off. No MP3 (no key, the
  // daily cap, an error) or a refused play falls back to the device's own voice.
  const ragAudio = (() => { try { const a = new Audio(); a.preload = 'auto'; a.setAttribute('playsinline', ''); return a; } catch (_) { return null; } })();
  const SILENCE = (() => { const n = 800, b = new Uint8Array(44 + n), dv = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true); b.fill(128, 44);
    let t = ''; b.forEach((c) => { t += String.fromCharCode(c); }); return 'data:audio/wav;base64,' + btoa(t); })();
  let audioUnlocked = false, audioBusy = false;
  const unlockAudio = () => { if (audioUnlocked || audioBusy || !ragAudio || slateQuiet()) return; try { ragAudio.src = SILENCE; const pr = ragAudio.play(); if (pr && pr.then) pr.then(() => { audioUnlocked = true; }).catch(() => {}); else audioUnlocked = true; } catch (_) {} };
  let voiceStopped = 0; const voiceRetried = new Set();
  const stopVoice = () => { try { if (ragAudio && audioBusy) { voiceStopped = Date.now(); voiceQ.list = []; voiceQ.then = null; ragAudio.pause(); audioBusy = false; } } catch (_) {} };
  const playVoice = (b64, s, then) => {
    if (!b64 || !ragAudio || slateQuiet()) { speak(s, then); return; }
    let done = false; const fall = (why) => { if (done) return; done = true; audioBusy = false; trail('his voice failed: ' + why); speak(s, then); };
    try {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
      document.body.classList.add('slate-words'); audioBusy = true;
      ragAudio.onended = () => { if (done) return; done = true; audioBusy = false; gnome(''); if (then) then(); };
      ragAudio.onerror = () => fall('audio error');
      ragAudio.src = 'data:audio/mpeg;base64,' + b64;
      const pr = ragAudio.play(); gnome('speaking');
      if (pr && pr.then) pr.then(() => trail('spoke in his own voice')).catch((e) => fall(String(e && e.name || 'refused')));
    } catch (e) { fall('threw'); }
  };
  // B-112 (PK Dec 7 07:00: 'instant recall and inference and creation of the audio and/or visual answers'): Ragnar's
  // answer streams from the ragnar-ask function. Words appear as they are written; each sentence's MP3 arrives on its own
  // and plays in turn, so he starts talking after the first sentence. One queue on the same unlocked audio element.
  const voiceQ = { list: [], playing: false, ended: false, any: false, failed: false, then: null };
  const voiceQReset = () => { voiceQ.list = []; voiceQ.playing = false; voiceQ.ended = false; voiceQ.any = false; voiceQ.failed = false; voiceQ.then = null; };
  const voiceQNext = () => {
    const b = voiceQ.list.shift();
    if (!b) { voiceQ.playing = false; if (voiceQ.ended && voiceQ.then) { const t = voiceQ.then; voiceQ.then = null; audioBusy = false; gnome(''); t(); } return; }
    voiceQ.playing = true; audioBusy = true; gnome('speaking'); document.body.classList.add('slate-words');
    try {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
      ragAudio.onended = voiceQNext; ragAudio.onerror = () => { voiceQ.failed = true; voiceQNext(); };
      ragAudio.src = 'data:audio/mpeg;base64,' + b; const pr = ragAudio.play();
      // PK Dec 7 10:42-10:44 ('cuts off'; trail 'his voice failed: AbortError'): a play interrupted by the next load or a
      // pause dropped his whole voice and the phone's own voice took over mid-answer. Interrupted on purpose (PK tapped): stay
      // quiet. Interrupted by anything else: try the same sentence once more before giving up.
      if (pr && pr.catch) pr.catch((e) => { const why = String(e && e.name || 'refused');
        if (why === 'AbortError' && Date.now() - voiceStopped < 1500) { voiceQ.list = []; voiceQ.playing = false; return; }
        if (why === 'AbortError' && !voiceRetried.has(b)) { voiceRetried.add(b); trail('his voice was interrupted, once more'); setTimeout(() => { voiceQ.list.unshift(b); voiceQ.playing = false; voiceQNext(); }, 150); return; }
        voiceQ.failed = true; trail('his voice failed: ' + why); voiceQ.list = []; voiceQNext(); });
    } catch (_) { voiceQ.failed = true; voiceQ.list = []; voiceQNext(); }
  };
  const voiceQAdd = (b64) => { if (!ragAudio || slateQuiet() || voiceQ.failed) return; voiceQ.list.push(b64); voiceQ.any = true; if (!voiceQ.playing) voiceQNext(); };
  // after the stream: play out what is queued, then listen again; no sound came (quiet, no key, a refused play): the phone's own voice
  const voiceQFinish = (s, then) => {
    voiceQ.ended = true;
    if (!voiceQ.any || voiceQ.failed) { voiceQReset(); speak(s, then); return; }
    if (voiceQ.playing) voiceQ.then = then || null; else { audioBusy = false; gnome(''); if (then) then(); }
  };
  let askWarmAt = 0;
  const askWarm = () => { const u = data && data.askUrl; if (!u || HOSTED || Date.now() - askWarmAt < 240000) return; askWarmAt = Date.now();
    fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: conn().key, warm: true }) }).catch(() => {}); };
  // POST to ragnar-ask and read its Server-Sent Events. on(event, data) for memories, delta, reset, audio; resolves with 'done'.
  async function askStream(body, on) {
    const u = data && data.askUrl; if (!u || HOSTED) throw new Error('no stream');
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ k: conn().key }, body)) });
    if (!r.ok || !r.body) throw new Error('stream ' + r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', done = null;
    for (;;) {
      const { value, done: end } = await rd.read(); if (end) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) !== -1) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = (/^event: (.+)$/m.exec(chunk) || [])[1], line = (/^data: (.*)$/m.exec(chunk) || [])[1]; if (!ev || line == null) continue;
        let d = null; try { d = JSON.parse(line); } catch (_) { continue; }
        if (ev === 'error') throw new Error(d && d.error || 'stream error');
        if (ev === 'done') done = d; else on(ev, d);
      }
    }
    if (!done) throw new Error('stream ended early');
    return done;
  }
  const unlockVoice = () => { unlockAudio(); if (voiceUnlocked || slateQuiet() || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); voiceUnlocked = true; } catch (_) {} };
  const speak = (s, then, again) => {
    if (!s || slateQuiet() || !window.speechSynthesis || !window.SpeechSynthesisUtterance) { if (then) then(); return; }
    let started = false;
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(s); u.onstart = () => { started = true; gnome('speaking'); trail('spoke with ' + (ragnarVoice ? ragnarVoice.name : 'the default voice') + ', sound ' + (navigator.audioSession ? navigator.audioSession.type : 'unset')); }; u.addEventListener('end', () => { gnome(''); if (then) then(); });
      u.addEventListener('error', (e) => { const why = e && e.error || ''; gnome(''); trail('voice error ' + why + (again ? ' (second try)' : ''));
        // build 107 on the iPhone: the mic coming back on cut Ragnar off ('canceled') before a word was heard. Say it once more, with no mic.
        if (!again && /cancel|interrupt/.test(why)) setTimeout(() => speak(s, null, true), 600); else document.body.classList.add('slate-words'); });
      if (ragnarVoice) u.voice = ragnarVoice; u.rate = 1.08; u.pitch = 1; // PK 22:55: 'extremely slow'. The phone's own voice at its natural pitch, a little brisk, until he has a real one
      // iOS keeps the sound in 'record' mode after the mic (quiet, through the earpiece, or not at all: PK 22:45, build 108,
      // 'spoke' with nothing heard). Put it back on the speaker before he talks. Until PK has heard him, his words show too.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
      document.body.classList.add('slate-words'); // PK 22:53: 'I still need to see text of his answers', on every device, heard or not
      speechSynthesis.speak(u);
      setTimeout(() => { if (!started) { document.body.classList.add('slate-words'); gnome(''); trail('silent, voices ' + (speechSynthesis.getVoices() || []).length + ', unlocked ' + voiceUnlocked); } }, 1500);
    } catch (_) { document.body.classList.add('slate-words'); if (then) then(); }
  };
  const TOUCH = 'ontouchend' in document || navigator.maxTouchPoints > 0;
  let slateListen = null; // set by Talk: listen again after an answer, as the glasses do
  const clipT = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : String(s));
  function slateGlance() { return window.TomtenDev && (data.backlog || []).length ? window.TomtenDev.glance({ backlog: data.backlog || [], releases: data.releases || [], tasks: data.admin || [], health: data.health || [], lists: data.lists || [], today: todayIso() }) : null; }
  const VIEW_NAMES = ['pace', 'efficiency', 'pantry', 'today', 'to-dos', 'money', 'app speed']; // ASK_VIEWS in order
  function viewsOnOffer() { const G = slateGlance(), out = {}; ASK_VIEWS.forEach(([, f], i) => { try { const v = f(G); if (v && v.kind !== 'text') out[VIEW_NAMES[i]] = v; } catch (_) {} }); return out; }
  function askLocal(text) { const G = slateGlance(); for (const [re, f] of ASK_VIEWS) if (re.test(text)) { try { const v = f(G); if (v) return v; } catch (_) {} } return null; }
  function memView(mems) {
    if (!mems.length) return null;
    const pic = mems.find((x) => driveId(x.link));
    if (pic) return { kind: 'photo', title: 'From memory · ' + String(pic.when || '').slice(0, 10), link: pic.link, note: clipT(pic.text, 200) };
    if (mems.length === 1) return { kind: 'text', title: 'From memory · ' + String(mems[0].when || '').slice(0, 10), text: clipT(mems[0].text, 300) };
    return { kind: 'list', title: 'From memory', items: mems.slice(0, 3).map((x) => ({ text: clipT(x.text, 140), sub: String(x.when || '').slice(0, 10) })) };
  }
  // Morph (PK Dec 6 17:52: 'Talk the only button, the display morphing'): an answer takes over the whole slate: the
  // sentence becomes the answer's one sentence and the lines become its cards. It holds 90 s (refreshes don't wipe
  // it), then the slate goes back to home by itself; saying 'home' or 'never mind' goes back at once.
  let slateAnswerKey = '', slateAnswerUntil = 0, slateHomeTimer = null;
  const SLATE_HOLD_MS = 90000;
  // PK Dec 6 21:36: the screen is the tomten; Ragnar answers out loud, and only a picture worth showing comes up on
  // screen (a chart, a list from the sheets, a photo, a link to copy). What PK is saying shows while he says it. In
  // 'quiet' mode, or with no voice on the device, the words show too, since nothing is spoken.
  const slateTalks = () => !slateQuiet() && !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  const visual = (n) => { if (n) n.dataset.visual = '1'; return n; };
  const gnome = (state) => { const b = $('slate-talk'); if (!b) return; ['listening', 'thinking', 'speaking'].forEach((c) => b.classList.toggle(c, c === state)); };
  function slateMorph(say, nodes, hold, heard) {
    slateAnswerUntil = Date.now() + (hold || SLATE_HOLD_MS); document.body.classList.add('answering');
    const show = nodes.filter(Boolean).filter((n) => !slateTalks() || (n.dataset && n.dataset.visual === '1'));
    $('slate-hello').textContent = heard ? '“' + heard + '”' : ''; $('slate-say').textContent = say; put('slate-show'); put('slate-lines', ...show);
    document.body.classList.toggle('slate-visual', show.length > 0); document.body.classList.toggle('slate-words', !slateTalks()); // speak() shows the words if the voice never starts
    clearTimeout(slateHomeTimer); slateHomeTimer = setTimeout(slateHome, hold || SLATE_HOLD_MS);
  }
  function slateHome() {
    slateAnswerUntil = 0; slateAnswerKey = ''; slateLast = ''; slateConvo = []; clearTimeout(slateHomeTimer); document.body.classList.remove('answering', 'slate-visual'); gnome('');
    if (data) renderSlate();
  }
  // Like the glasses in The Hayward Fault (PK Dec 6 18:15): it opens on a greeting and one question, answers by
  // taking over the whole view, says it plainly, then asks if there's anything else and listens again; a follow-up
  // ('what about last year?', 'no, earlier') builds on the last question. 'Quiet' answers on screen only.
  let slateLast = '', slateConvo = []; // p41: the conversation so far (cleared on 'never mind' or when the slate goes home)
  const slatePlaceNorm = (x) => String(x || '').toLowerCase().replace(/[’']s\b/g, '').replace(/\b(the|my|our|in|on|at|tv|telly|screen|display|monitor|tablet|ipad|mac|speaker)\b/g, ' ').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); // same as the engine's pkPlace_
  const SLATE_FOLLOW = /^(and|also|what about|how about|more|earlier|later|before that|after that|then|no\b|not that|the one|show me more|older|newer|why)\b/i;
  const SLATE_UP = /^(what'?s up|anything( new)?|what'?s new|surprise me|catch me up|brief me|how are we doing|status|what matters( now)?|what needs me)\??[.!]?$/i;
  const slateQuiet = () => store.get('life.slateQuiet') === '1';
  const SLATE_NAV = /^(?:open|go to|take me to|switch to)\s+(?:the\s+|my\s+)?(.+?)[.!]?$/i;
  async function slateInput(raw, spoken) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim(); if (!text) return;
    const can = data.can || [], say = (s) => { if (spoken) speak(s); };
    if (/^(home|back|never ?mind|cancel|clear|go home|that'?s all|no thanks|nothing)[.!]?$/i.test(text)) { slateHome(); return; }
    if (/^(use your (own )?ears|better listening( on)?|use ragnar'?s ears)[.!]?$/i.test(text)) { store.set('life.ears', '1'); slateMorph('I’ll listen with my own ears from now on.', [], 6000, text); say('Very well, my own ears it is.'); return; }
    if (/^(use the phone'?s (own )?(ears|listening)|better listening off|stop using your ears)[.!]?$/i.test(text)) { store.set('life.ears', '0'); slateMorph('Back to the phone’s own listening.', [], 6000, text); say('Back to the phone’s ears.'); return; }
    if (/^(quiet|be quiet|stop talking|don'?t talk|mute|text only|2d only|no voice)\b/i.test(text)) { store.set('life.slateQuiet', '1'); try { speechSynthesis.cancel(); } catch (_) {} slateMorph('Quiet. I’ll answer on screen only.', [], 6000, text); return; }
    if (/^(talk to me|speak|voice on|out loud|unmute|talk again)\b/i.test(text)) { store.del('life.slateQuiet'); slateMorph('I’ll answer out loud again.', [], 6000, text); say('I’ll answer out loud again.'); return; }
    // K-104: tomten follows PK. Where he is, whether to follow, and making a screen or microphone for a place
    let hm = /^(?:i'?m|i am|we'?re|we are)\s+(?:in|at)\s+(?:the\s+|my\s+)?(.+?)[.!]?$/i.exec(text);
    if (hm && can.includes('here')) { try { await post({ action: 'here', place: hm[1] }); slateMorph('Got it. You’re in the ' + hm[1] + '.', [], 6000, text); say('Got it.'); } catch (e) { slateMorph('That didn’t work.', [], 6000, text); } load(true); return; }
    if (/^(i'?m (heading |going )?out|i'?m leaving|leaving( now)?|i left|heading out)\b/i.test(text) && can.includes('here')) { await post({ action: 'here', away: true }).catch(() => {}); slateMorph('Got it. Nothing follows you until you’re back.', [], 6000, text); say('Got it.'); return; }
    // The devices: list them, switch one off (the key stops at once; two words, like the System screen's two taps)
    const devs = () => (data.access || []).filter((k) => (k.scope === 'show' || k.scope === 'tell') && /^active$/i.test(String(k.status || '')));
    if (/^(what|which|list|show( me)?)\s+(my\s+|the\s+)?(screens|devices|displays|tvs|microphones|mics|tags|sensors)\b|^(my\s+)?(screens|devices)\??$/i.test(text) && data.access) {
      const d = devs(), ago = (t) => (t ? 'last seen ' + t : 'not used yet');
      slateMorph(d.length ? d.length + (d.length === 1 ? ' device.' : ' devices.') : 'No screens or microphones yet. Say “add a screen in the living room”.',
        d.length ? [visual(drawView({ kind: 'list', title: 'Your devices', items: d.map((k) => ({ text: k.key + (k.scope === 'show' ? ' screen' : ' microphone or tag'), sub: ago(k.last) })) }))] : [], 0, text); speak(d.length ? d.length + ' devices. Say switch off and its name to stop one.' : 'No screens or microphones yet.');
      return;
    }
    hm = /^(?:switch off|turn off|remove|forget|disconnect|unpair)\s+(?:the\s+|my\s+)?(.+?)\s+(screen|tv|display|tablet|monitor|microphone|mic|speaker|tag|sensor|button|shortcut)[.!]?$/i.exec(text);
    if (hm && can.includes('revoke')) {
      const want = hm[1].toLowerCase().trim(), kind = /screen|tv|display|tablet|monitor/i.test(hm[2]) ? 'show' : 'tell';
      const hit = devs().filter((k) => k.scope === kind && String(k.key).toLowerCase() === want);
      if (hit.length !== 1) { slateMorph('I can’t find the ' + hm[1] + ' ' + hm[2] + '.', [], 8000, text); say('I can’t find that one.'); return; }
      try { await post({ action: 'revoke', label: hit[0].key }); slateMorph('The ' + hit[0].key + ' ' + hm[2] + ' is switched off.', [], 8000, text); say('Switched off.'); load(true); }
      catch (e) { slateMorph('That didn’t switch off: ' + String(e.message).replace(/^refused: /, ''), [], 8000, text); }
      return;
    }
    // A device with the full app (PK's Mac, an iPad) can be a room's screen too: 'this is the office'
    hm = /^this is (?:the |my )?(.+?)(?:\s+(?:screen|mac|ipad|tablet|display|tv))?[.!]?$/i.exec(text);
    if (hm && !/^(it|that|all|wrong|right|good|great|fine)$/i.test(hm[1])) { store.set('life.place', hm[1]); slateMorph('This is the ' + hm[1] + ' now. What follows you here shows here.', [], 8000, text); say('Got it.'); return; }
    if (/^(follow me|stop following me|don'?t follow me)\b/i.test(text) && can.includes('here')) {
      const on = /^follow/i.test(text); await post({ action: 'here', follow: on }).catch(() => {});
      const sent = on ? 'I’ll follow you to whatever screen is in the room you’re in.' : 'I’ll stay on your phone.'; slateMorph(sent, [], 8000, text); say(sent); return; }
    hm = /^(?:add|set up|make|pair|connect)\s+(?:a\s+|an\s+|this\s+|the\s+)?(screen|tv|display|tablet|monitor|microphone|mic|speaker|tag|nfc tag|sensor|button|shortcut|arrival)\s+(?:in|for|at)\s+(?:the\s+|my\s+)?(.+?)[.!]?$/i.exec(text);
    if (hm && can.includes('device')) {
      const kind = /screen|tv|display|tablet|monitor/i.test(hm[1]) ? 'show' : 'tell', place = hm[2].replace(/\b\w/g, (c) => c.toUpperCase());
      try {
        const [, key, eng] = String(await post({ action: 'device', kind, place })).split(' ');
        const tellUrl = (eng || conn().url) + '?api=tell&k=' + key;
        const link = kind === 'show' ? location.origin + location.pathname + '#surface&su=' + encodeURIComponent(eng || conn().url) + '&sk=' + key : tellUrl;
        const share = () => { if (navigator.share) navigator.share({ title: 'tomten · ' + place, url: link }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(link).catch(() => {}); };
        const steps = kind === 'show' ? [] : [drawView({ kind: 'list', title: 'In the Shortcuts app (2 minutes)', items: [
          { text: 'Automation › New › Arrive (' + place + ') or NFC (tap the tag)', sub: 'or Leave, with false below' },
          { text: 'Add “Get Contents of URL”, paste the link', sub: 'Method POST, Request Body JSON' },
          { text: 'Add the field here = true', sub: 'it says only that you’re in ' + place },
          { text: 'Run Immediately, then Done', sub: 'no to-do is made; words go in a text field instead' }] })];
        slateMorph(kind === 'show' ? 'Open this on the ' + place + ' screen.' : 'Tap to copy the ' + place + ' link, then make the Shortcut.', [visual(drawView({ kind: 'text', title: kind === 'show' ? 'Tap to send it (AirDrop, Messages) · shown once' : 'Tap to copy · shown once', text: link }, share)), ...steps.map(visual)], 300000, text);
        load(true);
      } catch (e) { slateMorph('That didn’t work: ' + String(e.message).replace(/^refused: /, ''), [], 8000, text); }
      return;
    }
    const nav = SLATE_NAV.exec(text);
    if (nav || /^(everything( else)?|all (the )?tabs|show (me )?everything)[.!]?$/i.test(text)) {
      if (!nav || /everything|tabs/i.test(nav[1])) { slateHome(); go('today', true); return; }
      const m = SLATE_GO.find((x) => x[0].test(nav[1])); if (m && has(m[1])) { slateHome(); go(m[1], true); return; }
    }
    const anyElse = () => null; // Ragnar asks by listening again, not with a line
    // On a phone or tablet the mic and the speaker fight over the sound: listening again by itself cut his answer off
    // (PK 22:19, build 107: 'voice error canceled', 'mic error audio-capture'). There, PK taps the tomten to reply.
    // PK Dec 7 08:24: 'Needs to run continuously til someone ends the live convo': after every spoken answer the mic opens again, on
    // phones too, until he says he's done ('that's all', 'bye') or says nothing for one turn
    const listenAgain = () => { if (spoken && slateListen && slateAnswerUntil > Date.now()) slateListen(true); };
    if (SLATE_UP.test(text)) { // the glance: what the pool scores highest now (rules, habits, NeoHippo cards)
      const P = slatePool(), top = P.cards.slice(0, 4);
      const told = [P.say].concat(top.filter((c) => !c.mem && c.draw).map((c) => { const d = el('span', null, ...c.draw()); return d.textContent; })).concat(top.filter((c) => c.mem).map((c) => c.mem.title + ': ' + c.mem.text)).slice(0, 4).join('. ');
      slateMorph(told, top.map((c) => { const n = slateCardEl(c, P); return c.mem && driveId(c.mem.link) ? visual(n) : n; }), 0, text); slateReport([P.sayKey].concat(top.map((c) => c.key)));
      speak(told, listenAgain); return;
    }
    // PK Dec 6 21:50: everything goes to Ragnar unless it is plainly something to log ('Hi Ragnar' had become a to-do)
    const CAPTURE = /^(add|put|remind me|remember( that| to)?|note( that)?|todo|to-?do|log|buy|book|schedule|cancel my|we'?re out|we are out|i'?m out|out of|low on|we'?re low|running low|used the last|i ate|i had|we had|ate |had |weigh-?in|weight |i weigh|drank|finished)\b/i;
    if (CAPTURE.test(text) && !(slateLast && SLATE_FOLLOW.test(text))) { // a capture: the private list, through the same recognizer as before (B-095 3b)
      slateMorph('Got it…', [], 0, text); gnome('thinking');
      try {
        const t = String(await post({ action: 'todo', text, private: true })), m = /^ok said: (.+)$/.exec(t), said = m ? m[1] : 'Got it. It’s on your list.';
        slateMorph(said, [], 15000, text); speak(said); load(true);
      } catch (e) { const why = 'That didn’t send.'; slateMorph(why, [drawView({ kind: 'text', title: String(e.message).replace(/^refused: /, ''), text })], 0, text); say(why); throw e; }
      return;
    }
    const tgt = /^(.*)\b(?:on|to|in)\s+(?:the\s+|my\s+)?(\p{L}+(?: \p{L}+){0,3}?)\s+(?:tv|screen|display|monitor|tablet)\b(.*)$/iu.exec(text), place = tgt ? tgt[2] : '';
    const asked = tgt ? (tgt[1] + ' ' + tgt[3]).replace(/\s+([?.!])/g, '$1').replace(/\s+/g, ' ').trim() : text;
    const q = slateLast && SLATE_FOLLOW.test(asked) ? slateLast + '. ' + asked : asked;
    const local = askLocal(asked) || (q !== asked ? askLocal(q) : null), key = 'ask: ' + asked.slice(0, 40); slateAnswerKey = key; slateLast = q;
    // p41: a view shows at once only when PK asks to see something; otherwise Ragnar decides, from the views on offer
    const direct = /^(show|pull up|bring up|put up|display|let me see|open up)\b/i.test(asked), offer = viewsOnOffer();
    const tapLocal = local ? () => { slateTap(key, local.to); } : null, cards = () => (local && direct && local.kind !== 'text' ? [visual(drawView(local, tapLocal))] : []);
    slateMorph(local && direct ? local.say : 'Looking…', cards(), 0, text); gnome('thinking'); // PK Dec 7 08:24: a phone-side guess shown first ('13 blocks today' for food) made no sense
    let mems = [], rag = null, askFailed = false;
    let streamed = false; // B-112: the answer came from ragnar-ask (its sound is already queued)
    const askBody = { q: data.askUrl && !HOSTED ? asked : q, voice: !slateQuiet(), local: !!local, history: slateConvo.slice(-6), views: Object.keys(offer), shown: local ? local.kind + ': ' + local.title + (local.say ? ' (' + local.say + ')' : '') : '' };
    if (can.includes('ask') && data.askUrl && !HOSTED) {
      voiceQReset(); let words = '';
      try {
        const t0 = performance.now(); let first = 0;
        const d = await askStream(askBody, (ev, x) => {
          if (slateAnswerKey !== key) return;
          if (ev === 'memories') mems = Array.isArray(x.list) ? x.list : [];
          else if (ev === 'delta') { if (!first) { first = Math.round(performance.now() - t0); trail('first word ' + first + ' ms'); } words += x.t || ''; $('slate-say').textContent = words; document.body.classList.add('slate-words'); gnome('speaking'); }
          else if (ev === 'reset') { words = ''; $('slate-say').textContent = 'Looking…'; }
          else if (ev === 'audio' && x.b64) voiceQAdd(x.b64);
        });
        rag = d && d.say ? d : null; streamed = !!rag; if (!rag) { trail('stream empty' + (d && d.skipped ? ': ' + d.skipped : '')); voiceQReset(); }
      } catch (e) { trail('stream failed: ' + String(e && e.message || e).slice(0, 40)); voiceQReset(); mems = []; rag = null; streamed = false; }
    }
    if (can.includes('ask') && !streamed) {
      try { const t = String(await post(Object.assign({ action: 'ask' }, askBody))); const j = JSON.parse(t.replace(/^ok /, '')); mems = Array.isArray(j.memories) ? j.memories : []; rag = j.ragnar && j.ragnar.say ? j.ragnar : null; } catch (_) { mems = []; askFailed = true; }
    } else if (can.includes('view')) post({ action: 'view', view: 'slate', asked: q }).catch(() => {});
    if (slateAnswerKey !== key) return; // a newer ask took the screen
    // p34: Ragnar read what came back and answers in his own words; the memories he used fold away under 'How I know'
    const mv = memView(mems), sentence = rag ? rag.say : local ? local.say : mv ? (mems.length > 1 ? 'Here’s what I’ve dug up.' : clipT(mems[0].text, 160)) : askFailed ? 'Can’t reach my memory just now. Try me again in a minute.' : 'I’ve got nothing on that. Nothing.'; // CTO Dec 7: an engine error is not 'nothing'
    const used = rag ? mems.filter((x) => (rag.used || []).includes(x.id)) : [], how = rag && used.length ? (() => {
      const b = el('button', { type: 'button', class: 'slate-else slate-how', 'aria-expanded': 'false', text: 'How I know · ' + used.length + (used.length === 1 ? ' memory' : ' memories') });
      b.addEventListener('click', () => { b.replaceWith(drawView(memView(used))); }); return b; })() : null;
    const ragCard = rag && rag.answer && rag.answer !== rag.say ? drawView({ kind: 'text', title: 'Ragnar', text: rag.answer }) : null;
    const pic = mems.find((x) => driveId(x.link)), picCard = pic ? visual(drawView({ kind: 'photo', title: String(pic.when || '').slice(0, 10), link: pic.link, note: clipT(pic.text, 140) })) : null;
    trail(rag ? 'answer received' : askFailed ? 'ask failed' : 'no answer from Ragnar');
    // Ragnar's pick: a view on offer, or a memory's photo
    let pick = null;
    if (rag && rag.show) { const ph = /^photo\s+(\S+)/.exec(rag.show), m = ph && mems.find((x) => x.id === ph[1]);
      if (m) pick = visual(drawView({ kind: 'photo', title: String(m.when || '').slice(0, 10), link: m.link, note: clipT(m.text, 140) }));
      else if (offer[rag.show]) { const v = offer[rag.show]; pick = visual(drawView(v, () => slateTap('ragnar: ' + rag.show, v.to))); } }
    slateConvo.push({ q: asked, a: sentence }); if (slateConvo.length > 6) slateConvo.shift();
    gnome(''); slateMorph(place ? sentence + ' On the ' + place + ' screen.' : sentence, rag ? [...cards(), pick, ragCard, how] : [...cards(), picCard || (mv ? drawView(mv) : null)], 0, text);
    // K-104: the answer goes to the screen in the room PK is in (follow), or to the one he named
    const fv = local && direct ? Object.assign({}, local) : rag && rag.show && offer[rag.show] ? Object.assign({}, offer[rag.show]) : rag ? { kind: 'text', title: 'Ragnar', text: rag.answer } : mv; if (fv) { delete fv.to; delete fv.say; }
    if (fv && can.includes('show') && can.includes('here')) post({ action: 'show', view: fv, say: sentence, minutes: 15, echo: true, place: place || undefined, follow: !place }).catch(() => {});
    const spokenLine = rag ? rag.say : local ? local.say : mv ? clipT(mems[0].text, 160) : sentence;
    if (streamed) voiceQFinish(spokenLine, listenAgain); // B-112: his sentences are already playing in turn
    else playVoice(rag && rag.audio, spokenLine, listenAgain); // PK: 'I want to hear him respond'
  }
  window.TomtenSlate = { input: (t) => slateInput(t, false), home: () => slateHome() }; // canary hook (slate-test)

  let slateShownAt = 0, slateTold = '';
  const SLATE_GO = [[/gift/i, 'pscreen'], [/money|spend|budget|balance/i, 'money'], [/meal|dinner|pantry|food|weight|workout|body/i, 'body'], [/today|plan|schedule|to-?do/i, 'today'], [/pace|efficien|launch|dev|backlog/i, 'dev'], [/home|house/i, 'home']];
  function slateTap(key, to) {
    const ms = slateShownAt ? Math.round(performance.now() - slateShownAt) : null;
    if ((data.can || []).includes('view')) post({ action: 'view', view: 'slate', tapped: key, ms, shown: slateTold.split(' | ').filter(Boolean) }).catch(() => {});
    if (to) go(has(to) ? to : 'today', true);
  }
  // The pool: every card the slate could show, scored by rules (off target, waiting on PK) plus habits from NeoHippo
  // (taps and asks around this hour, by weight and retention), with NeoHippo's own cards (step 2b); a card shown 10+
  // times and never tapped drops (step 4). The home no longer lists them (the glasses show nothing until asked):
  // 'what's up' draws the top four.
  function slatePool() {
    const G = slateGlance();
    const r1 = (x) => String(Math.round(x * 10) / 10).replace(/\.0$/, '');
    const q0 = (data.pkQueue || [])[0], q0t = q0 && String(q0.line || '').replace(/^[A-Za-z]+-[\w-]+:\s*/, '').replace(/\s*\(time not given[^)]*\)/, '').trim();
    const growing = G && G.net <= 0 && G.inflow > 0, effLow = G && G.eff != null && G.eff < G.effT;
    const tidy = (x) => String(x || '').replace(/\s*\(([^)]*)\)\s*/g, ' · $1 ').replace(/\s+/g, ' ').replace(/[ ·.]+$/, '').trim();
    let say = q0t ? 'One thing needs you.' : 'All on track. Nothing needs you.', sayKey = q0t ? 'sentence: needs you' : 'sentence: on track';
    if (growing) { say = G.net < 0 ? 'The list is growing faster than it closes.' : 'The list isn’t shrinking yet.'; sayKey = 'sentence: list growing'; }
    else if (effLow) { say = 'Efficiency is under its target.'; sayKey = 'sentence: efficiency low'; }
    const H = data.slateHabits && !data.slateHabits.error ? data.slateHabits : { taps: {}, asks: [] }, hr = new Date().getHours(), S = H.stats || {};
    const near = (arr) => !arr ? 0 : (arr[hr] || 0) + 0.5 * ((arr[(hr + 23) % 24] || 0) + (arr[(hr + 1) % 24] || 0));
    const habit = (key) => Math.min(3, 0.6 * near((H.taps || {})[key]));
    const ever = (key) => (H.taps || {})[key] ? H.taps[key].reduce((a, b) => a + b, 0) : 0;
    const ignored = (key) => !!S[key] && S[key].shown >= 10 && !S[key].tapped; // step 4: shown 10+ times in 28 days, never tapped
    const base = (key) => (ignored(key) ? 0.2 : Object.keys(H.taps || {}).length && !ever(key) ? 0.5 : 1);
    const cards = [];
    if (q0t) cards.push({ key: 'next', score: 2.5 + habit('next'), draw: () => ['Yours next: ', el('b', { text: tidy(q0t) }), q0.frees ? ' · ' + tidy(q0.frees) : ''] });
    if (G) {
      cards.push({ key: 'pace', to: 'dev', off: growing, score: base('pace') + (growing ? 3 : 0) + habit('pace'), draw: () => ['Pace ', el('b', { text: r1(G.rate) + ' closed' }), ' · ' + r1(G.inflow) + ' added a day · ' + G.pct + '% of launch done'] });
      if (G.eff != null) cards.push({ key: 'efficiency', to: 'dev', off: effLow, score: base('efficiency') + (effLow ? 3 : 0) + habit('efficiency'), draw: () => ['Efficiency ', el('b', { text: String(G.eff) }), ' · target ' + G.effT] });
    }
    (H.asks || []).forEach((a) => { const k = 'ask: ' + a.text.slice(0, 40), sc = 0.8 * near(a.hours) * (ignored(k) ? 0.25 : 1); if (sc >= 0.8) { const m = SLATE_GO.find((x) => x[0].test(a.text)); cards.push({ key: k, to: m ? m[1] : '', ask: a.text, score: sc, draw: () => ['Around now you often ask for ', el('b', { text: a.text })] }); } });
    const MEMBASE = { 'memory: on this day': 1.5, 'memory: today': 1.3, 'memory: lately': 0.9 };
    (Array.isArray(H.cards) ? H.cards : []).forEach((c) => { if (!c || !c.key || !c.title) return; cards.push({ key: c.key, mem: c, score: (MEMBASE[c.key] || 0.8) * base(c.key) + habit(c.key) }); });
    return { cards: cards.sort((a, b) => b.score - a.score), say, sayKey, q0, q0t, tidy };
  }
  function slateCardEl(c, P) {
    if (c.key === 'next') return el('p', { class: 'slate-line slate-next' }, ...c.draw());
    if (c.mem) { const v = driveId(c.mem.link) ? { kind: 'photo', title: c.mem.title, link: c.mem.link, note: c.mem.text } : { kind: 'text', title: c.mem.title, text: c.mem.text, note: c.mem.when }; return drawView(v, () => slateTap(c.key, '')); }
    const b = el('button', { type: 'button', class: 'slate-line' + (c.off ? ' off' : '') }, ...c.draw());
    b.addEventListener('click', () => (c.ask ? (slateTap(c.key, ''), slateInput(c.ask, false)) : slateTap(c.key, c.to))); return b;
  }
  function slateReport(keys) {
    const told = keys.join(' | ');
    if (shown === 'slate' && told !== slateTold) { slateShownAt = performance.now(); slateTold = told; if ((data.can || []).includes('view')) post({ action: 'view', view: 'slate', shown: keys }).catch(() => {}); }
  }
  // ---------- B-1537: Home draws from Supabase home-blocks (public.home_blocks_for), not the old backend ----------
  // ROLLBACK: delete this block and the one `drawHomeBlocks()` call in renderSlate; the old slate path is untouched.
  // Needs a Ragnar device key on this device (setup link parameter h=, stored as life.hkey); without it Home is as before.
  const SB_URL = 'https://hrwurnjltvulnspbekeo.supabase.co', SB_PUB = 'sb_publishable_fwYPWvgmyjkaEmgfH5CBKw_YkkXC5it'; // publishable key is public by design
  let hb = null, hbAt = 0, hbBusy = false;
  async function loadHomeBlocks() {
    const k = store.get('life.hkey'); if (!k || hbBusy || Date.now() - hbAt < 30000) return; hbBusy = true;
    try {
      const r = await fetch(SB_URL + '/rest/v1/rpc/home_blocks_for', { method: 'POST', headers: { apikey: SB_PUB, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: k, p_view: 'home' }), cache: 'no-store' });
      const j = await r.json(); hbAt = Date.now();
      if (j && j.blocks) { hb = j; if (data) { if (shown === 'slate') renderSlate(); } else drawHomeBlocks(); }
    } catch (_) { /* offline: keep the last blocks */ } finally { hbBusy = false; }
  }
  setTimeout(loadHomeBlocks, 0); // also on open, so Home draws even before the old read answers
  function drawHomeBlocks() {
    if (!hb || !hb.blocks) return;
    const B = hb.blocks, r1 = (x) => String(Math.round(Number(x) * 10) / 10).replace(/\.0$/, ''), out = [];
    (hb.order || []).forEach((k) => {
      const b = B[k]; if (!b || b.error) return;
      if (k === 'pace') out.push(el('p', { class: 'slate-line' }, 'Pace ', el('b', { text: b.today + ' closed today' }), ' · ' + b.open + ' open · ' + String(b.trend || '').toLowerCase() + ' · ' + b.launch_done_pct + '% of launch done'));
      else if (k === 'efficiency') out.push(el('p', { class: 'slate-line' + (b.color === 'red' ? ' off' : '') }, 'Efficiency ', el('b', { text: b.usd_per_ship_24h != null ? '$' + Number(b.usd_per_ship_24h).toFixed(2) + ' per shipped row' : 'no data' }), ' · 7 days $' + (b.usd_per_ship_7d != null ? Number(b.usd_per_ship_7d).toFixed(2) : '–')));
      else if (k === 'needs_you') {
        const g = b.groups || {}, n = Number(b.count) || 0;
        out.push(el('p', { class: 'slate-line slate-next' }, n ? el('b', { text: n + (n === 1 ? ' thing needs you' : ' things need you') }) : 'Nothing needs you.'));
        Object.keys(g).forEach((name) => out.push(el('p', { class: 'slate-line' }, name + ': ' + (Array.isArray(g[name]) ? g[name].length : String(g[name])))));
      } // 'ask' and 'mic' are the Ask box and Talk button this screen already has
    });
    put('slate-lines', ...out);
  }
  function renderSlate() {
    if (slateAnswerUntil > Date.now()) return; // an answer holds the screen (morph)
    const P = slatePool(), h = new Date().getHours(), name = String(me().who || '').split(' ')[0];
    $('slate-hello').textContent = '';
    document.body.classList.remove('slate-visual'); document.body.classList.toggle('slate-words', !slateTalks()); void h; void name;
    $('slate-say').textContent = 'What would you like to see?';
    // An assistant's view (show), on top until it ends
    // A view shows here when it was sent to no place and isn't this phone's own echo, or (K-104) this device has a place
    // ('this is the office') and the view was sent to it, or follows PK and he's here
    const myPlace = slatePlaceNorm(store.get('life.place') || ''), S0 = data.slateShow || null, hereP = data.here && data.here.place;
    const forMe = S0 && (myPlace ? (S0.place ? S0.place === myPlace : (S0.follow && hereP === myPlace)) : (!S0.echo && !S0.place));
    const sw = forMe && S0.view, swUntil = data.slateShow && Date.parse(data.slateShow.until), swOn = sw && (!swUntil || swUntil > Date.now());
    put('slate-show', swOn ? visual(drawView(Object.assign({}, sw, { note: [sw.note, 'from ' + (data.slateShow.by || 'an assistant')].filter(Boolean).join(' · ') }), () => slateTap('show: ' + String(sw.title).slice(0, 40), ''))) : null);
    // PK Dec 6 21:36: nothing on the home but the tomten. What needs PK is told when he asks ('what's up').
    put('slate-lines'); if (swOn) document.body.classList.add('slate-visual');
    loadHomeBlocks(); if (!swOn) drawHomeBlocks(); // B-1537
    slateReport(['home: glasses'].concat(P.q0t ? ['next'] : []).concat(swOn ? ['show: ' + String(sw.title).slice(0, 40)] : []));
  }
  if ($('slate-more')) $('slate-more').addEventListener('click', () => go('today', true));
  // Build 113 (PK Dec 7 06:58: every screen needs 'a text box to type in a question, it can't be just voice'): one ask
  // box at the foot of every screen, with the build line under it. Sending from any screen goes to the tomten home,
  // where Ragnar answers out loud and in words, the same path as talking.
  (() => {
    const input = el('input', { id: 'ask-input', type: 'text', class: 'ask-input', 'aria-label': 'Ask Ragnar', placeholder: 'Ask Ragnar…', autocomplete: 'off', enterkeyhint: 'send' });
    const state = el('p', { id: 'app-state', class: 'app-state', role: 'status', text: 'Checking for updates… build ' + BUILD });
    const form = el('form', { id: 'askbar', class: 'askbar', role: 'search', 'aria-label': 'Ask Ragnar' }, el('div', { class: 'ask-row' }, input, el('button', { type: 'submit', class: 'ask-send', 'aria-label': 'Send to Ragnar', text: '↑' })), state);
    form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value.trim(); if (!t) return; input.value = ''; input.blur(); unlockVoice();
      if (shown !== 'slate') go('slate', true); $('slate-hello').textContent = '“' + t + '”'; slateInput(t, false).catch(() => gnome('')); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; input.blur(); } });
    state.addEventListener('click', () => { if (appStateWant) loadBuild(appStateWant); });
    document.querySelector('.app').append(form);
  })();
  (() => { // The tomten is the one button: tap it to listen; it sends by itself 1.5 s after you stop talking (iOS in a
    // Home Screen app often never fires onend, so silence, not onend, ends a turn), or tap again to send at once.
    // A fresh recognizer each tap: iOS refuses to start one again once it has run (build 103 reused one and froze,
    // PK 21:50). No speech here: a text prompt instead, and 'Everything else' shows so the tabs stay reachable.
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition, b = $('slate-talk'), out = $('slate-hello'); if (!b) return;
    if (!SR && $('slate-more')) $('slate-more').hidden = false;
    let rec = null, heard = '', ceiling = null, quietT = null, autoTurn = false;
    // On a Mac (or any keyboard): Space talks, any letter opens a box to type to Ragnar, Enter sends, Esc closes.
    // A browser with no speech (Firefox) gets the box on tap. Same path as talking, so he answers out loud the same.
    const box = $('ask-input'), typeOpen = (c) => { box.value = c || ''; box.focus(); }; // build 113: the one ask box, on every screen
    document.addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('blank') || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === ' ' && t !== b) { e.preventDefault(); b.click(); }
      else if (e.key.length === 1 && /\S/.test(e.key)) { e.preventDefault(); typeOpen(e.key); }
    });
    const idle = () => { rec = null; clearTimeout(ceiling); clearTimeout(quietT); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Talk to Ragnar'); gnome(''); };
    const finish = (r) => { if (rec !== r) return; idle(); const text = heard; heard = ''; trail(text ? 'heard ' + text.length + ' chars' : 'heard nothing'); const wasAuto = autoTurn; autoTurn = false;
      if (text && /^(that'?s all|that'?s it|bye|goodbye|thanks,? that'?s all|stop|end|we'?re done|i'?m done|no thanks|nothing)[.!]?$/i.test(text)) { out.textContent = ''; slateHome(); return; } // he ended the live conversation
      // PK Dec 7 09:01: the mic that reopens by itself heard one stray word ('What') and sent it as a new question. A turn
      // PK did not tap for must be at least two words, or a plain short reply, to count.
      if (text && wasAuto && text.trim().split(/\s+/).length < 2 && !/^(yes|no|yeah|yep|nope|ok|okay|sure|why|how|when|where|who|more|again|repeat|continue|thanks)[.!?]?$/i.test(text.trim())) { trail('ignored a stray word'); out.textContent = ''; return; }
      if (text) slateInput(text, true).catch((e) => { gnome(''); trail('send failed ' + String(e && e.message || '').slice(0, 40)); }); else { out.textContent = ''; } };
    const end = (r) => { finish(r); try { r.abort(); } catch (_) {} }; // the words are already in hand: let go of the mic at once so the speaker is free
    // CTO Dec 7 (B-096: one ask box and a mic): on a phone there was no way to type. Hold the tomten (half a second)
    // to type instead of talk: no second visible button (PK 15:43), and it works in a quiet room.
    let pressT = null, pressed = false, ears = null;
    // Ragnar's ears (see earsState): record, stop after 1.8 s of quiet once he has heard speech (20 s at most, or a tap),
    // then ragnar-ask {stt} returns the words and they go the same way as spoken ones.
    const earsListen = async () => {
      let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
      catch (e) { trail('ears mic refused ' + (e && e.name || '')); out.textContent = 'I can’t reach the microphone.'; return; }
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), parts = [];
      let ctx = null, heardAt = 0, quietSince = 0, timer = null, ceil = null, done = false;
      const stop = () => { if (done) return; done = true; clearInterval(timer); clearTimeout(ceil); try { mr.stop(); } catch (_) {} try { ctx && ctx.close(); } catch (_) {} };
      ears = { stop };
      mr.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); ears = null; idle();
        if (!heardAt) { out.textContent = ''; trail('ears heard nothing'); return; }
        const blob = new Blob(parts, { type: mr.mimeType || mime || 'audio/webm' }); gnome('thinking'); out.textContent = 'Hearing you…';
        try {
          const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
          const t0 = Date.now(), r = await fetch(data.askUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: conn().key, stt: true, audio: btoa(bin), mime: blob.type }) });
          const j = await r.json().catch(() => ({})), text = String(j.text || '').trim(); trail('ears ' + buf.length + ' bytes, words in ' + (Date.now() - t0) + ' ms');
          if (!text) { gnome(''); out.textContent = j.error ? 'My ears failed: ' + String(j.error).slice(0, 60) : 'I didn’t catch that.'; return; }
          out.textContent = '“' + text + '”'; slateInput(text, true).catch((e) => { gnome(''); trail('send failed ' + String(e && e.message || '').slice(0, 40)); });
        } catch (e) { gnome(''); out.textContent = 'My ears failed. Tap me to try again.'; trail('ears failed ' + String(e && e.message || '').slice(0, 40)); }
      };
      try { const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an); const v = new Float32Array(an.fftSize);
        timer = setInterval(() => { an.getFloatTimeDomainData(v); let sum = 0; for (let i = 0; i < v.length; i++) sum += v[i] * v[i]; const rms = Math.sqrt(sum / v.length), now = Date.now();
          if (rms > 0.02) { if (!heardAt) { heardAt = now; out.textContent = 'Listening… (I hear you)'; } quietSince = 0; } else if (heardAt) { if (!quietSince) quietSince = now; else if (now - quietSince > 1800) stop(); }
          if (!heardAt && now - started > (autoTurn ? 7000 : 10000)) stop(); }, 100); } catch (_) { heardAt = Date.now(); } // no analyser: send whatever was said when tapped or at the ceiling
      const started = Date.now(); mr.start(250); askWarm();
      b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', 'Listening. Tap to send'); gnome('listening'); out.textContent = 'Listening…'; trail('ears on');
      ceil = setTimeout(stop, 20000);
    };
    const pressEnd = () => clearTimeout(pressT);
    b.addEventListener('pointerdown', () => { pressed = false; clearTimeout(pressT); pressT = setTimeout(() => { pressed = true; if (rec) { const r0 = rec; idle(); try { r0.abort(); } catch (_) {} } typeOpen(''); trail('typed by hold'); }, 550); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, pressEnd));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      if (pressed) { pressed = false; return; } // the hold already opened the box
      if (ears) { ears.stop(); return; }
      // B-215 (PK Dec 8: 'freeze when I use the mic a second time'): after an answer the mic reopens by itself. PK's tap to ask
      // the next question then closed that open mic with nothing heard, so nothing was sent. A tap on a mic that opened by
      // itself and has heard nothing starts a fresh turn of its own (a real tap, a fresh recognizer) instead of ending it.
      if (rec && autoTurn && !heard) { const r0 = rec; autoTurn = false; idle(); try { r0.abort(); } catch (_) {} trail('tap on the self-opened mic: fresh turn'); setTimeout(() => b.click(), 250); return; }
      if (rec) { end(rec); return; }
      if (store.get('life.ears') === '1' && window.MediaRecorder && navigator.mediaDevices && data && data.askUrl && !HOSTED) { unlockVoice(); stopVoice(); earsListen(); return; }
      unlockVoice();
      if (!SR) { typeOpen(''); return; }
      stopVoice(); try { if (speechSynthesis.speaking && voiceUnlocked && !gnomeSilent()) speechSynthesis.cancel(); } catch (_) {}
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (_) {}
      const r = new SR(); rec = r; heard = ''; r.lang = navigator.language || 'en-US'; r.interimResults = true; r.continuous = true; // PK Dec 7 09:32 'he started talking before i finished my long question': the recognizer no longer stops at the first pause
      r.onresult = (e) => { if (rec !== r) return; let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; heard = t.trim();
        if (heard) out.textContent = '“' + heard + '”'; clearTimeout(quietT); quietT = setTimeout(() => end(r), e.results[e.results.length - 1].isFinal ? 1700 : 2300); }; // a breath mid-question is not the end of it: 1.7 s of quiet after a finished phrase, 2.3 s otherwise (was 0.4 and 1.5)
      r.onerror = (e) => { if (rec !== r) return; trail('mic error ' + (e.error || '')); if (autoTurn && /not-allowed|service-not-allowed/.test(e.error || '')) { autoTurn = false; idle(); out.textContent = 'Tap me to keep talking.'; return; } if (/not-allowed|service-not-allowed/.test(e.error || '')) { alertBanner(/Macintosh/.test(navigator.userAgent) && !('ontouchend' in document) ? 'The microphone is off for tomten. Allow it for this site in your browser (the icon left of the address), or just type.' : 'The microphone is off for tomten. Allow it in Settings › Apps › Safari › Microphone.'); typeOpen(''); } if (heard) end(r); else idle(); };
      r.onend = () => { if (rec === r) end(r); };
      askWarm(); // B-112: wake ragnar-ask while PK talks
      try { r.start(); b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', 'Listening. Tap to send'); gnome('listening'); out.textContent = 'Listening…'; trail('mic on'); ceiling = setTimeout(() => end(r), autoTurn ? 8000 : 15000); } catch (err) { trail('mic start failed ' + (err && err.name || '')); if (autoTurn) { autoTurn = false; out.textContent = 'Tap me to keep talking.'; idle(); return; } out.textContent = 'The microphone didn’t start. Tap again.'; idle(); }
    });
    slateListen = (auto) => { if (rec || !SR) return; autoTurn = !!auto; b.click(); }; // after an answer Ragnar listens again; a browser that refuses without a tap waits for one
  })();

  // ---------- Elevated projects (D-048, B-085) ----------
  // A project made Active gets its own screen under Projects. Nothing here names a project: the engine sends
  // data.screens = [{ id, title, shape, steps, items, can }] from the System Screens tab, and each Shape has one
  // drawing below. A new screen is a new row on that tab; a new kind of screen is a new Shape here.
  let curScreen = store.get('life.pscreen') || '';
  function projSeg() {
    const list = projScreens();
    if (list.length && !list.some((s) => s.id === curScreen)) curScreen = list[0].id;
    document.querySelectorAll('.proj-seg').forEach((g) => {
      g.querySelectorAll('button[data-screen]').forEach((b) => b.remove());
      const here = g.closest('.screen').id === 'pscreen';
      list.forEach((s) => g.append(el('button', { type: 'button', 'data-proj': 'pscreen', 'data-screen': s.id, 'aria-pressed': String(here && s.id === curScreen), text: s.title })));
    });
  }
  const SHAPES = {
    // One fold per row of the first table (a person to buy for), with its step as a pill; inside, what was chosen,
    // then the options from the second table with a Pick tap. The engine did the joining and holds the column names.
    'pick list': (s) => {
      const canPick = (s.can || []).includes('pick'), open = s.open || [];
      const pick = async (b, o) => { b.disabled = true; b.textContent = 'Saving…';
        try { await post({ action: 'pick', screen: s.id, row: o.row }); load(true); }
        catch (e) { b.disabled = false; b.textContent = 'Pick'; alertBanner('That didn’t save: ' + String(e.message).replace(/^refused: /, '')); } };
      const sub = (parts) => (parts || []).filter(Boolean).map((x) => nice(x)).join(' · ');
      return (s.items || []).map((it) => {
        const key = 'ps:' + s.id + ':' + it.name, last = (s.done || []).includes(it.status);
        const d = el('details', { class: 'card fold pick', open: opened.has(key) },
          el('summary', null, it.name, el('span', { class: 'pill' + (last ? ' ok' : open.includes(it.status) ? ' warn' : ''), text: it.status || '—' })));
        d.addEventListener('toggle', () => { if (d.open) opened.add(key); else opened.delete(key); });
        if (it.title) d.append(el('p', { class: 'chosen' }, safeUrl(it.link) ? el('a', { href: it.link, target: '_blank', rel: 'noopener', text: it.title }) : it.title, el('span', { class: 'sub', text: sub(it.sub) })));
        const opts = it.options || [];
        if (opts.length) d.append(el('ul', { class: 'list' }, ...opts.map((o) => {
          const b = canPick && !o.picked && open.includes(it.status) ? el('button', { class: 'btn small', type: 'button', text: 'Pick', 'aria-label': 'Pick: ' + o.title }) : null;
          if (b) b.addEventListener('click', () => pick(b, o));
          return el('li', null,
            el('span', { class: 'grow' }, ...titled(key + ':' + o.row, o.title, o.why), el('span', { class: 'sub', text: sub(o.sub) })),
            safeUrl(o.link) ? el('a', { class: 'btn small ghost', href: o.link, target: '_blank', rel: 'noopener', text: 'View', 'aria-label': 'View: ' + o.title }) : null,
            o.picked ? el('span', { class: 'pill ok', text: 'Picked' }) : b); })));
        else if (!it.title) d.append(el('p', { class: 'muted', text: 'No ideas yet.' }));
        return d;
      });
    }
  };
  function renderScreens() {
    const list = projScreens(); if (!list.length) return;
    const s = list.find((x) => x.id === curScreen) || list[0];
    $('pscreen').dataset.title = s.title;
    // headline: how many sit at each step, in the order the steps happen
    const n = {}; (s.items || []).forEach((it) => { n[it.status] = (n[it.status] || 0) + 1; });
    const order = (s.steps || []).filter((x) => n[x]).concat(Object.keys(n).filter((x) => !(s.steps || []).includes(x)));
    $('ps-status').textContent = order.map((x) => n[x] + ' ' + String(x).toLowerCase()).join(' · ') || '—';
    const draw = SHAPES[s.shape];
    put('ps-body', ...(draw ? draw(s) : [el('p', { class: 'muted', text: 'This screen needs a newer tomten app.' })]));
  }

  // ---------- Business: the tomten kit business (PK only; read from the tomten - Business workbook) ----------
  function renderBusiness() {
    const pk = 'bizOwners' in data;
    ['biz-testers-card', 'biz-pk-grid'].forEach((id) => { $(id).hidden = !pk; });
    if (pk) $('biz-pk-grid').hidden = !(data.bizOwners || []).length && !(data.bizAds || []).length;
    ['biz-g-invoices-card', 'biz-g-grid'].forEach((id) => { $(id).hidden = pk; });
    if (!pk) return renderOwnerBusiness();
    const owners = (data.bizOwners || []).filter((r) => r.Order);
    const live = owners.filter((r) => !String(r.Refund || '').trim());
    const weekly = (data.bizWeekly || []).filter((r) => r['Week of']);
    const ads = (data.bizAds || []).filter((r) => r['Ad ID']);
    const testers = (data.bizTesters || []).filter((r) => r.Tester);
    const wait = (data.bizWaitlist || []).filter((r) => r.Email);
    const revenue = live.reduce((s, r) => s + (num(r['Paid ($)']) || 0), 0);
    const t = todayIso(), wk = addDays(t, -6);
    const thisWeek = live.filter((r) => String(r.Issued || '').slice(0, 10) >= wk);
    const passed = testers.filter((r) => /^n/i.test(r['Needed help?'] || '') && (num(r['Minutes to Today screen']) || 99) <= 15 && /^y/i.test(r['Using it weekly?'] || ''));
    const lastWk = weekly[weekly.length - 1];
    const cps = lastWk ? num(lastWk['Cost per sale ($)']) : null;
    $('biz-status').textContent = owners.length
      ? short(revenue) + ' from ' + plural(live.length, 'owner', 'owners')
      : 'Pre-launch';
    const todos = (data.admin || []).filter((r) => r.Category === 'Business' && isOpen(r) && yours(r)).sort((a, b) => String(a.Due || '9').localeCompare(String(b.Due || '9')));
    $('biz-next').textContent = '';
    put('biz-kpis',
      kpi('Owners', String(live.length), owners.length - live.length ? (owners.length - live.length) + ' refunded' : null),
      kpi('Sales', short(revenue), thisWeek.length ? '+' + thisWeek.length + ' this week' : null),
      kpi('Cost per sale', cps != null ? '$' + Math.round(cps) : '—', '$45 goal', cps != null && cps > 45 ? 'warn' : ''),
      kpi('Waitlist', String(wait.length)),
      kpi('Testers', passed.length + ' of 5', '4 to launch', passed.length >= 4 ? '' : 'warn'));
    fill('biz-testers', testers.map((r) => { const ok = passed.includes(r); return el('li', null, el('span', { class: 'grow' }, r.Tester, r['Where they stalled'] ? el('span', { class: 'sub', text: r['Where they stalled'] }) : null), el('span', { class: 'pill' + (ok ? ' ok' : r['Install date'] ? ' warn' : ''), text: ok ? 'passed' : r['Install date'] ? (r['Where they stalled'] ? 'stalled' : r['Minutes to Today screen'] ? r['Minutes to Today screen'] + ' min' : 'tried') : 'to do' })); }), 'None yet.');
    fill('biz-todos', todos.slice(0, 8).map((r) => todoRow(r)), 'All clear.');
    const pts = weekly.slice(-16).map((r) => ({ x: r['Week of'], v: num(r['Licenses sold']) || 0 }));
    $('biz-trend-card').hidden = pts.length < 2; $('biz-trend-title').textContent = 'Sales, weekly';
    put('biz-trend', pts.length >= 2 ? lineChart(pts, { label: 'Licenses sold per week' }) : null);
    const ranked = ads.filter((r) => r.Status !== 'Paused').sort((a, b) => (num(a['Cost per sale ($)']) || 1e9) - (num(b['Cost per sale ($)']) || 1e9));
    fill('biz-ads', ranked.slice(0, 6).map((r) => { const c = num(r['Cost per sale ($)']); return el('li', null, el('span', { class: 'grow' }, r['Ad ID'] + ' · ' + (r.Persona || ''), el('span', { class: 'sub', text: clip(r.Hook, 60) })), el('span', { class: 'pill' + (c == null ? '' : c <= 45 ? ' ok' : ' warn'), text: c == null ? (r.Status || 'new') : '$' + Math.round(c) + '/sale' })); }), 'From launch.');
    fill('biz-owners', owners.slice(-6).reverse().map((r) => el('li', null, el('span', { class: 'grow' }, r.Name || r['Receipt email'], el('span', { class: 'sub', text: (r.Product || '') + (r.Source ? ' · ' + r.Source : '') })), el('span', { class: 'pill' + (String(r.Refund || '').trim() ? ' bad' : ''), text: String(r.Refund || '').trim() ? 'refunded' : nice(String(r.Issued || '').slice(0, 10)) }))), 'None yet.');
  }

  // ---------- Business for tomten kit owners (their own small business, from the Business starter sheet) ----------
  function renderOwnerBusiness() {
    const t = todayIso();
    const weekly = (data.bizWeekly || []).filter((r) => r['Week of']).sort((a, b) => String(a['Week of']).localeCompare(String(b['Week of'])));
    const last = weekly[weekly.length - 1], prev = weekly[weekly.length - 2];
    const v = (r, k) => (r ? num(r[k]) : null);
    const sales = v(last, 'Sales ($)'), prevSales = v(prev, 'Sales ($)');
    const costs = v(last, 'Expenses ($)');
    const invoices = (data.bizInvoices || []).filter((r) => r.Invoice && !/paid|void|cancel/i.test(r.Status || ''));
    const overdue = invoices.filter((r) => r.Due && r.Due < t);
    const owed = invoices.reduce((s, r) => s + (num(r['Amount ($)']) || 0), 0);
    const bookings = (data.bizBookings || []).filter((r) => r.Date && r.Date >= t && r.Date <= addDays(t, 7) && !/cancel/i.test(r.Status || '')).sort((a, b) => (a.Date + (a.Time || '')).localeCompare(b.Date + (b.Time || '')));
    const reviews = (data.bizReviews || []).filter((r) => r.Date && !/^y/i.test(r['Replied?'] || ''));
    $('biz-status').textContent = last
      ? money(sales || 0) + ' this week' + (prevSales != null ? (sales >= prevSales ? ' · up ' : ' · down ') + money(Math.abs((sales || 0) - prevSales)) : '')
      : 'Say “connect my business to tomten” in Claude.';
    const todos = (data.admin || []).filter((r) => r.Category === 'Business' && isOpen(r)).sort((a, b) => String(a.Due || '9').localeCompare(String(b.Due || '9')));
    $('biz-next').textContent = overdue[0] ? 'Chase ' + (overdue[0].Customer || overdue[0].Invoice) + ' · ' + money(num(overdue[0]['Amount ($)']) || 0) : '';
    put('biz-kpis',
            kpi('Orders', last && v(last, 'Orders') != null ? String(v(last, 'Orders')) : '—'),
      kpi('New customers', last && v(last, 'New customers') != null ? String(v(last, 'New customers')) : '—'),
      kpi('Owed', short(owed), overdue.length ? overdue.length + ' overdue' : null, overdue.length ? 'warn' : ''),
      kpi('Bookings', String(bookings.length), '7 days'),
      costs != null ? kpi('Costs', short(costs)) : null,
      costs != null && sales != null ? kpi('Profit', short(sales - costs), null, sales - costs < 0 ? 'warn' : '') : null);
    // Costs and what may be deductible this year (K-067). Record-keeping only: not tax advice, files nothing.
    const yr = t.slice(0, 4);
    const exp = (data.bizExpenses || []).filter((r) => String(r.Date || '').slice(0, 4) === yr && num(r['Amount ($)']) != null);
    const spent = exp.reduce((s, r) => s + num(r['Amount ($)']), 0);
    const ded = exp.reduce((s, r) => s + (num(r['Deductible ($)']) != null ? num(r['Deductible ($)']) : 0), 0);
    const byCat = {}; exp.forEach((r) => { const c = r.Category || 'Other'; byCat[c] = (byCat[c] || 0) + num(r['Amount ($)']); });
    if ($('biz-g-costs-card')) {
      $('biz-g-costs-card').hidden = !exp.length;
      $('biz-g-costs-sum').textContent = exp.length ? money(spent) + (ded ? ' · ' + money(ded) + ' business use' : '') : '';
      fill('biz-g-costs', Object.entries(byCat).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([c, n]) => el('li', null, el('span', { class: 'grow', text: c }), el('span', { class: 'pill', text: money(n) }))), 'None yet.');
    }
    fill('biz-g-invoices', invoices.sort((a, b) => String(a.Due || '9').localeCompare(String(b.Due || '9'))).slice(0, 8).map((r) => el('li', null, el('span', { class: 'grow' }, r.Customer || r.Invoice, el('span', { class: 'sub', text: r.Invoice + (r.Sent ? ' · sent ' + nice(r.Sent) : '') })), el('span', { class: 'pill' + (r.Due && r.Due < t ? ' bad' : ''), text: money(num(r['Amount ($)']) || 0) + (r.Due ? ' · ' + (r.Due < t ? 'was due ' : 'due ') + nice(r.Due) : '') }))), 'Nothing.');
    fill('biz-g-bookings', bookings.slice(0, 8).map((r) => el('li', null, el('span', { class: 'grow' }, r.Customer || r.Service || 'Booking', el('span', { class: 'sub', text: [r.Service, r.Status].filter(Boolean).join(' · ') })), el('span', { class: 'pill' + (r.Date === t ? ' warn' : ''), text: (r.Date === t ? 'Today' : nice(r.Date)) + (r.Time ? ' ' + r.Time : '') }))), 'None this week.');
    fill('biz-g-reviews', reviews.slice(-6).reverse().map((r) => el('li', null, el('span', { class: 'grow' }, (r.Where || 'Review') + (r.Rating ? ' · ' + r.Rating + '★' : ''), el('span', { class: 'sub', text: (r.Summary || '').slice(0, 100) })), el('span', { class: 'pill' + (num(r.Rating) != null && num(r.Rating) <= 3 ? ' warn' : ''), text: nice(r.Date) }))), 'All caught up.');
    fill('biz-todos', todos.slice(0, 8).map((r) => todoRow(r)), 'All clear.');
    const pts = weekly.slice(-16).map((r) => ({ x: r['Week of'], v: num(r['Sales ($)']) || 0 }));
    $('biz-trend-card').hidden = pts.length < 2; $('biz-trend-title').textContent = 'Sales, weekly';
    put('biz-trend', pts.length >= 2 ? lineChart(pts, { label: 'Sales per week' }) : null);
  }

  // ---------- system ----------
  function xmr(values) {
    if (values.length < 2) return null;
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const mr = values.slice(1).map((v, i) => Math.abs(v - values[i]));
    const mrBar = mr.reduce((s, v) => s + v, 0) / mr.length;
    return { mean, lo: mean - 2.66 * mrBar, hi: mean + 2.66 * mrBar };
  }
  function signal(values, lim) {
    if (!lim) return null;
    const v = values[values.length - 1];
    if (v > lim.hi) return 'Above limits';
    if (v < lim.lo) return 'Below limits';
    const last7 = values.slice(-7);
    if (last7.length === 7 && (last7.every((x) => x > lim.mean) || last7.every((x) => x < lim.mean))) return 'Run of 7';
    return null;
  }
  function chart(points, lim) {
    const W = 300, H = 64, P = 4;
    const vals = points.map((p) => p.v).concat(lim ? [lim.lo, lim.hi] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (lo === hi) { lo -= 1; hi += 1; }
    const x = (i) => P + (points.length < 2 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (points.length - 1));
    const y = (v) => H - P - (v - lo) * (H - 2 * P) / (hi - lo);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('role', 'img');
    const line = (y0, dash, color) => { const l = document.createElementNS(ns, 'line'); l.setAttribute('x1', P); l.setAttribute('x2', W - P); l.setAttribute('y1', y0); l.setAttribute('y2', y0); l.setAttribute('stroke', color); l.setAttribute('stroke-width', '1'); l.setAttribute('vector-effect', 'non-scaling-stroke'); if (dash) l.setAttribute('stroke-dasharray', '3 3'); svg.append(l); };
    if (lim) { line(y(lim.mean), false, 'var(--line)'); line(y(lim.hi), true, 'var(--muted)'); line(y(lim.lo), true, 'var(--muted)'); }
    const path = document.createElementNS(ns, 'polyline');
    path.setAttribute('points', points.map((p, i) => x(i) + ',' + y(p.v)).join(' ')); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'var(--accent)'); path.setAttribute('stroke-width', '1.5'); path.setAttribute('vector-effect', 'non-scaling-stroke'); svg.append(path);
    points.forEach((p, i) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', x(i)); c.setAttribute('cy', y(p.v)); c.setAttribute('r', lim && (p.v > lim.hi || p.v < lim.lo) ? 3.5 : 2); c.setAttribute('fill', lim && (p.v > lim.hi || p.v < lim.lo) ? 'var(--bad)' : 'var(--accent)'); svg.append(c); });
    svg.setAttribute('aria-label', points.length + ' daily values' + (lim ? ', average ' + lim.mean.toFixed(2) : ''));
    return svg;
  }
  // ---------- Your rules (K-071): the owner's rule tabs as plain cards. Switches flip here; change anything else by telling Claude. ----------
  const col = (r, start) => { const k = Object.keys(r).find((h) => h.startsWith(start)); return k ? r[k] : ''; };
  const RULES = [
    ['rulesAsk', 'Ask first', 'What Claude asks you before doing', (r) => [r['When Claude is about to...'], [r['Ask first?'], r.Limit].filter(Boolean).join(' · ')], (r) => r.Status],
    ['rulesQuiet', 'Quiet', 'When tomten may nudge you', (r) => [r.Rule, r.Value], (r) => r.Status],
    ['rulesSwitches', 'Switches', 'What’s on and off', (r) => [r.Switch, r['What it does']], (r) => r['On/Off']],
    ['rulesWho', 'Who sees', 'What’s shared at home', (r) => [r['Kind of record'], ['You: ' + (r.You || '—'), 'Others at home: ' + (r['Others at home'] || '—'), r.Helpers ? 'Helpers: ' + r.Helpers : ''].filter(Boolean).join(' · ')], () => ''],
    ['rulesLifecycles', 'Lifecycles', 'The steps things go through', (r) => [r.Thing + ': ' + r.Status, [r.Means, r['Moves on when'] ? 'moves on when ' + r['Moves on when'].toLowerCase() : '', r['Stalled after (days)'] ? 'stalled after ' + r['Stalled after (days)'] + ' days' : ''].filter(Boolean).join(' · ')], () => ''],
    ['rulesKeep', 'Keep', 'How long things are kept', (r) => [r['Kind of record'], [r['Keep for'], r.Then].filter(Boolean).join(', then ')], () => ''],
    ['ripples', 'Ripples', 'Say it once: every place each thing updates', (r) => [col(r, 'When this comes in'), col(r, 'Also update')], () => '']
  ];
  // A switch you can flip from the app (K-071 part 2). The engine writes On/Off and Changed on, and logs Before and After.
  const switchBtn = (name, on) => { const b = el('button', { class: 'pill toggle' + (on ? ' ok' : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': name + ': ' + (on ? 'on' : 'off') + '. Tap to switch ' + (on ? 'off' : 'on'), text: on ? 'On' : 'Off' });
    b.addEventListener('click', async () => {
      b.disabled = true; b.textContent = 'Saving…';
      try { await post({ action: 'switch', name, to: on ? 'Off' : 'On' }); const row = (data.rulesSwitches || []).find((x) => x.Switch === name); if (row) row['On/Off'] = on ? 'Off' : 'On'; renderRules(); load(true); }
      catch (e) { b.disabled = false; b.textContent = on ? 'On' : 'Off'; alertBanner('That switch didn’t change: ' + e.message); }
    }); return b; };
  function renderRules() {
    const box = $('sys-rules'); if (!box) return;
    const groups = RULES.map(([key, name, blurb, line, pill]) => {
      const rows = (data[key] || []).filter((r) => Object.keys(r).some((k) => k !== '_row' && String(r[k]).trim()));
      if (!rows.length) return null;
      const items = rows.map((r) => { const [t, s] = line(r); const p = pill(r);
        const flip = key === 'rulesSwitches' && /^(on|off)$/i.test(String(p).trim()) && (data.can || []).includes('switch') ? switchBtn(r.Switch, /^on$/i.test(String(p).trim())) : null;
        return el('li', null, el('span', { class: 'grow' }, t || '', s ? el('span', { class: 'sub', text: s }) : null), flip || (p ? el('span', { class: 'pill' + (/^(on|active)$/i.test(p) ? ' ok' : ''), text: p }) : null)); });
      return el('details', { class: 'rules' }, el('summary', { title: blurb }, el('b', { text: name }), ' ', el('span', { class: 'muted small', text: String(rows.length) })), el('ul', { class: 'list' }, ...items));
    }).filter(Boolean);
    $('sys-rules-card').hidden = !groups.length;
    box.replaceChildren(...groups);
  }

  // The owner's own name for their tomten (K-068), from System > Read me "Your tomten's name". tomten if blank.
  function renderName() {
    const n = String((data && data.name) || '').trim().slice(0, 30) || 'tomten';
    if ($('brand-name')) $('brand-name').textContent = n;
    document.title = n;
  }
  // One clear action per thing that needs the owner (PK, Dec 5): the step in one sentence, then a single main button.
  // A link in the step opens it; anything else opens a chat where their tomten does all it can and walks them through
  // the one part that is theirs. "Done" closes it on the spot.
  const needRow = (t) => { const step = String(t['Next step'] || ''), url = (step.match(/https?:\/\/[^\s)]+/) || [])[0];
    const first = clip(step.replace(/https?:\/\/[^\s)]+/g, '').replace(/\(\s*\)/g, '').split(/(?<=[.:])\s/)[0].trim(), 120);
    const q = 'https://claude.ai/new?q=' + encodeURIComponent('Do everything you can on this yourself, then walk me through only what is left for me, one step at a time: ' + t.Item + (t.ID ? ' (' + t.ID + ')' : '') + '.');
    const main = el('a', { class: 'btn small', href: url || q, target: '_blank', rel: 'noopener', text: url ? 'Open' : 'Do it now' });
    const done = el('button', { class: 'btn small ghost', type: 'button', text: 'Done', 'aria-label': 'Mark done: ' + t.Item });
    done.addEventListener('click', () => { done.disabled = true; doneNow(t, render, () => { done.disabled = false; }); });
    return el('li', { class: 'need' }, el('span', { class: 'grow' }, clip(t.Item, 90), first ? el('span', { class: 'sub', text: first }) : null, el('span', { class: 'acts' }, main, t.ID ? done : null))); };
  function renderSystem() {
    const src = (data.sources || []).filter((r) => r['Source ID']);
    const stale = src.filter((r) => r['Fresh?'] === 'Stale');
    const fresh = src.filter((r) => r['Fresh?'] === 'Fresh');
    const unknown = src.filter((r) => r['Fresh?'] === 'Unknown');
    const revokeBtn = (label) => { const b = el('button', { class: 'btn small ghost', type: 'button', text: 'Switch off' });
      b.addEventListener('click', async () => {
        if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Tap again to switch off'; return; }
        b.disabled = true; b.textContent = 'Switching off…';
        try { await post({ action: 'revoke', label }); load(true); } catch (e) { b.disabled = false; b.textContent = 'Switch off'; alertBanner('Didn’t switch off: ' + e.message); }
      }); return b; };
    // D-016: the link is a house key. One tap (and a second to confirm) swaps this phone's key for a new one and
    // switches the old one off, so a link that may have got out stops working at once.
    const newKeyBtn = () => { const b = el('button', { class: 'btn small ghost', type: 'button', text: 'New key' });
      b.addEventListener('click', async () => {
        if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Tap again for a new key'; return; }
        b.disabled = true; b.textContent = 'Making…';
        try {
          const [, key, url] = String(await post({ action: 'newkey' })).split(' ');
          if (!HOSTED) { store.set('life.key', key); alertBanner('New key saved on this device. The old one is switched off.'); load(true); return; }
          window.LIFE_HOSTED.key = key;
          const link = el('a', { class: 'btn', href: (url || '') + '?k=' + key, target: '_top', text: 'Open my new link' });
          put('sys-newkey', el('p', { text: 'Done. Your old link is switched off. Open your new link, then add it to your home screen again (Share › Add to Home Screen) and remove the old icon.' }), url ? link : null);
          $('sys-newkey').hidden = false;
        } catch (e) { b.disabled = false; b.textContent = 'New key'; alertBanner('No new key made: ' + e.message); }
      }); return b; };
    // K-085: the app's own recent changes, each with Undo (two taps). The engine refuses anything changed since.
    const chg = (data.changes || []), canU = (data.can || []).includes('undo');
    $('sys-changes-card').hidden = !chg.length || !canU;
    fill('sys-changes', chg.map((c) => { let b = null;
      if (!c.undone) { b = el('button', { class: 'btn small ghost', type: 'button', text: 'Undo', 'aria-label': 'Undo: ' + c.what });
        b.addEventListener('click', async () => { if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Tap again to undo'; return; }
          b.disabled = true; b.textContent = 'Undoing…';
          try { await post({ action: 'undo', log: c.log, row: c.row }); c.undone = true; renderSystem(); load(true); }
          catch (e) { b.disabled = false; b.dataset.armed = ''; b.textContent = 'Undo'; alertBanner(String(e.message).replace(/^refused: /, 'Not undone: ')); } }); }
      return el('li', null, el('span', { class: 'grow' }, String(c.item || c.tab), el('span', { class: 'sub', text: stamp(c.at) + ' · ' + String(c.what || '').replace(/ in tomten by [^.(]*/, '').replace(/\.$/, '') })),
        c.undone ? el('span', { class: 'pill', text: 'undone' }) : b); }), '');
    fill('sys-members', (data.members || []).map((m) => { const f = feeds[m.Code]; const self = m.Code === me().code;
      return el('li', null, el('span', { class: 'grow' }, m.Person + (self ? ' (you)' : ''), self ? null : el('span', { class: 'sub', text: !m.Backend ? 'Not docked' : f ? (f.state === 'ok' ? 'Read ' + stamp(f.at) : f.state === 'needs key' ? 'Needs their key here' : f.state) : 'Checking…' })),
        el('span', { class: 'pill ' + (self || (f && f.state === 'ok') ? 'ok' : 'warn'), text: self ? 'you' : f && f.state === 'ok' ? 'docked' : m.Backend ? 'needs key' : 'waiting' })); }), 'Just you.');
    fill('sys-access', (data.access || []).sort((a, b) => (b.last || '').localeCompare(a.last || '')).map((a) => {
      const bad = a.key === 'denied', today = a.today === todayIso();
      return el('li', null, el('span', { class: 'grow' }, bad ? 'Wrong-key attempts' : a.key + (a.scope === 'household' ? ' · shared items only' : ''), el('span', { class: 'sub', text: a.last ? a.last : 'Not used yet' })),
        bad ? el('span', { class: 'pill ' + (today ? 'bad' : 'warn'), text: today ? a.reads + ' today' : 'none today' })
          : a.status !== 'Active' ? el('span', { class: 'pill', text: 'switched off' })
          : a.key === me().label ? ((data.can || []).includes('newkey') ? newKeyBtn() : el('span', { class: 'pill ok', text: 'this device' }))
          : revokeBtn(a.key));
    }), 'None yet.');
    // ---- insights ----
    const runsAll = (data.runs || []).filter((r) => r['Run ID']);
    const fr = (data.friction || []).filter((f) => f.Kind);
    const median = (a) => { a = a.filter((v) => v != null).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
    // ---- calm top (D-054, Dec 5): one sentence, four numbers, exceptions only. Detail is one tap down. ----
    // Routines in the last 26 hours only, each under its one staff name (Lists > Staff name, D-035), so a retired name
    // or an old failure never counts against today, and two spellings of one routine count once.
    const staffName = {}; (data.lists || []).filter((r) => r.List === 'Staff name' && r.Value).forEach((r) => { staffName[String(r.Value).trim().toLowerCase()] = String(r.Meaning || r.Value).trim(); });
    const sname = (a) => staffName[String(a || '').trim().toLowerCase()] || String(a || '').trim();
    const recent = Date.now() - 26 * 3600 * 1000;
    const lastBy = {}; runsAll.filter((r) => { const d = new Date(String(r.Started).replace(' ', 'T')); return !isNaN(d) && d.getTime() >= recent && !/^chat$/i.test(r.Trigger || ''); })
      .forEach((r) => { lastBy[sname(r.Adapter)] = r; });
    const routines = Object.keys(lastBy), badRuns = routines.filter((k) => !/^(OK|Skipped)$/.test(lastBy[k].Status || ''));
    const ages = src.map((r) => num(r['Hours since success'])).filter((v) => v != null), oldest = ages.length ? Math.max(...ages) : null;
    const age = (h) => h == null ? '—' : h < 1 ? 'under 1h' : h < 48 ? Math.round(h) + 'h' : Math.round(h / 24) + 'd';
    // D-055: this page shows a person only what needs a person. Anything the owner's tomten can fix itself is its job:
    // it sits folded under "<name> is on N", never in the headline. "Needs you" is the open system to-dos that only the
    // owner can do (Category Life system, Who does it You, or Claude starts waiting on their tap).
    const who = String((data && data.name) || '').trim().slice(0, 30) || 'tomten';
    const needs = (data.admin || []).filter((t) => /^(life )?system$/i.test(t.Category || '') && !/^(done|skipped|waiting)$/i.test(t.Status || '')
      && (t['Who does it'] === 'You' || (t['Who does it'] === 'Claude starts' && t.Status === 'Needs action')));
    const probs = [
      ...badRuns.map((k) => ({ name: k, means: (lastBy[k].Status === 'Partial' ? 'Stopped early' : 'Didn’t finish') + (lastBy[k].Started ? ', ' + stamp(lastBy[k].Started) : '') + '. Runs in full next time.' })),
      ...stale.map((r) => ({ name: r.Source, means: 'Last read ' + (r['Hours since success'] ? age(num(r['Hours since success'])) + ' ago' : 'too long ago') + '. Read again on the next run.' })),
      ...unknown.map((r) => ({ name: r.Source, means: 'Not read yet.' }))];
    $('sys-status').textContent = needs.length ? needs.length + (needs.length === 1 ? ' thing needs you.' : ' things need you.') : 'Nothing needs you.';
    // B-080, D-072: lead with the first line of the PK queue (the engine writes it hourly from to-do rows open now), never from notes
    const q0 = (data.pkQueue || [])[0], q0t = q0 && String(q0.line || '').replace(/^[A-Za-z]+-[\w-]+:\s*/, '').replace(/\s*\(time not given[^)]*\)/, '').trim();
    if (q0t) $('sys-status').textContent += ' First: ' + q0t + (q0.frees ? ' (' + q0.frees + ')' : '');
    $('sys-proof').textContent = [!src.length && !routines.length ? 'Nothing checked yet' : probs.length ? who + ' is on ' + probs.length : '',
      routines.length ? (routines.length - badRuns.length) + ' of ' + routines.length + ' routines ran' : '', oldest != null ? 'oldest data ' + age(oldest) : '', data.at ? 'checked ' + stamp(data.at) : ''].filter(Boolean).join(' · ');
    // K-106 part 4: one budget line, the tightest allowance first. Timer time is Google's daily allowance for the
    // engine's timed runs (every owner's engine sends it); Claude is PK's usage limit (his package sends usage; owners
    // see theirs in the Weekly). Nothing to show, no line. Close to a limit, the line turns amber.
    const hm = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const bud = [], tm = data.timer, us = data.usage;
    if (tm && tm.limit) bud.push({ pct: (num(tm.minutes) || 0) / tm.limit, text: 'timer time ' + Math.round(num(tm.minutes) || 0) + ' of ' + tm.limit + ' min today, resets overnight' });
    if (us && !us.error && us.asOf) {
      const last = (us.limits || []).slice(-1)[0], at = last ? new Date(String(last).replace(' ', 'T')) : null;
      if (at && !isNaN(at) && Date.now() - at.getTime() < 5 * 3600 * 1000) bud.push({ pct: 1, text: 'Claude limit hit ' + hm(at) + ', back about ' + hm(new Date(at.getTime() + 5 * 3600 * 1000)) });
      else bud.push({ pct: 0, text: 'Claude ' + (num(us.today) || 0) + ' units today, no limit hit' });
    }
    bud.sort((a, b) => b.pct - a.pct);
    $('sys-budget').hidden = !bud.length;
    $('sys-budget').textContent = bud.length ? 'Budget: ' + bud.map((b) => b.text).join(' · ') + '.' : '';
    $('sys-budget').style.color = bud.length && bud[0].pct >= 0.8 ? 'var(--warn)' : '';
    $('sys-kpis').hidden = true; // pace and efficiency are the dev project's gauges, on the dev board (D-056), not here
    $('sys-problems').hidden = !needs.length;
    $('sys-problems').replaceChildren(...needs.map(needRow));
    $('sys-f-on').hidden = !probs.length;
    $('sys-on-sum').textContent = who + ' is on ' + probs.length;
    fill('sys-on', probs.map((p) => el('li', null, el('span', { class: 'grow' }, p.name, el('span', { class: 'sub', text: p.means })))), '');
    const bars = (rows, unit) => rows.length ? el('div', { class: 'bars' }, ...rows.map(([label, v, sub]) => el('div', { class: 'bar' }, el('span', { class: 'bl', text: label }), el('span', { class: 'bt' }, el('i', { style: 'width:' + Math.max(3, v / rows[0][1] * 100) + '%' })), el('span', { class: 'bv', text: sub })))) : el('p', { class: 'muted', text: 'None.' });
    const byKind = {}; fr.forEach((f) => { const k = f.Kind; byKind[k] = byKind[k] || { n: 0, m: 0 }; byKind[k].n++; byKind[k].m += num(f['Minutes lost (est.)']) || 0; });
    put('sys-pareto', bars(Object.entries(byKind).map(([k, o]) => [k, o.n, o.n + (o.m ? ' · ' + o.m + ' min' : '')]).sort((a, b) => b[1] - a[1])));
    const byFeat = {}; fr.forEach((f) => { const k = f.Feature || 'Other'; byFeat[k] = (byFeat[k] || 0) + 1; });
    put('sys-hot', bars(Object.entries(byFeat).map(([k, n]) => [k, n, String(n)]).sort((a, b) => b[1] - a[1]).slice(0, 6)));
    const byAd = {}; runsAll.forEach((r) => { const k = r.Adapter; (byAd[k] = byAd[k] || []).push(r); });
    fill('sys-adapters', Object.entries(byAd).sort((a, b) => b[1].length - a[1].length).map(([k, rs]) => {
      const ok = rs.filter((r) => r.Status === 'OK').length, mins = median(rs.map((r) => num(r['Duration (min)']))), calls = median(rs.map((r) => num(r['Tool calls'])));
      return el('li', null, el('span', { class: 'grow' }, k, el('span', { class: 'sub', text: [mins != null ? mins + ' min' : '', rs[rs.length - 1].Started || ''].filter(Boolean).join(' · ') })),
        el('span', { class: 'pill ' + (ok === rs.length ? 'ok' : 'warn'), text: ok + '/' + rs.length + ' OK' }));
    }), 'None yet.');
    $('sys-sources').replaceChildren(...src.filter((r) => r['Fresh?'] !== 'n/a' || r.Status === 'Live').map((r) => el('span', { class: 'chip ' + (r['Fresh?'] === 'Fresh' ? '' : r['Fresh?'] === 'Stale' ? 'bad' : r['Fresh?'] === 'Unknown' ? 'warn' : ''), title: (r.Notes || '') }, el('i'), r.Source + (r['Hours since success'] ? ' · ' + r['Hours since success'] + 'h' : r['Fresh?'] === 'Unknown' ? ' · no run yet' : ''))));
    const since = Date.now() - 24 * 3600 * 1000;
    const runs = (data.runs || []).filter((r) => r['Run ID']).filter((r) => { const d = new Date(String(r.Started).replace(' ', 'T')); return isNaN(d) || d.getTime() >= since; }).reverse();
    fill('sys-runs', runs.map((r) => el('li', null, el('span', { class: 'grow' }, r.Adapter, el('span', { class: 'sub', text: [String(r.Started || '').replace(/^\d{4}-\d{2}-\d{2}\s*/, ''), r['Duration (min)'] ? r['Duration (min)'] + ' min' : ''].filter(Boolean).join(' · ') })), el('span', { class: 'pill ' + (r.Status === 'OK' ? 'ok' : r.Status === 'Partial' || r.Status === 'Skipped' ? 'warn' : 'bad'), text: r.Status || '?' }))), 'None.');
    // indicators
    const inds = (data.lists || []).filter((r) => r.List === 'Indicator');
    const health = data.health || [];
    const box = $('sys-health');
    box.replaceChildren(...inds.map((ind) => {
      const pts = health.filter((h) => h.Indicator === ind.Value).map((h) => ({ d: h.Date, v: num(h.Value) })).filter((p) => p.v != null).sort((a, b) => a.d.localeCompare(b.d)).slice(-60);
      const vals = pts.map((p) => p.v);
      const lim = vals.length >= 15 ? xmr(vals.slice(0, -1)) : null;
      const sig = signal(vals, lim);
      return el('div', { class: 'ind' },
        el('div', { class: 'h' }, el('span', null, el('b', { text: ind.Value }), ind.Target ? el('span', { class: 'muted', text: ' · ' + ind.Target }) : null),
          el('span', { class: 'pill ' + (sig ? 'warn' : pts.length ? 'ok' : ''), text: sig || (pts.length >= 15 ? 'Steady' : pts.length ? pts.length + '/15' : 'No data') })),
        pts.length ? chart(pts, lim) : null);
    }));
    fill('sys-friction', (data.friction || []).slice(-10).reverse().map((f) => el('li', null, el('span', { class: 'grow' }, f['What happened'], el('span', { class: 'sub', text: f.Feature || '' })), el('span', { class: 'pill', text: f.Kind }))), 'None.');
    // empty insight cards say nothing: hide them
    $('sys-f-trends').hidden = !inds.length;
    $('sys-f-snags').hidden = !fr.length;
    renderRules();
  }

  // ---------- Face ID / Touch ID lock (a passkey on this device; nothing leaves the device) ----------
  const LOCK_AFTER = 5 * 60000;
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const lockOn = () => !!store.get('life.passkey');
  let hiddenAt = 0;
  function showLock(on) { $('lock').hidden = !on; document.body.classList.toggle('locked', on); }
  async function unlock() {
    $('lock-msg').textContent = '';
    try {
      await navigator.credentials.get({ publicKey: { challenge: rand(32), rpId: location.hostname, userVerification: 'required', timeout: 60000,
        allowCredentials: [{ type: 'public-key', id: unb64(store.get('life.passkey')) }] } });
      showLock(false);
    } catch (e) { $('lock-msg').textContent = 'Try again.'; }
  }
  async function toggleLock() {
    if (lockOn()) { store.del('life.passkey'); lockState(); return; }
    try {
      const cred = await navigator.credentials.create({ publicKey: { challenge: rand(32), rp: { name: 'tomten', id: location.hostname },
        user: { id: rand(16), name: 'tomten on this device', displayName: 'tomten' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60000 } });
      store.set('life.passkey', b64(cred.rawId)); lockState();
    } catch (e) { $('lock-state').textContent = 'Lock not set (' + (e.name || 'error') + ').'; }
  }
  function lockState() {
    const ok = !HOSTED && !!(window.PublicKeyCredential && navigator.credentials);
    $('lock-toggle').hidden = !ok;
    $('lock-toggle').textContent = lockOn() ? 'Turn off lock' : 'Lock with Face ID';
    $('lock-state').textContent = !ok ? (HOSTED ? 'Your phone’s lock protects it.' : 'No Face ID in this browser.') : lockOn() ? 'Locks after 5 minutes away.' : 'Not locked.';
  }
  $('unlock').addEventListener('click', unlock);
  $('lock-toggle').addEventListener('click', toggleLock);
  // PK Dec 7 12:08 ('build everything': headphone mics heard badly): Ragnar's ears. Instead of the phone's own speech
  // recognition, the app records what PK says (echo cancelling, noise suppression) and ragnar-ask turns it into words
  // with ElevenLabs Scribe, which copes far better with Bluetooth and room mics. Off by default; this button or
  // 'use your ears' / 'use the phone's ears' switches it. No live captions while listening: the words show once heard.
  const earsState = () => { const on = store.get('life.ears') === '1'; if ($('ears-toggle')) $('ears-toggle').textContent = on ? 'Use the phone’s own listening' : 'Use Ragnar’s ears';
    if ($('ears-state')) $('ears-state').textContent = on ? 'Ragnar’s ears: on. Better with headphones and across a room; the words show once he has heard you.' : 'Listening: the phone’s own. Try Ragnar’s ears if headphones mishear you.'; };
  if ($('ears-toggle')) $('ears-toggle').addEventListener('click', () => { store.set('life.ears', store.get('life.ears') === '1' ? '0' : '1'); earsState(); });
  earsState();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (lockOn() && hiddenAt && Date.now() - hiddenAt > LOCK_AFTER) showLock(true);
  });
  lockState();
  if (lockOn()) showLock(true);

  // ---------- wiring ----------
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.go, true)));
  $('sys-btn').addEventListener('click', () => go('system', true));
  // one listener for the whole switch: the buttons for elevated projects are added after load (D-048)
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('.proj-seg button'); if (!b) return;
    if (b.dataset.screen) { curScreen = b.dataset.screen; store.set('life.pscreen', curScreen); if (data) { projSeg(); renderScreens(); } }
    go(b.dataset.proj, true); });
  document.querySelectorAll('#today-seg button').forEach((b) => b.addEventListener('click', () => { focusPick = b.dataset.focus; focusPickedAt = Date.now(); if (data) renderToday(); }));
  setInterval(() => { if (data && document.visibilityState === 'visible' && !householdOnly()) renderToday(); }, 60000);
  $('refresh').addEventListener('click', () => load(true));
  let talked = false; // the box's words came by Talk (B-095 step 4: the answer is then spoken)
  $('add-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inp = $('add-text'), text = inp.value.trim(); if (!text) return;
    // A statement about the person (a meal, a weigh-in, the pantry) is raw capture, not a shared to-do:
    // it keeps to their own private sheet until a routine files it where it belongs.
    const STATEMENT = /^(i |we |my |had |ate |drank |finished |used the last|we'?re out|out of |ran out|weigh[- ]?in|waist|weight |bodyfat|body fat|note that|journal:|felt |slept )/i;
    const now = $('add-now').checked, priv = !householdOnly() && ($('add-private').checked || STATEMENT.test(text));
    // B-093: the box clears at once so the next thing can be typed; the capture goes in the background, and if the
    // engine refuses it the words come back into the box (or the banner, if something new was typed) with one plain line.
    inp.value = ''; $('add-now').checked = false; $('add-private').checked = false; inp.focus();
    // B-095 step 3b/4: words the engine recognised as one Pantry item out or low come back as 'ok said: <sentence>';
    // the sentence shows in the banner, and is spoken aloud when the words came by Talk.
    const spoken = talked; talked = false;
    post({ action: 'todo', text, now, private: priv, due: now ? todayIso() : '' })
      .then((t) => { const m = /^ok said: (.+)$/.exec(String(t || ''));
        if (m && spoken && window.speechSynthesis && window.SpeechSynthesisUtterance) { try { speechSynthesis.speak(new SpeechSynthesisUtterance(m[1])); } catch (_) {} }
        if (m) alertBanner(m[1]); // shown now, and again after the refresh (a good read clears the banner)
        Promise.resolve(load(true)).then(() => { if (m) alertBanner(m[1]); }); })
      .catch((e) => { const why = String(e.message || e).replace(/^refused:\s*/, '');
        if (!inp.value.trim()) { inp.value = text; alertBanner('That didn’t save, so it is back in the box: ' + why); }
        else alertBanner('That didn’t save: “' + clip(text, 60) + '” (' + why + ')'); });
  });
  // B-095 part 2 (D-069, D-074 free version first): talk instead of typing, where the device itself can turn speech into
  // words (no model, no money). Tap Talk, speak, and the words show in the box as they are heard; it stops by itself
  // after a pause (or tap again). Nothing is sent by itself: the words wait in the box for Enter, so a mishearing is
  // fixed first. A device without speech recognition never shows the button.
  (() => { const SR = window.SpeechRecognition || window.webkitSpeechRecognition, b = $('add-mic'); if (!SR || !b) return;
    b.hidden = false; let rec = null, ceiling = null;
    // B-095 fix (PK's iPhone, Dec 6 15:42): iOS WebKit in a Home Screen app often never fires onend after stop(), which
    // froze the button on 'Listening…'. So the stop tap resets the button at once, aborts a recognizer still alive
    // 800 ms later, listening ends by itself after 15 s, and events from a recognizer that is no longer current are ignored.
    const done = () => { rec = null; clearTimeout(ceiling); b.setAttribute('aria-pressed', 'false'); b.textContent = 'Talk'; $('add-text').focus(); };
    const end = (r) => { if (!r) return; if (rec === r) done(); try { r.stop(); } catch (_) {} setTimeout(() => { try { r.abort(); } catch (_) {} }, 800); };
    b.addEventListener('click', () => {
      if (rec) { end(rec); return; }
      const inp = $('add-text'), base = inp.value.trim(), r = new SR(); rec = r;
      r.lang = navigator.language || 'en-US'; r.interimResults = true; r.continuous = false;
      r.onresult = (e) => { if (rec !== r) return; talked = true; let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; inp.value = (base ? base + ' ' : '') + t.trim(); };
      r.onerror = (e) => { if (rec !== r) return; if (/not-allowed/.test(e.error || '')) alertBanner('The microphone is off for tomten. Allow it in your settings to talk.'); done(); };
      r.onend = () => { if (rec === r) done(); };
      askWarm();
      try { r.start(); b.setAttribute('aria-pressed', 'true'); b.textContent = 'Listening… tap to stop'; ceiling = setTimeout(() => end(r), 15000); } catch (_) { done(); }
    });
  })();
  $('setup-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const raw = $('setup-url').value.trim(), link = raw.includes('#') ? new URLSearchParams(raw.split('#')[1]) : null;
    if (link && link.get('u') && link.get('k')) { store.set('life.url', link.get('u')); store.set('life.key', link.get('k')); }
    else { store.set('life.url', raw); store.set('life.key', $('setup-key').value.trim()); }
    linkCoach();
    $('tabs').hidden = false; $('sys-btn').hidden = false; go('today', true); load(true);
  });
  // appearance: Auto follows the phone; Light/Dark stick on this device (tomten.theme)
  const themeSeg = $('theme-seg');
  const paintTheme = () => { const t = store.get('tomten.theme') || ''; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; themeSeg && themeSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.themePick || '') === t))); };
  themeSeg && themeSeg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const t = b.dataset.themePick; if (t) store.set('tomten.theme', t); else store.del('tomten.theme'); paintTheme(); }));
  paintTheme();
  $('forget').addEventListener('click', () => { store.del('life.url'); store.del('life.key'); store.del('life.cache'); data = null; showSetup(); });

  // ---------- K-104 (D-050): a screen tomten can take over ----------
  // Open https://…/tomten/#surface&su=<engine>&sk=<screen key> on any TV, tablet or Mac: it remembers itself and shows
  // only what PK sends to its place or what follows him there, asking the engine every few seconds over whatever network
  // it is on. Idle, it is a clock. A tap says 'I'm here' (the view follows), unlocks sound and goes full screen.
  if (hash.get('sk') && hash.get('su')) { store.set('life.surface.key', hash.get('sk')); store.set('life.surface.url', hash.get('su')); try { history.replaceState(null, '', location.pathname + '#surface'); } catch (_) {} }
  if (/^#surface\b/.test(location.hash || '') && store.get('life.surface.key') && store.get('life.surface.url')) { runSurface(); return; }
  function runSurface() {
    const url = store.get('life.surface.url'), key = store.get('life.surface.key');
    document.body.classList.add('surface'); document.title = 'tomten';
    const root = el('main', { id: 'surface', 'aria-live': 'polite' }); document.body.append(root);
    let lastId = null, idleSince = Date.now(), unlocked = false;
    const clock = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const paint = (st) => {
      if (st && st.view) {
        if (st.id === lastId) return; lastId = st.id; idleSince = 0;
        root.replaceChildren(el('p', { class: 'surf-say', text: st.say || st.view.title }), drawView(st.view));
        if (unlocked && st.say) speak(st.say); return;
      }
      lastId = ''; if (!idleSince) idleSince = Date.now();
      root.replaceChildren(el('p', { class: 'surf-clock', text: clock() }), el('p', { class: 'surf-place', text: st && st.place ? st.place + (st.here ? ' · you’re here' : '') : '' }));
    };
    const tick = async (here) => {
      try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'api=stage&k=' + encodeURIComponent(key) + (here ? '&here=1' : ''));
        const st = await r.json(); if (st.error) { root.replaceChildren(el('p', { class: 'surf-say', text: 'This screen is switched off.' })); return; } paint(st); } catch (_) {}
    };
    const loop = async () => { if (document.visibilityState === 'visible') await tick(false); setTimeout(loop, idleSince && Date.now() - idleSince > 600000 ? 15000 : 3000); };
    document.addEventListener('click', () => {
      unlocked = true; tick(true);
      try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); } catch (_) {}
      try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); } catch (_) {}
    });
    paint(null); loop();
  }

  if (installHint) {
    const mac = /Macintosh/.test(navigator.userAgent) && !('ontouchend' in document);
    alertBanner(mac ? 'Connected. Now, before you switch screens: File → Add to Dock.'
      : 'Connected. Now, before you switch screens: Share → Add to Home Screen.');
  }
  const start = (location.hash || '').slice(1);
  if (conn().url) { go(SCREENS.includes(start) ? start : 'today', false); if (data) render(); load(); } else showSetup();
  // B-095 part 6 / K-103: an icon shortcut or a phone Shortcut opens the app ready to take words (?do=tell types, ?do=talk listens)
  const doWhat = new URLSearchParams(location.search).get('do');
  if (doWhat && conn().url) {
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (_) {}
    setTimeout(() => { const mic = $('add-mic'), box = $('add-text'); if (doWhat === 'talk' && mic && !mic.hidden) mic.click(); else if (box) box.focus(); }, 250);
  }
  // B-091 1d (Dec 6 19:3x): the next quiet read starts POLL_MS after the last one ended, not on a fixed 15 s beat, so a slow
  // device (PK's Mac read took about 25 s on Speed) rests between reads instead of reading the engine non-stop
  const quietRead = async () => { try { if (document.visibilityState === 'visible' && conn().url) await load(false, true); } catch (_) {} setTimeout(quietRead, POLL_MS); };
  setTimeout(quietRead, POLL_MS);
  setInterval(freshLine, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && conn().url && Date.now() - last > 20000) load(); });
  if (HOSTED) { const c = $('coach-link'); if (c) c.hidden = true; const f = $('forget'); if (f) f.hidden = true; }
  if (!HOSTED && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
