// Audiobook Studio for Windows: the same app as the iPhone version, in its own window,
// with Windows' built-in voices for fast speech and normal Save dialogs.
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell, Menu, session, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

// Serve the app from app://studio/ so storage, workers and modules behave like a website
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const ROOT = path.join(__dirname, 'app');

function createWindow() {
  const win = new BrowserWindow({
    width: 1220, height: 880, minWidth: 380, minHeight: 600,
    title: 'Audiobook Studio',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#f2f2f7',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, spellcheck: true, backgroundThrottling: false }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.loadURL('app://studio/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || p === '') p = '/index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT)) return new Response('Not allowed', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(null);
  // the microphone is used only to record your voice on the My Voice page
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media' && wc.getURL().startsWith('app://')));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media');
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());

/* ---------- Windows voices: a PowerShell voice service kept running in the background ---------- */
const { spawn } = require('child_process');
const VoiceService = (() => {
  let proc = null, ready = null, buf = '', queue = [];
  function start() {
    if (proc) return ready;
    const script = path.join(__dirname, 'voices.ps1').replace('app.asar', 'app.asar.unpacked');
    proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
    proc.stdout.setEncoding('utf8');
    let resolveReady, rejectReady;
    ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
    const timer = setTimeout(() => rejectReady(new Error('Windows voices did not start.')), 30000);
    proc.stdout.on('data', chunk => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
        if (line === 'READY') { clearTimeout(timer); resolveReady(); continue; }
        const job = queue.shift(); if (!job) continue;
        if (line.startsWith('OK ')) job.resolve(Buffer.from(line.slice(3), 'base64').toString('utf8'));
        else job.reject(new Error(line.replace(/^ERR\s*/, '') || 'Windows speech failed'));
      }
    });
    proc.stderr.on('data', () => {});
    const dead = err => {
      clearTimeout(timer); rejectReady(err);
      for (const j of queue.splice(0)) j.reject(err);
      proc = null; ready = null; buf = '';
    };
    proc.on('error', e => dead(new Error('Couldn\u2019t start Windows speech: ' + e.message)));
    proc.on('exit', () => dead(new Error('Windows speech stopped unexpectedly. Try again.')));
    return ready;
  }
  async function request(obj) {
    await start();
    return new Promise((resolve, reject) => {
      queue.push({ resolve, reject });
      proc.stdin.write(Buffer.from(JSON.stringify(obj), 'utf8').toString('base64') + '\n');
    });
  }
  return { request, stop() { if (proc) { try { proc.kill(); } catch {} } } };
})();
app.on('before-quit', () => VoiceService.stop());

const cleanName = n => String(n || '').replace(/^Microsoft\s+/i, '').replace(/\s+(Desktop|Mobile)$/i, '').trim();
ipcMain.handle('tts:voices', async () => {
  const list = JSON.parse(await VoiceService.request({ op: 'voices' }) || '[]');
  return (Array.isArray(list) ? list : [list]).filter(Boolean).map(v => ({
    id: v.id, name: cleanName(v.name), language: v.language || 'en-US',
    quality: String(v.id).startsWith('winrt:') ? 'enhanced' : 'default'
  }));
});

ipcMain.handle('tts:synth', async (_e, { text, voice, rate }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-'));
  const wf = path.join(dir, 'speech.wav');
  try {
    await VoiceService.request({ op: 'synth', text: String(text || ''), voice: voice || '', rate: Number(rate) || 1, out: wf });
    const { sampleRate, pcm } = readWav(fs.readFileSync(wf));
    return { sampleRate, pcm16: pcm.toString('base64') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// WAV -> 16-bit mono PCM (mixes stereo down, converts 8/24/32-bit if a voice uses them)
function readWav(b) {
  let o = 12, sampleRate = 22050, channels = 1, bits = 16, fmtTag = 1, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') { fmtTag = b.readUInt16LE(o + 8); channels = b.readUInt16LE(o + 10); sampleRate = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); }
    if (id === 'data') { data = b.subarray(o + 8, Math.min(b.length, o + 8 + size)); break; }
    o += 8 + size + (size & 1);
  }
  if (!data || !data.length) throw new Error('Windows speech produced no audio. Try another voice.');
  const bps = bits / 8, frames = Math.floor(data.length / (bps * channels)), out = Buffer.alloc(frames * 2);
  const sample = off => bits === 16 ? data.readInt16LE(off) / 32768 : bits === 8 ? (data[off] - 128) / 128
    : bits === 24 ? data.readIntLE(off, 3) / 8388608 : fmtTag === 3 ? data.readFloatLE(off) : data.readInt32LE(off) / 2147483648;
  for (let f = 0; f < frames; f++) {
    let v = 0;
    for (let c = 0; c < channels; c++) v += sample((f * channels + c) * bps);
    v = Math.max(-1, Math.min(1, v / channels));
    out.writeInt16LE(Math.round(v * 32767), f * 2);
  }
  return { sampleRate, pcm: out };
}

/* ---------- Saving files ---------- */
ipcMain.handle('file:save', async (e, files) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (files.length === 1) {
    const ext = path.extname(files[0].name).slice(1);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), files[0].name), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (r.canceled || !r.filePath) return [];
    fs.writeFileSync(r.filePath, Buffer.from(files[0].data));
    return [r.filePath];
  }
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder for the files', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths.length) return [];
  return files.map(f => { const p = path.join(r.filePaths[0], f.name); fs.writeFileSync(p, Buffer.from(f.data)); return p; });
});
ipcMain.handle('file:show', (_e, p) => { shell.showItemInFolder(p); });

// keep the PC from sleeping while a long conversion runs
let awakeId = null;
ipcMain.handle('power:keepAwake', (_e, on) => {
  if (on && awakeId === null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
});

/* ---------- Voice cloning (My Voice): Python workers installed separately ---------- */
require('./voiceclone').setup(() => BrowserWindow.getAllWindows()[0]);
