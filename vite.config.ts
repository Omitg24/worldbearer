import { defineConfig } from 'vitest/config';

// Tauri sirve la app desde localhost:1420 en desarrollo; la web normal usa el mismo puerto.
export default defineConfig({
  base: './', // rutas relativas: así vale también en una subcarpeta (GitHub Pages)
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1200 }, // MapLibre solo ya pasa de 1 MB
  test: { include: ['tests/unit/**/*.test.ts'] },
});
