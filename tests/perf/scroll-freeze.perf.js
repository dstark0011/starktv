// Fire Stick freeze hunt: big playlist, CPU slowed; hold Down through a channel list and through search results.
const { chromium } = require('playwright');
const ROOT = require('path').resolve(__dirname, '../..'); const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--no-proxy-server'] }); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const live = fs.readFileSync(ROOT + '/tests/perf/live.json'); const now = Math.floor(Date.now() / 1000);
  await p.route('http://mock.test/**', async r => { const u = r.request().url(); const act = (u.match(/action=([a-z_]+)/) || [])[1];
    if (u.includes('xmltv.php')) return r.continue({ url: 'http://127.0.0.1:8765/x.xml' });
    let body = '[]'; if (!act) body = JSON.stringify({ user_info: { auth: 1, status: 'Active', exp_date: String(now + 9e6) } });
    else if (act === 'get_live_categories') body = JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ category_id: i + 1, category_name: 'UK ' + i })));
    else if (act === 'get_live_streams') body = live;
    r.fulfill({ status: 200, contentType: 'application/json', body }); });
  await p.route('https://**', r => r.fulfill({ status: 200, body: '{"events":[]}' }));
  await p.route('http://img.test/**', r => r.abort());
  await p.addInitScript(() => { const prof = { profiles: [{ id: 'p1', name: 'Home', type: 'xtream', server: 'http://mock.test', user: 'u', pass: 'p' }], last: 'p1', autoConnect: true };
    window.AndroidBridge = { loadProfiles: () => JSON.stringify(prof), saveProfiles: () => true, log() {}, status: () => '{}', refreshStatus: () => '{}', play() {}, stop() {}, togglePause() {}, setBounds() {}, setVisible() {},
      setFullscreen() {}, exitApp() {}, toast() {}, version: () => '4.30', versionCode: () => 1, setOptions() {}, isTv: () => true, voiceSearch() {}, hasVoice: () => false };
    window.__long = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] }); });
  const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.argv[2] || 6) });
  await p.goto('file://' + ROOT + '/app/src/main/assets/web/index.html');
  await p.waitForFunction(() => typeof xmltvState !== 'undefined' && xmltvState === 'ok', null, { timeout: 400000 }).catch(() => console.log('xmltv not ready'));
  const report = async label => { const l = await p.evaluate(() => { const x = window.__long; window.__long = []; return x; });
    console.log(label, 'long tasks:', l.length, 'max', Math.max(0, ...l), 'total', l.reduce((a, c) => a + c, 0), 'focus:', await p.evaluate(() => document.activeElement?.className + ' ' + (document.activeElement?.textContent || '').slice(0, 30))); };
  const hold = async n => { for (let i = 0; i < n; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(110); } await p.waitForTimeout(1500); };
  // A: Live TV list (a category with lots of channels)
  await p.evaluate(() => { window.__long = []; }); await p.evaluate(async () => { await setSection('guide'); }); await p.waitForTimeout(3000); await report('open guide');
  await p.evaluate(() => window.__tvFocusDefault?.()); await hold(60); await report('A: hold Down x40 in Live TV');
  // B: search, then down through the results
  await p.evaluate(async () => { await setSection('search'); }); await p.waitForTimeout(800); await report('open search');
  await p.evaluate(() => { const b = [...document.querySelectorAll('.scope-tile')].find(x => /Live TV/.test(x.textContent)); b?.click(); }); await p.waitForTimeout(800);
  await p.focus('#itemSearch'); for (const ch of 'golf') { await p.keyboard.type(ch); await p.waitForTimeout(200); } await p.waitForTimeout(6000); await report('B1: type "golf"');
  await p.evaluate(() => { const f = document.querySelector('#itemList li[data-idx], #itemList .ev-row, #itemList li[data-prog]'); f?.setAttribute('tabindex', '-1'); f?.focus(); });
  await hold(40); await report('B2: hold Down x40 in results');
  console.log('count', await p.evaluate(() => $('#itemCount').textContent), 'errors', errs); await b.close();
})();
