/* Pusula — "Önemli bilgiler": derse özel süre · sayı · tarih · ceza listesi, arama ve kendini sına */
import { factsOf, subjectOf, FACT_CATS } from '../lib/db.js';
import { icon, esc, empty, toast } from '../lib/ui.js';
import { groupBy, subjectDot } from './common.js';

const CAT = Object.fromEntries(FACT_CATS.map((c) => [c.id, c]));
const TONE = { sure: 'text-info', sayi: 'text-primary', tarih: 'text-secondary', ceza: 'text-error', dikkat: 'tone-warn' };

export function factsTab(el, exam, { sid = '' } = {}) {
  const all = factsOf(exam.id);
  // Çok dersli sınavda hepsini birden açmak çok uzun bir sayfa yapar: ilk bilgili ders seçili gelir.
  const firstWith = exam.subjects.find((s) => all.some((f) => f.s === s.id))?.id || '';
  const state = { sid: exam.subjects.some((s) => s.id === sid) ? sid : (all.length > 60 ? firstWith : ''), cat: '', text: '', quiz: false };

  if (!all.length) {
    el.innerHTML = empty('zap', 'Henüz önemli bilgi yok',
      'Süre, sayı, tarih ve ceza listeleri, sınav paketiyle birlikte gelir. Notlar ve Sorular → Ders notları → “Not paketi içe aktar” ile bir paket yükle.');
    return;
  }

  const withFacts = exam.subjects.filter((s) => all.some((f) => f.s === s.id));
  const orphan = all.some((f) => !exam.subjects.some((s) => s.id === f.s));

  el.innerHTML = `
    <div class="no-print mb-2 flex flex-wrap items-center gap-2">
      <select class="select h-10 min-w-0 flex-1 basis-full font-semibold sm:basis-auto sm:max-w-sm" id="f-sub" aria-label="Ders">
        <option value="" ${state.sid ? '' : 'selected'}>Tüm dersler (${all.length})</option>
        ${withFacts.map((s) => `<option value="${esc(s.id)}" ${s.id === state.sid ? 'selected' : ''}>${esc(s.name)} (${all.filter((f) => f.s === s.id).length})</option>`).join('')}
        ${orphan ? `<option value="-">Genel (${all.filter((f) => !exam.subjects.some((s) => s.id === f.s)).length})</option>` : ''}
      </select>
      <label class="input h-10 min-w-0 flex-1 sm:w-56 sm:flex-none">${icon('search', 'size-4 opacity-50')}<input type="search" id="f-text" placeholder="Ara…" aria-label="Bilgilerde ara"></label>
      <label class="btn h-10 gap-1.5 border-base-300 px-3 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-primary"><input type="checkbox" class="hidden" id="f-quiz">${icon('eye', 'size-4')} Sına</label>
      <button class="btn btn-ghost h-10 px-3" id="f-print" aria-label="Yazdır ya da PDF olarak kaydet">${icon('file', 'size-4')}</button>
    </div>
    <div class="no-print chips mb-3" id="f-cats" role="tablist" aria-label="Kategori"></div>
    <div id="f-list"></div>`;

  const q = (s) => el.querySelector(s);
  const inSubject = (f) => (!state.sid ? true : state.sid === '-' ? !exam.subjects.some((s) => s.id === f.s) : f.s === state.sid);

  function drawCats() {
    const base = all.filter(inSubject);
    q('#f-cats').innerHTML = [{ id: '', label: 'Hepsi' }, ...FACT_CATS].map((c) => {
      const n = c.id ? base.filter((f) => f.cat === c.id).length : base.length;
      if (c.id && !n) return '';
      return `<button class="chip ${state.cat === c.id ? 'on' : ''}" data-cat="${c.id}" role="tab">${c.icon ? icon(c.icon, `size-3.5 ${state.cat === c.id ? '' : TONE[c.id]}`) : ''}${esc(c.label)} <span class="opacity-60">${n}</span></button>`;
    }).join('');
    q('#f-cats').querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { state.cat = b.dataset.cat; drawCats(); drawList(); }; });
  }

  function row(f) {
    const c = CAT[f.cat];
    const hide = state.quiz && f.cat !== 'dikkat';
    const warn = f.cat === 'dikkat';
    // Kısa değer sağda (ezber tablosu gibi), uzun değer başlığın altında tam genişlikte
    const short = f.v.length <= 26;
    const val = `<button type="button" class="fact-val ${short ? 'max-w-[45%] shrink-0 text-right' : 'mt-1 block w-full text-left'} text-[0.875rem] font-bold leading-snug ${warn ? 'tone-warn' : 'text-primary'} ${hide ? 'fact-hidden' : ''}" ${hide ? 'aria-label="Cevabı göster"' : 'tabindex="-1"'}>${esc(f.v)}</button>`;
    return `<li class="fact-row flex items-start gap-3 py-2.5 ${warn ? '-mx-3.5 bg-warning/10 px-3.5' : ''}">
      <div class="min-w-0 flex-1">
        <div class="text-[0.875rem] font-medium leading-snug">${esc(f.k)}</div>
        ${short ? '' : val}
        <div class="mt-1 text-[11.5px] font-semibold leading-tight"><span class="${TONE[f.cat] || ''}">${icon(c?.icon || 'info', 'inline size-3 -mt-0.5')} ${esc(c?.label || '')}</span>${f.ref ? `<span class="text-base-content/60"> · ${esc(f.ref)}</span>` : ''}</div>
      </div>
      ${short ? val : ''}
    </li>`;
  }

  function drawList() {
    const t = state.text.toLocaleLowerCase('tr');
    const rows = all.filter((f) => inSubject(f) && (!state.cat || f.cat === state.cat)
      && (!t || (f.k + ' ' + f.v + ' ' + f.ref + ' ' + (f.topic || '')).toLocaleLowerCase('tr').includes(t)));
    const list = q('#f-list');
    if (!rows.length) { list.innerHTML = empty('search', 'Eşleşen bilgi yok', 'Aramayı ya da filtreyi değiştir.'); return; }
    const bySubject = groupBy(rows, (f) => f.s);
    list.innerHTML = [...bySubject].map(([sid, fs]) => {
      const subj = exam.subjects.find((s) => s.id === sid);
      const byTopic = groupBy(fs, (f) => f.topic || '');
      return `<section class="panel mb-3 !p-0 overflow-hidden">
        <header class="flex items-center gap-2.5 border-b border-base-300/70 bg-base-200/40 px-3.5 py-2.5">${subj ? subjectDot(subj, 'size-7 text-[11px]') : ''}
          <h3 class="min-w-0 flex-1 truncate text-sm font-bold">${esc(subj ? subj.name : 'Genel')}</h3><span class="text-xs font-semibold text-base-content/60">${fs.length} bilgi</span></header>
        <div class="px-3.5">${[...byTopic].map(([topic, items]) => `
          ${topic ? `<h4 class="mt-2.5 text-[11px] font-bold uppercase tracking-wide text-base-content/60">${esc(topic)}</h4>` : ''}
          <ul class="divide-y divide-base-300/60">${items.map(row).join('')}</ul>`).join('')}</div></section>`;
    }).join('');
    list.querySelectorAll('.fact-hidden').forEach((b) => { b.onclick = () => b.classList.remove('fact-hidden'); });
  }

  q('#f-sub').onchange = (e) => { state.sid = e.target.value; state.cat = ''; drawCats(); drawList(); };
  q('#f-text').oninput = (e) => { state.text = e.target.value; drawList(); };
  q('#f-quiz').onchange = (e) => { state.quiz = e.target.checked; drawList(); if (state.quiz) toast('Cevaplar gizlendi: görmek için üstüne dokun'); };
  q('#f-print').onclick = () => window.print();
  drawCats(); drawList();
}
