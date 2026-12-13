/* Pusula — dersler, konu çalışması ve yanlışlar */
import { S, activeExam, questionsOf, topicsOf, subjectStats, subjectOf, wrongOf, factsOf } from '../lib/db.js';
import { icon, esc, pct, rich, shuffle, empty, go } from '../lib/ui.js';
import { practice, askAssistant } from './quiz.js';
import { topicMap, TOPIC_STATES } from '../lib/plan.js';
import { noExam, pickQuestions, groupBy, subjectDot, colorDot } from './common.js';

const setSize = () => S.settings.plan.setSize || 10;

export function study(view, params) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  const [sid, topic] = params;
  const all = questionsOf(exam.id);

  if (sid === 'karma') {
    if (!all.length) { view.innerHTML = noQuestions(exam); return; }
    const start = () => { cleanup?.(); cleanup = practice(view, { exam, title: 'Karma alıştırma', questions: pickQuestions(all, setSize()), back: '#/', onAgain: start }); };
    let cleanup; start();
    return () => cleanup?.();
  }

  const subj = exam.subjects.find((s) => s.id === sid);
  if (subj && params.length >= 2) {
    const pool = topic === 'tumu' ? questionsOf(exam.id, sid) : questionsOf(exam.id, sid, topic);
    if (!pool.length) { go(`dersler/${encodeURIComponent(sid)}`); return; }
    const title = topic === 'tumu' ? subj.name : `${subj.name} · ${topic}`;
    const start = () => { cleanup?.(); cleanup = practice(view, { exam, title, questions: pickQuestions(pool, setSize()), back: `#/dersler/${encodeURIComponent(sid)}`, onAgain: start }); };
    let cleanup; start();
    return () => cleanup?.();
  }

  const stats = subjectStats(exam.id);

  if (subj) {
    const qs = questionsOf(exam.id, sid);
    const st = stats[sid] || { total: 0, ok: 0 };
    const topics = topicsOf(exam, sid);
    const declared = Object.fromEntries((subj.topics || []).map((t) => [t.name, t.count]));
    const state = Object.fromEntries(topicMap(exam).filter((r) => r.s.id === sid).map((r) => [r.t, r]));
    view.innerHTML = `
      <div class="mb-3 flex items-center gap-3">
        ${subjectDot(subj, 'size-11 text-sm')}
        <div class="min-w-0 flex-1"><h1 class="page-title !text-xl">${esc(subj.name)}</h1>
          <p class="page-sub">Sınavda ${subj.count} soru · bankada ${qs.length}${st.total ? ` · başarı %${pct(st.ok, st.total)}` : ''}</p></div>
      </div>
      <div class="mb-3 flex flex-wrap gap-2">
        ${qs.length ? `<a class="btn btn-primary btn-sm h-10 flex-1" href="#/dersler/${encodeURIComponent(sid)}/tumu">${icon('play', 'size-4')} ${setSize()} soru çöz</a>` : ''}
        ${factsOf(exam.id, sid).length ? `<a class="btn btn-sm h-10 flex-1" href="#/icerik/onemli/${encodeURIComponent(sid)}">${icon('zap', 'size-4 text-success')} Önemli bilgiler · ${factsOf(exam.id, sid).length}</a>` : ''}
      </div>
      ${qs.length ? '' : `<div class="mb-4">${noQuestions(exam, subj)}</div>`}
      ${topics.length ? '<h2 class="group-title">Konular</h2>' : ''}
      <div class="list-card">
        ${topics.map((t) => {
          const n = qs.filter((q) => q.t === t).length;
          const body = `<span class="min-w-0 flex-1"><span class="row-title !whitespace-normal !text-[0.875rem]">${esc(t)}</span>
              <span class="row-sub">${n} soru${declared[t] ? ` · sınavda ≈${declared[t]}` : ''}</span></span>`;
          const st = state[t] && state[t].st !== 'bos' ? TOPIC_STATES[state[t].st] : null;
          return n
            ? `<a class="list-row" href="#/dersler/${encodeURIComponent(sid)}/${encodeURIComponent(t)}">${body}${st ? `<span class="badge badge-sm ${st.badge} shrink-0 font-semibold">${st.label}</span>` : ''}${icon('right', 'size-4 opacity-40')}</a>`
            : `<div class="list-row opacity-70">${body}<a class="btn btn-xs btn-soft btn-primary" href="#/icerik/sorular/uret/${encodeURIComponent(sid)}/${encodeURIComponent(t)}">${icon('wand', 'size-3.5')} Üret</a></div>`;
        }).join('')}
      </div>
      ${topics.length ? '' : '<p class="text-base-content/60">Bu ders için konu tanımlanmamış. <a class="link link-primary" href="#/icerik">Kapsamı düzenle</a></p>'}`;
    return;
  }

  const groups = groupBy(exam.subjects, (s) => s.group);
  const multi = groups.size > 1;
  let filter = '';
  view.innerHTML = `
    <div class="mb-3 flex items-center gap-2">
      <div class="min-w-0 flex-1"><h1 class="page-title">Dersler</h1><p class="page-sub truncate">${exam.subjects.length} ders · dokun, konu konu çalış</p></div>
      ${all.length ? `<a class="btn btn-primary btn-sm h-9 rounded-full" href="#/dersler/karma">${icon('shuffle', 'size-4')} Karma ${setSize()}</a>` : ''}
    </div>
    ${multi ? `<div class="chips mb-1" role="tablist" aria-label="Bölüm">
      <button class="chip on" data-g="" role="tab">Tümü · ${exam.subjects.length}</button>
      ${[...groups].map(([g, subs]) => `<button class="chip" data-g="${esc(g)}" role="tab">${esc(g.replace(/\s*\(.*\)\s*$/, '') || 'Diğer')} · ${subs.length}</button>`).join('')}
    </div>` : ''}
    <div id="subj"></div>`;

  const draw = () => {
    view.querySelector('#subj').innerHTML = [...groups].filter(([g]) => !filter || g === filter).map(([g, subs]) => `
      ${g && multi ? `<h2 class="group-title">${esc(g)} · ${subs.reduce((n, s) => n + s.count, 0)} soru</h2>` : ''}
      <div class="list-card ${multi ? '' : 'mt-1'}">
        ${subs.map((s) => {
          const n = questionsOf(exam.id, s.id).length;
          const st = stats[s.id] || { total: 0, ok: 0 };
          const p = pct(st.ok, st.total);
          return `<a class="list-row" href="#/dersler/${encodeURIComponent(s.id)}">${colorDot(s)}
            <span class="min-w-0 flex-1"><span class="row-title">${esc(s.name)}</span>
              <span class="row-sub">bankada ${n}${st.total ? ` · ${st.total} çözüldü · <b class="${p >= 70 ? 'text-success' : p >= 45 ? 'tone-warn' : 'text-error'}">%${p}</b>` : ''}</span></span>
            <span class="badge badge-sm border-0 bg-primary/10 font-bold text-primary" title="Sınavda çıkan soru">${s.count}</span></a>`;
        }).join('')}
      </div>`).join('');
  };
  view.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => {
    filter = b.dataset.g;
    view.querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  }; });
  draw();
}

function noQuestions(exam, subj) {
  return empty('fileQ', subj ? 'Bu derste henüz soru yok' : 'Bu sınavın soru bankası boş',
    'Çıkmış sorularını (metin, PDF, fotoğraf) yükleyebilir ya da yapay zekâya sınav tarzında özgün sorular ürettirebilirsin.',
    `<a class="btn btn-primary" href="#/icerik/sorular/uret${subj ? '/' + encodeURIComponent(subj.id) : ''}">${icon('wand', 'size-4')} AI ile soru üret</a>
     <a class="btn" href="#/icerik/sorular/ekle">${icon('upload', 'size-4')} Soru ekle</a>`);
}

/* ---------------- Yanlışlarım ---------------- */
export function wrongPage(view, params) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  const wrong = wrongOf(exam.id);

  if (params[0] === 'coz' && wrong.length) {
    return practice(view, { exam, title: 'Yanlışlarımı tekrar', questions: shuffle(wrong).slice(0, 30), back: '#/yanlislar', onAgain: () => go('yanlislar') });
  }
  if (!wrong.length) {
    view.innerHTML = `<h1 class="page-title mb-5">Yanlışlarım</h1>` + empty('target', 'Tekrar etmen gereken yanlış yok',
      'Yanlış yaptığın sorular burada birikir; doğru çözdüğünde listeden çıkar.', '<a class="btn btn-primary" href="#/dersler">Soru çözmeye başla</a>');
    return;
  }
  const groups = groupBy(wrong, (q) => q.s);
  view.innerHTML = `
    <div class="mb-5 flex flex-wrap items-end gap-3">
      <div class="min-w-0 flex-1"><h1 class="page-title">Yanlışlarım</h1><p class="page-sub">${wrong.length} soru. Doğru çözdüğünde listeden çıkar.</p></div>
      <a class="btn btn-primary" href="#/yanlislar/coz">${icon('play', 'size-4')} Tekrar çöz</a>
    </div>
    ${[...groups].map(([sid, qs]) => `
      <h2 class="section-title !mt-5">${esc(subjectOf(exam, sid).name)} <span class="badge badge-ghost">${qs.length}</span></h2>
      <div class="flex flex-col gap-2">${qs.map((q) => `
        <details class="panel !p-0">
          <summary class="flex cursor-pointer items-start gap-2 p-4">
            <span class="min-w-0 flex-1"><strong>${esc(q.t || 'Soru')}</strong>
              <span class="mt-0.5 block truncate text-sm text-base-content/60">${esc(q.q.split('\n')[0].slice(0, 120))}</span></span>
            <span class="badge badge-error badge-soft shrink-0">${S.progress.wrong[q.id]}× yanlış</span>
          </summary>
          <div class="px-4 pb-4">
            <div class="prose-p mb-3">${rich(q.q)}</div>
            <p class="mb-2"><strong>Doğru cevap:</strong> ${esc(q.o[q.a])}</p>
            ${q.e ? `<div class="prose-p rounded-2xl bg-base-200 p-3 text-[.95rem]">${rich(q.e)}</div>` : ''}
            <button class="btn btn-sm mt-3" data-ask="${esc(q.id)}">${icon('spark', 'size-4')} AI asistana sor</button>
          </div>
        </details>`).join('')}</div>`).join('')}`;
  view.querySelectorAll('[data-ask]').forEach((b) => { b.onclick = () => askAssistant(wrong.find((q) => q.id === b.dataset.ask), exam); });
}
