/* ===== Voice engines =====
 * native : Capacitor plugin "KokoroTTS" (sherpa-onnx, Phase 2). Contract:
 *          load() -> { sampleRate, voices: string[] }
 *          synthesize({ text, voice, speed }) -> { sampleRate, pcm16: base64 Int16 little-endian mono }
 * web    : kokoro-js in the web view (works today in Safari / Apps Script; slower)
 * mock   : test tones, for development without a model
 */
const VOICES = [
  ['bm_george', 'George', 'British male'], ['bm_lewis', 'Lewis', 'British male'], ['bm_daniel', 'Daniel', 'British male'], ['bm_fable', 'Fable', 'British male'],
  ['bf_emma', 'Emma', 'British female'], ['bf_isabella', 'Isabella', 'British female'], ['bf_alice', 'Alice', 'British female'], ['bf_lily', 'Lily', 'British female'],
  ['am_michael', 'Michael', 'American male'], ['am_adam', 'Adam', 'American male'], ['am_fenrir', 'Fenrir', 'American male'], ['am_puck', 'Puck', 'American male'],
  ['am_echo', 'Echo', 'American male'], ['am_eric', 'Eric', 'American male'], ['am_liam', 'Liam', 'American male'], ['am_onyx', 'Onyx', 'American male'],
  ['af_heart', 'Heart', 'American female'], ['af_bella', 'Bella', 'American female'], ['af_nicole', 'Nicole', 'American female'], ['af_sarah', 'Sarah', 'American female'],
  ['af_sky', 'Sky', 'American female'], ['af_nova', 'Nova', 'American female'], ['af_river', 'River', 'American female'], ['af_kore', 'Kore', 'American female'],
  ['af_alloy', 'Alloy', 'American female'], ['af_aoede', 'Aoede', 'American female'], ['af_jessica', 'Jessica', 'American female'],
];
const voiceName = id => (VOICES.find(v => v[0] === id) || [id, id])[1];

function chunkText(text, maxLen = 280) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?;:]+[.!?;:]+["'’”)\]]*\s*|[^.!?;:]+$/g) || [clean];
  const out = []; let buf = '';
  const push = s => { s = s.trim(); if (s) out.push(s); };
  for (let s of sentences) {
    s = s.trim(); if (!s) continue;
    if (s.length > maxLen) {
      push(buf); buf = '';
      let w = '';
      for (const word of s.split(' ')) { if ((w + ' ' + word).length > maxLen) { push(w); w = word; } else w = (w + ' ' + word).trim(); }
      push(w);
    } else if ((buf + ' ' + s).trim().length > maxLen) { push(buf); buf = s; }
    else buf = (buf + ' ' + s).trim();
  }
  push(buf);
  return out;
}

const SYS_VOICES = window.WindowsTTS ? 'Windows' : 'Apple';
const Engine = (() => {
  let kind = null, impl = null;
  const loading = {}, ready = {};
  const isKokoro = v => /^[ab][fm]_[a-z]+$/.test(String(v || ''));
  const forced = new URLSearchParams(location.search).get('engine');
  const nativePlugin = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.KokoroTTS;
  // the device's own voices: Apple's in the iPhone app, Windows' in the PC app (same plugin shape)
  const applePlugin = () => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppleTTS) || window.WindowsTTS;
  let appleList = null;

  // auto = Apple voices when the iPhone app has them, else Kokoro (native, then in-app)
  function pick(pref) {
    if (forced) return forced;
    if (pref === 'apple' && !applePlugin()) pref = 'auto';
    if (pref === 'native' && !nativePlugin()) pref = 'auto';
    if (pref && pref !== 'auto') return pref;
    return applePlugin() ? 'apple' : nativePlugin() ? 'native' : 'web';
  }
  function pcm16(r) {
    const bin = atob(r.pcm16), n = bin.length >> 1, f = new Float32Array(n);
    for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; f[i] = v / 32768; }
    return { sr: r.sampleRate, data: f };
  }
  let appleTried = false;
  async function loadApple() {
    if (appleList) return appleList;
    appleTried = true;
    let r;
    try { r = await applePlugin().voices(); } catch (e) { appleList = []; throw e; }
    appleList = (r.voices || []).map(v => ({ id: v.id, name: v.name, lang: v.language || '', q: v.quality || 'default', gender: v.gender || 'unknown' }));
    return appleList;
  }
  const QRANK = { premium: 3, enhanced: 2, default: 1 };
  function bestApple(lang) {
    const L = (appleList || []).filter(v => v.lang.toLowerCase().startsWith(lang.toLowerCase()) && !/eloquence|novelty/i.test(v.id));
    L.sort((a, b) => (QRANK[b.q] || 0) - (QRANK[a.q] || 0));
    return L[0];
  }

  const engines = {
    apple: {
      get label() { return SYS_VOICES + ' voices'; },
      async load() { await loadApple(); return {}; },
      async synth(text, voice, speed) { return pcm16(await applePlugin().synthesize({ text, voice, rate: speed })); }
    },
    native: {
      label: 'On-device (native)',
      async load() { const r = await nativePlugin().load(); return r; },
      async synth(text, voice, speed) {
        return pcm16(await nativePlugin().synthesize({ text, voice, speed }));
      }
    },
    web: {
      label: 'In-app (web)',
      tts: null,
      async load(onProgress) {
        const { KokoroTTS } = await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js');
        const files = {};
        this.tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
          dtype: 'q8', device: 'wasm',
          progress_callback: p => {
            if (p.status === 'progress' && p.total) {
              files[p.file] = [p.loaded, p.total];
              let l = 0, t = 0; for (const [a, b] of Object.values(files)) { l += a; t += b; }
              onProgress && onProgress(l / t, `Downloading voice model ${(l / 1048576).toFixed(0)} / ${(t / 1048576).toFixed(0)} MB`);
            }
          }
        });
        return { sampleRate: 24000 };
      },
      async synth(text, voice, speed) {
        const parts = []; let n = 0;
        for (const c of chunkText(text)) {
          const a = await this.tts.generate(c, { voice, speed });
          parts.push(a.audio); n += a.audio.length;
          const gap = new Float32Array(Math.round(0.12 * 24000)); parts.push(gap); n += gap.length;
        }
        const f = new Float32Array(n); let o = 0; for (const p of parts) { f.set(p, o); o += p.length; }
        return { sr: 24000, data: f };
      }
    },
    clone: {
      label: 'Cloned voices',
      async load() { return {}; },
      async synth(text, voice, speed, onProgress, opts) { return VoiceClone.speak(VoiceClone.idOf(voice), text, onProgress, opts && opts.language); }
    },
    mock: {
      label: 'Test tones',
      async load() { return { sampleRate: 24000 }; },
      async synth(text, voice, speed) {
        const sr = 24000, words = text.split(/\s+/).filter(Boolean);
        const base = 110 + (voice.charCodeAt(3) % 12) * 15 + (voice[1] === 'f' ? 90 : 0);
        const parts = [];
        for (const w of words) {
          const len = Math.round(sr * (0.09 + w.length * 0.035) / speed), f = new Float32Array(len + Math.round(sr * 0.06 / speed));
          for (let i = 0; i < len; i++) f[i] = 0.3 * Math.sin(2 * Math.PI * (base + 20 * Math.sin(i / 900)) * i / sr) * Math.sin(Math.PI * i / len);
          parts.push(f);
        }
        let n = 0; parts.forEach(p => n += p.length);
        const out = new Float32Array(Math.max(n, 1)); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; });
        await new Promise(r => setTimeout(r, 20));
        return { sr, data: out };
      }
    }
  };

  return {
    get kind() { return kind; },
    label(k) { return (engines[k || kind] || {}).label || ''; },
    available() { return { apple: !!applePlugin(), native: !!nativePlugin(), web: true, mock: true }; },
    kindFor: pick,
    loadApple,
    async reloadApple() { appleList = null; return loadApple(); },
    get appleVoices() { return appleList || []; },
    // the best device voice for a language code ('cy', 'fr'…), if there is one
    bestFor(lang) { const v = bestApple(lang === 'en' ? 'en-GB' : lang) || bestApple(lang); return v ? v.id : null; },
    get appleVoicesLoaded() { return !!appleList; },
    // the voice id to use for a cast member / quick speech settings under a given engine.
    // With the device's voices, the list also offers Kokoro voices, so one book can mix both.
    voiceFor(pref, ent) {
      if (pick(pref) !== 'apple') return ent.voice;
      const a = ent.appleVoice;
      if (a && (isKokoro(a) || VoiceClone.isClone(a) || (appleList || []).some(v => v.id === a))) return a;
      const b = bestApple('en-GB') || bestApple('en'); return b ? b.id : '';
    },
    // which engine actually speaks a given voice
    kindOfVoice(pref, voice) {
      const k = pick(pref);
      if (VoiceClone.isClone(voice)) return 'clone';
      if (k === 'apple' && isKokoro(voice)) return nativePlugin() ? 'native' : 'web';
      return k;
    },
    voiceLabel(pref, ent) {
      const id = this.voiceFor(pref, ent);
      if (pick(pref) !== 'apple') return voiceName(id);
      if (isKokoro(id)) return voiceName(id) + ' (Kokoro)';
      if (VoiceClone.isClone(id)) { const c = VoiceClone.byId(VoiceClone.idOf(id)); return c ? VoiceClone.display(c) : VoiceClone.idOf(id); }
      const v = (appleList || []).find(x => x.id === id);
      return v ? v.name : SYS_VOICES + ' voice';
    },
    async ensure(pref, onProgress, forceKind) {
      const k = forceKind || pick(pref);
      if (ready[k]) { kind = k; impl = engines[k]; return impl; }
      if (loading[k]) return loading[k];
      const e = engines[k] || engines.web;
      loading[k] = (async () => { await e.load(onProgress); ready[k] = true; kind = k; impl = e; delete loading[k]; return e; })();
      try { return await loading[k]; } catch (err) { delete loading[k]; throw err; }
    },
    get kindNow() { return kind; },
    isReady(k) { return !!ready[k]; },
    // opts.language: the language this text is in (cloned voices speak it; other voices have their own)
    async synth(pref, text, voice, speed, onProgress, opts) {
      const e = await this.ensure(pref, onProgress, this.kindOfVoice(pref, voice));
      return e.synth(text, voice, speed, onProgress, opts || {});
    }
  };
})();

/* Voice picker options for whichever engine is in use */
const LANG_NAMES = (() => { try { return new Intl.DisplayNames(['en-GB'], { type: 'language' }); } catch { return null; } })();
const REGION_NAMES = (() => { try { return new Intl.DisplayNames(['en-GB'], { type: 'region' }); } catch { return null; } })();
function langLabel(code) {
  const [l, r] = String(code).split('-');
  const ln = LANG_NAMES ? LANG_NAMES.of(l) : l;
  const rn = r && REGION_NAMES ? REGION_NAMES.of(r.toUpperCase()) : r;
  return rn ? `${ln} (${rn})` : ln;
}
function voiceOptionsFor(pref, ent) {
  if (Engine.kindFor(pref) !== 'apple') return voiceOptions(ent.voice);
  const sel = Engine.voiceFor(pref, ent), list = Engine.appleVoices;
  const sys = !list.length
    ? (Engine.appleVoicesLoaded ? `<option value="">${SYS_VOICES} default voice</option>` : `<option value="">Loading ${SYS_VOICES} voices…</option>`)
    : (() => {
      const groups = new Map();
      const order = l => /^en-GB/i.test(l) ? 0 : /^en-/i.test(l) ? 1 : /^cy/i.test(l) ? 2 : 3;
      const showQ = SYS_VOICES === 'Apple';
      [...list].sort((a, b) => (a.q === 'personal' ? -1 : order(a.lang)) - (b.q === 'personal' ? -1 : order(b.lang)) || a.lang.localeCompare(b.lang) || (({ premium: 0, enhanced: 1 })[a.q] ?? 2) - (({ premium: 0, enhanced: 1 })[b.q] ?? 2) || a.name.localeCompare(b.name))
        .filter(v => !/eloquence|speech\.synthesis\.|novelty/i.test(v.id))
        .forEach(v => { const g = v.q === 'personal' ? 'Your Personal Voice' : `${SYS_VOICES} — ${langLabel(v.lang)}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(`<option value="${esc(v.id)}" ${v.id === sel ? 'selected' : ''}>${esc(v.name)}${showQ && v.q === 'premium' ? ' (Premium)' : showQ && v.q === 'enhanced' ? ' (Enhanced)' : ''}</option>`); });
      return [...groups].map(([g, o]) => `<optgroup label="${esc(g)}">${o.join('')}</optgroup>`).join('');
    })();
  const kgroups = {};
  for (const [id, n, g] of VOICES) (kgroups[g] = kgroups[g] || []).push(`<option value="${id}" ${id === sel ? 'selected' : ''}>${n} (Kokoro)</option>`);
  const kok = Object.entries(kgroups).map(([g, o]) => `<optgroup label="Kokoro — ${g} · natural, slower">${o.join('')}</optgroup>`).join('');
  // your own cloned voices come first
  let mine = VoiceClone.optionsHtml(sel);
  if (VoiceClone.isClone(sel) && !mine.includes(`value="${esc(sel)}"`)) mine = `<optgroup label="My cloned voices"><option value="${esc(sel)}" selected>${esc(VoiceClone.idOf(sel))}</option></optgroup>` + mine;
  return mine + sys + kok;
}
