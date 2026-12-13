/* Pusula — yapay zekâ katmanı.
 * Arada sunucu yok: istekler cihazdan doğrudan seçilen sağlayıcıya gider.
 * API anahtarı yalnızca bu cihazda saklanır.
 */
import { buildPlan, isGYS } from './plan.js';
import { S, activeExam, subjectStats, normalizeExam, saveSettings, examTotal } from './db.js';

export const PROVIDERS = {
  gemini: {
    label: 'Google Gemini (ücretsiz katman)',
    defaultModel: 'gemini-flash-lite-latest',
    models: ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'],
    keyUrl: 'https://aistudio.google.com/apikey',
    hint: 'Google hesabınla AI Studio’ya gir → “Create API key”. Kredi kartı gerekmez; ücretsiz katmanda dakikalık ve günlük sınırlar vardır.'
  },
  claude: {
    label: 'Anthropic Claude (ücretli)',
    defaultModel: 'claude-opus-5-5',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    keyUrl: 'https://platform.claude.com/settings/keys',
    hint: 'Claude Console’dan bir API anahtarı oluştur. Kullanım ücretlidir; Haiku en ekonomik seçenektir.'
  }
};

/** Anahtardaki görünmez/akıllı karakterleri atar: yalnızca harf, rakam, ".", "_" ve "-" kalır. */
export const cleanKey = (k) => String(k || '').replace(/[^A-Za-z0-9._-]/g, '');
export const aiReady = () => !!S.settings.ai.key;
const cfg = () => {
  const ai = S.settings.ai;
  const p = PROVIDERS[ai.provider] ? ai.provider : 'gemini';
  return { provider: p, key: cleanKey(ai.key), model: ai.model || PROVIDERS[p].defaultModel };
};

export class AIError extends Error {
  constructor(message, status = 0, detail = '') { super(message); this.status = status; this.detail = detail; }
}

// Kısa Türkçe açıklama + sağlayıcının kendi hata metni (sorunu teşhis edebilmek için gizlenmez).
function errorText(status, msg) {
  const detail = msg ? ` — Sağlayıcının yanıtı: ${String(msg).slice(0, 300)}` : '';
  if (status === 400 && /api key|api_key/i.test(msg || '')) return 'API anahtarı geçersiz. Anahtarı AI Studio’dan yeniden kopyalayıp yapıştır.' + detail;
  if (status === 401 || status === 403) return 'API anahtarı geçersiz ya da bu işlem için yetkisiz.' + detail;
  if (status === 429) return 'Kullanım sınırına ulaşıldı ya da bu model ücretsiz katmanda kullanılamıyor.' + detail;
  if (status === 404) return 'Model bulunamadı.' + detail;
  if (status >= 500) return 'Sağlayıcı şu anda yanıt veremiyor, birazdan tekrar dene.' + detail;
  return `Hata (${status})` + (detail || '.');
}

async function http(url, init, signal, timeoutMs = 240000) {
  const timeout = AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined;
  const sig = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal || timeout);
  let res;
  try { res = await fetch(url, { ...init, signal: sig }); }
  catch (e) {
    if (signal?.aborted) throw new AIError('İşlem iptal edildi.');
    if (e?.name === 'TimeoutError') throw new AIError('Model zamanında yanıt vermedi.', 408, 'timeout');
    // Geçersiz karakterli başlık değeri fetch'te TypeError fırlatır; bunu ağ sorunuyla karıştırma.
    if (e instanceof TypeError && /header|value|character|ISO-8859/i.test(e.message || '')) throw new AIError('API anahtarında geçersiz bir karakter var. Anahtarı AI Studio’dan yeniden kopyalayıp yapıştır.', 0, e.message);
    throw new AIError('Sağlayıcıya ulaşılamadı. İnternet bağlantını, varsa VPN ya da içerik engelleyiciyi kontrol et. (' + (e?.message || e?.name || 'ağ hatası') + ')');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AIError(errorText(res.status, data?.error?.message), res.status, data?.error?.message || '');
  return data;
}

/* ---------------- Claude ---------------- */
function claudeHeaders(c, beta) {
  const h = {
    'content-type': 'application/json',
    'x-api-key': c.key,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true'
  };
  if (beta.length) h['anthropic-beta'] = beta.join(',');
  return h;
}

async function askClaude(c, { system, messages, web, effort, signal }) {
  const haiku = /haiku/.test(c.model);
  const msgs = messages.map((m) => {
    if (m.role === 'assistant') return { role: 'assistant', content: m.raw || m.text };
    const content = (m.images || []).map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: im.data } }));
    content.push({ type: 'text', text: m.text || 'Bu görseli incele.' });
    return { role: 'user', content };
  });
  const body = { model: c.model, max_tokens: 16000, system, messages: msgs, output_config: { effort } };
  const beta = [];
  // Güvenlik sınıflandırıcısı isteği reddederse sunucu tarafında başka modele düşülür.
  if (!haiku) { beta.push('server-side-fallback-2026-07-01'); body.fallbacks = 'default'; }
  if (web) body.tools = [{ type: haiku ? 'web_search_20250305' : 'web_search_20260209', name: 'web_search', max_uses: 6 }];

  const sources = [];
  let text = '', raw = null;
  for (let turn = 0; turn < 5; turn++) {
    const data = await http('https://api.anthropic.com/v1/messages', { method: 'POST', headers: claudeHeaders(c, beta), body: JSON.stringify(body) }, signal);
    if (data.stop_reason === 'refusal') throw new AIError('Model bu isteği yanıtlamayı reddetti. Farklı bir şekilde sormayı dene.');
    raw = data.content || [];
    for (const b of raw) {
      if (b.type === 'text') {
        text += b.text;
        (b.citations || []).forEach((ct) => ct.url && sources.push({ title: ct.title || ct.url, url: ct.url }));
      } else if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
        b.content.forEach((r) => r.url && sources.push({ title: r.title || r.url, url: r.url }));
      }
    }
    // Sunucu aracı uzun sürerse yanıt duraklatılır; aynı içerikle devam ettirilir.
    if (data.stop_reason !== 'pause_turn') {
      if (data.stop_reason === 'max_tokens') text += '\n\n*(Yanıt uzunluk sınırına ulaştı.)*';
      break;
    }
    body.messages = [...body.messages, { role: 'assistant', content: raw }];
  }
  return { text: text.trim(), raw, sources };
}

/* ---------------- Gemini ---------------- */
// Model adları sık değişir ve bazı modeller ücretsiz katmanda kapalıdır. Seçili model 404/429 verirse
// anahtarın kullanabildiği modeller listelenir, çalışan ilk "flash" model bulunur ve kaydedilir.
function rankGemini(names) {
  const score = (n) => {
    let s = 0;
    if (/flash/.test(n)) s += 100;
    if (/lite/.test(n)) s += 10; // hafif modeller ücretsiz katmanda hızlı ve kararlı yanıt veriyor
    if (/pro/.test(n)) s -= 60;
    if (/preview|exp|thinking|8b|omni|nano|banana|argon|carbon|hydrogen|\d{3,}$/.test(n)) s -= 40;
    if (/latest$/.test(n)) s += 5;
    return s;
  };
  return names.slice().sort((a, b) => score(b) - score(a));
}

async function geminiCall(c, model, body, signal, timeoutMs) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  return http(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.key }, body: JSON.stringify(body) }, signal, timeoutMs);
}

// Seçili model yanıt vermezse (404, kota, 5xx, zaman aşımı) anahtarın kullanabildiği modeller sırayla denenir;
// çalışan ilk model kaydedilir. Denenenler `tried` listesine yazılır.
async function geminiWithFallback(c, body, signal, { timeoutMs = 45000, tried = [] } = {}) {
  const t0 = Date.now();
  try { tried.push(c.model); const d = await geminiCall(c, c.model, body, signal, timeoutMs); d._model = c.model; d._ms = Date.now() - t0; return d; }
  catch (err) {
    if (signal?.aborted) throw err;
    const retry = err.status === 404 || err.status === 408 || err.status === 429 || err.status >= 500
      || (err.status === 400 && /model/i.test(err.detail || ''));
    if (!retry) throw err;
    let names;
    try { names = rankGemini(await listModels()).filter((n) => !tried.includes(n)).slice(0, 4); } catch (e) { throw err; }
    for (const n of names) {
      try {
        tried.push(n);
        const t1 = Date.now();
        const data = await geminiCall(c, n, body, signal, Math.min(timeoutMs, 25000));
        S.settings.ai.model = n; saveSettings();
        data._model = n; data._ms = Date.now() - t1;
        return data;
      } catch (e2) { if (signal?.aborted || e2.status === 401 || e2.status === 403) throw e2; }
    }
    err.message += ` (Denenen modeller: ${tried.join(', ')})`;
    throw err;
  }
}

async function askGemini(c, { system, messages, web, json, signal, timeoutMs }) {
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [...(m.images || []).map((im) => ({ inline_data: { mime_type: im.type, data: im.data } })), { text: m.text || 'Bu görseli incele.' }]
  }));
  const body = { systemInstruction: { parts: [{ text: system }] }, contents };
  if (web) body.tools = [{ google_search: {} }];
  else if (json) body.generationConfig = { responseMimeType: 'application/json' };
  const tried = [];
  const data = await geminiWithFallback(c, body, signal, { timeoutMs, tried });
  const cand = data.candidates?.[0];
  if (!cand) throw new AIError(data.promptFeedback?.blockReason ? 'İstek güvenlik filtresine takıldı.' : 'Boş yanıt alındı, tekrar dene.');
  const text = (cand.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  if (!text && cand.finishReason === 'SAFETY') throw new AIError('Yanıt güvenlik filtresine takıldı. Soruyu farklı ifade etmeyi dene.');
  if (!text && cand.finishReason === 'MAX_TOKENS') throw new AIError('Yanıt uzunluk sınırına takıldı, soruyu kısaltıp tekrar dene.');
  const sources = (cand.groundingMetadata?.groundingChunks || []).map((g) => g.web).filter((w) => w?.uri).map((w) => ({ title: w.title || w.uri, url: w.uri }));
  return { text, sources, model: data._model, ms: data._ms };
}

/** Tek giriş noktası. messages: [{ role, text, images?, raw? }] */
export async function ask({ system, messages, web = false, json = false, effort = 'medium', signal, timeoutMs }) {
  const c = cfg();
  if (!c.key) throw new AIError('Önce Asistan ayarlarından bir API anahtarı girmelisin.');
  const out = c.provider === 'claude'
    ? await askClaude(c, { system, messages, web, effort, signal })
    : await askGemini(c, { system, messages, web, json, signal, timeoutMs });
  if (!out.text) throw new AIError('Boş yanıt alındı, tekrar dene.');
  const seen = new Set();
  out.sources = (out.sources || []).filter((s) => !seen.has(s.url) && seen.add(s.url)).slice(0, 10);
  return out;
}

export async function listModels() {
  const c = cfg();
  if (!c.key) throw new AIError('Önce API anahtarını gir.');
  if (c.provider === 'claude') {
    const d = await http('https://api.anthropic.com/v1/models?limit=100', { headers: claudeHeaders(c, []) });
    return (d.data || []).map((m) => m.id);
  }
  const d = await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': c.key } });
  return (d.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini/.test(n) && !/embedding|image|tts|audio|live|computer|robotics/i.test(n));
}

/** Anahtarı ve modeli gerçek bir istekle dener. Başarılıysa kullanılan modeli döndürür. */
export async function testConnection() {
  const out = await ask({ system: 'Kısa yanıt ver.', messages: [{ role: 'user', text: 'Yalnızca "tamam" yaz.' }], effort: 'low', timeoutMs: 20000 });
  return { model: out.model || cfg().model, seconds: out.ms ? (out.ms / 1000).toFixed(1) : '', reply: out.text.slice(0, 40) };
}

/* ---------------- JSON yardımcıları ---------------- */
export function parseJSON(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch (e) { /* devam */ }
  const starts = [t.indexOf('{'), t.indexOf('[')].filter((i) => i >= 0);
  if (starts.length) {
    const s = Math.min(...starts);
    const e = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch (err) { /* devam */ } }
  }
  throw new AIError('Yapay zekâ yanıtı çözümlenemedi. Tekrar dene.');
}

const JSON_SYSTEM = [
  'Sen titiz bir sınav içeriği editörüsün.',
  'Yanıt olarak YALNIZCA istenen biçimde geçerli bir JSON nesnesi döndür; açıklama, markdown ya da kod bloğu ekleme.',
  'JSON içindeki metinlerde matematiksel ifadeleri LaTeX yerine düz metin ve Unicode ile yaz (x², √2, ½, π, ≤, ·).',
  'Bilmediğin bilgiyi uydurma.'
].join(' ');

const EXAM_SHAPE = '{"name":"sınavın tam adı","short":"kısa ad (en çok 12 karakter)","desc":"tek cümlelik özet","minutes":0,"penalty":0,"options":5,"subjects":[{"name":"ders adı","group":"bölüm/test adı (yoksa boş)","count":0,"topics":[{"name":"konu adı","count":0}]}],"info":"varsayımlar ve belirsizlikler hakkında kısa not"}';
const EXAM_RULES = [
  'Kurallar:',
  '- "minutes": toplam sınav süresi (dakika). "options": şık sayısı.',
  '- "penalty": kaç yanlışın bir doğruyu götürdüğü (ör. 4). Yanlışlar doğruyu götürmüyorsa 0.',
  '- "count": o dersten/konudan sınavda çıkan soru sayısı. Konu bazında sayı bilinmiyorsa konu için count alanını yazma.',
  '- Her ders için başlıca konuları listele (en çok 20 konu).',
  '- Sınav çoktan seçmeli değilse çalışma amaçlı çoktan seçmeli bir yapı öner ve bunu "info" alanında belirt.',
  '- Emin olmadığın sayıları "info" alanında açıkça belirt.'
].join('\n');

/** Seçenek B: bilinen bir sınavın kapsamını ve soru dağılımını web araması ile çıkarır. */
export async function researchExam(name, details, signal) {
  const prompt = `"${name}" sınavını web'de araştır. Önce resmî kaynaklara (ÖSYM, MEB, ilgili kurum ya da üniversite), sonra güvenilir eğitim sitelerine bak ve EN GÜNCEL sınav yapısını bul.${details ? `\nEk bilgi: ${details}` : ''}

Belirlemen gerekenler: toplam soru sayısı, süre, şık sayısı, yanlışların doğruyu götürüp götürmediği, hangi dersten/bölümden kaç soru çıktığı ve her dersin başlıca konuları (biliniyorsa konu başına yaklaşık soru sayısı).

Yanıtını SADECE şu JSON biçiminde ver:
${EXAM_SHAPE}

${EXAM_RULES}`;
  const out = await ask({ system: JSON_SYSTEM, messages: [{ role: 'user', text: prompt }], web: true, effort: 'medium', signal });
  const exam = normalizeExam({ ...parseJSON(out.text), source: 'ai', sources: out.sources });
  if (!exam.subjects.length) throw new AIError('Bu sınav için ders/soru dağılımı bulunamadı. Adı daha açık yazmayı ya da kapsamı kendin girmeyi dene.');
  return exam;
}

/** Seçenek A: kullanıcının verdiği kapsam / dağılım metnini yapıya çevirir (web araması yok). */
export async function parseScope(text, name, signal) {
  const prompt = `Aşağıda bir sınavın kapsamı, konuları ve/veya soru dağılımı hakkında kullanıcının verdiği metin var${name ? ` (sınav adı: "${name}")` : ''}. Bu metindeki bilgileri yapılandır; metinde olmayan sayıları uydurma (bilinmiyorsa 0 yaz).

Yanıtını SADECE şu JSON biçiminde ver:
${EXAM_SHAPE}

${EXAM_RULES}

METİN:
<<<
${text.slice(0, 60000)}
>>>`;
  const out = await ask({ system: JSON_SYSTEM, messages: [{ role: 'user', text: prompt }], json: true, effort: 'low', signal });
  const exam = normalizeExam({ ...parseJSON(out.text), source: 'user' });
  if (!exam.subjects.length) throw new AIError('Metinden ders/konu bilgisi çıkarılamadı.');
  return exam;
}

const DIFF = { kolay: 'kolay', orta: 'orta', zor: 'zor ve seçici', karisik: 'kolay, orta ve zor karışık' };

function matchTopic(name, topics) {
  if (!topics.length) return String(name || '').trim();
  const n = String(name || '').toLocaleLowerCase('tr').trim();
  return topics.find((t) => t.toLocaleLowerCase('tr') === n)
    || topics.find((t) => n && (t.toLocaleLowerCase('tr').includes(n) || n.includes(t.toLocaleLowerCase('tr'))))
    || (name ? String(name).trim() : topics[0]);
}

/** Bir ders/konu için özgün sorular üretir. Dönen sorular henüz bankaya eklenmemiştir. */
export async function generateQuestions({ exam, subject, topics = [], count = 10, difficulty = 'karisik', notesText = '', samples = [], signal }) {
  const topicList = topics.length ? topics : (subject.topics || []).map((t) => t.name);
  const prompt = `"${exam.name}" sınavına hazırlanan adaylar için "${subject.name}" dersinden ${count} adet ÖZGÜN çoktan seçmeli soru yaz.

${topicList.length ? `Konular: ${topicList.join('; ')}\nSoruları bu konulara dengeli dağıt ve her sorunun "topic" alanına bu listeden birini aynen yaz.` : 'Sorular dersin temel konularını kapsasın; "topic" alanına konunun adını yaz.'}
Zorluk: ${DIFF[difficulty] || DIFF.karisik}.
- Her soruda tam ${exam.options} şık olsun ve yalnızca bir doğru cevap bulunsun; çeldiriciler makul olsun.
- Doğru cevabın yeri sorular arasında rastgele dağılsın.
- Sınavın gerçek soru tarzına, diline ve düzeyine uy (sınav yabancı dil sınavıysa sorular o dilde olsun); ancak yayımlanmış soruları KOPYALAMA, yeni sorular yaz.
- Şekil ya da görsel gerektiren soru yazma.
- Her soru için kısa, öğretici bir Türkçe çözüm yaz. Şık metinlerinin başına "A)" gibi harf koyma.
${notesText ? `\nSorular şu ders notlarının içeriğine dayansın:\n<<<\n${notesText.slice(0, 24000)}\n>>>` : ''}
${samples.length ? `\nTarz ve düzey için örnek sorular (bunları kopyalama):\n${samples.slice(0, 3).map((q, i) => `${i + 1}) ${q.q}\n${q.o.map((o, k) => `   ${'ABCDEF'[k]}) ${o}`).join('\n')}`).join('\n')}` : ''}

SADECE şu JSON'u döndür ("a" doğru şıkkın 0'dan başlayan sırası):
{"questions":[{"topic":"","q":"soru metni","o":["şık","şık"],"a":0,"e":"çözüm"}]}`;
  const out = await ask({ system: JSON_SYSTEM, messages: [{ role: 'user', text: prompt }], json: true, effort: 'medium', signal });
  const data = parseJSON(out.text);
  const list = Array.isArray(data) ? data : (data.questions || []);
  return list.map((q) => ({ s: subject.id, t: matchTopic(q.topic || q.t, topicList), q: q.q, o: q.o, a: q.a, e: q.e, origin: 'ai' }));
}

function chunkText(text, size = 11000) {
  const chunks = [];
  let rest = text.trim();
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n\n', size);
    if (cut < size * 0.5) cut = rest.lastIndexOf('\n', size);
    if (cut < size * 0.5) cut = size;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Kullanıcının verdiği çıkmış soru / deneme metnini yapılandırılmış sorulara çevirir. */
export async function parsePastQuestions({ exam, text, year = '', subjectId = '', signal, onProgress }) {
  const subjects = exam.subjects.map((s) => `- id "${s.id}": ${s.name}${s.topics.length ? ` (konular: ${s.topics.map((t) => t.name).join('; ')})` : ''}`).join('\n');
  const chunks = chunkText(text);
  const all = [];
  for (let i = 0; i < chunks.length; i++) {
    if (onProgress) onProgress(i, chunks.length);
    const prompt = `Aşağıdaki metin, kullanıcının kendi çalışması için sağladığı "${exam.name}" sınavına ait soruları (çıkmış sorular / deneme soruları) içeriyor. Soruları yapılandır.

- Her soruyu eksiksiz aktar: öncül/paragraf varsa soru metnine dahil et, şıkları harfleri olmadan yaz.
- Metinde cevap anahtarı varsa ONU kullan. Yoksa soruyu kendin çöz ve doğru cevabı belirle.
- Her soruya kısa bir Türkçe çözüm yaz.
- Şekil/görsel olmadan çözülemeyen ya da metni eksik olan soruları atla.
- Her soruyu aşağıdaki derslerden birine ("subject" = ders id'si) ve mümkünse o dersin konularından birine ("topic") ata.${subjectId ? ` Kullanıcı bu soruların "${subjectId}" dersine ait olduğunu belirtti.` : ''}

Dersler:
${subjects}

SADECE şu JSON'u döndür ("a" doğru şıkkın 0'dan başlayan sırası):
{"questions":[{"subject":"","topic":"","q":"","o":["",""],"a":0,"e":""}]}

METİN (${i + 1}/${chunks.length}):
<<<
${chunks[i]}
>>>`;
    const out = await ask({ system: JSON_SYSTEM, messages: [{ role: 'user', text: prompt }], json: true, effort: 'medium', signal });
    const data = parseJSON(out.text);
    const list = Array.isArray(data) ? data : (data.questions || []);
    for (const q of list) {
      const sid = exam.subjects.some((s) => s.id === q.subject) ? q.subject : (subjectId || exam.subjects[0]?.id || '');
      const sub = exam.subjects.find((s) => s.id === sid);
      all.push({ s: sid, t: matchTopic(q.topic, (sub?.topics || []).map((t) => t.name)), q: q.q, o: q.o, a: q.a, e: q.e, origin: 'import', year });
    }
  }
  return all;
}

/** Fotoğraf / taranmış sayfa → metin */
export async function transcribe(images, signal) {
  const out = await ask({
    system: 'Sen titiz bir metin dökümcüsüsün. Görsellerdeki metni eksiksiz ve aynen yazıya dökersin; yorum, özet ya da açıklama eklemezsin.',
    messages: [{ role: 'user', images, text: 'Bu görsel(ler)deki tüm metni sırasıyla yazıya dök. Türkçe karakterlere, soru numaralarına ve şık harflerine dikkat et. Matematik ifadelerini düz metin/Unicode ile yaz. Yalnızca metni döndür.' }],
    effort: 'low', signal
  });
  return out.text;
}

export async function summarizeNote(note, exam, signal) {
  const out = await ask({
    system: 'Sen sınava hazırlanan öğrencilere yardım eden deneyimli bir öğretmensin. Türkçe, açık ve öz yazarsın.',
    messages: [{ role: 'user', text: `"${exam.name}" sınavına hazırlanıyorum. Aşağıdaki ders notunu sınav odaklı özetle: başlıklar ve madde işaretleri kullan, sınavda en çok sorulan noktaları ve sık yapılan hataları vurgula, sonunda 5 maddelik "Unutma!" listesi ver.\n\nNOT: ${note.title}\n<<<\n${note.text.slice(0, 40000)}\n>>>` }],
    effort: 'low', signal
  });
  return out.text;
}

export async function noteToCards(note, count, signal) {
  const out = await ask({
    system: JSON_SYSTEM,
    messages: [{ role: 'user', text: `Aşağıdaki ders notundan ezber ve tekrar için ${count} adet bilgi kartı çıkar. Ön yüz kısa bir soru/kavram, arka yüz kısa ve net cevap olsun.\n\nSADECE şu JSON'u döndür: {"cards":[{"f":"ön yüz","b":"arka yüz"}]}\n\nNOT: ${note.title}\n<<<\n${note.text.slice(0, 30000)}\n>>>` }],
    json: true, effort: 'low', signal
  });
  const data = parseJSON(out.text);
  return (Array.isArray(data) ? data : (data.cards || [])).map((c) => ({ f: c.f, b: c.b, s: note.s || '' }));
}

/* ---------------- Sohbet ---------------- */
export function tutorSystem() {
  const exam = activeExam();
  const coach = exam ? coachContext(exam) : [];
  const stats = exam ? subjectStats(exam.id) : {};
  const weak = (exam?.subjects || [])
    .filter((s) => stats[s.id] && stats[s.id].total >= 3)
    .sort((a, b) => stats[a.id].ok / stats[a.id].total - stats[b.id].ok / stats[b.id].total)
    .slice(0, 2).map((s) => s.name);
  const name = S.settings.profile.name;
  return [
    'Sen Pusula adlı ücretsiz sınav hazırlık uygulamasında öğrencilere yardım eden sabırlı ve cesaretlendirici bir öğretmensin.',
    'Her zaman Türkçe yanıt ver (öğrenci başka bir dilde çalışıyorsa o dildeki örnekleri koru).',
    'Soruları adım adım çöz, her adımın nedenini kısaca açıkla ve sonunda doğru cevabı açıkça belirt (ör. “Cevap: C”).',
    'Fotoğraflı bir soru gelirse önce soruyu kısaca yeniden yaz, sonra çöz. Görsel okunamıyorsa bunu söyle ve daha net bir fotoğraf iste.',
    'Matematiksel ifadeleri LaTeX ile yazabilirsin: satır içi için $...$, ayrı satır için $$...$$ kullan.',
    'Kısa ve öz ol; konu anlatırken önemli noktaları madde madde ver. Uygunsa sonunda öğrencinin kendini sınaması için benzer bir soru öner.',
    'Bilmediğin veya emin olmadığın bilgileri uydurma; emin değilsen belirt.',
    exam ? `Öğrencinin hazırlandığı sınav: ${exam.name}.` : '',
    name ? `Öğrencinin adı: ${name}.` : '',
    weak.length && !coach.length ? `Uygulamadaki verilere göre zorlandığı dersler: ${weak.join(', ')}.` : '',
    ...coach
  ].filter(Boolean).join('\n');
}

/** Koç bağlamı: plan motorunun bugünkü görüşü. Asistan çalışma planı isteyince buna göre konuşur. */
function coachContext(exam) {
  try {
    const p = buildPlan(exam);
    const gys = isGYS(exam);
    const name = (r) => (r.all || !r.t ? r.s.name : `${r.s.name} · ${r.t}`);
    const weakest = p.map.filter((r) => r.pool && r.st !== 'tamam').sort((a, b) => b.gain - a.gain).slice(0, 5);
    return [
      p.D != null && p.D >= 0 ? `Sınava ${p.D} gün kaldı (${exam.date}); şu an "${p.phase.label}" dönemindeyiz.` : 'Sınav tarihi girilmemiş.',
      `Sınav: ${examTotal(exam)} soru, ${exam.minutes} dakika, ${exam.options} şık, ${exam.penalty ? `${exam.penalty} yanlış 1 doğruyu götürür` : 'yanlışlar doğruyu götürmez'}.`,
      p.target ? `Hedef puan ${p.target}/100${p.estimate != null ? `; uygulamanın tahmini şu anki puanı ${p.estimate}` : ''}.` : '',
      weakest.length ? `En çok puan getirecek (zayıf ya da çalışılmamış) konular, öncelik sırasıyla: ${weakest.map((r) => `${name(r)} (sınavda ≈${Math.max(1, Math.round(r.weight))} soru, ${r.n ? `başarı %${r.acc}` : 'hiç çalışılmadı'})`).join('; ')}.` : '',
      p.tasks.length ? `Uygulamanın bugünkü planı: ${p.tasks.map((t) => `${t.title}${t.done ? ' (yapıldı)' : ''}`).join('; ')}.` : '',
      'Çalışma planı istenirse bu verilere dayan: süreyi en çok puan getirecek konulara ve uygulamadaki bugünkü plana göre dağıt, mola ver, sonunda kısa bir tekrar öner.',
      gys ? 'Bu bir görevde yükselme (GYS) sınavı: sorular mevzuattan gelir. Yanıtlarında ilgili kanun/yönetmeliğin madde numarasını belirt; süre, sayı, oran ve cezaları özellikle vurgula. Mevzuatın güncel metninden emin değilsen bunu açıkça söyle ve resmî metinden (mevzuat.gov.tr) kontrol etmesini öner; asla madde numarası ya da süre uydurma.' : ''
    ];
  } catch (e) { return []; }
}

export const chat = (history, signal) => ask({ system: tutorSystem(), messages: history, effort: 'low', signal });
