import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // las que necesitan gráfica solo corren en un equipo que la tenga
  grepInvert: process.env.CI ? /@gpu/ : undefined,
  // muchos navegadores a la vez se quitan recursos entre sí
  workers: process.env.CI ? 2 : 4,
  // en CI se dibuja sin gráfica: todo tarda varias veces más
  expect: { timeout: process.env.CI ? 60_000 : 15_000 },
  timeout: process.env.CI ? 240_000 : 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 1280, height: 800 },
    // sin gráfica, la mitad de resolución: la ventana mide lo mismo y hay cuatro veces menos que dibujar
    deviceScaleFactor: process.env.CI ? 0.5 : 1,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    // MapLibre necesita WebGL: aquí con la gráfica del equipo; en CI no hay, y se hace por software (satura la CPU)
    launchOptions: { args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] },
  },
  // el contador de uso, a una dirección que no existe: las pruebas no salen a la red
  webServer: { command: 'npm run dev', env: { VITE_USAGE_URL: 'https://usage.invalid/count' }, url: 'http://localhost:1420', reuseExistingServer: !process.env.CI },
});
