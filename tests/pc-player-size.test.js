// PC: click the picture for full screen, and drag the bar under the picture to resize it
const { chromium } = require('playwright');
const ROOT = require('path').resolve(__dirname, '..'); const OUT = ROOT + '/tests/out/';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1480, height: 1000 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); const now = Math.floor(Date.now() / 1000);
  await p.route('http://mock.test/**', r => { const u = r.request().url(); const act = (u.match(/action=([a-z_]+)/) || [])[1]; let body = '[]';
    if (!act) body = JSON.stringify({ user_info: { auth: 1, status: 'Active', exp_date: String(now + 9e6) } });
    else if (act === 'get_live_categories') body = JSON.stringify([{ category_id: 1, category_name: 'UK' }]);
    else if (act === 'get_live_streams') body = JSON.stringify([{ stream_id: 1, name: 'BBC One', category_id: 1 }]);
    r.fulfill({ status: 200, contentType: 'application/json', body }); });
  await p.route('https://**', r => r.abort());
  await p.addInitScript(() => {
    const prof = { id: 'p1', name: 'Home', type: 'xtream', server: 'http://mock.test', user: 'u', pass: 'p' };
    localStorage.setItem('profiles', JSON.stringify([prof])); localStorage.setItem('last', JSON.stringify('p1'));
    window.__full = []; window.__vlcEv = null;
    window.native = { setFull: on => window.__full.push(on), log() {}, version: () => '4.24', onPlayerStatus() {}, liveOptions() {},
      vlc: { onEvent: cb => { window.__vlcEv = cb; }, onState() {}, bounds() {}, visible() {}, fullscreen() {} } };
  });
  await p.goto('file://' + ROOT + '/windows/app/index.html'); await p.waitForTimeout(1500);
  const H = () => p.evaluate(() => Math.round($('#playerWrap').getBoundingClientRect().height));
  const h0 = await H();
  const bar = await p.$('#playerSizer'); const bb = await bar.boundingBox();
  await p.mouse.move(bb.x + 200, bb.y + 4); await p.mouse.down(); await p.mouse.move(bb.x + 200, bb.y - 120, { steps: 6 }); await p.mouse.up();
  const h1 = await H();
  console.log('drag up 120:', h0, '→', h1, 'saved', JSON.stringify(await p.evaluate(() => store.get('playerH'))));
  await p.reload(); await p.waitForTimeout(1200);
  console.log('after reload', await H());
  await p.dblclick('#playerSizer'); console.log('double-click reset', await H(), '(was', h0 + ')');
  // click the picture → full screen (built-in player)
  await p.evaluate(() => { S.current = { id: '1', kind: 'live', title: 'BBC One' }; });
  const vb = await (await p.$('#video')).boundingBox();
  await p.mouse.click(vb.x + vb.width / 2, vb.y + vb.height / 3);
  await p.waitForTimeout(400);
  console.log('click picture → full screen:', await p.evaluate(() => document.fullscreenElement?.id || null));
  await p.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(300);
  await p.mouse.click(vb.x + vb.width / 2, vb.y + vb.height - 20);
  await p.waitForTimeout(300);
  console.log('click on the controls bar → stays small:', await p.evaluate(() => document.fullscreenElement?.id || null));
  // VLC: a click on VLC's window
  await p.evaluate(() => { S.engineNow = 'vlc'; window.__vlcEv('click'); });
  console.log('VLC click → full:', await p.evaluate(() => [document.body.classList.contains('vlc-full'), window.__full.join()]));
  await p.evaluate(() => window.__vlcEv('click'));
  console.log('VLC click again (already full) → no change:', await p.evaluate(() => document.body.classList.contains('vlc-full')));
  await p.keyboard.press('Escape');
  console.log('Esc → small:', await p.evaluate(() => [document.body.classList.contains('vlc-full'), window.__full.join()]));
  await p.screenshot({ path: OUT + 'pc-player-size.png' });
  console.log('errors', errs); await b.close();
})();
