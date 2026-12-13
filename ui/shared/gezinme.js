// Ortak gezinme: alt sayfalar sağdan kayar; "‹ Geri", Esc ve fare geri tuşu geri döner; alttan açılan kutu.
// Simgeler bu projeye ait yalın çizimlerdir.
const Simge = {
  kart: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  yenile: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
  indir: '<path d="M12 3v12M7 10l5 5 5-5M5 20h14"/>',
  guncelle: '<circle cx="12" cy="12" r="9"/><path d="M12 16V8M8.5 11.5 12 8l3.5 3.5"/>',
  dosya: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  test: '<path d="M4 12l5 5L20 6"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M12 15h5"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M6 12.5a9 9 0 0 1 12 0M9.2 16a4.5 4.5 0 0 1 5.6 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9v6l5-3z" fill="currentColor"/>',
  kitap: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  tamir: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3 18l3 3 6.2-6.2a4 4 0 0 0 5.3-5.3L15 12l-3-3z"/>',
  bilgi: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r="1" fill="currentColor"/>',
  kalp: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  liste: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>',
  ok: '<path d="M1.5 1.5 7.5 7.5 1.5 13.5"/>',
  geri: '<path d="M14 5l-7 7 7 7"/>',
};
function svg(ad, sinif) {
  const kutu = ad === 'ok' ? '0 0 9 15' : '0 0 24 24';
  return `<svg class="${sinif || ''}" viewBox="${kutu}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${Simge[ad] || ''}</svg>`;
}
function kacis(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Satır üretici: {simge, renk, baslik, aciklama, deger, ac, eylem, id}
function satir(o) {
  const etiket = o.ac || o.eylem ? 'button' : 'div';
  const veri = (o.ac ? ` data-ac="${o.ac}"` : '') + (o.eylem ? ` data-eylem="${o.eylem}"` : '') + (o.id ? ` id="${o.id}"` : '');
  return `<${etiket} class="satir${o.simge ? '' : ' simgesiz'}${o.vurgu ? ' eylem' : ''}"${veri}>` +
    (o.simge ? `<span class="simge ${o.renk || 'gri'}">${svg(o.simge)}</span>` : '') +
    `<span class="satir-baslik">${kacis(o.baslik)}${o.aciklama ? `<span class="satir-aciklama">${kacis(o.aciklama)}</span>` : ''}</span>` +
    `<span class="satir-deger ${o.durum || ''}" data-deger>${kacis(o.deger)}</span>` +
    (o.ac ? svg('ok', 'ok') : '') + `</${etiket}>`;
}
const Gez = (() => {
  const yigin = ['ana'];
  const olay = (ad, detay) => document.dispatchEvent(new CustomEvent(ad, { detail: detay }));
  function goster() {
    document.querySelectorAll('.sayfa').forEach(s => {
      const i = yigin.indexOf(s.id);
      s.classList.toggle('sagda', i < 0);
      s.classList.toggle('solda', i >= 0 && i < yigin.length - 1);
    });
  }
  function ac(id) {
    if (yigin[yigin.length - 1] === id || !document.getElementById(id)) return;
    yigin.push(id); goster(); olay('sayfa-acildi', id);
  }
  function geri() {
    if (kutuAcik()) { if (!document.getElementById('kutu').dataset.kilitli) kutuKapat(); return; }
    if (yigin.length > 1) { const id = yigin.pop(); goster(); olay('sayfa-kapandi', id); }
  }
  const kutuAcik = () => document.getElementById('kutu')?.classList.contains('acik');
  function kutu(html, kilitli) {
    const k = document.getElementById('kutu');
    k.innerHTML = '<div class="tutamak"></div>' + html;
    k.dataset.kilitli = kilitli ? '1' : '';
    k.classList.add('acik'); document.getElementById('perde').classList.add('acik');
  }
  function kutuKapat() {
    document.getElementById('kutu').classList.remove('acik'); document.getElementById('perde').classList.remove('acik');
    olay('kutu-kapandi');
  }
  document.addEventListener('click', e => {
    const h = e.target.closest('[data-ac],[data-geri],[data-eylem]');
    if (e.target.id === 'perde') return geri();
    if (!h) return;
    if (h.dataset.ac) ac(h.dataset.ac);
    else if ('geri' in h.dataset) geri();
    if (h.dataset.eylem) olay('eylem', { ad: h.dataset.eylem, hedef: h });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') geri(); });
  document.addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); geri(); } });
  window.addEventListener('popstate', geri);
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-geri]').forEach(g => { g.innerHTML = svg('geri') + '<span>Geri</span>'; });
    goster();
  });
  return { ac, geri, kutu, kutuKapat, kutuAcik, sayfa: () => yigin[yigin.length - 1] };
})();
