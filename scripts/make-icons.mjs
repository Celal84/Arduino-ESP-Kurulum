// İkon üretici: public/icon.svg dosyasından PWA ve Android ikonlarını üretir.
// Kullanım: node scripts/make-icons.mjs   (Playwright + Chromium gerekir)
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright'); // genel kurulu Playwright'ı da bulur

const svg = readFileSync('public/icon.svg', 'utf8');
const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<rect[^>]*rx="14"[^>]*\/>/, '');
const full = (size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')}</svg>`;
// Maskelenebilir / uyarlanabilir ikon: kenarlara taşan zemin, ortada küçültülmüş simge
const padded = (size, bg, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${bg ? '<rect width="64" height="64" fill="#1e3a8a"/>' : ''}<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${inner}</g></svg>`;
const round = (size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><circle cx="32" cy="32" r="32" fill="#1e3a8a"/><g transform="translate(32 32) scale(.8) translate(-32 -32)">${inner}</g></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function shot(markup, size, path) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent">${markup}</body>`);
  await page.screenshot({ path, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await shot(full(192), 192, 'public/icon-192.png');
await shot(full(512), 512, 'public/icon-512.png');
await shot(padded(512, true, 0.72), 512, 'public/icon-maskable-512.png');

const res = 'android/app/src/main/res';
if (existsSync(res)) {
  const D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(D)) {
    const dir = `${res}/mipmap-${d}`; mkdirSync(dir, { recursive: true });
    await shot(full(48 * k), 48 * k, `${dir}/ic_launcher.png`);
    await shot(round(48 * k), 48 * k, `${dir}/ic_launcher_round.png`);
    await shot(padded(108 * k, false, 0.56), 108 * k, `${dir}/ic_launcher_foreground.png`);
  }
}
await browser.close();
console.log('ikonlar üretildi');
