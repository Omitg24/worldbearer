import { expect, test as base, type Page } from '@playwright/test';

// Sin red: las teselas se sustituyen por vacías. Cualquier excepción de la página hace fallar la prueba.
const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route(u => u.hostname !== 'localhost', r => r.request().url().endsWith('/planet')
      ? r.fulfill({ json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 } })
      : r.fulfill({ status: 200, body: '' }));
    await page.goto('/');
    await page.waitForFunction(() => (window as any).map.getLayer('tl-line'));
    await use(page);
    expect(errors).toEqual([]);
  },
});

// Datos inventados: un paseo por París y un vuelo con pocos puntos
const json = (x: unknown) => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)) });
const leg = (h: number, type: string, pts: [number, number][]) => {
  const time = (m: number) => `2025-05-01T${h}:${String(m).padStart(2, '0')}:00.000Z`, ll = ([a, b]: number[]) => `${a}°, ${b}°`;
  return [
    { startTime: time(0), endTime: time(30), timelinePath: pts.map((p, i) => ({ point: ll(p), time: time(i * 15) })) },
    { startTime: time(0), endTime: time(30), activity: { start: { latLng: ll(pts[0]) }, end: { latLng: ll(pts[2]) }, distanceMeters: 4200, topCandidate: { type } } },
  ];
};
const timeline = (lat = 48.858) => json({ semanticSegments: [
  ...leg(10, 'WALKING', [[lat, 2.2945], [48.8606, 2.3376], [48.853, 2.3499]]),
  ...leg(12, 'FLYING', [[48.7, 2.4], [47, 3.5], [45.7, 5]]),
] });

const importTimeline = async (page: Page, f = timeline()) => {
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-tl', f);
  await expect(page.locator('#panel-title')).toHaveText('Cronos');
};
const drawn = (page: Page, src = 'tl') => page.evaluate(async s => {
  const d: any = await (window as any).map.getSource(s).getData();
  return (d.features ?? [d]).map((f: any) => [f.properties.mode, f.geometry.coordinates]);
}, src);
const toast = (page: Page) => page.locator('#toast');

test('importa, dibuja el mes y lo reproduce hasta el final', async ({ page }) => {
  await importTimeline(page);
  await expect(page.locator('#hud-stats')).toContainText('1 mes de cronología');
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  expect((await drawn(page)).map(([m, c]: any) => [m, c.length])).toEqual([['walk', 5], ['flight', 5]]);

  await page.selectOption('#pl-speed', '4');
  await page.click('#pl-play');
  await expect(page.locator('#pl-play')).toHaveText('❚❚');
  await expect.poll(() => page.inputValue('#pl-seek').then(Number)).toBeGreaterThan(50);
  expect(await page.evaluate(() => (window as any).map.getFilter('tl-line'))).toBeTruthy();
  await page.selectOption('#pl-speed', '64');
  await expect(page.locator('#pl-play')).toHaveText('▶');
  expect(await page.inputValue('#pl-seek')).toBe('1000');
  await expect(page.locator('#pl-date')).toContainText('14:30'); // 12:30 UTC en Madrid
  expect((await drawn(page, 'tl-head'))[0][1]).toEqual([5, 45.7]);

  await page.click('#pl-close');
  await expect(page.locator('#player')).toBeHidden();
  expect(await drawn(page)).toEqual([]);
});

test('cambiar de tema conserva la cronología y se recuerda', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await page.locator('#pl-seek').fill('500');
  const before = await drawn(page, 'tl-head');
  await page.click('[data-panel=settings]');
  await page.click('#panel-body [data-theme=titan]');
  await expect.poll(() => drawn(page).catch(() => [])).toHaveLength(2);
  expect(await drawn(page, 'tl-head')).toEqual(before);
  expect(await page.evaluate(() => (window as any).map.getFilter('tl-line'))).toBeTruthy();
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'titan');
});

test('reimportar enseña los datos nuevos sin recargar', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await importTimeline(page, timeline(48.9));
  await page.click('[data-month="2025-05"]');
  await expect.poll(async () => (await drawn(page))[0][1][0][1]).toBe(48.9);
});

test('los atajos abren paneles, pero Ctrl+C no', async ({ page }) => {
  await page.keyboard.press('Control+c');
  await expect(page.locator('#panel')).toBeHidden();
  for (const [k, title] of [['v', 'Viajes'], ['c', 'Cronos'], ['i', 'Importar'], ['a', 'Ajustes']]) {
    await page.keyboard.press(k);
    await expect(page.locator('#panel-title')).toHaveText(title);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
});

test('los archivos que no valen avisan y no rompen nada', async ({ page }) => {
  await page.click('[data-panel=import]');
  for (const id of ['#f-tl', '#f-trips', '#f-restore']) {
    await page.setInputFiles(id, json('{"a":'));
    await expect(toast(page)).toContainText('No se pudo importar: El archivo no es un JSON válido');
    await page.evaluate(() => { document.querySelector('#toast')!.textContent = ''; });
  }
});

test('viajes: importar, ver en el mapa, copia, borrar y restaurar', async ({ page }) => {
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-trips', json([
    { id: 'p', k: 'city', name: '<img src=x onerror=alert(1)>', cc: 'FR', lat: 48.85, lng: 2.35, y: 2025, m: 5, d: 1, trip: 'a' },
    { id: 'l', k: 'city', name: 'Lyon', cc: 'FR', lat: 45.76, lng: 4.83, y: 2025, m: 5, trip: 'a' }]));
  await expect(toast(page)).toHaveText('2 entradas importadas');
  await expect(page.locator('#hud-stats')).toHaveText('1 viaje1 país');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#b-export')]);
  const copy = await download.path();

  await page.click('[data-panel=trips]');
  await expect(page.locator('.it b')).toHaveText('Lyon · <img src=x onerror=alert(1)>'); // texto, no HTML
  await expect(page.locator('.it small')).toHaveText('mayo 2025 · 1 día');
  await page.click('[data-go="0"]');
  await expect.poll(() => page.evaluate(() => (window as any).map.getZoom()), { timeout: 15_000 }).toBeCloseTo(9, 1);
  await page.click('[data-tl="0"]');
  await expect(toast(page)).toHaveText('Tu cronología no tiene datos de esas fechas');

  await page.click('[data-panel=settings]');
  await page.click('#b-wipe');
  await expect(page.locator('#b-wipe')).toHaveText('¿Seguro? Pulsa otra vez');
  await page.click('#b-wipe');
  await expect(page.locator('#hud-stats')).toContainText('Arrastra tu');

  await page.click('[data-panel=import]');
  await Promise.all([page.waitForEvent('load'), page.setInputFiles('#f-restore', copy)]);
  await expect(page.locator('#hud-stats')).toHaveText('1 viaje1 país');
});

test('arranca aunque los ajustes guardados estén dañados', async ({ page }) => {
  for (const bad of ['{mal', 'null', '{"theme":"toString"}']) {
    await page.evaluate(v => localStorage.setItem('worldbearer-prefs', v), bad);
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'hologram');
  }
});

test('la atribución de OpenStreetMap se ve aunque haya un panel y el reproductor abiertos', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  const a = page.locator('.maplibregl-ctrl-attrib a', { hasText: 'OpenStreetMap' });
  await expect(a).toBeVisible();
  await a.click({ trial: true }); // falla si algo la tapa
});
