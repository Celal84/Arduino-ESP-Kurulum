/* Pusula — AI asistan: sohbet, fotoğraftan soru çözme ve sağlayıcı ayarları */
import { S, saveSettings, saveChat, activeExam } from '../lib/db.js';
import { icon, esc, rich, toast, confirmDialog, go } from '../lib/ui.js';
import { PROVIDERS, chat, listModels, aiReady, testConnection, cleanKey } from '../lib/ai.js';
import { imageToJpeg } from '../lib/files.js';
import { buildPlan, isGYS } from '../lib/plan.js';

const sessionImages = new WeakMap(); // görseller yalnızca bu oturumda bellekte tutulur

export function assistantPage(view, params) {
  if (params[0] === 'ayarlar' || !aiReady()) return settings(view);
  return chatView(view);
}

/* ---------------- Ayarlar ---------------- */
function settings(view) {
  const ai = S.settings.ai;
  const p = PROVIDERS[ai.provider] || PROVIDERS.gemini;
  view.innerHTML = `
    <div class="mb-5"><h1 class="page-title">AI Asistan</h1><p class="page-sub">Soru çözdür, konu anlattır, notlarından soru ürettir, sınav kapsamını web’den araştırt.</p></div>
    <div class="panel">
      <h2 class="mb-1 text-lg font-bold">Asistan ayarları</h2>
      <p class="mb-4 text-sm text-base-content/60">Asistan senin kendi API anahtarınla çalışır; böylece uygulama herkes için ücretsiz kalır. <strong>Google Gemini’nin ücretsiz katmanı</strong> yeterlidir. Anahtarın yalnızca bu cihazda saklanır ve doğrudan sağlayıcıya gönderilir.</p>
      <label class="block"><span class="field-label">Sağlayıcı</span>
        <select id="prov" class="select w-full">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${k === ai.provider ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label class="mt-3 block"><span class="field-label">API anahtarı</span>
        <input id="key" class="input w-full" type="password" autocomplete="off" spellcheck="false" value="${esc(ai.key)}" placeholder="Anahtarını buraya yapıştır"></label>
      <p class="mt-1.5 text-sm text-base-content/60">${esc(p.hint)} <a class="link link-primary" href="${p.keyUrl}" target="_blank" rel="noopener noreferrer">Anahtar al ${icon('external', 'size-3.5 inline')}</a></p>
      <label class="mt-3 block"><span class="field-label">Model</span>
        <div class="join w-full"><input id="model" class="input join-item w-full" list="models" value="${esc(ai.model || p.defaultModel)}" spellcheck="false">
          <button class="btn join-item" id="list">${icon('refresh', 'size-4')} Modelleri listele</button></div>
        <datalist id="models">${p.models.map((m) => `<option value="${m}">`).join('')}</datalist></label>
      <p class="mt-1.5 text-xs text-base-content/50">Model adları zamanla değişir. “Modelleri listele”, anahtarınla kullanabildiğin güncel modelleri getirir.</p>
      <div class="mt-5 flex flex-wrap gap-2">
        <button class="btn btn-primary" id="save">${icon('save', 'size-4')} Kaydet ve dene</button>
        ${ai.key ? `<a class="btn btn-ghost" href="#/asistan">Sohbete dön</a><span class="flex-1"></span><button class="btn btn-ghost text-error" id="del">${icon('trash', 'size-4')} Anahtarı sil</button>` : ''}
      </div>
      <div id="test" hidden></div>
      <p class="mt-3 break-words text-xs text-base-content/50">Tanılama: Pusula ${typeof __VERSION__ === 'string' && __VERSION__ ? __VERSION__ : '2.4.0'} · ${esc(ai.provider)} · model: ${esc(ai.model || p.defaultModel)} · anahtar: ${ai.key ? `${cleanKey(ai.key).length} karakter, “${esc(cleanKey(ai.key).slice(0, 4))}…”` : 'girilmemiş'}</p>
      <p class="mt-4 text-xs text-base-content/50">Ortak kullanılan bir cihazdaysan işin bitince anahtarı silmeyi unutma.</p>
    </div>`;
  const q = (s) => view.querySelector(s);
  q('#prov').onchange = () => { ai.provider = q('#prov').value; ai.model = ''; saveSettings(); settings(view); };
  q('#list').onclick = async () => {
    ai.key = cleanKey(q('#key').value);
    q('#list').disabled = true;
    try {
      const models = await listModels();
      if (!models.length) throw new Error('Kullanılabilir model bulunamadı.');
      q('#models').innerHTML = models.map((m) => `<option value="${esc(m)}">`).join('');
      toast(`${models.length} model bulundu. Model kutusuna tıklayıp seçebilirsin.`, 'ok');
    } catch (err) { toast(err.message, 'error'); }
    q('#list').disabled = false;
  };
  q('#save').onclick = async () => {
    const raw = q('#key').value;
    ai.key = cleanKey(raw);
    if (raw.trim() && ai.key.length !== raw.trim().length) toast('Anahtardaki geçersiz karakterler temizlendi', 'ok');
    ai.model = q('#model').value.trim();
    saveSettings();
    if (!ai.key) { toast('Lütfen bir API anahtarı gir', 'error'); return; }
    // Anahtarı kaydetmeden önce gerçek bir istekle dene; sorun varsa sağlayıcının yanıtını göster.
    const btn = q('#save'), box = q('#test');
    btn.disabled = true;
    box.hidden = false; box.className = 'alert alert-soft mt-4';
    box.innerHTML = '<span class="loading loading-spinner loading-sm"></span><span>Bağlantı deneniyor…</span>';
    try {
      const r = await testConnection();
      box.className = 'alert alert-success alert-soft mt-4';
      box.innerHTML = `${icon('ok')}<span>Bağlantı çalışıyor. Kullanılan model: <strong>${esc(r.model)}</strong>${r.seconds ? ` (${r.seconds} sn)` : ''}</span>`;
      toast('Asistan hazır', 'ok');
      setTimeout(() => go('asistan'), 900);
    } catch (err) {
      box.className = 'alert alert-error alert-soft mt-4 items-start';
      box.innerHTML = `${icon('warn')}<div class="min-w-0"><strong>Bağlantı kurulamadı.</strong><p class="break-words text-sm">${esc(err.message)}</p>
        <p class="mt-1 text-sm">Anahtarın “AIza…” ile başlayan tam metin olduğundan ve AI Studio’da (aistudio.google.com/apikey) oluşturulduğundan emin ol. Sorun sürerse “Modelleri listele” ile başka bir model seç.</p></div>`;
    }
    btn.disabled = false;
  };
  const del = q('#del');
  if (del) del.onclick = () => { ai.key = ''; saveSettings(); toast('Anahtar silindi'); settings(view); };
}

/* ---------------- Sohbet ---------------- */
function chatView(view) {
  const ai = S.settings.ai;
  const p = PROVIDERS[ai.provider] || PROVIDERS.gemini;
  const exam = activeExam();
  let pending = null, busy = false, ctrl = null;

  const SUGGEST = suggestions(exam);

  view.innerHTML = `
    <div class="mb-4 flex items-center gap-1">
      <div class="min-w-0 flex-1"><h1 class="page-title">AI Asistan</h1><p class="page-sub truncate">${esc(p.label.replace(/\s*\(.*\)\s*$/, ''))} · ${esc(ai.model || p.defaultModel)}</p></div>
      <button class="btn btn-ghost btn-sm h-10 min-w-10 px-2.5" id="clear" aria-label="Sohbeti temizle" title="Sohbeti temizle">${icon('trash', 'size-[18px]')}<span class="hidden sm:inline">Temizle</span></button>
      <a class="btn btn-ghost btn-sm h-10 min-w-10 px-2.5" href="#/asistan/ayarlar" aria-label="Asistan ayarları" title="Asistan ayarları">${icon('gear', 'size-[18px]')}<span class="hidden sm:inline">Ayarlar</span></a>
    </div>
    <div id="chat" class="flex min-h-[40dvh] flex-col gap-1" aria-live="polite"></div>
    <form id="form" class="sticky bottom-20 z-10 mt-4 flex items-end gap-1 rounded-box border border-base-300/70 bg-base-100 p-2 shadow-lg lg:bottom-4">
      <label class="btn btn-ghost btn-square" for="cam" title="Sorunun fotoğrafını çek" aria-label="Sorunun fotoğrafını çek">${icon('camera')}</label>
      <input type="file" id="cam" accept="image/*" capture="environment" hidden>
      <label class="btn btn-ghost btn-square" for="file" title="Galeriden görsel ekle" aria-label="Galeriden görsel ekle">${icon('clip')}</label>
      <input type="file" id="file" accept="image/*" hidden>
      <div class="min-w-0 flex-1">
        <div id="attach"></div>
        <textarea id="input" rows="1" class="max-h-40 min-h-11 w-full resize-none bg-transparent px-1 py-2.5 outline-none" placeholder="Sor ya da fotoğraf ekle…" aria-label="Mesaj"></textarea>
      </div>
      <button class="btn btn-primary btn-square" id="send" aria-label="Gönder">${icon('send')}</button>
    </form>`;

  const chatEl = view.querySelector('#chat');
  const input = view.querySelector('#input');
  const attachEl = view.querySelector('#attach');

  function renderChat(error) {
    if (!S.chat.length && !busy) {
      chatEl.innerHTML = `<div class="panel !py-5 text-center">
        <div class="mx-auto mb-2.5 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">${icon('spark', 'size-6')}</div>
        <p class="font-bold">Merhaba! Ben Pusula asistanı.</p>
        <p class="mt-0.5 text-[13.5px] text-base-content/60">${exam ? `${esc(exam.short)} için planını ve ilerlemeni biliyorum. ` : ''}Soru sor, konu anlattır ya da takıldığın sorunun fotoğrafını gönder.</p>
      </div>
      <h2 class="group-title">Şunlarla başlayabilirsin</h2>
      <div class="list-card">${SUGGEST.map(([ico, s]) => `<button class="list-row !min-h-0 !py-3" data-sug="${esc(s)}">
        <span class="list-ico !size-8 bg-primary/10 text-primary">${icon(ico, 'size-4')}</span>
        <span class="min-w-0 flex-1 text-[14px] leading-snug">${esc(s)}</span>${icon('send', 'size-4 opacity-40')}</button>`).join('')}</div>`;
      chatEl.querySelectorAll('[data-sug]').forEach((b) => { b.onclick = () => { input.value = b.dataset.sug; send(); }; });
      return;
    }
    chatEl.innerHTML = S.chat.map((m) => {
      const img = sessionImages.get(m);
      const imgHTML = img ? `<img src="${img}" alt="Gönderilen soru görseli" class="mb-2 max-h-56 rounded-lg">` : (m.hadImage ? '<p class="text-sm italic opacity-70">[görsel]</p>' : '');
      return m.role === 'assistant'
        ? `<div class="chat chat-start"><div class="chat-bubble prose-p max-w-[92%] bg-base-100 text-base-content border border-base-300/70">${rich(m.text)}</div></div>`
        : `<div class="chat chat-end"><div class="chat-bubble chat-bubble-primary max-w-[92%]">${imgHTML}<p class="whitespace-pre-wrap break-words">${esc(m.text)}</p></div></div>`;
    }).join('')
      + (busy ? '<div class="chat chat-start"><div class="chat-bubble bg-base-100 border border-base-300/70" aria-label="Yanıt yazılıyor"><span class="loading loading-dots loading-sm text-primary"></span></div></div>' : '')
      + (error ? `<div role="alert" class="alert alert-error alert-soft mt-2">${icon('warn')}<span>${esc(error)}</span></div>` : '');
    window.scrollTo({ top: document.body.scrollHeight });
  }

  function renderAttach() {
    attachEl.innerHTML = pending ? `<div class="flex items-center gap-2 p-1"><img src="${pending.url}" alt="Eklenen görsel" class="h-14 rounded-lg"><button type="button" class="btn btn-ghost btn-xs" id="rm">${icon('x', 'size-3.5')} Kaldır</button></div>` : '';
    const rm = attachEl.querySelector('#rm'); if (rm) rm.onclick = () => { pending = null; renderAttach(); };
  }
  const autoGrow = () => { input.style.height = 'auto'; input.style.height = Math.min(160, input.scrollHeight) + 'px'; };

  async function send() {
    const text = input.value.trim();
    if (busy || (!text && !pending)) return;
    const msg = { role: 'user', text: text || 'Bu sorunun çözümünü adım adım gösterir misin?' };
    if (pending) { msg.images = [{ type: pending.type, data: pending.data }]; msg.hadImage = true; sessionImages.set(msg, pending.url); }
    S.chat.push(msg);
    const restore = pending;
    input.value = ''; pending = null; renderAttach(); autoGrow();
    busy = true; renderChat();
    ctrl = new AbortController();
    try {
      const history = S.chat.slice(-20);
      while (history.length && history[0].role !== 'user') history.shift();
      const out = await chat(history, ctrl.signal);
      S.chat.push({ role: 'assistant', text: out.text, raw: ai.provider === 'claude' ? out.raw : undefined });
      S.chat = S.chat.slice(-60);
      busy = false; saveChat(); renderChat();
    } catch (err) {
      // Başarısız mesajı geri al ki sohbet sırası bozulmasın; metni kutuya geri koy.
      S.chat.pop();
      busy = false;
      if (ctrl.signal.aborted) return;
      input.value = msg.text; pending = restore; renderAttach(); autoGrow();
      renderChat(`${err.message} (model: ${ai.model || p.defaultModel})`);
    }
  }

  view.querySelector('#form').onsubmit = (e) => { e.preventDefault(); send(); };
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  input.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); imageToJpeg(f).then((img) => { pending = img; renderAttach(); }); }
  });
  view.querySelectorAll('#file, #cam').forEach((inp) => {
    inp.onchange = (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (f) imageToJpeg(f).then((img) => { pending = img; renderAttach(); input.focus(); }).catch((er) => toast(er.message, 'error'));
    };
  });
  view.querySelector('#clear').onclick = async () => {
    if (!S.chat.length) return;
    if (await confirmDialog('Sohbet geçmişi silinecek.', { okText: 'Temizle', danger: true })) { S.chat = []; saveChat(); renderChat(); }
  };

  renderChat();
  if (window.__aiPrefill) { input.value = window.__aiPrefill; window.__aiPrefill = null; autoGrow(); input.focus(); }
  return () => { if (ctrl) ctrl.abort(); };
}

/** Sınava ve bugünkü plana göre sohbet önerileri: [simge, metin] */
function suggestions(exam) {
  if (!exam) return [['list', 'Bana bir sınava hazırlık planı yap.'], ['bulb', 'Daha verimli ders çalışmak için taktikler verir misin?']];
  let p = null;
  try { p = buildPlan(exam); } catch (e) { /* plan kurulamadı */ }
  const name = (r) => (r.all || !r.t ? r.s.name : `${r.s.name} · ${r.t}`);
  const weak = p?.map.filter((r) => r.pool && r.st !== 'tamam').sort((a, b) => b.gain - a.gain) || [];
  const top = weak[0], second = weak.find((r) => r !== top && r.n) || weak[1];
  const out = [['list', `Bugün 2 saatim var. Planıma ve zayıf konularıma göre ${exam.short} için saat saat çalışma planı yap.`]];
  if (isGYS(exam)) {
    if (top) out.push(['book', `${name(top)}: sınavda en çok sorulan maddeleri madde numaralarıyla özetle.`]);
    if (second) out.push(['target', `${name(second)} konusundan bana 3 soru sor, cevaplarımı kontrol et.`]);
    out.push(['zap', `${top ? name(top) : exam.short} için süre, sayı ve cezaları tablo hâlinde çıkar.`]);
    if (p?.target) out.push(['trophy', `Hedefim ${p.target} puan${p.estimate != null ? `, tahminim ${p.estimate}` : ''}. Kalan sürede hedefe nasıl ulaşırım?`]);
  } else {
    if (top) out.push(['book', `${name(top)} konusunu basit örneklerle anlatır mısın?`]);
    out.push(['target', `${second ? name(second) : exam.short} konusundan bana 3 soru sor, cevaplarımı kontrol et.`]);
    out.push(['bulb', `${exam.short} sınavında süreyi iyi kullanmak için taktikler verir misin?`]);
  }
  return out.slice(0, 4);
}
