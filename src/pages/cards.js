/* Pusula — bilgi kartları. Zamanlama: FSRS (Anki'nin kullandığı aralıklı tekrar algoritması, ts-fsrs). */
import { fsrs, createEmptyCard, Rating } from 'ts-fsrs';
import { S, activeExam, cardsOf, addCards, deleteCard, subjectOf, saveProgress, today } from '../lib/db.js';
import { icon, esc, richInline, shuffle, toast, openModal, confirmDialog, empty, pct } from '../lib/ui.js';
import { noExam, colorDot } from './common.js';

const scheduler = fsrs();
const revive = (c) => (c ? { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined } : null);
const stateOf = (id) => revive(S.progress.fsrs[id]);
const isDue = (id) => { const st = S.progress.fsrs[id]; return !st || new Date(st.due) <= new Date(); };
const isLearned = (id) => { const st = S.progress.fsrs[id]; return !!st && st.state === 2 && st.scheduled_days >= 7; };

// Günde en çok bu kadar YENİ kart gösterilir (Anki'deki gibi); 500 kartlık paket bir günde yığılmaz.
const newPerDay = () => S.settings.plan.newCards ?? 20;
function newLeft(examId) {
  const r = S.progress.newCards || {};
  return Math.max(0, newPerDay() - (r.d === today() ? (r.n?.[examId] || 0) : 0));
}
function markNew(examId) {
  let r = S.progress.newCards;
  if (!r || r.d !== today()) r = S.progress.newCards = { d: today(), n: {} };
  r.n[examId] = (r.n[examId] || 0) + 1;
}
/** Bugünkü sıra: vadesi gelen tekrarlar + günlük sınır kadar yeni kart */
function todaysQueue(list, examId) {
  const reviews = list.filter((c) => S.progress.fsrs[c.id] && isDue(c.id));
  const fresh = list.filter((c) => !S.progress.fsrs[c.id]).slice(0, newLeft(examId));
  return { reviews, fresh };
}
export const cardsDue = (examId) => { const q = todaysQueue(cardsOf(examId), examId); return q.reviews.length + q.fresh.length; };

function human(due) {
  const mins = Math.max(1, Math.round((new Date(due) - Date.now()) / 60000));
  if (mins < 60) return `${mins} dk`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} sa`;
  const days = Math.round(mins / 1440);
  return days < 31 ? `${days} gün` : days < 365 ? `${Math.round(days / 30)} ay` : `${(days / 365).toFixed(1)} yıl`;
}

export function cardsPage(view, params) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  const all = cardsOf(exam.id);
  const [sid, mode] = params;

  if (sid) {
    const known = new Set(exam.subjects.map((s) => s.id));
    const deck = all.filter((c) => sid === 'hepsi' || (sid === 'genel' ? !known.has(c.s) : c.s === sid));
    const free = mode === 'serbest';
    const tq = todaysQueue(deck, exam.id);
    let queue = free ? shuffle(deck) : [...shuffle(tq.reviews), ...tq.fresh];
    let flipped = false, done = 0;

    const render = () => {
      if (!queue.length) {
        const waiting = deck.filter((c) => !S.progress.fsrs[c.id]).length;
        view.innerHTML = empty('ok', done ? 'Bugünlük bu kadar!' : 'Tekrar edilecek kart yok',
          `${done ? `${done} kart çalıştın. ` : ''}Kartlar, unutmaya yüz tuttuğun anda yeniden karşına çıkar.${waiting ? ` Henüz görmediğin ${waiting} kart var; her gün ${newPerDay()} yenisi eklenir.` : ''}`,
          `<a class="btn btn-primary" href="#/kartlar">Destelere dön</a>${deck.length ? `<a class="btn" href="#/kartlar/${encodeURIComponent(sid)}/serbest">Tüm kartları yine de çalış</a>` : ''}`);
        return;
      }
      const c = queue[0];
      const card = stateOf(c.id) || createEmptyCard(new Date());
      const preview = scheduler.repeat(card, new Date());
      const btn = (rating, label, cls) => `<button class="btn ${cls} h-auto flex-1 flex-col gap-0 py-2" data-rate="${rating}"><span>${label}</span><span class="text-xs font-normal opacity-70">${human(preview[rating].card.due)}</span></button>`;
      view.innerHTML = `
        <div class="mb-4 flex items-center gap-2">
          <a class="btn btn-ghost btn-sm" href="#/kartlar">${icon('arrowLeft', 'size-4')} Desteler</a><span class="flex-1"></span>
          <span class="badge badge-ghost">${queue.length} kart kaldı</span>
          <button class="btn btn-ghost btn-sm btn-square text-error" id="del" aria-label="Bu kartı sil">${icon('trash', 'size-4')}</button>
        </div>
        <div class="flip-wrap mx-auto max-w-xl">
          <div class="flip ${flipped ? 'flipped' : ''} cursor-pointer" id="flash" role="button" tabindex="0" aria-label="Kartı çevir">
            <div class="face panel flex flex-col items-center justify-center text-center">
              <span class="badge badge-ghost absolute left-4 top-4">${esc(subjectOf(exam, c.s).name)}</span>
              <div class="prose-p whitespace-pre-line text-xl font-semibold">${richInline(c.f)}</div>
              <span class="absolute bottom-4 text-xs text-base-content/40">çevirmek için dokun</span>
            </div>
            <div class="face back panel flex flex-col items-center justify-center !bg-primary/10 text-center">
              <span class="badge badge-primary badge-soft absolute left-4 top-4">Cevap</span>
              <div class="prose-p whitespace-pre-line text-xl font-semibold">${richInline(c.b)}</div>
            </div>
          </div>
          <div class="mt-5 flex gap-2">
            ${flipped
              ? btn(Rating.Again, 'Tekrar', 'btn-error btn-soft') + btn(Rating.Hard, 'Zor', 'btn-warning btn-soft') + btn(Rating.Good, 'İyi', 'btn-success btn-soft') + btn(Rating.Easy, 'Kolay', 'btn-info btn-soft')
              : `<button class="btn btn-primary btn-lg flex-1" id="flip">${icon('eye')} Cevabı göster</button>`}
          </div>
          <p class="mt-3 hidden text-center text-xs text-base-content/50 lg:block"><kbd class="kbd kbd-xs">Boşluk</kbd> çevir · <kbd class="kbd kbd-xs">1</kbd>–<kbd class="kbd kbd-xs">4</kbd> değerlendir</p>
        </div>`;
      const flip = () => { if (!flipped) { flipped = true; render(); } };
      view.querySelector('#flash').onclick = flip;
      const f = view.querySelector('#flip'); if (f) f.onclick = flip;
      view.querySelectorAll('[data-rate]').forEach((b) => { b.onclick = () => rate(+b.dataset.rate); });
      view.querySelector('#del').onclick = async () => {
        if (!await confirmDialog('Bu kart silinecek.', { okText: 'Sil', danger: true })) return;
        await deleteCard(c.id); queue.shift(); flipped = false; render();
      };
    };
    const rate = (rating) => {
      const c = queue.shift();
      if (!free) {
        if (!S.progress.fsrs[c.id]) markNew(exam.id);
        const card = stateOf(c.id) || createEmptyCard(new Date());
        S.progress.fsrs[c.id] = scheduler.next(card, new Date(), rating).card;
        saveProgress();
      }
      if (rating === Rating.Again) queue.push(c); else done++;
      flipped = false; render();
    };
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select, dialog') || !queue.length) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!flipped) { flipped = true; render(); } }
      else if (flipped && '1234'.includes(e.key)) rate(+e.key);
    };
    document.addEventListener('keydown', onKey);
    render();
    return () => document.removeEventListener('keydown', onKey);
  }

  const subjects = exam.subjects.filter((s) => all.some((c) => c.s === s.id));
  const other = all.filter((c) => !exam.subjects.some((s) => s.id === c.s));
  const dueAll = cardsDue(exam.id);
  const deck = (id, s, list) => {
    const q = todaysQueue(list, exam.id);
    const due = q.reviews.length + q.fresh.length;
    const learned = list.filter((c) => isLearned(c.id)).length;
    const unseen = list.filter((c) => !S.progress.fsrs[c.id]).length;
    return `<a class="list-row" href="#/kartlar/${encodeURIComponent(id)}">${colorDot(s)}
      <span class="min-w-0 flex-1"><span class="row-title">${esc(s.name)}</span>
        <span class="row-sub">${list.length} kart · ${learned} öğrenildi${unseen ? ` · ${unseen} yeni` : ''}</span></span>
      ${due ? `<span class="badge badge-primary badge-sm">${due}</span>` : `<span class="badge badge-success badge-soft badge-sm">${icon('check', 'size-3')}</span>`}</a>`;
  };

  view.innerHTML = `
    <div class="mb-3 flex items-center gap-2">
      <div class="min-w-0 flex-1"><h1 class="page-title">Bilgi Kartları</h1><p class="page-sub">Bildiklerin seyrekleşir, zorlandıkların sık gelir. Günde ${newPerDay()} yeni kart.</p></div>
      <button class="btn btn-sm btn-circle btn-ghost border-base-300" id="add" aria-label="Kart ekle">${icon('plus', 'size-4')}</button>
    </div>
    ${all.length ? `<a class="btn btn-primary mb-3 w-full" href="#/kartlar/hepsi">${icon('play', 'size-4')} ${dueAll ? `Bugünün kartları (${dueAll})` : 'Bugünlük tamam — yine de çalış'}</a>
    <div class="list-card">
      ${subjects.map((s) => deck(s.id, s, all.filter((c) => c.s === s.id))).join('')}
      ${other.length ? deck('genel', { name: 'Genel', color: '#64748b' }, other) : ''}
    </div>` : empty('cards', 'Henüz bilgi kartın yok', 'Kendin ekleyebilir ya da bir ders notunu açıp “Bilgi kartı üret” diyerek AI’a hazırlatabilirsin.', '<a class="btn" href="#/icerik/notlar">Ders notlarıma git</a>')}`;

  view.querySelector('#add').onclick = () => openModal({
    title: 'Yeni bilgi kartı',
    body: `<label class="block"><span class="field-label">Ders</span><select class="select w-full" id="c-sub"><option value="">Genel</option>${exam.subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label>
      <label class="mt-3 block"><span class="field-label">Ön yüz (soru / kavram)</span><textarea class="textarea h-20 w-full" id="c-f"></textarea></label>
      <label class="mt-3 block"><span class="field-label">Arka yüz (cevap)</span><textarea class="textarea h-20 w-full" id="c-b"></textarea></label>
      <div class="modal-action"><button class="btn btn-primary" id="c-save">Ekle</button></div>`,
    onMount(el, close) {
      el.querySelector('#c-save').onclick = async () => {
        const n = await addCards(exam.id, [{ s: el.querySelector('#c-sub').value, f: el.querySelector('#c-f').value, b: el.querySelector('#c-b').value }]);
        if (!n) { toast('İki yüzü de doldur (aynı kart zaten olabilir)', 'error'); return; }
        close(); toast('Kart eklendi', 'ok'); cardsPage(view, []);
      };
    }
  });
}
