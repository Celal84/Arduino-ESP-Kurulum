/* Pusula — çalışma planı motoru.
 * Sınava kalan güne, sınavın soru dağılımına ve şimdiye kadarki ilerlemeye bakarak
 * bugünün görevlerini ve haftalık hedefleri çıkarır. Her şey cihazdaki veriden hesaplanır.
 */
import { S, today, questionsOf, topicsOf, answersOf, wrongOf, factsOf, resultsOf, saveProgress, examTotal } from './db.js';
import { cardsDue } from '../pages/cards.js';

const DAY = 86400000;
const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
/** Haftanın başı: pazartesi 00:00 */
export function weekStart(d = new Date()) { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

/** Sınava kalan gün (bugün = 0). Tarih girilmemişse null. */
export function daysLeft(exam) {
  if (!exam?.date) return null;
  const [y, m, d] = exam.date.split('-').map(Number);
  return Math.round((new Date(y, m - 1, d) - startOfDay()) / DAY);
}

/** Görevde yükselme / unvan değişikliği sınavı mı? (mevzuat ağırlıklı, barajlı, çoğunlukla yanlışın doğruyu götürmediği sınav) */
export const isGYS = (exam) => /(^|[^a-zçğıöşü])gys([^a-zçğıöşü]|$)|görevde yükselme|unvan değişikliği/.test(`${exam?.name} ${exam?.short} ${exam?.desc}`.toLocaleLowerCase('tr'));
/** Hedef puan (100 üzerinden). GYS'de girilmemişse 70 varsayılır: baraj kurumlara göre 60–70, sıralama için üstü gerekir. */
export const targetOf = (exam) => exam?.target || (isGYS(exam) ? 70 : 0);
/** Deneme / tahmin puanı: net'in 100'lük karşılığı */
export const scoreOf = (net, total) => (total ? Math.max(0, Math.round((net / total) * 100)) : 0);

// GYS için döneme göre koç tavsiyesi (mevzuat ezberi: madde, süre, sayı, ceza)
function gysTip(id, exam) {
  const blank = exam.penalty ? '' : ' Yanlış doğruyu götürmüyor: hiçbir soruyu boş bırakma.';
  return {
    konu: 'Mevzuatı kanun kanun bitir: her gün yeni bir konu çalış, o konunun süre, sayı ve ceza maddelerini aynı gün tekrar et.',
    pekis: 'Açık konuları kapat. Mevzuat çabuk unutulur: tekrar zamanı gelen konuları ve önemli bilgileri her gün çevir, haftada bir deneme çöz.',
    deneme: `Ağırlık tam denemelerde. Her denemeden sonra yanlış yaptığın maddeleri kanundan yeniden oku.${blank}`,
    son: 'Yeni konu açma. Önemli bilgileri (süre, sayı, ceza), yanlışlarını ve kartlarını tekrar et; iki üç tam deneme çöz.',
    gun: `Yeni bir şey çalışma. Önemli bilgilere kısaca göz at.${blank} Başarılar!`
  }[id];
}

/** Kalan güne göre çalışma dönemi; mocks = haftalık deneme hedefi */
export function phaseFor(exam) {
  const p = phaseOf(daysLeft(exam));
  return isGYS(exam) && gysTip(p.id, exam) ? { ...p, tip: gysTip(p.id, exam) } : p;
}
export function phaseOf(D) {
  if (D == null || D < 0) return { id: 'serbest', label: 'Düzenli çalışma', mocks: 1, tip: 'Sınav tarihini girersen plan kalan güne göre sıkılaşır.' };
  if (D === 0) return { id: 'gun', label: 'Sınav günü', mocks: 0, tip: 'Yeni konu çalışma. Önemli bilgilere kısaca göz at, sakin kal. Başarılar!' };
  if (D <= 7) return { id: 'son', label: 'Son tekrar haftası', mocks: 3, tip: 'Yeni konu açma: yanlışlarını, önemli bilgileri ve kartlarını tekrar et, deneme çöz.' };
  if (D <= 21) return { id: 'deneme', label: 'Deneme dönemi', mocks: 2, tip: 'Ağırlık denemelerde: her denemeden sonra yanlışlarını ve zayıf konularını kapat.' };
  if (D <= 56) return { id: 'pekis', label: 'Pekiştirme dönemi', mocks: 1, tip: 'Açık kalan konuları bitir, zayıf konuları güçlendir, haftada bir deneme çöz.' };
  return { id: 'konu', label: 'Konu öğrenme dönemi', mocks: 1, tip: 'Önce kapsamı tamamla: her gün yeni konu, düzenli tekrar ve haftada bir deneme.' };
}

export const TOPIC_STATES = {
  yeni: { label: 'Başlanmadı', badge: 'badge-ghost' },
  devam: { label: 'Devam ediyor', badge: 'badge-info badge-soft' },
  zayif: { label: 'Zayıf', badge: 'badge-error badge-soft' },
  tamam: { label: 'Tamam', badge: 'badge-success badge-soft' },
  tekrar: { label: 'Tekrar zamanı', badge: 'badge-accent badge-soft' },
  bos: { label: 'Soru yok', badge: 'badge-warning badge-soft' }
};
/** Bir konu "çalışıldı" sayılmak için en az kaç soru çözülmeli */
/** Konunun "tamam" sayılması için çözülmesi gereken farklı soru: ayardaki en az sayı ya da sınavdaki soru sayısının iki katı (8 soruluk kanun → 16) */
export const needOf = (row) => row.need ?? Math.min(row.pool, Math.max(S.settings.plan.need || 5, Math.round(row.weight * 2)));
/** Yüksek hedefte (85+) bir konunun bitmesi için soru bankasının en az %80'i görülmeli: madde kapsamı için */
const HIGH = 85;
/** Bir günde bir konu için yeterli çalışma: bir oturum */
export const doseOf = (row) => Math.min(row.pool, S.settings.plan.setSize || 10);
/** Konunun adı: tek konulu derste yalnızca ders adı */
export const rowTitle = (r) => (r.all || !r.t ? r.s.name : `${r.s.name} · ${r.t}`);
/** Konuyu çalışma bağlantısı */
export const rowHref = (r) => `#/dersler/${encodeURIComponent(r.s.id)}/${r.all || !r.t ? 'tumu' : encodeURIComponent(r.t)}`;
const dowOf = (d = new Date()) => (d.getDay() + 6) % 7; // pazartesi = 0

/**
 * Sınavın bütün konuları ve durumları. Konusu tanımlanmamış ders tek satır sayılır (t = '').
 * Satır: { s: ders, t: konu, key, weight (sınavdaki yaklaşık soru), pool, n, acc, today, week, last, st }
 */
export function topicMap(exam) {
  const qs = questionsOf(exam.id);
  const byId = new Map(qs.map((q) => [q.id, q]));
  const t0 = startOfDay().getTime(), w0 = weekStart().getTime();
  const rows = [], idx = new Map();
  for (const s of exam.subjects) {
    const names = topicsOf(exam, s.id);
    const list = names.length ? names : [''];
    const declared = Object.fromEntries((s.topics || []).filter((t) => t.count > 0).map((t) => [t.name, t.count]));
    const declaredSum = Object.values(declared).reduce((a, b) => a + b, 0);
    const rest = list.filter((t) => !declared[t]).length;
    const share = rest ? Math.max(0, s.count - declaredSum) / rest : 0;
    for (const t of list) {
      const row = {
        s, t, key: s.id + '|' + t, weight: Math.max(0.3, declared[t] || share),
        // Tek konulu derste (ör. her kanunun tek "Genel" konusu olduğu GYS) satır dersin bütün sorularını kapsar
        all: list.length === 1,
        pool: qs.filter((q) => q.s === s.id && (list.length === 1 || q.t === t)).length,
        seen: new Set(), recent: [], n: 0, today: 0, week: 0, last: 0
      };
      rows.push(row); idx.set(row.key, row);
      if (row.all) idx.set(s.id + '|*', row);
    }
  }
  for (const a of answersOf(exam.id)) {
    const q = byId.get(a.id);
    if (!q) continue;
    const row = idx.get(q.s + '|*') || idx.get(q.s + '|' + q.t);
    if (!row) continue;
    row.n++; row.seen.add(a.id); row.recent.push(a.ok ? 1 : 0);
    if (a.t >= t0) row.today++;
    if (a.t >= w0) row.week++;
    if (a.t > row.last) row.last = a.t;
  }
  const D = daysLeft(exam);
  // Bir konu bu kadar gün açılmadıysa tekrar zamanı gelmiştir (sınava üç haftadan az kaldıysa daha sık)
  const reviewAfter = (D != null && D >= 0 && D <= 21 ? 7 : 14) * DAY;
  const weakBelow = Math.max(S.settings.plan.acc || 65, targetOf(exam));
  const guess = 1 / (exam.options || 5);                 // hiç çalışılmamış konuda rastgele işaretleme
  const target = targetOf(exam);
  for (const r of rows) {
    r.need = Math.min(r.pool, Math.max(S.settings.plan.need || 5, Math.round(r.weight * 2), target >= HIGH ? Math.ceil(r.pool * 0.8) : 0));
    const rec = r.recent.slice(-10);
    r.acc = rec.length ? Math.round((rec.reduce((a, b) => a + b, 0) / rec.length) * 100) : 0;
    r.st = !r.pool ? 'bos' : !r.n ? 'yeni'
      : (r.acc < weakBelow && (rec.length >= 3 || rec.length >= r.pool)) ? 'zayif'
      : r.seen.size < needOf(r) ? 'devam'
      : Date.now() - r.last > reviewAfter ? 'tekrar' : 'tamam';
    // Bu konudan bir soruyu doğru yapma olasılığı: başarı, soru bankasının ne kadarının görüldüğüyle (madde kapsamının göstergesi)
    // ağırlıklandırılır; görülmemiş kısım rastgele işaretleme sayılır. 16 sorunun 15'ini bilmek 150 soruluk bir kanunu bilmek değildir.
    const cov = r.pool ? Math.min(1, r.seen.size / Math.max(1, Math.ceil(r.pool * 0.8))) : 0;
    r.cov = cov;
    r.p = r.n ? (r.acc / 100) * cov + guess * (1 - cov) : guess;
    r.gain = r.weight * (1 - r.p);                       // sınavda bu konudan kaybedilen (kazanılabilecek) soru
  }
  return rows;
}

// Bugünün konuları: en çok puan getirecek açık konular önce; mümkünse farklı derslerden.
// Ardından unutulmasın diye tekrar zamanı gelmiş bir konu eklenir. Son haftada yeni konu en sona kalır.
function pickTopics(open, review, done, n, lastWeek) {
  const pri = lastWeek ? { zayif: 1, devam: 0.8, yeni: 0.05 } : { yeni: 1, zayif: 1, devam: 0.8 };
  const sorted = open.slice().sort((a, b) => b.gain * pri[b.st] - a.gain * pri[a.st]);
  const out = [], used = new Set();
  for (const r of sorted) { if (out.length < n && !used.has(r.s.id)) { out.push(r); used.add(r.s.id); } }
  for (const r of sorted) { if (out.length < n && !out.includes(r)) out.push(r); }
  const due = review.slice().sort((a, b) => b.weight * (Date.now() - b.last) - a.weight * (Date.now() - a.last));
  if (n > 0) out.push(...due.slice(0, lastWeek ? 2 : 1));
  // Açık ve tekrarlık konu kalmadıysa en uzun süredir bakılmayan konu tekrar edilir
  if (!out.length && n > 0 && done.length) out.push(done.slice().sort((a, b) => a.last - b.last)[0]);
  return out;
}

/** Bugünün görevleri + haftalık hedefler + kapsam özeti */
export function buildPlan(exam) {
  const D = daysLeft(exam);
  const phase = phaseFor(exam);
  const map = topicMap(exam);
  const open = map.filter((r) => r.st === 'yeni' || r.st === 'zayif' || r.st === 'devam');
  const review = map.filter((r) => r.st === 'tekrar');
  const done = map.filter((r) => r.st === 'tamam' || r.st === 'tekrar');
  const bos = map.filter((r) => r.st === 'bos');

  const qs = questionsOf(exam.id);
  const answers = answersOf(exam.id);
  const t0 = startOfDay().getTime(), w0 = weekStart().getTime();
  const todayAns = answers.filter((a) => a.t >= t0);
  const seen = new Set(answers.map((a) => a.id));
  const unseen = qs.filter((q) => !seen.has(q.id)).length;
  const wrongNow = wrongOf(exam.id);
  const active = D != null && D > 0;
  // Son üç gün genel tekrara ayrılır
  const P = S.settings.plan;
  const rest = (P.rest || []).slice(0, 6);
  const studyDays = 7 - rest.length;                     // haftada çalışılan gün
  const restToday = rest.includes(dowOf());
  const workDays = active ? Math.max(1, Math.round((D > 10 ? D - 3 : D) * studyDays / 7)) : null;

  // Günlük soru hedefi: bankadaki çözülmemiş sorular sınava kadar bitecek şekilde; en az ayarlardaki günlük hedef
  const floor = S.settings.profile.dailyGoal || 20;
  let daily = floor;
  if (active) daily = Math.min(150, Math.max(floor, Math.ceil((unseen + wrongNow.length) / workDays / 5) * 5));

  // Konular deneme dönemi başlamadan (sınava 21 gün kala) bitmeli; süre azsa son üç güne kadar
  // Yüksek hedefte banka büyük olduğundan ilk tur sınava 10 gün kalaya kadar uzar; kalan günler tekrar ve deneme
  const high = targetOf(exam) >= HIGH;
  const topicCal = active ? (D > 28 ? D - (high ? 10 : 21) : D > 10 ? D - 3 : D) : null;
  const topicDays = active ? Math.max(1, Math.round(topicCal * studyDays / 7)) : null;
  // Büyük konular birden fazla oturum ister: tempo, kalan oturum sayısına göre hesaplanır
  const sessions = open.reduce((n, r) => n + Math.max(1, Math.ceil((needOf(r) - r.seen.size) / (doseOf(r) || 1))), 0);
  const rate = active ? sessions / topicDays : 5 / studyDays; // günde çalışılması gereken konu
  // Günde kaç konu oturumu sığar: günlük soru hedefi / oturum büyüklüğü (en az 3)
  const capacity = Math.max(3, Math.floor(daily / (P.setSize || 10)));
  const perDay = phase.id === 'gun' ? 0 : P.topics > 0 ? P.topics : Math.min(capacity, 4, Math.max(1, Math.ceil(rate)));

  // Bugünün seçimleri gün içinde değişmesin diye saklanır
  const store = S.progress.plan || (S.progress.plan = {});
  let st = store[exam.id];
  if (!st || st.d !== today()) {
    const picks = pickTopics(open, review, done.filter((r) => r.st === 'tamam'), perDay, phase.id === 'son');
    const withFacts = exam.subjects.filter((s) => factsOf(exam.id, s.id).length);
    const factSubj = withFacts.find((s) => s.id === picks[0]?.s.id) || withFacts[Math.floor(t0 / DAY) % (withFacts.length || 1)];
    st = store[exam.id] = {
      d: today(),
      topics: picks.map((r) => ({ s: r.s.id, t: r.t })),
      wrong: wrongNow.slice(0, 30).map((q) => q.id),
      cards: cardsDue(exam.id) > 0,
      fact: factSubj?.id || '',
      done: {}
    };
    saveProgress();
  }

  const tasks = [];
  const enc = encodeURIComponent;
  if (qs.length) {
    const n = todayAns.length;
    tasks.push({ id: 'q', icon: 'shuffle', title: `${daily} soru çöz`, sub: n >= daily ? `Bugün ${n} soru çözdün` : `Bugün ${n} / ${daily}`, href: '#/dersler/karma', done: n >= daily, ratio: Math.min(1, n / daily) });
  }
  for (const ref of st.topics) {
    const r = map.find((x) => x.s.id === ref.s && x.t === ref.t);
    if (!r || !r.pool) continue;
    const need = doseOf(r);
    const why = r.st === 'yeni' ? 'hiç çalışılmadı' : r.st === 'zayif' ? `zayıf · %${r.acc}` : r.st === 'devam' ? 'yarım kaldı' : r.st === 'tekrar' ? 'tekrar zamanı' : 'tekrar';
    tasks.push({
      id: 't:' + r.key, icon: 'book', title: rowTitle(r),
      sub: r.today >= need ? `Bugünün konusu · ${r.today} soru çözdün` : `${r.today} / ${need} soru · ${why}`,
      href: rowHref(r), done: r.today >= need
    });
  }
  if (P.wrong && st.wrong.length) {
    const ids = new Set(st.wrong);
    const redone = new Set(todayAns.filter((a) => ids.has(a.id)).map((a) => a.id)).size;
    const need = Math.min(10, st.wrong.length);
    const ok = redone >= need || !wrongNow.length;
    tasks.push({ id: 'w', icon: 'wrong', title: 'Yanlışlarını tekrar et', sub: ok ? 'Bugünkü tekrar tamam' : `${wrongNow.length} yanlış bekliyor · bugün ${redone} / ${need}`, href: '#/yanlislar/coz', done: ok });
  }
  if (P.cards && st.cards) {
    const due = cardsDue(exam.id);
    tasks.push({ id: 'c', icon: 'cards', title: 'Bilgi kartlarını tekrar et', sub: due ? `${due} kart bekliyor` : 'Bugünlük kartlar tamam', href: '#/kartlar/hepsi', done: !due });
  }
  const factSubj = exam.subjects.find((s) => s.id === st.fact);
  if (P.facts && factSubj && factsOf(exam.id, factSubj.id).length) {
    tasks.push({ id: 'fact', icon: 'zap', title: `Önemli bilgiler: ${factSubj.name}`, sub: `${factsOf(exam.id, factSubj.id).length} bilgi · okuyunca işaretle`, href: `#/icerik/onemli/${enc(factSubj.id)}`, done: !!st.done.fact, manual: true });
  }

  // Haftalık hedefler
  const results = resultsOf(exam.id);
  const mocksWeek = results.filter((r) => r.t >= w0).length;
  const mocksToday = results.filter((r) => r.t >= t0).length;
  const dow = dowOf();
  let daysInWeek = 0;                                    // bugün dahil haftada kalan çalışma günü
  for (let d = dow; d < 7; d++) if (!rest.includes(d)) daysInWeek++;
  const canMock = qs.length > 0 && examTotal(exam) > 0;
  const mockTarget = canMock ? (P.mocks >= 0 ? P.mocks : phase.mocks) : 0;
  const mocksLeft = mockTarget - mocksWeek;
  if (canMock && (mocksToday || (mocksLeft > 0 && daysInWeek <= mocksLeft * 2 && !(active && D <= 1)))) {
    tasks.push({ id: 'm', icon: 'clock', title: 'Deneme sınavı çöz', sub: mocksToday ? 'Bugünkü deneme tamam' : `Bu hafta ${mocksWeek} / ${mockTarget} deneme · ${exam.minutes} dk`, href: '#/deneme', done: mocksToday > 0 });
  }

  // Dinlenme gününde görev yok (o gün yapılan deneme yine de görünür)
  if (restToday) tasks.splice(0, tasks.length, ...tasks.filter((t) => t.done && t.id === 'm'));

  let weekQ = 0;
  for (let d = new Date(w0); d.getTime() <= t0; d.setDate(d.getDate() + 1)) weekQ += S.progress.daily[today(d)] || 0;
  const touched = map.filter((r) => r.pool && r.week >= doseOf(r));
  const untouchedOpen = open.filter((r) => !touched.includes(r)).length;
  const topicTarget = touched.length + Math.min(untouchedOpen, Math.ceil(Math.min(P.topics > 0 ? P.topics : 3, rate) * daysInWeek));

  return {
    D, phase, daily, tasks, map,
    week: {
      q: [weekQ, daily * studyDays],
      topics: [touched.length, Math.max(topicTarget, touched.length)],
      mocks: [mocksWeek, mockTarget]
    },
    cover: { done: done.length, total: map.length - bos.length, open: open.length, bos: bos.length },
    // Günde 3 konudan fazlası gerekiyorsa kapsam bu tempoyla yetişmez
    risk: active && rate > capacity ? Math.max(1, Math.min(open.length, Math.ceil((sessions - topicDays * capacity) / 2))) : 0,
    // Açık konuların bitmesi gereken gün ve gereken tempo
    deadline: active && open.length ? { date: new Date(t0 + Math.max(0, topicCal - 1) * DAY), perDay: Math.max(1, Math.ceil(rate)) } : null,
    hasQuestions: qs.length > 0, restToday,
    target: targetOf(exam), estimate: recordEstimate(exam.id, estimateOf(exam, map, answers.length)),
    lastWeek: lastWeekOf(exam.id, answers, w0),
    notes: coachNotes(exam, map, answers.length, results, wrongNow)
  };
}

/** Tahmini sınav puanı: konu başarıları sınavdaki ağırlıklarıyla toplanır; çalışılmamış konu rastgele işaretleme sayılır. */
export function estimateOf(exam, map, answered) {
  if (answered < 20) return null;
  const w = map.reduce((n, r) => n + r.weight, 0);
  if (!w) return null;
  const net = map.reduce((n, r) => n + r.weight * (r.p - (exam.penalty ? (1 - r.p) / exam.penalty : 0)), 0);
  return scoreOf(net, w);
}

/** Koçun notu: bugün en çok işe yarayacak en fazla üç tespit */
function coachNotes(exam, map, answered, results, wrongNow) {
  const notes = [];
  const enc = encodeURIComponent;
  const target = targetOf(exam);
  const total = examTotal(exam);
  const est = estimateOf(exam, map, answered);
  if (target && est != null) {
    const gapQ = Math.ceil(((target - est) / 100) * total);
    notes.push(est >= target
      ? { icon: 'trophy', tone: 'text-success', text: `Tahmini puanın <b>${est}</b>, hedefin (${target}) üzerinde. Sıralamada öne geçmek için farkı açmaya devam et.` }
      : { icon: 'target', tone: 'text-error', text: `Tahmini puanın <b>${est}</b>, hedef <b>${target}</b>. Sınavda yaklaşık <b>${gapQ} soru</b> daha doğru yapman gerekiyor.` });
  } else if (target && answered < 20) {
    notes.push({ icon: 'target', tone: 'text-primary', text: `Hedef puanın <b>${target}</b>. Tahmini puanını görebilmem için en az 20 soru çöz.` });
  }
  const best = map.filter((r) => r.pool && r.st !== 'tamam').sort((a, b) => b.gain - a.gain)[0];
  if (best && best.gain >= 0.5) {
    notes.push({ icon: 'zap', tone: 'tone-warn', href: rowHref(best),
      text: `En çok puan getirecek konu: <b>${escText(rowTitle(best))}</b> (sınavda ≈${Math.max(1, Math.round(best.weight))} soru, ${best.n ? `başarın %${best.acc}` : 'hiç çalışılmadı'}).` });
  }
  const last = results[results.length - 1];
  if (!last) {
    if (answered >= 20) notes.push({ icon: 'clock', tone: 'text-primary', href: '#/deneme', text: 'Henüz deneme çözmedin. Gerçek seviyeni ve süre kullanımını görmek için bir deneme çöz.' });
  } else if (!exam.penalty && last.empty > 0) {
    notes.push({ icon: 'warn', tone: 'text-error', text: `Son denemede <b>${last.empty} soruyu boş bıraktın</b>. Yanlış doğruyu götürmüyor: emin olmasan da her soruyu işaretle.` });
  } else if (rushed(exam, last)) {
    notes.push({ icon: 'clock', tone: 'text-error', text: `Son denemeyi sürenin <b>%${Math.round(rushed(exam, last) * 100)}</b>'inde bitirdin ve ${last.wrong} yanlış yaptın. Acele etme: soru kökündeki “değildir / hangisi yanlıştır” gibi ifadeleri ikinci kez oku.` });
  } else if (last.total) {
    const lost = Object.entries(last.bySubject || {}).map(([sid, b]) => ({ s: exam.subjects.find((x) => x.id === sid), n: (b.y || 0) + (b.b || 0) })).filter((x) => x.s && x.n).sort((a, b) => b.n - a.n)[0];
    if (lost) notes.push({ icon: 'chart', tone: 'text-primary', href: `#/dersler/${enc(lost.s.id)}`, text: `Son denemede en çok soruyu <b>${escText(lost.s.name)}</b> dersinde kaybettin (${lost.n} soru).` });
  }
  // İnatçı yanlışlar: birden fazla kez yanlış yapılan sorular
  const stubborn = wrongNow.filter((q) => S.progress.wrong[q.id] >= 2).length;
  if (stubborn) notes.push({ icon: 'wrong', tone: 'text-error', href: '#/yanlislar', text: `<b>${stubborn} soruyu</b> birden fazla kez yanlış yaptın. Çözümünü oku, ilgili maddeyi yeniden çalış; ezber değil mantığını kur.` });
  return notes.slice(0, 3);
}

/** Deneme aceleyle mi bitti? Sürenin yarısından azı kullanılıp soruların dörtte birinden fazlası yanlışsa kullanılan süre oranını döndürür. */
export function rushed(exam, r) {
  const total = examTotal(exam);
  if (!r?.total || !total || !r.secs) return 0;
  const used = r.secs / ((exam.minutes * 60 * r.total) / total);
  return used < 0.5 && r.wrong / r.total > 0.25 ? used : 0;
}

/** Yol haritası: sınav tarihine göre dönemlerin başlangıç–bitiş günleri (geçmiş dönemler dahil değil) */
export function roadmap(exam) {
  const D = daysLeft(exam);
  if (D == null || D < 1) return [];
  const day = (n) => new Date(startOfDay().getTime() + n * DAY);
  // [dönem, sınava kalan gün aralığı: en çok, en az]
  return [['konu', Infinity, 57], ['pekis', 56, 22], ['deneme', 21, 8], ['son', 7, 1]]
    .filter(([, , min]) => D >= min)
    .map(([id, max, min]) => ({ id, label: phaseOf(min).label, from: day(D - Math.min(max, D)), to: day(D - min), now: D <= max && D >= min, mocks: phaseOf(min).mocks }));
}
const escText = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Elle işaretlenen görev (ör. önemli bilgileri okudum) */
export function toggleTask(examId, id) {
  const st = S.progress.plan?.[examId];
  if (!st) return;
  st.done[id] = !st.done[id];
  saveProgress();
}

/** Plan ayarı değişince bugünün seçimleri yeniden kurulur */
export function resetToday() { S.progress.plan = {}; saveProgress(); }

/** Tahmini puanı günlük olarak saklar (gelişim grafiği ve haftalık değerlendirme için) */
function recordEstimate(examId, est) {
  if (est == null) return est;
  const all = S.progress.est || (S.progress.est = {});
  const h = all[examId] || (all[examId] = {});
  const d = today();
  if (h[d] !== est) {
    h[d] = est;
    const keys = Object.keys(h).sort();
    if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete h[k]);
    saveProgress();
  }
  return est;
}

/** Tahmini puan geçmişi: [{ d: 'YYYY-AA-GG', v }] tarih sırasıyla */
export const estimateHistory = (examId) => Object.entries(S.progress.est?.[examId] || {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, v]) => ({ d, v }));

/** Geçen haftanın özeti (pazartesi–pazar): soru, başarı, tahmini puan değişimi. Geçen hafta çalışılmadıysa null. */
function lastWeekOf(examId, answers, w0) {
  const from = w0 - 7 * DAY;
  const list = answers.filter((a) => a.t >= from && a.t < w0);
  if (!list.length) return null;
  const hist = estimateHistory(examId);
  const at = (t) => { const k = today(new Date(t)); let v = null; for (const x of hist) { if (x.d <= k) v = x.v; else break; } return v; };
  const start = at(from - 1), end = at(w0 - 1);
  return { q: list.length, acc: Math.round((list.filter((a) => a.ok).length / list.length) * 100), start, end };
}
