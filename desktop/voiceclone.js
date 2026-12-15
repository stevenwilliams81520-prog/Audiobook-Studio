// Voice cloning for Audiobook Studio on Windows (from Voice Cloner's Windows version).
// The models run in two Python "sidecar" workers, installed separately (several GB):
//   venv\       Chatterbox: expressive English + voice conversion (chatterbox_worker.py)
//   venv_omni\  OmniVoice: Welsh and 600+ languages (omni_worker.py)
// They speak one JSON request per line. Voices are kept in Documents\Audiobook Studio\Voices,
// named "Name (Label).wav" with a .json beside it, the same rules as the iPhone app.
const { app, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const SR = 24000;
const unpacked = p => p.replace('app.asar', 'app.asar.unpacked');
const SRC = unpacked(path.join(__dirname, 'voiceclone'));
const base = () => path.join(app.getPath('userData'), 'voiceclone');
const py = env => path.join(base(), env, 'Scripts', 'python.exe');
const installed = () => fs.existsSync(py('venv')) && fs.existsSync(py('venv_omni'));
const voicesDir = () => { const d = path.join(app.getPath('documents'), 'Audiobook Studio', 'Voices'); fs.mkdirSync(d, { recursive: true }); return d; };

let sendEvent = () => {};

/* ---------- workers ---------- */
function Worker(name, env, script, title) {
  let proc = null, ready = null, buf = '', queue = [];
  function start(onWait) {
    if (proc) return ready;
    if (!installed()) return Promise.reject(new Error('Voice cloning isn’t installed yet. Open My Voice and choose Install voice cloning.'));
    onWait && onWait(`Starting ${title} (the first time downloads the model, which takes a while)…`);
    proc = spawn(py(env), ['-u', path.join(base(), script)], { cwd: base(), windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
    proc.stdout.setEncoding('utf8');
    let resolveReady, rejectReady, started = false;
    ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
    proc.stdout.on('data', chunk => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('{')) continue;            // stray library output
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (!started) { started = true; resolveReady(msg); continue; }
        const job = queue.shift(); if (!job) continue;
        if (msg.ok) job.resolve(msg); else job.reject(new Error(`${title}: ${msg.error || 'failed'}`));
      }
    });
    let errTail = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', d => { errTail = (errTail + d).slice(-1500); });
    const dead = err => {
      if (!started) rejectReady(err);
      for (const j of queue.splice(0)) j.reject(err);
      proc = null; ready = null; buf = '';
    };
    proc.on('error', e => dead(new Error(`Couldn’t start ${title}: ${e.message}`)));
    proc.on('exit', code => dead(new Error(`${title} stopped (code ${code}). ${errTail.split('\n').filter(Boolean).slice(-3).join(' ')}`)));
    return ready;
  }
  async function request(obj, onWait) {
    await start(onWait);
    return new Promise((resolve, reject) => { queue.push({ resolve, reject }); proc.stdin.write(JSON.stringify(obj) + '\n'); });
  }
  return { start, request, get running() { return !!proc; }, stop() { if (proc) { try { proc.kill(); } catch {} } } };
}
const omni = Worker('omni', 'venv_omni', 'omni_worker.py', 'OmniVoice');
const cb = Worker('chatterbox', 'venv', 'chatterbox_worker.py', 'Chatterbox');
let lastLoaded = null;

/* ---------- WAV ---------- */
function readWav(b) {
  let o = 12, sampleRate = SR, channels = 1, bits = 16, fmtTag = 1, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') { fmtTag = b.readUInt16LE(o + 8); channels = b.readUInt16LE(o + 10); sampleRate = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); }
    if (id === 'data') { data = b.subarray(o + 8, Math.min(b.length, o + 8 + size)); break; }
    o += 8 + size + (size & 1);
  }
  if (!data || !data.length) throw new Error('The voice model produced no audio.');
  const bps = bits / 8, frames = Math.floor(data.length / (bps * channels)), out = Buffer.alloc(frames * 2);
  const sample = off => bits === 16 ? data.readInt16LE(off) / 32768 : bits === 8 ? (data[off] - 128) / 128
    : bits === 24 ? data.readIntLE(off, 3) / 8388608 : fmtTag === 3 ? data.readFloatLE(off) : data.readInt32LE(off) / 2147483648;
  for (let f = 0; f < frames; f++) {
    let v = 0;
    for (let c = 0; c < channels; c++) v += sample((f * channels + c) * bps);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v / channels)) * 32767), f * 2);
  }
  return { sampleRate, pcm: out };
}
function writeWav(file, pcm, sampleRate = SR) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, pcm]));
}

/* ---------- saved voices (same naming rules as the iPhone app) ---------- */
const cleanName = raw => String(raw || '').replace(/[^\p{L}\p{N} \-_']/gu, '').trim() || 'My voice';
const cleanLabel = raw => String(raw || '').replace(/ \(/g, ' - ').replace(/[()\/\\:,;"*?<>|]/g, '').trim() || 'Voice';
const splitStem = stem => { const m = /^(.*\S)\s*\(([^()]*)\)$/.exec(stem); return m ? { name: m[1], label: m[2] } : { name: stem, label: null }; };
const wavOf = id => path.join(voicesDir(), id + '.wav');
const infoOf = id => { try { return JSON.parse(fs.readFileSync(path.join(voicesDir(), id + '.json'), 'utf8')); } catch { return null; } };
const exists = id => fs.existsSync(wavOf(id));
function freeStem(name, label, ignoring) {
  for (let n = 1; ; n++) { const stem = `${n === 1 ? name : `${name} ${n}`} (${label})`; if (stem === ignoring || !exists(stem)) return stem; }
}
function listVoices() {
  return fs.readdirSync(voicesDir()).filter(f => /\.wav$/i.test(f)).map(f => {
    const id = f.slice(0, -4), i = infoOf(id) || {}, parts = splitStem(id), bytes = fs.statSync(path.join(voicesDir(), f)).size;
    const v = { id, name: parts.name, label: parts.label || i.label || '', language: i.language || 'en', native: !!i.native, seconds: Math.max(0, bytes - 44) / 2 / SR };
    if (i.transcript) v.transcript = i.transcript;
    return v;
  }).sort((a, b) => a.id.localeCompare(b.id, undefined, { sensitivity: 'base' }));
}

/* ---------- text chunks (≤ ~250 characters at sentence ends) ---------- */
function chunks(text, max = 250) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim(); if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]+["'’”)\]]*\s*|[^.!?]+$/g) || [clean];
  const out = []; let cur = '';
  for (let s of sentences) {
    s = s.trim(); if (!s) continue;
    while (s.length > max) {
      let cut = s.lastIndexOf(',', max); if (cut < 50) cut = s.lastIndexOf(' ', max); if (cut < 1) cut = max;
      if (cur) { out.push(cur); cur = ''; }
      out.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim();
    }
    if (!cur) cur = s; else if (cur.length + 1 + s.length <= max) cur += ' ' + s; else { out.push(cur); cur = s; }
  }
  if (cur) out.push(cur);
  return out;
}

async function speakParts(list, each) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-vc-'));
  try {
    const pcms = []; let sr = SR;
    for (let i = 0; i < list.length; i++) {
      const out = path.join(dir, `part${i}.wav`);
      await each(list[i], i, out, dir);
      const w = readWav(fs.readFileSync(out)); sr = w.sampleRate;
      if (pcms.length) pcms.push(Buffer.alloc(Math.round(sr * 0.18) * 2));
      pcms.push(w.pcm);
    }
    return { sampleRate: sr, pcm16: Buffer.concat(pcms).toString('base64') };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function setup(getWindow) {
  sendEvent = (ev, data) => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('vc:' + ev, data); };
  const wait = msg => sendEvent('progress', { progress: null, message: msg });

  ipcMain.on('vc:installed', e => { e.returnValue = installed(); });
  ipcMain.handle('vc:install', () => {
    fs.mkdirSync(base(), { recursive: true });
    for (const f of fs.readdirSync(SRC)) fs.copyFileSync(path.join(SRC, f), path.join(base(), f));
    // opens a console window so the person can watch the install
    spawn('cmd.exe', ['/c', 'start "Audiobook Studio voice cloning" cmd /k install.bat'], { cwd: base(), detached: true, windowsVerbatimArguments: true }).unref();
    return true;
  });
  ipcMain.handle('vc:status', () => ({ deviceMemoryGB: os.totalmem() / 1073741824, loaded: lastLoaded, installed: installed() }));
  ipcMain.handle('vc:load', async (_e, { model }) => {
    if (model === 'chatterbox') { await cb.request({ op: 'warm', language: 'en' }, wait); }
    else { await omni.start(wait); }
    lastLoaded = model; sendEvent('progress', { progress: 1, message: 'Ready' });
    return { loaded: model };
  });
  ipcMain.handle('vc:unload', () => { omni.stop(); cb.stop(); lastLoaded = null; });
  ipcMain.handle('vc:list', () => ({ voices: listVoices() }));
  ipcMain.handle('vc:save', (_e, o) => {
    const pcm = Buffer.from(o.pcm16 || '', 'base64'), secs = pcm.length / 2 / SR;
    if (secs < 3) throw new Error(`That clip is only ${secs.toFixed(1)} seconds of speech. Read the whole statement (about 10 seconds).`);
    if (secs > 20.5) throw new Error(`That clip is ${Math.round(secs)} seconds of speech. The voice models work best with 5–15 seconds.`);
    const label = cleanLabel(o.label), id = freeStem(cleanName(o.name), label);
    writeWav(wavOf(id), pcm);
    const t = String(o.transcript || '').trim();
    fs.writeFileSync(path.join(voicesDir(), id + '.json'), JSON.stringify({ transcript: t || undefined, language: o.language || 'en', native: o.native ? true : undefined, label }));
    return { id, seconds: secs };
  });
  ipcMain.handle('vc:rename', (_e, { id, name }) => {
    if (!exists(id)) throw new Error('That voice no longer exists.');
    const label = splitStem(id).label || (infoOf(id) || {}).label || 'Voice', to = freeStem(cleanName(name), label, id);
    if (to !== id) {
      fs.renameSync(wavOf(id), wavOf(to));
      const j = path.join(voicesDir(), id + '.json'); if (fs.existsSync(j)) fs.renameSync(j, path.join(voicesDir(), to + '.json'));
    }
    return { id: to };
  });
  ipcMain.handle('vc:delete', (_e, { id }) => { for (const ext of ['.wav', '.json']) fs.rmSync(path.join(voicesDir(), id + ext), { force: true }); });
  ipcMain.handle('vc:audio', (_e, { id }) => { const w = readWav(fs.readFileSync(wavOf(id))); return { sampleRate: w.sampleRate, pcm16: w.pcm.toString('base64') }; });
  ipcMain.handle('vc:folder', () => shell.openPath(voicesDir()));

  ipcMain.handle('vc:synth', async (_e, o) => {
    if (!exists(o.voiceId)) throw new Error('That voice no longer exists.');
    const ref = wavOf(o.voiceId), info = infoOf(o.voiceId) || {}, list = chunks(o.text);
    if (!list.length) throw new Error('There’s no text to speak.');
    if (o.model === 'omnivoice' && !info.transcript) throw new Error('OmniVoice needs to know what the voice recording says. Record the statement again, or import the clip and type what it says.');
    lastLoaded = o.model;
    return speakParts(list, async (text, i, out) => {
      sendEvent('progress', { step: 'speak', part: i + 1, parts: list.length });
      if (o.model === 'chatterbox') await cb.request({ op: 'clone', text, ref_audio: ref, language: o.language || 'en', exaggeration: o.exaggeration, cfg_weight: o.cfgWeight, temperature: o.temperature, out }, wait);
      else await omni.request({ text, ref_audio: ref, ref_text: info.transcript, language: o.language || 'en', speed: 1.0, num_step: Number(o.numSteps) || 16, out }, wait);
    });
  });
  // native accent: OmniVoice speaks with the native speaker's clip, then Chatterbox turns it into your voice
  ipcMain.handle('vc:synthNative', async (_e, o) => {
    if (!exists(o.voiceId)) throw new Error('That voice no longer exists.');
    if (!exists(o.nativeId)) throw new Error('That speaker’s clip no longer exists.');
    const mine = wavOf(o.voiceId), nref = wavOf(o.nativeId), ninfo = infoOf(o.nativeId) || {}, list = chunks(o.text);
    if (!ninfo.transcript) throw new Error('The speaker’s clip needs the exact words it says.');
    if (!list.length) throw new Error('There’s no text to speak.');
    return speakParts(list, async (text, i, out, dir) => {
      const tmp = path.join(dir, `native${i}.wav`);
      sendEvent('progress', { step: 'native', part: i + 1, parts: list.length });
      await omni.request({ text, ref_audio: nref, ref_text: ninfo.transcript, language: o.language || 'en', speed: 1.0, num_step: Number(o.numSteps) || 16, out: tmp }, wait);
      sendEvent('progress', { step: 'convert', part: i + 1, parts: list.length });
      await cb.request({ op: 'vc', source: tmp, target: mine, out }, wait);
    });
  });

  app.on('before-quit', () => { omni.stop(); cb.stop(); });
}

module.exports = { setup, _test: { chunks, freeStem, splitStem, cleanName, cleanLabel, readWav, writeWav, listVoices } };
