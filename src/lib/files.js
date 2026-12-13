/* Pusula — kullanıcının verdiği dosyalardan metin çıkarma.
 * PDF → pdf.js, Word (.docx) → mammoth, düz metin → doğrudan, fotoğraf/taranmış PDF → AI ile yazıya dökme.
 * Ağır kütüphaneler yalnızca gerektiğinde yüklenir.
 */

// Tür kısıtı yok: iOS ve Android dosya seçicileri (özellikle Google Drive) uzantıya göre kısıtlanınca
// dosyaları soluk gösterip seçtirmiyor. Tür, dosya seçildikten sonra içeriğe bakılarak belirlenir.
export const ACCEPT = '';

export function imageToJpeg(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.85);
      URL.revokeObjectURL(img.src);
      resolve({ type: 'image/jpeg', data: url.split(',')[1], url });
    };
    img.onerror = () => reject(new Error('Görsel okunamadı.'));
    img.src = URL.createObjectURL(file);
  });
}

async function loadPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
}

const MAX_PDF_PAGES = 300;
const MAX_SCAN_PAGES = 8;

async function readPdf(file, onProgress) {
  const doc = await loadPdf(file);
  const total = Math.min(doc.numPages, MAX_PDF_PAGES);
  const parts = [];
  for (let i = 1; i <= total; i++) {
    if (onProgress) onProgress(`PDF okunuyor: sayfa ${i}/${total}`, i / total);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    parts.push(tc.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join('').replace(/[ \t]+\n/g, '\n'));
  }
  const text = parts.join('\n\n').trim();
  // Metin katmanı yoksa (taranmış PDF) ilk sayfaları görsele çevir; AI ile yazıya dökülebilir.
  if (text.replace(/\s/g, '').length < 40 * total) {
    const images = [];
    const n = Math.min(doc.numPages, MAX_SCAN_PAGES);
    for (let i = 1; i <= n; i++) {
      if (onProgress) onProgress(`Taranmış sayfa hazırlanıyor: ${i}/${n}`, i / n);
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, 1400 / base.width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      const url = canvas.toDataURL('image/jpeg', 0.8);
      images.push({ type: 'image/jpeg', data: url.split(',')[1], url });
    }
    return { text, images, scanned: true, pages: doc.numPages, truncated: doc.numPages > n };
  }
  return { text, pages: doc.numPages, truncated: doc.numPages > total };
}

async function readDocx(buf) {
  const mod = await import('mammoth/mammoth.browser.min.js');
  const mammoth = mod.default || mod;
  const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
  return { text: value.trim() };
}

const tidy = (t) => t.replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/div|\/tr|\/h[1-6]|\/li)[^>]*>/gi, '$&\n'), 'text/html');
  doc.querySelectorAll('script, style, head').forEach((el) => el.remove());
  return tidy(doc.body ? doc.body.textContent : '');
}

// RTF: denetim sözcüklerini ayıkla, \'xx (Windows-1254) ve \uN karakterlerini çöz.
function rtfToText(rtf) {
  const cp = new TextDecoder('windows-1254');
  let out = '', depth = 0, skipDepth = 0, i = 0;
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|footnote|themedata|datastore|generator|listtable|listoverridetable|rsidtbl|xmlnstbl|latentstyles)$/;
  while (i < rtf.length) {
    const c = rtf[i];
    if (c === '{') { depth++; i++; if (rtf[i] === '\\' && rtf[i + 1] === '*' && !skipDepth) skipDepth = depth; continue; }
    if (c === '}') { if (skipDepth === depth) skipDepth = 0; depth--; i++; continue; }
    if (c === '\\') {
      const n = rtf[i + 1];
      if (n === "'") { if (!skipDepth) out += cp.decode(new Uint8Array([parseInt(rtf.substr(i + 2, 2), 16)])); i += 4; continue; }
      if (n === '\\' || n === '{' || n === '}') { if (!skipDepth) out += n; i += 2; continue; }
      const m = /^\\([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i, i + 40));
      if (!m) { i += 2; continue; }
      i += m[0].length;
      if (SKIP.test(m[1]) && !skipDepth) { skipDepth = depth; continue; }
      if (skipDepth) continue;
      if (m[1] === 'par' || m[1] === 'line' || m[1] === 'row') out += '\n';
      else if (m[1] === 'tab' || m[1] === 'cell') out += '\t';
      else if (m[1] === 'u' && m[2]) { out += String.fromCharCode((+m[2] + 65536) % 65536); if (rtf[i] === '?') i++; }
      continue;
    }
    if (!skipDepth && c !== '\r' && c !== '\n') out += c;
    i++;
  }
  return tidy(out);
}

// Eski Word (.doc, ikili biçim): metin çoğunlukla UTF-16LE (bazen Windows-1254) parçalar hâlinde durur.
// Tam bir çözümleyici değil; okunabilir metin dizilerini toplar. Biçimlendirme ve tablolar kaybolur.
function legacyDocToText(bytes) {
  const OK = /[\p{L}\p{N}\p{P}\p{Zs}\r\n\t+=<>%§°№$€₺^|~`´]/u;
  const collect = (str, min) => {
    const runs = []; let cur = '';
    for (const ch of str) {
      if (OK.test(ch)) cur += ch;
      else { if (cur.trim().length >= min && /\p{L}{3}/u.test(cur)) runs.push(cur); cur = ''; }
    }
    if (cur.trim().length >= min && /\p{L}{3}/u.test(cur)) runs.push(cur);
    return runs.join('\n');
  };
  const even = bytes.length % 2 ? bytes.subarray(0, bytes.length - 1) : bytes;
  const u16 = collect(new TextDecoder('utf-16le').decode(even), 8);
  // UTF-16 taraması anlamlı metin vermediyse 8 bitlik (sıkıştırılmış) metni dene
  const letters = (t) => (t.match(/[a-zçğıöşüA-ZÇĞİÖŞÜ]/g) || []).length;
  let text = u16;
  if (letters(u16) < 200) {
    const c8 = collect(new TextDecoder('windows-1254').decode(bytes).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '\u0001'), 24);
    if (letters(c8) > letters(u16)) text = c8;
  }
  // Word alan kodlarını ayıkla; yanlış hizadan okunmuş (Latin dışı) satırları ve belge sonundaki
  // dosya içi tabloları (yazı tipi adları, "Root Entry" vb.) at.
  text = text.replace(/\u0013[^\u0014\u0015]*\u0014?/g, '').replace(/[\u0013-\u0015\u0007]/g, ' ');
  const end = text.search(/^(Root Entry|WordDocument|SummaryInformation)$/m);
  if (end > 0) text = text.slice(0, end);
  const latin = (l) => {
    const all = l.match(/\p{L}/gu) || [];
    return !all.length || (l.match(/[\p{Script=Latin}]/gu) || []).length / all.length >= 0.8;
  };
  const lines = text.split('\n').filter(latin);
  // Sondaki stil / yazı tipi adı kalıntılarını (Türkçe cümle içermeyen kısa satırlar) buda
  while (lines.length && !/[.;:,)]\s*$/.test(lines[lines.length - 1]) && lines[lines.length - 1].length < 60) lines.pop();
  return tidy(lines.join('\n'));
}

/** .doc, .docx, .rtf ve Word'den kaydedilmiş HTML: içeriğe bakarak doğru okuyucuyu seçer. */
async function readWord(file) {
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf);
  const head = (enc) => new TextDecoder(enc).decode(b.subarray(0, 4096)).toLowerCase();
  if (b[0] === 0x50 && b[1] === 0x4b) return readDocx(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return { text: htmlOrPlain(new TextDecoder('utf-16le').decode(b.subarray(2))) };
  if (b[0] === 0xfe && b[1] === 0xff) return { text: htmlOrPlain(new TextDecoder('utf-16be').decode(b.subarray(2))) };
  if (head('utf-8').startsWith('{\\rtf')) return { text: rtfToText(new TextDecoder('windows-1254').decode(b)) };
  if (/<html|<!doctype|<body|<meta /.test(head('utf-8'))) {
    const cs = /charset=["']?([\w-]+)/.exec(head('utf-8'));
    let enc = 'utf-8';
    try { if (cs) { new TextDecoder(cs[1]); enc = cs[1]; } } catch (e) { /* bilinmeyen kodlama */ }
    return { text: htmlToText(new TextDecoder(enc).decode(b)) };
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) {
    const text = legacyDocToText(b);
    if (text.length < 40) throw new Error('Bu eski Word (.doc) dosyasından metin çıkarılamadı. Dosyayı Word ya da Google Dokümanlar ile .docx veya PDF olarak kaydedip yeniden dene.');
    return { text, lossy: true };
  }
  return { text: tidy(new TextDecoder('utf-8').decode(b)) };
}
const htmlOrPlain = (t) => (/<html|<body|<p[ >]|<div/i.test(t.slice(0, 5000)) ? htmlToText(t) : tidy(t));

/**
 * @returns {Promise<{text: string, images?: Array, scanned?: boolean, pages?: number, truncated?: boolean}>}
 */
export async function extractFile(file, onProgress) {
  const name = (file.name || '').toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return readPdf(file, onProgress);
  if (/\.(docx?|rtf|html?)$/.test(name) || /msword|wordprocessingml|rtf|html/.test(file.type)) return readWord(file);
  if (file.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif)$/.test(name)) return { text: '', images: [await imageToJpeg(file)], scanned: true };
  if (/\.(zip|rar|7z|xlsx?|pptx?|apk|mp[34]|mov)$/.test(name)) throw new Error(`“${file.name}” desteklenmeyen bir dosya türü. PDF, Word (.doc/.docx), metin ya da fotoğraf seç.`);
  // Uzantısı olmayan / tanınmayan dosyalar: içeriğe göre karar ver
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return readPdf(file, onProgress);
  if ((head[0] === 0xd0 && head[1] === 0xcf) || (head[0] === 0x50 && head[1] === 0x4b) || (head[0] === 0xff && head[1] === 0xfe)) return readWord(file);
  return { text: (await file.text()).trim() };
}

/* ---------------- AI gerektirmeyen düz metin soru ayrıştırıcı ----------------
 * Beklenen biçim:
 *   1) Soru metni (birden çok satır olabilir)
 *   A) şık   B) şık ... (her şık ayrı satırda)
 *   Cevap: B
 *   Çözüm: açıklama (isteğe bağlı)
 * Sonda "Cevap anahtarı: 1-B 2-C ..." satırı da desteklenir.
 */
export function parsePlainQuestions(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  const key = {};
  let cur = null, mode = null;
  const push = () => { if (cur) out.push(cur); cur = null; mode = null; };

  for (const raw of lines) {
    const line = raw.trim();
    const keyLine = line.match(/^(cevap anahtar[ıi]|yanıt anahtar[ıi]|cevaplar)\s*[:：-]?\s*(.*)$/i);
    if (keyLine) {
      push(); mode = 'key';
      for (const m of keyLine[2].matchAll(/(\d+)\s*[-.):=]?\s*([A-Fa-f])\b/g)) key[+m[1]] = m[2].toUpperCase();
      continue;
    }
    if (mode === 'key') {
      const pairs = [...line.matchAll(/(\d+)\s*[-.):=]?\s*([A-Fa-f])\b/g)];
      if (pairs.length) { pairs.forEach((m) => { key[+m[1]] = m[2].toUpperCase(); }); continue; }
      if (!line) continue;
      mode = null;
    }
    const qm = line.match(/^(?:soru\s*)?(\d{1,3})\s*[.)\-:]\s+(.*)$/i);
    const om = line.match(/^\(?([A-Fa-f])\s*[.)]\s*(.*)$/);
    const am = line.match(/^(?:do[ğg]ru\s+)?(?:cevap|yan[ıi]t)\s*[:：]\s*\(?([A-Fa-f])\b/i);
    const em = line.match(/^(?:[çc][öo]z[üu]m|a[çc][ıi]klama)\s*[:：]\s*(.*)$/i);
    if (qm && (!cur || cur.o.length >= 2 || mode === 'e')) {
      push();
      cur = { n: +qm[1], q: qm[2], o: [], ans: null, e: '' }; mode = 'q';
    } else if (!cur) {
      continue;
    } else if (am) {
      cur.ans = am[1].toUpperCase(); mode = 'a';
    } else if (em) {
      cur.e = em[1]; mode = 'e';
    } else if (om && mode !== 'e') {
      cur.o.push(om[2]); mode = 'o';
    } else if (line) {
      if (mode === 'q') cur.q += '\n' + line;
      else if (mode === 'o') cur.o[cur.o.length - 1] += ' ' + line;
      else if (mode === 'e') cur.e += '\n' + line;
    } else if (mode === 'q' && cur.q) {
      cur.q += '\n';
    }
  }
  push();

  const questions = [];
  let skipped = 0;
  for (const c of out) {
    const letter = c.ans || key[c.n];
    const a = letter ? 'ABCDEF'.indexOf(letter) : -1;
    if (c.o.length < 2 || a < 0 || a >= c.o.length) { skipped++; continue; }
    questions.push({ q: c.q.trim(), o: c.o.map((x) => x.trim()), a, e: c.e.trim() });
  }
  return { questions, skipped };
}
