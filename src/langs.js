/* ===== Two languages in one text: find which language each sentence is in =====
 * Small and offline: common short words plus letter patterns for each language.
 * Covers the Voice Cloner languages (English, Celtic, Germanic and Romance ones).
 */
const Langs = (() => {
  const W = {
    en: 'the and of to a in is it that was he she you i for on with as his her they be at by this had not are but from or have an were which one all we there their what so if would will been has when who my me him said out up do no did your can then them could into just about over',
    cy: 'y yr a ac i o yn ar mae oedd roedd ei eu fy dy ein eich nhw hi fe fo ef ni chi mi ti ond am wedi gyda gan wrth hefyd dim ddim bod sydd fel hyn hynny beth pwy pan os neu efo iddo iddi iawn ydy ydw dw rydw roeddwn cael gael yna yno nid nad eto mwy un dau ble sut pam rhaid gallu mynd dod gweld dweud bore nos diolch croeso heddiw',
    ga: 'an na is ar ag agus i ach níl tá bhí go le do de sé sí siad mé tú muid sin seo ní nach mar ina sa san leis féin chun bhfuil atá ann aon raibh dúirt conas cad cén mo do dia duit maith go raibh',
    br: 'ar an al ha hag e eo zo ez da gant war met ne ket me te hi int ni ur un hon ma eus evit bremañ emañ ouzh gant d\'ar en em',
    kw: 'an ha yn ow dhe my ty ev hi ni hwi yw vydh ena gans orth rag mes nyns na ma esa bos dydh da yth yma',
    gv: 'yn as ta va ec dy da ny er cha mee oo eh ee shin shiu ad nish rish lesh ayns jeh gys veih',
    fr: 'le la les de des du et est un une que qui ne pas en dans pour sur avec il elle ils nous vous je au aux ce cette son sa ses mais ou très',
    es: 'el la los las de del y que en un una es por con no para se lo como más pero su sus al le ya muy está',
    de: 'der die das und ist nicht ich du er sie es wir ihr ein eine zu den dem mit von auf für auch sich im war',
    nl: 'de het een en van is dat niet ik je hij zij we in op te met voor zijn was maar ook als',
    it: 'il lo la gli le di che e è un una per non con del della sono si ma come al',
    pt: 'o a os as de do da e é um uma que não em no na para com por se mas ao',
    sv: 'och att det som en ett är på för med inte jag han hon de av till var har',
    no: 'og at det som en et er på for med ikke jeg han hun de av til var har',
    da: 'og at det som en et er på for med ikke jeg han hun de af til var har',
    fy: 'de it en is fan yn op dat net ik hy sy wy mei foar wie hie ek',
    is: 'og að það sem er í á ekki ég hann hún við til var en með',
    ro: 'și în de la nu este un o că cu pe se mai din care',
    ca: 'el la els les de del i que en un una és per amb no es al'
  };
  const SETS = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, new Set(v.split(' '))]));
  // letter patterns that give a language away
  const CUES = {
    cy: /ll|dd|ŵ|ŷ|wy|yw|ch|rh|ff/g, ga: /bh|mh|dh|gh|ao|á|í|ú|ó|é/g, gv: /ys|gh|ee|yn/g, br: /c'h|zh|añ|ñ/g, kw: /dh|yth|ow\b/g,
    fr: /[éèêàçù]|eau|oi/g, es: /ñ|ción|[áéíóú]/g, de: /[äöüß]|sch|ung\b/g, it: /zion|gli|[àèìòù]/g, pt: /ção|ões|[ãõ]/g,
    sv: /[åäö]/g, no: /[æøå]/g, da: /[æøå]/g, is: /[þðæ]/g, ro: /[ăâîșț]/g, ca: /l·l|ç|ny\b/g, nl: /ij|oe|aa|ee/g, fy: /[âêôû]|ij/g, en: /th|wh|ing\b/g
  };
  const words = s => (s.toLowerCase().normalize('NFC').match(/[\p{L}'’]+/gu) || []).map(w => w.replace(/’/g, '\''));

  // best language for a piece of text, or null if there's too little to tell
  function detect(text, among) {
    const ws = words(text); if (!ws.length) return null;
    const lower = text.toLowerCase();
    let best = null, second = 0, bestScore = 0;
    for (const k of among || Object.keys(SETS)) {
      let s = 0; for (const w of ws) if (SETS[k].has(w)) s++;
      const cue = ((lower.match(CUES[k]) || []).length) / Math.max(4, ws.length);
      const score = s / ws.length + 0.25 * Math.min(1, cue);
      if (score > bestScore) { second = bestScore; bestScore = score; best = k; } else if (score > second) second = score;
    }
    if (!best || bestScore < 0.12) return null;
    return { lang: best, score: bestScore, margin: bestScore - second, words: ws.length };
  }

  const SENT = /[^.!?…]+(?:[.!?…]+["'’”)\]]*|$)\s*/g;
  // paragraphs → sentences tagged with a language; short or unclear sentences follow their neighbours
  function segment(text, among) {
    const paras = String(text).replace(/\r/g, '').split(/\n\s*\n+/);
    let last = null;
    return paras.map(p => {
      const trimmed = p.trim();
      if (!trimmed) return { text: p, segments: [] };
      const sents = (trimmed.match(SENT) || [trimmed]).map(s => s.trim()).filter(Boolean);
      const whole = detect(trimmed, among);
      const tagged = sents.map(s => { const d = detect(s, among); return { text: s, lang: d && d.words >= 3 && d.margin > 0.03 ? d.lang : null }; });
      for (const t of tagged) if (!t.lang) t.lang = (whole && whole.lang) || last;
      for (let i = tagged.length - 1; i >= 0; i--) if (!tagged[i].lang) tagged[i].lang = (tagged[i + 1] && tagged[i + 1].lang) || 'en';
      const segs = [];
      for (const t of tagged) { const prev = segs[segs.length - 1]; if (prev && prev.lang === t.lang) prev.text += ' ' + t.text; else segs.push({ lang: t.lang, text: t.text }); }
      if (segs.length) last = segs[segs.length - 1].lang;
      return { text: trimmed, segments: segs };
    });
  }

  // languages in the text, biggest share first: [{ code, chars, share }]
  function summary(text) {
    const m = new Map(); let total = 0;
    for (const p of segment(text)) for (const s of p.segments) { m.set(s.lang, (m.get(s.lang) || 0) + s.text.length); total += s.text.length; }
    return [...m].map(([code, chars]) => ({ code, chars, share: total ? chars / total : 0 })).sort((a, b) => b.chars - a.chars);
  }
  // the languages worth giving their own voice (at least 8% of the text, and a couple of sentences)
  function significant(text) { return summary(text).filter(l => l.share >= 0.08 && l.chars >= 60); }

  // the name shown for a language: the language's own name where we know it
  function name(code) {
    try { return VoiceClone.rawName(code); } catch { try { return new Intl.DisplayNames(['en-GB'], { type: 'language' }).of(code); } catch { return code; } }
  }
  return { detect, segment, summary, significant, name, codes: Object.keys(W) };
})();
