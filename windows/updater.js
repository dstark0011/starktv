// StarkTV for Windows: update from inside the app.
// Downloads the new StarkTV-Windows.zip, unpacks it to a temporary folder and checks it. Only then does StarkTV close;
// a small helper (update.ps1) copies the new files over the old ones and starts the new version.
// If anything goes wrong before that point, nothing in the StarkTV folder has been touched.
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

// only ever install StarkTV's own release file
const okUrl = u => /^https:\/\/github\.com\/dstark0011\/starktv\/releases\/download\/[\w.-]+\/StarkTV-Windows\.zip$/.test(String(u || ''));
const workDir = () => path.join(os.tmpdir(), 'starktv-update');

function run(cmd, args, env) {
  return new Promise(res => {
    let out = '';
    const p = spawn(cmd, args, { windowsHide: true, env: env ? { ...process.env, ...env } : process.env });
    p.stdout?.on('data', d => { out += d; }); p.stderr?.on('data', d => { out += d; });
    p.on('error', e => res({ code: -1, out: e.message }));
    p.on('close', code => res({ code, out: out.replace(/\s+/g, ' ').slice(-300) }));
  });
}

// Windows 10 and 11 come with tar.exe, which unpacks zips quickly; PowerShell is the fallback
async function unzipWin(zip, into) {
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  if (fs.existsSync(tar)) { const r = await run(tar, ['-xf', zip, '-C', into]); if (r.code === 0) return; }
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
    'Expand-Archive -LiteralPath $env:STARKTV_ZIP -DestinationPath $env:STARKTV_OUT -Force'], { STARKTV_ZIP: zip, STARKTV_OUT: into });
  if (r.code !== 0) throw new Error('couldn’t unpack the download (' + r.out + ')');
}

async function download(net, url, file, onPct) {
  const r = await net.fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('the download was refused (' + r.status + ')');
  const total = +r.headers.get('content-length') || 0;
  const out = fs.createWriteStream(file);
  let werr = null, got = 0, last = -1;
  out.on('error', e => { werr = e; });
  const reader = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (werr) throw werr;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise(res => { out.once('drain', res); out.once('error', res); });
      const pct = total ? Math.floor(got * 100 / total) : -1;
      if (pct !== last) { last = pct; onPct(pct, got); }
    }
  } finally { await new Promise(res => out.end(res)); }
  if (werr) throw werr;
  if (total && got !== total) throw new Error('the download was cut short – try again');
  return got;
}

// the unpacked zip must hold a StarkTV folder with the program in it
function findNew(root) {
  const dir = [path.join(root, 'StarkTV'), root].find(d => fs.existsSync(path.join(d, 'resources')));
  if (!dir) throw new Error('the download doesn’t look like StarkTV');
  const exe = fs.readdirSync(dir).find(f => /^StarkTV.*\.exe$/i.test(f));
  if (!exe) throw new Error('the download doesn’t look like StarkTV');
  return { dir, exe };
}

// download + unpack + check; returns where the new version is
async function fetchAndUnpack({ net, url, dir, tell, unzip = unzipWin, minBytes = 20e6 }) {
  if (!okUrl(url)) throw new Error('that isn’t a StarkTV update');
  fs.rmSync(dir, { recursive: true, force: true });
  const out = path.join(dir, 'new'); fs.mkdirSync(out, { recursive: true });
  const zip = path.join(dir, 'StarkTV-Windows.zip');
  tell('Downloading…', 0);
  const got = await download(net, url, zip, (pct, bytes) => tell(pct >= 0 ? `Downloading… ${pct}%` : `Downloading… ${Math.round(bytes / 1e6)} MB`, pct));
  if (got < minBytes) throw new Error('the download is too small to be StarkTV – try again');
  tell('Unpacking…', 100);
  await unzip(zip, out);
  return findNew(out);
}

function canWrite(dir) {
  try { const f = path.join(dir, '.starktv-write-test'); fs.writeFileSync(f, ''); fs.unlinkSync(f); return true; } catch { return false; }
}

// Start the install helper so that it outlives StarkTV. Windows' process manager (WMI) starts it outside StarkTV's
// own process group, so closing StarkTV can't take the helper down with it. Returns the helper's process id, or 0.
async function launchHelper(cmdLine, log) {
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
    '$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$env:STARKTV_CMD}; "RESULT $($r.ReturnValue) $($r.ProcessId)"'],
    { STARKTV_CMD: cmdLine });
  const m = /RESULT (\d+) (\d+)/.exec(r.out);
  if (m && m[1] === '0' && +m[2] > 0) return +m[2];
  log('update: Windows wouldn’t start the installer that way (' + r.out + ') – trying the other way');
  try {
    const p = spawn('cmd.exe', ['/d', '/s', '/c', 'start "" /min ' + cmdLine], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
    p.unref(); return p.pid || 0;
  } catch (e) { log('update: ' + e.message); return 0; }
}
const q = s => '"' + String(s).replace(/"/g, '') + '"';
const verOf = exe => (/v?(\d+\.\d+)/.exec(exe) || [])[1] || '';
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; };

// after an update: check the new version is the one running, from the same folder, and say so if not
function checkLastUpdate(app, log) {
  const f = path.join(app.getPath('userData'), 'update-pending.json');
  let p; try { p = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return; }
  try { fs.unlinkSync(f); } catch {}
  if (!p || Date.now() - (p.at || 0) > 24 * 3600e3) return;
  const have = verOf(app.getVersion()), here = path.dirname(process.execPath);
  if (have && p.want && newer(have, p.want) >= 0) { log(`update: now running ${have} from ${here}`); return; }
  log(`update: still on ${have} – the update to ${p.want} didn't install into ${p.dest}`);
  const msg = `The update to StarkTV ${p.want} didn't install, so this is still ${have}.\n\n` +
    `StarkTV is in:\n${p.dest}\n\nClose StarkTV, then unzip StarkTV-Windows.zip from GitHub over that folder.`;
  app.whenReady().then(() => setTimeout(() => { try { require('electron').dialog.showMessageBox({ type: 'warning', title: 'StarkTV update', message: msg }); } catch {} }, 3000));
}

function setup({ app, ipcMain, net, log }) {
  let busy = false;
  try { checkLastUpdate(app, log); } catch {}
  // tidy up what the last update left in the temp folder
  setTimeout(() => { if (!busy) fs.rm(workDir(), { recursive: true, force: true }, () => {}); }, 60000);
  ipcMain.handle('self-update', async (e, url) => {
    if (busy) return { ok: false, error: 'An update is already on its way.' };
    const tell = (text, pct) => { try { e.sender.send('upd-status', { text, pct }); } catch {} };
    const exe = process.execPath, dest = path.dirname(exe), dir = workDir();
    if (process.platform !== 'win32' || !app.isPackaged || !/^StarkTV/i.test(path.basename(exe))) return { ok: false, error: 'Updates only work in the installed StarkTV.' };
    if (!canWrite(dest)) return { ok: false, error: 'StarkTV can’t write to its own folder (' + dest + '), so it can’t update itself there.' };
    busy = true;
    try {
      log('update: downloading ' + url);
      const neu = await fetchAndUnpack({ net, url, dir, tell });
      // the helper runs from the temp folder, not from inside the folder it is about to overwrite
      const script = path.join(dir, 'update.ps1');
      fs.copyFileSync(path.join(__dirname, 'update.ps1'), script);
      const cmdLine = ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
        '-File', q(script), '-Src', q(neu.dir), '-Dest', q(dest), '-NewExe', q(neu.exe), '-OldExe', q(exe),
        '-LogFile', q(path.join(app.getPath('userData'), 'starktv-log.txt'))].join(' ');
      log(`update: unpacked ${neu.exe} – installing into ${dest} (the folder this StarkTV runs from)`);
      const pid = await launchHelper(cmdLine, log);
      if (!pid) throw new Error('Windows wouldn’t start the installer. The new version is unpacked in ' + neu.dir + ' – close StarkTV and copy it over ' + dest + '.');
      log('update: installer started (pid ' + pid + ') – closing StarkTV');
      try { fs.writeFileSync(path.join(app.getPath('userData'), 'update-pending.json'), JSON.stringify({ want: verOf(neu.exe), dest, at: Date.now() })); } catch {}
      tell('Installing – StarkTV will close and open again in a moment…', 100);
      setTimeout(() => app.quit(), 1200);
      return { ok: true };
    } catch (err) {
      busy = false;
      log('update: ' + (err && err.message || err));
      return { ok: false, error: String(err && err.message || err) };
    }
  });
}

module.exports = { setup, okUrl, fetchAndUnpack, findNew, download, verOf, newer };
