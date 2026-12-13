/* ===== Open a PDF: text PDFs are read directly; picture-only pages are scanned ===== */
const PDFImport = (() => {
  let libP = null;
  function loadLib() {
    if (window.pdfjsLib) return Promise.resolve();
    if (!libP) libP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/pdfjs/pdf.min.js';
      s.onload = () => { try { pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; } catch {} res(); };
      s.onerror = () => { libP = null; rej(new Error('Couldn’t load the PDF reader.')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  // Group a page's text pieces into lines, then lines into paragraphs (gaps and indents)
  function pageLines(items, pageH) {
    const pieces = items.filter(it => typeof it.str === 'string' && it.str.length).map(it => {
      const x = it.transform[4], yb = it.transform[5], h = Math.abs(it.height || it.transform[3]) || 10;
      return { s: it.str, x0: x, x1: x + (it.width || 0), y: pageH - yb, h };
    });
    pieces.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const lines = [];
    for (const p of pieces) {
      const L = lines[lines.length - 1];
      if (L && Math.abs(p.y - L.y) < Math.max(2, Math.min(p.h, L.h) * 0.5)) L.parts.push(p);
      else lines.push({ y: p.y, h: p.h, parts: [p] });
    }
    return lines.map(L => {
      L.parts.sort((a, b) => a.x0 - b.x0);
      let t = '', prev = null;
      for (const p of L.parts) {
        if (prev) { const gap = p.x0 - prev.x1; if (gap > L.h * 0.18 && !/\s$/.test(t) && !/^\s/.test(p.s)) t += ' '; }
        t += p.s; prev = p;
      }
      const h = Math.max(...L.parts.map(p => p.h));
      return { text: t.replace(/\s+/g, ' ').trim(), x0: L.parts[0].x0, x1: prev.x1, y0: L.y - h, y1: L.y, h };
    }).filter(l => l.text);
  }
  function paragraphs(lines) {
    if (!lines.length) return '';
    const hs = lines.map(l => l.h).sort((a, b) => a - b), mh = hs[hs.length >> 1] || 10;
    const gaps = []; for (let i = 1; i < lines.length; i++) { const g = lines[i].y0 - lines[i - 1].y1; if (g > -mh) gaps.push(g); }
    gaps.sort((a, b) => a - b);
    const normal = gaps.length ? gaps[gaps.length >> 1] : 0;
    const xs = lines.map(l => l.x0).sort((a, b) => a - b), left = xs[Math.floor(xs.length * 0.25)];
    let out = '';
    lines.forEach((l, i) => {
      if (i) {
        const g = l.y0 - lines[i - 1].y1;
        const indent = l.x0 - left > mh * 0.8 && l.x0 - left < mh * 8;
        const heading = l.h > mh * 1.15 || lines[i - 1].h > mh * 1.15;   // bigger type = a heading on its own
        out += g > normal + mh * 0.6 || indent || heading ? '\n\n' : '\n';
      }
      out += l.text;
    });
    return out;
  }
  // Running heads and footers repeat on most pages (book title, chapter name, page numbers): drop them
  function dropRepeats(pages) {
    if (pages.length < 2) return pages;
    const key = s => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
    const count = new Map();
    for (const ls of pages) { const ends = new Set([ls[0], ls[1], ls[ls.length - 1], ls[ls.length - 2]].filter(Boolean).map(l => key(l.text))); for (const k of ends) count.set(k, (count.get(k) || 0) + 1); }
    const bad = new Set([...count].filter(([k, n]) => n >= Math.max(2, pages.length * (pages.length < 6 ? 0.6 : 0.3)) && k.length < 80 && !/^(chapter|part|prologue|epilogue)\b/.test(k)).map(([k]) => k));
    return pages.map(ls => ls.filter((l, i) => !((i < 2 || i >= ls.length - 2) && bad.has(key(l.text)))));
  }

  async function read(file, onProgress) {
    await loadLib();
    let doc;
    try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; }
    catch (e) { throw new Error(/password/i.test(e && e.name + e.message) ? 'This PDF is password-protected. Remove the password and try again.' : 'This file couldn’t be opened as a PDF.'); }
    const n = doc.numPages, linesPerPage = [], scannedPages = [];
    for (let i = 1; i <= n; i++) {
      if (Progress.cancelled) throw new Error('Cancelled');
      onProgress && onProgress((i - 1) / n, `Reading page ${i} of ${n}…`);
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const lines = pageLines(tc.items, vp.height);
      if (lines.reduce((a, l) => a + l.text.replace(/\s/g, '').length, 0) >= 25) { linesPerPage.push(lines); continue; }
      // picture-only page (a scan): render it and read it like a photo
      const scale = Math.min(3, 2200 / Math.max(vp.width, vp.height));
      const v2 = page.getViewport({ scale });
      const cv = document.createElement('canvas'); cv.width = Math.round(v2.width); cv.height = Math.round(v2.height);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: g, viewport: v2 }).promise;
      const { grey } = OCR.crop(cv, { x: 0, y: 0, w: cv.width, h: cv.height });
      const data = await OCR.recognizeBest(grey, (f, m) => onProgress && onProgress((i - 1 + f) / n, `Scanning page ${i} of ${n} (picture page)…`), cv);
      const words = OCR.wordsOf(data);
      linesPerPage.push(words.length ? [{ text: '\u0000OCR\u0000' + OCR.textOf(words), x0: 0, x1: 0, y0: 0, y1: 0, h: 1 }] : []);
      scannedPages.push(i);
    }
    const kept = dropRepeats(linesPerPage);
    const text = kept.map(ls => ls.length === 1 && ls[0].text.startsWith('\u0000OCR\u0000') ? ls[0].text.slice(5) : OCR.clean(paragraphs(ls))).filter(Boolean).join('\n\n');
    // re-join a paragraph split across a page break (page ends mid-sentence, next starts lower-case)
    const joined = text.replace(/([a-z,;—-])\n\n([a-z])/g, (m, a, b) => a === '-' ? b : a + ' ' + b);
    return { text: OCR.clean(joined), pages: n, scanned: scannedPages.length };
  }

  function pick() {
    return new Promise(res => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'application/pdf,.pdf'; inp.style.display = 'none';
      inp.onchange = () => { const f = inp.files[0]; inp.remove(); res(f || null); };
      inp.oncancel = () => { inp.remove(); res(null); };
      document.body.appendChild(inp); inp.click();
    });
  }
  // Pick a PDF, read it, then hand the text on (after an editable review in Quick speech)
  async function start(onText) {
    const file = await pick(); if (!file) return;
    Progress.open('Opening PDF');
    let r;
    try { r = await read(file, (f, m) => Progress.set(f, m)); }
    catch (e) {
      Progress.close();
      if (e.message !== 'Cancelled') ask('Couldn’t open PDF', esc(e.message || e), [{ label: 'OK', primary: true }]); else toast('Stopped.');
      return;
    }
    Progress.close();
    if (!r.text.trim()) return ask('No text found', 'This PDF doesn’t seem to contain any readable text.', [{ label: 'OK', primary: true }]);
    onText(r.text, r, file.name.replace(/\.pdf$/i, ''));
  }
  return { start, read };
})();
