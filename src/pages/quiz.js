/* Pusula — soru çözme motoru.
 * practice → her sorudan sonra anında geri bildirim ve çözüm
 * exam     → süreli deneme, sonunda net hesabı ve ders bazında karne
 */
import { subjectOf, recordAnswer, recordResult } from '../lib/db.js';
import { targetOf, scoreOf, rushed } from '../lib/plan.js';
import { icon, esc, rich, richInline, shuffle, fmtTime, fmtNum, pct, LETTERS, go, confirmDialog, toast, celebrate } from '../lib/ui.js';

const prepare = (questions) => questions.map((q) => ({ q, order: shuffle(q.o.map((_, i) => i)), pick: null }));

export const netOf = (correct, wrong, penalty) => (penalty ? correct - wrong / penalty : correct);
export const penaltyText = (p) => (p ? `${p} yanlış 1 doğruyu götürür` : 'Yanlışlar doğruyu götürmez');

export function askAssistant(q, exam) {
  const opts = q.o.map((o, i) => `${LETTERS[i]}) ${o}`).join('\n');
  window.__aiPrefill = `Bu soruyu adım adım, anlayacağım şekilde açıklar mısın? Benzer sorularda nelere dikkat etmeliyim?\n\nDers: ${subjectOf(exam, q.s).name}${q.t ? ' – ' + q.t : ''}\nSoru: ${q.q}\n${opts}\nDoğru cevap: ${LETTERS[q.a]}) ${q.o[q.a]}`;
  go('asistan');
}

const ORIGIN = { ai: 'AI üretimi', import: 'Çıkmış / eklenen soru', manual: 'Kendi sorum', builtin: '' };

function optionsHTML(item, reveal) {
  return item.order.map((orig, pos) => {
    let cls = 'opt';
    if (reveal) {
      if (orig === item.q.a) cls += ' correct';
      else if (orig === item.pick) cls += ' wrong';
    } else if (orig === item.pick) cls += ' selected';
    return `<button class="${cls}" data-orig="${orig}" ${reveal ? 'disabled' : ''} aria-pressed="${orig === item.pick}">
      <span class="letter">${LETTERS[pos]}</span><span class="min-w-0 flex-1">${richInline(item.q.o[orig])}</span></button>`;
  }).join('');
}

const badges = (q, exam) => {
  const s = subjectOf(exam, q.s);
  return `<span class="badge border-0 text-white" style="background:${s.color}">${esc(s.name)}</span>
    ${q.t ? `<span class="badge badge-ghost">${esc(q.t)}</span>` : ''}
    ${ORIGIN[q.origin] ? `<span class="badge badge-outline badge-sm opacity-70">${ORIGIN[q.origin]}${q.year ? ' · ' + esc(q.year) : ''}</span>` : ''}`;
};

const explainHTML = (q) => `
  <div class="mt-4 rounded-2xl bg-base-200 p-4">
    <div class="mb-1 flex items-center gap-2 font-bold">${icon('bulb', 'size-4 text-warning')} Çözüm</div>
    <div class="prose-p text-[.95rem]">${q.e ? rich(q.e) : '<p class="opacity-60">Bu soru için çözüm eklenmemiş.</p>'}</div>
    <button class="btn btn-sm mt-3" data-ask="${esc(q.id)}">${icon('spark', 'size-4')} AI asistana sor</button>
  </div>`;

/* -------------------- Alıştırma -------------------- */
export function practice(view, cfg) {
  const { exam } = cfg;
  const items = prepare(cfg.questions);
  let i = 0, ok = 0, bad = 0, skipped = 0, answered = false;

  function render() {
    if (i >= items.length) return summary();
    const item = items[i], q = item.q;
    view.innerHTML = `
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <a class="btn btn-ghost btn-sm" href="${cfg.back || '#/dersler'}">${icon('arrowLeft', 'size-4')} Çık</a>
        <strong class="min-w-0 flex-1 truncate">${esc(cfg.title)}</strong>
        <span class="badge badge-success badge-soft">${icon('check', 'size-3')} ${ok}</span>
        <span class="badge badge-error badge-soft">${icon('x', 'size-3')} ${bad}</span>
        <span class="badge badge-ghost">${i + 1}/${items.length}</span>
      </div>
      <progress class="progress progress-primary mb-4 h-1.5 w-full" value="${i}" max="${items.length}"></progress>
      <div class="panel">
        <div class="mb-3 flex flex-wrap gap-1.5">${badges(q, exam)}</div>
        <div class="prose-p mb-4 text-[1.05rem]">${rich(q.q)}</div>
        <div class="flex flex-col gap-2.5">${optionsHTML(item, answered)}</div>
        ${answered ? explainHTML(q) : ''}
        <div class="mt-4 flex items-center gap-2">
          ${answered ? '' : '<button class="btn btn-ghost btn-sm" id="skip">Boş geç</button>'}
          <span class="flex-1"></span>
          ${answered ? `<button class="btn btn-primary" id="next">${i + 1 < items.length ? 'Sonraki soru' : 'Sonuçları gör'} ${icon('arrowRight', 'size-4')}</button>` : ''}
        </div>
      </div>
      <p class="mt-3 hidden text-xs text-base-content/50 lg:block">Kısayollar: <kbd class="kbd kbd-xs">A</kbd>–<kbd class="kbd kbd-xs">${LETTERS[q.o.length - 1]}</kbd> seçim · <kbd class="kbd kbd-xs">Enter</kbd> sonraki</p>`;

    view.querySelectorAll('.opt').forEach((b) => { b.onclick = () => choose(+b.dataset.orig); });
    const nx = view.querySelector('#next'); if (nx) { nx.onclick = next; nx.focus({ preventScroll: true }); }
    const sk = view.querySelector('#skip'); if (sk) sk.onclick = () => { skipped++; i++; answered = false; render(); };
    const ask = view.querySelector('[data-ask]'); if (ask) ask.onclick = () => askAssistant(q, exam);
  }

  function choose(orig) {
    if (answered) return;
    const item = items[i];
    item.pick = orig;
    const correct = orig === item.q.a;
    if (correct) ok++; else bad++;
    recordAnswer(item.q, correct);
    answered = true;
    render();
  }
  function next() { i++; answered = false; render(); window.scrollTo(0, 0); }

  function summary() {
    const total = ok + bad, p = pct(ok, total);
    if (total && p >= 80) celebrate();
    view.innerHTML = `
      <div class="panel py-10 text-center">
        <div class="mx-auto mb-3 grid size-16 place-items-center rounded-full bg-primary/10 text-primary">${icon('trophy', 'size-8')}</div>
        <h1 class="page-title">Set tamamlandı!</h1>
        <p class="my-3 text-6xl font-black tracking-tight text-primary">%${p}</p>
        <p class="text-base-content/60">${ok} doğru · ${bad} yanlış · ${skipped} boş</p>
        <div class="mt-5 flex flex-wrap justify-center gap-2">
          <button class="btn btn-primary" id="again">${icon('refresh', 'size-4')} Yeni set çöz</button>
          ${bad ? `<a class="btn" href="#/yanlislar">${icon('wrong', 'size-4')} Yanlışlarımı tekrar et</a>` : ''}
          <a class="btn btn-ghost" href="${cfg.back || '#/dersler'}">Geri dön</a>
        </div>
      </div>`;
    view.querySelector('#again').onclick = () => (cfg.onAgain ? cfg.onAgain() : go('dersler'));
  }

  function onKey(e) {
    if (e.target.closest('input, textarea, select, dialog')) return;
    const item = items[i];
    if (!item) return;
    const k = e.key.toUpperCase();
    const idx = LETTERS.indexOf(k) >= 0 ? LETTERS.indexOf(k) : '123456'.indexOf(e.key);
    if (!answered && idx >= 0 && idx < item.order.length) { choose(item.order[idx]); return; }
    if (answered && (e.key === 'Enter' || e.key === 'ArrowRight')) { e.preventDefault(); next(); }
  }
  document.addEventListener('keydown', onKey);
  render();
  return () => document.removeEventListener('keydown', onKey);
}

/* -------------------- Deneme sınavı -------------------- */
export function runExam(view, cfg) {
  const { exam } = cfg;
  const items = prepare(cfg.questions);
  const started = Date.now();
  let i = 0, remaining = cfg.seconds, finished = false, timer = null;

  function render() {
    const item = items[i], q = item.q;
    const answeredCount = items.filter((x) => x.pick !== null).length;
    view.innerHTML = `
      <div class="sticky top-14 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-base-300/60 bg-base-200/90 px-4 py-2 backdrop-blur lg:top-0 lg:-mx-8 lg:px-8">
        <strong class="min-w-0 flex-1 truncate">${esc(cfg.title)}</strong>
        <span class="badge badge-ghost">${answeredCount}/${items.length}</span>
        <span class="badge badge-lg gap-1 font-mono font-bold ${remaining < 60 ? 'badge-error' : 'badge-primary'}" id="timer">${icon('clock', 'size-4')} <span>${fmtTime(remaining)}</span></span>
        <button class="btn btn-primary btn-sm" id="finish">Bitir</button>
        <div id="pace" class="w-full text-[12.5px] leading-tight empty:hidden">${paceHTML()}</div>
      </div>
      <div class="panel">
        <div class="mb-3 flex flex-wrap items-center gap-1.5"><strong class="mr-1">Soru ${i + 1}</strong>${badges(q, exam)}</div>
        <div class="prose-p mb-4 text-[1.05rem]">${rich(q.q)}</div>
        <div class="flex flex-col gap-2.5">${optionsHTML(item, false)}</div>
        <div class="mt-4 flex items-center gap-2">
          <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>${icon('arrowLeft', 'size-4')} Önceki</button>
          <span class="flex-1"></span>
          ${item.pick !== null ? '<button class="btn btn-ghost btn-sm" id="clear">Cevabı sil</button>' : ''}
          <button class="btn btn-primary" id="next" ${i === items.length - 1 ? 'disabled' : ''}>Sonraki ${icon('arrowRight', 'size-4')}</button>
        </div>
      </div>
      <div class="panel mt-4">
        <h3 class="mb-2 font-bold">Soru haritası</h3>
        <div class="flex flex-wrap gap-1.5">${items.map((x, k) => `<button data-go="${k}" aria-label="Soru ${k + 1}" class="btn btn-sm btn-square ${k === i ? 'btn-primary' : x.pick !== null ? 'btn-soft btn-primary' : 'btn-ghost border-base-300'}">${k + 1}</button>`).join('')}</div>
      </div>`;

    view.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { const o = +b.dataset.orig; item.pick = item.pick === o ? null : o; render(); }; });
    view.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { i = +b.dataset.go; render(); window.scrollTo(0, 0); }; });
    view.querySelector('#prev').onclick = () => { if (i > 0) { i--; render(); } };
    view.querySelector('#next').onclick = () => { if (i < items.length - 1) { i++; render(); } };
    const cl = view.querySelector('#clear'); if (cl) cl.onclick = () => { item.pick = null; render(); };
    view.querySelector('#finish').onclick = async () => {
      const blank = items.filter((x) => x.pick === null).length;
      const msg = blank ? `${blank} soru boş. Yine de sınavı bitirmek istiyor musun?` : 'Sınavı bitirip sonuçları görmek istiyor musun?';
      if (await confirmDialog(msg, { okText: 'Sınavı bitir', title: 'Sınavı bitir' })) finish();
    };
  }

  // Tempo: geçen süreye göre işaretlenmiş olması gereken soru sayısıyla karşılaştırma
  function paceHTML() {
    const total = items.length, elapsed = cfg.seconds - remaining;
    if (total < 10 || elapsed < 60) return '';
    const done = items.filter((x) => x.pick !== null).length;
    const blank = total - done;
    if (!exam.penalty && remaining <= 300 && blank) {
      return `<span class="font-semibold text-error">${icon('warn', 'inline size-3.5 -mt-0.5')} Son ${Math.ceil(remaining / 60)} dakika: ${blank} soru boş. Yanlış doğruyu götürmüyor, hepsini işaretle.</span>`;
    }
    const ideal = Math.min(total, Math.floor((elapsed / cfg.seconds) * total));
    const diff = done - ideal;
    const per = Math.round(cfg.seconds / total);
    return diff >= -2
      ? `<span class="text-success">${icon('check', 'inline size-3.5 -mt-0.5')} Tempo iyi: ${done} soru işaretli, olması gereken ${ideal}. Soru başına ≈${per} sn.</span>`
      : `<span class="tone-warn">${icon('clock', 'inline size-3.5 -mt-0.5')} ${-diff} soru gerideysin (${done} / ${ideal}). Takıldığın soruyu geç, sonra dön.</span>`;
  }

  function tick() {
    remaining--;
    if (remaining % 5 === 0) { const pe = view.querySelector('#pace'); if (pe) pe.innerHTML = paceHTML(); }
    const t = view.querySelector('#timer');
    if (t) {
      t.querySelector('span').textContent = fmtTime(remaining);
      if (remaining < 60) { t.classList.remove('badge-primary'); t.classList.add('badge-error'); }
    }
    if (remaining <= 0) { toast('Süre doldu!'); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); finish(); }
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    const bySubject = {};
    let correct = 0, wrong = 0, blank = 0;
    for (const x of items) {
      const b = bySubject[x.q.s] || (bySubject[x.q.s] = { d: 0, y: 0, b: 0 });
      if (x.pick === null) { blank++; b.b++; continue; }
      const ok = x.pick === x.q.a;
      if (ok) { correct++; b.d++; } else { wrong++; b.y++; }
      recordAnswer(x.q, ok);
    }
    const r = {
      t: Date.now(), x: exam.id, title: cfg.title, total: items.length, correct, wrong, empty: blank,
      penalty: exam.penalty, net: netOf(correct, wrong, exam.penalty),
      secs: Math.round((Date.now() - started) / 1000), bySubject
    };
    recordResult(r);
    results(r);
  }

  function results(r) {
    const target = targetOf(exam);
    const score = scoreOf(r.net, r.total);
    const passed = target && score >= target;
    if (target ? passed : (r.total && r.correct / r.total >= 0.8)) celebrate();
    // En çok soru kaybedilen dersler (yanlış + boş)
    const lost = Object.entries(r.bySubject).map(([sid, b]) => ({ sid, n: b.y + b.b })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 3);
    view.innerHTML = `
      <div class="panel py-8 text-center">
        <p class="text-base-content/60">${esc(cfg.title)}</p>
        ${target ? `<p class="my-2 text-6xl font-black tracking-tight ${passed ? 'text-success' : 'text-primary'}">${score} <span class="text-2xl font-bold">puan</span></p>
        <p class="mb-2"><span class="badge ${passed ? 'badge-success' : 'badge-error'} badge-soft font-semibold">${passed ? `Hedefin (${target}) üzerinde` : `Hedefe ${target - score} puan · yaklaşık ${Math.ceil(((target - score) / 100) * r.total)} soru eksik`}</span></p>`
        : `<p class="my-2 text-6xl font-black tracking-tight text-primary">${fmtNum(r.net)} <span class="text-2xl font-bold">net</span></p>`}
        <div class="stats stats-horizontal mx-auto mt-2 bg-base-200">
          <div class="stat px-4 py-2"><div class="stat-title">Doğru</div><div class="stat-value text-2xl text-success">${r.correct}</div></div>
          <div class="stat px-4 py-2"><div class="stat-title">Yanlış</div><div class="stat-value text-2xl text-error">${r.wrong}</div></div>
          <div class="stat px-4 py-2"><div class="stat-title">Boş</div><div class="stat-value text-2xl">${r.empty}</div></div>
        </div>
        <p class="mt-3 text-sm text-base-content/60">Süre ${fmtTime(r.secs)} · ${penaltyText(r.penalty)}</p>
        <div class="mt-4 flex flex-wrap justify-center gap-2">
          <a class="btn btn-primary" href="#/deneme">Yeni deneme</a>
          ${r.wrong ? '<a class="btn" href="#/yanlislar">Yanlışlarımı çalış</a>' : ''}
          <a class="btn btn-ghost" href="#/istatistik">İlerleme</a>
        </div>
      </div>

      ${(!r.penalty && r.empty) || lost.length || rushed(exam, r) ? `<div class="list-card mt-4">
        <div class="flex items-center gap-2 px-3.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-base-content/60">${icon('bulb', 'size-3.5')} Koçun notu</div>
        ${!r.penalty && r.empty ? `<div class="flex items-start gap-2.5 px-3.5 py-2.5 text-[13.5px] leading-snug"><span class="mt-0.5 text-error">${icon('warn', 'size-4')}</span>
          <span><b>${r.empty} soruyu boş bıraktın.</b> Bu sınavda yanlış doğruyu götürmüyor: emin olmasan da her soruyu işaretle, süre bitmeden boşları doldur.</span></div>` : ''}
        ${rushed(exam, r) ? `<div class="flex items-start gap-2.5 px-3.5 py-2.5 text-[13.5px] leading-snug"><span class="mt-0.5 text-error">${icon('clock', 'size-4')}</span>
          <span><b>Sürenin %${Math.round(rushed(exam, r) * 100)}'ini kullandın.</b> Acele etme: soru kökünü ikinci kez oku, kalan sürede işaretlediklerini kontrol et.</span></div>` : ''}
        ${lost.map((x) => `<a class="flex items-center gap-2.5 px-3.5 py-2.5 text-[13.5px] leading-snug" href="#/dersler/${encodeURIComponent(x.sid)}">
          <span class="text-primary">${icon('target', 'size-4')}</span><span class="min-w-0 flex-1"><b>${esc(subjectOf(exam, x.sid).name)}</b>: ${x.n} soru kaybettin. Bu dersi çalış.</span>${icon('right', 'size-4 opacity-40')}</a>`).join('')}
      </div>` : ''}

      <div class="panel mt-4">
        <h2 class="mb-2 text-lg font-bold">Ders bazında sonuç</h2>
        <div class="overflow-x-auto"><table class="table table-sm">
          <thead><tr><th>Ders</th><th>D</th><th>Y</th><th>B</th><th>Net</th></tr></thead>
          <tbody>${Object.entries(r.bySubject).map(([sid, b]) => `
            <tr><td>${esc(subjectOf(exam, sid).name)}</td><td>${b.d}</td><td>${b.y}</td><td>${b.b}</td><td class="font-bold">${fmtNum(netOf(b.d, b.y, r.penalty))}</td></tr>`).join('')}
          </tbody>
        </table></div>
      </div>

      <h2 class="section-title">Cevap anahtarı ve çözümler</h2>
      <div class="flex flex-col gap-2">${items.map((x, k) => {
        const st = x.pick === null ? ['Boş', 'badge-ghost'] : x.pick === x.q.a ? ['Doğru', 'badge-success'] : ['Yanlış', 'badge-error'];
        return `<details class="panel !p-0">
          <summary class="flex cursor-pointer items-center gap-2 p-4"><strong>Soru ${k + 1}</strong><span class="badge badge-ghost badge-sm">${esc(subjectOf(exam, x.q.s).name)}</span><span class="flex-1"></span><span class="badge ${st[1]}">${st[0]}</span>${icon('down', 'size-4 opacity-50')}</summary>
          <div class="px-4 pb-4">
            <div class="prose-p mb-3">${rich(x.q.q)}</div>
            <div class="flex flex-col gap-2">${optionsHTML(x, true)}</div>
            ${explainHTML(x.q)}
          </div>
        </details>`;
      }).join('')}</div>`;
    view.querySelectorAll('[data-ask]').forEach((b) => {
      b.onclick = () => { const it = items.find((x) => x.q.id === b.dataset.ask); if (it) askAssistant(it.q, exam); };
    });
    window.scrollTo(0, 0);
  }

  const beforeUnload = (e) => { if (!finished) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  timer = setInterval(tick, 1000);
  render();
  return () => { clearInterval(timer); window.removeEventListener('beforeunload', beforeUnload); };
}
