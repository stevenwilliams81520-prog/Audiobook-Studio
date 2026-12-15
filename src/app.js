/* ===== App state & utilities ===== */
const COLORS = ['#5b7cfa', '#d9962b', '#3fa877', '#d0628a', '#9372d6', '#3ea2c4', '#c56f35', '#86a332'];
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtT = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; };
const fmtLong = t => { t = Math.round(t || 0); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ICON = {
  script: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/></svg>',
  studio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h7M14 6h7M3 12h11M18 12h3M3 18h4M11 18h10"/></svg>',
  cast: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.2c2.8.3 5 2.6 5 5.8"/></svg>',
  export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12M7 8l5-5 5 5M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>',
  setup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>',
  start: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="2.5" height="14" rx="1"/><path d="M19 5v14L9 12z"/></svg>',
  zin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8.5 11h5M11 8.5v5"/></svg>',
  zout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8.5 11h5"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  wand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 4V2M15 10V8M11 6h2M17 6h2M4 20L14 10"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
  mic: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  sparkle: '<svg width="16" height="16" style="vertical-align:-3px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9z"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8.5 17v-4h1.3a1.3 1.3 0 0 1 0 2.6H8.5M13 13v4h1a2 2 0 0 0 0-4z"/></svg>',
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  cut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/></svg>',
};

const S = {
  view: 'home', tab: 'script', project: null, chapterId: null,
  sel: null, selTrack: null, pps: 30, playhead: 0, undo: [], redo: [],
  cc: (() => { try { return localStorage.getItem('abs_cc') !== '0'; } catch { return true; } })(),
  ccMode: (() => { try { return localStorage.getItem('abs_ccmode') || 'text'; } catch { return 'text'; } })(),
};
const chapter = () => S.project && (S.project.chapters.find(c => c.id === S.chapterId) || S.project.chapters[0]);
const castById = id => S.project.cast.find(c => c.id === id) || S.project.cast[0];
const trackById = id => chapter().tracks.find(t => t.id === id);
const genKey = cast => { const e = S.project ? S.project.engine : 'auto', v = Engine.voiceFor(e, cast); return `${Engine.kindOfVoice(e, v)}|${v}|${cast.speed}${VoiceClone.isClone(v) ? '|' + VoiceClone.settingsKey(VoiceClone.idOf(v)) + '|' + (cast.lang || '') : ''}`; };
// mark ready clips whose voice settings no longer match as needing regeneration; returns how many
function markStale(castId) {
  let n = 0;
  for (const ch of S.project.chapters) for (const cl of ch.clips) {
    if (cl.kind !== 'tts' || cl.cut || cl.status !== 'ready' || (castId && cl.castId !== castId)) continue;
    if (cl.genKey !== genKey(castById(cl.castId))) { cl.status = 'stale'; n++; }
  }
  return n;
}

/* ---------- appearance: automatic / light / dark ---------- */
const Theme = (() => {
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let pref = 'auto';
  try { pref = localStorage.getItem('abs_theme') || 'auto'; } catch {}
  const isDark = () => pref === 'dark' || (pref === 'auto' && !!(mq && mq.matches));
  function apply() {
    const dark = isDark(), root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.dataset.theme = pref;
    const m = document.getElementById('theme-color'); if (m) m.content = dark ? '#0f1115' : '#f2f2f7';
    const sb = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StatusBar;
    if (sb) { try { const r = sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' }); if (r && r.catch) r.catch(() => {}); } catch {} }
  }
  function changed() { apply(); if (S.view === 'project' && S.tab === 'studio') Studio.renderTimeline(); }
  if (mq) { const h = () => { if (pref === 'auto') changed(); }; mq.addEventListener ? mq.addEventListener('change', h) : mq.addListener(h); }
  function set(p) { pref = p; try { localStorage.setItem('abs_theme', p); } catch {} changed(); }
  const OPTS = [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];
  function seg() { return `<div class="seg theme-seg" role="radiogroup" aria-label="Appearance">${OPTS.map(([k, l]) => `<button type="button" role="radio" data-th="${k}" aria-checked="${pref === k}" class="${pref === k ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
  function handle(e, scope) {
    const b = e.target.closest('[data-th]'); if (!b) return false;
    set(b.dataset.th);
    scope.querySelectorAll('[data-th]').forEach(x => { const on = x.dataset.th === pref; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    return true;
  }
  function openSheet() {
    const el = openModal(`<h2>Appearance</h2>${seg()}<p class="small muted">Automatic follows your iPhone's Light/Dark setting. Light uses the Bright style, Dark uses Studio Dark.</p><div class="btns full"><button class="btn p" data-done="1">Done</button></div>`);
    el.onclick = e => { if (handle(e, el)) return; if (e.target.closest('[data-done]')) closeModal(); };
  }
  apply();
  return { get pref() { return pref; }, isDark, set, seg, handle, openSheet, apply };
})();

/* ---------- toast / modal ---------- */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
function openModal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet">${html}</div>`; m.classList.add('on'); return m.firstChild; }
function closeModal() { const m = $('#modal'); m.classList.remove('on'); m.innerHTML = ''; }
function ask(title, msg, buttons) {
  return new Promise(res => {
    const el = openModal(`<h2>${esc(title)}</h2><p class="muted">${msg}</p><div class="btns full">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'p' : ''} ${b.danger ? 'd' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`);
    el.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; closeModal(); res(buttons[+b.dataset.i].value); };
  });
}
function promptText(title, value, opts = {}) {
  return new Promise(res => {
    const el = openModal(`<h2>${esc(title)}</h2>${opts.multi ? `<textarea id="pt" style="min-height:40vh">${esc(value)}</textarea>` : `<input type="text" id="pt" value="${esc(value)}">`}${opts.hint ? `<p class="small muted">${opts.hint}</p>` : ''}<div class="btns full"><button class="btn" data-v="0">Cancel</button><button class="btn p" data-v="1">${esc(opts.ok || 'OK')}</button></div>`);
    const inp = $('#pt', el); setTimeout(() => inp.focus(), 50);
    el.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; const v = inp.value; closeModal(); res(b.dataset.v === '1' ? v : null); };
  });
}
/* keep the screen on (and the PC awake) while a long job runs; the phone would otherwise lock and pause it */
const KeepAwake = (() => {
  const plug = () => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppleTTS) || null;
  let lock = null, on = false;
  async function set(v) {
    if (v === on) return; on = v;
    try {
      const p = plug();
      if (p && p.keepAwake) return await p.keepAwake({ on: v });
      if (window.desktop && window.desktop.keepAwake) return await window.desktop.keepAwake(v);
      if (navigator.wakeLock) { if (v) lock = await navigator.wakeLock.request('screen'); else if (lock) { await lock.release(); lock = null; } }
    } catch {}
  }
  const supported = () => !!((plug() && plug().keepAwake) || (window.desktop && window.desktop.keepAwake) || navigator.wakeLock);
  return { set, supported };
})();
const Progress = {
  cancelled: false,
  open(title, cancellable = true) {
    this.cancelled = false;
    // long jobs (the ones you can cancel) keep the screen on until they finish
    const awake = cancellable && KeepAwake.supported();
    if (awake) KeepAwake.set(true);
    const el = openModal(`<h2>${esc(title)}</h2><div class="bar"><i id="pgb"></i></div><div id="pgt" class="small muted">Starting…</div><div id="pgx"></div>${awake ? `<div class="small muted" style="margin-top:8px">${window.desktop ? 'Your PC won’t go to sleep until this finishes.' : 'The screen stays on until this finishes. Keep Audiobook Studio open; switching to another app pauses it.'}</div>` : ''}${cancellable ? '<div class="btns full"><button class="btn" id="pgc">Cancel</button></div>' : ''}`);
    const c = $('#pgc', el); if (c) c.onclick = () => { this.cancelled = true; c.disabled = true; c.textContent = 'Cancelling…'; };
  },
  eta(text) { const x = $('#pgx'); if (x) { x.className = 'small eta'; x.textContent = text || ''; } },
  set(frac, text) { const b = $('#pgb'), t = $('#pgt'); if (b && frac != null) b.style.width = clamp(frac, 0, 1) * 100 + '%'; if (t && text) t.textContent = text; },
  close() { KeepAwake.set(false); closeModal(); }
};

/* ---------- persistence & undo ---------- */
let saveT;
function save(now) {
  if (!S.project) return;
  S.project.updated = Date.now();
  clearTimeout(saveT);
  const p = S.project;
  const go = () => DB.put('projects', JSON.parse(JSON.stringify(p))).catch(e => toast('Save failed: ' + e.message));
  if (now) return go();
  saveT = setTimeout(go, 400);
}
function mutate(fn, opts = {}) {
  const snap = JSON.stringify(S.project);
  fn();
  S.undo.push(snap); if (S.undo.length > 40) S.undo.shift(); S.redo = [];
  if (opts.reflow !== false) reflow(chapter());
  save();
  if (opts.render !== false) render();
}
function undo() { if (!S.undo.length) return; S.redo.push(JSON.stringify(S.project)); S.project = JSON.parse(S.undo.pop()); fixSel(); save(); render(); }
function redo() { if (!S.redo.length) return; S.undo.push(JSON.stringify(S.project)); S.project = JSON.parse(S.redo.pop()); fixSel(); save(); render(); }
function fixSel() {
  if (!S.project.chapters.some(c => c.id === S.chapterId)) S.chapterId = S.project.chapters[0].id;
  if (S.sel && !chapter().clips.some(c => c.id === S.sel)) S.sel = null;
}

/* ---------- model ---------- */
function newTrack(name, kind, castId, i) { return { id: 't_' + uid(), name, kind, castId: castId || null, gain: 1, mute: false, solo: false, color: COLORS[(i || 0) % COLORS.length] }; }
function newChapter(title) { return { id: 'c_' + uid(), title, script: '', autoFlow: true, tracks: [newTrack('Narrator', 'voice', 'narrator', 0)], clips: [] }; }
function newProject(title, opts = {}) {
  const ch = newChapter('Chapter 1');
  return {
    id: 'p_' + uid(), title: title || 'Untitled audiobook', author: '', narrator: '', genre: 'Audiobook', year: '', cover: null,
    sampleRate: opts.sampleRate || 24000, channels: opts.channels || 1, engine: 'auto',
    paraGap: 0.7, lineGap: 0.3, chapterGap: 2, exportFormat: 'm4b', exportScope: 'book', bitrate: 64,
    cast: [{ id: 'narrator', name: 'Narrator', voice: 'bm_george', speed: 1, color: COLORS[0] }],
    chapters: [ch], created: Date.now(), updated: Date.now(), v: 1
  };
}
function reflow(ch) {
  if (!ch || !ch.autoFlow) return;
  const seq = ch.clips.filter(c => c.seq != null).sort((a, b) => a.seq - b.seq);
  let t = ch.flowStart || 0;
  for (const c of seq) { c.start = t; t += c.dur + (c.gapAfter || 0); }
}
function estDur(text, speed) { return Math.max(0.8, text.length / 15 / (speed || 1)); }
function voiceTrackFor(ch, castId) {
  let t = ch.tracks.find(t => t.kind === 'voice' && t.castId === castId);
  if (!t) {
    const cast = castById(castId);
    t = newTrack(cast.name, 'voice', castId, ch.tracks.length);
    t.color = cast.color;
    const lastVoice = ch.tracks.map(x => x.kind).lastIndexOf('voice');
    ch.tracks.splice(lastVoice + 1, 0, t);
  }
  return t;
}

/* ---------- script parsing ---------- */
const SPEAKER_RE = /^([A-Za-zÀ-ɏ0-9][A-Za-zÀ-ɏ0-9 .'’\-]{0,38}):\s*(.*)$/;
function parseScript(text, cast, paraGap, lineGap) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks = []; let cur = null;
  const byName = new Map(cast.map(c => [c.name.trim().toLowerCase(), c]));
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { if (cur) cur.gapAfter = paraGap; cur = null; continue; }
    const m = SPEAKER_RE.exec(line);
    const member = m && byName.get(m[1].trim().toLowerCase());
    if (member) { cur = { castId: member.id, text: m[2], gapAfter: lineGap }; blocks.push(cur); }
    else if (cur) cur.text += ' ' + line;
    else { cur = { castId: cast[0].id, text: line, gapAfter: lineGap }; blocks.push(cur); }
  }
  return blocks.filter(b => b.text.trim());
}
function detectSpeakers(text, cast) {
  const known = new Set(cast.map(c => c.name.trim().toLowerCase()));
  const found = new Map();
  for (const raw of text.split('\n')) {
    const m = SPEAKER_RE.exec(raw.trim());
    if (m && m[2].trim() && m[1].split(' ').length <= 4) { const k = m[1].trim(); if (!known.has(k.toLowerCase())) found.set(k.toLowerCase(), (found.get(k.toLowerCase()) || { name: k, n: 0 })), found.get(k.toLowerCase()).n++; }
  }
  return [...found.values()];
}
function buildTimeline(ch) {
  const p = S.project;
  const blocks = parseScript(ch.script || '', p.cast, p.paraGap, p.lineGap);
  // reuse audio for unchanged lines
  const old = new Map();
  for (const c of ch.clips) if (c.seq != null && c.kind === 'tts' && !c.cut && c.audioId) old.set(c.castId + '\u0001' + c.text, c);
  ch.clips = ch.clips.filter(c => c.seq == null);
  blocks.forEach((b, i) => {
    const cast = castById(b.castId);
    const tr = voiceTrackFor(ch, b.castId);
    const prev = old.get(b.castId + '\u0001' + b.text);
    const clip = { id: 'k_' + uid(), trackId: tr.id, kind: 'tts', castId: b.castId, text: b.text, start: 0, offset: 0, gain: 1, fadeIn: 0, fadeOut: 0, seq: i, gapAfter: b.gapAfter, status: 'pending', dur: estDur(b.text, cast.speed) };
    if (prev) Object.assign(clip, { audioId: prev.audioId, dur: prev.dur, offset: 0, genKey: prev.genKey, status: prev.genKey === genKey(cast) ? 'ready' : 'stale', gain: prev.gain, fadeIn: prev.fadeIn, fadeOut: prev.fadeOut });
    ch.clips.push(clip);
  });
  ch.autoFlow = true;
  // drop empty voice tracks that have no clips (except first)
  ch.tracks = ch.tracks.filter((t, i) => i === 0 || t.kind !== 'voice' || ch.clips.some(c => c.trackId === t.id));
  return blocks.length;
}
function splitBook(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const HEAD = /^\s*(#{1,3}\s+.+|(chapter|part|prologue|epilogue)\b.{0,60})\s*$/i;
  const out = []; let cur = null;
  for (const l of lines) {
    if (HEAD.test(l) && l.trim().length < 80) { cur = { title: l.replace(/^\s*#{1,3}\s*/, '').trim(), lines: [] }; out.push(cur); }
    else { if (!cur) { cur = { title: 'Opening', lines: [] }; out.push(cur); } cur.lines.push(l); }
  }
  return out.map(c => ({ title: c.title, script: c.lines.join('\n').trim() })).filter(c => c.script || out.length === 1);
}

/* ---------- time estimates: learn how fast each kind of voice is on this device ---------- */
const Speed = {
  defaults: { apple: 60, native: 20, web: window.desktop ? 14 : 7, mock: 400 },
  get(kind) { try { const v = +localStorage.getItem('abs_cps_' + kind); if (v > 0) return v; } catch {} return this.defaults[kind] || 10; },
  known(kind) { try { return +localStorage.getItem('abs_cps_' + kind) > 0; } catch { return false; } },
  add(kind, chars, secs) {
    if (!(secs > 0.05) || chars < 5) return;
    const r = chars / secs, old = this.known(kind) ? this.get(kind) : r;
    try { localStorage.setItem('abs_cps_' + kind, String(old * 0.7 + r * 0.3)); } catch {}
  }
};
const clipKind = c => { const p = S.project, cast = castById(c.castId); return Engine.kindOfVoice(p.engine, Engine.voiceFor(p.engine, cast)); };
// seconds to speak these clips, from what this device has managed before (plus Kokoro's one-off download)
function estimateSecs(clips, kindOf) {
  let s = 0; const kinds = new Set();
  clips.forEach((c, j) => { const k = kindOf(c, j); kinds.add(k); s += c.text.length / Speed.get(k) + 0.25; });
  if (kinds.has('web') && !Engine.isReady('web')) s += window.desktop ? 25 : 60;
  return { secs: s, rough: [...kinds].some(k => !Speed.known(k)) };
}
function fmtEta(secs) {
  secs = Math.max(0, Math.round(secs));
  if (secs < 45) return 'under a minute';
  const h = Math.floor(secs / 3600), m = Math.round((secs % 3600) / 60);
  if (h) return `${h} hour${h === 1 ? '' : 's'}${m ? ` ${m} min` : ''}`;
  return `${Math.max(1, m)} minute${m === 1 ? '' : 's'}`;
}
const clockAt = secs => new Date(Date.now() + secs * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const aboutEta = (secs, rough) => secs < 45 ? 'under a minute' : `${rough ? 'roughly' : 'about'} ${fmtEta(secs)}`;
function etaText(est) { return `${aboutEta(est.secs, est.rough)}${est.secs > 90 ? ` (done around ${clockAt(est.secs)})` : ''}`; }
function etaLine(secs, rough, pct, first) { return `${first ? 'Estimated: ' : ''}${aboutEta(secs, rough)} left${secs > 90 ? ` · done around ${clockAt(secs)}` : ''} · ${pct}% done`; }

/* ---------- where the book is up to ---------- */
const pendingClip = c => c.kind === 'tts' && !c.cut && c.status !== 'ready';
function chapterState(c) {
  const tts = c.clips.filter(k => k.kind === 'tts' && !k.cut);
  if (!tts.length) return (c.script || '').trim() ? 'unbuilt' : 'empty';
  return tts.some(k => k.status !== 'ready') ? 'partial' : 'done';
}
function bookStatus(p) {
  const st = p.chapters.map(chapterState);
  const count = s => st.filter(x => x === s).length;
  return { done: count('done'), partial: count('partial'), unbuilt: count('unbuilt'), empty: count('empty'), total: p.chapters.length,
    remaining: p.chapters.filter((c, i) => st[i] === 'partial' || st[i] === 'unbuilt') };
}
function remainingEstimate(p) {
  // unbuilt chapters: estimate from their text, spoken by the narrator's voice
  const narr = p.cast[0], nk = Engine.kindOfVoice(p.engine, Engine.voiceFor(p.engine, narr));
  const pseudo = [];
  for (const c of p.chapters) {
    const s = chapterState(c);
    if (s === 'partial') pseudo.push(...c.clips.filter(pendingClip).map(k => ({ text: k.text, k: clipKind(k) })));
    if (s === 'unbuilt') pseudo.push(...c.script.split(/\n\s*\n+/).filter(x => x.trim()).map(x => ({ text: x, k: nk })));
  }
  return { est: estimateSecs(pseudo, x => x.k), clips: pseudo.length };
}
function progressCardHtml(p) {
  if (p.chapters.length < 2) return '';
  const b = bookStatus(p);
  if (!b.done && !b.partial) return '';
  if (!b.remaining.length) return `<div class="card bookprog"><h2>Book progress</h2><div class="pbar"><i style="width:100%"></i></div><p class="small muted">All ${b.done} chapter${b.done === 1 ? '' : 's'} with text ${b.done === 1 ? 'is' : 'are'} converted.</p></div>`;
  const { est } = remainingEstimate(p);
  const pct = Math.round(b.done / Math.max(1, b.done + b.remaining.length) * 100);
  return `<div class="card bookprog"><h2>Book progress</h2>
    <div class="pbar"><i style="width:${pct}%"></i></div>
    <p class="small muted">${b.done} of ${b.done + b.remaining.length} chapters converted · ${b.remaining.length} to go, ${etaText(est)}</p>
    <div class="btns full"><button class="btn p" data-book="rest">Convert remaining ${b.remaining.length} chapter${b.remaining.length === 1 ? '' : 's'}</button></div></div>`;
}
async function convertRemaining() {
  const p = S.project, b = bookStatus(p);
  if (!b.remaining.length) return toast('Every chapter with text is already converted.');
  const { est } = remainingEstimate(p);
  const names = b.remaining.map(c => c.title);
  if (!await ask('Convert remaining chapters?', `${b.remaining.length} chapter${b.remaining.length === 1 ? '' : 's'} (${esc(names.slice(0, 3).join(', '))}${names.length > 3 ? '…' : ''}) will be converted, ${etaText(est)}. Chapters already done are left as they are. You can stop at any time and carry on later.`, [{ label: 'Cancel', value: false }, { label: 'Convert', value: true, primary: true }])) return;
  const unbuilt = b.remaining.filter(c => chapterState(c) === 'unbuilt');
  if (unbuilt.length) mutate(() => unbuilt.forEach(c => { buildTimeline(c); reflow(c); }), { render: false });
  await generate(b.remaining.flatMap(c => c.clips), 'Converting remaining chapters');
  render();
}

/* ---------- generation ---------- */
async function generate(clips, title) {
  const p = S.project;
  const todo = clips.filter(c => c.kind === 'tts' && !c.cut && c.status !== 'ready');
  if (!todo.length) { toast('All speech is already generated.'); return true; }
  Progress.open(title || 'Generating speech');
  const chOf = new Map(); p.chapters.forEach(ch => ch.clips.forEach(k => chOf.set(k.id, ch.title)));
  const multi = new Set(todo.map(c => chOf.get(c.id))).size > 1;
  const t0 = performance.now();
  const kinds = todo.map(clipKind);
  try {
    await Engine.ensure(p.engine, (f, msg) => Progress.set(f, msg));
    for (let i = 0; i < todo.length; i++) {
      if (Progress.cancelled) throw new Error('Cancelled');
      const c = todo[i], cast = castById(c.castId);
      const chT = todo.length && multi ? ` · ${chOf.get(c.id) || ''}` : '';
      Progress.set(i / todo.length, `Clip ${i + 1} of ${todo.length}${chT} · ${cast.name} (${Engine.voiceLabel(p.engine, cast)})`);
      const left = estimateSecs(todo.slice(i), (_, j) => kinds[i + j]);
      Progress.eta(etaLine(left.secs, left.rough && !i, Math.round(i / todo.length * 100), !i));
      try {
        const k = kinds[i], warm = Engine.isReady(k), ts = performance.now();
        const r = await Engine.synth(p.engine, c.text, Engine.voiceFor(p.engine, cast), cast.speed, (f, m) => Progress.set(f, m), { language: cast.lang });
        if (warm) Speed.add(k, c.text.length, (performance.now() - ts) / 1000);
        const ch = await resampleChannels([r.data], r.sr, p.sampleRate, 1);
        const id = await AudioLib.save(ch, p.sampleRate);
        const [vs, ve] = Captions.speechBounds(ch[0], p.sampleRate);
        let wt = null;
        if (AI.exact.on) { Progress.set(null, `Timing words · clip ${i + 1} of ${todo.length}`); try { wt = await AI.timeWords(c.text, ch[0], p.sampleRate); } catch (e) { console.warn('word timing', e); } }
        Object.assign(c, { audioId: id, dur: ch[0].length / p.sampleRate, genDur: ch[0].length / p.sampleRate, vs, ve, wt, offset: 0, status: 'ready', genKey: genKey(cast), error: null });
      } catch (e) {
        if (Progress.cancelled) throw e;
        c.status = 'error'; c.error = e.message || String(e);
        console.error(e);
      }
      for (const chp of p.chapters) reflow(chp);
      save();
      if (S.tab === 'studio') Studio.renderTimeline();
    }
    Progress.close();
    const errs = todo.filter(c => c.status === 'error').length;
    toast(errs ? `${errs} clip(s) failed — tap them to retry.` : `Generated ${todo.length} clip(s) in ${fmtLong((performance.now() - t0) / 1000)}.`);
    render();
    return !errs;
  } catch (e) {
    Progress.close(); save(); render();
    if (e.message !== 'Cancelled') ask('Voice engine problem', esc(e.message || e), [{ label: 'OK', primary: true }]); else toast('Stopped.');
    return false;
  }
}

/* ---------- GC unreferenced audio ---------- */
async function gcAudio() {
  try {
    const projects = await DB.all('projects');
    const used = new Set();
    for (const p of projects) for (const ch of p.chapters) for (const c of ch.clips) if (c.audioId) used.add(c.audioId);
    if (S.project) for (const ch of S.project.chapters) for (const c of ch.clips) if (c.audioId) used.add(c.audioId);
    for (const u of S.undo.concat(S.redo)) for (const m of u.matchAll(/"audioId":"([^"]+)"/g)) used.add(m[1]);
    const keys = await DB.keys('audio');
    for (const k of keys) if (!used.has(k)) await AudioLib.remove(k);
  } catch (e) { console.warn('gc', e); }
}

/* ===== Views ===== */
function render() {
  const app = $('#app');
  if (S.view === 'home') return renderHome(app);
  if (S.view === 'myvoice') return VoiceClone.render(app);
  renderProject(app);
}

async function renderHome(app) {
  Player.stop();
  const projects = (await DB.all('projects')).sort((a, b) => b.updated - a.updated);
  app.innerHTML = `
    <header class="top home"><h1>Audiobook <span class="acc">Studio</span></h1><button class="ib gear" data-a="theme" aria-label="Appearance">${ICON.setup}</button></header>
    <main><div class="wrap">
      <div style="display:flex;align-items:center;justify-content:space-between;margin:2px 2px 10px"><b style="font-size:20px;font-weight:800">Projects</b><button class="btn p sm" data-a="new">+ New project</button></div>
      ${projects.length ? `<div class="list">${projects.map(p => {
        const n = p.chapters.reduce((a, c) => a + c.clips.length, 0);
        return `<div class="item" data-open="${p.id}">
          <div class="cover-sm" style="${p.cover ? `background-image:url(${p.cover})` : ''}">${p.cover ? '' : esc((p.title || '?')[0].toUpperCase())}</div>
          <div class="grow"><b>${esc(p.title)}</b><span class="small muted">${(() => { const st = p.chapters.map(chapterState), d = st.filter(s => s === 'done').length, todo = st.filter(s => s === 'partial' || s === 'unbuilt').length; return p.chapters.length > 1 && d && todo ? `${d} of ${d + todo} chapters converted` : `${p.chapters.length} chapter${p.chapters.length === 1 ? '' : 's'} · ${n} clips`; })()} · ${p.cast.length} voice${p.cast.length === 1 ? '' : 's'}</span></div>
          <button class="btn sm" data-more="${p.id}">•••</button></div>`;
      }).join('')}</div>` : `<div class="empty" style="padding:20px"><p class="small">No projects yet. A project holds a whole book: chapters, a voice for each character, a multi-track timeline for music and effects, and audiobook export (M4B, MP3, M4A, WAV).</p></div>`}
      ${VoiceClone.available() || window.desktop ? `<div class="list" style="margin-top:12px"><div class="item myvoice" data-a="myvoice" style="cursor:pointer">
          <div class="cover-sm" style="background:var(--acc-soft);color:var(--accent)">${ICON.mic}</div>
          <div class="grow"><b>My Voice</b><span class="small muted">${VoiceClone.voices.length ? `${VoiceClone.voices.length} cloned voice${VoiceClone.voices.length === 1 ? '' : 's'} · make another` : 'Record a short statement and books can be read in your own voice'}</span></div>
          <span class="muted" style="font-size:22px">›</span></div></div>` : ''}
      <div style="height:8px"></div>
      ${Quick.html()}
    </div></main>`;
  Quick.bind(app);
  app.onclick = async e => {
    if (await Quick.onClick(e, app)) return;
    if (e.target.closest('[data-a=theme]')) return Theme.openSheet();
    if (e.target.closest('[data-a=myvoice]')) { S.view = 'myvoice'; return render(); }
    const more = e.target.closest('[data-more]');
    if (more) {
      e.stopPropagation();
      const p = projects.find(x => x.id === more.dataset.more);
      const act = await ask(p.title, 'What would you like to do?', [{ label: 'Duplicate', value: 'dup' }, { label: 'Rename', value: 'ren' }, { label: 'Delete', value: 'del', danger: true }, { label: 'Cancel', value: null }]);
      if (act === 'dup') { const c = JSON.parse(JSON.stringify(p)); c.id = 'p_' + uid(); c.title += ' (copy)'; c.updated = Date.now(); await DB.put('projects', c); render(); }
      if (act === 'ren') { const t = await promptText('Rename project', p.title); if (t) { p.title = t; await DB.put('projects', p); render(); } }
      if (act === 'del' && await ask('Delete project?', `“${esc(p.title)}” and all its audio will be removed from this device.`, [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true }])) { await DB.del('projects', p.id); await gcAudio(); render(); }
      return;
    }
    const op = e.target.closest('[data-open]');
    if (op) return openProject(op.dataset.open);
    if (e.target.closest('[data-a=new]')) {
      const el = openModal(`<h2>New project</h2>
        <label class="f">Title</label><input type="text" id="np-t" placeholder="My audiobook">
        <label class="f">Audio quality</label>
        <select id="np-q"><option value="24000|1">Speech (24 kHz mono) — smallest files</option><option value="44100|1">Speech + music (44.1 kHz mono)</option><option value="44100|2">Speech + music (44.1 kHz stereo)</option></select>
        <p class="small muted">Kokoro voices are 24 kHz. Choose 44.1 kHz if you'll add music or sound effects. This can't be changed later.</p>
        <div class="btns full"><button class="btn" data-v="0">Cancel</button><button class="btn p" data-v="1">Create</button></div>`);
      el.onclick = async ev => {
        const b = ev.target.closest('[data-v]'); if (!b) return;
        if (b.dataset.v === '1') {
          const [sr, chn] = $('#np-q').value.split('|').map(Number);
          const p = newProject($('#np-t').value.trim(), { sampleRate: sr, channels: chn });
          await DB.put('projects', p); closeModal(); openProject(p.id, 'script');
        } else closeModal();
      };
    }
  };
}

async function openProject(id, tab) {
  S.project = await DB.get('projects', id);
  S.view = 'project'; S.tab = tab || 'studio'; S.chapterId = S.project.chapters[0].id; S.sel = null; S.selTrack = null; S.playhead = 0; S.undo = []; S.redo = [];
  render();
  gcAudio();
}

function renderProject(app) {
  const p = S.project, ch = chapter();
  const tabs = [['script', 'Script'], ['studio', 'Studio'], ['cast', 'Voices'], ['export', 'Export'], ['setup', 'Setup']];
  const showCh = ['script', 'studio'].includes(S.tab);
  app.innerHTML = `
    <header class="top"><button class="ib" data-a="home" aria-label="Projects">${ICON.back}</button><h1>${esc(p.title)}</h1></header>
    ${showCh ? `<div class="chbar"><select id="chsel">${p.chapters.map((c, i) => `<option value="${c.id}" ${c.id === ch.id ? 'selected' : ''}>${i + 1}. ${esc(c.title)}</option>`).join('')}</select>
      <button class="btn sm" data-a="ch-add">+ Chapter</button><button class="btn sm" data-a="ch-menu">•••</button></div>` : ''}
    <main id="main" class="${S.tab === 'studio' ? 'studio' : ''}"></main>
    <nav class="tabs">${tabs.map(([k, l]) => `<button class="${S.tab === k ? 'on' : ''}" data-tab="${k}">${ICON[k]}${l}</button>`).join('')}</nav>`;
  app.onclick = onProjectClick;
  const sel = $('#chsel');
  if (sel) sel.onchange = () => { Player.stop(); S.chapterId = sel.value; S.sel = null; S.playhead = 0; render(); };
  const main = $('#main');
  ({ script: renderScript, studio: r => Studio.render(r), cast: renderCast, export: renderExport, setup: renderSetup })[S.tab](main);
}

async function onProjectClick(e) {
  const t = e.target.closest('[data-tab]');
  if (t) { if (S.tab !== t.dataset.tab) { if (t.dataset.tab !== 'studio') Player.stop(); S.tab = t.dataset.tab; render(); } return; }
  const a = e.target.closest('[data-a]'); if (!a) return;
  const p = S.project, ch = chapter();
  switch (a.dataset.a) {
    case 'home': Player.stop(); await save(true); S.view = 'home'; S.project = null; render(); break;
    case 'ch-add': {
      const t = await promptText('New chapter', `Chapter ${p.chapters.length + 1}`);
      if (t) mutate(() => { const c = newChapter(t); c.tracks[0].castId = p.cast[0].id; c.tracks[0].name = p.cast[0].name; p.chapters.splice(p.chapters.indexOf(ch) + 1, 0, c); S.chapterId = c.id; S.sel = null; });
      break;
    }
    case 'ch-menu': {
      const i = p.chapters.indexOf(ch);
      const act = await ask(ch.title, `Chapter ${i + 1} of ${p.chapters.length}`, [
        { label: 'Rename', value: 'ren' }, { label: 'Move up', value: 'up' }, { label: 'Move down', value: 'down' }, { label: 'Duplicate', value: 'dup' },
        ...(AI.has('llm') ? [{ label: 'Suggest a title (Apple Intelligence)', value: 'ai1' }, { label: 'Suggest titles for all chapters', value: 'aiall' }] : []),
        { label: 'Delete chapter', value: 'del', danger: true }, { label: 'Select chapters to delete…', value: 'many', danger: true }, { label: 'Cancel', value: null }]);
      if (act === 'many') return chapterPicker();
      if (act === 'ai1' || act === 'aiall') return suggestTitles(act === 'aiall' ? p.chapters : [ch]);
      if (act === 'ren') { const t = await promptText('Rename chapter', ch.title); if (t) mutate(() => { ch.title = t; }); }
      if (act === 'up' && i > 0) mutate(() => { p.chapters.splice(i, 1); p.chapters.splice(i - 1, 0, ch); });
      if (act === 'down' && i < p.chapters.length - 1) mutate(() => { p.chapters.splice(i, 1); p.chapters.splice(i + 1, 0, ch); });
      if (act === 'dup') mutate(() => { const c = JSON.parse(JSON.stringify(ch)); c.id = 'c_' + uid(); c.title += ' (copy)'; c.clips.forEach(k => k.id = 'k_' + uid()); p.chapters.splice(i + 1, 0, c); S.chapterId = c.id; });
      if (act === 'del') {
        if (p.chapters.length === 1) return toast('A project needs at least one chapter.');
        if (await ask('Delete chapter?', `“${esc(ch.title)}” and its timeline will be removed. You can undo this in the Studio.`, [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true }]))
          mutate(() => { p.chapters.splice(i, 1); S.chapterId = p.chapters[Math.max(0, i - 1)].id; S.sel = null; });
      }
      break;
    }
  }
}

/* ---------- Script tab ---------- */
function renderScript(main) {
  const p = S.project, ch = chapter();
  const blocks = parseScript(ch.script || '', p.cast, p.paraGap, p.lineGap);
  const ready = ch.clips.filter(c => c.kind === 'tts' && c.status === 'ready').length, tts = ch.clips.filter(c => c.kind === 'tts').length;
  main.innerHTML = `<div class="wrap">
    <div class="card">
      <h2>Script — ${esc(ch.title)}</h2>
      <textarea class="script" id="scr" placeholder="Paste or type this chapter.\n\nPlain paragraphs are read by the Narrator.\n\nStart a line with a character's name and a colon to give it their voice, e.g.\nCaptain: All hands on deck, the storm is coming!">${esc(ch.script || '')}</textarea>
      <p class="small muted" id="scr-info">${blocks.length} line${blocks.length === 1 ? '' : 's'} · ${tts ? `${ready}/${tts} clips generated` : 'not on the timeline yet'}</p>
      <div class="btns full">
        <button class="btn p" data-s="build">Build timeline</button>
        <button class="btn" data-s="gen">Generate audio</button>
      </div>
      ${p.chapters.length > 1 ? `<div class="btns full"><button class="btn" data-s="buildall">Build whole book (${p.chapters.length} chapters)</button></div>` : ''}
      <div class="btns">
        <button class="btn sm" data-s="scan-cam">${ICON.camera.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px"')} Scan page</button>
        <button class="btn sm" data-s="scan-lib">${ICON.photo.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px"')} Photo</button>
        <button class="btn sm" data-s="pdf">${ICON.pdf.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px"')} PDF</button>
        <button class="btn sm" data-s="speakers">Find characters</button>
        <button class="btn sm" data-s="langs">Two languages</button>
        ${AI.has('llm') ? `<button class="btn sm ai" data-s="ai-speak">${ICON.sparkle} Find who speaks</button><button class="btn sm ai" data-s="ai-fix">${ICON.sparkle} Fix pronunciation</button>` : ''}
        <button class="btn sm" data-s="book">Import whole book…</button>
        <label class="btn sm">Open .txt<input type="file" accept=".txt,text/plain" id="txtfile" hidden></label>
      </div>
    </div>
    ${progressCardHtml(p)}
    <div class="card small muted">
      <b>Tips.</b> “Build timeline” turns each paragraph or speaker line into a clip on that character's track. Rebuilding after edits keeps audio for lines you didn't change. Use “Import whole book” to split text into chapters at headings like “# Title” or “Chapter 3”.
    </div></div>`;
  const ta = $('#scr');
  ta.oninput = () => { ch.script = ta.value; save(); const b = parseScript(ta.value, p.cast, p.paraGap, p.lineGap); $('#scr-info').textContent = `${b.length} line${b.length === 1 ? '' : 's'} · edits not on the timeline until you rebuild`; };
  $('#txtfile').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; const txt = await f.text(); importBook(txt); offerLanguages(txt); };
  main.onclick = async e => {
    if (e.target.closest('[data-book=rest]')) return convertRemaining();
    const b = e.target.closest('[data-s]'); if (!b) return;
    const k = b.dataset.s;
    if (k === 'build') {
      if (!ch.script.trim()) return toast('Add some text first.');
      if (ch.clips.some(c => c.seq == null && c.kind === 'tts') || (!ch.autoFlow && ch.clips.some(c => c.seq != null))) {
        const ok = await ask('Rebuild timeline?', 'Script clips will be laid out again from the text. Clips you moved by hand will snap back into reading order; music and imported audio stay where they are.', [{ label: 'Cancel', value: false }, { label: 'Rebuild', value: true, primary: true }]);
        if (!ok) return;
      }
      let n; mutate(() => { n = buildTimeline(ch); }, { render: false });
      const need = ch.clips.filter(c => c.kind === 'tts' && c.status !== 'ready').length;
      toast(`${n} clips on the timeline${need ? ` · ${need} need audio` : ''}`);
      if (need && await ask('Generate audio now?', `${need} clip${need === 1 ? '' : 's'} need speech, ${etaText(estimateSecs(ch.clips.filter(pendingClip), clipKind))}. You can also do this later from the Studio.`, [{ label: 'Later', value: false }, { label: 'Generate', value: true, primary: true }])) await generate(ch.clips);
      S.tab = 'studio'; render();
    }
    if (k === 'gen') {
      if (!ch.clips.some(c => c.kind === 'tts')) { mutate(() => buildTimeline(ch), { render: false }); }
      await generate(ch.clips);
    }
    if (k === 'pdf') {
      PDFImport.start(async (text, r, name) => {
        const parts = splitBook(text);
        let how = 'add';
        if (parts.length > 1) how = await ask('Chapters found', `This PDF has ${parts.length} chapter headings (${esc(parts.slice(0, 3).map(x => x.title).join(', '))}${parts.length > 3 ? '…' : ''}).`, [{ label: `Split into ${parts.length} chapters`, value: 'split', primary: true }, { label: 'Add it all to this chapter', value: 'add' }, { label: 'Cancel', value: null }]);
        if (!how) return;
        if (how === 'split') { if (!p.title || p.title === 'Untitled audiobook') p.title = name; importBook(text); }
        else { mutate(() => { ch.script = [ch.script.trim(), text].filter(Boolean).join('\n\n'); }); toast(`Added ${r.pages} page${r.pages === 1 ? '' : 's'} of text to this chapter.`); }
        if (r.scanned) toast(`${r.scanned} picture page${r.scanned === 1 ? ' was' : 's were'} scanned — check the text.`);
        offerLanguages(text);
      });
      return;
    }
    if (k === 'scan-cam' || k === 'scan-lib') {
      Scan.start(k === 'scan-cam', text => {
        mutate(() => { ch.script = [ch.script.trim(), text].filter(Boolean).join('\n\n'); });
        toast('Scanned text added to the end of this chapter.');
      });
      return;
    }
    if (k === 'buildall') return buildWholeBook();
    if (k === 'langs') return splitLanguages(p.chapters.filter(c => (c.script || '').trim()).length > 1 ? null : [ch]);
    if (k === 'ai-speak') return AI.findSpeakers();
    if (k === 'ai-fix') return AI.fixPronunciation(ch.script || '', (text, n) => { mutate(() => { ch.script = text; }); toast(`Changed ${n} word${n === 1 ? '' : 's'} so they\u2019re read properly.`); });
    if (k === 'speakers') {
      const found = detectSpeakers(ch.script, p.cast);
      if (!found.length) return toast('No new “Name:” speakers found.');
      const ok = await ask('Add characters?', `Found: ${found.map(f => `<b>${esc(f.name)}</b> (${f.n})`).join(', ')}. Each gets its own voice and track — change voices in the Voices tab.`, [{ label: 'Cancel', value: false }, { label: 'Add all', value: true, primary: true }]);
      if (ok) mutate(() => found.forEach(f => addCast(f.name)));
    }
    if (k === 'book') { const t = await promptText('Import whole book', '', { multi: true, ok: 'Split into chapters', hint: 'New chapters start at lines like “# Title”, “Chapter 4” or “Prologue”.' }); if (t) importBook(t); }
  };
}
function importBook(text) {
  const parts = splitBook(text);
  if (!parts.length) return toast('No text found.');
  const p = S.project;
  mutate(() => {
    const emptyOnly = p.chapters.length === 1 && !p.chapters[0].script.trim() && !p.chapters[0].clips.length;
    if (emptyOnly) p.chapters = [];
    for (const part of parts) { const c = newChapter(part.title); c.tracks[0].castId = p.cast[0].id; c.tracks[0].name = p.cast[0].name; c.script = part.script; p.chapters.push(c); }
    S.chapterId = p.chapters[emptyOnly ? 0 : p.chapters.length - parts.length].id;
  });
  toast(`Imported ${parts.length} chapter${parts.length === 1 ? '' : 's'}.`);
}

/* ---------- two languages: a character and voice for each ---------- */
// after importing text: if it's in two (or more) languages, offer a voice for each
function offerLanguages(text) {
  const langs = Langs.significant(text);
  if (langs.length > 1) setTimeout(() => splitLanguages(null, true), 400);
}
// which voice suits a language: your cloned voice for it, else the device's voice for it
function voiceForLanguage(code, p) {
  const have = p.cast.find(c => c.lang === code);
  if (have) return Engine.voiceFor(p.engine, have);
  return suggestVoice(code, p.engine, p.cast[0]);
}
function suggestVoice(code, engine, fallback) {
  const clones = VoiceClone.voices;
  const cl = clones.find(v => v.language === code) || clones.find(v => v.language === 'en-' + code) || (code === 'en' && clones.find(v => v.language.startsWith('en-')));
  if (cl) return 'clone:' + cl.id;
  return Engine.bestFor(code) || Engine.voiceFor(engine, fallback);
}
async function splitLanguages(chs, offered) {
  const p = S.project;
  chs = chs || p.chapters.filter(c => (c.script || '').trim());
  const text = chs.map(c => c.script || '').join('\n\n');
  if (!text.trim()) return toast('Add some text first.');
  const langs = Langs.significant(text);
  if (langs.length < 2) return toast(langs.length ? `This text is all in ${Langs.name(langs[0].code)}.` : 'Couldn’t tell which language this is.');
  if (Engine.kindFor(p.engine) === 'apple' && !Engine.appleVoices.length) await Engine.loadApple().catch(() => {});
  const apple = Engine.kindFor(p.engine) === 'apple';
  const pick = langs.map(l => voiceForLanguage(l.code, p));
  const names = langs.map((l, i) => i === 0 ? p.cast[0].name : (p.cast.find(c => c.lang === l.code) || {}).name || Langs.name(l.code).replace(/[^\p{L}0-9 .'’-]/gu, '').trim() || l.code);
  const el = openModal(`<h2>${offered ? 'Two languages found' : 'A voice for each language'}</h2>
    <p class="small muted">${chs.length > 1 ? `In ${chs.length} chapters. ` : ''}Each language gets its own character and voice; the script is tagged line by line so you can check it. Your cloned voices speak whichever language their lines are in.</p>
    ${langs.map((l, i) => `<label class="f">${esc(Langs.name(l.code))} · ${Math.round(l.share * 100)}% <span class="small muted">→ ${esc(names[i])}${i === 0 ? ' (reads untagged text)' : ''}</span></label>
      <select data-lv="${i}">${voiceOptionsFor(p.engine, { appleVoice: pick[i], voice: pick[i] })}</select>`).join('')}
    <div class="btns full"><button class="btn" data-lg="0">${offered ? 'Not now' : 'Cancel'}</button><button class="btn p" data-lg="1">Use these voices</button></div>`);
  el.onchange = e => { const i = e.target.dataset.lv; if (i != null) pick[+i] = e.target.value; };
  el.onclick = e => {
    const b = e.target.closest('[data-lg]'); if (!b) return;
    closeModal();
    if (b.dataset.lg !== '1') return;
    const among = langs.map(l => l.code);
    let lines = 0;
    mutate(() => {
      const castFor = langs.map((l, i) => {
        let c = i === 0 ? p.cast[0] : p.cast.find(x => x.lang === l.code) || p.cast.find(x => x.name.toLowerCase() === names[i].toLowerCase()) || addCast(names[i]);
        c.lang = l.code;
        if (apple || VoiceClone.isClone(pick[i])) c.appleVoice = pick[i]; else c.voice = pick[i];
        return c;
      });
      const byLang = new Map(among.map((code, i) => [code, castFor[i]]));
      const known = new Set(p.cast.map(c => c.name.trim().toLowerCase()));
      for (const ch of chs) {
        const paras = Langs.segment(ch.script || '', among);
        ch.script = paras.map(par => {
          if (!par.segments.length) return '';
          // paragraphs already given to a character stay as they are
          if (par.text.split('\n').some(l => { const m = SPEAKER_RE.exec(l.trim()); return m && known.has(m[1].trim().toLowerCase()); })) return par.text;
          if (par.segments.every(s => s.lang === among[0])) return par.text;
          lines += par.segments.length;
          return par.segments.map(s => `${byLang.get(s.lang).name}: ${s.text}`).join('\n');
        }).filter(Boolean).join('\n\n');
      }
    });
    toast(`${langs.map(l => Langs.name(l.code)).join(' and ')} now have their own voices. Build the timeline to hear them.`);
  };
}

/* ---------- Voices (cast) tab ---------- */
function addCast(name, gender) {
  const p = S.project;
  const g = gender === 'male' ? 'm' : gender === 'female' ? 'f' : '';
  const used = new Set(p.cast.map(c => c.voice));
  const kokoroOk = v => !g || v[0][1] === g;
  const pickV = (VOICES.find(v => !used.has(v[0]) && kokoroOk(v)) || VOICES.find(v => !used.has(v[0])) || VOICES[p.cast.length % VOICES.length])[0];
  const c = { id: 'v_' + uid(), name, voice: pickV, speed: 1, color: COLORS[p.cast.length % COLORS.length] };
  // Apple voices: give each new character a different English voice where possible
  const usedA = new Set(p.cast.map(x => Engine.voiceFor('apple', x)));
  const rank = v => (/^en-GB/i.test(v.lang) ? 0 : 1) * 10 + ({ premium: 0, enhanced: 1 }[v.q] ?? 2);
  const okA = v => /^en-/i.test(v.lang) && v.q !== 'personal' && !usedA.has(v.id) && !/eloquence|speech\.synthesis\.|novelty/i.test(v.id);
  const pool = Engine.appleVoices.filter(okA).sort((x, y) => rank(x) - rank(y));
  const freeA = pool.find(v => !g || v.gender === gender) || pool[0];
  if (freeA) c.appleVoice = freeA.id;
  p.cast.push(c); return c;
}
function voiceOptions(sel) {
  const groups = {};
  for (const [id, n, g] of VOICES) (groups[g] = groups[g] || []).push(`<option value="${id}" ${id === sel ? 'selected' : ''}>${n}</option>`);
  return Object.entries(groups).map(([g, o]) => `<optgroup label="${g}">${o.join('')}</optgroup>`).join('');
}
async function usePersonalVoice() {
  const s = await AI.personalVoice();
  if (s === 'authorized') {
    await Engine.reloadApple().catch(() => {});
    render();
    if (Engine.appleVoices.some(v => v.q === 'personal')) return toast('Your Personal Voice is in the voice lists, at the top.');
    return ask('No Personal Voice yet', 'Permission is on, but this iPhone has no Personal Voice yet. To make one, go to <b>Settings › Accessibility › Personal Voice</b> and tap <b>Create a Personal Voice</b>. It takes about 15 minutes of reading aloud, then the iPhone prepares it overnight while charging. Come back here afterwards and tap the button again.', [{ label: 'OK', primary: true }]);
  }
  if (s === 'denied') return ask('Personal Voice is turned off', 'To allow it, open <b>Settings › Accessibility › Personal Voice</b> and turn on <b>Allow Apps to Request to Use</b>, then open <b>Settings › Audiobook Studio</b> and allow Personal Voice.', [{ label: 'OK', primary: true }]);
  ask('Not available', 'Personal Voice needs an iPhone with iOS 17 or later, in a supported language.', [{ label: 'OK', primary: true }]);
}

function renderCast(main) {
  const p = S.project;
  if (Engine.kindFor(p.engine) === 'apple' && !Engine.appleVoices.length) Engine.loadApple().then(() => { if (S.tab === 'cast') render(); }).catch(() => {});
  main.innerHTML = `<div class="wrap">
    <div class="card"><h2>Voices</h2>
      <p class="small muted">Each character has a voice and speed. In the script, start a line with the character's name and a colon. The first entry reads any untagged text.</p>
      ${p.cast.map((c, i) => `<div class="cast-item" style="--c:${c.color}" data-c="${c.id}">
        <div class="full"><label class="f" style="margin-top:0">Name ${i === 0 ? '<span class="pill">reads untagged text</span>' : ''}${c.lang ? ` <span class="pill">${esc(Langs.name(c.lang))}</span>` : ''}</label><input type="text" data-k="name" value="${esc(c.name)}"></div>
        <div><label class="f">Voice</label><select data-k="voice">${voiceOptionsFor(p.engine, c)}</select></div>
        <div><label class="f">Speed <span class="rangev">${c.speed.toFixed(2)}×</span></label><input type="range" min="0.6" max="1.5" step="0.05" value="${c.speed}" data-k="speed"></div>
        <div class="full btns" style="margin-top:4px"><button class="btn sm" data-x="hear">Hear sample</button>${i > 0 ? '<button class="btn sm d" data-x="del">Remove</button>' : ''}</div>
      </div>`).join('')}
      <div class="btns full"><button class="btn" data-x="add">+ Add character</button></div>
    </div>
    ${AI.onIPhone() ? `<div class="card"><h2>Your Personal Voice</h2>
      <p class="small muted">If you've made a Personal Voice on this iPhone, it can read your book in your own voice. Audiobook Studio needs your permission to use it.</p>
      <div class="btns full"><button class="btn ai" data-x="pv">${ICON.sparkle} ${Engine.appleVoices.some(v => v.q === 'personal') ? 'Refresh Personal Voice' : 'Use my Personal Voice'}</button></div>
    </div>` : ''}
  </div>`;
  main.oninput = e => {
    const it = e.target.closest('[data-c]'); if (!it || e.target.dataset.k !== 'speed') return;
    it.querySelector('.rangev').textContent = Number(e.target.value).toFixed(2) + '×';
  };
  main.onchange = e => {
    const it = e.target.closest('[data-c]'); if (!it) return;
    const c = p.cast.find(x => x.id === it.dataset.c), k = e.target.dataset.k;
    mutate(() => {
      if (k === 'name') { c.name = e.target.value.trim() || c.name; for (const ch of p.chapters) for (const t of ch.tracks) if (t.castId === c.id) t.name = c.name; }
      if (k === 'voice' || k === 'speed') {
        if (k === 'speed') c.speed = Number(e.target.value);
        else if (Engine.kindFor(p.engine) === 'apple') c.appleVoice = e.target.value;
        else c.voice = e.target.value;
        const n = markStale(c.id);
        if (n) toast(`${n} ${c.name} clip${n === 1 ? '' : 's'} will be regenerated next time you generate.`);
      }
    }, { render: k !== 'name' });
  };
  main.onclick = async e => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    const it = e.target.closest('[data-c]'), c = it && p.cast.find(x => x.id === it.dataset.c);
    if (b.dataset.x === 'pv') { usePersonalVoice(); return; }
    if (b.dataset.x === 'add') { const n = await promptText('Character name', ''); if (n && n.trim()) mutate(() => addCast(n.trim())); }
    if (b.dataset.x === 'del') {
      const used = p.chapters.some(ch => ch.clips.some(k => k.castId === c.id));
      if (await ask('Remove ' + c.name + '?', used ? 'Their clips will be read by ' + esc(p.cast[0].name) + ' instead (and regenerated).' : 'This character isn’t used yet.', [{ label: 'Cancel', value: false }, { label: 'Remove', value: true, danger: true }]))
        mutate(() => {
          p.cast = p.cast.filter(x => x !== c);
          for (const ch of p.chapters) {
            const nt = voiceTrackFor(ch, p.cast[0].id);
            for (const k of ch.clips) if (k.castId === c.id) { k.castId = p.cast[0].id; k.trackId = nt.id; if (!k.cut) k.status = 'stale'; }
            ch.tracks = ch.tracks.filter(t => t.castId !== c.id);
          }
        });
    }
    if (b.dataset.x === 'hear') {
      b.disabled = true; const old = b.textContent; b.textContent = 'Loading…';
      try {
        const sample = `Hello, I'm ${c.name}. This is how I sound reading your book.`;
        await Engine.ensure(p.engine, (f, m) => { b.textContent = Math.round(f * 100) + '%'; });
        b.textContent = 'Speaking…';
        const r = await Engine.synth(p.engine, sample, Engine.voiceFor(p.engine, c), c.speed, f => { b.textContent = Math.round(f * 100) + '%'; });
        await Player.playRaw([r.data], r.sr);
      } catch (err) { ask('Voice engine problem', esc(err.message || err), [{ label: 'OK', primary: true }]); }
      b.disabled = false; b.textContent = old;
    }
  };
}

/* ---------- whole book: build every chapter's timeline, then generate everything ---------- */
async function buildWholeBook() {
  const p = S.project;
  const withText = p.chapters.filter(c => (c.script || '').trim());
  if (!withText.length) return toast('None of the chapters has any text yet.');
  const handMoved = withText.filter(c => c.clips.some(k => k.seq == null && k.kind === 'tts') || (!c.autoFlow && c.clips.some(k => k.seq != null)));
  if (handMoved.length && !await ask('Rebuild every chapter?', `Script clips in ${handMoved.length} chapter${handMoved.length === 1 ? '' : 's'} that you arranged by hand will go back into reading order. Music and imported audio stay where they are. Audio for unchanged lines is kept.`, [{ label: 'Cancel', value: false }, { label: 'Rebuild all', value: true, primary: true }])) return;
  let lines = 0;
  mutate(() => { for (const c of withText) { lines += buildTimeline(c); reflow(c); } }, { render: false });
  const all = p.chapters.flatMap(c => c.clips);
  const need = all.filter(c => c.kind === 'tts' && !c.cut && c.status !== 'ready').length;
  const skipped = p.chapters.length - withText.length;
  toast(`Built ${withText.length} chapter${withText.length === 1 ? '' : 's'} · ${lines} clips${skipped ? ` · ${skipped} empty chapter${skipped === 1 ? '' : 's'} skipped` : ''}`);
  if (need && await ask('Generate the whole book?', `${need} clip${need === 1 ? '' : 's'} across ${withText.length} chapter${withText.length === 1 ? '' : 's'} need speech, ${etaText(estimateSecs(all.filter(pendingClip), clipKind))}. You can stop at any time and carry on later; finished clips are kept.`, [{ label: 'Later', value: false }, { label: 'Generate all', value: true, primary: true }]))
    await generate(all, 'Generating the whole book');
  render();
}

/* ---------- select several chapters and delete them ---------- */
function chapterPicker() {
  const p = S.project;
  const picked = new Set();
  const el = openModal(`<h2>Delete chapters</h2>
    <p class="small muted">Tick the chapters you don't need. You can undo this in the Studio.</p>
    <div class="chlist">${p.chapters.map((c, i) => {
      const n = c.clips.length, len = Mixer.chapterLength(c), words = (c.script || '').trim() ? (c.script.trim().split(/\s+/).length) : 0;
      return `<label class="chrow"><input type="checkbox" data-ci="${c.id}"><span class="grow"><b>${i + 1}. ${esc(c.title)}</b><span class="small muted">${words ? `${words.toLocaleString()} words` : 'no text'}${n ? ` · ${n} clips · ${fmtLong(len)}` : ''}</span></span></label>`;
    }).join('')}</div>
    <div class="btns full"><button class="btn sm" data-cm="all">Select all</button><button class="btn sm" data-cm="none">Select none</button></div>
    <div class="btns full"><button class="btn" data-cm="cancel">Cancel</button><button class="btn d" data-cm="del" disabled>Delete</button></div>`);
  const sync = () => {
    el.querySelectorAll('[data-ci]').forEach(x => { x.checked = picked.has(x.dataset.ci); });
    const d = $('[data-cm=del]', el), n = picked.size;
    d.disabled = !n || n === p.chapters.length;
    d.textContent = n === p.chapters.length ? 'Keep at least one' : n ? `Delete ${n} chapter${n === 1 ? '' : 's'}` : 'Delete';
  };
  el.onchange = e => { const x = e.target.closest('[data-ci]'); if (!x) return; if (x.checked) picked.add(x.dataset.ci); else picked.delete(x.dataset.ci); sync(); };
  el.onclick = e => {
    const b = e.target.closest('[data-cm]'); if (!b) return;
    if (b.dataset.cm === 'cancel') return closeModal();
    if (b.dataset.cm === 'all') { p.chapters.forEach(c => picked.add(c.id)); return sync(); }
    if (b.dataset.cm === 'none') { picked.clear(); return sync(); }
    if (b.dataset.cm === 'del' && picked.size && picked.size < p.chapters.length) {
      const n = picked.size;
      closeModal();
      Player.stop();
      mutate(() => {
        const keep = p.chapters.filter(c => !picked.has(c.id));
        if (picked.has(S.chapterId)) { const i = p.chapters.findIndex(c => c.id === S.chapterId); S.chapterId = (p.chapters.slice(i).find(c => !picked.has(c.id)) || keep[keep.length - 1]).id; S.sel = null; }
        p.chapters = keep;
      });
      toast(`Deleted ${n} chapter${n === 1 ? '' : 's'}. Use Undo in the Studio to bring ${n === 1 ? 'it' : 'them'} back.`);
    }
  };
  sync();
}

/* ---------- Apple Intelligence: chapter titles ---------- */
async function suggestTitles(chs) {
  const textOf = c => (c.script || '').trim() || c.clips.filter(k => k.kind === 'tts').map(k => k.text).join('\n\n');
  chs = chs.filter(c => textOf(c));
  if (!chs.length) return toast('Add some text to the chapter first.');
  Progress.open(chs.length > 1 ? 'Suggesting chapter titles' : 'Suggesting a title');
  const out = [];
  try {
    for (let i = 0; i < chs.length; i++) {
      if (Progress.cancelled) throw new Error('Cancelled');
      Progress.set(i / chs.length, `Reading \u201c${chs[i].title}\u201d\u2026`);
      out.push([chs[i], await AI.suggest('chapterTitle', textOf(chs[i]))]);
    }
  } catch (e) {
    Progress.close();
    if (e.message !== 'Cancelled') ask('Apple Intelligence', esc(e.message || e), [{ label: 'OK', primary: true }]);
    if (!out.length) return;
  }
  Progress.close();
  if (out.length === 1) {
    const [c, s] = out[0];
    const t = await promptText('Rename chapter', s || c.title, { hint: 'Suggested by Apple Intelligence \u2014 change it if you like.' });
    if (t) mutate(() => { c.title = t; });
    return;
  }
  const el = openModal(`<h2>Suggested titles</h2><p class="small muted">Edit any title, untick ones to keep as they are.</p>
    <div class="chlist">${out.map(([c, s], i) => `<div class="chrow"><input type="checkbox" data-ti="${i}" checked style="accent-color:var(--accent)"><span class="grow"><span class="small muted">${esc(c.title)}</span><input type="text" data-tt="${i}" value="${esc(s)}" style="margin-top:4px"></span></div>`).join('')}</div>
    <div class="btns full"><button class="btn" data-ta="0">Cancel</button><button class="btn p" data-ta="1">Rename</button></div>`);
  el.onclick = e => {
    const b = e.target.closest('[data-ta]'); if (!b) return;
    const picks = out.map((x, i) => [x[0], el.querySelector(`[data-tt="${i}"]`).value.trim(), el.querySelector(`[data-ti="${i}"]`).checked]);
    closeModal();
    if (b.dataset.ta !== '1') return;
    let n = 0;
    mutate(() => { for (const [c, t, on] of picks) if (on && t) { c.title = t; n++; } });
    toast(`Renamed ${n} chapter${n === 1 ? '' : 's'}.`);
  };
}
