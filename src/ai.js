/* ===== Apple on-device AI (iPhone app). Every feature hides itself where it isn't available. ===== */
const AI = (() => {
  const P = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppleAI;
  const st = { llm: false, vision: false, speech: false, images: false, llmReason: '' };
  let loaded = false;
  async function load() {
    if (P()) { try { Object.assign(st, await P().status()); } catch (e) { console.warn('AppleAI', e); } }
    loaded = true;
    return st;
  }
  const has = k => !!st[k];
  const onIPhone = () => !!P();
  function reason() {
    const r = st.llmReason || '';
    if (/deviceNotEligible/i.test(r)) return 'needs an iPhone 15 Pro or newer';
    if (/NotEnabled/i.test(r)) return 'turn on Apple Intelligence in Settings › Apple Intelligence & Siri';
    if (/NotReady/i.test(r)) return 'Apple Intelligence is still downloading — try again later';
    if (/iOS 26/i.test(r)) return 'needs iOS 26 or later';
    return 'not available on this iPhone';
  }
  const exact = {
    get on() { try { return has('speech') && localStorage.getItem('abs_exact') === '1'; } catch { return false; } },
    set(v) { try { localStorage.setItem('abs_exact', v ? '1' : '0'); } catch {} }
  };

  /* ---------- text helpers ---------- */
  const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
  // split long text at paragraph breaks into pieces the on-device model can read in one go
  function chunks(text, max) {
    const paras = text.split(/\n\s*\n+/), out = []; let cur = '';
    for (const p of paras) {
      if (cur && (cur + '\n\n' + p).length > max) { out.push(cur); cur = ''; }
      if (p.length > max) { for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max)); continue; }
      cur = cur ? cur + '\n\n' + p : p;
    }
    if (cur) out.push(cur);
    return out;
  }

  /* ---------- who says each line ---------- */
  function findQuotes(par, style) {
    const out = []; let m;
    if (style === 'single') {
      const re = /(^|[\s(\[—–-])‘([\s\S]{1,1500}?)’(?=[\s.,;:!?)\]—–-]|$)/g;
      while ((m = re.exec(par))) { const s = m.index + m[1].length; out.push({ start: s, end: s + m[0].length - m[1].length, text: par.slice(s, s + m[0].length - m[1].length) }); }
    } else {
      const re = /“[^”]{1,1500}”|"[^"\n]{1,1500}"/g;
      while ((m = re.exec(par))) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
    }
    return out;
  }
  const isNarr = s => !s || /^(the )?(narrator|unknown|none|unclear|n\/a)$/i.test(String(s).trim());
  const cleanName = s => String(s || '').replace(/^["'‘“]+|["'’”.,;:!?]+$/g, '').trim();

  async function tagText(text, castNames, narrator, onProgress) {
    const style = (text.match(/‘/g) || []).length > (text.match(/[“"]/g) || []).length ? 'single' : 'double';
    const byLower = new Map(castNames.map(n => [n.toLowerCase(), n]));
    const paras = text.replace(/\r/g, '').split(/\n\s*\n+/);
    let qid = 0;
    const items = paras.map(p => {
      const tagged = p.split('\n').some(l => { const m = SPEAKER_RE.exec(l.trim()); return m && byLower.has(m[1].trim().toLowerCase()); });
      if (tagged || !p.trim()) return { keep: true, text: p };
      return { text: p, quotes: findQuotes(p, style).map(q => Object.assign(q, { id: ++qid })) };
    });
    if (!qid) return { script: text, quotes: 0, assigned: 0, counts: new Map() };
    // send paragraphs in batches, each quote labelled [Qn]
    const batches = []; let cur = [], len = 0;
    for (const it of items) {
      if (it.keep || !it.quotes) { if (cur.length) { cur.push(it); len += it.text.length; } continue; }
      if (len + it.text.length > 2600 && cur.some(x => x.quotes && x.quotes.length)) { batches.push(cur); cur = []; len = 0; }
      cur.push(it); len += it.text.length;
    }
    if (cur.length) batches.push(cur);
    const speaker = new Map(), found = new Map(byLower);
    for (let b = 0; b < batches.length; b++) {
      if (Progress.cancelled) throw new Error('Cancelled');
      onProgress && onProgress(b / batches.length);
      const passage = batches[b].map(it => {
        if (!it.quotes || !it.quotes.length) return it.text;
        let s = '', pos = 0;
        for (const q of it.quotes) { s += it.text.slice(pos, q.start) + `[Q${q.id}]` + q.text; pos = q.end; }
        return s + it.text.slice(pos);
      }).join('\n\n');
      if (!batches[b].some(it => it.quotes && it.quotes.length)) continue;
      const r = await P().attributeQuotes({ passage, characters: [...found.values()].filter(n => n !== narrator) });
      for (const q of r.quotes || []) {
        const n = cleanName(q.speaker);
        if (isNarr(n) || n.toLowerCase() === narrator.toLowerCase()) continue;
        const key = n.toLowerCase();
        if (!found.has(key)) found.set(key, n);
        speaker.set(+q.id, found.get(key));
      }
    }
    onProgress && onProgress(1);
    // rebuild the script: narration lines for the narrator, quotes for whoever speaks them
    const counts = new Map(); let assigned = 0;
    const lines = items.map(it => {
      if (it.keep || !it.quotes || !it.quotes.length) return it.text;
      const segs = []; let pos = 0;
      const push = (who, t) => { const last = segs[segs.length - 1]; if (last && last.who === who) last.text += ' ' + t; else segs.push({ who, text: t }); };
      for (const q of it.quotes) {
        const before = it.text.slice(pos, q.start).replace(/^[\s,;:—–-]+/, '').trim();
        if (/[\p{L}\p{N}]/u.test(before)) push(narrator, before);
        const who = speaker.get(q.id) || narrator;
        if (who !== narrator) { assigned++; counts.set(who, (counts.get(who) || 0) + 1); }
        push(who, q.text.trim());
        pos = q.end;
      }
      const after = it.text.slice(pos).replace(/^[\s,;:—–-]+/, '').trim();
      if (/[\p{L}\p{N}]/u.test(after)) push(narrator, after);
      if (!segs.some(s => s.who !== narrator)) return it.text;   // nobody but the narrator: leave the paragraph alone
      return segs.map(s => `${s.who}: ${s.text.replace(/\s*\n\s*/g, ' ')}`).join('\n');
    });
    return { script: lines.join('\n\n'), quotes: qid, assigned, counts };
  }

  async function findSpeakers() {
    const p = S.project, ch = chapter();
    const scope = p.chapters.filter(c => (c.script || '').trim()).length > 1
      ? await ask('Find who speaks', 'Apple Intelligence reads the dialogue and works out which character says each line, then gives each character their own voice.', [{ label: 'This chapter', value: 'one', primary: true }, { label: 'Whole book', value: 'all' }, { label: 'Cancel', value: null }])
      : 'one';
    if (!scope) return;
    const chs = scope === 'all' ? p.chapters.filter(c => (c.script || '').trim()) : [ch];
    if (!chs.some(c => (c.script || '').trim())) return toast('Add some text to the script first.');
    const narrator = p.cast[0].name;
    let names = p.cast.map(c => c.name);
    const results = [], total = new Map(); let quotes = 0, assigned = 0;
    Progress.open('Finding who speaks');
    try {
      for (let i = 0; i < chs.length; i++) {
        const c = chs[i];
        const r = await tagText(c.script, names, narrator, f => Progress.set((i + f) / chs.length, `Reading “${c.title}”${chs.length > 1 ? ` (${i + 1} of ${chs.length})` : ''}…`));
        results.push([c, r]); quotes += r.quotes; assigned += r.assigned;
        for (const [n, k] of r.counts) { total.set(n, (total.get(n) || 0) + k); if (!names.some(x => x.toLowerCase() === n.toLowerCase())) names.push(n); }
      }
      if (!quotes) { Progress.close(); return toast('No dialogue in quotation marks was found.'); }
      const fresh = [...total.keys()].filter(n => !p.cast.some(c => c.name.toLowerCase() === n.toLowerCase()));
      let genders = new Map();
      if (fresh.length) {
        Progress.set(1, 'Choosing voices…');
        const sample = chs.map(c => c.script).join('\n\n');
        const at = Math.max(0, sample.indexOf(fresh[0]) - 300);
        try { const g = await P().characterGenders({ names: fresh, passage: sample.slice(at, at + 2600) }); for (const x of g.characters || []) genders.set(cleanName(x.name).toLowerCase(), String(x.gender || '').toLowerCase()); } catch {}
      }
      Progress.close();
      const list = [...total].sort((a, b) => b[1] - a[1]);
      const el = openModal(`<h2>Characters found</h2>
        <p class="small muted">${assigned} of ${quotes} lines of dialogue have a speaker. The rest stay with the ${esc(narrator)}. Check the script afterwards — you can change any line by editing the name before the colon.</p>
        <div class="chlist">${list.map(([n, k]) => { const isNew = fresh.includes(n), g = genders.get(n.toLowerCase()); return `<div class="chrow"><span class="grow"><b>${esc(n)}</b><span class="small muted">${k} line${k === 1 ? '' : 's'}${isNew ? ` · new character${g === 'male' || g === 'female' ? ` (${g})` : ''}` : ''}</span></span></div>`; }).join('')}</div>
        <div class="btns full"><button class="btn" data-fs="0">Cancel</button><button class="btn p" data-fs="1">Give them voices</button></div>`);
      el.onclick = e => {
        const b = e.target.closest('[data-fs]'); if (!b) return;
        closeModal();
        if (b.dataset.fs !== '1') return;
        mutate(() => {
          for (const n of fresh) addCast(n, genders.get(n.toLowerCase()));
          for (const [c, r] of results) c.script = r.script;
        });
        toast(`Script updated with ${list.length} character${list.length === 1 ? '' : 's'}. Tap ${scope === 'all' ? 'Build whole book' : 'Build timeline'} next.`);
      };
    } catch (e) {
      Progress.close();
      if (e.message !== 'Cancelled') ask('Apple Intelligence', esc(e.message || e), [{ label: 'OK', primary: true }]); else toast('Stopped.');
    }
  }

  /* ---------- pronunciation fixes ---------- */
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRe = o => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(o)}(?![\\p{L}\\p{N}])`, 'gu');
  async function fixPronunciation(text, onApply, onNone) {
    const none = () => { if (onNone) onNone(); };
    if (!text.trim()) { toast('There’s no text to check.'); return none(); }
    const parts = chunks(text, 2200), fixes = new Map();
    Progress.open('Checking pronunciation');
    try {
      for (let i = 0; i < parts.length; i++) {
        if (Progress.cancelled) throw new Error('Cancelled');
        Progress.set(i / parts.length, `Reading part ${i + 1} of ${parts.length}…`);
        const r = await P().speechFixes({ text: parts[i] });
        for (const f of r.fixes || []) {
          const o = String(f.original || '').trim(), s = String(f.spoken || '').trim();
          if (!o || !s || o === s || o.length > 40 || fixes.has(o)) continue;
          const n = (text.match(wordRe(o)) || []).length;
          if (n) fixes.set(o, { s, n });
        }
      }
    } catch (e) {
      Progress.close();
      if (e.message !== 'Cancelled') await ask('Apple Intelligence', esc(e.message || e), [{ label: 'OK', primary: true }]); else toast('Stopped.');
      return none();
    }
    Progress.close();
    if (!fixes.size) { toast('Nothing needs fixing — it should all read well.'); return none(); }
    const list = [...fixes];
    const el = openModal(`<h2>Read these differently?</h2>
      <p class="small muted">Untick any you want to keep as they are.</p>
      <div class="chlist">${list.map(([o, f], i) => `<label class="chrow"><input type="checkbox" data-fx="${i}" checked style="accent-color:var(--accent)"><span class="grow"><b>${esc(o)} → ${esc(f.s)}</b><span class="small muted">${f.n} time${f.n === 1 ? '' : 's'}</span></span></label>`).join('')}</div>
      <div class="btns full"><button class="btn" data-fxa="0">Cancel</button><button class="btn p" data-fxa="1">Apply</button></div>`);
    el.onclick = e => {
      const b = e.target.closest('[data-fxa]'); if (!b) return;
      const picked = [...el.querySelectorAll('[data-fx]')].filter(x => x.checked).map(x => list[+x.dataset.fx]);
      closeModal();
      if (b.dataset.fxa !== '1' || !picked.length) return none();
      let out = text, n = 0;
      for (const [o, f] of picked.sort((a, b) => b[0].length - a[0].length)) out = out.replace(wordRe(o), () => { n++; return f.s; });
      onApply(out, n);
    };
  }

  /* ---------- exact word timing ---------- */
  function pcm16b64(f32) {
    const a = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); a[i] = v < 0 ? v * 32768 : v * 32767; }
    const u = new Uint8Array(a.buffer); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  // line up the recognised words with the script's words, then fill any gaps in proportion to word length
  function align(textWords, rec, dur) {
    const A = textWords.map(norm), B = rec.map(r => norm(r.word));
    const n = A.length, m = B.length, W = m + 1, D = new Uint16Array((n + 1) * W);
    const eq = (x, y) => x && y && (x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      D[i * W + j] = eq(A[i], B[j]) ? D[(i + 1) * W + j + 1] + 1 : Math.max(D[(i + 1) * W + j], D[i * W + j + 1]);
    const t = new Array(n).fill(null);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (eq(A[i], B[j])) { t[i] = [+rec[j].start, +rec[j].start + Math.max(0.05, rec[j].dur != null ? +rec[j].dur : rec[j].end - rec[j].start)]; i++; j++; }
      else if (D[(i + 1) * W + j] >= D[i * W + j + 1]) i++; else j++;
    }
    const weight = i => textWords[i].replace(/[^\p{L}\p{N}]/gu, '').length + 2;
    let i = 0;
    while (i < n) {
      if (t[i]) { i++; continue; }
      let j = i; while (j < n && !t[j]) j++;
      const s0 = i ? t[i - 1][1] : 0, e0 = j < n ? t[j][0] : dur;
      let tot = 0; for (let k = i; k < j; k++) tot += weight(k);
      let at = s0;
      for (let k = i; k < j; k++) { const d = Math.max(0, e0 - s0) * weight(k) / tot; t[k] = [at, at + d]; at += d; }
      i = j;
    }
    return t.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
  }
  async function timeWords(text, f32, sr) {
    const words = String(text).split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const r = await P().wordTimes({ pcm16: pcm16b64(f32), sampleRate: sr, locale: 'en-GB' });
    const rec = (r.words || []).filter(w => w && w.word);
    if (rec.length < Math.max(1, words.length * 0.3)) return null;   // recogniser heard too little to trust
    return align(words, rec, f32.length / sr);
  }

  /* ---------- titles, description, cover ---------- */
  async function suggest(kind, text) {
    const r = await P().suggest({ kind, text: text.slice(0, 7000) });
    return String(r.text || '').replace(/^["'‘“]+|["'’”]+$/g, '').trim();
  }
  async function cover(prompt) {
    const r = await P().createCover({ prompt: prompt.slice(0, 600) });
    return 'data:image/jpeg;base64,' + r.jpeg;
  }

  /* ---------- Live Text page reading -> the scanner's word/line format ---------- */
  async function readImage(canvas, onProgress) {
    onProgress && onProgress(0.2, 'Reading text with Live Text…');
    const image = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
    const r = await P().recognizeText({ image });
    onProgress && onProgress(1, 'Reading text with Live Text…');
    const lines = (r.lines || []).filter(l => l.text && l.text.trim()).map(l => ({
      text: l.text, bbox: l.box, conf: l.conf,
      words: (l.words && l.words.length ? l.words : [{ text: l.text, box: l.box }]).map(w => ({ text: w.text, bbox: w.box, confidence: (l.conf || 0) * 100 }))
    }));
    // group lines into paragraphs from gaps and indents
    const paras = [];
    if (lines.length) {
      const hs = lines.map(l => l.bbox.y1 - l.bbox.y0).sort((a, b) => a - b), mh = hs[hs.length >> 1] || 10;
      const gaps = []; for (let i = 1; i < lines.length; i++) { const g = lines[i].bbox.y0 - lines[i - 1].bbox.y1; if (g > -mh) gaps.push(g); }
      gaps.sort((a, b) => a - b);
      const normal = gaps.length ? gaps[gaps.length >> 1] : 0;
      const xs = lines.map(l => l.bbox.x0).sort((a, b) => a - b), left = xs[Math.floor(xs.length * 0.25)];
      let cur = [];
      lines.forEach((l, i) => {
        if (i) {
          const prev = lines[i - 1], g = l.bbox.y0 - prev.bbox.y1, h = l.bbox.y1 - l.bbox.y0, ph = prev.bbox.y1 - prev.bbox.y0;
          const indent = l.bbox.x0 - left > mh * 0.8 && l.bbox.x0 - left < mh * 8;
          const newCol = g < -mh * 2;
          if (g > normal + mh * 0.6 || indent || newCol || h > mh * 1.25 || ph > mh * 1.25) { paras.push(cur); cur = []; }
        }
        cur.push(l);
      });
      if (cur.length) paras.push(cur);
    }
    const conf = lines.length ? lines.reduce((a, l) => a + (l.conf || 0), 0) / lines.length * 100 : 0;
    return { paragraphs: paras.map(ls => ({ lines: ls })), confidence: conf, rotateRadians: 0, text: lines.map(l => l.text).join('\n') };
  }

  /* ---------- Personal Voice ---------- */
  async function personalVoice() {
    const tts = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppleTTS;
    if (!tts || !tts.personalVoice) return 'unsupported';
    try { return (await tts.personalVoice()).status; } catch { return 'unsupported'; }
  }

  return { load, has, onIPhone, reason, exact, findSpeakers, fixPronunciation, timeWords, suggest, cover, readImage, personalVoice, _align: align, _tag: tagText };
})();
