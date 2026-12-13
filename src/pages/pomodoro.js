/* Pusula — Pomodoro. Sayfadan çıkılsa da arka planda saymaya devam eder. */
import { S, saveSettings, saveProgress } from '../lib/db.js';
import { icon, fmtTime, toast } from '../lib/ui.js';

const P = { phase: 'work', running: false, endAt: 0, left: null, interval: null, listeners: new Set() };
const cfg = () => S.settings.pomodoro;
const phaseSecs = () => (P.phase === 'work' ? cfg().work : cfg().rest) * 60;
const remaining = () => (P.running ? Math.max(0, Math.round((P.endAt - Date.now()) / 1000)) : (P.left == null ? phaseSecs() : P.left));

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.3, 0.6].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.15, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.25);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25);
    });
  } catch (e) { /* ses yok */ }
}

function tick() {
  if (remaining() > 0) { P.listeners.forEach((f) => f()); return; }
  if (P.phase === 'work') {
    S.progress.pomodoro.sessions++; S.progress.pomodoro.minutes += cfg().work; saveProgress();
    P.phase = 'rest'; toast('Harika! Mola zamanı ☕', 'ok');
  } else { P.phase = 'work'; toast('Mola bitti, odaklanma zamanı 💪'); }
  beep();
  P.endAt = Date.now() + phaseSecs() * 1000;
  P.listeners.forEach((f) => f(true));
}
const start = () => { if (P.running) return; P.endAt = Date.now() + remaining() * 1000; P.running = true; P.left = null; P.interval = setInterval(tick, 500); };
const pause = () => { if (!P.running) return; P.left = remaining(); P.running = false; clearInterval(P.interval); };
const reset = () => { pause(); P.left = null; P.phase = 'work'; };

export function pomodoroPage(view) {
  const render = () => {
    const r = remaining(), total = phaseSecs();
    const work = P.phase === 'work';
    view.innerHTML = `
      <div class="mb-5"><h1 class="page-title">Pomodoro</h1><p class="page-sub">Odaklan, mola ver, tekrarla. Başka sayfaya geçsen de sayaç çalışır.</p></div>
      <div class="panel flex flex-col items-center py-8 text-center">
        <span class="badge badge-lg ${work ? 'badge-primary' : 'badge-success'} gap-1.5" id="phase">${icon(work ? 'brain' : 'coffee', 'size-4')} ${work ? 'Odak zamanı' : 'Mola'}</span>
        <div class="radial-progress my-6 ${work ? 'text-primary' : 'text-success'}" id="ring" style="--value:${(1 - r / total) * 100}; --size:15rem; --thickness:.7rem" role="timer" aria-live="off">
          <span class="font-mono text-5xl font-black tracking-tight text-base-content" id="clock">${fmtTime(r)}</span>
        </div>
        <div class="flex flex-wrap justify-center gap-2">
          ${P.running ? `<button class="btn btn-primary btn-lg" id="pause">${icon('pause')} Duraklat</button>` : `<button class="btn btn-primary btn-lg" id="start">${icon('play')} Başlat</button>`}
          <button class="btn btn-lg" id="reset">${icon('reset')} Sıfırla</button>
          <button class="btn btn-ghost btn-lg" id="skip">${icon('skip')} ${work ? 'Molaya geç' : 'Odağa geç'}</button>
        </div>
      </div>
      <div class="stats mt-4 w-full border border-base-300/70 bg-base-100">
        <div class="stat"><div class="stat-title">Tamamlanan pomodoro</div><div class="stat-value text-3xl">${S.progress.pomodoro.sessions}</div></div>
        <div class="stat"><div class="stat-title">Toplam odak</div><div class="stat-value text-3xl">${S.progress.pomodoro.minutes} <span class="text-base font-semibold">dk</span></div></div>
      </div>
      <div class="panel mt-4 grid gap-3 sm:grid-cols-2">
        <label><span class="field-label">Odak süresi (dk)</span><input id="w" class="input w-full" type="number" min="5" max="90" value="${cfg().work}"></label>
        <label><span class="field-label">Mola süresi (dk)</span><input id="rs" class="input w-full" type="number" min="1" max="30" value="${cfg().rest}"></label>
      </div>`;
    const q = (s) => view.querySelector(s);
    if (q('#start')) q('#start').onclick = () => { start(); render(); };
    if (q('#pause')) q('#pause').onclick = () => { pause(); render(); };
    q('#reset').onclick = () => { reset(); render(); };
    q('#skip').onclick = () => { pause(); P.phase = work ? 'rest' : 'work'; P.left = null; render(); };
    const upd = () => {
      cfg().work = Math.max(5, Math.min(90, +q('#w').value || 25));
      cfg().rest = Math.max(1, Math.min(30, +q('#rs').value || 5));
      saveSettings();
      if (!P.running) { P.left = null; render(); }
    };
    q('#w').onchange = upd; q('#rs').onchange = upd;
  };
  const live = (phaseChanged) => {
    if (phaseChanged) return render();
    const c = view.querySelector('#clock'), ring = view.querySelector('#ring');
    if (!c) return;
    const r = remaining();
    c.textContent = fmtTime(r);
    ring.style.setProperty('--value', (1 - r / phaseSecs()) * 100);
  };
  P.listeners.add(live);
  render();
  return () => P.listeners.delete(live);
}
