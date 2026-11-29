// PC: VLC is part of StarkTV – a channel with no sound, and the "Play with VLC" button, both play in the StarkTV window.
// A separate program only opens when an external player is set in Settings.
const { chromium } = require('playwright');
const ROOT = require('path').resolve(__dirname, '..');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); const now = Math.floor(Date.now() / 1000);
  await p.route('http://mock.test/**', r => { const act = (r.request().url().match(/action=([a-z_]+)/) || [])[1];
    r.fulfill({ status: 200, contentType: 'application/json', body: act ? '[]' : JSON.stringify({ user_info: { auth: 1, status: 'Active', exp_date: String(now + 9e6) } }) }); });
  await p.route('https://**', r => r.abort());
  await p.addInitScript(() => {
    localStorage.setItem('profiles', JSON.stringify([{ id: 'p1', name: 'Home', type: 'xtream', server: 'http://mock.test', user: 'u', pass: 'p' }])); localStorage.setItem('last', JSON.stringify('p1'));
    window.__c = [];
    window.__full = [];
    window.native = { log() {}, version: () => '4.27.60', onPlayerStatus() {}, liveOptions() {}, setFull: on => window.__full.push(on), liveClose() {},
      openExternal: u => { window.__c.push('SEPARATE PROGRAM:' + u); return Promise.resolve({ ok: true, player: 'vlc.exe' }); },
      vlc: { play: u => { window.__c.push('in window:' + u); return Promise.resolve({ ok: true }); }, stop: () => Promise.resolve(true), cmd: () => Promise.resolve(),
        onEvent: cb => { window.__ev = cb; }, onState() {}, bounds() {}, visible() {}, fullscreen() {} } };
  });
  await p.goto('file://' + ROOT + '/windows/app/index.html'); await p.waitForTimeout(1200);
  const ch = { id: '1', kind: 'live', title: 'Sky Cinema', name: 'Sky Cinema', url: 'http://mock.test/live/1.ts' };
  const reset = () => p.evaluate(c => { window.__c = []; stopPlayer(); S.current = c; S.engineNow = 'builtin'; vlcUi(false); $('#btnExt').disabled = false; }, ch);

  console.log('button says:', await p.evaluate(() => $('#btnExt').textContent));
  await reset(); await p.evaluate(() => $('#btnExt').click()); await p.waitForTimeout(1200);
  console.log('press it →', await p.evaluate(() => [window.__c.join(' | '), 'engine ' + S.engineNow, 'button hidden while VLC plays: ' + $('#btnExt').hidden]));

  // a channel with no sound in the built-in player (Dolby) moves to VLC in the window by itself
  await reset();
  await p.evaluate(() => { const v = $('#video'); Object.defineProperty(v, 'paused', { configurable: true, value: false }); Object.defineProperty(v, 'webkitAudioDecodedByteCount', { configurable: true, value: 0 }); v.muted = false; v.volume = 1; checkSound('ac-3', true); });
  await p.waitForTimeout(1200);
  console.log('no sound →', await p.evaluate(() => window.__c.join(' | ')));

  // Live TV view, VLC playing: a real Full screen button on the VLC bar, and a way back out that needs no click on the picture
  const vis = sel => p.evaluate(q => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0; }, sel);
  console.log('Live TV view:', await p.evaluate(() => document.querySelector('.main').classList.contains('guide-mode')), '| Full screen button on the VLC bar showing:', await vis('#vlcFull'));
  await p.click('#vlcFull'); await p.waitForTimeout(400);
  console.log('press Full screen →', await p.evaluate(() => [document.body.classList.contains('vlc-full'), 'app told: ' + window.__full.join(), $('#vlcFull').textContent, 'picture ' + Math.round($('#playerWrap').getBoundingClientRect().height) + ' of ' + innerHeight]));
  await p.waitForTimeout(4200);
  console.log('no mouse reports from the app yet → bar stays:', await vis('#vlcBar'));
  await p.evaluate(() => window.__ev('mouse')); await p.waitForTimeout(4200);
  console.log('mouse still for 4 s → bar tucked away:', !(await vis('#vlcBar')), '| picture', await p.evaluate(() => Math.round($('#playerWrap').getBoundingClientRect().height) + ' of ' + innerHeight));
  await p.evaluate(() => window.__ev('mouse')); await p.waitForTimeout(200);
  console.log('mouse moves → bar back:', await vis('#vlcBar'));
  await p.click('#vlcFull'); await p.waitForTimeout(400);
  console.log('press Exit full screen →', await p.evaluate(() => [document.body.classList.contains('vlc-full'), 'app told: ' + window.__full.join(), $('#vlcFull').textContent]));

  // only when an external player is set in Settings does a separate program open
  await reset();
  await p.evaluate(() => { S.settings.player = 'C:\\\\Tools\\\\mpv.exe'; extLabel(); });
  console.log('with an external player set, button says:', await p.evaluate(() => $('#btnExt').textContent));
  await p.evaluate(() => $('#btnExt').click()); await p.waitForTimeout(2200);
  console.log('press it →', await p.evaluate(() => window.__c.join(' | ')));
  console.log('errors', errs); await b.close();
})();
