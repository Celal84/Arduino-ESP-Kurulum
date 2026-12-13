/* Pusula — sayfalar arası ortak yardımcılar */
import { S, questionsOf } from '../lib/db.js';
import { empty, icon } from '../lib/ui.js';

export function noExam(view) {
  view.innerHTML = empty('cap', 'Hangi sınava hazırlanıyorsun?',
    'Pusula’da içerik sınava göre düzenlenir: önce sınavını ekle, dersleri ve konuları onun altında görürsün. Hazır bir sınav paketin varsa (notlar, kartlar ve sorular) doğrudan yükleyebilirsin.',
    `<a class="btn btn-primary" href="#/sinavlar/yeni">${icon('plus', 'size-4')} Sınav ekle</a>
     <label class="btn" for="first-pack">${icon('download', 'size-4')} Paket ya da yedek yükle</label>
     <input id="first-pack" type="file" hidden>
     <p class="mt-1 w-full text-xs text-base-content/60">Önceki Pusula'dan aldığın yedeği (pusula-yedek-….json) ya da bir sınav paketini buradan seçebilirsin.</p>`);
  view.querySelector('#first-pack').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const [{ openDataFile }, { go }] = await Promise.all([import('./content.js'), import('../lib/ui.js')]);
    openDataFile(f, () => go(''));
  };
}

// Önce yanlış yapılanlar, sonra hiç çözülmemişler, en son çözülmüş olanlar.
export function pickQuestions(pool, n) {
  const seen = new Set(S.progress.answers.map((a) => a.id));
  const wrong = S.progress.wrong;
  const score = (q) => (wrong[q.id] ? 0 : seen.has(q.id) ? 2 : 1) + Math.random();
  return pool.map((q) => [score(q), q]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}

/** Sınavın gerçek soru dağılımını `total` soruya ölçekler (en büyük kalan yöntemi). */
export function distribute(exam, total, subjectIds) {
  const subs = exam.subjects.filter((s) => (!subjectIds || subjectIds.includes(s.id)) && s.count > 0);
  const sum = subs.reduce((n, s) => n + s.count, 0);
  if (!sum) return [];
  total = Math.min(total, sum);
  const rows = subs.map((s) => { const exact = (s.count / sum) * total; return { s, n: Math.floor(exact), frac: exact - Math.floor(exact) }; });
  let left = total - rows.reduce((n, r) => n + r.n, 0);
  rows.slice().sort((a, b) => b.frac - a.frac).forEach((r) => { if (left > 0) { r.n++; left--; } });
  return rows.map((r) => ({ subject: r.s, want: r.n, have: questionsOf(exam.id, r.s.id).length }));
}

export const groupBy = (list, key) => {
  const out = new Map();
  list.forEach((x) => { const k = key(x) || ''; if (!out.has(k)) out.set(k, []); out.get(k).push(x); });
  return out;
};

/** Ders rozeti: kanun numarasıyla başlayan derslerde numara (657), diğerlerinde baş harfler (AN). */
export function subjectMark(name) {
  const n = String(name || '').trim();
  const num = /^(\d{1,4})\b/.exec(n);
  if (num) return num[1];
  const words = n.split(/\s+/).filter((w) => w.length > 2 && !/^(ve|ile|için|veya)$/i.test(w));
  return ((words[0]?.[0] || n[0] || '?') + (words[1]?.[0] || '')).toLocaleUpperCase('tr');
}
export const subjectDot = (s, cls = 'size-10 text-sm') => {
  const m = subjectMark(s.name);
  return `<span class="grid ${cls} shrink-0 place-items-center rounded-xl font-extrabold text-white ${m.length > 3 ? '!text-[0.65rem]' : m.length > 2 ? '!text-[0.75rem]' : ''}" style="background:${s.color}" aria-hidden="true">${m}</span>`;
};
/** Liste satırı için küçük renk noktası */
export const colorDot = (s) => `<span class="size-2.5 shrink-0 rounded-full" style="background:${s.color}" aria-hidden="true"></span>`;

/** Küçük istatistik kutuları: mobilde 2 sütun. items: [[etiket, değer, açıklama?]] */
export const statGrid = (items) => `<div class="grid grid-cols-2 gap-2.5 ${items.length > 4 ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-4'}">${items.map(([label, value, desc]) => `
  <div class="panel !px-3.5 !py-3"><div class="text-xs font-medium text-base-content/60">${label}</div>
    <div class="text-xl font-extrabold tracking-tight sm:text-3xl">${value}</div>
    ${desc ? `<div class="text-xs text-base-content/60">${desc}</div>` : ''}</div>`).join('')}</div>`;

/** Tek satırda küçük sayılar (ana sayfa). items: [[değer, etiket]] */
export const statStrip = (items) => `<div class="panel grid !px-0 !py-3" style="grid-template-columns:repeat(${items.length},minmax(0,1fr))">${items.map(([v, l], i) => `
  <div class="text-center ${i ? 'border-l border-base-300/60' : ''}"><div class="text-lg font-extrabold leading-tight">${v}</div><div class="truncate px-1 text-[11px] text-base-content/60">${l}</div></div>`).join('')}</div>`;

/** Gezinme satırı: simge, başlık, alt yazı, sağda ok ya da rozet */
export const navRow = (href, ico, title, sub, tone = 'bg-primary/10 text-primary', right = '') => `
  <a class="list-row" href="${href}"><span class="list-ico ${tone}">${icon(ico, 'size-[18px]')}</span>
    <span class="min-w-0 flex-1"><span class="row-title">${title}</span>${sub ? `<span class="row-sub">${sub}</span>` : ''}</span>
    ${right || icon('right', 'size-4 opacity-40')}</a>`;

/** İlerleme halkası. inner: ortadaki içerik (HTML) */
export const ring = (value, { size = 64, stroke = 7, tone = 'text-primary', track = 'text-base-300/70', inner = '', label = '' } = {}) => {
  const r = (size - stroke) / 2, c = +(2 * Math.PI * r).toFixed(1), v = Math.max(0, Math.min(100, value));
  return `<div class="relative shrink-0" style="width:${size}px;height:${size}px" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100" aria-label="${label}">
    <svg viewBox="0 0 ${size} ${size}" class="size-full -rotate-90" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="${stroke}" class="${track}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" class="${tone}" stroke-dasharray="${c}" stroke-dashoffset="${(c * (1 - v / 100)).toFixed(1)}"/></svg>
    <span class="absolute inset-0 flex flex-col items-center justify-center">${inner}</span></div>`;
};
