/* Pusula — cihazlar arası eşitleme (GitHub Gist).
 * Veriler kullanıcının kendi GitHub hesabındaki GİZLİ bir Gist'te tutulur; arada başka sunucu yoktur.
 *  - pusula-ilerleme.json : ilerleme + ayarlar + içerik özeti (sık değişir, küçük)
 *  - pusula-icerik.json   : sınavlar, sorular, notlar, kartlar, önemli bilgiler (seyrek değişir, büyük)
 * İlerleme iki cihaz arasında BİRLEŞTİRİLİR (hiçbir cevap kaybolmaz); ayarlar ve içerik için en son değişen cihaz geçerlidir.
 * API anahtarı (AI) ve GitHub anahtarı hiçbir zaman buluta yazılmaz.
 */
import { S, saveSettings, saveProgress, replaceContent, defaultProgress } from './db.js';

const API = 'https://api.github.com';
const DESC = 'Pusula eşitleme (otomatik oluşturuldu; silme)';
const F_PROG = 'pusula-ilerleme.json';
const F_CONT = 'pusula-icerik.json';
const cfg = () => S.settings.sync;

/* ---------- yardımcılar ---------- */
function hash(str) { // FNV-1a 32 bit — değişiklik tespiti için yeterli
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + str.length.toString(36);
}
const contentOf = () => ({ exams: S.exams, questions: S.questions, notes: S.notes, cards: S.cards, facts: S.facts });
function publicSettings(st = S.settings) {
  const { sync, ai, ...rest } = st;
  return { ...rest, ai: { provider: ai?.provider, model: ai?.model } };
}
const contentHash = () => hash(JSON.stringify(contentOf()));
const settingsHash = () => hash(JSON.stringify(publicSettings()));
const progressHash = () => hash(JSON.stringify(S.progress));

export class SyncError extends Error {}

async function gh(path, { method = 'GET', body, etag } = {}) {
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg().token}` };
  if (body) headers['Content-Type'] = 'application/json';
  if (etag) headers['If-None-Match'] = etag;
  let res;
  try { res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); }
  catch (e) { throw new SyncError('İnternete bağlanılamadı.'); }
  if (res.status === 304) return { notModified: true };
  if (res.status === 401) throw new SyncError('GitHub anahtarı geçersiz ya da süresi dolmuş. Ayarlar’dan yeni anahtar gir.');
  if (res.status === 403 || res.status === 404) {
    const t = await res.text().catch(() => '');
    throw new SyncError(/rate limit/i.test(t) ? 'GitHub istek sınırı doldu; biraz sonra yeniden denenecek.' : 'Anahtarın Gist izni yok. Anahtarı oluştururken “gist” kutusunu işaretle.');
  }
  if (!res.ok) throw new SyncError(`GitHub yanıtı: ${res.status}`);
  return { data: await res.json(), etag: res.headers.get('ETag') };
}
async function readFile(gist, name) {
  const f = gist.files?.[name];
  if (!f) return null;
  let text = f.content;
  if (f.truncated || text == null) {
    const r = await fetch(f.raw_url, { cache: 'no-store' }).catch(() => null);
    if (!r || !r.ok) throw new SyncError('Buluttaki dosya indirilemedi.');
    text = await r.text();
  }
  try { return JSON.parse(text); } catch (e) { return null; }
}

/* ---------- ilerleme birleştirme ---------- */
export function mergeProgress(a, b) {
  if (!b) return a;
  const out = { ...defaultProgress(), ...a };
  // Cevaplar: iki tarafın birleşimi (aynı soru + aynı an bir kez)
  const ans = new Map();
  for (const x of [...(a.answers || []), ...(b.answers || [])]) ans.set(x.id + '|' + x.t, x);
  out.answers = [...ans.values()].sort((p, q) => p.t - q.t).slice(-8000);
  // Yanlışlar: cevap geçmişi olan sorular için yeniden hesaplanır; geçmişi kısalmış olanlar için büyük değer
  const wrong = {};
  for (const [id, n] of [...Object.entries(b.wrong || {}), ...Object.entries(a.wrong || {})]) wrong[id] = Math.max(wrong[id] || 0, n);
  const seen = new Set();
  for (const x of out.answers) {
    if (!seen.has(x.id)) { seen.add(x.id); delete wrong[x.id]; }
    if (x.ok) delete wrong[x.id]; else wrong[x.id] = (wrong[x.id] || 0) + 1;
  }
  out.wrong = wrong;
  // Günlük sayılar: iki taraf ve birleşik cevaplardan hesaplananın en büyüğü
  const daily = { ...(b.daily || {}) };
  for (const [d, n] of Object.entries(a.daily || {})) daily[d] = Math.max(daily[d] || 0, n);
  const calc = {};
  for (const x of out.answers) { const t = new Date(x.t); const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; calc[k] = (calc[k] || 0) + 1; }
  for (const [d, n] of Object.entries(calc)) daily[d] = Math.max(daily[d] || 0, n);
  out.daily = daily;
  // Denemeler
  const res = new Map();
  for (const r of [...(a.results || []), ...(b.results || [])]) res.set(r.x + '|' + r.t, r);
  out.results = [...res.values()].sort((p, q) => p.t - q.t).slice(-300);
  // Kartlar (FSRS): daha çok tekrar edilmiş / daha yeni tekrar edilmiş durum
  const fsrs = { ...(b.fsrs || {}) };
  for (const [id, st] of Object.entries(a.fsrs || {})) {
    const o = fsrs[id];
    if (!o || (st.reps || 0) > (o.reps || 0) || ((st.reps || 0) === (o.reps || 0) && new Date(st.last_review || 0) >= new Date(o.last_review || 0))) fsrs[id] = st;
  }
  out.fsrs = fsrs;
  const na = a.newCards || { d: '', n: {} }, nb = b.newCards || { d: '', n: {} };
  if (na.d === nb.d) { const n = { ...nb.n }; for (const [k, v] of Object.entries(na.n || {})) n[k] = Math.max(n[k] || 0, v); out.newCards = { d: na.d, n }; }
  else out.newCards = na.d > nb.d ? na : nb;
  out.pomodoro = { sessions: Math.max(a.pomodoro?.sessions || 0, b.pomodoro?.sessions || 0), minutes: Math.max(a.pomodoro?.minutes || 0, b.pomodoro?.minutes || 0) };
  const est = {};
  for (const src of [b.est || {}, a.est || {}]) for (const [x, h] of Object.entries(src)) est[x] = { ...(est[x] || {}), ...h };
  out.est = est;
  out.plan = a.plan || b.plan || {};
  return out;
}

/* ---------- Gist ---------- */
async function findGist() {
  if (cfg().gistId) {
    try { return (await gh(`/gists/${cfg().gistId}`)).data; } catch (e) { if (!(e instanceof SyncError) || !/izni yok/.test(e.message)) throw e; }
  }
  for (let page = 1; page <= 5; page++) {
    const { data } = await gh(`/gists?per_page=100&page=${page}`);
    const g = data.find((x) => x.description === DESC && x.files?.[F_PROG]);
    if (g) return (await gh(`/gists/${g.id}`)).data;
    if (data.length < 100) break;
  }
  return null;
}
async function createGist(prog, cont) {
  const { data } = await gh('/gists', { method: 'POST', body: { description: DESC, public: false, files: { [F_PROG]: { content: JSON.stringify(prog) }, [F_CONT]: { content: JSON.stringify(cont) } } } });
  return data;
}

/* ---------- eşitleme ---------- */
const BUSY = /^#\/(dersler\/[^/]+\/|deneme\/basla|yanlislar\/coz|kartlar\/[^/]+)/;
let running = null, lastPull = 0, etag = '';
let pushedProgressHash = '';

function stampLocal() {
  const c = cfg(), now = Date.now();
  const ch = contentHash(), sh = settingsHash();
  if (ch !== c.contentHash) { c.contentHash = ch; c.contentAt = now; }
  if (sh !== c.settingsHash) { c.settingsHash = sh; c.settingsAt = now; }
}
function progressFile() {
  const c = cfg();
  return { app: 'pusula-sync', v: 1, at: Date.now(), settings: publicSettings(), settingsAt: c.settingsAt, content: { at: c.contentAt, hash: c.contentHash }, progress: S.progress };
}

/** Bir eşitleme turu. Dönüş: { pulled: yerelde değişiklik oldu mu, pushed } */
export function syncNow(opts = {}) {
  if (!cfg().token) return Promise.resolve({ pulled: false, pushed: false });
  if (running) return running;
  running = (async () => {
    try { return await doSync(opts); }
    finally { running = null; }
  })();
  return running;
}

async function doSync({ first = false, prefer = '' } = {}) {
  const c = cfg();
  stampLocal();
  let gist = null, remote = null, pulled = false;
  if (c.gistId && !first) {
    try {
      const r = await gh(`/gists/${c.gistId}`, { etag });
      if (!r.notModified) { gist = r.data; etag = r.etag || ''; }
    } catch (e) { if (/izni yok/.test(e.message)) { c.gistId = ''; etag = ''; } else throw e; }
  }
  if (!c.gistId) {
    gist = await findGist();
    if (gist) { c.gistId = gist.id; etag = ''; }
  }
  if (gist) remote = await readFile(gist, F_PROG);
  lastPull = Date.now();

  if (remote) {
    // İlerleme: birleştir
    const before = progressHash();
    const merged = mergeProgress(S.progress, remote.progress);
    if (hash(JSON.stringify(merged)) !== before) { S.progress = merged; saveProgress(); pulled = true; }
    // Ayarlar: en son değişen geçerli
    if ((remote.settingsAt || 0) > (c.settingsAt || 0) && remote.settings) {
      const { ai, ...rest } = remote.settings;
      S.settings = { ...S.settings, ...rest, ai: { ...S.settings.ai, provider: ai?.provider || S.settings.ai.provider, model: ai?.model ?? S.settings.ai.model }, sync: c };
      c.settingsAt = remote.settingsAt; c.settingsHash = settingsHash();
      pulled = true;
    }
    // İçerik: en son değişen geçerli (ilk bağlanmada kullanıcının seçimi)
    const rc = remote.content || {};
    const takeRemote = prefer ? prefer === 'remote' : (rc.at || 0) > (c.contentAt || 0);
    if (rc.hash && rc.hash !== c.contentHash && takeRemote) {
      if (!BUSY.test(location.hash)) {
        const cont = await readFile(gist, F_CONT);
        if (cont && Array.isArray(cont.exams)) {
          await replaceContent(cont);
          c.contentHash = contentHash(); c.contentAt = rc.at || Date.now();
          pulled = true;
        }
      }
    } else if (prefer === 'local') c.contentAt = Date.now();
  }

  // Gönder
  let pushed = false;
  const files = {};
  const prog = progressFile();
  const ph = hash(JSON.stringify([prog.progress, prog.settings, prog.settingsAt, prog.content]));
  const remoteContentAt = remote?.content?.at || 0;
  const needContent = !remote || (c.contentAt > remoteContentAt && c.contentHash !== remote?.content?.hash);
  if (!remote || ph !== pushedProgressHash || needContent || pulled) files[F_PROG] = { content: JSON.stringify(prog) };
  if (needContent) files[F_CONT] = { content: JSON.stringify({ app: 'pusula-sync-content', v: 1, at: c.contentAt, hash: c.contentHash, ...contentOf() }) };
  if (Object.keys(files).length) {
    if (!c.gistId) { const g = await createGist(prog, JSON.parse(files[F_CONT]?.content || JSON.stringify({ app: 'pusula-sync-content', v: 1, at: c.contentAt, hash: c.contentHash, ...contentOf() }))); c.gistId = g.id; }
    else await gh(`/gists/${c.gistId}`, { method: 'PATCH', body: { files } });
    pushedProgressHash = ph; etag = ''; pushed = true;
  }
  c.lastSync = Date.now(); c.error = '';
  saveSettings();
  return { pulled, pushed };
}

/** Bulutta veri var mı ve içerik bu cihazdakinden farklı mı? (ilk bağlanmada sormak için) */
export async function inspectRemote() {
  const g = await findGist();
  if (!g) return { exists: false };
  const r = await readFile(g, F_PROG);
  stampLocal();
  return { exists: true, gistId: g.id, differs: !!r?.content?.hash && r.content.hash !== cfg().contentHash, at: r?.at || 0 };
}

export async function checkToken(token) {
  const old = cfg().token; cfg().token = token;
  try { const { data } = await gh('/user'); return data.login; }
  finally { cfg().token = old; }
}

/* ---------- otomatik çalışma ---------- */
let started = false;
export function startAutoSync(onPulled) {
  if (started) return; started = true;
  const run = async (why) => {
    if (!cfg().token) return;
    try {
      const r = await syncNow();
      if (r.pulled && onPulled) onPulled(why);
    } catch (e) { cfg().error = e.message; }
  };
  run('açılış');
  // İlerleme değiştiyse 20 sn içinde gönder; değişiklik yoksa 2 dakikada bir diğer cihazı kontrol et (içerik/ayar değişikliği de bu turda gider)
  let seen = progressHash();
  setInterval(() => {
    if (document.hidden || !cfg().token || running) return;
    const now = progressHash();
    if (now !== seen || Date.now() - lastPull > 120000) { seen = now; run('periyodik'); }
  }, 20000);
  document.addEventListener('visibilitychange', () => { run(document.hidden ? 'arka plan' : 'öne gelme'); });
  window.addEventListener('online', () => run('çevrimiçi'));
}
