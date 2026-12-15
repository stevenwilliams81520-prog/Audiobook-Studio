/* ===== Quick speech (home page): text -> one audio file ===== */
const Quick = (() => {
  const store = {
    get() { try { return JSON.parse(localStorage.getItem('abs_quick') || '{}'); } catch { return {}; } },
    set(v) { try { localStorage.setItem('abs_quick', JSON.stringify(v)); } catch {} }
  };
  const st = Object.assign({ text: '', voice: 'bm_george', speed: 1, fmt: 'mp3', bitrate: 96, name: '', engine: 'auto', open: true, follow: true, capMode: '' }, store.get());
  if (!st.capMode) st.capMode = st.follow === false ? 'off' : 'text';
  // older versions had a separate Kokoro-only switch; the voice list now holds both kinds
  if (st.engine === 'web' && Engine.available().apple) { if (!st.appleVoice) st.appleVoice = st.voice; st.engine = 'auto'; }
  let result = null; // { blob, url, name, secs }
  st.langVoices = st.langVoices || {};   // two-language text: the voice for each other language
  const persist = () => store.set({ text: st.text, voice: st.voice, speed: st.speed, fmt: st.fmt, bitrate: st.bitrate, name: st.name, engine: st.engine, appleVoice: st.appleVoice, open: st.open, capMode: st.capMode, langVoices: st.langVoices });
  // languages in the text worth their own voice (only when there are two or more)
  const textLangs = () => { const l = Langs.significant(st.text); return l.length > 1 ? l : []; };
  const voiceOf = code => st.langVoices[code] || suggestVoice(code, st.engine, st);
  function langHtml() {
    const langs = textLangs(); if (!langs.length) return '';
    return langs.slice(1).map(l => `<label class="qrow"><span>${esc(Langs.name(l.code))}</span><select class="gsel" data-qlv="${l.code}">${voiceOptionsFor(st.engine, { appleVoice: voiceOf(l.code), voice: voiceOf(l.code) })}</select></label>`).join('')
      + `<div class="small muted" style="padding:6px 2px 2px">Two languages found: ${esc(Langs.name(langs[0].code))} is read by the voice above${langs.length > 2 ? ', the others' : `, ${esc(Langs.name(langs[1].code))}`} by ${langs.length > 2 ? 'theirs' : 'this one'}.</div>`;
  }
  const QFMT = { mp3: 'MP3', m4a: 'M4A', wav: 'WAV' };

  function html() {
    return `<div class="card" id="quick">
      <h2 style="display:flex;justify-content:space-between;align-items:center;margin:0">Quick speech
        <button class="btn sm" data-q="toggle">${st.open ? 'Hide' : 'Show'}</button></h2>
      <div class="${st.open ? '' : 'hidden'}">
        <p class="small muted" style="margin:6px 0 0">Type or paste text and turn it into one audio file. For books with chapters and several voices, use a project below.</p>
        <div class="btns full" style="margin-top:10px"><button class="btn sm" data-q="scan-cam">${ICON.camera.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px"')} Scan page</button><button class="btn sm" data-q="scan-lib">${ICON.photo.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px"')} Photo</button><button class="btn sm" data-q="pdf">${ICON.pdf.replace('<svg', '<svg width="16" height="16" style="vertical-align:-3px"')} PDF</button><label class="btn sm">Text file<input type="file" accept=".txt,text/plain" id="q-txt" hidden></label>${AI.has('llm') ? `<button class="btn sm ai" data-q="aifix">${ICON.sparkle} Fix pronunciation</button>` : ''}</div>
        <textarea id="q-text" style="margin-top:10px;min-height:150px" placeholder="Type or paste text…">${esc(st.text)}</textarea>
        <div class="small muted" id="q-count" style="text-align:right">${st.text.length.toLocaleString()} characters</div>
        <div class="group">
          <label class="qrow"><span>Voice</span><select id="q-voice" class="gsel">${voiceOptionsFor(st.engine, st)}</select></label>
          <div id="q-langs">${langHtml()}</div>
          <label class="qrow"><span>Speed</span><input type="range" id="q-speed" min="0.6" max="1.5" step="0.05" value="${st.speed}"><span class="gval" id="q-sv">${Number(st.speed).toFixed(2)}×</span></label>
          <label class="qrow"><span>File name</span><input type="text" id="q-name" class="gin" value="${esc(st.name)}" placeholder="speech"></label>
          <label class="qrow"><span>Quality</span><select id="q-br" class="gsel" ${st.fmt === 'wav' ? 'disabled' : ''}>${[64, 96, 128].map(b => `<option value="${b}" ${st.bitrate === b ? 'selected' : ''}>${b} kbps</option>`).join('')}</select></label>
        </div>
        <div class="seg" role="radiogroup" aria-label="Format">${Object.entries(QFMT).map(([k, l]) => `<button type="button" role="radio" aria-checked="${st.fmt === k}" class="${st.fmt === k ? 'on' : ''}" data-qf="${k}">${l}</button>`).join('')}</div>
        <div class="btns full"><button class="btn sm" data-q="hear">Hear voice</button><button class="btn p" data-q="make" style="flex:2">Create audio</button></div>
        <div id="q-result">${resultHtml()}</div>
      </div>
    </div>`;
  }
  function resultHtml() {
    if (!result) return '';
    return `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="small muted"><b style="color:var(--ink)">${esc(result.name)}</b> · ${fmtLong(result.secs)} · ${(result.blob.size / 1024 / 1024).toFixed(2)} MB</div>
      <audio controls playsinline src="${result.url}" id="q-audio" style="width:100%;margin-top:8px"></audio>
      <div class="seg cap-seg" role="radiogroup" aria-label="Show words while playing">${[['off', 'No words'], ['text', 'Text'], ['rsvp', 'Speed reader']].map(([k, l]) => `<button type="button" role="radio" data-qc="${k}" aria-checked="${st.capMode === k}" class="${st.capMode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="captions ${st.capMode === 'text' ? '' : 'hidden'}" id="q-cap" aria-live="off">${Captions.html(result.segs)}</div>
      <div class="rsvp-box ${st.capMode === 'rsvp' ? '' : 'hidden'}" id="q-rsvp">${Captions.rsvpHtml()}</div>
      <div class="btns full"><button class="btn p" data-q="save">Save / Share</button><button class="btn" data-q="toproject">Make into project</button></div>
      <div class="btns full"><button class="btn sm" data-q="srt">Save words (.srt)</button></div>
    </div>`;
  }

  function bind(root) {
    const q = id => $('#' + id, root);
    if (!q('q-text')) return;
    q('q-txt').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (!st.name.trim()) { st.name = f.name.replace(/\.[^.]+$/, ''); persist(); q('q-name').value = st.name; } useText((await f.text()).replace(/\r\n?/g, '\n'), root); };
    let lt = null;
    const refreshLangs = () => { const d = q('q-langs'); if (d) d.innerHTML = langHtml(); };
    q('q-text').oninput = e => { st.text = e.target.value; q('q-count').textContent = st.text.length.toLocaleString() + ' characters'; persist(); clearTimeout(lt); lt = setTimeout(refreshLangs, 700); };
    q('q-langs').onchange = e => { const c = e.target.dataset.qlv; if (c) { st.langVoices[c] = e.target.value; persist(); } };
    q('q-voice').onchange = e => { if (Engine.kindFor(st.engine) === 'apple') st.appleVoice = e.target.value; else st.voice = e.target.value; persist(); };
    if (Engine.kindFor(st.engine) === 'apple' && !Engine.appleVoices.length) Engine.loadApple().catch(() => {}).then(() => { const s = q('q-voice'); if (s) s.innerHTML = voiceOptionsFor(st.engine, st); });
    q('q-speed').oninput = e => { st.speed = Number(e.target.value); q('q-sv').textContent = st.speed.toFixed(2) + '×'; persist(); };
    q('q-name').oninput = e => { st.name = e.target.value; persist(); };
    q('q-br').onchange = e => { st.bitrate = Number(e.target.value); persist(); };
    attachCaptions(root);
  }
  function attachCaptions(root) {
    const a = $('#q-audio', root), box = $('#q-cap', root), rb = $('#q-rsvp', root);
    if (!a || !box) return;
    const list = Captions.flat(result.segs);
    let raf = 0;
    const show = () => {
      if (st.capMode === 'text') Captions.highlight(box, a.currentTime);
      else if (st.capMode === 'rsvp') Captions.rsvp(rb, list, a.currentTime, 0, a.duration || result.secs);
    };
    const loop = () => { show(); if (!a.paused) raf = requestAnimationFrame(loop); };
    a.onplay = () => { cancelAnimationFrame(raf); loop(); };
    a.onseeked = a.ontimeupdate = show;
    box.onclick = e => { const w = e.target.closest('.cw'); if (w) { a.currentTime = +w.dataset.s + 0.001; show(); } };
    rb.onclick = () => { if (a.paused) a.play().catch(() => {}); else a.pause(); };
    show();
  }

  async function onClick(e, root) {
    const f = e.target.closest('[data-qf]');
    if (f) {
      st.fmt = f.dataset.qf; persist();
      root.querySelectorAll('[data-qf]').forEach(x => { const on = x.dataset.qf === st.fmt; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      const br = $('#q-br', root); if (br) br.disabled = st.fmt === 'wav';
      return true;
    }
    const qc = e.target.closest('[data-qc]');
    if (qc) {
      st.capMode = qc.dataset.qc; persist();
      root.querySelectorAll('[data-qc]').forEach(x => { const on = x.dataset.qc === st.capMode; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      $('#q-cap', root).classList.toggle('hidden', st.capMode !== 'text');
      $('#q-rsvp', root).classList.toggle('hidden', st.capMode !== 'rsvp');
      const a = $('#q-audio', root); if (a) a.ontimeupdate && a.ontimeupdate();
      return true;
    }
    const b = e.target.closest('[data-q]'); if (!b) return false;
    switch (b.dataset.q) {
      case 'toggle': st.open = !st.open; persist(); render(); break;
      case 'hear': {
        b.disabled = true; const old = b.textContent;
        try {
          await Engine.ensure(st.engine, f => { b.textContent = Math.round(f * 100) + '%'; });
          b.textContent = 'Speaking…';
          const r = await Engine.synth(st.engine, `Hello, this is ${Engine.voiceLabel(st.engine, st).replace(' (Kokoro)', '')}.`, Engine.voiceFor(st.engine, st), st.speed, f => { b.textContent = Math.round(f * 100) + '%'; });
          await Player.playRaw([r.data], r.sr);
        } catch (err) { ask('Voice engine problem', esc(err.message || err), [{ label: 'OK', primary: true }]); }
        b.disabled = false; b.textContent = old; break;
      }
      case 'make': await make(root); break;
      case 'aifix': AI.fixPronunciation(st.text, (text, n) => { st.text = text; persist(); const ta = $('#q-text', root); if (ta) ta.value = text; toast(`Changed ${n} word${n === 1 ? '' : 's'} so they’re read properly.`); }); break;
      case 'scan-cam': case 'scan-lib':
        Scan.start(b.dataset.q === 'scan-cam', text => useText(text, root));
        break;
      case 'pdf':
        PDFImport.start((text, r, name) => {
          if (!st.name.trim()) { st.name = name; persist(); const n = $('#q-name', root); if (n) n.value = name; }
          if (r.scanned) toast(`${r.scanned} picture page${r.scanned === 1 ? ' was' : 's were'} scanned — check the text.`);
          Scan.review(text, null, txt => useText(txt, root));
        });
        break;
      case 'srt': if (result) await deliver([{ blob: new Blob([Captions.srt(result.segs)], { type: 'text/plain' }), name: result.name.replace(/\.[^.]+$/, '.srt') }], 'text/plain'); break;
      case 'save': if (result) await deliver([{ blob: result.blob, name: result.name }], result.blob.type); break;
      case 'toproject': {
        const p = newProject(st.name.trim() || 'Quick speech');
        p.cast[0].voice = st.voice; p.cast[0].appleVoice = st.appleVoice; p.cast[0].speed = st.speed; p.engine = st.engine === 'auto' ? 'auto' : st.engine;
        p.chapters[0].script = st.text;
        await DB.put('projects', p);
        await openProject(p.id, 'script');
        toast('Project created — tap “Build timeline” to lay it out.');
        break;
      }
    }
    return true;
  }

  async function useText(text, root) {
    let mode = 'replace';
    if (st.text.trim()) mode = await ask('Add text', 'There\u2019s already text in Quick speech.', [{ label: 'Add to the end', value: 'add', primary: true }, { label: 'Replace it', value: 'replace' }, { label: 'Cancel', value: null }]);
    if (!mode) return;
    st.text = mode === 'add' ? st.text.trim() + '\n\n' + text : text; persist();
    const ta = $('#q-text', root); if (ta) { ta.value = st.text; $('#q-count', root).textContent = st.text.length.toLocaleString() + ' characters'; ta.scrollIntoView({ block: 'center' }); }
    const d = $('#q-langs', root); if (d) d.innerHTML = langHtml();
    const n = textLangs().length;
    toast(n ? `Text ready in ${n} languages — check the voice for each, then tap Create audio.` : 'Text ready — tap Create audio.');
  }

  async function make(root) {
    const text = st.text.trim();
    if (!text) return toast('Type some text first.');
    const paras = text.replace(/\r/g, '').split(/\n\s*\n+/).map(p => p.trim()).filter(Boolean);
    let pieces = paras.map((p, i) => chunkText(p).map((c, j, arr) => ({ text: c, gap: j === arr.length - 1 ? (i === paras.length - 1 ? 0.4 : 0.7) : 0.12 }))).flat();
    // two languages: each sentence is read by the voice for its language
    const langs = textLangs();
    if (langs.length) {
      const among = langs.map(l => l.code), main = Engine.voiceFor(st.engine, st);
      const ps = Langs.segment(text, among).filter(p => p.segments.length);
      pieces = ps.map((p, i) => p.segments.map((s, si) => chunkText(s.text).map((c, j, arr) => ({
        text: c, lang: s.lang, voice: s.lang === among[0] ? main : voiceOf(s.lang),
        gap: j < arr.length - 1 ? 0.12 : si < p.segments.length - 1 ? 0.3 : i === ps.length - 1 ? 0.4 : 0.7
      }))).flat()).flat();
    }
    const sr = 24000;
    Progress.open('Creating audio');
    try {
      if (st.fmt === 'm4a' && !(await Encoders.aacSupported(sr, 1, st.bitrate * 1000))) throw new Error('This iPhone can’t make M4A files (needs iOS 26 or later). Choose MP3 instead.');
      await Engine.ensure(st.engine, (f, m) => Progress.set(f, m));
      const enc = st.fmt === 'wav' ? Encoders.wav(sr, 1) : st.fmt === 'mp3' ? Encoders.mp3(sr, 1, st.bitrate) : Encoders.aac(sr, 1, st.bitrate, 'M4A ');
      const t0 = performance.now(); let done = 0, frames = 0; const segs = [];
      const total = pieces.reduce((a, p) => a + p.text.length, 0);
      for (let i = 0; i < pieces.length; i++) {
        if (Progress.cancelled) throw new Error('Cancelled');
        const vq = pieces[i].voice || Engine.voiceFor(st.engine, st), kq = Engine.kindOfVoice(st.engine, vq);
        Progress.set(i / pieces.length, `Speaking part ${i + 1} of ${pieces.length}`);
        const left = estimateSecs(pieces.slice(i), () => kq);
        if (pieces.length > 1) Progress.eta(etaLine(left.secs, left.rough && !i, Math.round(i / pieces.length * 100), !i));
        const warm = Engine.isReady(kq), ts = performance.now();
        const r = await Engine.synth(st.engine, pieces[i].text, vq, st.speed, (f, m) => Progress.set(f, m), { language: pieces[i].lang });
        if (warm) Speed.add(kq, pieces[i].text.length, (performance.now() - ts) / 1000);
        const [data] = await resampleChannels([r.data], r.sr, sr, 1);
        const gap = new Float32Array(Math.round(pieces[i].gap * sr));
        const [vs, ve] = Captions.speechBounds(data, sr);
        let times = null;
        if (AI.exact.on) { Progress.set(null, `Timing words · part ${i + 1} of ${pieces.length}`); try { const wt = await AI.timeWords(pieces[i].text, data, sr); if (wt) times = wt.map(([a, b]) => [frames / sr + a, frames / sr + b]); } catch (e) { console.warn('word timing', e); } }
        segs.push({ text: pieces[i].text, s: frames / sr + vs, e: frames / sr + ve, times });
        await enc.write([data]); await enc.write([gap]);
        frames += data.length + gap.length; done += pieces[i].text.length;
      }
      Progress.set(1, 'Finishing file…');
      const name = safeName(st.name.trim() || text.slice(0, 40)) + '.' + st.fmt;
      const blob = await enc.finish({ title: st.name.trim() || text.slice(0, 60), artist: Engine.voiceLabel(st.engine, st), genre: 'Speech' }, null);
      if (result) URL.revokeObjectURL(result.url);
      result = { blob, url: URL.createObjectURL(blob), name, secs: frames / sr, segs };
      window.__lastQuick = result;
      Progress.close();
      const r = $('#q-result', root); if (r) { r.innerHTML = resultHtml(); attachCaptions(root); }
      toast(`Created ${fmtLong(result.secs)} of audio.`);
    } catch (e) {
      Progress.close();
      if (e.message !== 'Cancelled') ask('Couldn’t create audio', esc(e.message || e), [{ label: 'OK', primary: true }]); else toast('Stopped.');
    }
  }

  // a cloned voice was renamed on the My Voice page
  function relinkVoice(from, to) { if (st.appleVoice === from) { st.appleVoice = to; persist(); } if (st.voice === from) { st.voice = to; persist(); } }
  return { relinkVoice, html, bind, onClick };
})();
