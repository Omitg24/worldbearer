// Capturas de los temas para el panel Tema (src/assets/themes/*.webp). Con la web en marcha (npm run dev):
//   node scripts/previews.mjs [tema…]
// Sin datos de nadie: navegador limpio y private/ tapado.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = new URL('../src/assets/themes/', import.meta.url), W = 1280, H = 720, w = W - 72, h = Math.round(w * 9 / 16);
const themes = process.argv.slice(2).length ? process.argv.slice(2) : ['titan', 'hologram', 'clean', 'navigator', 'forge', 'ukiyo', 'aurora', 'dunes'];
// la miniatura se publica: no puede llevar los modelos privados
if (themes.includes('dunes') && existsSync(new URL('../private/props/worm.bin', import.meta.url))) throw new Error('Para la miniatura de Dunas, aparta antes private/props/ y reinicia npm run dev');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] });
const shots = await Promise.all(themes.map(async theme => {
  const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
  await page.route('**/private/**', r => r.fulfill({ contentType: 'text/html', body: '' }));
  await page.addInitScript(t => localStorage.setItem('worldbearer-prefs', JSON.stringify({ theme: t, rotate: false })), theme);
  await page.goto('http://localhost:1420');
  await page.addStyleTag({ content: '#hud,#rail,#mapc,#toast,.maplibregl-control-container{display:none!important}' });
  await page.waitForFunction(() => window.map?.loaded() && (document.body.dataset.theme !== 'navigator' || window.map.getLayer('decor')) && document.querySelector('#backdrop canvas.on') && !document.querySelector('#backdrop canvas:not(.on):not([hidden])') && !document.querySelector('#scenery-front>canvas:not(.on)'), null, { timeout: 40_000 });
  await page.waitForTimeout(1500); // que acaben de fundirse
  const png = await page.screenshot({ clip: { x: 0, y: H - h, width: w, height: h } });
  const url = await page.evaluate(async src => {
    const i = new Image(); i.src = src; await i.decode();
    const c = document.createElement('canvas'); c.width = 696; c.height = 392;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, 696, 392);
    return c.toDataURL('image/webp', 0.86);
  }, 'data:image/png;base64,' + png.toString('base64'));
  return [theme, Buffer.from(url.split(',')[1], 'base64')];
}));
await browser.close();
// al final: cada archivo que cambia hace que Vite recargue las páginas abiertas
for (const [theme, webp] of shots) writeFileSync(new URL(theme + '.webp', OUT), webp);
