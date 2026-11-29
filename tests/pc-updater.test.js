// PC: update from inside the app – (1) the page's "Update now" box, (2) the download / unpack / check steps in windows/updater.js
// The last step (update.ps1 swapping the files on Windows) can only run on a real PC.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const upd = require(ROOT + '/windows/updater.js');
const URL_OK = 'https://github.com/dstark0011/starktv/releases/download/build-99/StarkTV-Windows.zip';

async function page() {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); const now = Math.floor(Date.now() / 1000);
  await p.route('http://mock.test/**', r => { const act = (r.request().url().match(/action=([a-z_]+)/) || [])[1];
    r.fulfill({ status: 200, contentType: 'application/json', body: act ? '[]' : JSON.stringify({ user_info: { auth: 1, status: 'Active', exp_date: String(now + 9e6) } }) }); });
  await p.route('https://api.github.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag_name: 'build-99', name: 'StarkTV 4.26.99 — PC: update button',
    body: '- **PC:** updates install themselves.\n', assets: [{ name: 'StarkTV.apk', browser_download_url: 'https://github.com/x/StarkTV.apk' }, { name: 'StarkTV-Windows.zip', browser_download_url: URL_OK }] }) }));
  await p.route('https://**', r => r.abort());
  await p.addInitScript(() => {
    localStorage.setItem('profiles', JSON.stringify([{ id: 'p1', name: 'Home', type: 'xtream', server: 'http://mock.test', user: 'u', pass: 'p' }])); localStorage.setItem('last', JSON.stringify('p1'));
    window.__c = []; window.__result = { ok: true };
    window.native = { log() {}, version: () => '4.25.55', onPlayerStatus() {}, liveOptions() {}, setFull() {},
      openLink: u => { window.__c.push('BROWSER:' + u); return Promise.resolve(true); },
      selfUpdate: u => { window.__c.push('selfUpdate:' + u); return Promise.resolve(window.__result); },
      onUpdate: cb => { window.__tell = cb; },
      vlc: { onEvent() {}, onState() {}, bounds() {}, visible() {}, fullscreen() {} } };
  });
  await p.goto('file://' + ROOT + '/windows/app/index.html'); await p.waitForTimeout(1200);
  console.log('check for updates →', await p.evaluate(() => updCheck(true)));
  console.log('box says:', await p.evaluate(() => $('#updMsg').textContent));
  await p.evaluate(() => document.querySelector('#updPop [data-up="go"]').click());
  await p.evaluate(() => window.__tell({ text: 'Downloading… 42%', pct: 42 }));
  console.log('Update now →', await p.evaluate(() => [window.__c.join(' | '), $('#updMsg').textContent]));
  console.log('browser opened?', await p.evaluate(() => window.__c.some(x => x.startsWith('BROWSER'))));
  // a failed update says so and can be tried again
  await p.evaluate(() => { window.__result = { ok: false, error: 'the download was cut short – try again' }; const b = document.querySelector('#updPop [data-up="go"]'); b.disabled = false; b.click(); });
  await p.waitForTimeout(100);
  console.log('failure →', await p.evaluate(() => [$('#updMsg').textContent, document.querySelector('#updPop [data-up="go"]').textContent, document.querySelector('#updPop [data-up="go"]').disabled]));
  await p.screenshot({ path: ROOT + '/tests/out/pc-updater.png' });
  console.log('page errors', errs); await b.close();
}

// a fake download server: net.fetch() handing back a zip in small pieces
function fakeNet(buf, { status = 200, lie = 0 } = {}) {
  return { fetch: async () => ({ ok: status === 200, status, headers: { get: h => h === 'content-length' ? String(buf.length + lie) : null },
    body: { getReader() { let pos = 0; return { read: async () => pos >= buf.length ? { done: true } : { done: false, value: new Uint8Array(buf.subarray(pos, pos += 4096)) } }; } } }) };
}
const unzip = async (zip, into) => { execFileSync('python3', ['-c', 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zip, into]); };
async function steps() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stv-upd-')); const src = path.join(tmp, 'src', 'StarkTV');
  fs.mkdirSync(path.join(src, 'resources', 'app'), { recursive: true });
  fs.writeFileSync(path.join(src, 'StarkTV v4.26.exe'), Buffer.alloc(60000, 1)); fs.writeFileSync(path.join(src, 'resources', 'app', 'main.js'), '// new');
  const zip = path.join(tmp, 'good.zip');
  execFileSync('python3', ['-c', 'import sys,shutil; shutil.make_archive(sys.argv[1][:-4], "zip", sys.argv[2])', zip, path.join(tmp, 'src')]);
  const good = fs.readFileSync(zip), said = [];
  const go = (o = {}) => upd.fetchAndUnpack({ net: fakeNet(good), url: URL_OK, dir: path.join(tmp, 'work'), tell: t => said.push(t), unzip, minBytes: 100, ...o });
  const fails = async (name, o) => { try { await go(o); console.log(name, '→ NOT refused (wrong)'); } catch (e) { console.log(name, '→ refused:', e.message); } };

  console.log('address check:', [URL_OK, 'https://github.com/someone/else/releases/download/x/StarkTV-Windows.zip', 'https://evil.test/StarkTV-Windows.zip', 'https://github.com/dstark0011/starktv/releases/download/b/../../x.zip'].map(upd.okUrl).join(' '));
  const r = await go();
  console.log('good download →', path.relative(tmp, r.dir), '|', r.exe, '| said:', said[0], '…', said[said.length - 2], '…', said[said.length - 1]);
  await fails('wrong address', { url: 'https://evil.test/StarkTV-Windows.zip' });
  await fails('server says 404', { net: fakeNet(good, { status: 404 }) });
  await fails('download cut short', { net: fakeNet(good, { lie: 5000 }) });
  await fails('far too small', { minBytes: 20e6 });
  await fails('zip without StarkTV in it', { net: fakeNet(fs.readFileSync((() => { const e = path.join(tmp, 'empty'); fs.mkdirSync(path.join(e, 'x'), { recursive: true }); fs.writeFileSync(path.join(e, 'x', 'a.txt'), 'x'.repeat(500));
    execFileSync('python3', ['-c', 'import sys,shutil; shutil.make_archive(sys.argv[1], "zip", sys.argv[2])', path.join(tmp, 'bad'), e]); return path.join(tmp, 'bad.zip'); })())) });

  // the app side: refuses to run anywhere but the installed Windows app, and never touches the folder then
  const handlers = {}; const logs = [];
  upd.setup({ app: { isPackaged: false, getPath: () => tmp, quit() { logs.push('QUIT'); } }, ipcMain: { handle: (n, f) => { handlers[n] = f; } }, net: fakeNet(good), log: l => logs.push(l) });
  console.log('not the installed app →', JSON.stringify(await handlers['self-update']({ sender: { send() {} } }, URL_OK)), '| quit called:', logs.includes('QUIT'));
  fs.rmSync(tmp, { recursive: true, force: true });
}
(async () => { await page(); await steps(); process.exit(0); })();
