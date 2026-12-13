import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// "native" modu Android (Capacitor) paketi içindir: service worker eklenmez.
// KaTeX yazı tiplerinin yalnızca woff2 sürümünü kullan (tüm güncel tarayıcılar destekler);
// .woff ve .ttf kopyaları paketi ~1 MB büyütüyordu.
const katexWoff2Only = {
  name: 'katex-woff2-only',
  enforce: 'pre',
  transform(code, id) {
    if (!/katex(\.min)?\.css/.test(id)) return null;
    return code.replace(/,\s*url\([^)]*\.woff\)\s*format\(["']woff["']\)/g, '').replace(/,\s*url\([^)]*\.ttf\)\s*format\(["']truetype["']\)/g, '');
  }
};

export default defineConfig(({ mode }) => {
  const native = mode === 'native';
  return {
    base: './',
    define: { __NATIVE__: JSON.stringify(native), __VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version) },
    plugins: [
      katexWoff2Only,
      tailwindcss(),
      !native && VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'Pusula — Ücretsiz Sınav Hazırlık',
          short_name: 'Pusula',
          description: 'Kendi sınavını tanımla, notlarını ve sorularını ekle, yapay zekâ ile çalış.',
          lang: 'tr',
          start_url: './',
          scope: './',
          display: 'standalone',
          background_color: '#f5f6f9',
          theme_color: '#1e3a8a',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024
        }
      })
    ].filter(Boolean),
    build: {
      target: 'es2022',
      outDir: native ? 'dist-native' : 'dist',
      chunkSizeWarningLimit: 1500
    }
  };
});
