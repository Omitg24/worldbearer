import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** El service worker, para instalar la web como app y abrirla sin conexión: plantilla en scripts/sw.js */
const offline = () => { let dir = 'dist'; return {
  name: 'worldbearer-offline',
  apply: 'build' as const,
  configResolved(c: { build: { outDir: string } }) { dir = c.build.outDir.replaceAll('\\', '/'); },
  closeBundle() {
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== 'sw.js' && !f.name.endsWith('.map'))
      .map(f => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').slice(dir.length + 1)).sort();
    const hash = createHash('sha256'); for (const f of files) hash.update(f).update(readFileSync(`${dir}/${f}`));
    // de entrada, la app con el tema por defecto; los demás temas se guardan al verlos
    const core = files.filter(f => f !== 'demo.json' && /^(stone\/|[^/]+\.(json|tsv|webmanifest)$|assets\/(atlas-|.*\.(js|css)$|(cinzel|exo-2)-latin-))|^icon\/.*(titan-small|192)/.test(f));
    writeFileSync(`${dir}/sw.js`, readFileSync('scripts/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__CORE__', JSON.stringify(['./', ...core])));
  },
}; };

// Tauri sirve la app desde localhost:1420 en desarrollo; la web normal usa el mismo puerto.
export default defineConfig({
  base: './', // rutas relativas: así vale también en una subcarpeta (GitHub Pages)
  plugins: [offline()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1200 }, // MapLibre solo ya pasa de 1 MB
  test: { include: ['tests/unit/**/*.test.ts'] },
});
