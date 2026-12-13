/* Pusula — uygulama kabuğu: menü, sınav seçici, yönlendirme, tema */
import './styles.css';
import { initDB, S, activeExam, setActiveExam } from './lib/db.js';
import { icon, esc, isNative } from './lib/ui.js';
import { home } from './pages/home.js';
import { planPage } from './pages/plan.js';
import { study, wrongPage } from './pages/study.js';
import { examPage } from './pages/deneme.js';
import { examsPage } from './pages/exams.js';
import { contentPage } from './pages/content.js';
import { cardsPage } from './pages/cards.js';
import { statsPage } from './pages/stats.js';
import { pomodoroPage } from './pages/pomodoro.js';
import { assistantPage } from './pages/assistant.js';
import { settingsPage } from './pages/settings.js';

const ROUTES = {
  '': home, plan: planPage, dersler: study, deneme: examPage, sinavlar: examsPage, icerik: contentPage, kartlar: cardsPage,
  yanlislar: wrongPage, istatistik: statsPage, pomodoro: pomodoroPage, asistan: assistantPage, ayarlar: settingsPage
};

const NAV = [
  { path: '', label: 'Bugün', short: 'Bugün', icon: 'home', dock: true },
  { path: 'dersler', label: 'Dersler', short: 'Dersler', icon: 'book', dock: true },
  { path: 'deneme', label: 'Deneme Sınavı', short: 'Deneme', icon: 'clock', dock: true },
  { path: 'icerik', label: 'Notlar ve Sorular', short: 'İçerik', icon: 'library', dock: true },
  { path: 'asistan', label: 'AI Asistan', short: 'Asistan', icon: 'spark', dock: true },
  { sep: 'Tekrar ve takip' },
  { path: 'plan', label: 'Konu Haritası', icon: 'list' },
  { path: 'kartlar', label: 'Bilgi Kartları', icon: 'cards' },
  { path: 'yanlislar', label: 'Yanlışlarım', icon: 'wrong' },
  { path: 'istatistik', label: 'İlerleme', icon: 'chart' },
  { sep: 'Yönetim' },
  { path: 'sinavlar', label: 'Sınavlarım', icon: 'cap' },
  { path: 'ayarlar', label: 'Ayarlar', icon: 'gear' }
];

const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = S.settings.theme;
  const isDark = t === 'dark' || (t !== 'light' && dark.matches);
  document.documentElement.setAttribute('data-theme', isDark ? 'pusula-dark' : 'pusula');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#141a2c' : '#ffffff');
}
dark.addEventListener('change', applyTheme);

function shell() {
  document.getElementById('app').innerHTML = `
    <div class="drawer lg:drawer-open">
      <input id="nav-drawer" type="checkbox" class="drawer-toggle" aria-label="Menüyü aç/kapat">
      <div class="drawer-content flex min-h-dvh min-w-0 flex-col">
        <header class="navbar sticky top-0 z-30 min-h-13 gap-1.5 border-b border-base-300/60 bg-base-100/90 px-2 py-1 backdrop-blur safe-t sm:px-4 lg:hidden">
          <button id="nav-back" class="btn btn-ghost btn-circle btn-sm size-10" aria-label="Geri dön" hidden>${icon('arrowLeft')}</button>
          <a href="#/" id="nav-logo" class="grid size-10 shrink-0 place-items-center" aria-label="Pusula ana sayfa"><img src="./icon.svg" alt="" class="size-7 rounded-lg"></a>
          <div id="exam-switch-m" class="min-w-0 flex-1"></div>
          <label for="nav-drawer" class="btn btn-ghost btn-circle btn-sm size-10" aria-label="Menü">${icon('menu')}</label>
        </header>
        <main id="view" class="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-28 outline-none lg:px-8 lg:pt-8 lg:pb-12" tabindex="-1"></main>
        <nav id="dock" class="dock z-30 border-t border-base-300/60 bg-base-100/95 backdrop-blur lg:hidden" aria-label="Alt menü"></nav>
      </div>
      <div class="drawer-side z-40">
        <label for="nav-drawer" class="drawer-overlay" aria-label="Menüyü kapat"></label>
        <aside class="flex min-h-full w-72 flex-col border-r border-base-300/60 bg-base-100 p-4 safe-t [--safe-pad:1rem]" aria-label="Ana menü">
          <a href="#/" class="mb-4 flex items-center gap-2.5 px-2 text-xl font-extrabold"><img src="./icon.svg" alt="" class="size-9 rounded-xl"> Pusula</a>
          <div id="exam-switch" class="mb-3"></div>
          <ul id="side-nav" class="menu w-full flex-1 gap-0.5 p-0"></ul>
          <p class="px-2 pt-3 text-xs text-base-content/50">Ücretsiz · reklamsız<br>Verilerin yalnızca cihazında.</p>
        </aside>
      </div>
    </div>`;

  document.getElementById('side-nav').innerHTML = NAV.map((n) => (n.sep
    ? `<li class="menu-title mt-3">${n.sep}</li>`
    : `<li><a href="#/${n.path}" data-path="${n.path}" class="rounded-xl py-2.5 font-medium">${icon(n.icon)}<span>${n.label}</span></a></li>`)).join('');
  document.getElementById('dock').innerHTML = NAV.filter((n) => n.dock).map((n) =>
    `<a href="#/${n.path}" data-path="${n.path}"><span class="dock-ico">${icon(n.icon, 'size-5')}</span><span class="dock-label">${n.short}</span></a>`).join('');
  // Menüden bir bağlantıya dokununca çekmeceyi kapat (mobil)
  document.getElementById('side-nav').addEventListener('click', (e) => { if (e.target.closest('a')) document.getElementById('nav-drawer').checked = false; });
  // Geri düğmesi: ana ekrana eklenmiş uygulamada tarayıcının geri tuşu olmadığı için gerekli
  document.getElementById('nav-back').onclick = () => {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (history.length > 1 && window.__navDepth > 0) history.back();
    else location.hash = '#/' + parts.slice(0, -1).join('/');
  };
  renderExamSwitch();
}

function renderExamSwitch() {
  const exam = activeExam();
  const list = S.exams.map((e) => `
    <li><button data-exam="${esc(e.id)}" class="${e.id === exam?.id ? 'menu-active' : ''}">
      <span class="min-w-0 flex-1 truncate text-left">${esc(e.name)}</span>${e.id === exam?.id ? icon('check', 'size-4') : ''}</button></li>`).join('');
  const menu = `<ul class="menu dropdown-content z-50 mt-2 w-72 max-w-[85vw] rounded-box border border-base-300 bg-base-100 p-2 shadow-xl">
      <li class="menu-title">Hazırlandığın sınav</li>${list}
      <li class="mt-1 border-t border-base-300 pt-1"><a href="#/sinavlar/yeni">${icon('plus', 'size-4')} Sınav ekle</a></li>
      <li><a href="#/sinavlar">${icon('cap', 'size-4')} Sınavlarımı yönet</a></li></ul>`;
  const side = document.getElementById('exam-switch');
  const mob = document.getElementById('exam-switch-m');
  if (side) side.innerHTML = `<details class="dropdown w-full"><summary class="btn btn-soft btn-primary w-full justify-between">
      <span class="flex min-w-0 items-center gap-2">${icon('cap', 'size-4')}<span class="truncate">${esc(exam?.short || 'Sınav seç')}</span></span>${icon('down', 'size-4')}</summary>${menu}</details>`;
  if (mob) mob.innerHTML = `<details class="dropdown"><summary class="btn btn-sm h-9 max-w-full justify-start gap-1.5 rounded-full border-base-300 bg-base-100 px-3 font-semibold" aria-label="Sınavı değiştir">
      ${icon('cap', 'size-4 text-primary shrink-0')}<span class="truncate">${esc(exam?.short || 'Sınav seç')}</span>${icon('down', 'size-4 shrink-0 opacity-60')}</summary>${menu}</details>`;
  document.querySelectorAll('#exam-switch details, #exam-switch-m details').forEach((d) => {
    d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-exam]');
      if (b) { setActiveExam(b.dataset.exam); d.open = false; renderExamSwitch(); route(); }
      else if (e.target.closest('a')) d.open = false;
    });
  });
}

let cleanup = null;
function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [path, ...rest] = hash.split('/');
  const params = rest.map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });

  document.querySelectorAll('[data-path]').forEach((a) => {
    const on = a.dataset.path === path;
    a.classList.toggle(a.closest('#dock') ? 'dock-active' : 'menu-active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  window.__navDepth = (window.__navDepth ?? -1) + 1;
  const back = document.getElementById('nav-back');
  if (back) back.hidden = !path;
  const logo = document.getElementById('nav-logo');
  if (logo) logo.hidden = !!path;
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { /* yoksay */ } }
  cleanup = null;
  document.querySelectorAll('details.dropdown[open]').forEach((d) => { d.open = false; });

  const view = document.getElementById('view');
  const handler = ROUTES[path] || ROUTES[''];
  const nav = NAV.find((n) => n.path === path);
  document.title = (path === 'pomodoro' ? 'Odak sayacı · ' : nav && path ? nav.label + ' · ' : '') + 'Pusula';
  view.innerHTML = '';
  view.classList.remove('view-enter');
  void view.offsetWidth;
  view.classList.add('view-enter');
  cleanup = handler(view, params) || null;
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

// Açılır menüler: dışarı tıklanınca kapan
document.addEventListener('click', (e) => {
  document.querySelectorAll('details.dropdown[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
});

async function nativeSetup() {
  if (!isNative) return;
  try {
    const { App } = await import('@capacitor/app');
    App.addListener('backButton', () => {
      const dlg = [...document.querySelectorAll('dialog[open]')].pop();
      const drawer = document.getElementById('nav-drawer');
      if (dlg) dlg.dispatchEvent(new Event('cancel', { cancelable: true })) && dlg.close();
      else if (drawer?.checked) drawer.checked = false;
      else if (location.hash.replace(/^#\/?/, '')) history.back();
      else App.minimizeApp();
    });
  } catch (e) { /* eklenti yok — yoksay */ }
}

(async function boot() {
  if (window.__unsupported) return; // uyarı index.html içinde gösterildi
  await initDB();
  applyTheme();
  shell();
  window.addEventListener('hashchange', route);
  window.addEventListener('pusula:exams', renderExamSwitch);
  window.addEventListener('pusula:theme', applyTheme);
  route();
  nativeSetup();
  // Cihazlar arası eşitleme: diğer cihazdan değişiklik gelirse ekranı (soru çözülmüyorsa) yenile
  if (S.settings.sync?.token) import('./lib/sync.js').then(({ startAutoSync }) => startAutoSync(onSynced));
  window.addEventListener('pusula:sync-on', () => import('./lib/sync.js').then(({ startAutoSync }) => startAutoSync(onSynced)));
})();

const SESSION = /^#\/(dersler\/[^/]+\/|deneme\/basla|yanlislar\/coz|kartlar\/[^/]+)/;
async function onSynced() {
  const { toast } = await import('./lib/ui.js');
  window.dispatchEvent(new Event('pusula:theme'));
  renderExamSwitch();
  if (!SESSION.test(location.hash)) route();
  toast('Diğer cihazdaki ilerleme alındı', 'ok');
}
