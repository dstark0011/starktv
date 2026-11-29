// Downloads: save a series/film for offline, see it in the Downloads section, play it from disk, delete it.
// Fakes the native DownloadManager bridge (startDownload/downloadStatus/deleteDownload) in memory.
const { chromium } = require('playwright');
const ROOT = require('path').resolve(__dirname, '..'); const OUT = ROOT + '/tests/out/';

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 800, height: 370 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); const now = Math.floor(Date.now() / 1000);
  await p.route('http://mock.test/**', r => { const u = r.request().url(); const act = (u.match(/action=([a-z_]+)/) || [])[1]; let body = '[]';
    if (!act) body = JSON.stringify({ user_info: { auth: 1, status: 'Active', exp_date: String(now + 9e6) } });
    else if (act === 'get_live_categories') body = JSON.stringify([{ category_id: 1, category_name: 'UK' }]);
    else if (act === 'get_live_streams') body = JSON.stringify([{ stream_id: 1, name: 'BBC One', category_id: 1 }]);
    else if (act === 'get_series_info') body = JSON.stringify({ info: { plot: 'A show.' }, episodes: { '1': [
      { id: '101', episode_num: '1', title: 'Pilot', container_extension: 'mkv' },
      { id: '102', episode_num: '2', title: 'Second', container_extension: 'mkv' }] } });
    else if (act === 'get_vod_info') body = JSON.stringify({ info: { plot: 'A film.', movie_image: '' }, movie_data: { container_extension: 'mp4' } });
    r.fulfill({ status: 200, contentType: 'application/json', body }); });
  await p.route('https://**', r => r.abort());
  await p.addInitScript(() => {
    const prof = { profiles: [{ id: 'p1', name: 'Home', type: 'xtream', server: 'http://mock.test', user: 'u', pass: 'p' }], last: 'p1', autoConnect: true };
    window.__calls = []; window.__dl = {};
    const stat = () => JSON.stringify({ state: 'idle' });
    window.AndroidBridge = { loadProfiles: () => JSON.stringify(prof), saveProfiles: () => true, log: () => {}, status: stat, refreshStatus: stat,
      play: u => (window.__calls.push('play:' + u), true), stop: () => {}, togglePause: () => {}, setBounds: () => {}, setVisible: () => {}, setFullscreen: () => {},
      exitApp: () => {}, toast: t => window.__calls.push('toast:' + t), version: () => '4.0.1', setOptions: () => {}, isTv: () => false, setOrientation: () => {},
      // fake DownloadManager
      startDownload: (key, url, name) => { window.__dl[key] = { key, name, state: 'running', pct: 5, bytes: 5e6, total: 1e8, uri: 'file:///dl/' + key.replace(/[^a-z0-9]/gi, '_') + '.mkv' }; window.__calls.push('start:' + key); return true; },
      downloadStatus: () => JSON.stringify(Object.values(window.__dl)),
      deleteDownload: key => { delete window.__dl[key]; window.__calls.push('del:' + key); } }; });
  await p.goto('file://' + ROOT + '/app/src/main/assets/web/index.html?phone=1'); await p.waitForTimeout(1500);

  // open a series, wait for episodes, click "Download season"
  await p.evaluate(() => itemModal({ kind: 'series', id: '10', name: 'Test Show', icon: '' })); await p.waitForTimeout(500);
  const hasBtn = await p.evaluate(() => !!document.querySelector('#nfModal [data-go="dlseason"]'));
  console.log('download-season button shown:', hasBtn);
  await p.evaluate(() => document.querySelector('#nfModal [data-go="dlseason"]').click()); await p.waitForTimeout(300);
  console.log('started downloads:', await p.evaluate(() => window.__calls.filter(c => c.startsWith('start:'))));
  console.log('saved meta count:', await p.evaluate(() => JSON.parse(localStorage.getItem('dl:p1') || '[]').length));

  // go to the Downloads section – should list both episodes, in progress
  await p.evaluate(() => setSection('downloads')); await p.waitForTimeout(400);
  console.log('rows:', await p.evaluate(() => document.querySelectorAll('#itemList .dl-row').length),
    'states:', await p.evaluate(() => [...document.querySelectorAll('#itemList .dl-row')].map(r => r.dataset.state)));

  // one finishes → shows Ready, and tapping it plays from the local file
  await p.evaluate(() => { window.__dl['series:101'].state = 'done'; window.__dl['series:101'].pct = 100; renderDownloads(); }); await p.waitForTimeout(200);
  console.log('ready text:', await p.evaluate(() => document.querySelector('#itemList .dl-row[data-state="done"] .dl-ok')?.textContent));
  await p.evaluate(() => document.querySelector('#itemList .dl-row[data-state="done"]').click()); await p.waitForTimeout(1200);
  console.log('played local:', await p.evaluate(() => window.__calls.filter(c => c.startsWith('play:'))));

  // delete one → removed from the list and from native
  await p.evaluate(() => setSection('downloads')); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('#itemList .dl-row .dl-del').click()); await p.waitForTimeout(200);
  console.log('after delete rows:', await p.evaluate(() => document.querySelectorAll('#itemList .dl-row').length),
    'del call:', await p.evaluate(() => window.__calls.filter(c => c.startsWith('del:'))));

  // a film gets a Download button too
  await p.evaluate(() => itemModal({ kind: 'movie', id: '5', name: 'Test Film', ext: 'mp4', icon: '' })); await p.waitForTimeout(400);
  console.log('film download button:', await p.evaluate(() => !!document.querySelector('#nfModal [data-go="dl"]')));
  await p.screenshot({ path: OUT + 'downloads.png' });
  console.log('errs', errs); await b.close();
})();
