/* Pusula — Bugün: sınava kalan süre, bugünün görevleri, haftalık hedefler */
import { activeExam, saveExam, streak } from '../lib/db.js';
import { icon, esc, toast, celebrate, pct } from '../lib/ui.js';
import { buildPlan, toggleTask } from '../lib/plan.js';
import { noExam, ring } from './common.js';

const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }); };

// Görev türüne göre simge rengi
const TONE = { q: 'bg-primary/10 text-primary', t: 'bg-info/15 text-info', w: 'bg-error/10 text-error', c: 'bg-secondary/10 text-secondary', fact: 'bg-success/15 text-success', m: 'bg-warning/20 tone-warn' };

const weekRing = (label, [done, target], unit) => {
  const ok = target > 0 && done >= target;
  return `<div class="flex min-w-0 flex-col items-center gap-1.5 text-center">
    ${ring(pct(Math.min(done, target), target), { size: 68, stroke: 7, tone: ok ? 'text-success' : 'text-primary', label, inner: ok ? icon('check', 'size-6 text-success') : `<span class="text-[15px] font-extrabold leading-none">${done}</span><span class="mt-0.5 text-[10px] leading-none text-base-content/60">/ ${target}</span>` })}
    <div class="w-full truncate text-[12px] font-semibold">${label}</div></div>`;
};

// Kapsam: konuların durumlarına göre renkli tek çubuk
const SEG = [['tamam', 'Tamam', 'bg-success'], ['tekrar', 'Tekrar zamanı', 'bg-accent'], ['devam', 'Devam', 'bg-info'], ['zayif', 'Zayıf', 'bg-error'], ['yeni', 'Başlanmadı', 'bg-base-300'], ['bos', 'Soru yok', 'bg-warning']];

export function home(view) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  let wasAllDone = null;

  const render = () => {
    const p = buildPlan(exam);
    const { D, phase, tasks, week, cover, map } = p;
    const doneN = tasks.filter((t) => t.done).length;
    const allDone = tasks.length > 0 && doneN === tasks.length;
    const s = streak();
    const coverPct = pct(cover.done, cover.total);
    const counts = Object.fromEntries(SEG.map(([k]) => [k, map.filter((r) => r.st === k).length]));

    const head = D == null || D < 0 ? `
      <section class="hero-card" aria-label="Sınav tarihi">
        <div class="flex items-center gap-3">
          <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/15">${icon('calendar', 'size-6')}</span>
          <div class="min-w-0 flex-1"><div class="text-lg font-extrabold leading-tight">${D == null ? 'Sınavın ne zaman?' : 'Sınav tarihi geçti'}</div>
            <p class="mt-0.5 text-[13px] opacity-85">${D == null ? 'Tarihi gir; günlük ve haftalık planın kalan süreye göre kurulsun.' : 'Yeni bir tarih girersen plan yeniden kurulur.'}</p></div>
        </div>
        <form id="date-form" class="mt-3 flex gap-2"><input id="exam-date" type="date" class="input h-11 min-w-0 flex-1 border-0 bg-white/95 text-neutral" min="${new Date().toISOString().slice(0, 10)}" required aria-label="Sınav tarihi">
          <button class="btn h-11 border-0 bg-white font-bold text-primary">Planı kur</button></form>
      </section>` : `
      <section class="hero-card" aria-label="Sınava kalan süre">
        <div class="flex items-center gap-4">
          <div class="min-w-0 flex-1">
            <div class="text-[12px] font-semibold uppercase tracking-wider opacity-80">${phase.label}</div>
            <div class="mt-1 flex items-baseline gap-2"><span class="text-[3.25rem] font-extrabold leading-none tracking-tight">${D}</span>
              <span class="text-base font-bold leading-tight">${D === 0 ? 'sınav bugün' : 'gün kaldı'}</span></div>
            <div class="mt-1.5 truncate text-[13px] opacity-85">${fmtDate(exam.date)}</div>
          </div>
          ${p.estimate != null && p.target ? `<a href="#/plan" class="flex shrink-0 flex-col items-center gap-1" aria-label="Tahmini puan ${p.estimate}, hedef ${p.target}">
            ${ring(p.estimate, { size: 78, stroke: 8, tone: 'text-white', track: 'text-white/25', label: 'Tahmini puan', inner: `<span class="text-xl font-extrabold leading-none">${p.estimate}</span><span class="mt-0.5 text-[10px] font-semibold leading-none opacity-80">hedef ${p.target}</span>` })}
            <span class="text-[11px] font-semibold uppercase tracking-wide opacity-85">Tahmini puan</span></a>`
          : p.hasQuestions ? `<a href="#/plan" class="flex shrink-0 flex-col items-center gap-1" aria-label="Kapsam: yüzde ${coverPct}">
            ${ring(coverPct, { size: 78, stroke: 8, tone: 'text-white', track: 'text-white/25', label: 'Kapsam', inner: `<span class="text-lg font-extrabold leading-none">%${coverPct}</span>` })}
            <span class="text-[11px] font-semibold uppercase tracking-wide opacity-85">Kapsam</span></a>` : ''}
        </div>
        <div class="mt-3 flex items-start gap-2 border-t border-white/20 pt-3">
          <p class="min-w-0 flex-1 text-[13px] leading-snug opacity-90">${phase.tip}</p>
          <label class="relative -my-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-white/15" aria-label="Sınav tarihini değiştir">${icon('calendar', 'size-[18px]')}
            <input id="exam-date" type="date" value="${exam.date}" class="absolute inset-0 cursor-pointer opacity-0"></label>
        </div>
      </section>`;

    const taskRow = (t) => `
      <div class="list-row !gap-2.5 ${t.done ? 'bg-success/5' : ''}">
        ${t.manual
          ? `<button data-check="${esc(t.id)}" class="grid size-9 shrink-0 place-items-center rounded-full" aria-label="${t.done ? 'Yapılmadı olarak işaretle' : 'Yapıldı olarak işaretle'}" aria-pressed="${t.done}">
              <span class="grid size-6 place-items-center rounded-full border-2 ${t.done ? 'border-success bg-success text-success-content' : 'border-base-content/40'}">${t.done ? icon('check', 'size-3.5') : ''}</span></button>`
          : `<span class="grid size-9 shrink-0 place-items-center" aria-hidden="true"><span class="grid size-6 place-items-center rounded-full border-2 ${t.done ? 'border-success bg-success text-success-content' : 'border-base-300'}">${t.done ? icon('check', 'size-3.5') : ''}</span></span>`}
        <a class="flex min-w-0 flex-1 items-center gap-2 py-0.5" href="${t.href}">
          <span class="min-w-0 flex-1"><span class="row-title ${t.done ? 'text-base-content/50 line-through' : ''}">${esc(t.title)}</span><span class="row-sub">${esc(t.sub)}</span>
            ${t.ratio != null && !t.done ? `<span class="mt-1.5 block h-1 overflow-hidden rounded-full bg-base-300/70"><span class="block h-full rounded-full bg-primary" style="width:${Math.round(t.ratio * 100)}%"></span></span>` : ''}</span>
          ${t.done ? '' : `<span class="list-ico ${TONE[t.id.split(':')[0]] || TONE.q}">${icon(t.icon, 'size-[18px]')}<span class="sr-only">Başla</span></span>`}</a>
      </div>`;

    view.innerHTML = `
      <h1 class="sr-only">${esc(exam.name)} — bugün</h1>
      ${head}

      ${p.notes.length ? `<section class="list-card mt-3" aria-label="Koçun notu">
        <div class="flex items-center gap-2 px-3.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-base-content/60">${icon('bulb', 'size-3.5')} Koçun notu</div>
        ${p.notes.map((n) => `<${n.href ? `a href="${n.href}"` : 'div'} class="flex items-start gap-2.5 px-3.5 py-2.5 text-[13.5px] leading-snug">
          <span class="mt-0.5 ${n.tone}">${icon(n.icon, 'size-4')}</span><span class="min-w-0 flex-1">${n.text}</span>${n.href ? icon('right', 'mt-0.5 size-4 opacity-40') : ''}</${n.href ? 'a' : 'div'}>`).join('')}
      </section>` : ''}

      <h2 class="section-title items-center">Bugün yapılacaklar
        <span class="ml-auto flex items-center gap-2 text-[13px] font-semibold">
          ${s ? `<span class="flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 tone-warn">${icon('fire', 'size-3.5')} ${s} gün</span>` : ''}
          ${tasks.length ? `<span class="rounded-full px-2 py-0.5 ${allDone ? 'bg-success/15 text-success' : 'bg-base-300/60 text-base-content/70'}">${doneN} / ${tasks.length}</span>` : ''}</span></h2>
      ${tasks.length ? `<div class="list-card">${tasks.map(taskRow).join('')}</div>` : ''}
      ${p.restToday && p.hasQuestions && !tasks.length ? `<div class="flex items-center gap-3 rounded-box border border-base-300/70 bg-base-100 px-3.5 py-3 text-sm">
        ${icon('coffee', 'size-5 shrink-0 text-primary')}<span class="min-w-0 flex-1"><strong>Bugün dinlenme günün.</strong> <span class="text-base-content/70">İstersen yine de çalışabilirsin.</span></span>
        <a class="btn btn-sm btn-primary btn-soft" href="#/dersler/karma">Soru çöz</a></div>` : ''}
      ${!p.hasQuestions ? `<a class="mt-2 flex items-center gap-3 rounded-box border border-warning/40 bg-warning/10 px-3.5 py-3 text-sm" href="#/icerik/sorular">
        ${icon('info', 'size-4 shrink-0 tone-warn')}<span class="min-w-0 flex-1"><strong>Soru bankan boş.</strong> <span class="text-base-content/70">Plan kurulabilmesi için soru ekle ya da AI ile ürettir.</span></span>${icon('right', 'size-4 opacity-50')}</a>` : ''}
      ${allDone ? `<div class="mt-2 flex items-center gap-3 rounded-box border border-success/40 bg-success/10 px-3.5 py-3 text-sm">
        ${icon('trophy', 'size-5 shrink-0 text-success')}<span class="min-w-0 flex-1"><strong>Bugünün planı tamam.</strong> <span class="text-base-content/70">İstersen fazladan çalış.</span></span>
        <a class="btn btn-sm btn-success btn-soft" href="#/dersler/karma">Fazladan çöz</a></div>` : ''}

      ${p.hasQuestions ? `
      <h2 class="section-title">Bu hafta</h2>
      <section class="panel grid gap-2 !py-4" style="grid-template-columns:repeat(${1 + (week.topics[1] ? 1 : 0) + (week.mocks[1] ? 1 : 0)},minmax(0,1fr))" aria-label="Haftalık hedefler">
        ${weekRing('Soru', week.q)}
        ${week.topics[1] ? weekRing('Konu', week.topics) : ''}
        ${week.mocks[1] ? weekRing('Deneme', week.mocks) : ''}
      </section>
      ${p.lastWeek ? `<p class="mt-2 flex items-start gap-1.5 px-1 text-[13px] text-base-content/70">${icon('chart', 'size-4 mt-0.5 shrink-0 text-primary')}<span>Geçen hafta <b class="text-base-content">${p.lastWeek.q} soru</b> çözdün, başarın <b class="text-base-content">%${p.lastWeek.acc}</b>.${p.lastWeek.start != null && p.lastWeek.end != null && p.lastWeek.end !== p.lastWeek.start
        ? ` Tahmini puanın <b class="${p.lastWeek.end > p.lastWeek.start ? 'text-success' : 'text-error'}">${p.lastWeek.start} → ${p.lastWeek.end}</b>.` : ''}</span></p>` : ''}

      <h2 class="section-title">Konular <a class="ml-auto text-[13px] font-semibold text-primary" href="#/plan">Konu haritası</a></h2>
      <a class="panel-link" href="#/plan" aria-label="Konu haritasını aç">
        <div class="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="${SEG.map(([k, l]) => `${l}: ${counts[k]}`).join(', ')}">
          ${SEG.map(([k, , c]) => (counts[k] ? `<span class="${c} h-full" style="flex:${counts[k]}"></span>` : '')).join('')}</div>
        <div class="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-base-content/70">
          ${SEG.map(([k, l, c]) => (counts[k] ? `<span class="flex items-center gap-1.5"><span class="size-2 rounded-full ${c}"></span>${l} <b class="text-base-content">${counts[k]}</b></span>` : '')).join('')}</div>
        ${p.deadline && !p.risk ? `<p class="mt-2.5 flex items-start gap-1.5 text-[13px] text-base-content/70">${icon('calendar', 'size-4 mt-0.5 text-primary')}<span>Açık ${cover.open} konuyu <strong class="text-base-content">${p.deadline.date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}</strong> tarihine kadar bitir: günde ${p.deadline.perDay} konu yeter.</span></p>` : ''}
        ${p.risk ? `<p class="mt-2.5 flex items-start gap-1.5 text-[13px] text-error">${icon('warn', 'size-4 mt-0.5')}<span>Bu tempoyla yaklaşık <strong>${p.risk} konu</strong> sınava yetişmeyebilir. Sınavda çok soru çıkan konulara öncelik veriliyor.</span></p>` : ''}
        ${cover.bos ? `<p class="mt-2.5 flex items-start gap-1.5 text-[13px] tone-warn">${icon('info', 'size-4 mt-0.5')}<span><strong>${cover.bos} konuda hiç soru yok</strong>; bu konular planlanamıyor. Haritadan soru ekle.</span></p>` : ''}
      </a>` : ''}

      <nav class="mt-4 grid grid-cols-4 gap-2" aria-label="Kısayollar">
        ${[['#/icerik/notlar', 'note', 'Notlar'], ['#/icerik/onemli', 'zap', 'Önemli'], ['#/asistan', 'camera', 'Soru sor'], ['#/pomodoro', 'timer', 'Odak']].map(([h, i, l]) =>
          `<a class="flex flex-col items-center gap-1.5 rounded-box border border-base-300/70 bg-base-100 px-1 py-3 text-[12px] font-semibold transition-colors hover:bg-base-200/60" href="${h}"><span class="text-primary">${icon(i, 'size-5')}</span>${l}</a>`).join('')}
      </nav>`;

    const setDate = async (v) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
      Object.assign(exam, await saveExam({ ...exam, date: v }));
      toast('Sınav tarihi kaydedildi, plan güncellendi', 'ok');
      render();
    };
    const form = view.querySelector('#date-form');
    if (form) form.onsubmit = (e) => { e.preventDefault(); setDate(view.querySelector('#exam-date').value); };
    else view.querySelector('#exam-date').onchange = (e) => setDate(e.target.value);
    view.querySelectorAll('[data-check]').forEach((b) => { b.onclick = () => { toggleTask(exam.id, b.dataset.check); render(); }; });

    if (wasAllDone === false && allDone) celebrate();
    wasAllDone = allDone;
  };
  render();
}
