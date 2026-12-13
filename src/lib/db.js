/* Pusula — veri katmanı.
 * Her şey cihazda, IndexedDB'de (Dexie) saklanır; hiçbir veri sunucuya gönderilmez.
 * Başlangıçta tüm kayıtlar belleğe (S) okunur, değişiklikler arka planda yazılır.
 */
import Dexie from 'dexie';
import { PRESETS, COLORS, OLD_COLORS } from '../data/presets.js';

const db = new Dexie('pusula');
db.version(1).stores({
  kv: 'key',
  exams: 'id',
  questions: 'id, examId',
  notes: 'id, examId',
  cards: 'id, examId'
});
// 2.3: derse özel "önemli bilgiler" (süre / sayı / tarih / ceza listesi)
db.version(2).stores({
  kv: 'key',
  exams: 'id',
  questions: 'id, examId',
  notes: 'id, examId',
  cards: 'id, examId',
  facts: 'id, examId'
});


/** Plan ayarları. topics: günde konu (0 = otomatik), mocks: haftalık deneme (-1 = otomatik),
 *  rest: dinlenme günleri (0 = pazartesi), need/acc: konunun "tamam" sayılması için soru sayısı ve başarı yüzdesi */
export const defaultPlan = () => ({ topics: 0, mocks: -1, rest: [], need: 5, acc: 65, wrong: true, cards: true, facts: true, newCards: 20, setSize: 10 });
const defaultSettings = () => ({
  profile: { name: '', dailyGoal: 20 },
  theme: 'auto',
  activeExam: null,
  contentV: 0,      // içerik göçü sürümü
  ai: { provider: 'gemini', key: '', model: '' },
  pomodoro: { work: 25, rest: 5 },
  plan: defaultPlan(),
  // Cihazlar arası eşitleme (GitHub Gist). token yedeğe ve buluta yazılmaz.
  sync: { token: '', login: '', gistId: '', contentHash: '', contentAt: 0, settingsHash: '', settingsAt: 0, lastSync: 0, error: '' }
});
export const defaultProgress = () => ({
  answers: [],      // { id, x: sınavId, s: dersId, ok, t }
  wrong: {},        // soruId -> yanlış sayısı
  results: [],      // deneme sonuçları
  daily: {},        // 'YYYY-AA-GG' -> çözülen soru
  fsrs: {},         // kartId -> FSRS kart durumu
  newCards: { d: '', n: {} }, // bugün ilk kez görülen kart sayısı (sınav başına)
  pomodoro: { sessions: 0, minutes: 0 },
  est: {},          // sınavId -> { 'YYYY-AA-GG': tahmini puan } (günlük kayıt, gelişim grafiği için)
  plan: {}          // sınavId -> { d: gün, topics: [{s,t}], wrong: [soruId], cards, fact, done: {} } (bugünün görevleri)
});

export const S = {
  settings: defaultSettings(),
  progress: defaultProgress(),
  chat: [],
  exams: [], questions: [], notes: [], cards: [], facts: [],
  persistent: true
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const today = (d) => {
  const x = d ? new Date(d) : new Date();
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const merge = (base, saved) => {
  if (!saved || typeof saved !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (!(k in saved)) continue;
    const b = base[k], s = saved[k];
    if (b && typeof b === 'object' && !Array.isArray(b) && s && typeof s === 'object' && !Array.isArray(s)) base[k] = { ...b, ...s };
    else if (Array.isArray(b) === Array.isArray(s)) base[k] = s;
  }
  return base;
};
const safe = (p) => Promise.resolve(p).catch((e) => { console.warn('[pusula] kayıt hatası', e); });

/* ---------------- Başlatma ---------------- */
export async function initDB() {
  try {
    await db.open();
    const [kv, exams, questions, notes, cards, facts] = await Promise.all([
      db.kv.toArray(), db.exams.toArray(), db.questions.toArray(), db.notes.toArray(), db.cards.toArray(), db.facts.toArray()
    ]);
    const get = (k) => (kv.find((r) => r.key === k) || {}).value;
    S.settings = merge(defaultSettings(), get('settings'));
    S.progress = merge(defaultProgress(), get('progress'));
    S.chat = get('chat') || [];
    Object.assign(S, { exams, questions, notes, cards, facts });
  } catch (e) {
    console.warn('[pusula] IndexedDB kullanılamıyor, veriler bu oturumla sınırlı.', e);
    S.persistent = false;
  }
  if (!S.exams.length) migrateLegacy();
  await removeBuiltinContent();
  if (S.settings.contentV < 3) { await recolorSubjects(); S.settings.contentV = 3; saveSettings(); }
  // 2.4: kısa ad sınırı 14'ten 20'ye çıktı; kelime ortasında kesilmiş eski kısa adları tamamla (ör. "AÖF Adalet Viz" → "AÖF Adalet Vize")
  for (const e of S.exams) {
    if (e.short?.length !== 14) continue;
    const last = e.short.split(/\s+/).pop().toLocaleLowerCase('tr');
    const word = String(e.name + ' ' + (e.desc || '')).split(/\s+/).find((w) => w.length > last.length && w.toLocaleLowerCase('tr').startsWith(last));
    if (word) { e.short = (e.short.slice(0, e.short.length - last.length) + word).slice(0, 20); if (S.persistent) safe(db.exams.put(clone(e))); }
  }
  if (!S.exams.some((e) => e.id === S.settings.activeExam)) S.settings.activeExam = S.exams[0]?.id || null;
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

// 2.2: Uygulamayla gelen hazır TYT soruları ve kartları kaldırıldı; içerik artık yalnızca kullanıcının
// eklediği sınavlardan gelir. Eski kurulumlardaki hazır içerik bir kez temizlenir; kullanıcının kendi
// eklediği not, soru ve kartlara dokunulmaz.
async function removeBuiltinContent() {
  if (S.settings.contentV >= 2) return;
  const builtinQ = S.questions.filter((q) => q.origin === 'builtin').map((q) => q.id);
  const builtinC = S.cards.filter((c) => /^tyt-/.test(c.id)).map((c) => c.id);
  if (builtinQ.length) {
    const set = new Set(builtinQ);
    S.questions = S.questions.filter((q) => !set.has(q.id));
    builtinQ.forEach((id) => delete S.progress.wrong[id]);
    S.progress.answers = S.progress.answers.filter((a) => !set.has(a.id));
    if (S.persistent) await safe(db.questions.bulkDelete(builtinQ));
  }
  if (builtinC.length) {
    const set = new Set(builtinC);
    S.cards = S.cards.filter((c) => !set.has(c.id));
    builtinC.forEach((id) => delete S.progress.fsrs[id]);
    if (S.persistent) await safe(db.cards.bulkDelete(builtinC));
  }
  // Hazır TYT sınavı, içinde kullanıcıya ait bir şey kalmadıysa tümüyle kaldırılır.
  const tyt = S.exams.find((e) => e.id === 'tyt' && e.source === 'preset');
  if (tyt && !S.questions.some((q) => q.examId === 'tyt') && !S.notes.some((n) => n.examId === 'tyt') && !S.cards.some((c) => c.examId === 'tyt')) {
    S.exams = S.exams.filter((e) => e !== tyt);
    S.progress.results = S.progress.results.filter((r) => r.x !== 'tyt');
    if (S.persistent) await safe(db.exams.delete('tyt'));
  }
  S.settings.contentV = 2;
  saveSettings(); saveProgress();
}

// 2.5: tema lacivert + turkuaza geçti. Eski varsayılan ders renkleri yeni palete taşınır;
// bir derste aynı renk iki kez oluşmasın diye çakışanlara boştaki renk verilir. Elle seçilmiş başka renklere dokunulmaz.
async function recolorSubjects() {
  const changed = [];
  for (const e of S.exams) {
    if (!e.subjects.some((s) => OLD_COLORS.includes(String(s.color).toLowerCase()))) continue;
    // Yeni palette aynı kalan eski renkler (ör. #7c3aed) karışmasın diye sınavın tüm eski renkli dersleri sırayla yeniden boyanır
    const kept = new Set(e.subjects.map((s) => String(s.color).toLowerCase()).filter((c) => !OLD_COLORS.includes(c)));
    const free = COLORS.filter((c) => !kept.has(c));
    let i = 0;
    for (const s of e.subjects) {
      if (OLD_COLORS.includes(String(s.color).toLowerCase())) s.color = (free.length ? free : COLORS)[i++ % (free.length || COLORS.length)];
    }
    changed.push(e);
  }
  if (changed.length && S.persistent) await safe(db.exams.bulkPut(clone(changed)));
}

// İlk sürümün (localStorage) verilerini taşı.
function migrateLegacy() {
  try {
    const raw = localStorage.getItem('pusula:v1');
    if (!raw) return;
    const old = JSON.parse(raw);
    if (old.profile) { S.settings.profile.name = old.profile.name || ''; S.settings.profile.dailyGoal = old.profile.dailyGoal || 20; }
    if (old.theme) S.settings.theme = old.theme;
    if (old.ai) S.settings.ai = { ...S.settings.ai, ...old.ai };
    if (old.pomodoro) {
      S.settings.pomodoro = { work: old.pomodoro.work || 25, rest: old.pomodoro.rest || 5 };
      S.progress.pomodoro = { sessions: old.pomodoro.sessions || 0, minutes: old.pomodoro.minutes || 0 };
    }
    S.progress.answers = (old.answers || []).map((a) => ({ id: 'tyt-' + a.id, x: 'tyt', s: a.s, ok: a.ok, t: a.t }));
    S.progress.wrong = Object.fromEntries(Object.entries(old.wrong || {}).map(([k, v]) => ['tyt-' + k, v]));
    S.progress.daily = old.daily || {};
    S.progress.results = (old.exams || []).map((r) => ({ ...r, x: 'tyt', penalty: 4 }));
    localStorage.removeItem('pusula:v1');
    saveSettings(); saveProgress();
  } catch (e) { /* eski veri okunamadı — yoksay */ }
}

/* ---------------- Ayar / ilerleme kaydı ---------------- */
const timers = {};
const pending = new Set();
function putKV(key) {
  pending.delete(key);
  const value = key === 'chat' ? S.chat.map(({ image, ...m }) => m) : S[key];
  if (S.persistent) safe(db.kv.put({ key, value: clone(value) }));
}
function debounced(key) {
  pending.add(key);
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => putKV(key), 120);
}
export const saveSettings = () => debounced('settings');
export const saveProgress = () => debounced('progress');
export const saveChat = () => debounced('chat');
const flush = () => [...pending].forEach(putKV);
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

/* ---------------- Sınavlar ---------------- */
export const activeExam = () => S.exams.find((e) => e.id === S.settings.activeExam) || S.exams[0] || null;
export const examById = (id) => S.exams.find((e) => e.id === id);
export const subjectOf = (exam, sid) => (exam?.subjects || []).find((s) => s.id === sid) || { id: sid, name: sid || 'Diğer', color: '#64748b', topics: [], count: 0 };
export const examTotal = (exam) => (exam?.subjects || []).reduce((n, s) => n + (+s.count || 0), 0);

export function setActiveExam(id) { S.settings.activeExam = id; saveSettings(); }

export function normalizeExam(e) {
  const exam = {
    id: e.id || uid(),
    name: String(e.name || 'Yeni sınav').slice(0, 120),
    short: String(e.short || e.name || 'Sınav').slice(0, 20),
    desc: String(e.desc || '').slice(0, 300),
    source: e.source || 'user',
    minutes: Math.max(1, Math.round(+e.minutes || 60)),
    penalty: [0, 2, 3, 4, 5].includes(+e.penalty) ? +e.penalty : 0,
    options: Math.min(6, Math.max(2, Math.round(+e.options || 5))),
    info: String(e.info || ''),
    sources: Array.isArray(e.sources) ? e.sources.slice(0, 12) : [],
    createdAt: e.createdAt || Date.now(),
    target: Math.min(100, Math.max(0, Math.round(+e.target || 0))), // hedef / baraj puanı (100 üzerinden); 0 = belirtilmedi
    date: /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? e.date : '', // sınav günü (YYYY-AA-GG); çalışma planı buna göre kurulur
    subjects: []
  };
  const seen = new Set();
  (e.subjects || []).forEach((s, i) => {
    if (!s || !String(s.name || '').trim()) return;
    let id = s.id || 's' + (i + 1);
    while (seen.has(id)) id += 'x';
    seen.add(id);
    exam.subjects.push({
      id,
      name: String(s.name).trim().slice(0, 80),
      group: String(s.group || '').trim().slice(0, 80),
      count: Math.max(0, Math.round(+s.count || 0)),
      color: s.color || COLORS[i % COLORS.length],
      topics: (s.topics || []).map((t) => (typeof t === 'string' ? { name: t } : t))
        .filter((t) => t && String(t.name || '').trim())
        .map((t) => ({ name: String(t.name).trim().slice(0, 100), ...(+t.count > 0 ? { count: Math.round(+t.count) } : {}) }))
    });
  });
  return exam;
}

export async function saveExam(raw) {
  const exam = normalizeExam(raw);
  const i = S.exams.findIndex((e) => e.id === exam.id);
  if (i >= 0) S.exams[i] = exam; else S.exams.push(exam);
  if (S.persistent) await safe(db.exams.put(clone(exam)));
  return exam;
}

export async function installPreset(id) {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return null;
  if (examById(id)) return examById(id);
  return saveExam({ ...clone(preset), source: 'preset' });
}

export async function deleteExam(id) {
  S.exams = S.exams.filter((e) => e.id !== id);
  const qids = new Set(S.questions.filter((q) => q.examId === id).map((q) => q.id));
  S.questions = S.questions.filter((q) => q.examId !== id);
  S.notes = S.notes.filter((n) => n.examId !== id);
  const cids = S.cards.filter((c) => c.examId === id).map((c) => c.id);
  S.cards = S.cards.filter((c) => c.examId !== id);
  S.facts = S.facts.filter((f) => f.examId !== id);
  S.progress.answers = S.progress.answers.filter((a) => a.x !== id);
  S.progress.results = S.progress.results.filter((r) => r.x !== id);
  qids.forEach((q) => delete S.progress.wrong[q]);
  cids.forEach((c) => delete S.progress.fsrs[c]);
  delete S.progress.plan[id];
  delete S.progress.est[id];
  if (S.settings.activeExam === id) S.settings.activeExam = S.exams[0]?.id || null;
  saveSettings(); saveProgress();
  if (S.persistent) {
    await safe(db.transaction('rw', db.exams, db.questions, db.notes, db.cards, db.facts, async () => {
      await db.facts.where('examId').equals(id).delete();
      await db.exams.delete(id);
      await db.questions.where('examId').equals(id).delete();
      await db.notes.where('examId').equals(id).delete();
      await db.cards.where('examId').equals(id).delete();
    }));
  }
}

/* ---------------- Sorular ---------------- */
const norm = (t) => String(t || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

export const questionsOf = (examId, sid, topic) =>
  S.questions.filter((q) => q.examId === examId && (!sid || q.s === sid) && (!topic || q.t === topic));

// Tanımlı konular + bankadaki sorulardan gelen ek konular
export function topicsOf(exam, sid) {
  const s = subjectOf(exam, sid);
  const names = (s.topics || []).map((t) => t.name);
  questionsOf(exam.id, sid).forEach((q) => { if (q.t && !names.includes(q.t)) names.push(q.t); });
  return names;
}

/** Soruları doğrulayıp bankaya ekler. Eklenen soru sayısını döndürür. */
export async function addQuestions(examId, list, origin = 'manual', opts = {}) {
  const existing = new Set(questionsOf(examId).map((q) => norm(q.q)));
  const added = [];
  for (const r of list || []) {
    if (!r || typeof r !== 'object') continue;
    const o = Array.isArray(r.o) ? r.o.map((x) => String(x).trim()).filter(Boolean) : [];
    const q = String(r.q || '').trim();
    const a = Math.round(+r.a);
    if (!q || o.length < 2 || !(a >= 0 && a < o.length)) continue;
    if (existing.has(norm(q))) continue;
    existing.add(norm(q));
    added.push({
      id: opts.keepIds && r.id ? r.id : 'q' + uid(),
      examId,
      s: String(r.s || ''),
      t: String(r.t || '').trim(),
      q, o, a,
      e: String(r.e || '').trim(),
      origin: r.origin || origin,
      ...(r.year ? { year: String(r.year).slice(0, 20) } : {}),
      createdAt: Date.now()
    });
  }
  if (added.length) {
    S.questions.push(...added);
    if (S.persistent) await safe(db.questions.bulkPut(clone(added)));
  }
  return added.length;
}

export async function deleteQuestions(ids) {
  const set = new Set(ids);
  S.questions = S.questions.filter((q) => !set.has(q.id));
  ids.forEach((id) => delete S.progress.wrong[id]);
  saveProgress();
  if (S.persistent) await safe(db.questions.bulkDelete(ids));
}

/* ---------------- Notlar ---------------- */
export const notesOf = (examId) => S.notes.filter((n) => n.examId === examId).sort((a, b) => b.updatedAt - a.updatedAt);

/** Notun kaynağı: { name, url?, kind: 'drive' | 'file' | 'link' } ya da null */
export function normSource(src) {
  if (!src || typeof src !== 'object') return null;
  const name = String(src.name || '').trim().slice(0, 200);
  let url = String(src.url || '').trim().slice(0, 1000);
  if (url && !/^https?:\/\//i.test(url)) url = '';
  if (!name && !url) return null;
  const kind = /drive\.google\.com|docs\.google\.com/i.test(url) ? 'drive' : (src.kind === 'file' && !url ? 'file' : (url ? 'link' : (src.kind || 'file')));
  return { name: name || url, ...(url ? { url } : {}), kind };
}

export async function saveNote(raw) {
  const source = normSource(raw.source);
  const note = {
    id: raw.id || 'n' + uid(),
    examId: raw.examId,
    s: raw.s || '',
    title: String(raw.title || 'Adsız not').trim().slice(0, 140),
    text: String(raw.text || ''),
    ...(source ? { source } : {}),
    createdAt: raw.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  const i = S.notes.findIndex((n) => n.id === note.id);
  if (i >= 0) S.notes[i] = note; else S.notes.push(note);
  if (S.persistent) await safe(db.notes.put(clone(note)));
  return note;
}
/* ---------------- Not paketi (mevcut verileri silmeden ekler) ----------------
 * { app: 'pusula-notes', v: 1, title?, exam?: {sınav tanımı}, notes: [{ subject, title, text, source }], cards?: [{ subject, f, b }],
 *   questions?: [{ subject, topic, q, o, a, e, year }], facts?: [{ subject, cat: sure|sayi|tarih|ceza|dikkat, k, v, ref, topic }] }
 */
export function parseNotePack(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('Dosya okunamadı (geçerli bir JSON değil).'); }
  if (!d || d.app !== 'pusula-notes' || !Array.isArray(d.notes)) throw new Error('Bu dosya bir Pusula not paketi değil.');
  d.notes = d.notes.filter((n) => n && String(n.text || '').trim());
  d.cards = Array.isArray(d.cards) ? d.cards.filter((c) => c && c.f && c.b) : [];
  d.facts = Array.isArray(d.facts) ? d.facts.filter((f) => f && f.k && f.v && FACT_IDS.has(f.cat)) : [];
  d.questions = Array.isArray(d.questions) ? d.questions.filter((q) => q && q.q && Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.a) && q.a >= 0 && q.a < q.o.length) : [];
  if (!d.notes.length && !d.cards.length && !d.questions.length && !d.facts.length) throw new Error('Pakette içe aktarılacak içerik bulunamadı.');
  return d;
}

const keyName = (t) => String(t || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

/**
 * @param pack     parseNotePack çıktısı
 * @param target   'new' (paketteki sınavı oluştur) ya da mevcut bir sınav id'si
 * @param pick     { notes: Set<index>, cards: boolean, questions: boolean, facts: boolean }
 */
export async function importNotePack(pack, target, pick) {
  let exam;
  if (target === 'new') {
    if (!pack.exam) throw new Error('Pakette sınav tanımı yok.');
    exam = await saveExam({ ...pack.exam, id: undefined, source: 'user' });
  } else {
    exam = examById(target);
    if (!exam) throw new Error('Sınav bulunamadı.');
    // Paket daha yüksek bir hedef puan getiriyorsa mevcut sınavın hedefi yükseltilir (ör. v3 paketi: 90)
    if (+pack.exam?.target > (exam.target || 0)) exam = await saveExam({ ...exam, target: +pack.exam.target });
  }
  const sidOf = (name) => (exam.subjects.find((s) => keyName(s.name) === keyName(name)) || {}).id || '';
  const existing = notesOf(exam.id);
  // Paketin yeni sürümü mevcut içeriği de düzeltebilir (ör. eskimiş bilgi, dengelenmiş şıklar): önce güncelle, sonra yenileri ekle
  const updated = await refreshFromPack(exam, pack, sidOf, pick);
  const seenUrl = new Set(existing.map((n) => n.source?.url).filter(Boolean));
  const seenTitle = new Set(existing.map((n) => keyName((n.s || '') + '|' + n.title)));
  let notes = 0, skipped = 0;
  for (const [i, n] of pack.notes.entries()) {
    if (pick && !pick.notes.has(i)) continue;
    const s = sidOf(n.subject);
    const src = normSource(n.source);
    // Aynı not: aynı ders ve başlık ya da aynı kaynak bağlantısı + aynı başlık (aynı kaynaktan birden çok not olabilir, ör. ek notlar)
    if (seenTitle.has(keyName(s + '|' + n.title))) { skipped++; continue; }
    await saveNote({ examId: exam.id, s, title: n.title, text: n.text, source: src });
    if (src?.url) seenUrl.add(src.url);
    seenTitle.add(keyName(s + '|' + n.title));
    notes++;
  }
  // Kartlar: yalnızca notu seçilen derslerin kartları (hiç not seçilmediyse tüm kartlar)
  const chosen = new Set(pack.notes.filter((_, i) => !pick || pick.notes.has(i)).map((n) => keyName(n.subject)));
  const cardList = pack.cards.filter((c) => !chosen.size || chosen.has(keyName(c.subject)));
  const cards = (!pick || pick.cards) ? await addCards(exam.id, cardList.map((c) => ({ s: sidOf(c.subject), f: c.f, b: c.b }))) : 0;
  // Sorular: seçili derslerin soruları (hiç not seçilmediyse hepsi); aynı soru metni ikinci kez eklenmez
  const qList = pack.questions.filter((q) => !chosen.size || chosen.has(keyName(q.subject)));
  const questions = (!pick || pick.questions) ? await addQuestions(exam.id, qList.map((q) => ({ s: sidOf(q.subject), t: q.topic || '', q: q.q, o: q.o, a: q.a, e: q.e || '', year: q.year })), 'import') : 0;
  const factList = pack.facts.filter((f) => !chosen.size || chosen.has(keyName(f.subject)));
  const facts = (!pick || pick.facts !== false) ? await addFacts(exam.id, factList.map((f) => ({ s: sidOf(f.subject), cat: f.cat, k: f.k, v: f.v, ref: f.ref, topic: f.topic }))) : 0;
  // Bugünün planı yeni içeriğe göre yeniden kurulsun
  if (S.progress.plan?.[exam.id]) { delete S.progress.plan[exam.id]; saveProgress(); }
  return { exam, notes, cards, questions, facts, skipped, updated };
}

/** Paketten daha önce gelmiş içeriği paketin güncel hâline getirir. Kullanıcının kendi eklediği sorulara dokunmaz. */
async function refreshFromPack(exam, pack, sidOf, pick) {
  let n = 0;
  const qBy = new Map(questionsOf(exam.id).filter((q) => q.origin === 'import').map((q) => [norm(q.q), q]));
  const qUp = [];
  if (!pick || pick.questions) for (const p of pack.questions) {
    const q = qBy.get(norm(p.q));
    if (!q || !Array.isArray(p.o) || !(p.a >= 0 && p.a < p.o.length)) continue;
    const o = p.o.map((x) => String(x).trim()), e = String(p.e || '').trim();
    if (JSON.stringify(o) === JSON.stringify(q.o) && q.a === p.a && q.e === e) continue;
    Object.assign(q, { o, a: p.a, e }); qUp.push(q);
  }
  // Bilgi: aynı ders + aynı başlık (k) tek kayıtsa değeri güncellenir
  const fCount = new Map();
  pack.facts.forEach((f) => { const k = norm(sidOf(f.subject) + '|' + f.k); fCount.set(k, (fCount.get(k) || 0) + 1); });
  const fBy = new Map();
  factsOf(exam.id).forEach((f) => { const k = norm(f.s + '|' + f.k); fBy.set(k, fBy.has(k) ? null : f); });
  const fUp = [];
  if (!pick || pick.facts !== false) for (const p of pack.facts) {
    const k = norm(sidOf(p.subject) + '|' + p.k), f = fBy.get(k);
    if (!f || fCount.get(k) !== 1) continue;
    const v = String(p.v || '').trim().slice(0, 400), ref = String(p.ref || '').trim().slice(0, 60);
    if (f.v === v && f.ref === ref) continue;
    Object.assign(f, { v, ref }); fUp.push(f);
  }
  const cBy = new Map(cardsOf(exam.id).map((c) => [norm(c.f), c]));
  const cUp = [];
  if (!pick || pick.cards) for (const p of pack.cards) {
    const c = cBy.get(norm(p.f)), b = String(p.b || '').trim();
    if (!c || !b || c.b === b) continue;
    c.b = b; cUp.push(c);
  }
  const nBy = new Map(notesOf(exam.id).map((x) => [keyName((x.s || '') + '|' + x.title), x]));
  const nUp = [];
  for (const [i, p] of pack.notes.entries()) {
    if (pick && !pick.notes.has(i)) continue;
    const x = nBy.get(keyName(sidOf(p.subject) + '|' + p.title));
    if (!x || !p.text || x.text === p.text || (x.source?.url || '') !== (normSource(p.source)?.url || '')) continue;
    x.text = p.text; x.updatedAt = Date.now(); nUp.push(x);
  }
  n = qUp.length + fUp.length + cUp.length + nUp.length;
  if (n && S.persistent) {
    await safe(db.transaction('rw', db.questions, db.facts, db.cards, db.notes, async () => {
      if (qUp.length) await db.questions.bulkPut(clone(qUp));
      if (fUp.length) await db.facts.bulkPut(clone(fUp));
      if (cUp.length) await db.cards.bulkPut(clone(cUp));
      if (nUp.length) await db.notes.bulkPut(clone(nUp));
    }));
  }
  return n;
}

export async function deleteNote(id) {
  S.notes = S.notes.filter((n) => n.id !== id);
  if (S.persistent) await safe(db.notes.delete(id));
}

/* ---------------- Önemli bilgiler (süre · sayı · tarih · ceza) ---------------- */
export const FACT_CATS = [
  { id: 'sure', label: 'Süre', icon: 'clock' },
  { id: 'sayi', label: 'Sayı / oran', icon: 'target' },
  { id: 'tarih', label: 'Tarih', icon: 'calendar' },
  { id: 'ceza', label: 'Ceza', icon: 'warn' },
  { id: 'dikkat', label: 'Karıştırma', icon: 'bulb' }
];
const FACT_IDS = new Set(FACT_CATS.map((c) => c.id));
export const factsOf = (examId, sid) => S.facts.filter((f) => f.examId === examId && (!sid || f.s === sid));

export async function addFacts(examId, list) {
  const seen = new Set(factsOf(examId).map((f) => norm(f.s + '|' + f.k + '|' + f.v)));
  const added = [];
  for (const r of list || []) {
    const k = String(r?.k || '').trim().slice(0, 200), v = String(r?.v || '').trim().slice(0, 400);
    const cat = FACT_IDS.has(r?.cat) ? r.cat : '';
    if (!k || !v || !cat) continue;
    const key = norm(String(r.s || '') + '|' + k + '|' + v);
    if (seen.has(key)) continue;
    seen.add(key);
    added.push({ id: 'f' + uid(), examId, s: String(r.s || ''), cat, k, v, ref: String(r.ref || '').trim().slice(0, 60), topic: String(r.topic || '').trim().slice(0, 120), createdAt: Date.now() });
  }
  if (added.length) {
    S.facts.push(...added);
    if (S.persistent) await safe(db.facts.bulkPut(clone(added)));
  }
  return added.length;
}
export async function deleteFacts(ids) {
  const set = new Set(ids);
  S.facts = S.facts.filter((f) => !set.has(f.id));
  if (S.persistent) await safe(db.facts.bulkDelete([...ids]));
}

/* ---------------- Bilgi kartları ---------------- */
export const cardsOf = (examId, sid) => S.cards.filter((c) => c.examId === examId && (!sid || c.s === sid));

export async function addCards(examId, list, opts = {}) {
  const existing = new Set(cardsOf(examId).map((c) => norm(c.f)));
  const added = [];
  for (const r of list || []) {
    const f = String(r?.f || '').trim(), b = String(r?.b || '').trim();
    if (!f || !b || existing.has(norm(f))) continue;
    existing.add(norm(f));
    added.push({ id: opts.keepIds && r.id ? r.id : 'c' + uid(), examId, s: String(r.s || ''), f, b, createdAt: Date.now() });
  }
  if (added.length) {
    S.cards.push(...added);
    if (S.persistent) await safe(db.cards.bulkPut(clone(added)));
  }
  return added.length;
}
export async function deleteCard(id) {
  S.cards = S.cards.filter((c) => c.id !== id);
  delete S.progress.fsrs[id];
  saveProgress();
  if (S.persistent) await safe(db.cards.delete(id));
}

/* ---------------- İlerleme ---------------- */
export function recordAnswer(q, ok) {
  const p = S.progress;
  p.answers.push({ id: q.id, x: q.examId, s: q.s, ok: !!ok, t: Date.now() });
  if (p.answers.length > 8000) p.answers = p.answers.slice(-8000);
  const d = today();
  p.daily[d] = (p.daily[d] || 0) + 1;
  if (ok) delete p.wrong[q.id];
  else p.wrong[q.id] = (p.wrong[q.id] || 0) + 1;
  saveProgress();
}
export function recordResult(r) {
  S.progress.results.push(r);
  if (S.progress.results.length > 300) S.progress.results = S.progress.results.slice(-300);
  saveProgress();
}
export const todayCount = () => S.progress.daily[today()] || 0;
export function streak() {
  let n = 0;
  const d = new Date();
  if (!S.progress.daily[today(d)]) d.setDate(d.getDate() - 1); // bugün henüz çalışılmadıysa dünden say
  while (S.progress.daily[today(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export const answersOf = (examId) => S.progress.answers.filter((a) => a.x === examId);
export function subjectStats(examId) {
  const out = {};
  for (const a of answersOf(examId)) {
    const o = out[a.s] || (out[a.s] = { total: 0, ok: 0 });
    o.total++; if (a.ok) o.ok++;
  }
  return out;
}
export const wrongOf = (examId) => questionsOf(examId).filter((q) => S.progress.wrong[q.id]);
export const resultsOf = (examId) => S.progress.results.filter((r) => r.x === examId);

/* ---------------- Yedek ---------------- */
export function exportAll() {
  const settings = clone(S.settings);
  settings.ai.key = ''; // API anahtarı yedeğe yazılmaz
  delete settings.sync; // eşitleme anahtarı da
  return JSON.stringify({ app: 'pusula', v: 2, at: new Date().toISOString(), settings, progress: S.progress, exams: S.exams, questions: S.questions, notes: S.notes, cards: S.cards, facts: S.facts });
}

export async function importAll(text) {
  const d = JSON.parse(text);
  if (!d || d.app !== 'pusula' || !Array.isArray(d.exams)) throw new Error('Bu dosya bir Pusula yedeği değil.');
  const key = S.settings.ai.key, sync = S.settings.sync;
  S.settings = merge(defaultSettings(), d.settings);
  if (!S.settings.ai.key) S.settings.ai.key = key;
  S.settings.sync = sync; // yedek yüklemek bu cihazın eşitleme bağlantısını bozmaz
  S.progress = merge(defaultProgress(), d.progress);
  S.exams = d.exams.map(normalizeExam);
  S.questions = Array.isArray(d.questions) ? d.questions : [];
  S.notes = Array.isArray(d.notes) ? d.notes : [];
  S.cards = Array.isArray(d.cards) ? d.cards : [];
  S.facts = Array.isArray(d.facts) ? d.facts : [];
  if ((+d.settings?.contentV || 0) < 3) await recolorSubjects(); // eski yedeklerdeki mor tema renkleri
  S.settings.contentV = 3;
  if (!S.exams.some((e) => e.id === S.settings.activeExam)) S.settings.activeExam = S.exams[0]?.id || null;
  if (S.persistent) {
    await safe(db.transaction('rw', db.kv, db.exams, db.questions, db.notes, db.cards, db.facts, async () => {
      await Promise.all([db.exams.clear(), db.questions.clear(), db.notes.clear(), db.cards.clear(), db.facts.clear()]);
      await db.facts.bulkPut(clone(S.facts));
      await db.exams.bulkPut(clone(S.exams));
      await db.questions.bulkPut(clone(S.questions));
      await db.notes.bulkPut(clone(S.notes));
      await db.cards.bulkPut(clone(S.cards));
      await db.kv.put({ key: 'settings', value: clone(S.settings) });
      await db.kv.put({ key: 'progress', value: clone(S.progress) });
    }));
  }
}

/** Eşitleme: içeriği (sınav, soru, not, kart, bilgi) buluttaki hâliyle değiştirir; ilerleme ve ayarlara dokunmaz. */
export async function replaceContent(d) {
  S.exams = (d.exams || []).map(normalizeExam);
  S.questions = Array.isArray(d.questions) ? d.questions : [];
  S.notes = Array.isArray(d.notes) ? d.notes : [];
  S.cards = Array.isArray(d.cards) ? d.cards : [];
  S.facts = Array.isArray(d.facts) ? d.facts : [];
  if (!S.exams.some((e) => e.id === S.settings.activeExam)) { S.settings.activeExam = S.exams[0]?.id || null; saveSettings(); }
  if (S.persistent) {
    await safe(db.transaction('rw', db.exams, db.questions, db.notes, db.cards, db.facts, async () => {
      await Promise.all([db.exams.clear(), db.questions.clear(), db.notes.clear(), db.cards.clear(), db.facts.clear()]);
      await db.exams.bulkPut(clone(S.exams));
      await db.questions.bulkPut(clone(S.questions));
      await db.notes.bulkPut(clone(S.notes));
      await db.cards.bulkPut(clone(S.cards));
      await db.facts.bulkPut(clone(S.facts));
    }));
  }
}

export async function resetProgress() {
  S.progress = defaultProgress();
  S.chat = [];
  saveProgress(); saveChat();
}
