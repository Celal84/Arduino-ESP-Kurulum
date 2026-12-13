/* Pusula — ayarlar: profil, tema, yedek, hakkında */
import { S, saveSettings, exportAll, resetProgress, today, activeExam, saveExam, defaultPlan } from '../lib/db.js';
import { resetToday } from '../lib/plan.js';
import { openDataFile } from './content.js';
import { icon, esc, toast, confirmDialog, saveFile, isNative } from '../lib/ui.js';

const LIBS = [
  ['Tailwind CSS', 'https://github.com/tailwindlabs/tailwindcss'], ['daisyUI', 'https://github.com/saadeghi/daisyui'],
  ['Lucide', 'https://github.com/lucide-icons/lucide'], ['Chart.js', 'https://github.com/chartjs/Chart.js'],
  ['pdf.js', 'https://github.com/mozilla/pdf.js'], ['mammoth.js', 'https://github.com/mwilliamson/mammoth.js'],
  ['marked', 'https://github.com/markedjs/marked'], ['DOMPurify', 'https://github.com/cure53/DOMPurify'],
  ['KaTeX', 'https://github.com/KaTeX/KaTeX'], ['Dexie.js', 'https://github.com/dexie/Dexie.js'],
  ['ts-fsrs', 'https://github.com/open-spaced-repetition/ts-fsrs'], ['canvas-confetti', 'https://github.com/catdad/canvas-confetti'],
  ['Capacitor', 'https://github.com/ionic-team/capacitor'], ['Vite', 'https://github.com/vitejs/vite']
];

const DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export function settingsPage(view) {
  const st = S.settings;
  const P = st.plan;
  const exam = activeExam();
  // Seçim kutusu: kayıtlı değer listede yoksa en yakın seçenek gösterilir
  const sel = (key, label, opts, small) => `<label><span class="${small ? 'mb-1 block text-[13px] text-base-content/60' : 'field-label'}">${label}</span>
    <select class="select w-full" data-plan="${key}">${opts.map(([v, l]) => `<option value="${v}" ${P[key] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  view.innerHTML = `
    <div class="mb-5"><h1 class="page-title">Ayarlar</h1><p class="page-sub">Tüm verilerin yalnızca bu cihazda saklanır.</p></div>

    <div class="panel">
      <h2 class="text-lg font-bold">Çalışma planı</h2>
      <p class="mb-3 text-[13px] text-base-content/60">“Otomatik” seçenekleri sınava kalan güne göre hesaplanır. Değişiklikler anında kaydedilir.</p>
      <div class="grid grid-cols-2 gap-3">
        ${exam ? `<label class="col-span-2"><span class="field-label">Sınav tarihi <span class="font-normal text-base-content/50">— ${esc(exam.short)}</span></span>
          <input id="p-date" class="input w-full" type="date" value="${esc(exam.date || '')}"></label>
        <label class="col-span-2"><span class="field-label">Hedef puan <span class="font-normal text-base-content/50">— 100 üzerinden; 85 ve üstünde plan her kanunun soru bankasının %80'ini ister</span></span>
          <input id="p-target" class="input w-full" type="number" min="0" max="100" step="5" placeholder="Örn. 90" value="${exam.target || ''}"></label>` : ''}
        <label><span class="field-label">En az günlük soru</span>
          <input id="goal" class="input w-full" type="number" min="5" max="500" step="5" value="${st.profile.dailyGoal}"></label>
        ${sel('topics', 'Günde konu', [[0, 'Otomatik'], [1, '1 konu'], [2, '2 konu'], [3, '3 konu'], [4, '4 konu']])}
        ${sel('mocks', 'Haftalık deneme', [[-1, 'Otomatik'], [0, 'Deneme yok'], [1, '1 deneme'], [2, '2 deneme'], [3, '3 deneme'], [5, '5 deneme'], [7, 'Her gün']])}
        ${sel('setSize', 'Bir oturumda soru', [[5, '5 soru'], [10, '10 soru'], [15, '15 soru'], [20, '20 soru'], [30, '30 soru']])}
        ${sel('newCards', 'Günde yeni kart', [[0, 'Yeni kart yok'], [10, '10 kart'], [20, '20 kart'], [30, '30 kart'], [50, '50 kart']])}
      </div>

      <div class="mt-4"><span class="field-label">Dinlenme günleri <span class="font-normal text-base-content/50">— bu günlerde görev verilmez</span></span>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Dinlenme günleri">${DAYS.map((d, i) =>
          `<button class="chip ${P.rest.includes(i) ? 'on' : ''}" data-rest="${i}" aria-pressed="${P.rest.includes(i)}">${d}</button>`).join('')}</div></div>

      <div class="mt-4"><span class="field-label">Günlük görevler</span>
        <div class="flex flex-col gap-2">${[['wrong', 'Yanlış tekrarı'], ['cards', 'Bilgi kartları'], ['facts', 'Önemli bilgiler']].map(([k, l]) =>
          `<label class="flex cursor-pointer items-center gap-3"><input type="checkbox" class="toggle toggle-primary toggle-sm" data-task="${k}" ${P[k] ? 'checked' : ''}><span class="text-[0.9375rem]">${l}</span></label>`).join('')}</div></div>

      <div class="mt-4"><span class="field-label">Bir konu ne zaman “tamam” sayılsın?</span>
        <div class="grid grid-cols-2 gap-3">
          ${sel('need', 'En az çözülen soru', [[3, '3 soru'], [5, '5 soru'], [8, '8 soru'], [10, '10 soru'], [15, '15 soru']], true)}
          ${sel('acc', 'En az başarı', [[50, '%50'], [60, '%60'], [65, '%65'], [70, '%70'], [80, '%80'], [90, '%90']], true)}
        </div></div>

      <button class="btn btn-ghost btn-sm mt-4 -ml-2" id="p-reset">${icon('reset', 'size-4')} Plan ayarlarını varsayılana döndür</button>
    </div>

    <div class="panel mt-4">
      <h2 class="mb-3 text-lg font-bold">Görünüm</h2>
      <div class="join">${[['auto', 'Sistem', 'monitor'], ['light', 'Açık', 'sun'], ['dark', 'Koyu', 'moon']].map(([v, l, ic]) =>
        `<button class="btn join-item ${st.theme === v ? 'btn-primary' : ''}" data-theme-set="${v}" aria-pressed="${st.theme === v}">${icon(ic, 'size-4')} ${l}</button>`).join('')}</div>
    </div>

    <div class="list-card mt-4">
      <a class="list-row" href="#/sinavlar"><span class="list-ico bg-primary/10 text-primary">${icon('cap', 'size-[18px]')}</span><span class="row-title flex-1">Sınavlarım</span>${icon('right', 'size-4 opacity-40')}</a>
      <a class="list-row" href="#/asistan/ayarlar"><span class="list-ico bg-primary/10 text-primary">${icon('key', 'size-[18px]')}</span><span class="row-title flex-1">AI asistan ayarları</span>${icon('right', 'size-4 opacity-40')}</a>
    </div>

    <div class="panel mt-4" id="sync-panel"></div>

    <div class="panel mt-4">
      <h2 class="mb-1 text-lg font-bold">Yedekleme</h2>
      <p class="mb-3 text-sm text-base-content/60">Sınavların, notların, soru bankan ve ilerlemen tek dosyada. Başka cihaza taşımak ya da telefon–bilgisayar arasında aktarmak için kullan. API anahtarı yedeğe yazılmaz.</p>
      <div class="flex flex-wrap gap-2">
        <button class="btn" id="export">${icon('download', 'size-4')} ${isNative ? 'Yedeği paylaş / kaydet' : 'Yedeği indir'}</button>
        <label class="btn" for="import-file">${icon('upload', 'size-4')} Yedeği yükle</label>
        <input type="file" id="import-file" hidden>
        <span class="flex-1"></span>
        <button class="btn btn-ghost text-error" id="reset">${icon('reset', 'size-4')} İlerlemeyi sıfırla</button>
      </div>
      ${S.persistent ? '' : `<div class="alert alert-warning alert-soft mt-3">${icon('warn')}<span>Tarayıcın kalıcı depolamaya izin vermiyor (gizli sekme olabilir). Verilerin bu oturum kapanınca silinir.</span></div>`}
    </div>

    <details class="panel mt-4 !p-0">
      <summary class="flex cursor-pointer items-center gap-2 px-3.5 py-3 text-[0.9375rem] font-semibold"><span class="flex-1">Hakkında · Pusula ${typeof __VERSION__ === 'string' && __VERSION__ ? __VERSION__ : ''}</span>${icon('down', 'size-4 opacity-50')}</summary>
      <div class="px-3.5 pb-3.5"><p class="text-sm text-base-content/60">Ücretsiz, reklamsız, açık kaynak. Şu açık kaynak projeler sayesinde:</p>
      <div class="mt-2 flex flex-wrap gap-1.5">${LIBS.map(([n, u]) => `<a class="badge badge-ghost hover:badge-primary" href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('')}</div></div>
    </details>`;

  const q = (s) => view.querySelector(s);
  const changed = (msg = 'Kaydedildi') => { saveSettings(); resetToday(); toast(msg, 'ok'); };
  view.querySelectorAll('[data-plan]').forEach((el) => { el.onchange = () => { P[el.dataset.plan] = +el.value; changed(); }; });
  view.querySelectorAll('[data-task]').forEach((el) => { el.onchange = () => { P[el.dataset.task] = el.checked; changed(); }; });
  view.querySelectorAll('[data-rest]').forEach((b) => { b.onclick = () => {
    const i = +b.dataset.rest;
    if (P.rest.includes(i)) P.rest = P.rest.filter((x) => x !== i);
    else if (P.rest.length >= 6) return toast('En az bir çalışma günü kalmalı', 'error');
    else P.rest = [...P.rest, i].sort();
    changed(); settingsPage(view);
  }; });
  if (q('#p-date')) q('#p-date').onchange = async (e) => {
    await saveExam({ ...activeExam(), date: e.target.value });
    resetToday(); toast(e.target.value ? 'Sınav tarihi kaydedildi' : 'Sınav tarihi kaldırıldı', 'ok');
  };
  if (q('#p-target')) q('#p-target').onchange = async (e) => {
    const v = Math.max(0, Math.min(100, Math.round(+e.target.value || 0)));
    await saveExam({ ...activeExam(), target: v });
    resetToday(); toast(v ? `Hedef puan ${v} olarak kaydedildi` : 'Hedef puan kaldırıldı', 'ok');
  };
  q('#p-reset').onclick = () => { st.plan = defaultPlan(); st.profile.dailyGoal = 20; changed('Plan ayarları varsayılana döndü'); settingsPage(view); };
  q('#goal').onchange = () => {
    st.profile.dailyGoal = Math.max(5, Math.min(500, parseInt(q('#goal').value, 10) || 20));
    q('#goal').value = st.profile.dailyGoal;
    changed();
  };
  view.querySelectorAll('[data-theme-set]').forEach((b) => {
    b.onclick = () => { st.theme = b.dataset.themeSet; saveSettings(); window.dispatchEvent(new Event('pusula:theme')); settingsPage(view); };
  });
  syncPanel(q('#sync-panel'));
  q('#export').onclick = () => saveFile(`pusula-yedek-${today()}.json`, exportAll()).catch((e) => toast(e.message || 'Yedek kaydedilemedi', 'error'));
  q('#import-file').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) openDataFile(f, () => settingsPage(view));
  };
  q('#reset').onclick = async () => {
    if (!await confirmDialog('Çözüm geçmişin, deneme sonuçların, kart ilerlemen ve sohbet geçmişin silinecek. Sınavların, notların ve soru bankan korunur.', { okText: 'Sıfırla', danger: true })) return;
    await resetProgress(); toast('İlerleme sıfırlandı'); settingsPage(view);
  };
}

/* ---------------- Cihazlar arası eşitleme (GitHub Gist) ---------------- */
const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Pusula%20e%C5%9Fitleme';
function ago(t) {
  if (!t) return 'hiç';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? 'az önce' : s < 3600 ? `${Math.round(s / 60)} dk önce` : s < 86400 ? `${Math.round(s / 3600)} sa önce` : new Date(t).toLocaleString('tr-TR');
}
function syncPanel(el) {
  const c = S.settings.sync;
  const render = () => {
    el.innerHTML = c.token ? `
      <div class="flex items-center gap-2"><h2 class="flex-1 text-lg font-bold">Cihazlar arası eşitleme</h2>
        <span class="badge ${c.error ? 'badge-error' : 'badge-success'} badge-soft font-semibold">${c.error ? 'Sorun var' : 'Açık'}</span></div>
      <p class="mt-1 text-[13px] text-base-content/70">GitHub hesabın <b>${esc(c.login || '')}</b> ile eşitleniyor. Telefonda ve bilgisayarda aynı anahtarı girdiğinde kaldığın yerden devam edersin.</p>
      <p class="mt-1 text-[13px] text-base-content/60">Son eşitleme: <b id="sync-ago">${ago(c.lastSync)}</b></p>
      ${c.error ? `<div class="alert alert-error alert-soft mt-2 text-[13px]">${icon('warn', 'size-4')}<span>${esc(c.error)}</span></div>` : ''}
      <div class="mt-3 flex flex-wrap gap-2">
        <button class="btn btn-primary btn-sm h-10" id="sync-now">${icon('refresh', 'size-4')} Şimdi eşitle</button>
        <button class="btn btn-ghost btn-sm h-10 text-error" id="sync-off">${icon('x', 'size-4')} Bu cihazda kapat</button>
      </div>` : `
      <h2 class="text-lg font-bold">Cihazlar arası eşitleme</h2>
      <p class="mt-1 text-[13px] text-base-content/70">Telefonda ve bilgisayarda kaldığın yerden devam etmek için ilerlemen, sınavların ve soruların kendi GitHub hesabındaki <b>gizli</b> bir notta (Gist) saklanır. Arada başka sunucu yok; anahtarın yalnızca bu cihazda durur.</p>
      <ol class="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-base-content/80">
        <li><a class="link link-primary" href="${TOKEN_URL}" target="_blank" rel="noopener noreferrer">Bu bağlantıyı aç ${icon('external', 'inline size-3.5')}</a> (GitHub hesabınla giriş yap).</li>
        <li><b>Note</b> kutusuna bir ad yaz (ör. <b>Pusula</b>); boş bırakılırsa GitHub kabul etmez.</li>
        <li>“Expiration” için <b>No expiration</b> ya da uzun bir süre seç; <b>gist</b> kutusu işaretli olsun, başka kutu işaretleme.</li>
        <li>En alttaki <b>Generate token</b>’a bas, çıkan <b>ghp_…</b> anahtarını kopyala.</li>
        <li>Aşağıya yapıştırıp <b>Bağla</b>’ya bas. Diğer cihazda da aynı anahtarı gir.</li>
      </ol>
      <div class="mt-3 flex gap-2"><input id="sync-token" class="input h-11 min-w-0 flex-1" type="password" autocomplete="off" spellcheck="false" placeholder="ghp_…">
        <button class="btn btn-primary h-11" id="sync-on">Bağla</button></div>
      <p class="mt-1.5 text-xs text-base-content/50">Anahtarı bir not uygulamasına kaydet; diğer cihazda gerekecek. GitHub onu yalnızca bir kez gösterir.</p>`;
    const g = (s) => el.querySelector(s);
    if (g('#sync-on')) g('#sync-on').onclick = connect;
    if (g('#sync-now')) g('#sync-now').onclick = async () => {
      const b = g('#sync-now'); b.disabled = true;
      try {
        const { syncNow } = await import('../lib/sync.js');
        const r = await syncNow();
        toast(r.pulled ? 'Eşitlendi; diğer cihazdaki değişiklikler alındı' : 'Eşitlendi', 'ok');
        if (r.pulled) { window.dispatchEvent(new Event('pusula:exams')); }
      } catch (e) { c.error = e.message; toast(e.message, 'error'); }
      render();
    };
    if (g('#sync-off')) g('#sync-off').onclick = async () => {
      if (!await confirmDialog('Bu cihaz artık eşitlenmeyecek. Buluttaki kopya ve diğer cihazlar etkilenmez; verilerin bu cihazda kalır.', { okText: 'Kapat', title: 'Eşitlemeyi kapat' })) return;
      Object.assign(c, { token: '', login: '', gistId: '', lastSync: 0, error: '' }); saveSettings(); render();
    };
  };
  async function connect() {
    const token = el.querySelector('#sync-token').value.trim();
    if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) { toast('Bu bir GitHub anahtarına benzemiyor (ghp_… ile başlamalı).', 'error'); return; }
    const b = el.querySelector('#sync-on'); b.disabled = true; b.innerHTML = '<span class="loading loading-spinner loading-sm"></span>';
    try {
      const { checkToken, inspectRemote, syncNow } = await import('../lib/sync.js');
      const login = await checkToken(token);
      Object.assign(c, { token, login, error: '' });
      const r = await inspectRemote();
      let prefer = '';
      if (r.exists && r.differs) {
        const hasLocal = S.exams.length > 0;
        prefer = !hasLocal ? 'remote' : (await confirmDialog('Bulutta başka bir cihazdan kaydedilmiş sınav ve sorular var. Bu cihazdakiler bulutta­kilerle değiştirilsin mi? (İlerleme her iki cihazdan birleştirilir, hiçbir cevabın kaybolmaz.) “Hayır” dersen bu cihazdaki sınav ve sorular buluta yazılır.', { okText: 'Evet, buluttakini kullan', cancelText: 'Hayır, bu cihazdakini', title: 'Hangi içerik kalsın?' })) ? 'remote' : 'local';
      }
      if (r.exists) c.gistId = r.gistId;
      const res = await syncNow({ first: !r.exists, prefer });
      window.dispatchEvent(new Event('pusula:sync-on'));
      if (res.pulled) { window.dispatchEvent(new Event('pusula:exams')); window.dispatchEvent(new Event('pusula:theme')); }
      toast(r.exists ? 'Bağlandı; bulutla eşitlendi' : 'Bağlandı; verilerin buluta yazıldı. Şimdi diğer cihazda aynı anahtarı gir.', 'ok');
    } catch (e) {
      Object.assign(c, { token: '', login: '', error: '' });
      toast(e.message || 'Bağlanılamadı', 'error');
    }
    saveSettings(); render();
  }
  render();
}
