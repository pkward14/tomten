// tomten canary: the dev board (devboard.js) rendered in Chromium with made-up rows (B-053). A release whose Result
// says it waits but whose 'Landed on' is filled has landed and stays out of In flight; one with 'Landed on' blank is
// listed as Not landed; a release that never waited is not listed. Usage: node devboard-test.js [repo root].
// Needs Playwright with Chromium on the machine (no npm install).
const { chromium } = require('playwright');
const path = require('path');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
(async () => {
  const res = [], ok = (name, cond, detail) => res.push([cond ? 'PASS' : 'FAIL', name, detail || '']);
  const b = await chromium.launch(), p = await b.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.setContent('<html><head><style>:root{--panel:#fff;--line:#ddd;--fg:#222;--bg:#fff;--muted:#666;--r:12px}</style></head><body><div id="x"></div></body></html>');
  await p.addScriptTag({ path: path.join(ROOT, 'devboard.js') });
  const out = await p.evaluate(() => {
    const releases = [
      { 'Release ID': 'R-901', Date: '2026-12-01', 'What changed': 'Landed release', Result: 'Waits on A-x (PK save)', 'Landed on': '2026-12-02' },
      { 'Release ID': 'R-902', Date: '2026-12-03', 'What changed': 'Still waiting release', Result: 'Waits on A-y', 'Landed on': '' },
      { 'Release ID': 'R-903', Date: '2026-12-04', 'What changed': 'Plain release', Result: 'Live', 'Landed on': '' }];
    const backlog = [{ 'Backlog ID': 'B-901', Idea: 'Thing in progress', Status: 'In progress', 'Added on': '2026-12-01' }];
    TomtenDev.render(document.getElementById('x'), { backlog, releases, tasks: [], health: [], lists: [], usage: [], today: '2026-12-06' });
    const fold = [...document.querySelectorAll('details')].find((d) => /In flight/.test((d.querySelector('summary') || {}).textContent || ''));
    return { head: fold ? fold.querySelector('summary').textContent : '', text: fold ? fold.textContent : '' };
  });
  ok('Dev board renders with no page errors', errs.length === 0, errs.join(' | '));
  ok('In flight counts the unlanded release and the In progress row (2)', /In flight · 2/.test(out.head), out.head);
  ok('A release with Landed on filled is not In flight, whatever its Result says (B-053)', !/R-901/.test(out.text));
  ok('A release with Landed on blank that waits is listed as Not landed', /R-902/.test(out.text) && /Not landed/.test(out.text));
  ok('A release that never waited is not listed', !/R-903/.test(out.text));
  const ev = await p.evaluate(() => {
    TomtenDev.render(document.getElementById('x'), { backlog: [], releases: [], tasks: [], lists: [], usage: [], today: '2026-12-06',
      health: [{ Date: '2026-12-04', Indicator: 'Speed: open (ms)', Value: '3000' }, { Date: '2026-12-05', Indicator: 'Speed: open (ms)', Value: '1240' }, { Date: '2026-12-05', Indicator: 'Speed: open p90 (ms)', Value: '4100' }] });
    return (document.querySelector('.tdv-ev') || {}).textContent || '';
  });
  ok('B-092: the evidence line gives the newest open-time median and slowest tenth', /opens in 1\.2 s \(slowest tenth 4\.1 s\)/.test(ev), ev);
  const cr = await p.evaluate(() => {
    const backlog = [
      { 'Backlog ID': 'B-911', Idea: 'Closed this week', Status: 'Done', 'Added on': '2026-11-20', 'Done on': '2026-12-04' },
      { 'Backlog ID': 'B-912', Idea: 'Closed this week too', Status: 'Done', 'Added on': '2026-12-02', 'Done on': '2026-12-05' },
      { 'Backlog ID': 'B-913', Idea: 'Added this week', Status: 'To build', 'Added on': '2026-12-03' },
      { 'Backlog ID': 'B-914', Idea: 'Later idea added this week', Status: 'Later', 'Added on': '2026-12-06' },
      { 'Backlog ID': 'B-915', Idea: 'Closed long ago', Status: 'Done', 'Added on': '2026-11-01', 'Done on': '2026-11-20' }];
    TomtenDev.render(document.getElementById('x'), { backlog, releases: [], tasks: [], health: [], lists: [], usage: [], today: '2026-12-06' });
    return document.getElementById('x').textContent;
  });
  ok('B-106: the Launch pace card gives the 7-day close ratio, Later rows counted as added (2 closed / 3 added = 0.67)', /Close ratio 0\.67 \(7 days: 2 closed, 3 added; target 1\.3\)/.test(cr), (cr.match(/Close ratio[^)]*\)/) || [''])[0]);
  const crNow = await p.evaluate(() => {
    const backlog = [{ 'Backlog ID': 'B-911', Idea: 'Closed this week', Status: 'Done', 'Added on': '2026-11-20', 'Done on': '2026-12-04' }, { 'Backlog ID': 'B-913', Idea: 'Added this week', Status: 'To build', 'Added on': '2026-12-03' }];
    try { localStorage.setItem('tdv.view', 'all'); } catch (_) {}
    TomtenDev.render(document.getElementById('x'), { backlog, releases: [], tasks: [], health: [], lists: [], usage: [], now: { 'Close ratio (7 days)': '0.56', 'Closed (last 7 days)': '133', 'Added (last 7 days)': '239' }, today: '2026-12-06' });
    return document.getElementById('x').textContent;
  });
  ok('B-106: with the Now tab\'s measures sent (package p80), the card quotes Now exactly (0.56, 133 closed, 239 added)', /Close ratio 0\.56 \(7 days: 133 closed, 239 added; target 1\.3\)/.test(crNow), (crNow.match(/Close ratio[^)]*\)/) || [''])[0]);
  const ef = await p.evaluate(() => {
    const run = (vals) => { TomtenDev.render(document.getElementById('x'), { backlog: [], releases: [], tasks: [], lists: [], usage: null, today: '2026-12-06',
      health: vals.map((v, i) => ({ Date: '2026-12-0' + (i + 2), Indicator: 'I20 Token efficiency', Value: String(v) })) });
      const c = document.querySelector('.tdv-eff'), d = c && c.querySelector('details.tdv-eff-more');
      return { say: ((c && c.querySelector('.tdv-eff-say')) || {}).textContent || '', folded: !!d && !d.open && !!d.querySelector('.tdv-eff-line, .tdv-eff-bars') }; };
    return { red: run([65, 66, 64]), watch: run([85, 75]), fine: run([70, 84]), none: run([]) };
  });
  ok('B-081: the efficiency card leads with one sentence on whether anything needs PK (D-040 bands)', /^Running heavy/.test(ef.red.say) && /being watched/.test(ef.watch.say) && /^Fine\. Nothing for you to do\.$/.test(ef.fine.say) && /first score/.test(ef.none.say), JSON.stringify(ef));
  ok('B-081: the chart and bars sit folded behind Details', ef.red.folded && ef.fine.folded, JSON.stringify([ef.red.folded, ef.fine.folded]));
  await b.close();
  res.forEach((r) => console.log(r.join(' | ')));
  const bad = res.filter((r) => r[0] === 'FAIL');
  console.log((bad.length ? 'CANARY FAIL: ' : 'CANARY OK: ') + 'dev board ' + (res.length - bad.length) + ' passed, ' + bad.length + ' failed');
  process.exit(bad.length ? 1 : 0);
})();
