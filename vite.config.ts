import { defineConfig } from 'vite';

// Tauri sirve la app desde localhost:1420 en desarrollo; la web normal usa el mismo puerto.
export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true },
});
