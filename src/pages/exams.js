/* Pusula — sınavlarım: liste, yeni sınav sihirbazı (hazır / web araştırması / kendi verilerim) ve kapsam düzenleyici */
import { S, activeExam, setActiveExam, saveExam, deleteExam, installPreset, examById, questionsOf, notesOf, cardsOf, examTotal, normalizeExam, uid } from '../lib/db.js';
import { PRESETS, COLORS } from '../data/presets.js';
import { icon, esc, toast, confirmDialog, busy, go, empty } from '../lib/ui.js';
import { aiReady, researchExam, parseScope, transcribe } from '../lib/ai.js';
import { extractFile, ACCEPT } from '../lib/files.js';
import { penaltyText } from './quiz.js';

let draft = null; // düzenleyiciye aktarılan taslak
const changed = () => window.dispatchEvent(new Event('pusula:exams'));

const SOURCE = { preset: ['Hazır sınav', 'badge-info'], ai: ['Web + AI', 'badge-secondary'], user: ['Kendi verilerim', 'badge-accent'] };

export function examsPage(view, params) {
  if (params[0] === 'yeni') return newExam(view);
  if (params[0] === 'duzenle') return editor(view, params[1]);
  return list(view);
}

/* ---------------- Liste ---------------- */
function list(view) {
  const active = activeExam();
  view.innerHTML = `
    <div class="mb-5 flex flex-wrap items-end gap-3">
      <div class="min-w-0 flex-1"><h1 class="page-title">Sınavlarım</h1><p class="page-sub">Hazırlandığın sınavları buradan yönet. Her sınavın kendi kapsamı, notları ve soru bankası vardır.</p></div>
      <a class="btn btn-primary" href="#/sinavlar/yeni">${icon('plus', 'size-4')} Sınav ekle</a>
    </div>
    ${S.exams.length ? `<div class="grid gap-3 md:grid-cols-2">${S.exams.map((e) => {
      const src = SOURCE[e.source] || SOURCE.user;
      return `<div class="panel flex flex-col gap-3 ${e.id === active?.id ? 'border-primary ring-1 ring-primary/40' : ''}">
        <div class="flex items-start gap-3">
          <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">${icon('cap')}</span>
          <div class="min-w-0 flex-1"><strong class="block leading-tight">${esc(e.name)}</strong>
            <span class="text-sm text-base-content/60">${examTotal(e)} soru · ${e.minutes} dk · ${penaltyText(e.penalty)}</span></div>
          ${e.id === active?.id ? '<span class="badge badge-primary">Aktif</span>' : ''}
        </div>
        <div class="flex flex-wrap gap-1.5 text-sm">
          <span class="badge badge-soft ${src[1]}">${src[0]}</span>
          <span class="badge badge-ghost">${e.subjects.length} ders</span>
          <span class="badge badge-ghost">${questionsOf(e.id).length} soru</span>
          <span class="badge badge-ghost">${notesOf(e.id).length} not</span>
          <span class="badge badge-ghost">${cardsOf(e.id).length} kart</span>
        </div>
        <div class="flex flex-wrap gap-2">
          ${e.id === active?.id ? '' : `<button class="btn btn-sm btn-primary" data-use="${esc(e.id)}">Bu sınava çalış</button>`}
          <a class="btn btn-sm" href="#/sinavlar/duzenle/${encodeURIComponent(e.id)}">${icon('edit', 'size-4')} Kapsamı düzenle</a>
          <span class="flex-1"></span>
          <button class="btn btn-sm btn-ghost text-error" data-del="${esc(e.id)}" aria-label="Sınavı sil">${icon('trash', 'size-4')}</button>
        </div>
      </div>`;
    }).join('')}</div>` : empty('cap', 'Henüz sınav eklemedin', 'İlk sınavını ekleyerek başla.', '<a class="btn btn-primary" href="#/sinavlar/yeni">Sınav ekle</a>')}`;

  view.querySelectorAll('[data-use]').forEach((b) => { b.onclick = () => { setActiveExam(b.dataset.use); changed(); go(''); }; });
  view.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      const e = examById(b.dataset.del);
      if (!await confirmDialog(`“${e.name}” sınavı; notları, soru bankası ve bu sınava ait ilerlemenle birlikte silinecek.`, { okText: 'Sınavı sil', danger: true })) return;
      await deleteExam(e.id); changed(); toast('Sınav silindi'); list(view);
    };
  });
}

/* ---------------- Yeni sınav ---------------- */
// AI gerektirmeyen basit biçim:  "Ders: 30"  ve altında  "- Konu: 4"
export function parseScopePlain(text) {
  const subjects = [];
  let cur = null;
  for (const raw of String(text || '').split('\n')) {
    if (!raw.trim()) continue;
    const isTopic = /^\s*[-•*–·]/.test(raw) || /^\s{2,}\S/.test(raw);
    const line = raw.trim().replace(/^[-•*–·]\s*/, '');
    const m = line.match(/^(.*?)\s*[:|=–—-]\s*(\d{1,3})\s*(?:soru)?\.?$/i);
    const name = (m ? m[1] : line).trim();
    const count = m ? +m[2] : 0;
    if (!name) continue;
    if (isTopic && cur) cur.topics.push({ name, ...(count ? { count } : {}) });
    else if (m || !isTopic) { cur = { name, count, topics: [] }; subjects.push(cur); }
  }
  return subjects.filter((s) => s.count > 0 || s.topics.length);
}

function newExam(view) {
  const installed = new Set(S.exams.map((e) => e.id));
  const ai = aiReady();
  const needAI = `<a class="link link-primary" href="#/asistan/ayarlar">AI asistanı kur</a> (ücretsiz Gemini anahtarıyla)`;

  view.innerHTML = `
    <a href="#/sinavlar" class="btn btn-ghost btn-sm -ml-2 mb-2">${icon('arrowLeft', 'size-4')} Sınavlarım</a>
    <h1 class="page-title">Sınav ekle</h1>
    <p class="page-sub mb-5">İki yol var: kapsamı ve içerikleri sen verirsin ya da bilinen bir sınavı hazır olarak / web’den araştırtarak kurarsın.</p>

    <div class="tabs tabs-lift">
      <input type="radio" name="newtab" class="tab" aria-label="Kendi verilerimle" checked>
      <div class="tab-content border-base-300 bg-base-100 p-4 sm:p-5">
        <div class="flex items-start gap-3 mb-4">
          <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/20 text-accent-content">${icon('folder')}</span>
          <div><h2 class="text-lg font-bold">Kapsamı ve içerikleri ben vereceğim</h2>
            <p class="text-sm text-base-content/60">Sınavın kapsamını, ders ve konulara göre soru dağılımını gir. Ders notlarını ve çıkmış soruları bir sonraki adımda ekleyeceksin.</p></div>
        </div>
        <label class="field-label" for="own-name">Sınavın adı</label>
        <input id="own-name" class="input w-full mb-3" placeholder="Örn. AÖF Hukuka Giriş Finali, Kurum Görevde Yükselme Sınavı" maxlength="120">
        <label class="field-label" for="own-text">Kapsam ve soru dağılımı <span class="font-normal text-base-content/50">(isteğe bağlı)</span></label>
        <textarea id="own-text" class="textarea w-full h-40 font-mono text-sm" placeholder="Matematik: 30&#10;- Temel Kavramlar: 2&#10;- Problemler: 12&#10;Türkçe: 40&#10;- Paragraf: 22&#10;&#10;…ya da sınav kılavuzundan ilgili bölümü olduğu gibi yapıştır."></textarea>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <label class="btn btn-sm" for="own-file">${icon('upload', 'size-4')} Dosyadan al (PDF, Word, fotoğraf)</label>
          <input id="own-file" type="file" accept="${ACCEPT}" hidden>
          <span class="text-xs text-base-content/50">Biçim: her satıra “Ders: soru sayısı”, altına “- Konu: sayı”. Serbest metinleri AI yapılandırır.</span>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button class="btn btn-primary" id="own-go">${icon('arrowRight', 'size-4')} Devam et</button>
          <button class="btn" id="own-ai" ${ai ? '' : 'disabled'}>${icon('wand', 'size-4')} Metni AI ile yapılandır</button>
        </div>
        ${ai ? '' : `<p class="mt-2 text-sm text-base-content/60">Serbest metni otomatik yapılandırmak için ${needAI}. AI olmadan da yukarıdaki biçimle ya da elle girebilirsin.</p>`}
      </div>

      <input type="radio" name="newtab" class="tab" aria-label="Bilinen bir sınav">
      <div class="tab-content border-base-300 bg-base-100 p-4 sm:p-5">
        <div class="flex items-start gap-3 mb-4">
          <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-info/15 text-info">${icon('globe')}</span>
          <div><h2 class="text-lg font-bold">Bilinen bir sınav</h2>
            <p class="text-sm text-base-content/60">Hazır sınavlardan seç ya da sınavın adını yaz; AI güncel kapsamı ve soru dağılımını web’den araştırıp kursun.</p></div>
        </div>
        <h3 class="mb-2 font-bold">Hazır sınavlar</h3>
        <div class="grid gap-2 sm:grid-cols-2">${PRESETS.map((p) => `
          <div class="flex items-center gap-3 rounded-2xl border border-base-300/70 p-3">
            <div class="min-w-0 flex-1"><strong class="block truncate">${esc(p.short)}</strong><span class="block truncate text-sm text-base-content/60">${esc(p.desc)}</span></div>
            ${installed.has(p.id) ? '<span class="badge badge-success badge-soft">Ekli</span>' : `<button class="btn btn-sm btn-primary" data-preset="${p.id}">Ekle</button>`}
          </div>`).join('')}</div>

        <div class="divider">ya da</div>
        <h3 class="mb-2 font-bold">Listede yok mu? Web’den araştır</h3>
        <label class="field-label" for="web-name">Sınavın adı</label>
        <input id="web-name" class="input w-full mb-3" placeholder="Örn. TUS, SMMM Yeterlilik, İSG B Sınıfı, MSÜ, Hâkimlik Sınavı" maxlength="120">
        <label class="field-label" for="web-detail">Ek bilgi <span class="font-normal text-base-content/50">(isteğe bağlı)</span></label>
        <input id="web-detail" class="input w-full" placeholder="Örn. 2027 dönemi, lisans düzeyi, yalnızca alan bilgisi testi" maxlength="200">
        <div class="mt-4 flex flex-wrap items-center gap-3">
          <button class="btn btn-primary" id="web-go" ${ai ? '' : 'disabled'}>${icon('search', 'size-4')} Web’de araştır ve oluştur</button>
          ${ai ? '<span class="text-xs text-base-content/50">Sonucu kaydetmeden önce kontrol edip düzeltebilirsin.</span>' : `<span class="text-sm text-base-content/60">Bunun için ${needAI}.</span>`}
        </div>
      </div>
    </div>`;

  const q = (s) => view.querySelector(s);
  const toEditor = (exam) => { draft = exam; go('sinavlar/duzenle/taslak'); };
  const blank = (name, subjects = []) => normalizeExam({
    id: 'x' + uid(), name: name || 'Yeni sınav', short: (name || 'Sınav').split(/\s+/)[0].slice(0, 12), source: 'user',
    minutes: 60, penalty: 0, options: 5,
    subjects: subjects.length ? subjects : [{ name: 'Ders 1', count: 10, topics: [] }]
  });

  view.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = async () => {
      const exam = await installPreset(b.dataset.preset);
      setActiveExam(exam.id); changed();
      toast(`${exam.short} eklendi`, 'ok'); go('icerik');
    };
  });

  q('#own-file').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const b = busy('Dosya okunuyor');
    try {
      const r = await extractFile(f, (m, p) => b.update(m, p));
      let text = r.text;
      if (r.scanned && r.images?.length) {
        if (!aiReady()) throw new Error('Bu dosya taranmış/görsel içeriyor. Yazıya dökmek için AI asistanı kurmalısın.');
        b.update('Görsel yazıya dökülüyor (AI)…');
        text = await transcribe(r.images, b.signal);
      }
      q('#own-text').value = (q('#own-text').value + '\n' + text).trim();
      if (!q('#own-name').value) q('#own-name').value = f.name.replace(/\.[^.]+$/, '');
      b.close();
    } catch (err) { b.close(); toast(err.message, 'error'); }
  };

  q('#own-go').onclick = () => {
    const name = q('#own-name').value.trim();
    const text = q('#own-text').value.trim();
    if (!name) { toast('Önce sınavın adını yaz'); q('#own-name').focus(); return; }
    if (!text) return toEditor(blank(name));
    const subjects = parseScopePlain(text);
    if (subjects.length) return toEditor(blank(name, subjects));
    if (aiReady()) return q('#own-ai').click();
    toast('Metinde “Ders: soru sayısı” biçiminde satır bulunamadı. Biçimi düzelt ya da AI asistanı kur.', 'error');
  };

  q('#own-ai').onclick = async () => {
    const name = q('#own-name').value.trim();
    const text = q('#own-text').value.trim();
    if (!text) { toast('Önce kapsam metnini yapıştır ya da dosya seç'); return; }
    const b = busy('Kapsam yapılandırılıyor');
    b.update('AI metni inceliyor…');
    try {
      const exam = await parseScope(text, name, b.signal);
      b.close();
      toEditor({ ...exam, id: 'x' + uid(), name: name || exam.name });
    } catch (err) { b.close(); toast(err.message, 'error'); }
  };

  q('#web-go').onclick = async () => {
    const name = q('#web-name').value.trim();
    if (!name) { toast('Önce sınavın adını yaz'); q('#web-name').focus(); return; }
    const b = busy(`“${name}” araştırılıyor`);
    b.update('Web’de güncel kapsam ve soru dağılımı aranıyor… Bu bir dakika kadar sürebilir.');
    try {
      const exam = await researchExam(name, q('#web-detail').value.trim(), b.signal);
      b.close();
      toEditor({ ...exam, id: 'x' + uid() });
    } catch (err) { b.close(); toast(err.message, 'error'); }
  };
}

/* ---------------- Kapsam düzenleyici ---------------- */
const topicsToText = (topics) => (topics || []).map((t) => (t.count ? `${t.name} | ${t.count}` : t.name)).join('\n');
const textToTopics = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const m = l.match(/^(.*?)\s*[|:]\s*(\d{1,3})$/);
  return m ? { name: m[1].trim(), count: +m[2] } : { name: l };
});

function editor(view, id) {
  const isDraft = id === 'taslak';
  const base = isDraft ? draft : examById(id);
  if (!base) { go('sinavlar'); return; }
  const exam = JSON.parse(JSON.stringify(base));
  const isNew = isDraft;

  function subjectRow(s, i) {
    return `<div class="rounded-2xl border border-base-300/70 p-3" data-row="${i}">
      <div class="flex items-end gap-2">
        <span class="mb-2.5 size-4 shrink-0 rounded-full" style="background:${s.color || COLORS[i % COLORS.length]}"></span>
        <label class="min-w-0 flex-1"><span class="field-label">Ders adı</span><input class="input input-sm w-full" data-f="name" value="${esc(s.name)}" maxlength="80"></label>
        <button class="btn btn-sm btn-ghost btn-square text-error" data-rm="${i}" aria-label="Dersi sil">${icon('trash', 'size-4')}</button>
      </div>
      <div class="mt-2 flex items-end gap-2">
        <label class="min-w-0 flex-1"><span class="field-label">Bölüm / test</span><input class="input input-sm w-full" data-f="group" value="${esc(s.group || '')}" placeholder="isteğe bağlı" maxlength="80"></label>
        <label class="w-28 shrink-0"><span class="field-label">Soru sayısı</span><input class="input input-sm w-full" data-f="count" type="number" min="0" max="500" value="${s.count}"></label>
      </div>
      <label class="mt-2 block"><span class="field-label">Konular <span class="font-normal text-base-content/50">— her satıra bir konu; konu başına soru sayısı için “Konu | 3”</span></span>
        <textarea class="textarea textarea-sm w-full" rows="${Math.min(8, Math.max(2, (s.topics || []).length))}" data-f="topics" placeholder="Konu 1&#10;Konu 2 | 3">${esc(topicsToText(s.topics))}</textarea></label>
    </div>`;
  }

  function sync() {
    const g = (s) => view.querySelector(s);
    exam.name = g('#ex-name').value;
    exam.short = g('#ex-short').value;
    exam.minutes = +g('#ex-min').value;
    exam.penalty = +g('#ex-pen').value;
    exam.options = +g('#ex-opt').value;
    exam.date = g('#ex-date').value;
    exam.target = +g('#ex-target').value || 0;
    view.querySelectorAll('[data-row]').forEach((row) => {
      const s = exam.subjects[+row.dataset.row];
      if (!s) return;
      s.name = row.querySelector('[data-f="name"]').value;
      s.group = row.querySelector('[data-f="group"]').value;
      s.count = +row.querySelector('[data-f="count"]').value || 0;
      s.topics = textToTopics(row.querySelector('[data-f="topics"]').value);
    });
  }

  function render() {
    const total = exam.subjects.reduce((n, s) => n + (+s.count || 0), 0);
    view.innerHTML = `
      <a href="${isNew ? '#/sinavlar/yeni' : '#/sinavlar'}" class="btn btn-ghost btn-sm -ml-2 mb-2">${icon('arrowLeft', 'size-4')} Geri</a>
      <h1 class="page-title">${isNew ? 'Sınavı kontrol et ve kaydet' : 'Kapsamı düzenle'}</h1>
      <p class="page-sub mb-5">Sınavın yapısı, dersler, konular ve soru dağılımı. Denemeler bu dağılıma göre oluşturulur.</p>

      ${exam.info || exam.sources?.length ? `<div class="alert alert-info alert-soft mb-4 items-start">${icon('info')}
        <div class="min-w-0 text-sm">${exam.info ? `<p>${esc(exam.info)}</p>` : ''}
          ${exam.sources?.length ? `<p class="mt-1 font-semibold">Kaynaklar</p><ul class="list-disc pl-4">${exam.sources.map((s) => `<li class="truncate"><a class="link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join('')}</ul>` : ''}
          ${isNew && exam.source === 'ai' ? '<p class="mt-1">Yapay zekâ hata yapabilir: sayıları resmî kılavuzla karşılaştırmanı öneririm.</p>' : ''}</div></div>` : ''}

      <div class="panel">
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="sm:col-span-2"><span class="field-label">Sınavın adı</span><input id="ex-name" class="input w-full" value="${esc(exam.name)}" maxlength="120"></label>
          <label><span class="field-label">Kısa ad</span><input id="ex-short" class="input w-full" value="${esc(exam.short)}" maxlength="20"></label>
          <label><span class="field-label">Süre (dakika)</span><input id="ex-min" class="input w-full" type="number" min="1" max="600" value="${exam.minutes}"></label>
          <label><span class="field-label">Yanlışlar</span>
            <select id="ex-pen" class="select w-full">${[0, 4, 3, 2, 5].map((p) => `<option value="${p}" ${p === exam.penalty ? 'selected' : ''}>${penaltyText(p)}</option>`).join('')}</select></label>
          <label><span class="field-label">Şık sayısı</span>
            <select id="ex-opt" class="select w-full">${[2, 3, 4, 5, 6].map((p) => `<option value="${p}" ${p === exam.options ? 'selected' : ''}>${p} şık</option>`).join('')}</select></label>
          <label class="sm:col-span-2"><span class="field-label">Sınav tarihi <span class="font-normal text-base-content/50">— günlük ve haftalık planın buna göre kurulur</span></span>
            <input id="ex-date" class="input w-full" type="date" value="${esc(exam.date || '')}"></label>
          <label class="sm:col-span-2"><span class="field-label">Hedef puan <span class="font-normal text-base-content/50">— 100 üzerinden; baraj ya da kendi hedefin (GYS'de genellikle 60–70)</span></span>
            <input id="ex-target" class="input w-full" type="number" min="0" max="100" step="1" placeholder="Örn. 70" value="${exam.target || ''}"></label>
        </div>
      </div>

      <div class="mt-6 mb-3 flex items-center gap-3"><h2 class="text-lg font-bold flex-1">Dersler ve soru dağılımı</h2><span class="badge badge-primary badge-lg" id="total">Toplam ${total} soru</span></div>
      <div class="flex flex-col gap-3">${exam.subjects.map(subjectRow).join('')}</div>
      <button class="btn btn-sm mt-3" id="add">${icon('plus', 'size-4')} Ders ekle</button>

      <div class="sticky bottom-20 z-10 mt-6 flex flex-wrap gap-2 rounded-box border border-base-300/70 bg-base-100/95 p-3 shadow-lg backdrop-blur lg:bottom-4">
        <button class="btn btn-primary" id="save">${icon('save', 'size-4')} ${isNew ? 'Sınavı oluştur' : 'Kaydet'}</button>
        <a class="btn btn-ghost" href="${isNew ? '#/sinavlar/yeni' : '#/sinavlar'}">Vazgeç</a>
      </div>`;

    view.querySelector('#add').onclick = () => { sync(); exam.subjects.push({ id: 's' + uid(), name: '', group: '', count: 0, topics: [], color: COLORS[exam.subjects.length % COLORS.length] }); render(); view.querySelector(`[data-row="${exam.subjects.length - 1}"] input`)?.focus(); };
    view.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { sync(); exam.subjects.splice(+b.dataset.rm, 1); render(); }; });
    view.querySelectorAll('[data-f="count"]').forEach((inp) => {
      inp.oninput = () => {
        const t = [...view.querySelectorAll('[data-f="count"]')].reduce((n, x) => n + (+x.value || 0), 0);
        view.querySelector('#total').textContent = `Toplam ${t} soru`;
      };
    });
    view.querySelector('#save').onclick = async () => {
      sync();
      if (!exam.name.trim()) { toast('Sınavın adını yaz', 'error'); return; }
      if (!exam.subjects.some((s) => s.name.trim())) { toast('En az bir ders ekle', 'error'); return; }
      const saved = await saveExam(exam);
      if (isNew) { draft = null; setActiveExam(saved.id); }
      changed();
      toast(isNew ? 'Sınav oluşturuldu. Şimdi notlarını ve sorularını ekleyebilirsin.' : 'Kaydedildi', 'ok');
      go(isNew ? 'icerik' : 'sinavlar');
    };
  }
  render();
}
