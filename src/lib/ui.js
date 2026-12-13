/* Pusula — arayüz yardımcıları: ikonlar (Lucide), zengin metin (marked + DOMPurify + KaTeX),
 * pencere/onay/ilerleme kutuları (daisyUI), küçük araçlar.
 */
import {
  createElement, House, BookOpen, Timer, Layers, Sparkles, CircleX, ChartColumn, Settings, Camera, Send, Flame, Plus,
  Trash2, Pencil, Upload, FileText, Globe, ChevronRight, ChevronLeft, ChevronDown, Check, X, GraduationCap, Library,
  NotebookPen, WandSparkles, Search, Download, Menu, Play, Pause, RotateCcw, Target, Trophy, Clock, ListChecks, Brain,
  Paperclip, Info, TriangleAlert, Copy, RefreshCw, Lightbulb, FolderOpen, Moon, Sun, ArrowRight, ArrowLeft,
  ExternalLink, Zap, CalendarDays, Eye, ClipboardList, CircleCheck, Save, SkipForward, Shuffle, Database, KeyRound,
  Monitor, LayoutGrid, ListPlus, FileQuestion, Coffee
} from 'lucide';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Capacitor } from '@capacitor/core';

const ICONS = {
  home: House, book: BookOpen, timer: Timer, cards: Layers, spark: Sparkles, wrong: CircleX, chart: ChartColumn,
  gear: Settings, camera: Camera, send: Send, fire: Flame, plus: Plus, trash: Trash2, edit: Pencil, upload: Upload,
  file: FileText, globe: Globe, right: ChevronRight, left: ChevronLeft, down: ChevronDown, check: Check, x: X,
  cap: GraduationCap, library: Library, note: NotebookPen, wand: WandSparkles, search: Search, download: Download,
  menu: Menu, play: Play, pause: Pause, reset: RotateCcw, target: Target, trophy: Trophy, clock: Clock,
  list: ListChecks, brain: Brain, clip: Paperclip, info: Info, warn: TriangleAlert, copy: Copy, refresh: RefreshCw,
  bulb: Lightbulb, folder: FolderOpen, moon: Moon, sun: Sun, arrowRight: ArrowRight, arrowLeft: ArrowLeft,
  external: ExternalLink, zap: Zap, calendar: CalendarDays, eye: Eye, clipboard: ClipboardList, ok: CircleCheck,
  save: Save, skip: SkipForward, shuffle: Shuffle, db: Database, key: KeyRound, monitor: Monitor, grid: LayoutGrid,
  listPlus: ListPlus, fileQ: FileQuestion, coffee: Coffee
};
const iconCache = {};

export function icon(name, cls = 'size-5') {
  const node = ICONS[name];
  if (!node) return '';
  if (!iconCache[name]) {
    const el = createElement(node);
    el.removeAttribute('width'); el.removeAttribute('height');
    el.setAttribute('aria-hidden', 'true');
    iconCache[name] = el;
  }
  const el = iconCache[name].cloneNode(true);
  el.setAttribute('class', `shrink-0 ${cls}`);
  return el.outerHTML;
}

export const isNative = Capacitor.isNativePlatform();

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ---------------- Zengin metin ---------------- */
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); }
});

function math(tex, display) {
  try { return katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false, strict: 'ignore' }); }
  catch (e) { return esc(tex); }
}

function withMath(src, render) {
  const stash = [];
  const put = (tex, display) => { stash.push(math(tex, display)); return `%%MATH${stash.length - 1}%%`; };
  const s = String(src ?? '')
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => put(t, true))
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => put(t, true))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => put(t, false))
    .replace(/\$(?![\s\d.,]*\$)(?!\s)([^$\n]{1,400}?)(?<!\s)\$/g, (_, t) => put(t, false));
  const html = DOMPurify.sanitize(render(s));
  return html.replace(/%%MATH(\d+)%%/g, (_, i) => stash[+i] ?? '');
}

/** Markdown + LaTeX → güvenli HTML (blok). */
export const rich = (src) => withMath(src, (s) => marked.parse(s, { breaks: true, gfm: true }));
/** Tek satırlık metin (şıklar vb.) için. */
export const richInline = (src) => withMath(src, (s) => marked.parseInline(s, { breaks: true, gfm: true }));

/* ---------------- Bildirim ---------------- */
let toastTimer;
export function toast(msg, kind = '') {
  let box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    box.className = 'toast toast-center toast-bottom z-[100] mb-20 lg:mb-4 pointer-events-none';
    box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const cls = kind === 'error' ? 'alert-error' : kind === 'ok' ? 'alert-success' : 'alert-neutral bg-neutral text-neutral-content';
  box.innerHTML = `<div class="alert ${cls} shadow-lg max-w-[92vw] whitespace-normal"><span>${esc(msg)}</span></div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.innerHTML = ''; }, kind === 'error' ? 5200 : 2600);
}

/* ---------------- Pencereler ---------------- */
export function openModal({ title = '', body = '', wide = false, dismissable = true, onMount, onClose }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'modal modal-bottom sm:modal-middle';
  // Başlık çubuğu sabit kalır: uzun içerik kaydırılsa da "Geri" düğmesi hep görünür.
  dlg.innerHTML = `
    <div class="modal-box ${wide ? 'sm:max-w-3xl' : ''} flex max-h-[92dvh] flex-col overflow-hidden p-0">
      ${dismissable ? `<form method="dialog" class="flex shrink-0 items-center gap-2 border-b border-base-300/70 px-3 py-2.5">
        <button class="btn btn-sm btn-ghost gap-1 px-2" aria-label="Geri dön">${icon('arrowLeft', 'size-4')} Geri</button>
        <h3 class="min-w-0 flex-1 truncate text-center text-base font-bold">${esc(title)}</h3>
        <button class="btn btn-sm btn-circle btn-ghost" aria-label="Kapat">${icon('x', 'size-4')}</button>
      </form>` : (title ? `<h3 class="px-5 pt-4 text-lg font-bold">${esc(title)}</h3>` : '')}
      <div data-body class="min-h-0 flex-1 overflow-y-auto px-5 py-4" style="padding-bottom: calc(1rem + var(--sab))">${body}</div>
    </div>
    ${dismissable ? '<form method="dialog" class="modal-backdrop"><button aria-label="Kapat">kapat</button></form>' : ''}`;
  document.body.appendChild(dlg);
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => { dlg.remove(); if (onClose) onClose(); });
  if (!dismissable) dlg.addEventListener('cancel', (e) => e.preventDefault());
  dlg.showModal();
  const bodyEl = dlg.querySelector('[data-body]');
  if (onMount) onMount(bodyEl, close);
  return { el: bodyEl, close, dlg };
}

export function confirmDialog(message, { okText = 'Evet', cancelText = 'Vazgeç', danger = false, title = 'Emin misin?' } = {}) {
  return new Promise((resolve) => {
    let result = false;
    openModal({
      title,
      body: `<p class="text-base-content/80">${esc(message)}</p>
        <div class="modal-action"><button class="btn" data-no>${esc(cancelText)}</button>
        <button class="btn ${danger ? 'btn-error' : 'btn-primary'}" data-yes>${esc(okText)}</button></div>`,
      onMount(el, close) {
        el.querySelector('[data-no]').onclick = close;
        el.querySelector('[data-yes]').onclick = () => { result = true; close(); };
      },
      onClose: () => resolve(result)
    });
  });
}

/** Uzun süren (AI) işlemler için ilerleme kutusu. signal ile iptal edilebilir. */
export function busy(title) {
  const ctrl = new AbortController();
  const m = openModal({
    dismissable: false,
    body: `<div class="flex flex-col items-center gap-4 py-4 text-center">
        <span class="loading loading-dots loading-lg text-primary"></span>
        <div><p class="font-bold" data-title>${esc(title)}</p><p class="text-sm text-base-content/60 mt-1" data-msg></p></div>
        <progress class="progress progress-primary w-full hidden" value="0" max="100" data-bar></progress>
        <button class="btn btn-sm btn-ghost" data-cancel>İptal</button>
      </div>`
  });
  m.el.querySelector('[data-cancel]').onclick = () => { ctrl.abort(); m.close(); };
  return {
    signal: ctrl.signal,
    update(msg, ratio) {
      m.el.querySelector('[data-msg]').textContent = msg || '';
      const bar = m.el.querySelector('[data-bar]');
      if (ratio != null) { bar.classList.remove('hidden'); bar.value = Math.round(ratio * 100); }
    },
    close: m.close
  };
}

/* ---------------- Araçlar ---------------- */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
export const fmtNum = (n, digits = 2) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: digits });
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
export const go = (path) => {
  const target = '#/' + path;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
};

/** Metni dosya olarak kaydet (webde indirme, Android'de paylaşım menüsü). */
export async function saveFile(name, text, type = 'application/json') {
  if (isNative) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, url: r.uri });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { default: confetti } = await import('canvas-confetti');
  confetti({ particleCount: 90, spread: 75, origin: { y: 0.7 }, disableForReducedMotion: true });
}

/** Boş durum kutusu */
export const empty = (ico, title, text = '', actions = '') => `
  <div class="panel text-center py-10">
    <div class="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">${icon(ico, 'size-7')}</div>
    <h3 class="font-bold text-lg">${esc(title)}</h3>
    ${text ? `<p class="text-base-content/60 mt-1 max-w-md mx-auto">${text}</p>` : ''}
    ${actions ? `<div class="mt-4 flex flex-wrap justify-center gap-2">${actions}</div>` : ''}
  </div>`;
