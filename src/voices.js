/* ===== My Voice: cloned voices (brought across from Voice Cloner) =====
 * iPhone : Capacitor plugin "VoiceClone" (OmniVoice + Chatterbox on-device, plugins/voice-clone)
 * Windows: window.VoiceCloneDesktop (Python workers started by the desktop app, same calls)
 * Voices are stored by the native side; ids look like "Steven (Cymraeg)". In voice lists they
 * appear as "clone:<id>". Each voice keeps its own speaking settings (model, language, accent).
 */
const VoiceClone = (() => {
  let desktopReady = false;
  const api = () => {
    const c = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.VoiceClone;
    if (c) return c;
    const d = window.VoiceCloneDesktop;            // Windows: only once the Python part is installed
    if (d && (desktopReady || !d.isInstalled || (desktopReady = d.isInstalled()))) return d;
    return null;
  };
  const ST = VC_DATA.statements, OMNI = VC_DATA.languages;
  const SR = 24000;
  const CELTIC = { cy: 'Cymraeg', ga: 'Gaeilge', br: 'Brezhoneg', kw: 'Kernewek', gv: 'Gaelg', en: 'English' };
  const CHATTERBOX_LANGS = ['en', 'ar', 'da', 'de', 'el', 'es', 'fi', 'fr', 'he', 'hi', 'it', 'ja', 'ko', 'ms', 'nl', 'no', 'pl', 'pt', 'ru', 'sv', 'sw', 'tr', 'zh'];
  const MODELS = { omnivoice: { title: 'OmniVoice', about: 'Welsh, Irish, Breton, Cornish, Manx and 600+ languages', size: 'about 2 GB' }, chatterbox: { title: 'Chatterbox', about: 'expressive English (and 22 other languages)', size: 'about 1.5 GB' } };

  let voices = [], loaded = false, status = { deviceMemoryGB: 0, loaded: null };

  /* ---------- languages and labels ---------- */
  const statementLang = code => ST.languages.find(l => l.code === code);
  const omniName = code => (OMNI.find(l => l.id === code) || {}).name;
  const intlName = code => { try { return new Intl.DisplayNames(['en-GB'], { type: 'language' }).of(code); } catch { return code; } };
  function rawName(code) {
    if (code.startsWith('en-')) return 'English + ' + rawName(code.slice(3));
    const s = statementLang(code); if (s) return s.native;
    return CELTIC[code] || omniName(code) || intlName(code) || code;
  }
  // the fixed label after a voice's name, e.g. "Steven (Cymraeg)"
  function labelOf(code) {
    const c = rawName(code).replace(/ \(/g, ' - ').replace(/[()\/\\:,;"*?<>|]/g, '').trim();
    return c || code;
  }
  const speakLang = code => String(code || 'en').replace(/^en-/, '');
  // OmniVoice languages for menus: Celtic first, then A–Z
  const omniMenu = (() => {
    const pinned = ['cy', 'en', 'ga', 'br', 'kw', 'gv'];
    const top = pinned.map(c => OMNI.find(l => l.id === c)).filter(Boolean);
    return top.concat(OMNI.filter(l => !pinned.includes(l.id)).sort((a, b) => a.name.localeCompare(b.name)));
  })();
  function langOptions(model, sel) {
    if (model === 'chatterbox') return CHATTERBOX_LANGS.map(c => `<option value="${c}" ${c === sel ? 'selected' : ''}>${esc(intlName(c))}</option>`).join('');
    return omniMenu.map((l, i) => `${i === 6 ? '<option disabled>──────────</option>' : ''}<option value="${l.id}" ${l.id === sel ? 'selected' : ''}>${esc(rawName(l.id) === l.name ? l.name : `${rawName(l.id)} (${l.name})`)}</option>`).join('');
  }

  /* ---------- statements ---------- */
  // what the person reads; "Steven" in the statements becomes the voice's first name
  function personal(text, name) {
    const first = String(name || '').trim().split(/\s+/)[0];
    return first && /^[\p{L}'’-]{2,20}$/u.test(first) ? text.replace(/\bSteven\b/g, first) : text;
  }
  function statement(lang, mixed, name) {
    if (lang === 'en' || !statementLang(lang)) return { code: 'en', label: 'English', text: personal(ST.english, name), parts: null, sounds: [] };
    const s = statementLang(lang);
    if (!mixed) return { code: lang, label: s.native, text: personal(s.statement, name), parts: null, sounds: [] };
    const eng = personal(ST.mixedEnglish, name);
    return { code: 'en-' + lang, label: s.native + ' + English', text: eng + ' ' + s.sounds.map(x => x.word).join(', ') + '.', parts: [eng, ...s.sounds.map(x => x.word)], sounds: s.sounds };
  }
  function statementMenu(sel) {
    const groups = new Map();
    const eg = ST.englishGroup ? `${ST.englishGroup.family} › ${ST.englishGroup.branch}` : 'English';
    groups.set(eg, [`<option value="en" ${sel === 'en' ? 'selected' : ''}>English</option>`]);
    for (const l of ST.languages) {
      const g = `${l.family} › ${l.branch}`;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(`<option value="${l.code}" ${sel === l.code ? 'selected' : ''}>${esc(l.native)} (${esc(l.english)})</option>`);
    }
    return [...groups].map(([g, o]) => `<optgroup label="${esc(g)}">${o.join('')}</optgroup>`).join('');
  }

  /* ---------- audio helpers ---------- */
  function toB64(f32) {
    const a = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); a[i] = v < 0 ? v * 32768 : v * 32767; }
    const u = new Uint8Array(a.buffer); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromB64(b64) {
    const bin = atob(b64), n = bin.length >> 1, f = new Float32Array(n);
    for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; f[i] = v / 32768; }
    return f;
  }
  function wavBlob(f32, sr) {
    const n = f32.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i])) * 32767, true);
    return new Blob([buf], { type: 'audio/wav' });
  }
  const peakOf = s => { let p = 0; for (let i = 0; i < s.length; i++) { const v = Math.abs(s[i]); if (v > p) p = v; } return p; };
  const rms = (s, a, b) => { let sum = 0; for (let j = a; j < b; j++) sum += s[j] * s[j]; return Math.sqrt(sum / Math.max(1, b - a)); };
  // cut quiet sections from both ends (20 ms frames), keeping 100 ms either side
  function trimSilence(s, sr = SR) {
    const frame = Math.round(sr / 50); if (s.length <= frame * 4) return s;
    const th = Math.max(peakOf(s) * 0.04, 0.003);
    const loud = i => rms(s, i, Math.min(i + frame, s.length)) > th;
    let start = 0; while (start < s.length - frame && !loud(start)) start += frame;
    let end = s.length - frame; while (end > start && !loud(end)) end -= frame;
    const pad = Math.round(sr / 10);
    return s.slice(Math.max(0, start - pad), Math.min(s.length, end + frame + pad));
  }
  // shorten any pause inside the clip to 0.2 s (as OmniVoice's own preparation does)
  function shortenPauses(s, sr = SR, keepMs = 200) {
    const frame = Math.round(sr / 100); if (s.length <= frame * 10) return s;
    const th = Math.max(peakOf(s) * 0.04, 0.003), keep = keepMs / 10;
    const out = new Float32Array(s.length); let o = 0, run = 0;
    for (let i = 0; i < s.length; i += frame) {
      const e = Math.min(i + frame, s.length);
      run = rms(s, i, e) <= th ? run + 1 : 0;
      if (run <= keep) { out.set(s.subarray(i, e), o); o += e - i; }
    }
    return out.slice(0, o);
  }
  function normalise(s) { const p = peakOf(s); if (!p) return s; const k = 0.95 / p, o = new Float32Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s[i] * k; return o; }
  // the reference rules that fixed the "weird Welsh": trim, short pauses, 3–20 s, 0.95 peak, 24 kHz mono
  function prepare(s, { min = 3, max = 20 } = {}) {
    let x = shortenPauses(trimSilence(s));
    const secs = x.length / SR;
    if (secs < min) throw new Error(`That clip is only ${secs.toFixed(1)} seconds of speech. Read the whole statement (about 10 seconds).`);
    if (secs > max) throw new Error(`That clip is ${Math.round(secs)} seconds of speech. The voice models work best with 5–15 seconds, so record just the statement, or choose a shorter clip.`);
    return normalise(x);
  }
  function join(parts) {
    const gap = Math.round(SR * 0.3), pieces = parts.map(p => trimSilence(p));
    const n = pieces.reduce((a, p) => a + p.length, 0) + gap * (pieces.length - 1);
    const out = new Float32Array(n); let o = 0;
    pieces.forEach((p, i) => { if (i) o += gap; out.set(p, o); o += p.length; });
    return out;
  }
  async function resample(f32, from) {
    if (from === SR) return f32;
    const len = Math.max(1, Math.round(f32.length * SR / from));
    const ctx = new OfflineAudioContext(1, len, SR), b = ctx.createBuffer(1, f32.length, from);
    b.copyToChannel(f32, 0);
    const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start();
    return (await ctx.startRendering()).getChannelData(0).slice();
  }
  // any audio file (wav, m4a, mp3…) → 24 kHz mono
  async function decodeFile(file) {
    const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
    try {
      const ab = await ctx.decodeAudioData(await file.arrayBuffer());
      const n = ab.length, mono = new Float32Array(n);
      for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ab.numberOfChannels; }
      return await resample(mono, ab.sampleRate);
    } finally { ctx.close && ctx.close(); }
  }

  /* ---------- playing a clip ---------- */
  let audioEl = null, audioUrl = null, playingKey = null;
  function stopAudio() { if (audioEl) { audioEl.pause(); audioEl = null; } if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; } const k = playingKey; playingKey = null; return k; }
  function play(f32, key, onEnd) {
    const was = stopAudio(); if (was === key) { onEnd && onEnd(); return false; }
    audioUrl = URL.createObjectURL(wavBlob(f32, SR)); audioEl = new Audio(audioUrl); playingKey = key;
    audioEl.onended = () => { stopAudio(); onEnd && onEnd(); };
    audioEl.play().catch(() => {});
    return true;
  }

  /* ---------- recording ---------- */
  const Rec = (() => {
    let mode = null, stream = null, ctx = null, node = null, chunks = [], inRate = 48000, t0 = 0, levelSub = null, timer = null;
    async function start(onLevel) {
      const p = api();
      if (p && p.startRecording && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.VoiceClone) {
        if (levelSub) { try { (await levelSub).remove(); } catch {} }
        levelSub = p.addListener ? p.addListener('level', e => onLevel && onLevel(e.level || 0, e.elapsed || 0)) : null;
        await p.startRecording(); mode = 'native'; return;
      }
      // desktop / browser: record in the page
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); inRate = ctx.sampleRate;
      const src = ctx.createMediaStreamSource(stream); node = ctx.createScriptProcessor(4096, 1, 1); chunks = []; t0 = performance.now();
      let level = 0;
      node.onaudioprocess = e => { const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d)); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; level = Math.min(1, Math.max(0, (20 * Math.log10(Math.sqrt(s / d.length) + 1e-9) + 55) / 55)); };
      src.connect(node); node.connect(ctx.destination);
      timer = setInterval(() => onLevel && onLevel(level, (performance.now() - t0) / 1000), 100);
      mode = 'web';
    }
    async function stop() {
      if (mode === 'native') {
        mode = null;
        const r = await api().stopRecording();
        if (levelSub) { try { (await levelSub).remove(); } catch {} levelSub = null; }
        return fromB64(r.pcm16);
      }
      if (mode !== 'web') return new Float32Array(0);
      mode = null; clearInterval(timer);
      node.disconnect(); stream.getTracks().forEach(t => t.stop());
      const n = chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n); let o = 0; chunks.forEach(c => { all.set(c, o); o += c.length; });
      await ctx.close();
      return resample(all, inRate);
    }
    return { start, stop, get on() { return !!mode; } };
  })();

  /* ---------- saved voices ---------- */
  const available = () => !!api();
  async function refresh() {
    const p = api(); if (!p) { voices = []; return voices; }
    try { voices = ((await p.listVoices()).voices || []); } catch { voices = []; }
    try { status = await p.status(); } catch {}
    loaded = true;
    return voices;
  }
  const mine = () => voices.filter(v => !v.native);
  const speakers = () => voices.filter(v => v.native);
  const byId = id => voices.find(v => v.id === id);
  const display = v => v ? `${v.name} (${v.label})` : '';

  // each voice's own speaking settings
  const SETKEY = 'abs_clone_settings';
  const allSettings = () => { try { return JSON.parse(localStorage.getItem(SETKEY) || '{}'); } catch { return {}; } };
  function settingsFor(id) {
    const v = byId(id), lang = speakLang(v ? v.language : 'en');
    return Object.assign({ model: 'omnivoice', language: lang, accent: 'mine', nativeId: '', steps: 16, exaggeration: 0.5, cfgWeight: 0.5, temperature: 0.8 }, allSettings()[id] || {});
  }
  function saveSettings(id, s) { const all = allSettings(); all[id] = s; try { localStorage.setItem(SETKEY, JSON.stringify(all)); } catch {} }
  function moveSettings(from, to) { const all = allSettings(); if (all[from]) { all[to] = all[from]; delete all[from]; try { localStorage.setItem(SETKEY, JSON.stringify(all)); } catch {} } }
  // changes to these make old clips stale
  const settingsKey = id => { const s = settingsFor(id); return [s.model, s.language, s.accent, s.accent === 'native' ? s.nativeId : '', s.steps, s.exaggeration, s.cfgWeight, s.temperature].join(','); };
  // OmniVoice copies the accent of the recording, so a voice in another language carries that accent
  function accentNote(id, s) {
    const v = byId(id); if (!v || s.model !== 'omnivoice' || s.accent === 'native') return '';
    if (v.language === s.language || v.language === 'en-' + s.language) return '';
    return `This voice was recorded in ${rawName(v.language)}, so it will speak ${rawName(s.language)} with that accent. For a native accent, choose “Native speaker”, or record the statement in ${rawName(s.language)}.`;
  }

  /* ---------- speaking (used by the voice engine) ---------- */
  // lang: the language of this text (a book in two languages); defaults to the voice's own setting
  async function speak(id, text, onProgress, lang) {
    const p = api(); if (!p) throw new Error('Voice cloning isn’t available here.');
    if (!loaded) await refresh();
    const v = byId(id); if (!v) throw new Error('That cloned voice was deleted. Choose another voice.');
    const s = Object.assign({}, settingsFor(id));
    if (lang && lang !== s.language) {
      s.language = lang;
      if (s.model === 'chatterbox' && !CHATTERBOX_LANGS.includes(lang)) s.model = 'omnivoice';
      // native accent only where there's a native speaker for this language
      if (s.accent === 'native') { const n = speakers().find(x => x.language === lang); if (n) s.nativeId = n.id; else s.accent = 'mine'; }
    }
    let sub = null;
    if (p.addListener) sub = p.addListener('progress', e => {
      if (!onProgress) return;
      if (e.part) onProgress(e.part / e.parts, e.step === 'native' ? `Native speech, part ${e.part} of ${e.parts}…` : e.step === 'convert' ? `Changing to your voice, part ${e.part} of ${e.parts}…` : `${display(v)}: part ${e.part} of ${e.parts}…`);
      else onProgress(e.progress, e.message || 'Loading voice model…');
    });
    try {
      let r;
      if (s.model === 'omnivoice' && s.accent === 'native') {
        const nat = byId(s.nativeId) || speakers().find(x => x.language === s.language);
        if (!nat) throw new Error(`There’s no native speaker clip for ${rawName(s.language)}. Add one on the My Voice page, or set the accent back to “My recording”.`);
        r = await p.synthesizeNative({ text, voiceId: v.id, nativeId: nat.id, language: s.language, numSteps: s.steps });
      } else {
        r = await p.synthesize({ model: s.model, text, voiceId: v.id, language: s.language, numSteps: s.steps, exaggeration: s.exaggeration, cfgWeight: s.cfgWeight, temperature: s.temperature });
      }
      return { sr: r.sampleRate || SR, data: fromB64(r.pcm16) };
    } finally { if (sub) { try { (await sub).remove(); } catch {} } }
  }

  // options for voice pickers
  function optionsHtml(sel) {
    const list = mine(); if (!list.length) return '';
    return `<optgroup label="My cloned voices">${list.map(v => `<option value="clone:${esc(v.id)}" ${'clone:' + v.id === sel ? 'selected' : ''}>${esc(display(v))}</option>`).join('')}</optgroup>`;
  }

  /* ---------- the My Voice page ---------- */
  const ui = (() => { try { return JSON.parse(localStorage.getItem('abs_myvoice') || '{}'); } catch { return {}; } })();
  Object.assign(ui, Object.assign({ lang: 'en', mixed: false, name: '' }, ui));
  const saveUi = () => { try { localStorage.setItem('abs_myvoice', JSON.stringify({ lang: ui.lang, mixed: ui.mixed, name: ui.name })); } catch {} };
  let take = null;          // the finished one-go recording (Float32 24 kHz)
  let parts = [];           // "+ English" parts, by index
  let recording = null;     // 'take' or a part index while recording
  let modelBusy = null;     // { model, progress, message } while loading

  function haptic(ok) { try { const h = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; if (h) h.notification({ type: ok ? 'SUCCESS' : 'ERROR' }); } catch {} }
  const fmtS = s => `${(Math.round(s * 10) / 10).toFixed(1)} s`;

  function unavailableHtml() {
    if (window.WindowsTTS && window.desktop) return `<div class="card"><h2>Voice cloning</h2><p class="small muted">Voice cloning on Windows needs an extra install (Python and the voice models, several GB). It runs on this PC; nothing is uploaded.</p><div class="btns full"><button class="btn p" data-mv="install">Install voice cloning</button></div></div>`;
    return `<div class="card"><h2>Voice cloning</h2><p class="small muted">Voice cloning needs the Audiobook Studio app on an iPhone 15 Pro or newer, or the Windows app.</p></div>`;
  }

  function makeHtml() {
    const st = statement(ui.lang, ui.mixed, ui.name), info = statementLang(ui.lang);
    const rec = recording === 'take';
    return `<div class="card"><h2>Make a voice</h2>
      <p class="small muted">Read the statement in your normal voice, somewhere quiet. About 10 seconds is ideal. Everything stays on this device.</p>
      <label class="f">Language you'll read</label>
      <select data-mv="lang">${statementMenu(ui.lang)}</select>
      ${info ? `<div class="seg" role="radiogroup" aria-label="Statement" style="margin-top:10px">
        <button type="button" role="radio" data-mvmix="0" class="${!ui.mixed ? 'on' : ''}" aria-checked="${!ui.mixed}">${esc(info.native)}</button>
        <button type="button" role="radio" data-mvmix="1" class="${ui.mixed ? 'on' : ''}" aria-checked="${ui.mixed}">${esc(info.native)} + English</button></div>
        <p class="small muted" style="margin:6px 0 0">${ui.mixed ? `An English sentence, then ${st.sounds.length} ${esc(info.native)} words with sounds English doesn't have. Record each part on its own; they're joined into one clip.` : `The whole statement in ${esc(info.native)}, in one go.`}</p>` : ''}
      <label class="f">Voice name</label>
      <input type="text" data-mv="name" value="${esc(ui.name)}" placeholder="Your name" maxlength="40">
      ${st.parts ? partsHtml(st) : `
        <div class="vc-statement">${esc(st.text)}</div>
        <div class="vc-rec">
          <button class="vc-mic ${rec ? 'on' : ''}" data-mv="rec" aria-label="${rec ? 'Stop recording' : 'Record'}">${rec ? '■' : '●'}</button>
          <div class="grow"><div class="vc-meter"><i id="vc-level"></i></div>
            <div class="small muted" id="vc-time">${rec ? 'Recording… 0 s' : take ? `Recorded ${fmtS(take.length / SR)} · tap ▶ to listen` : 'Tap the red button and read the statement.'}</div></div>
          ${take && !rec ? `<button class="btn sm" data-mv="play-take">▶</button><button class="btn sm" data-mv="edit-take">Edit</button>` : ''}
        </div>
        <div class="btns full"><button class="btn" data-mv="import">Import audio or video…</button><button class="btn p" data-mv="save" ${take && !rec ? '' : 'disabled'}>Save voice</button></div>`}
      <p class="small muted" style="margin-top:8px">Saved as <b id="vc-saveas">${esc((ui.name || '').trim() || 'My voice')} (${esc(labelOf(st.code))})</b>. Existing voices are never replaced.</p>
    </div>`;
  }
  function partsHtml(st) {
    const done = parts.filter(Boolean).length;
    return `<div class="small muted" style="margin:12px 0 4px"><b>Record each part · ${done}/${st.parts.length}</b></div>
      <div class="chlist">${st.parts.map((p, i) => {
        const snd = st.sounds[i - 1], ok = !!parts[i], on = recording === i;
        return `<div class="chrow vc-part">
          <span class="vc-tick ${ok ? 'ok' : ''}">${ok ? '✓' : ''}</span>
          <span class="grow"><b style="${i ? 'font-size:18px' : 'font-weight:500'}">${esc(p)}</b>${snd ? `<span class="small muted">${esc(snd.ipa)} · ${esc(snd.hint)}</span>` : ''}${on ? `<span class="small" style="color:var(--danger)" id="vc-time">Recording…</span>` : ''}</span>
          ${ok && !on ? `<button class="btn sm" data-mvplay="${i}">▶</button><button class="btn sm" data-mvedit="${i}" aria-label="Edit">✂</button>` : ''}
          <button class="vc-mic sm ${on ? 'on' : ''}" data-mvpart="${i}" ${recording !== null && !on ? 'disabled' : ''} aria-label="${on ? 'Stop' : ok ? 'Record again' : 'Record'}">${on ? '■' : ok ? '↺' : '●'}</button>
        </div>`;
      }).join('')}</div>
      <div class="btns full"><button class="btn p" data-mv="join" ${done === st.parts.length && recording === null ? '' : 'disabled'}>${done === st.parts.length ? 'Join the parts and save voice' : 'Record every part first'}</button></div>`;
  }

  function listHtml() {
    const row = v => `<div class="chrow" data-vid="${esc(v.id)}">
      <span class="grow"><b>${esc(v.name)}</b> <span class="pill">${esc(v.label)}</span><span class="small muted">${fmtS(v.seconds)}${v.native ? ' · native speaker' : ` · ${MODELS[settingsFor(v.id).model].title}, ${esc(rawName(settingsFor(v.id).language))}${settingsFor(v.id).accent === 'native' ? ', native accent' : ''}`}</span></span>
      <button class="btn sm" data-mvv="play">▶</button>${v.native ? '' : '<button class="btn sm" data-mvv="settings">Settings</button>'}<button class="btn sm" data-mvv="more">•••</button></div>`;
    return `<div class="card"><h2>My voices</h2>
      ${mine().length ? `<div class="chlist">${mine().map(row).join('')}</div><p class="small muted">Your voices appear at the top of every voice list: Quick speech and each character in a project.</p>` : '<p class="small muted">No voices yet. Make one above.</p>'}
      <div class="btns full"><button class="btn sm" data-mv="import-voices">Upload .abvoice files…</button>${voices.length ? '<button class="btn sm" data-mv="export-all">Download all as .abvoice</button>' : ''}</div>
      <p class="small muted">A voice's <b>.abvoice</b> file holds the recording, its words, language and settings. Download them to move voices between your iPhone and PC (AirDrop, iCloud Drive, email, USB), or to keep a backup, and upload them on the other device. A voice's ••• menu downloads just that one, or edits its recording.</p>
      ${api().openFolder ? '<div class="btns full"><button class="btn sm" data-mv="folder">Open the Voices folder</button></div>' : ''}
    </div>
    <div class="card"><h2>Speaker clips (native accent)</h2>
      <p class="small muted">For a language you don't speak, add 5–15 seconds of a native speaker (a friend or tutor with permission, or Mozilla Common Voice) and exactly what they say. In a voice's Settings choose OmniVoice and Accent: Native speaker. The native pronunciation is then changed into your voice.</p>
      ${speakers().length ? `<div class="chlist">${speakers().map(row).join('')}</div>` : ''}
      <div class="btns full"><button class="btn" data-mv="add-speaker">+ Add a speaker's clip</button></div>
    </div>`;
  }

  function modelsHtml() {
    const mem = status.deviceMemoryGB || 0, small = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.VoiceClone && mem && mem < 7;
    return `<div class="card"><h2>Voice models</h2>
      ${small ? `<p class="small" style="color:var(--danger)">This iPhone has ${mem.toFixed(0)} GB of memory. Voice cloning needs about 8 GB (iPhone 15 Pro or newer), so it may close or fail here.</p>` : ''}
      <p class="small muted">Downloaded the first time they're used, then kept on this device. Only one is loaded at a time.</p>
      <div class="chlist">${Object.entries(MODELS).map(([k, m]) => {
        const busy = modelBusy && modelBusy.model === k, on = status.loaded === k;
        return `<div class="chrow"><span class="grow"><b>${m.title}</b><span class="small muted">${esc(m.about)} · ${m.size}</span>${busy ? `<span class="small" id="vc-mp">${esc(modelBusy.message || 'Loading…')}</span>` : ''}</span>
          ${on ? '<span class="pill">Loaded</span>' : `<button class="btn sm" data-mvload="${k}" ${modelBusy ? 'disabled' : ''}>${busy ? 'Loading…' : 'Load'}</button>`}</div>`;
      }).join('')}</div>
    </div>`;
  }

  async function renderPage(app) {
    await refresh();
    app.innerHTML = `<header class="top"><button class="ib" data-mv="back" aria-label="Back">${ICON.back}</button><h1>My Voice</h1></header>
      <main><div class="wrap">${available() ? makeHtml() + listHtml() + modelsHtml() : unavailableHtml()}</div></main>`;
    bind(app);
  }
  const rerender = () => { if (S.view === 'myvoice') renderPage($('#app')); };

  function bind(app) {
    app.onchange = e => {
      const k = e.target.dataset.mv;
      if (k === 'lang') { ui.lang = e.target.value; if (ui.lang === 'en') ui.mixed = false; take = null; parts = []; saveUi(); rerender(); }
    };
    app.oninput = e => {
      if (e.target.dataset.mv === 'name') {
        ui.name = e.target.value; saveUi();
        const st = statement(ui.lang, ui.mixed, ui.name), box = $('.vc-statement', app); if (box) box.textContent = st.text;
        const sv = $('#vc-saveas', app); if (sv) sv.textContent = `${(ui.name || '').trim() || 'My voice'} (${labelOf(st.code)})`;
      }
    };
    app.onclick = async e => {
      const t = e.target.closest('[data-mv],[data-mvmix],[data-mvpart],[data-mvplay],[data-mvedit],[data-mvv],[data-mvload]'); if (!t) return;
      try {
        if (t.dataset.mv === 'back') { stopAudio(); if (Rec.on) await Rec.stop(); recording = null; S.view = 'home'; return window.render(); }
        if (t.dataset.mvmix != null) { ui.mixed = t.dataset.mvmix === '1'; take = null; parts = []; saveUi(); return rerender(); }
        if (t.dataset.mv === 'rec') return await toggleRec('take');
        if (t.dataset.mvpart != null) return await toggleRec(Number(t.dataset.mvpart));
        if (t.dataset.mv === 'play-take') return await play(take, 'take');
        if (t.dataset.mv === 'edit-take') { stopAudio(); const r = await edit(take, 'Edit your recording', 'Done'); if (r) take = r; return rerender(); }
        if (t.dataset.mvedit != null) { stopAudio(); const i = Number(t.dataset.mvedit), r = await edit(parts[i], 'Edit this part', 'Done'); if (r) parts[i] = r; return rerender(); }
        if (t.dataset.mvplay != null) return await play(parts[Number(t.dataset.mvplay)], 'part' + t.dataset.mvplay);
        if (t.dataset.mv === 'import') return await importClip();
        if (t.dataset.mv === 'save') return await saveTake(take, statement(ui.lang, ui.mixed, ui.name).text);
        if (t.dataset.mv === 'join') return await saveTake(join(parts), statement(ui.lang, ui.mixed, ui.name).text, true);
        if (t.dataset.mv === 'add-speaker') return await addSpeaker();
        if (t.dataset.mv === 'install') return await installDesktop();
        if (t.dataset.mv === 'folder') return await api().openFolder();
        if (t.dataset.mv === 'export-all') return await exportVoices(voices.slice());
        if (t.dataset.mv === 'import-voices') return await importVoices();
        if (t.dataset.mvload) return await loadModel(t.dataset.mvload);
        if (t.dataset.mvv) {
          const id = t.closest('[data-vid]').dataset.vid, v = byId(id);
          if (t.dataset.mvv === 'play') { const r = await api().voiceAudio({ id }); return await play(fromB64(r.pcm16), 'v:' + id); }
          if (t.dataset.mvv === 'settings') return await openSettings(id);
          if (t.dataset.mvv === 'more') return await voiceMenu(v);
        }
      } catch (err) {
        haptic(false);
        ask('My Voice', esc(err.message || err), [{ label: 'OK', primary: true }]);
      }
    };
  }

  async function toggleRec(which) {
    if (recording !== null && recording !== which) return;
    if (recording === which) {
      const s = await Rec.stop(); recording = null;
      if (which === 'take') take = s; else parts[which] = s;
      return rerender();
    }
    stopAudio();
    await Rec.start((level, secs) => {
      const l = $('#vc-level'); if (l) l.style.width = Math.round(level * 100) + '%';
      const tm = $('#vc-time'); if (tm) tm.textContent = `Recording… ${Math.floor(secs)} s`;
    });
    recording = which;
    if (which !== 'take') parts[which] = null; else take = null;
    rerender();
  }

  async function saveTake(samples, transcript, isJoined) {
    const st = statement(ui.lang, ui.mixed, ui.name);
    const clip = prepare(samples);
    const r = await api().saveVoice({ pcm16: toB64(clip), name: (ui.name || '').trim() || 'My voice', label: labelOf(st.code), language: st.code, transcript, native: false });
    stopAudio(); take = null; if (isJoined) parts = [];
    haptic(true);
    await refresh();
    const secs = clip.length / SR;
    await ask('Voice saved', `Saved as <b>${esc(r.id)}</b> (${Math.round(secs)} seconds). It's now in every voice list, under “My cloned voices”.${secs < 5 ? ' A slightly longer clip (around 10 seconds) usually sounds closer to you.' : ''}`, [{ label: 'OK', primary: true }]);
    rerender();
  }

  // audio or video (the sound is taken from a video); .abvoice files are let through too
  function pickFile(any) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file';
      if (!any) i.accept = 'audio/*,video/*,.wav,.m4a,.mp3,.aac,.caf,.flac,.ogg,.opus,.mp4,.mov,.m4v,.webm';
      i.onchange = () => res(i.files && i.files[0]); i.click();
    });
  }
  async function readClip(f) {
    try { return await decodeFile(f); }
    catch { throw new Error(`Couldn’t read the sound in ${f.name}. Try a WAV, MP3 or M4A copy of it.`); }
  }
  // the clip editor: cut out unwanted sounds, trim, cut / copy / paste, stitch in more files or recordings
  function edit(samples, title, ok) {
    return ClipEditor.open(samples, {
      sr: SR, title, ok,
      addAudio: async () => { const f = await pickFile(); return f ? readClip(f) : null; },
      record: available() || (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) ? Rec : null,
      hint: 'For a voice, keep 5–15 seconds of clear speech.'
    });
  }
  async function importClip() {
    const f = await pickFile(true); if (!f) return;
    if (/\.abvoice$/i.test(f.name)) return importVoices([f]);
    const s0 = await readClip(f);
    const s = await edit(s0, 'Edit the clip', 'Next'); if (!s) return;
    const st = statement(ui.lang, ui.mixed, ui.name);
    const which = await ask('What does the clip say?', 'The voice models need the exact words spoken in the clip.', [{ label: 'It’s the statement above', value: 'st', primary: true }, { label: 'Type what it says', value: 'type' }, { label: 'Cancel', value: null }]);
    if (!which) return;
    let words = st.text;
    if (which === 'type') { words = await promptText('What the clip says', '', { multi: true, ok: 'Save voice', hint: 'Type it exactly, word for word.' }); if (!words || !words.trim()) return; }
    return saveTake(s, words.trim());
  }

  async function addSpeaker() {
    const el = openModal(`<h2>Add a speaker's clip</h2>
      <p class="small muted">5–15 seconds of one native speaker, clear and without music. Only use a clip you have permission to use.</p>
      <label class="f">Language they speak</label><select id="sp-lang">${langOptions('omnivoice', ui.spLang || 'ga')}</select>
      <label class="f">Speaker's name</label><input type="text" id="sp-name" placeholder="e.g. Aoife" maxlength="40">
      <label class="f">Exactly what they say</label><textarea id="sp-text" style="min-height:90px" placeholder="Type the words in the clip, word for word"></textarea>
      <div class="btns full"><button class="btn" data-sp="file">Choose the clip…</button><button class="btn" data-sp="edit" disabled>Edit the clip</button></div><div class="small muted" id="sp-file">No clip chosen</div>
      <div class="btns full"><button class="btn" data-sp="0">Cancel</button><button class="btn p" data-sp="1">Save clip</button></div>`);
    let clip = null;
    el.onclick = async e => {
      const b = e.target.closest('[data-sp]'); if (!b) return;
      if (b.dataset.sp === 'file') {
        const f = await pickFile(); if (!f) return;
        try { const raw = await readClip(f); const ed = await edit(raw, 'Edit the speaker’s clip', 'Done'); clip = ed || raw; $('#sp-file').textContent = `${f.name} · ${fmtS(clip.length / SR)}${ed ? ' · edited' : ''}`; $('[data-sp=edit]').disabled = false; }
        catch (err) { $('#sp-file').textContent = err.message || 'Couldn’t read that file.'; }
        return;
      }
      if (b.dataset.sp === 'edit') { if (!clip) return; const ed = await edit(clip, 'Edit the speaker’s clip', 'Done'); if (ed) { clip = ed; $('#sp-file').textContent = `Edited clip · ${fmtS(clip.length / SR)}`; } return; }
      if (b.dataset.sp === '0') return closeModal();
      const lang = $('#sp-lang').value, text = $('#sp-text').value.trim(), name = $('#sp-name').value.trim() || 'Speaker';
      if (!clip) return toast('Choose the clip first.');
      if (!text) return toast('Type what the speaker says.');
      try {
        const prepared = prepare(clip);
        const r = await api().saveVoice({ pcm16: toB64(prepared), name, label: labelOf(lang), language: lang, transcript: text, native: true });
        ui.spLang = lang; closeModal(); haptic(true); await refresh();
        await ask('Speaker clip saved', `Saved as <b>${esc(r.id)}</b>. In a voice's Settings choose OmniVoice, ${esc(rawName(lang))} and Accent: Native speaker.`, [{ label: 'OK', primary: true }]);
        rerender();
      } catch (err) { haptic(false); toast(err.message || String(err)); }
    };
  }

  /* ---------- moving voices between devices: .abvoice files ---------- */
  const FORMAT = 'audiobook-studio-voice';
  async function exportVoices(list) {
    if (!list.length) return;
    const files = [];
    for (const v of list) {
      const a = await api().voiceAudio({ id: v.id });
      const data = { format: FORMAT, version: 1, name: v.name, label: v.label, language: v.language, transcript: v.transcript || '', native: !!v.native,
        settings: v.native ? undefined : allSettings()[v.id], sampleRate: a.sampleRate || SR, pcm16: a.pcm16 };
      files.push({ blob: new Blob([JSON.stringify(data)], { type: 'application/octet-stream' }), name: `${v.id}.abvoice` });
    }
    await deliver(files, 'application/octet-stream');
  }
  function pickFiles() {
    return new Promise(res => {
      // no file-type filter: iPhone greys out file types it doesn't know, like .abvoice
      const i = document.createElement('input'); i.type = 'file'; i.multiple = true;
      i.onchange = () => res([...(i.files || [])]); i.click();
    });
  }
  async function importVoices(given) {
    const files = given || await pickFiles(); if (!files.length) return;
    const done = [], bad = [], renamed = new Map(), pending = [];
    for (const f of files) {
      try {
        const d = JSON.parse(await f.text());
        if (d.format !== FORMAT || !d.pcm16) throw new Error('not a voice file');
        let pcm = d.pcm16;
        if (d.sampleRate && d.sampleRate !== SR) pcm = toB64(await resample(fromB64(d.pcm16), d.sampleRate));
        const r = await api().saveVoice({ pcm16: pcm, name: d.name || 'Imported voice', label: d.label || labelOf(d.language || 'en'), language: d.language || 'en', transcript: d.transcript || '', native: !!d.native });
        renamed.set(`${d.name} (${d.label})`, r.id);
        if (d.settings) pending.push([r.id, d.settings]);
        done.push(r.id);
      } catch (e) { bad.push(`${f.name}${/not a voice file|JSON|Unexpected/.test(e.message) ? '' : ': ' + e.message}`); }
    }
    // keep each voice's settings; a native-speaker link points at the imported copy, or is cleared
    await refresh();
    for (const [id, s] of pending) {
      const ns = Object.assign({}, s);
      if (ns.nativeId) ns.nativeId = renamed.get(ns.nativeId) || (byId(ns.nativeId) ? ns.nativeId : '');
      if (ns.accent === 'native' && !ns.nativeId) { const n = speakers().find(x => x.language === ns.language); ns.nativeId = n ? n.id : ''; }
      saveSettings(id, ns);
    }
    if (done.length) haptic(true);
    await ask(done.length ? `Imported ${done.length} voice${done.length === 1 ? '' : 's'}` : 'Nothing imported',
      (done.length ? done.map(id => `<b>${esc(id)}</b>`).join('<br>') + '<br><span class="small muted">Existing voices are never replaced: a number is added if the name is taken.</span>' : '')
      + (bad.length ? `<p class="small" style="color:var(--danger)">Not voice files: ${bad.map(esc).join(', ')}. Choose .abvoice files saved from My Voice.</p>` : ''),
      [{ label: 'OK', primary: true }]);
    rerender();
  }

  async function voiceMenu(v) {
    const act = await ask(display(v), v.transcript ? `“${esc(v.transcript)}”` : '', [{ label: 'Download .abvoice file', value: 'save' }, { label: 'Edit recording', value: 'edit' }, { label: 'Rename', value: 'ren' }, { label: 'Delete', value: 'del', danger: true }, { label: 'Cancel', value: null }]);
    if (act === 'save') return exportVoices([v]);
    if (act === 'edit') return editVoice(v);
    if (act === 'ren') {
      const n = await promptText('Rename voice', v.name, { hint: `The language label (${esc(v.label)}) stays the same.` });
      if (n && n.trim() && n.trim() !== v.name) {
        const oldId = v.id;
        const r = await api().renameVoice({ id: oldId, name: n.replace(/[()[\]]/g, '').trim() });
        moveSettings(oldId, r.id); await relink(oldId, r.id);
        await refresh(); rerender();
      }
    }
    if (act === 'del' && await ask(`Delete ${esc(display(v))}?`, 'The recording is removed from this device. Characters using it will need another voice. This can’t be undone.', [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true }])) {
      await api().deleteVoice({ id: v.id }); await refresh(); rerender();
    }
  }
  // edit a saved voice's recording; the result is saved as a new voice, so the original is never overwritten
  async function editVoice(v) {
    stopAudio();
    const a = await api().voiceAudio({ id: v.id });
    let s = fromB64(a.pcm16); if (a.sampleRate && a.sampleRate !== SR) s = await resample(s, a.sampleRate);
    const ed = await edit(s, `Edit ${display(v)}`, 'Save as new voice'); if (!ed) return;
    const words = await promptText('What the clip says now', v.transcript || '', { multi: true, ok: 'Save voice', hint: 'If you cut or added words, change them here so they match exactly.' });
    if (words == null || !words.trim()) return;
    const r = await api().saveVoice({ pcm16: toB64(prepare(ed)), name: v.name, label: v.label, language: v.language, transcript: words.trim(), native: !!v.native });
    if (!v.native && allSettings()[v.id]) saveSettings(r.id, Object.assign({}, allSettings()[v.id]));
    haptic(true); await refresh();
    await ask('Edited voice saved', `Saved as <b>${esc(r.id)}</b>. The original <b>${esc(v.id)}</b> is unchanged; delete it from its ••• menu if you no longer need it.`, [{ label: 'OK', primary: true }]);
    rerender();
  }

  // keep Quick speech and projects pointing at a renamed voice
  async function relink(from, to) {
    try { Quick.relinkVoice('clone:' + from, 'clone:' + to); } catch {}
    if (S.project) for (const c of S.project.cast) if (c.appleVoice === 'clone:' + from) c.appleVoice = 'clone:' + to;
    try {
      for (const p of await DB.all('projects')) {
        let ch = false;
        for (const c of p.cast) if (c.appleVoice === 'clone:' + from) { c.appleVoice = 'clone:' + to; ch = true; }
        if (ch) await DB.put('projects', p);
      }
    } catch {}
  }

  function openSettings(id) {
    const v = byId(id), s = settingsFor(id);
    const draw = () => {
      const natives = speakers().filter(x => x.language === s.language);
      const note = accentNote(id, s);
      return `<h2>${esc(display(v))}</h2>
        <label class="f">Model</label>
        <div class="seg">${Object.entries(MODELS).map(([k, m]) => `<button type="button" data-st-model="${k}" class="${s.model === k ? 'on' : ''}">${m.title}</button>`).join('')}</div>
        <p class="small muted" style="margin:6px 0 0">${s.model === 'omnivoice' ? 'Welsh, Irish, Breton, Cornish, Manx and 600+ languages.' : 'Expressive English, plus 22 other languages.'}</p>
        <label class="f">Language it speaks</label><select id="st-lang">${langOptions(s.model, s.language)}</select>
        ${s.model === 'omnivoice' ? `
          <label class="f">Accent</label>
          <div class="seg"><button type="button" data-st-accent="mine" class="${s.accent !== 'native' ? 'on' : ''}">My recording</button><button type="button" data-st-accent="native" class="${s.accent === 'native' ? 'on' : ''}">Native speaker</button></div>
          ${s.accent === 'native' ? (natives.length ? `<label class="f">Native speaker</label><select id="st-native">${natives.map(x => `<option value="${esc(x.id)}" ${x.id === s.nativeId ? 'selected' : ''}>${esc(display(x))}</option>`).join('')}</select><p class="small muted">Pronunciation comes from the native speaker, then the voice is changed to yours. Takes about twice as long.</p>` : `<p class="small" style="color:var(--danger)">No native speaker clip for ${esc(rawName(s.language))} yet. Add one under “Speaker clips”.</p>`) : ''}
          ${note ? `<p class="small" style="color:var(--gold)">${esc(note)}</p>` : ''}
          <label class="f">Quality</label>
          <div class="seg">${[[12, 'Faster'], [16, 'Best'], [24, 'Extra']].map(([n, l]) => `<button type="button" data-st-steps="${n}" class="${s.steps === n ? 'on' : ''}">${l}</button>`).join('')}</div>`
        : `
          <label class="f">Expressiveness <span class="rangev">${s.exaggeration.toFixed(2)}</span></label><input type="range" min="0.25" max="1.5" step="0.05" value="${s.exaggeration}" data-st-r="exaggeration"><p class="small muted" style="margin:0">0.5 natural, higher is more dramatic</p>
          <label class="f">Pacing <span class="rangev">${s.cfgWeight.toFixed(2)}</span></label><input type="range" min="0" max="1" step="0.05" value="${s.cfgWeight}" data-st-r="cfgWeight"><p class="small muted" style="margin:0">Lower is slower and more deliberate</p>
          <label class="f">Variation <span class="rangev">${s.temperature.toFixed(2)}</span></label><input type="range" min="0.3" max="1.2" step="0.05" value="${s.temperature}" data-st-r="temperature"><p class="small muted" style="margin:0">Higher gives each take more variety</p>`}
        <div class="btns full"><button class="btn" data-st="try">Try it</button><button class="btn p" data-st="done">Done</button></div>`;
    };
    const el = openModal(draw());
    const redraw = () => { el.innerHTML = draw(); };
    if (s.accent === 'native' && !s.nativeId) { const n = speakers().find(x => x.language === s.language); if (n) s.nativeId = n.id; }
    el.onchange = e => {
      if (e.target.id === 'st-lang') { s.language = e.target.value; const n = speakers().find(x => x.language === s.language); s.nativeId = n ? n.id : ''; redraw(); }
      if (e.target.id === 'st-native') s.nativeId = e.target.value;
    };
    el.oninput = e => { const k = e.target.dataset.stR; if (k) { s[k] = Number(e.target.value); e.target.previousElementSibling.querySelector('.rangev').textContent = s[k].toFixed(2); } };
    el.onclick = async e => {
      const b = e.target.closest('[data-st-model],[data-st-accent],[data-st-steps],[data-st]'); if (!b) return;
      if (b.dataset.stModel) { s.model = b.dataset.stModel; if (s.model === 'chatterbox' && !CHATTERBOX_LANGS.includes(s.language)) s.language = 'en'; return redraw(); }
      if (b.dataset.stAccent) { s.accent = b.dataset.stAccent; if (s.accent === 'native' && !s.nativeId) { const n = speakers().find(x => x.language === s.language); if (n) s.nativeId = n.id; } return redraw(); }
      if (b.dataset.stSteps) { s.steps = Number(b.dataset.stSteps); return redraw(); }
      if (b.dataset.st === 'done') { saveSettings(id, s); closeModal(); return rerender(); }
      if (b.dataset.st === 'try') {
        saveSettings(id, s); closeModal();
        const sample = (statementLang(s.language) || {}).statement ? personal(statementLang(s.language).statement, v.name) : 'Hello! This is my cloned voice, reading a few words so you can hear how it sounds.';
        Progress.open('Trying the voice', false);
        try {
          const r = await speak(id, sample, (f, m) => Progress.set(f, m));
          Progress.close(); play(r.data, 'try');
        } catch (err) { Progress.close(); ask('My Voice', esc(err.message || err), [{ label: 'OK', primary: true }]); }
      }
    };
  }

  async function loadModel(model) {
    const p = api(); modelBusy = { model, progress: 0, message: 'Starting…' }; rerender();
    let sub = p.addListener ? p.addListener('progress', e => { if (modelBusy && e.message != null) { modelBusy.message = `${e.message} ${e.progress != null ? Math.round(e.progress * 100) + '%' : ''}`; const m = $('#vc-mp'); if (m) m.textContent = modelBusy.message; } }) : null;
    try { await p.load({ model }); haptic(true); toast(`${MODELS[model].title} is ready.`); }
    catch (err) { haptic(false); ask('Voice model', esc(err.message || err), [{ label: 'OK', primary: true }]); }
    finally { modelBusy = null; if (sub) { try { (await sub).remove(); } catch {} } rerender(); }
  }

  async function installDesktop() {
    const ok = await ask('Install voice cloning?', 'This downloads Python packages and the voice models (several GB) and may take 20 minutes. A window opens to show progress. When it says “Done”, close it and come back here.', [{ label: 'Cancel', value: false }, { label: 'Install', value: true, primary: true }]);
    if (!ok) return;
    await window.desktop.installVoiceCloning();
    toast('The installer is running in its own window.');
  }

  return {
    available, refresh, render: renderPage, speak, optionsHtml, settingsKey, settingsFor, labelOf, rawName, display, byId,
    get voices() { return mine(); },
    isClone: v => String(v || '').startsWith('clone:'),
    idOf: v => String(v || '').slice(6),
    // for tests
    _prep: { trimSilence, shortenPauses, prepare, join, statement, labelOf }
  };
})();
