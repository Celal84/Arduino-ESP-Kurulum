/* Pusula — içerik yönetimi: kapsam, ders notları, soru bankası (çıkmış soru yükleme + AI ile üretim) */
import { S, activeExam, setActiveExam, examById, parseNotePack, importNotePack, importAll, subjectOf, questionsOf, notesOf, saveNote, deleteNote, addQuestions, deleteQuestions, addCards, examTotal, topicsOf, factsOf } from '../lib/db.js';
import { icon, esc, rich, richInline, toast, confirmDialog, busy, openModal, go, empty, pct, LETTERS } from '../lib/ui.js';
import { aiReady, generateQuestions, parsePastQuestions, transcribe, summarizeNote, noteToCards, parseJSON } from '../lib/ai.js';
import { extractFile, parsePlainQuestions, ACCEPT } from '../lib/files.js';
import { penaltyText } from './quiz.js';
import { noExam, groupBy, subjectDot, colorDot } from './common.js';
import { factsTab } from './facts.js';

const ORIGIN = { builtin: 'Hazır', ai: 'AI üretimi', import: 'Çıkmış / eklenen', manual: 'Elle' };
const aiHint = `Bu özellik için <a class="link link-primary" href="#/asistan/ayarlar">AI asistanı kur</a> (ücretsiz Gemini anahtarıyla).`;
const subjectOptions = (exam, sel, first = '') => `${first}${exam.subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}`;

export function contentPage(view, params) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  const [tab = 'kapsam', action, a1, a2] = params;
  if (tab === 'not' && action) return noteView(view, exam, action);

  const tabs = [['kapsam', 'Kapsam', 'clipboard'], ['notlar', 'Ders notları', 'note'], ['sorular', 'Soru bankası', 'db'], ['onemli', 'Önemli bilgiler', 'zap']];
  view.innerHTML = `
    <div class="mb-4"><h1 class="page-title">Notlar ve Sorular</h1><p class="page-sub">${esc(exam.name)}</p></div>
    <div role="tablist" class="tabs tabs-box mb-5 w-full sm:w-fit">${tabs.map(([id, label, ico]) =>
      `<a role="tab" href="#/icerik/${id}" class="tab flex-1 gap-1.5 whitespace-nowrap px-2 text-xs sm:flex-none sm:px-4 sm:text-sm ${tab === id ? 'tab-active' : ''}"><span class="hidden sm:inline-flex">${icon(ico, 'size-4')}</span><span>${label}</span></a>`).join('')}</div>
    <div id="tab"></div>`;
  const el = view.querySelector('#tab');
  if (tab === 'notlar') notesTab(el, exam);
  else if (tab === 'onemli') factsTab(el, exam, { sid: action });
  else if (tab === 'sorular') {
    questionsTab(el, exam);
    if (action === 'uret') openGenerate(exam, { sid: a1, topic: a2, onDone: () => questionsTab(el, exam) });
    if (action === 'ekle') openImport(exam, () => questionsTab(el, exam));
  } else scopeTab(el, exam);
}

/* ================= Kapsam ================= */
function scopeTab(el, exam) {
  const total = examTotal(exam);
  const bank = questionsOf(exam.id).length;
  const groups = groupBy(exam.subjects, (s) => s.group);
  el.innerHTML = `
    <div class="panel mb-4 flex items-center gap-3 !py-3">
      <div class="min-w-0 flex-1"><strong class="block text-[0.9375rem]">${total} soru · ${exam.minutes} dk · ${exam.options} şık</strong>
        <span class="block text-[13px] text-base-content/60">${penaltyText(exam.penalty)} · bankada ${bank} soru${exam.date ? ` · sınav ${exam.date.split('-').reverse().join('.')}` : ''}</span></div>
      <a class="btn btn-primary btn-sm h-9" href="#/sinavlar/duzenle/${encodeURIComponent(exam.id)}">${icon('edit', 'size-4')} Düzenle</a>
    </div>
    ${exam.info ? `<div class="alert alert-soft mb-4 text-sm">${icon('info', 'size-4')}<span>${esc(exam.info)}</span></div>` : ''}
    ${[...groups].map(([g, subs]) => `
      ${g ? `<h2 class="section-title !mt-5">${esc(g)} <span class="badge badge-ghost">${subs.reduce((n, s) => n + s.count, 0)} soru</span></h2>` : ''}
      <div class="flex flex-col gap-2">${subs.map((s) => {
        const have = questionsOf(exam.id, s.id).length;
        return `<details class="panel !p-0">
          <summary class="flex cursor-pointer items-center gap-3 p-3.5">${subjectDot(s, 'size-9 text-xs')}
            <span class="min-w-0 flex-1"><strong class="block truncate">${esc(s.name)}</strong>
              <span class="text-sm text-base-content/60">${s.topics.length} konu · bankada ${have} soru</span></span>
            <span class="badge badge-primary badge-soft shrink-0">${s.count} soru</span>${icon('down', 'size-4 opacity-50')}</summary>
          <div class="px-3.5 pb-3.5">
            ${s.topics.length ? `<div class="flex flex-wrap gap-1.5">${s.topics.map((t) => `<span class="badge badge-ghost h-auto py-1">${esc(t.name)}${t.count ? ` <b class="ml-1 text-primary">${t.count}</b>` : ''}</span>`).join('')}</div>` : '<p class="text-sm text-base-content/60">Konu tanımlanmamış.</p>'}
            <div class="mt-3 flex flex-wrap gap-2">
              <a class="btn btn-xs btn-soft btn-primary" href="#/icerik/sorular/uret/${encodeURIComponent(s.id)}">${icon('wand', 'size-3.5')} Bu dersten soru üret</a>
              ${have ? `<a class="btn btn-xs" href="#/dersler/${encodeURIComponent(s.id)}">Çalış</a>` : ''}
              ${factsOf(exam.id, s.id).length ? `<a class="btn btn-xs btn-soft btn-secondary" href="#/icerik/onemli/${encodeURIComponent(s.id)}">${icon('zap', 'size-3.5')} Önemli bilgiler (${factsOf(exam.id, s.id).length})</a>` : ''}
            </div>
          </div></details>`;
      }).join('')}</div>`).join('')}
    ${exam.sources?.length ? `<h2 class="section-title">Kaynaklar</h2><ul class="list-disc pl-5 text-sm">${exam.sources.map((s) => `<li><a class="link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join('')}</ul>` : ''}`;
}

/* ================= Ders notları ================= */
async function readFilesInto(files, b) {
  let text = '';
  const names = files.map((f) => f.name);
  for (const f of files) {
    b.update(`${f.name} okunuyor…`);
    const r = await extractFile(f, (m, p) => b.update(m, p));
    let t = r.text;
    if (r.scanned && r.images?.length) {
      if (!aiReady()) throw new Error(`“${f.name}” taranmış/görsel bir dosya. Yazıya dökmek için AI asistanı kurmalısın.`);
      b.update(`${f.name}: görseller yazıya dökülüyor (AI)…`);
      t = await transcribe(r.images, b.signal);
      if (r.truncated) toast('Taranmış PDF’in yalnızca ilk sayfaları işlendi.');
    }
    text += (text ? '\n\n' : '') + t;
  }
  return { text: text.trim(), names };
}

/* ---------- Kaynak gösterimi ---------- */
const SOURCE_KIND = { drive: 'Google Drive', file: 'Dosya', link: 'Bağlantı' };
export function sourceBadge(src, small = true) {
  if (!src) return '';
  return `<span class="badge ${small ? 'badge-sm' : ''} badge-outline max-w-full gap-1 opacity-80" title="${esc(src.name)}">${icon(src.kind === 'drive' ? 'folder' : src.url ? 'external' : 'file', 'size-3')}<span class="truncate">${esc(src.name)}</span></span>`;
}
function sourceBox(src) {
  if (!src) return '';
  return `<div class="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-base-300/70 bg-base-100 px-3.5 py-2.5 text-sm">
    ${icon(src.kind === 'drive' ? 'folder' : 'file', 'size-4 text-primary')}
    <span class="min-w-0 flex-1"><span class="text-base-content/60">Kaynak${SOURCE_KIND[src.kind] ? ` (${SOURCE_KIND[src.kind]})` : ''}:</span> <strong class="break-all">${esc(src.name)}</strong></span>
    ${src.url ? `<a class="btn btn-xs btn-soft btn-primary" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${icon('external', 'size-3.5')} Kaynakta aç</a>` : ''}
  </div>`;
}

function notesTab(el, exam) {
  const order = Object.fromEntries(exam.subjects.map((s, i) => [s.id, i]));
  const notes = notesOf(exam.id).slice().sort((a, b) => ((order[a.s] ?? 999) - (order[b.s] ?? 999)) || a.title.localeCompare(b.title, 'tr', { numeric: true }));
  el.innerHTML = `
    <div class="mb-3 grid grid-cols-3 gap-2">
      <button class="btn btn-primary h-auto min-h-11 flex-col gap-0.5 px-1 py-2 text-xs" id="add">${icon('plus', 'size-4')} Not yaz</button>
      <label class="btn h-auto min-h-11 flex-col gap-0.5 px-1 py-2 text-xs" for="quick-file">${icon('upload', 'size-4')} Dosyadan</label>
      <input id="quick-file" type="file" accept="${ACCEPT}" multiple hidden>
      <label class="btn h-auto min-h-11 flex-col gap-0.5 px-1 py-2 text-xs" for="pack-file">${icon('download', 'size-4')} Paket yükle</label>
      <input id="pack-file" type="file" hidden>
    </div>
    <p class="mb-3 text-xs text-base-content/60">PDF, Word (.doc/.docx), metin ya da fotoğraf; Google Drive dahil telefonundaki her yerden seçebilirsin.</p>
    ${notes.length ? (() => {
      const groups = groupBy(notes, (n) => n.s || '');
      const open = notes.length <= 8;
      return [...groups].map(([sid, list]) => `
        <details class="list-card mb-2" ${open ? 'open' : ''}>
          <summary class="list-row cursor-pointer">${sid ? colorDot(subjectOf(exam, sid)) : ''}
            <span class="min-w-0 flex-1"><span class="row-title">${esc(sid ? subjectOf(exam, sid).name : 'Genel')}</span></span>
            <span class="text-xs font-semibold text-base-content/60">${list.length} not</span>${icon('down', 'size-4 opacity-50')}</summary>
          ${list.map((n) => `<a class="list-row !min-h-12 pl-9" href="#/icerik/not/${encodeURIComponent(n.id)}">
            <span class="min-w-0 flex-1"><span class="row-title !text-sm !font-medium">${esc(n.title)}</span>
              <span class="row-sub">${Math.max(1, Math.round(n.text.length / 1000))}K karakter${n.source ? ` · ${esc(n.source.name)}` : ''}</span></span>
            ${icon('right', 'size-4 opacity-40')}</a>`).join('')}
        </details>`).join('');
    })()
    : empty('note', 'Henüz ders notu yok', 'Ders notlarını yapıştır ya da PDF / Word / fotoğraf olarak yükle. Notlarından özet, bilgi kartı ve soru ürettirebilirsin.')}`;
  el.querySelector('#add').onclick = () => noteEditor(exam, null, () => notesTab(el, exam));
  el.querySelector('#quick-file').onchange = async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    const b = busy('Dosya okunuyor');
    try {
      const { text, names } = await readFilesInto(files, b);
      b.close();
      if (!text) { toast('Dosyadan metin çıkarılamadı', 'error'); return; }
      noteEditor(exam, { title: files[0].name.replace(/\.[^.]+$/, ''), text, source: { name: names.join(', '), kind: 'file' } }, () => notesTab(el, exam));
    } catch (err) { b.close(); toast(err.message, 'error'); }
  };
  el.querySelector('#pack-file').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) openDataFile(f, () => go('icerik/notlar'));
  };
}

/* ---------- Paket ya da yedek: dosyanın türüne göre doğru yolu seçer ---------- */
export async function openDataFile(file, onDone) {
  let raw;
  try { raw = (await file.text()).replace(/^\uFEFF/, ''); } catch (e) { toast('Dosya okunamadı', 'error'); return; }
  let kind = '';
  try { kind = JSON.parse(raw)?.app || ''; } catch (e) { toast('Dosya okunamadı: geçerli bir Pusula dosyası (JSON) değil.', 'error'); return; }
  if (kind === 'pusula-notes') {
    try { openPackImport(parseNotePack(raw), onDone); } catch (err) { toast(err.message, 'error'); }
    return;
  }
  if (kind === 'pusula') {
    const hasData = S.exams.length || S.questions.length || S.notes.length;
    if (hasData && !await confirmDialog('Bu bir Pusula yedeği. Yüklenince bu cihazdaki mevcut sınavlar, notlar, sorular ve ilerleme yedektekilerle DEĞİŞTİRİLİR.', { okText: 'Yedeği yükle', title: 'Yedeği yükle' })) return;
    const b = busy('Yedek yükleniyor');
    try {
      await importAll(raw);
      b.close();
      window.dispatchEvent(new Event('pusula:theme')); window.dispatchEvent(new Event('pusula:exams'));
      toast(`Yedek yüklendi: ${S.exams.length} sınav, ${S.questions.length} soru, ${S.notes.length} not`, 'ok');
      if (onDone) onDone();
    } catch (err) { b.close(); toast(err.message || 'Yedek yüklenemedi', 'error'); }
    return;
  }
  toast('Bu dosya bir Pusula yedeği ya da sınav paketi değil.', 'error');
}

/* ---------- Not paketi içe aktarma ---------- */
export function openPackImport(pack, onDone) {
  const sameName = pack.exam ? S.exams.find((e) => e.name.toLocaleLowerCase('tr') === String(pack.exam.name || '').toLocaleLowerCase('tr')) : null;
  const defTarget = sameName ? sameName.id : (pack.exam ? 'new' : activeExam()?.id);
  const groups = new Map();
  pack.notes.forEach((n, i) => { const k = n.subject || 'Genel'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push([n, i]); });
  const qCount = {};
  pack.questions.forEach((q) => { const k = q.subject || 'Genel'; qCount[k] = (qCount[k] || 0) + 1; });
  openModal({
    title: pack.title || 'Not paketi', wide: true,
    body: `
      <p class="mb-3 text-sm text-base-content/60">${[pack.notes.length && `${pack.notes.length} not`, pack.cards.length && `${pack.cards.length} bilgi kartı`, pack.questions.length && `${pack.questions.length} soru`, pack.facts.length && `${pack.facts.length} önemli bilgi`].filter(Boolean).join(', ')}. Mevcut verilerin silinmez; daha önce alınmış notlar ve aynı sorular atlanır.</p>
      <label class="block"><span class="field-label">Nereye eklensin?</span>
        <select class="select w-full" id="p-target">
          ${pack.exam && !sameName ? `<option value="new" ${defTarget === 'new' ? 'selected' : ''}>Yeni sınav oluştur: ${esc(pack.exam.name)}</option>` : ''}
          ${S.exams.map((e) => `<option value="${esc(e.id)}" ${e.id === defTarget ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
        </select></label>
      <p class="mt-1 text-xs text-base-content/50" id="p-hint"></p>
      <div class="mt-3 flex items-center gap-2"><span class="field-label mb-0 flex-1">Notlar</span>
        <button class="btn btn-xs btn-ghost" id="p-all">Tümünü seç</button><button class="btn btn-xs btn-ghost" id="p-none">Hiçbirini seçme</button></div>
      <div class="flex max-h-[45dvh] flex-col gap-2 overflow-y-auto pr-1">${[...groups].map(([g, list]) => `
        <details class="rounded-2xl border border-base-300/70" ${groups.size <= 2 ? 'open' : ''}>
          <summary class="flex cursor-pointer items-center gap-2 p-3">
            <input type="checkbox" class="checkbox checkbox-primary checkbox-sm" data-group="${esc(g)}" checked aria-label="${esc(g)} notlarının hepsi">
            <strong class="min-w-0 flex-1 truncate">${esc(g)}</strong><span class="badge badge-ghost badge-sm">${list.length} not</span>${qCount[g] ? `<span class="badge badge-ghost badge-sm">${qCount[g]} soru</span>` : ''}${icon('down', 'size-4 opacity-50')}</summary>
          <div class="flex flex-col gap-1 px-3 pb-3">${list.map(([n, i]) => `
            <label class="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" class="checkbox checkbox-xs" data-i="${i}" data-g="${esc(g)}" checked>
              <span class="min-w-0 flex-1 truncate">${esc(n.title)}</span></label>`).join('')}</div>
        </details>`).join('')}</div>
      ${pack.cards.length ? `<label class="mt-3 flex cursor-pointer items-center gap-2"><input type="checkbox" class="checkbox checkbox-primary checkbox-sm" id="p-cards" checked><span class="text-sm">Seçili derslerin bilgi kartlarını da ekle (${pack.cards.length})</span></label>` : ''}
      ${pack.questions.length ? `<label class="mt-2 flex cursor-pointer items-center gap-2"><input type="checkbox" class="checkbox checkbox-primary checkbox-sm" id="p-qs" checked><span class="text-sm">Seçili derslerin sorularını soru bankasına ekle (${pack.questions.length})</span></label>` : ''}
      ${pack.facts.length ? `<label class="mt-2 flex cursor-pointer items-center gap-2"><input type="checkbox" class="checkbox checkbox-primary checkbox-sm" id="p-facts" checked><span class="text-sm">Süre, sayı, tarih ve ceza listelerini de ekle (${pack.facts.length} bilgi)</span></label>` : ''}
      <div class="modal-action"><button class="btn btn-primary" id="p-go">${icon('download', 'size-4')} İçe aktar</button></div>`,
    onMount(el, close) {
      const q = (x) => el.querySelector(x);
      const hint = () => {
        const t = q('#p-target').value;
        q('#p-hint').textContent = t === 'new'
          ? `${pack.exam.subjects?.length || 0} dersli yeni bir sınav oluşturulur ve aktif sınav yapılır.`
          : 'Notlar, adı eşleşen derslere eklenir; eşleşmeyenler “Genel” olarak kaydedilir.';
      };
      q('#p-target').onchange = hint; hint();
      const all = (v) => el.querySelectorAll('[data-i], [data-group]').forEach((c) => { c.checked = v; c.indeterminate = false; });
      q('#p-all').onclick = () => all(true);
      q('#p-none').onclick = () => all(false);
      el.querySelectorAll('[data-group]').forEach((g) => {
        g.onclick = (e) => e.stopPropagation();
        g.onchange = () => el.querySelectorAll(`[data-g="${CSS.escape(g.dataset.group)}"]`).forEach((c) => { c.checked = g.checked; });
      });
      el.querySelectorAll('[data-i]').forEach((c) => {
        c.onchange = () => {
          const box = el.querySelector(`[data-group="${CSS.escape(c.dataset.g)}"]`);
          const items = [...el.querySelectorAll(`[data-g="${CSS.escape(c.dataset.g)}"]`)];
          box.checked = items.every((x) => x.checked);
          box.indeterminate = !box.checked && items.some((x) => x.checked);
        };
      });
      q('#p-go').onclick = async () => {
        const picked = new Set([...el.querySelectorAll('[data-i]:checked')].map((c) => +c.dataset.i));
        const withCards = !!q('#p-cards')?.checked;
        const withQs = !!q('#p-qs')?.checked;
        const withFacts = !!q('#p-facts')?.checked;
        if (!picked.size && !withCards && !withQs && !withFacts) { toast('En az bir şey seç', 'error'); return; }
        q('#p-go').disabled = true;
        try {
          const target = q('#p-target').value;
          const r = await importNotePack(pack, target, { notes: picked, cards: withCards, questions: withQs, facts: withFacts });
          if (target === 'new' || target !== activeExam()?.id) setActiveExam(r.exam.id);
          window.dispatchEvent(new Event('pusula:exams'));
          close();
          toast(`${[`${r.notes} not`, r.cards && `${r.cards} bilgi kartı`, r.questions && `${r.questions} soru`, r.facts && `${r.facts} önemli bilgi`].filter(Boolean).join(', ')} eklendi${r.updated ? `, ${r.updated} kayıt güncellendi` : ''}${r.skipped ? ` (${r.skipped} not zaten vardı)` : ''}`, 'ok');
          if (onDone) onDone(r);
        } catch (err) { q('#p-go').disabled = false; toast(err.message, 'error'); }
      };
    }
  });
}

function noteEditor(exam, note, onSaved) {
  const n = note || {};
  openModal({
    title: n.id ? 'Notu düzenle' : 'Yeni ders notu', wide: true,
    body: `
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="sm:col-span-2"><span class="field-label">Başlık</span><input class="input w-full" id="n-title" value="${esc(n.title || '')}" maxlength="140" placeholder="Örn. Hücre bölünmeleri özeti"></label>
        <label><span class="field-label">Ders</span><select class="select w-full" id="n-sub">${subjectOptions(exam, n.s, '<option value="">Genel</option>')}</select></label>
      </div>
      <label class="mt-3 block"><span class="field-label">Not <span class="font-normal text-base-content/50">— Markdown ve $LaTeX$ desteklenir</span></span>
        <textarea class="textarea h-64 w-full" id="n-text" placeholder="Notunu yaz ya da yapıştır…">${esc(n.text || '')}</textarea></label>
      <div class="mt-3 grid gap-3 sm:grid-cols-2">
        <label><span class="field-label">Kaynak <span class="font-normal text-base-content/50">(isteğe bağlı)</span></span><input class="input input-sm w-full" id="n-src" value="${esc(n.source?.name || '')}" maxlength="200" placeholder="Örn. Ünite 3 ders kitabı.pdf"></label>
        <label><span class="field-label">Kaynak bağlantısı <span class="font-normal text-base-content/50">(Drive vb.)</span></span><input class="input input-sm w-full" id="n-url" type="url" inputmode="url" value="${esc(n.source?.url || '')}" placeholder="https://drive.google.com/…"></label>
      </div>
      <div class="mt-2"><label class="btn btn-sm" for="n-file">${icon('upload', 'size-4')} Dosyadan ekle</label>
        <input id="n-file" type="file" accept="${ACCEPT}" multiple hidden></div>
      <div class="modal-action"><button class="btn btn-primary" id="n-save">${icon('save', 'size-4')} Kaydet</button></div>`,
    onMount(el, close) {
      el.querySelector('#n-file').onchange = async (e) => {
        const files = [...e.target.files]; e.target.value = '';
        const b = busy('Dosya okunuyor');
        try {
          const { text, names } = await readFilesInto(files, b);
          b.close();
          const ta = el.querySelector('#n-text');
          ta.value = (ta.value + '\n\n' + text).trim();
          if (!el.querySelector('#n-title').value && files[0]) el.querySelector('#n-title').value = files[0].name.replace(/\.[^.]+$/, '');
          const src = el.querySelector('#n-src');
          src.value = [src.value, ...names].filter(Boolean).join(', ').slice(0, 200);
        } catch (err) { b.close(); toast(err.message, 'error'); }
      };
      el.querySelector('#n-save').onclick = async () => {
        const text = el.querySelector('#n-text').value.trim();
        if (!text) { toast('Not boş olamaz', 'error'); return; }
        const url = el.querySelector('#n-url').value.trim();
        if (url && !/^https?:\/\//i.test(url)) { toast('Kaynak bağlantısı http:// ya da https:// ile başlamalı', 'error'); return; }
        const srcName = el.querySelector('#n-src').value.trim();
        const source = srcName || url ? { name: srcName, url, kind: n.source?.kind === 'file' && !url ? 'file' : undefined } : null;
        const saved = await saveNote({ ...n, examId: exam.id, title: el.querySelector('#n-title').value || 'Adsız not', s: el.querySelector('#n-sub').value, text, source });
        close(); toast('Not kaydedildi', 'ok');
        if (onSaved) onSaved(saved);
      };
    }
  });
}

function noteView(view, exam, id) {
  const note = notesOf(exam.id).find((n) => n.id === id);
  if (!note) { go('icerik/notlar'); return; }
  const ai = aiReady();
  view.innerHTML = `
    <a href="#/icerik/notlar" class="btn btn-ghost btn-sm -ml-2 mb-2">${icon('arrowLeft', 'size-4')} Ders notları</a>
    <div class="mb-3 flex flex-wrap items-start gap-2">
      <div class="min-w-0 flex-1"><h1 class="page-title">${esc(note.title)}</h1>
        <p class="page-sub">${note.s ? esc(subjectOf(exam, note.s).name) + ' · ' : ''}${new Date(note.updatedAt).toLocaleDateString('tr-TR')}</p></div>
      <button class="btn btn-sm" id="edit">${icon('edit', 'size-4')} Düzenle</button>
      <button class="btn btn-sm btn-ghost text-error" id="del" aria-label="Notu sil">${icon('trash', 'size-4')}</button>
    </div>
    <div class="mb-4 flex flex-wrap gap-2">
      <button class="btn btn-sm btn-soft btn-primary" id="sum" ${ai ? '' : 'disabled'}>${icon('spark', 'size-4')} Özet çıkar</button>
      <button class="btn btn-sm btn-soft btn-primary" id="gen" ${ai ? '' : 'disabled'}>${icon('wand', 'size-4')} Bu nottan soru üret</button>
      <button class="btn btn-sm btn-soft btn-primary" id="cards" ${ai ? '' : 'disabled'}>${icon('cards', 'size-4')} Bilgi kartı üret</button>
    </div>
    ${ai ? '' : `<p class="mb-4 text-sm text-base-content/60">${aiHint}</p>`}
    ${sourceBox(note.source)}
    <article class="panel prose-p">${rich(note.text)}</article>`;

  view.querySelector('#edit').onclick = () => noteEditor(exam, note, () => noteView(view, exam, id));
  view.querySelector('#del').onclick = async () => {
    if (!await confirmDialog('Bu not silinecek.', { okText: 'Sil', danger: true })) return;
    await deleteNote(id); toast('Not silindi'); go('icerik/notlar');
  };
  view.querySelector('#sum').onclick = async () => {
    const b = busy('Not özetleniyor');
    try {
      const text = await summarizeNote(note, exam, b.signal);
      b.close();
      openModal({
        title: 'Özet', wide: true,
        body: `<div class="prose-p">${rich(text)}</div><div class="modal-action"><button class="btn btn-primary" id="keep">${icon('save', 'size-4')} Yeni not olarak kaydet</button></div>`,
        onMount(el, close) {
          el.querySelector('#keep').onclick = async () => { await saveNote({ examId: exam.id, s: note.s, title: `Özet: ${note.title}`, text, source: note.source }); close(); toast('Özet kaydedildi', 'ok'); };
        }
      });
    } catch (err) { b.close(); toast(err.message, 'error'); }
  };
  view.querySelector('#gen').onclick = () => openGenerate(exam, { sid: note.s, note });
  view.querySelector('#cards').onclick = async () => {
    const b = busy('Bilgi kartları hazırlanıyor');
    try {
      const cards = await noteToCards(note, 12, b.signal);
      const n = await addCards(exam.id, cards);
      b.close();
      toast(n ? `${n} bilgi kartı eklendi` : 'Yeni kart üretilemedi', n ? 'ok' : '');
    } catch (err) { b.close(); toast(err.message, 'error'); }
  };
}

/* ================= Soru bankası ================= */
function questionsTab(el, exam) {
  const all = questionsOf(exam.id);
  const ai = aiReady();
  const state = { sid: '', text: '', shown: 25 };
  const shortage = exam.subjects.reduce((n, s) => n + Math.max(0, s.count - questionsOf(exam.id, s.id).length), 0);

  el.innerHTML = `
    <div class="list-card">
      <button class="list-row" id="imp"><span class="list-ico bg-accent/20 text-accent-content">${icon('upload', 'size-[18px]')}</span>
        <span class="min-w-0 flex-1"><span class="row-title">Soru ekle</span><span class="row-sub">Çıkmış ya da kendi soruların: metin, PDF, Word, fotoğraf</span></span>${icon('right', 'size-4 opacity-40')}</button>
      <button class="list-row" id="gen"><span class="list-ico bg-primary/10 text-primary">${icon('wand', 'size-[18px]')}</span>
        <span class="min-w-0 flex-1"><span class="row-title">AI ile soru üret</span><span class="row-sub">Ders ve konu seç, sınav tarzında özgün sorular</span></span>${icon('right', 'size-4 opacity-40')}</button>
      <button class="list-row" id="bulk"><span class="list-ico bg-secondary/10 text-secondary">${icon('zap', 'size-[18px]')}</span>
        <span class="min-w-0 flex-1"><span class="row-title">Dağılıma göre tamamla</span><span class="row-sub">${shortage ? `Tam deneme için ${shortage} soru eksik` : 'Tam deneme için yeterli soru var'}</span></span>${icon('right', 'size-4 opacity-40')}</button>
    </div>
    ${ai ? '' : `<p class="mt-2 px-1 text-[13px] text-base-content/60">${aiHint} AI olmadan da soru ekleyebilirsin.</p>`}

    <details class="panel mt-3 !p-0">
      <summary class="flex cursor-pointer items-center gap-2 px-3.5 py-3 text-[0.9375rem] font-semibold"><span class="flex-1">Ders bazında doluluk</span>${icon('down', 'size-4 opacity-50')}</summary>
      <div class="overflow-x-auto px-2 pb-2"><table class="table table-sm">
      <thead><tr><th>Ders</th><th class="text-right">Sınavda</th><th class="text-right">Bankada</th><th>Doluluk</th></tr></thead>
      <tbody>${exam.subjects.map((s) => {
        const have = questionsOf(exam.id, s.id).length;
        const p = s.count ? Math.min(100, pct(have, s.count)) : (have ? 100 : 0);
        return `<tr><td>${esc(s.name)}</td><td class="text-right">${s.count}</td><td class="text-right font-bold">${have}</td>
          <td class="w-32"><progress class="progress ${p >= 100 ? 'progress-success' : 'progress-primary'} w-full" value="${p}" max="100"></progress></td></tr>`;
      }).join('')}</tbody></table></div></details>

    <div class="mt-7 mb-3 flex flex-wrap items-center gap-2">
      <h2 class="flex-1 text-lg font-bold">Sorular <span class="badge badge-ghost">${all.length}</span></h2>
      <select class="select select-sm w-auto" id="f-sub">${subjectOptions(exam, '', '<option value="">Tüm dersler</option>')}</select>
      <label class="input input-sm w-44">${icon('search', 'size-4 opacity-50')}<input type="search" id="f-text" placeholder="Ara…"></label>
    </div>
    <div id="qlist"></div>`;

  const list = el.querySelector('#qlist');
  function renderList() {
    const t = state.text.toLocaleLowerCase('tr');
    const rows = questionsOf(exam.id, state.sid || undefined).filter((q) => !t || (q.q + ' ' + q.t).toLocaleLowerCase('tr').includes(t)).slice().reverse();
    if (!rows.length) { list.innerHTML = empty('fileQ', 'Soru bulunamadı', all.length ? 'Filtreyi değiştir.' : 'Yukarıdan soru ekleyebilir ya da ürettirebilirsin.'); return; }
    list.innerHTML = `<div class="flex flex-col gap-2">${rows.slice(0, state.shown).map((q) => `
      <details class="panel !p-0">
        <summary class="flex cursor-pointer items-start gap-2 p-3.5">
          <span class="min-w-0 flex-1"><span class="line-clamp-2">${esc(q.q.slice(0, 200))}</span>
            <span class="mt-1 flex flex-wrap gap-1"><span class="badge badge-ghost badge-sm">${esc(subjectOf(exam, q.s).name)}</span>${q.t ? `<span class="badge badge-ghost badge-sm">${esc(q.t)}</span>` : ''}<span class="badge badge-outline badge-sm opacity-70">${ORIGIN[q.origin] || 'Elle'}${q.year ? ' · ' + esc(q.year) : ''}</span></span></span>
          ${icon('down', 'size-4 mt-1 opacity-50')}</summary>
        <div class="px-3.5 pb-3.5">
          <div class="prose-p mb-2">${rich(q.q)}</div>
          <ol class="mb-2 flex flex-col gap-1">${q.o.map((o, k) => `<li class="flex gap-2 rounded-lg px-2 py-1 ${k === q.a ? 'bg-success/15 font-semibold' : ''}"><span>${LETTERS[k]})</span><span>${richInline(o)}</span></li>`).join('')}</ol>
          ${q.e ? `<div class="prose-p rounded-xl bg-base-200 p-3 text-sm">${rich(q.e)}</div>` : ''}
          <button class="btn btn-xs btn-ghost mt-2 text-error" data-del="${esc(q.id)}">${icon('trash', 'size-3.5')} Soruyu sil</button>
        </div></details>`).join('')}</div>
      ${rows.length > state.shown ? `<button class="btn btn-sm mt-3 w-full" id="more">Daha fazla göster (${rows.length - state.shown})</button>` : ''}
      ${state.sid && rows.length ? `<button class="btn btn-xs btn-ghost mt-3 text-error" id="del-all">Bu dersteki ${rows.length} soruyu sil</button>` : ''}`;
    list.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { await deleteQuestions([b.dataset.del]); toast('Soru silindi'); renderList(); }; });
    const more = list.querySelector('#more'); if (more) more.onclick = () => { state.shown += 25; renderList(); };
    const delAll = list.querySelector('#del-all');
    if (delAll) delAll.onclick = async () => {
      if (!await confirmDialog(`${rows.length} soru silinecek.`, { okText: 'Sil', danger: true })) return;
      await deleteQuestions(rows.map((q) => q.id)); toast('Sorular silindi'); questionsTab(el, exam);
    };
  }
  renderList();

  const refresh = () => questionsTab(el, exam);
  el.querySelector('#f-sub').onchange = (e) => { state.sid = e.target.value; state.shown = 25; renderList(); };
  el.querySelector('#f-text').oninput = (e) => { state.text = e.target.value; state.shown = 25; renderList(); };
  el.querySelector('#imp').onclick = () => openImport(exam, refresh);
  el.querySelector('#gen').onclick = () => openGenerate(exam, { onDone: refresh });
  el.querySelector('#bulk').onclick = async () => {
    if (!aiReady()) { toast('Önce AI asistanı kurmalısın', 'error'); go('asistan/ayarlar'); return; }
    const plan = exam.subjects.map((s) => ({ subject: s, count: Math.max(0, s.count - questionsOf(exam.id, s.id).length) })).filter((p) => p.count > 0);
    if (!plan.length) { toast('Tüm derslerde tam deneme için yeterli soru var', 'ok'); return; }
    const total = plan.reduce((n, p) => n + p.count, 0);
    if (!await confirmDialog(`${plan.length} ders için toplam ${total} soru üretilecek. Bu işlem birkaç dakika sürebilir ve ücretsiz katmanın dakikalık sınırına takılabilir.`, { okText: 'Üretmeye başla', title: 'Dağılıma göre tamamla' })) return;
    const added = await generateInto(exam, plan);
    if (added) toast(`${added} soru üretildi ve bankaya eklendi`, 'ok');
    refresh();
  };
}

/** Plan: [{ subject, count }] → soruları toplu üretip bankaya ekler. Eklenen soru sayısını döndürür. */
export async function generateInto(exam, plan, { difficulty = 'karisik' } = {}) {
  const total = plan.reduce((n, p) => n + p.count, 0);
  const b = busy('Sorular üretiliyor');
  let added = 0;
  try {
    for (const p of plan) {
      let need = p.count, tries = Math.ceil(p.count / 10) + 1;
      const notesText = notesOf(exam.id).filter((n) => n.s === p.subject.id).map((n) => `# ${n.title}\n${n.text}`).join('\n\n');
      while (need > 0 && tries-- > 0) {
        if (b.signal.aborted) return added;
        const n = Math.min(10, need);
        b.update(`${p.subject.name}: ${n} soru hazırlanıyor (${added}/${total})`, added / total);
        const samples = questionsOf(exam.id, p.subject.id).filter((q) => q.origin !== 'ai').slice(-3);
        const qs = await generateQuestions({ exam, subject: p.subject, count: n, difficulty, notesText, samples, signal: b.signal });
        const got = await addQuestions(exam.id, qs, 'ai');
        added += got; need -= got;
        if (!got) break;
      }
    }
  } catch (err) {
    if (!b.signal.aborted) toast(err.message, 'error');
  } finally { b.close(); }
  return added;
}

/* ---------- Önizleme: seçilenleri bankaya ekle ---------- */
function previewQuestions(exam, list, origin, onDone) {
  const valid = list.filter((q) => q && String(q.q || '').trim() && Array.isArray(q.o) && q.o.length >= 2 && q.a >= 0 && q.a < q.o.length);
  if (!valid.length) { toast('Geçerli soru bulunamadı', 'error'); return; }
  openModal({
    title: `${valid.length} soru hazır`, wide: true,
    body: `
      <p class="mb-3 text-sm text-base-content/60">Eklemek istemediklerinin işaretini kaldır. ${origin === 'ai' ? 'Yapay zekâ hata yapabilir; soruları ve cevapları gözden geçir.' : ''}</p>
      <div class="flex max-h-[55dvh] flex-col gap-2 overflow-y-auto pr-1">${valid.map((q, i) => `
        <label class="flex cursor-pointer gap-3 rounded-2xl border border-base-300/70 p-3">
          <input type="checkbox" class="checkbox checkbox-primary checkbox-sm mt-1" data-i="${i}" checked>
          <span class="min-w-0 flex-1 text-sm">
            <span class="mb-1 flex flex-wrap gap-1"><span class="badge badge-ghost badge-sm">${esc(subjectOf(exam, q.s).name)}</span>${q.t ? `<span class="badge badge-ghost badge-sm">${esc(q.t)}</span>` : ''}</span>
            <span class="prose-p block">${rich(q.q)}</span>
            <span class="mt-1.5 flex flex-col gap-0.5">${q.o.map((o, k) => `<span class="${k === +q.a ? 'font-semibold text-success' : ''}">${LETTERS[k]}) ${richInline(o)}</span>`).join('')}</span>
            ${q.e ? `<span class="prose-p mt-1.5 block text-base-content/60">${rich(q.e)}</span>` : ''}
          </span></label>`).join('')}</div>
      <div class="modal-action"><button class="btn btn-primary" id="add">${icon('plus', 'size-4')} Seçilenleri bankaya ekle</button></div>`,
    onMount(el, close) {
      el.querySelector('#add').onclick = async () => {
        const picked = [...el.querySelectorAll('[data-i]:checked')].map((c) => valid[+c.dataset.i]);
        const n = await addQuestions(exam.id, picked, origin);
        close();
        toast(n ? `${n} soru bankaya eklendi` : 'Yeni soru eklenmedi (aynı sorular zaten var)', n ? 'ok' : '');
        if (onDone) onDone(n);
      };
    }
  });
}

/* ---------- AI ile soru üret ---------- */
export function openGenerate(exam, { sid, topic, note, onDone } = {}) {
  if (!aiReady()) {
    openModal({ title: 'AI ile soru üret', body: `<p>${aiHint}</p><div class="modal-action"><a class="btn btn-primary" href="#/asistan/ayarlar" onclick="this.closest('dialog').close()">Asistan ayarları</a></div>` });
    return;
  }
  const state = { sid: exam.subjects.some((s) => s.id === sid) ? sid : exam.subjects[0]?.id, topics: new Set(topic ? [topic] : []), count: 10, difficulty: 'karisik' };
  openModal({
    title: 'AI ile soru üret', wide: true,
    body: '<div id="g"></div>',
    onMount(el, close) {
      const g = el.querySelector('#g');
      const draw = () => {
        const subject = subjectOf(exam, state.sid);
        const topics = topicsOf(exam, state.sid);
        const subjectNotes = note ? [note] : notesOf(exam.id).filter((n) => n.s === state.sid);
        g.innerHTML = `
          <label class="block"><span class="field-label">Ders</span><select class="select w-full" id="g-sub">${subjectOptions(exam, state.sid)}</select></label>
          ${topics.length ? `<div class="mt-3"><span class="field-label">Konular <span class="font-normal text-base-content/50">— seçmezsen tüm konulardan</span></span>
            <div class="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">${topics.map((t) => `<button class="btn btn-xs ${state.topics.has(t) ? 'btn-primary' : 'btn-ghost border-base-300'}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>` : ''}
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <div><span class="field-label">Soru sayısı</span><div class="join">${[5, 10, 15, 20].map((n) => `<button class="btn join-item btn-sm ${state.count === n ? 'btn-primary' : ''}" data-n="${n}">${n}</button>`).join('')}</div></div>
            <label><span class="field-label">Zorluk</span><select class="select select-sm w-full" id="g-diff">
              ${[['karisik', 'Karışık'], ['kolay', 'Kolay'], ['orta', 'Orta'], ['zor', 'Zor']].map(([v, l]) => `<option value="${v}" ${state.difficulty === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          </div>
          ${subjectNotes.length ? `<label class="mt-3 flex cursor-pointer items-center gap-2"><input type="checkbox" class="checkbox checkbox-primary checkbox-sm" id="g-notes" checked>
            <span class="text-sm">${note ? `“${esc(note.title)}” notuna dayansın` : `Ders notlarıma dayansın (${subjectNotes.length} not)`}</span></label>` : ''}
          <p class="mt-3 text-xs text-base-content/50">Sorular ${esc(exam.short)} tarzında, ${exam.options} şıklı ve özgün üretilir; çıkmış sorular kopyalanmaz. Bankadaki soruların tarzı örnek alınır.</p>
          <div class="modal-action"><button class="btn btn-primary" id="g-go">${icon('wand', 'size-4')} ${state.count} soru üret</button></div>`;
        g.querySelector('#g-sub').onchange = (e) => { state.sid = e.target.value; state.topics.clear(); draw(); };
        g.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { const t = b.dataset.t; if (state.topics.has(t)) state.topics.delete(t); else state.topics.add(t); draw(); }; });
        g.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => { state.count = +b.dataset.n; draw(); }; });
        g.querySelector('#g-diff').onchange = (e) => { state.difficulty = e.target.value; };
        g.querySelector('#g-go').onclick = async () => {
          const useNotes = g.querySelector('#g-notes')?.checked;
          const notesText = useNotes ? subjectNotes.map((n) => `# ${n.title}\n${n.text}`).join('\n\n') : '';
          const b = busy('Sorular üretiliyor');
          b.update(`${subject.name} · ${state.count} soru hazırlanıyor…`);
          try {
            const batches = [];
            for (let left = state.count; left > 0; left -= 10) batches.push(Math.min(10, left));
            const out = [];
            for (let i = 0; i < batches.length; i++) {
              if (batches.length > 1) b.update(`${subject.name} · ${out.length}/${state.count} soru hazır…`, out.length / state.count);
              const samples = questionsOf(exam.id, state.sid).filter((q) => q.origin !== 'ai').slice(-3);
              out.push(...await generateQuestions({ exam, subject, topics: [...state.topics], count: batches[i], difficulty: state.difficulty, notesText, samples, signal: b.signal }));
            }
            b.close(); close();
            previewQuestions(exam, out, 'ai', onDone);
          } catch (err) { b.close(); if (!b.signal.aborted) toast(err.message, 'error'); }
        };
      };
      draw();
    }
  });
}

/* ---------- Çıkmış soru / kendi sorularını ekle ---------- */
export function openImport(exam, onDone) {
  const ai = aiReady();
  openModal({
    title: 'Soru ekle', wide: true,
    body: `
      <div class="tabs tabs-border">
        <input type="radio" name="imp" class="tab" aria-label="Metin / dosya" checked>
        <div class="tab-content pt-4">
          <p class="mb-3 text-sm text-base-content/60">Çıkmış soruları ya da elindeki deneme sorularını yapıştır veya dosya yükle. ${ai ? 'AI soruları ayrıştırır, derse/konuya atar ve çözüm yazar.' : ''}</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <label><span class="field-label">Ders</span><select class="select select-sm w-full" id="i-sub">${subjectOptions(exam, '', ai ? '<option value="">Otomatik (AI belirlesin)</option>' : '')}</select></label>
            <label><span class="field-label">Yıl / kaynak <span class="font-normal text-base-content/50">(isteğe bağlı)</span></span><input class="input input-sm w-full" id="i-year" placeholder="Örn. 2025 çıkmış" maxlength="20"></label>
          </div>
          <textarea class="textarea mt-3 h-44 w-full font-mono text-sm" id="i-text" placeholder="1) Soru metni&#10;A) şık&#10;B) şık&#10;C) şık&#10;D) şık&#10;Cevap: B&#10;Çözüm: … (isteğe bağlı)&#10;&#10;2) …&#10;&#10;Cevap anahtarı: 1-B 2-D"></textarea>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <label class="btn btn-sm" for="i-file">${icon('upload', 'size-4')} Dosya seç (PDF, Word, fotoğraf)</label>
            <input id="i-file" type="file" accept="${ACCEPT}" multiple hidden>
          </div>
          <div class="modal-action flex-wrap">
            <button class="btn" id="i-plain">Biçimli metni içe aktar</button>
            <button class="btn btn-primary" id="i-ai" ${ai ? '' : 'disabled'}>${icon('wand', 'size-4')} AI ile ayrıştır</button>
          </div>
          <p class="text-xs text-base-content/50">“Biçimli metin”: yukarıdaki örnekteki gibi numaralı soru, harfli şıklar ve “Cevap:” satırı (ya da sonda cevap anahtarı). ${ai ? '' : aiHint}</p>
          <p class="mt-1 text-xs text-base-content/50">Yüklediğin sorular yalnızca bu cihazda, kişisel çalışman için saklanır.</p>
        </div>

        <input type="radio" name="imp" class="tab" aria-label="Tek soru">
        <div class="tab-content pt-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <label><span class="field-label">Ders</span><select class="select select-sm w-full" id="m-sub">${subjectOptions(exam)}</select></label>
            <label><span class="field-label">Konu</span><input class="input input-sm w-full" id="m-topic" list="m-topics" placeholder="isteğe bağlı"><datalist id="m-topics"></datalist></label>
          </div>
          <label class="mt-3 block"><span class="field-label">Soru</span><textarea class="textarea h-24 w-full" id="m-q"></textarea></label>
          <div class="mt-3 flex flex-col gap-2">${Array.from({ length: exam.options }, (_, k) => `
            <label class="flex items-center gap-2"><input type="radio" name="m-a" class="radio radio-primary radio-sm" value="${k}" ${k === 0 ? 'checked' : ''} aria-label="${LETTERS[k]} doğru cevap">
              <span class="w-5 font-bold">${LETTERS[k]}</span><input class="input input-sm flex-1" data-o="${k}" placeholder="${LETTERS[k]} şıkkı"></label>`).join('')}</div>
          <p class="mt-1 text-xs text-base-content/50">Doğru şıkkın yanındaki yuvarlağı işaretle.</p>
          <label class="mt-3 block"><span class="field-label">Çözüm <span class="font-normal text-base-content/50">(isteğe bağlı)</span></span><textarea class="textarea h-20 w-full" id="m-e"></textarea></label>
          <div class="modal-action"><button class="btn btn-primary" id="m-add">${icon('plus', 'size-4')} Soruyu ekle</button></div>
        </div>

        <input type="radio" name="imp" class="tab" aria-label="JSON">
        <div class="tab-content pt-4">
          <p class="mb-2 text-sm text-base-content/60">Toplu aktarım için JSON dizisi. Alanlar: <code>s</code> (ders id’si), <code>t</code> (konu), <code>q</code>, <code>o</code> (şıklar), <code>a</code> (doğru şıkkın 0’dan başlayan sırası), <code>e</code> (çözüm).</p>
          <p class="mb-2 text-xs text-base-content/50">Ders id’leri: ${exam.subjects.map((s) => `<code>${esc(s.id)}</code> ${esc(s.name)}`).join(' · ')}</p>
          <textarea class="textarea h-44 w-full font-mono text-sm" id="j-text" placeholder='[{"s":"${esc(exam.subjects[0]?.id || 'ders')}","t":"Konu","q":"Soru?","o":["A","B","C","D"],"a":1,"e":"Çözüm"}]'></textarea>
          <div class="modal-action"><button class="btn btn-primary" id="j-add">İçe aktar</button></div>
        </div>
      </div>`,
    onMount(el, close) {
      const q = (s) => el.querySelector(s);
      const done = (n) => { if (onDone) onDone(n); };
      const fillTopics = () => { q('#m-topics').innerHTML = topicsOf(exam, q('#m-sub').value).map((t) => `<option value="${esc(t)}">`).join(''); };
      q('#m-sub').onchange = fillTopics; fillTopics();

      q('#i-file').onchange = async (e) => {
        const files = [...e.target.files]; e.target.value = '';
        const b = busy('Dosya okunuyor');
        try { const { text } = await readFilesInto(files, b); b.close(); q('#i-text').value = (q('#i-text').value + '\n\n' + text).trim(); }
        catch (err) { b.close(); toast(err.message, 'error'); }
      };

      q('#i-plain').onclick = () => {
        const sid = q('#i-sub').value || exam.subjects[0]?.id;
        const { questions, skipped } = parsePlainQuestions(q('#i-text').value);
        if (!questions.length) { toast('Bu biçimde soru bulunamadı. Örnekteki biçimi kullan ya da AI ile ayrıştır.', 'error'); return; }
        if (skipped) toast(`${skipped} soru cevabı bulunamadığı için atlandı`);
        const year = q('#i-year').value.trim();
        close();
        previewQuestions(exam, questions.map((x) => ({ ...x, s: sid, t: '', year })), 'import', done);
      };

      q('#i-ai').onclick = async () => {
        const text = q('#i-text').value.trim();
        if (text.length < 20) { toast('Önce soruları yapıştır ya da dosya seç', 'error'); return; }
        const b = busy('Sorular ayrıştırılıyor');
        try {
          const list = await parsePastQuestions({
            exam, text, year: q('#i-year').value.trim(), subjectId: q('#i-sub').value, signal: b.signal,
            onProgress: (i, n) => b.update(n > 1 ? `Bölüm ${i + 1}/${n} işleniyor…` : 'AI soruları inceliyor…', n > 1 ? i / n : undefined)
          });
          b.close(); close();
          previewQuestions(exam, list, 'import', done);
        } catch (err) { b.close(); if (!b.signal.aborted) toast(err.message, 'error'); }
      };

      q('#m-add').onclick = async () => {
        const o = [...el.querySelectorAll('[data-o]')].map((i) => i.value.trim());
        const a = +el.querySelector('[name="m-a"]:checked').value;
        const filled = o.filter(Boolean);
        if (!q('#m-q').value.trim() || filled.length < 2 || !o[a]) { toast('Soru metni, en az iki şık ve doğru cevap gerekli', 'error'); return; }
        const n = await addQuestions(exam.id, [{ s: q('#m-sub').value, t: q('#m-topic').value, q: q('#m-q').value, o: filled, a: filled.indexOf(o[a]), e: q('#m-e').value }], 'manual');
        if (!n) { toast('Bu soru zaten bankada', 'error'); return; }
        toast('Soru eklendi', 'ok');
        q('#m-q').value = ''; q('#m-e').value = ''; el.querySelectorAll('[data-o]').forEach((i) => { i.value = ''; });
        q('#m-q').focus(); done(1);
      };

      q('#j-add').onclick = async () => {
        let data;
        try { data = parseJSON(q('#j-text').value); } catch (e) { toast('JSON okunamadı. Biçimi kontrol et.', 'error'); return; }
        const list = (Array.isArray(data) ? data : data.questions || []).map((x) => ({
          s: exam.subjects.some((s) => s.id === (x.s || x.subject)) ? (x.s || x.subject) : exam.subjects[0]?.id,
          t: x.t || x.topic || '', q: x.q, o: x.o, a: x.a, e: x.e || '', year: x.year
        }));
        close();
        previewQuestions(exam, list, 'import', done);
      };
    }
  });
}
