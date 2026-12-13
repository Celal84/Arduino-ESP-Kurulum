/* Pusula — istatistikler (Chart.js) */
import { Chart, BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler } from 'chart.js';
import { S, activeExam, answersOf, resultsOf, subjectStats, streak, today, questionsOf, subjectOf } from '../lib/db.js';
import { icon, esc, pct, fmtNum, empty } from '../lib/ui.js';
import { noExam, statGrid, colorDot } from './common.js';
import { topicMap, targetOf, estimateOf, scoreOf, estimateHistory } from '../lib/plan.js';

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler);

export function statsPage(view) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  const answers = answersOf(exam.id);
  const ok = answers.filter((a) => a.ok).length;
  const results = resultsOf(exam.id);
  const best = results.length ? Math.max(...results.map((r) => r.net)) : 0;
  const stats = subjectStats(exam.id);

  const days = [];
  for (let k = 13; k >= 0; k--) {
    const d = new Date(); d.setDate(d.getDate() - k);
    days.push({ n: S.progress.daily[today(d)] || 0, label: d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) });
  }

  const qById = Object.fromEntries(questionsOf(exam.id).map((q) => [q.id, q]));
  const byTopic = {};
  answers.forEach((a) => {
    const q = qById[a.id]; if (!q || !q.t) return;
    const k = q.s + '|' + q.t;
    const o = byTopic[k] || (byTopic[k] = { s: q.s, t: q.t, n: 0, ok: 0 });
    o.n++; if (a.ok) o.ok++;
  });
  const weak = Object.values(byTopic).filter((x) => x.n >= 2 && x.ok / x.n < 0.7).sort((a, b) => a.ok / a.n - b.ok / b.n).slice(0, 5);
  // Tek konulu derste (her kanun tek satır) konu adı yerine ders adı gösterilir
  const single = (sid) => (subjectOf(exam, sid).topics || []).length <= 1;
  const subs = exam.subjects.filter((s) => stats[s.id]);
  const last = results.slice(-12);
  // Koç görünümü: tahmini puan ve puanın hangi derslerde kaybolduğu
  const map = topicMap(exam);
  const target = targetOf(exam);
  const est = estimateOf(exam, map, answers.length);
  const loss = exam.subjects.map((s) => ({ s, n: map.filter((r) => r.s.id === s.id).reduce((n, r) => n + r.gain, 0) }))
    .filter((x) => x.s.count > 0 && x.n >= 0.5).sort((a, b) => b.n - a.n);
  const maxLoss = loss[0]?.n || 1;
  const hist = estimateHistory(exam.id).slice(-60);
  // Bölüm bazında (ör. Ortak %70 / Teknik %30) tahmini doğru sayısı
  const groups = [...new Set(exam.subjects.map((s) => s.group).filter(Boolean))].map((g) => {
    const rows = map.filter((r) => r.s.group === g);
    const w = rows.reduce((n, r) => n + r.weight, 0);
    return { g: g.replace(/\s*\(.*\)\s*$/, ''), total: Math.round(w), ok: Math.round(rows.reduce((n, r) => n + r.weight * r.p, 0)) };
  });

  view.innerHTML = `
    <div class="mb-5"><h1 class="page-title">İlerleme</h1><p class="page-sub">${esc(exam.name)} · nerede güçlüsün, nereye odaklanmalısın?</p></div>
    ${statGrid([
      ['Çözülen soru', answers.length],
      ['Genel başarı', `%${pct(ok, answers.length)}`],
      ['Çalışma serisi', `${streak()} <span class="text-base font-semibold">gün</span>`],
      target ? ['Tahmini puan', est != null ? est : '—', `hedef ${target}`] : ['En yüksek net', fmtNum(best), `${results.length} deneme`],
      ['Odak süresi', `${S.progress.pomodoro.minutes} <span class="text-base font-semibold">dk</span>`]
    ])}

    <a class="btn btn-sm mt-3" href="#/pomodoro">${icon('timer', 'size-4')} Odak sayacı (Pomodoro)</a>

    ${answers.length >= 20 && loss.length ? `<div class="panel mt-4"><h2 class="text-lg font-bold">Puan nerede kayboluyor?</h2>
      <p class="mb-3 text-[13px] text-base-content/60">Bugün sınava girsen her dersten kaç soru kaybedeceğinin tahmini. En üstteki derse çalışmak en çok puanı getirir.</p>
      ${groups.length > 1 ? `<div class="mb-3 grid gap-2" style="grid-template-columns:repeat(${Math.min(3, groups.length)},minmax(0,1fr))">${groups.map((x) => `
        <div class="rounded-xl bg-base-200 px-3 py-2"><div class="truncate text-[12px] text-base-content/60">${esc(x.g)}</div>
          <div class="font-extrabold">${x.ok} <span class="text-[13px] font-semibold text-base-content/60">/ ${x.total} doğru</span></div></div>`).join('')}</div>` : ''}
      <div class="flex flex-col gap-2.5">${loss.slice(0, 8).map(({ s, n }) => `<a class="block" href="#/dersler/${encodeURIComponent(s.id)}">
        <div class="mb-1 flex items-center gap-2 text-[13.5px]">${colorDot(s)}<span class="min-w-0 flex-1 truncate font-semibold">${esc(s.name)}</span>
          <span class="shrink-0 text-base-content/70"><b class="text-error">−${n.toFixed(1).replace('.', ',')}</b> / ${s.count} soru</span></div>
        <div class="h-2 overflow-hidden rounded-full bg-base-300/60"><div class="h-full rounded-full bg-error/80" style="width:${Math.round((n / maxLoss) * 100)}%"></div></div></a>`).join('')}</div>
      ${loss.length > 8 ? `<a class="mt-3 inline-block text-[13px] font-semibold text-primary" href="#/plan">Tüm konular: Konu Haritası</a>` : ''}</div>` : ''}

    ${hist.length >= 2 ? `<div class="panel mt-4"><h2 class="text-lg font-bold">Tahmini puan gelişimi</h2>
      <p class="mb-3 text-[13px] text-base-content/60">Her gün kaydedilir.${target ? ` Kesik çizgi: hedef ${target}.` : ''}</p>
      <div class="h-52"><canvas id="c-est" role="img" aria-label="Tahmini puanın günlere göre gelişimi"></canvas></div></div>` : ''}

    <div class="panel mt-4"><h2 class="mb-3 text-lg font-bold">Son 14 gün</h2><div class="h-52"><canvas id="c-days" role="img" aria-label="Son 14 günde çözülen soru sayıları"></canvas></div></div>

    <div class="panel mt-4"><h2 class="mb-3 text-lg font-bold">Ders bazında başarı</h2>
      ${subs.length ? `<div style="height:${Math.max(120, subs.length * 38)}px"><canvas id="c-subs" role="img" aria-label="Ders bazında başarı yüzdeleri"></canvas></div>` : '<p class="text-base-content/60">Soru çözdükçe burada ders bazında başarın görünecek.</p>'}</div>

    ${weak.length ? `<div class="panel mt-4"><h2 class="mb-3 text-lg font-bold">Odaklanman gereken konular</h2>
      <div class="flex flex-col gap-2">${weak.map((w) => `<div class="flex items-center gap-2">
        <span class="min-w-0 flex-1 truncate">${single(w.s) ? `<strong>${esc(subjectOf(exam, w.s).name)}</strong>` : `${esc(subjectOf(exam, w.s).name)} · <strong>${esc(w.t)}</strong>`}</span>
        <span class="badge badge-error badge-soft">%${pct(w.ok, w.n)}</span>
        <a class="btn btn-xs btn-primary btn-soft" href="#/dersler/${encodeURIComponent(w.s)}/${single(w.s) ? 'tumu' : encodeURIComponent(w.t)}">Çalış</a></div>`).join('')}</div></div>` : ''}

    <div class="panel mt-4"><h2 class="${target ? '' : 'mb-3 '}text-lg font-bold">${target ? 'Deneme puanları' : 'Deneme netleri'}</h2>${target ? `<p class="mb-3 text-[13px] text-base-content/60">Kesik çizgi: hedef ${target}.</p>` : ''}
      ${last.length ? '<div class="h-52"><canvas id="c-nets" role="img" aria-label="Son denemelerin netleri"></canvas></div>' : `<p class="text-base-content/60">Henüz deneme çözmedin. <a class="link link-primary" href="#/deneme">İlk denemeni çöz</a></p>`}</div>
    ${answers.length ? '' : `<div class="mt-4">${empty('chart', 'Henüz veri yok', 'Soru çözmeye başladığında istatistiklerin burada birikir.', `<a class="btn btn-primary" href="#/dersler">${icon('play', 'size-4')} Başla</a>`)}</div>`}`;

  const css = getComputedStyle(document.documentElement);
  const v = (n) => css.getPropertyValue(n).trim();
  const primary = v('--color-primary'), text = v('--color-base-content'), grid = v('--color-base-300');
  Chart.defaults.color = text;
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  const scales = (extra = {}) => ({ x: { grid: { display: false }, ...extra.x }, y: { beginAtZero: true, grid: { color: grid }, ticks: { precision: 0 }, ...extra.y } });
  const charts = [];
  const mk = (id, config) => { const c = view.querySelector(id); if (c) charts.push(new Chart(c, config)); };

  mk('#c-days', {
    type: 'bar',
    data: { labels: days.map((d) => d.label), datasets: [{ data: days.map((d) => d.n), backgroundColor: days.map((_, i) => (i === 13 ? v('--color-accent') : primary)), borderRadius: 6, maxBarThickness: 28 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.parsed.y} soru` } } }, scales: scales() }
  });
  mk('#c-subs', {
    type: 'bar',
    data: { labels: subs.map((s) => s.name), datasets: [{ data: subs.map((s) => pct(stats[s.id].ok, stats[s.id].total)), backgroundColor: subs.map((s) => s.color), borderRadius: 6, maxBarThickness: 22 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `%${c.parsed.x} (${stats[subs[c.dataIndex].id].total} soru)` } } },
      scales: { x: { min: 0, max: 100, grid: { color: grid }, ticks: { callback: (x) => '%' + x } }, y: { grid: { display: false } } } }
  });
  mk('#c-est', {
    type: 'line',
    data: { labels: hist.map((x) => { const [y, m, d] = x.d.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }); }),
      datasets: [
        { data: hist.map((x) => x.v), borderColor: primary, backgroundColor: primary, tension: 0.3, pointRadius: 3, borderWidth: 2.5 },
        ...(target ? [{ data: hist.map(() => target), borderColor: v('--color-success'), borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 }] : [])] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { filter: (c) => c.datasetIndex === 0, callbacks: { label: (c) => `${c.parsed.y} puan` } } }, scales: scales({ y: { max: 100 } }) }
  });
  mk('#c-nets', {
    type: 'line',
    data: { labels: last.map((r) => new Date(r.t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })), datasets: [
      { data: last.map((r) => (target ? scoreOf(r.net, r.total) : +r.net.toFixed(2))), borderColor: primary, backgroundColor: primary, tension: 0.3, pointRadius: 4, borderWidth: 2.5 },
      ...(target ? [{ data: last.map(() => target), borderColor: v('--color-success'), borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 }] : [])] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { filter: (c) => c.datasetIndex === 0, callbacks: { label: (c) => (target ? `${c.parsed.y} puan · ${last[c.dataIndex].total} soru` : `${fmtNum(c.parsed.y)} net / ${last[c.dataIndex].total} soru`) } } }, scales: scales({ y: target ? { max: 100 } : { ticks: {} } }) }
  });
  return () => charts.forEach((c) => c.destroy());
}
