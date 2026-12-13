/* Pusula — konu haritası: sınavın bütün konuları ve durumları; hiçbir konu gözden kaçmasın */
import { activeExam, answersOf } from '../lib/db.js';
import { icon, esc } from '../lib/ui.js';
import { topicMap, TOPIC_STATES, daysLeft, targetOf, estimateOf, roadmap, rowHref } from '../lib/plan.js';
import { noExam, colorDot, groupBy } from './common.js';

const FILTERS = [
  ['', 'Tümü', () => true],
  ['acik', 'Açık', (r) => r.st === 'yeni' || r.st === 'devam'],
  ['zayif', 'Zayıf', (r) => r.st === 'zayif'],
  ['tekrar', 'Tekrar zamanı', (r) => r.st === 'tekrar'],
  ['bos', 'Soru yok', (r) => r.st === 'bos'],
  ['tamam', 'Tamam', (r) => r.st === 'tamam']
];

export function planPage(view) {
  const exam = activeExam();
  if (!exam) return noExam(view);
  const map = topicMap(exam);
  const D = daysLeft(exam);
  const done = map.filter((r) => r.st === 'tamam' || r.st === 'tekrar').length;
  const target = targetOf(exam);
  const est = estimateOf(exam, map, answersOf(exam.id).length);
  let filter = '';
  const enc = encodeURIComponent;
  const road = roadmap(exam);
  const dm = (d) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

  view.innerHTML = `
    <div class="mb-3"><h1 class="page-title">Konu Haritası</h1>
      <p class="page-sub">${map.length} konudan ${done} tanesi tamam${D != null && D >= 0 ? ` · sınava ${D} gün` : ''}. En çok puan getirecek konular üstte; “+ soru” o konudan kazanabileceğin soru sayısı.${est != null && target ? ` Tahmini puan <b>${est}</b> · hedef <b>${target}</b>.` : ''}</p></div>
    ${road.length ? `<section class="list-card mb-3" aria-label="Yol haritası">
      <div class="px-3.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-base-content/60">Yol haritası</div>
      ${road.map((r) => `<div class="flex items-center gap-3 px-3.5 py-2 ${r.now ? 'bg-primary/5' : ''}">
        <span class="size-2.5 shrink-0 rounded-full ${r.now ? 'bg-primary' : 'bg-base-300'}"></span>
        <span class="min-w-0 flex-1"><span class="block text-[0.875rem] font-semibold ${r.now ? 'text-primary' : ''}">${r.label}${r.now ? ' · şimdi' : ''}</span>
          <span class="block text-[12.5px] text-base-content/60">${{ konu: 'Her gün yeni konu, haftada 1 deneme', pekis: 'Açık konuları kapat, haftada 1 deneme', deneme: 'Konular bitmiş olmalı; haftada 2 tam deneme', son: 'Yalnızca tekrar; 3 tam deneme' }[r.id]}</span></span>
        <span class="shrink-0 text-right text-[12.5px] font-semibold tabular-nums text-base-content/70">${dm(r.from)} – ${dm(r.to)}</span></div>`).join('')}
    </section>` : ''}
    <div class="chips mb-1" role="tablist" aria-label="Durum">
      ${FILTERS.map(([id, label, fn]) => `<button class="chip ${id ? '' : 'on'}" data-f="${id}" role="tab">${label} · ${map.filter(fn).length}</button>`).join('')}
    </div>
    <div id="map"></div>`;

  const draw = () => {
    const fn = FILTERS.find((f) => f[0] === filter)[2];
    const line = (r, title) => {
      const st = TOPIC_STATES[r.st];
      const w = r.weight >= 1 ? ` · sınavda ${r.all ? '' : '≈'}${Math.round(r.weight)}` : '';
      const body = `<span class="min-w-0 flex-1"><span class="row-title !whitespace-normal !text-[0.875rem]">${esc(title)}</span>
        <span class="row-sub !whitespace-normal">bankada ${r.pool}${r.n ? ` · ${r.seen.size} çözüldü · %${r.acc}` : ''}${w}${r.st !== 'tamam' && r.gain >= 0.5 ? ` · <b class="text-base-content/80">+${r.gain.toFixed(1).replace('.', ',')} soru</b>` : ''}</span></span>
        <span class="badge badge-sm ${st.badge} shrink-0 font-semibold">${st.label}</span>`;
      return r.pool
        ? `<a class="list-row" href="${rowHref(r)}">${body}${icon('right', 'size-4 opacity-40')}</a>`
        : `<a class="list-row" href="#/icerik/sorular/uret/${enc(r.s.id)}${r.t && !r.all ? '/' + enc(r.t) : ''}">${body}${icon('wand', 'size-4 text-primary')}</a>`;
    };
    const shown = map.filter(fn);
    // Tek konulu dersler (her kanun tek satır) bölüm başlığı altında, çok konulu dersler kendi başlığıyla
    const singles = groupBy(shown.filter((r) => r.all), (r) => r.s.group);
    const html = [...singles].map(([g, rows]) => `<h2 class="group-title">${esc(g || 'Dersler')} · ${rows.reduce((n, r) => n + r.s.count, 0)} soru</h2>
        <div class="list-card">${rows.sort((a, b) => b.gain - a.gain).map((r) => line(r, r.s.name)).join('')}</div>`).join('')
      + exam.subjects.map((s) => {
        const rows = shown.filter((r) => r.s.id === s.id && !r.all).sort((a, b) => b.gain - a.gain);
        if (!rows.length) return '';
        return `<h2 class="group-title flex items-center gap-1.5">${colorDot(s)} ${esc(s.name)} · sınavda ${s.count} soru</h2>
          <div class="list-card">${rows.map((r) => line(r, r.t || 'Tüm konular')).join('')}</div>`;
      }).join('');
    view.querySelector('#map').innerHTML = html || '<p class="mt-4 rounded-box border border-dashed border-base-300 px-3.5 py-3 text-[13px] text-base-content/60">Bu durumda konu yok.</p>';
  };
  view.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => {
    filter = b.dataset.f;
    view.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  }; });
  draw();
}
