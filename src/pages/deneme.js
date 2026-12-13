/* Pusula — deneme sınavı: sınavın gerçek soru dağılımına göre süreli deneme */
import { activeExam, questionsOf, resultsOf, examTotal } from '../lib/db.js';
import { icon, esc, fmtTime, fmtNum, shuffle, empty, go, toast } from '../lib/ui.js';
import { aiReady } from '../lib/ai.js';
import { runExam, penaltyText } from './quiz.js';
import { phaseFor, targetOf, scoreOf } from '../lib/plan.js';
import { noExam, distribute } from './common.js';
import { generateInto } from './content.js';

let pending = null;

export function examPage(view, params) {
  const exam = activeExam();
  if (!exam) return noExam(view);

  if (params[0] === 'basla') {
    if (!pending || pending.examId !== exam.id) { go('deneme'); return; }
    const cfg = pending; pending = null;
    return runExam(view, { exam, title: cfg.title, questions: cfg.questions, seconds: cfg.seconds });
  }

  const total = examTotal(exam);
  if (!total) {
    view.innerHTML = `<h1 class="page-title mb-5">Deneme Sınavı</h1>` + empty('clipboard', 'Bu sınav için soru dağılımı tanımlanmamış',
      'Deneme oluşturabilmem için hangi dersten kaç soru çıktığını girmelisin.', '<a class="btn btn-primary" href="#/icerik">Kapsamı düzenle</a>');
    return;
  }

  const SCALES = [
    { id: 'tam', label: 'Tam deneme', n: total },
    { id: 'yarim', label: 'Yarım', n: Math.max(1, Math.round(total / 2)) },
    { id: 'ceyrek', label: 'Çeyrek', n: Math.max(1, Math.round(total / 4)) },
    { id: 'mini', label: 'Mini', n: Math.min(10, total) }
  ].filter((s, i, a) => a.findIndex((x) => x.n === s.n) === i);
  // Deneme döneminde ve son haftada tam deneme önerilir; öncesinde çeyrek deneme yeterli
  const full = ['deneme', 'son'].includes(phaseFor(exam).id);
  const target = targetOf(exam);
  const state = { scale: SCALES.find((s) => s.id === (full ? 'tam' : 'ceyrek')) || SCALES[0], subjects: new Set(exam.subjects.filter((s) => s.count > 0).map((s) => s.id)) };
  const results = resultsOf(exam.id).slice().reverse();

  function render() {
    const rows = distribute(exam, state.scale.n, [...state.subjects]);
    const want = rows.reduce((n, r) => n + r.want, 0);
    const take = rows.reduce((n, r) => n + Math.min(r.want, r.have), 0);
    const short = want - take;
    const seconds = Math.max(60, Math.round((exam.minutes * 60 * take) / total));

    view.innerHTML = `
      <div class="mb-5"><h1 class="page-title">Deneme Sınavı</h1>
        <p class="page-sub">${esc(exam.name)} · ${total} soru · ${exam.minutes} dk · ${penaltyText(exam.penalty)}${target ? ` · hedef ${target} puan` : ''}</p></div>

      <div class="panel">
        <h2 class="mb-3 text-lg font-bold">Denemeni oluştur</h2>
        <span class="field-label">Uzunluk</span>
        <div class="mb-4 flex flex-wrap gap-1.5">${SCALES.map((s) => `<button class="btn btn-sm ${s.id === state.scale.id ? 'btn-primary' : 'btn-ghost border-base-300'}" aria-pressed="${s.id === state.scale.id}" data-scale="${s.id}">${s.label} · ${s.n}</button>`).join('')}</div>

        <span class="field-label">Dersler</span>
        <div class="mb-4 flex flex-wrap gap-1.5">${exam.subjects.filter((s) => s.count > 0).map((s) => {
          const on = state.subjects.has(s.id);
          return `<button class="btn btn-sm ${on ? 'btn-soft btn-primary' : 'btn-ghost border-base-300'}" data-sub="${esc(s.id)}" aria-pressed="${on}">${on ? icon('check', 'size-3.5') : ''}${esc(s.name)}</button>`;
        }).join('')}</div>

        <div class="overflow-x-auto rounded-xl border border-base-300/70"><table class="table table-sm">
          <thead><tr><th>Ders</th><th class="text-right">Gereken</th><th class="text-right">Bankada</th><th class="text-right">Alınacak</th></tr></thead>
          <tbody>${rows.map((r) => `<tr>
            <td>${esc(r.subject.name)}</td><td class="text-right">${r.want}</td>
            <td class="text-right ${r.have < r.want ? 'font-bold text-error' : ''}">${r.have}</td>
            <td class="text-right font-bold">${Math.min(r.want, r.have)}</td></tr>`).join('')}
          </tbody>
          <tfoot><tr><th>Toplam</th><th class="text-right">${want}</th><th></th><th class="text-right">${take}</th></tr></tfoot>
        </table></div>

        ${short ? `<div class="alert alert-warning alert-soft mt-4">${icon('warn')}
          <div><strong>${short} soru eksik.</strong> <span class="text-sm">Soru bankanda yeterli soru olmayan dersler var. Eksikleri AI ile ürettirebilir, çıkmış sorularını ekleyebilir ya da eldeki sorularla başlayabilirsin.</span></div>
          <div class="flex flex-wrap gap-2">
            ${aiReady() ? `<button class="btn btn-sm btn-warning" id="fill">${icon('wand', 'size-4')} Eksikleri üret</button>` : '<a class="btn btn-sm btn-warning" href="#/asistan/ayarlar">AI’yı kur</a>'}
            <a class="btn btn-sm" href="#/icerik/sorular/ekle">Soru ekle</a>
          </div></div>` : ''}

        <div class="mt-4 flex flex-wrap items-center gap-3">
          <button class="btn btn-primary btn-lg" id="start" ${take ? '' : 'disabled'}>${icon('play')} Sınavı başlat</button>
          <span class="text-sm text-base-content/60">${take} soru · süre ${fmtTime(seconds)}</span>
        </div>
      </div>

      <h2 class="section-title">Geçmiş denemelerim</h2>
      ${results.length ? `<div class="panel overflow-x-auto !p-2"><table class="table table-sm">
        <thead><tr><th>Tarih</th><th>Soru</th><th>D</th><th>Y</th><th>B</th><th>${target ? 'Puan' : 'Net'}</th></tr></thead>
        <tbody>${results.slice(0, 20).map((e) => `<tr><td>${new Date(e.t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${e.total}</td><td>${e.correct}</td><td>${e.wrong}</td><td>${e.empty}</td><td class="font-bold ${target ? (scoreOf(e.net, e.total) >= target ? 'text-success' : 'text-error') : ''}">${target ? scoreOf(e.net, e.total) : fmtNum(e.net)}</td></tr>`).join('')}</tbody>
      </table></div>` : empty('clipboard', 'Henüz deneme çözmedin', 'İlk denemeni yukarıdan başlat.')}`;

    view.querySelectorAll('[data-scale]').forEach((b) => { b.onclick = () => { state.scale = SCALES.find((s) => s.id === b.dataset.scale); render(); }; });
    view.querySelectorAll('[data-sub]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.sub;
        if (state.subjects.has(id)) state.subjects.delete(id); else state.subjects.add(id);
        render();
      };
    });
    const fill = view.querySelector('#fill');
    if (fill) fill.onclick = async () => {
      const plan = rows.filter((r) => r.have < r.want).map((r) => ({ subject: r.subject, count: r.want - r.have }));
      const added = await generateInto(exam, plan);
      if (added) toast(`${added} soru üretildi ve bankaya eklendi`, 'ok');
      render();
    };
    view.querySelector('#start').onclick = () => {
      const questions = [];
      rows.forEach((r) => questions.push(...shuffle(questionsOf(exam.id, r.subject.id)).slice(0, r.want)));
      if (!questions.length) return;
      pending = { examId: exam.id, questions, seconds, title: `${exam.short} · ${state.scale.label} · ${questions.length} soru` };
      go('deneme/basla');
    };
  }
  render();
}
