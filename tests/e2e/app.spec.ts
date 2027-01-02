import { readFileSync } from 'node:fs';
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
    // en el equipo de quien desarrolla, private/ tiene datos reales: aquí no se leen nunca (private/props/ son modelos 3D)
    await page.route(/\/private\/(?!props\/)/, r => r.fulfill({ contentType: 'text/html', body: '' }));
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
// qué tramos del mes de prueba están encendidos
const lit = (page: Page) => page.evaluate(() => [0, 1].map(id => !!(window as any).map.getFeatureState({ source: 'tl', id })?.on));
const useTheme = async (page: Page, theme: string) => {
  await page.evaluate(t => localStorage.setItem('worldbearer-prefs', JSON.stringify({ theme: t })), theme);
  await page.reload();
  await page.waitForFunction(() => (window as any).map.getLayer('tl-line'));
};
const toast = (page: Page) => page.locator('#toast');
// miden animaciones o paisajes a su ritmo: sin gráfica no llegan, así que GitHub se las salta (playwright.config.ts)
const GPU = { tag: '@gpu' };

test('importa, dibuja el mes y lo reproduce hasta el final', async ({ page }) => {
  await importTimeline(page);
  await expect(page.locator('#hud-stats')).toContainText('1 mes de cronología');
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  const [walk, flight] = await drawn(page);
  expect([walk[0], walk[1].length, flight[0]]).toEqual(['walk', 5, 'flight']);
  expect(flight[1].length).toBeGreaterThan(5); // en arco

  await expect(page.locator('#pl-speed')).toHaveValue('auto-1'); // de fábrica, cada día a su ritmo
  await page.selectOption('#pl-speed', '4');
  await page.click('#pl-play');
  await expect(page.locator('#pl-play')).toHaveAttribute('aria-label', 'Pausar');
  await expect.poll(() => page.inputValue('#pl-seek').then(Number)).toBeGreaterThan(50);
  await expect.poll(() => lit(page)).toEqual([true, false]);
  await page.selectOption('#pl-speed', '64');
  await expect(page.locator('#pl-play')).toHaveAttribute('aria-label', 'Reproducir');
  expect(await page.inputValue('#pl-seek')).toBe('1000');
  await expect(page.locator('#pl-date')).toContainText('14:30'); // 12:30 UTC en Madrid
  expect((await drawn(page, 'tl-now')).at(-1)[1]).toEqual([5, 45.7]);

  expect(await lit(page)).toEqual([true, true]);
  await page.locator('#pl-seek').fill('0'); // hacia atrás se vuelven a apagar
  expect(await lit(page)).toEqual([false, false]);

  await page.click('#pl-close');
  await expect(page.locator('#player')).toBeHidden();
  expect(await drawn(page)).toEqual([]);
});

test('cambiar de tema conserva la cronología y se recuerda', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await page.locator('#pl-seek').fill('800'); // ya en la parada, con el paseo hecho
  const before = await drawn(page, 'tl-now');
  await page.click('#b-theme');
  await page.click('#themes [data-theme=clean]');
  await expect.poll(() => drawn(page).catch(() => [])).toHaveLength(2);
  expect(await drawn(page, 'tl-now')).toEqual(before);
  expect(await lit(page)).toEqual([true, false]);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'clean');
});

test('cambiar de ritmo sigue en el mismo instante y se recuerda', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await page.locator('#pl-seek').fill('200');
  const at = await page.textContent('#pl-date');
  await page.selectOption('#pl-speed', '16');
  await expect(page.locator('#pl-date')).toHaveText(at!);
  await page.selectOption('#pl-speed', 'auto-3');
  await expect(page.locator('#pl-date')).toHaveText(at!);
  await page.reload();
  await expect(page.locator('#pl-speed')).toHaveValue('auto-3');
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
  for (const [k, title] of [['v', 'Viajes'], ['c', 'Cronos'], ['r', 'Resumen'], ['n', 'Añadir'], ['a', 'Ajustes']]) {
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
  await expect(page.locator('.trip b')).toHaveText('Lyon, <img src=x onerror=alert(1)>'); // texto, no HTML
  await expect(page.locator('.trip small')).toHaveText('Franciamayo, 1 día');
  await page.fill('#trip-filter', 'roma');
  await expect(page.locator('#no-match')).toBeVisible();
  await page.fill('#trip-filter', 'FRANCIA');
  await expect(page.locator('.trip')).toBeVisible();
  expect((await drawn(page, 'trips')).length).toBe(2); // un punto por lugar en el globo
  await page.click('[data-go="0"]');
  await expect.poll(() => page.evaluate(() => { // los dos lugares del viaje, a la vista y sin quedar tras el panel
    const m = (window as any).map, right = document.querySelector('#panel')!.getBoundingClientRect().left;
    return !m.isMoving() && m.getZoom() > 5 && [[2.35, 48.85], [4.83, 45.76]].every(p => { const q = m.project(p); return q.x > 0 && q.x < right && q.y > 0 && q.y < innerHeight; });
  })).toBe(true);
  await page.click('[data-tl="0"]');
  await expect(toast(page)).toHaveText('Tu cronología no tiene datos de esas fechas');

  await page.click('[data-panel=settings]');
  await page.click('#b-wipe');
  await expect(page.locator('#b-wipe')).toHaveText('¿Seguro? Pulsa otra vez');
  await page.click('#b-wipe');
  await expect(page.locator('#hud-stats')).toContainText('Importar cronología');

  await page.click('[data-panel=import]');
  await Promise.all([page.waitForEvent('load'), page.setInputFiles('#f-restore', copy)]);
  await expect(page.locator('#hud-stats')).toHaveText('1 viaje1 país');
});

test('arranca aunque los ajustes guardados estén dañados', async ({ page }) => {
  for (const bad of ['{mal', 'null', '{"theme":"toString"}']) {
    await page.evaluate(v => localStorage.setItem('worldbearer-prefs', v), bad);
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'titan');
  }
});

test('la atribución de OpenStreetMap se ve aunque haya un panel y el reproductor abiertos', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  const a = page.locator('.maplibregl-ctrl-attrib a', { hasText: 'OpenStreetMap' });
  await expect(a).toBeHidden(); // a los cinco segundos se recoge
  await page.click('.maplibregl-ctrl-attrib-button');
  await expect(a).toBeVisible();
  await a.click({ trial: true }); // falla si algo la tapa
});

test('Cronos resume el periodo y pinta la cinta con el color de cada medio', async ({ page }) => {
  await useTheme(page, 'hologram');
  await importTimeline(page);
  await page.click('[data-year="2025"]');
  await expect(page.locator('#cr-sum')).toContainText('A pie o en bici');
  await expect(page.locator('#cr-sum')).toContainText('Avión');
  await expect(page.locator('[data-year="2025"]')).toHaveAttribute('aria-pressed', 'true');
  const ends = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('#pl-ribbon')!, g = c.getContext('2d')!;
    return [2, c.width - 3].map(x => [...g.getImageData(x, 5, 1, 1).data].slice(0, 3).join());
  });
  expect(ends).toEqual(['255,228,92', '255,107,240']); // empieza andando y acaba volando
});

test('cerrar el panel en pleno vuelo no deja la cámara a medias', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect.poll(() => page.evaluate(() => (window as any).map.isMoving())).toBe(true);
  await page.click('#panel-close');
  await expect.poll(() => page.evaluate(() => { const m = (window as any).map; return !m.isMoving() && m.getZoom() > 5; })).toBe(true);
});

test('mapa plano, globo entero y halo a la medida del globo', async ({ page }) => {
  await page.keyboard.press('m');
  await expect(page.locator('#b-flat')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#scenery')).toBeHidden();
  await page.keyboard.press('m');
  await page.keyboard.press('g');
  await expect.poll(() => page.evaluate(() => (window as any).map.isMoving())).toBe(false);
  // el borde del globo dibujado (píxeles opacos en la fila del centro) debe coincidir con el radio del escenario
  const { drawnR, sceneR } = await page.evaluate(() => new Promise<any>(ok => {
    const m = (window as any).map;
    m.once('render', () => {
      const gl = m.getCanvas().getContext('webgl2'), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, k = W / innerWidth, y = Math.round(H - m.project(m.getCenter()).y * k), px = new Uint8Array(W * 4);
      gl.readPixels(0, y, W, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 128) n++;
      ok({ drawnR: n / k / 2, sceneR: +/scale\(([\d.]+)/.exec(document.querySelector<HTMLElement>('.stage')!.style.transform)![1] * 100 });
    });
    m.triggerRepaint();
  }));
  expect(Math.abs(drawnR - sceneR)).toBeLessThan(3);
});

test('en móvil el panel sube desde abajo y todo cabe a lo ancho', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#panel')).toBeHidden(); // se cierra solo
  await expect(page.locator('#player')).toBeVisible();
  for (const id of ['#player', '#rail', '#hud', '#mapc']) {
    const b = (await page.locator(id).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
  // de arriba abajo, sin pisarse: título, rótulo del viaje, controles del mapa, reproductor y columna
  await page.evaluate(() => { document.querySelector<HTMLElement>('#caption')!.hidden = false; });
  await expect(page.locator('#hud-stats')).toBeHidden();
  const boxes = await Promise.all(['#hud', '#caption', '#mapc', '#player', '#rail'].map(async s => (await page.locator(s).boundingBox())!));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height);
});

test('en el móvil, lo que pasa en el mapa se ve: el panel que lo pidió se cierra solo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = page.locator('#panel');
  await importTimeline(page, holiday());
  await page.click('[data-month="2025-05"]');
  await expect(panel).toBeHidden(); await expect(page.locator('#player')).toBeVisible();
  await page.click('[data-panel=trips]');
  await page.click('[data-open=found]');
  await page.click('[data-accept="0"]');
  await page.click('[data-panel=trips]'); await expect(page.locator('[data-tl="0"]')).toBeVisible();
  await page.click('[data-tl="0"]');
  await expect(panel).toBeHidden(); await expect(page.locator('#player')).toBeVisible();
  await page.click('[data-panel=trips]');
  await page.click('[data-go="0"]');
  await expect(panel).toBeHidden();
  await page.click('[data-panel=find]');
  await page.fill('#find', 'roma'); await page.locator('#find-res button').first().click();
  await expect(panel).toBeHidden();
  await page.click('[data-panel=theme]'); await page.click('#themes [data-theme=clean]');
  await expect(panel).toBeHidden(); await expect(page.locator('body')).toHaveAttribute('data-theme', 'clean');
});

test('con sitio para los dos, elegir un mes no cierra Cronos', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  await expect(page.locator('#cr-sum h3')).toBeVisible();
});

test('en un móvil estrecho el reproductor no tapa el zoom, y tumbado se llega a Ajustes', async ({ page }) => {
  const box = async (s: string) => (await page.locator(s).boundingBox())!;
  await page.setViewportSize({ width: 320, height: 568 });
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  const m = await box('#mapc'); expect(m.y + m.height).toBeLessThanOrEqual((await box('#player')).y);
  await page.setViewportSize({ width: 844, height: 390 });
  const b = await box('#dock [data-panel=settings]'); expect(b.y + b.height).toBeLessThanOrEqual(390);
});

// radio del globo respecto al que le toca (wholeFrame en camera.ts): 1 es ajustado
const fit = (page: Page) => page.evaluate(() => {
  const r = +/scale\(([\d.]+)/.exec(document.querySelector<HTMLElement>('.stage')!.style.transform)![1] * 100;
  const panel = document.querySelector('#panel')!, right = (panel as HTMLElement).hidden ? 72 : 72 + 392;
  return (window as any).map.isMoving() ? 0 : r / Math.min(0.28 * innerHeight, 0.29 * (innerWidth - right));
});
const settled = (page: Page) => expect.poll(() => fit(page)).toBeCloseTo(1, 2);

test('no se puede alejar más que el globo entero', async ({ page }) => {
  await settled(page);
  await expect(page.locator('#b-out')).toBeDisabled();
  await page.mouse.move(600, 350);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 800);
  await page.waitForTimeout(600);
  await settled(page);
  // tampoco cerca del polo, donde el zoom de MapLibre cuenta distinto
  await page.evaluate(() => (window as any).map.jumpTo({ center: [0, 75], zoom: -2 }));
  await settled(page);
  await page.click('#b-in');
  await expect(page.locator('#b-out')).toBeEnabled();
});

test('el globo entero se reajusta al abrir un panel y al cambiar la ventana', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await settled(page);
  await page.keyboard.press('v');
  await settled(page);
  await page.keyboard.press('Escape');
  await settled(page);
  await page.setViewportSize({ width: 1280, height: 600 });
  await settled(page);
});

test('el mapa plano también tiene tope y volver al globo lo respeta', async ({ page }) => {
  await page.keyboard.press('m');
  await page.evaluate(() => (window as any).map.jumpTo({ zoom: -2 }));
  expect(await page.evaluate(() => 512 * 2 ** (window as any).map.getZoom() / innerHeight)).toBeGreaterThanOrEqual(0.99);
  await page.keyboard.press('m');
  await page.keyboard.press('g');
  await settled(page);
});

test('añadir, corregir, exportar y borrar un viaje', async ({ page }) => {
  await page.click('[data-panel=trips]');
  await page.click('[data-new=trip]');
  await page.click('#edit .pri');
  await expect(page.locator('#f-err')).toContainText('Falta el lugar');
  for (const [q, name] of [['florencia', 'Florencia'], ['bolonia', 'Bolonia']]) {
    await page.fill('#f-q', q);
    await expect(page.locator('#f-res b').first()).toHaveText(name);
    await page.press('#f-q', 'Enter');
  }
  await page.fill('#f-y', '2023'); await page.selectOption('#f-m', '4');
  await page.locator('[data-f=d]').first().fill('3');
  await page.locator('[data-f=note]').first().fill('Con <b>amigos</b>');
  await page.click('#edit .pri');
  await expect(page.locator('.trip b')).toHaveText('Florencia, Bolonia');
  await expect(page.locator('.trip small')).toHaveText('Italiaabril, 3 días');
  expect((await drawn(page, 'trips')).length).toBe(2);

  await page.click('[data-edit="0"]');
  await expect(page.locator('[data-f=note]').first()).toHaveValue('Con <b>amigos</b>');
  await page.locator('[data-rm]').nth(1).click();
  await page.click('#edit .pri');
  await expect(page.locator('.trip b')).toHaveText('Florencia');

  await page.click('[data-tab=places]');
  await expect(page.locator('#panel-body h3')).toHaveText('Italia1 viaje');
  await page.click('[data-at]'); // un solo punto también tiene que llevar hasta allí
  await expect.poll(() => page.evaluate(() => (window as any).map.getZoom())).toBeCloseTo(8, 1);

  await page.click('[data-panel=import]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#b-trips')]);
  expect(download.suggestedFilename()).toBe('atlas-viajes.json');
  const rows = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ k: 'city', name: 'Florencia', cc: 'IT', y: 2023, m: 4, d: 3, note: 'Con <b>amigos</b>' });

  await page.reload(); // sigue ahí al volver a abrir
  await expect(page.locator('#hud-stats')).toContainText('1 viaje');
  await page.click('[data-panel=trips]');
  await page.click('[data-edit="0"]');
  await page.click('#f-del'); await page.click('#f-del');
  await expect(page.locator('#panel-body')).toContainText('Aún no hay viajes');
});

test('dónde he vivido: se apunta, se ve en el globo y sale en Cronos', async ({ page }) => {
  await page.click('[data-panel=trips]');
  await page.click('[data-tab=homes]');
  await page.click('[data-new=home]');
  await page.fill('#f-q', 'soria');
  await page.locator('#f-res button', { hasText: 'Provincia' }).click();
  await page.fill('#f-from', '2025'); await page.selectOption('#f-fm', '3');
  await page.fill('#f-to', '2024');
  await page.click('#edit .pri');
  await expect(page.locator('#f-err')).toContainText('anterior');
  await page.fill('#f-to', '');
  await page.click('#edit .pri');
  await expect(page.locator('.homes .trip')).toHaveText('Soriadesde mar 2025');
  expect((await drawn(page, 'homes')).length).toBe(1);
  await expect(page.locator('#hud-stats')).not.toContainText('viaje1'); // una casa no es un viaje
  await importTimeline(page);
  await expect(page.locator('[data-month="2025-05"]')).toHaveAttribute('title', 'mayo 2025. Vivías en Soria');
});

test('marcar un sitio en el mapa le pone la localidad más cercana', async ({ page }) => {
  await page.click('[data-panel=trips]');
  await page.click('[data-new=trip]');
  await page.evaluate(() => (window as any).map.jumpTo({ center: [2.35, 48.85], zoom: 9 }));
  await page.click('#f-pick');
  const c = await page.evaluate(() => { const m = (window as any).map; return m.project([2.35, 48.85]); });
  await page.mouse.click(c.x, c.y);
  await expect(page.locator('[data-f=name]')).toHaveValue('París');
});

test('cerrar el formulario mientras se marca un sitio deja de marcar', async ({ page }) => {
  await page.click('[data-panel=trips]');
  await page.click('[data-new=trip]');
  await page.click('#f-pick');
  await expect(page.locator('body')).toHaveClass(/picking/);
  await page.click('#panel-close');
  await expect(page.locator('body')).not.toHaveClass(/picking/);
});

test('si una sección se pide dos veces seguidas, queda lo último aunque lo primero tarde más', async ({ page }) => {
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-trips', json([2024, 2025].map(y => ({ id: String(y), k: 'city', name: `viaje${y}`, cc: 'FR', lat: 48, lng: 2, y, m: 5 }))));
  await page.click('[data-panel=year]');
  await expect(page.locator('.years b')).toHaveText('2025');
  // los kilómetros de 2024 tardan en leerse; los de 2025, no
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (k: any) {
      const r = get.call(this, k); if (k !== '2024-05') return r;
      let f: any; Object.defineProperty(r, 'onsuccess', { set(v) { f = v; } });
      r.addEventListener('success', e => setTimeout(() => f.call(r, e), 500));
      return r;
    };
    const b = document.querySelector<HTMLElement>('[data-recap="2024"]')!, body = document.querySelector('#panel-body')!;
    const to = document.createElement('button'); to.dataset.recap = '2025'; body.append(to);
    b.click(); setTimeout(() => to.click(), 100); // el segundo, cuando el primero ya está leyendo
  });
  await page.waitForTimeout(900);
  await expect(page.locator('.years b')).toHaveText('2025');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#b-recap-save')]);
  expect(file.suggestedFilename()).toBe('worldbearer-2025.png');
});

test('al salir de Titán se suelta la gráfica de la figura', async ({ page }) => {
  await expect(page.locator('#scenery-front>canvas')).toHaveClass('on');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const old = await page.evaluateHandle(() => document.querySelector<HTMLCanvasElement>('#scenery-front>canvas')!);
  for (const t of ['clean', 'titan']) await pickTheme(page, t);
  expect(await old.evaluate(c => c.getContext('webgl2')!.isContextLost())).toBe(true);
  await expect(page.locator('#scenery-front>canvas')).toHaveClass('on'); // y al volver, sale otra vez
});

test('el globo se desenrolla poco a poco hasta el mapamundi y vuelve', GPU, async ({ page }) => {
  await page.evaluate(() => {
    const m = (window as any).map, seen: number[] = (window as any).seen = [];
    m.on('render', () => seen.push(m.style.projection.transitionState));
  });
  const run = async (type: string) => {
    await page.evaluate(() => { (window as any).seen.length = 0; });
    await page.keyboard.press('m');
    await expect.poll(() => page.evaluate(() => { const m = (window as any).map; const mid = (window as any).seen.some((k: number) => k > 0.01 && k < 0.99); return (mid ? '' : 'sin mezcla ') + m.style.projection.transitionState + m.getProjection().type; })).toBe(type);
  };
  await run('0mercator');
  await run('1globe');
});

test('ver el globo entero desde el mapa plano vuelve al globo, también de cerca', async ({ page }) => {
  const flat = page.locator('#b-flat'), type = () => page.evaluate(() => (window as any).map.getProjection().type);
  for (const near of [false, true]) {
    await flat.click();
    await expect.poll(type).toBe('mercator');
    if (near) await page.evaluate(() => (window as any).map.jumpTo({ center: [2, 48], zoom: 9, bearing: 40, pitch: 30 }));
    await page.click('#b-home');
    await expect(flat).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(type).not.toBe('mercator');
    await expect(page.locator('#b-out')).toBeDisabled(); // tan lejos como se puede
    await expect.poll(() => page.evaluate(() => { const m = (window as any).map; return [Math.round(m.getCenter().lat), m.getBearing(), m.getPitch()]; })).toEqual([25, 0, 0]);
  }
});

test('los controles del mapa no chocan con el reproductor ni con el panel', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  for (const width of [1920, 1760, 1440, 1280, 1000, 800]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(() => page.evaluate(() => { // hasta que acaba la transición
      const [c, pl, pa] = ['#mapc', '#player', '#panel'].map(s => document.querySelector(s)!.getBoundingClientRect());
      const free = (a: DOMRect, b: DOMRect) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      return free(c, pl) && free(c, pa) && free(pl, pa) && c.left < innerWidth / 4 && c.top >= 0 && pl.left >= 0;
    })).toBe(true);
  }
});

test('bajo el título sale el tema puesto y de qué va', async ({ page }) => {
  await expect(page.locator('#hud-theme')).toHaveText('Titán Un coloso de bronce carga con tu mundo');
  await useTheme(page, 'aurora');
  await expect(page.locator('#hud-theme b')).toHaveText('Aurora');
});

test('Buscar encuentra ciudades y países y lleva hasta ellos; al azar, a un viaje', async ({ page }) => {
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-trips', json([{ id: 'l', k: 'city', name: 'Lyon', cc: 'FR', lat: 45.76, lng: 4.83, y: 2025, m: 5, trip: 'a' }]));
  await expect(toast(page)).toHaveText('1 entrada importada');
  await page.keyboard.press('b');
  await expect(page.locator('#find')).toBeFocused();
  await expect(page.locator('#find')).toHaveValue(''); // la tecla del atajo no se escribe
  const center = () => page.evaluate(() => { const m = (window as any).map, c = m.getCenter(); return m.isMoving() ? null : [Math.round(c.lng), Math.round(c.lat)]; });
  await page.fill('#find', 'lyon');
  await expect(page.locator('#find-res .trip').first()).toContainText('Has ido 1 vez');
  await page.fill('#find', 'florencia');
  await expect(page.locator('#find-res b').first()).toHaveText('Florencia');
  await page.fill('#find', 'japón');
  await expect(page.locator('#find-res b').first()).toHaveText('Japón');
  await page.press('#find', 'Enter');
  await expect.poll(async () => { const c = await center(); return !!c && c[0] > 133 && c[0] < 141 && c[1] > 33 && c[1] < 41; }).toBe(true);
  await page.click('#b-random');
  await expect(toast(page)).toHaveText('Lyon, mayo de 2025');
  await expect.poll(center).toEqual([5, 46]);
  await page.fill('#find', 'xqzxqz');
  await expect(page.locator('#find-res')).toContainText('No encuentro ese sitio');
});

test('Resumen abre el último año con viajes y suma todos; sin datos, invita a añadirlos', async ({ page }) => {
  await page.click('#dock [data-panel=year]');
  await expect(page.locator('#panel-body')).toContainText('Importar mis datos');
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-trips', json([2023, 2024].map(y => ({ id: 'l' + y, k: 'city', name: 'Lyon', cc: 'FR', lat: 45.76, lng: 4.83, y, m: 5, trip: 't' + y }))));
  await expect(toast(page)).toHaveText('2 entradas importadas');
  await page.click('#dock [data-panel=year]');
  await expect(page.locator('.years b')).toHaveText('2024');
  await expect(page.locator('.facts').last()).toContainText('Francia, 2 viajes');
});

test('Contemplar deja solo el globo, centrado, y Esc lo devuelve todo', async ({ page }) => {
  await page.click('#b-zen');
  await expect(page.locator('#rail')).toBeHidden();
  await expect(page.locator('#hud')).toBeHidden();
  const x = () => page.evaluate(() => Math.round(+/translate\(([-\d.]+)px/.exec(document.querySelector<HTMLElement>('.stage')!.style.transform)![1] - innerWidth / 2));
  await expect.poll(x).toBe(0);
  await page.keyboard.press('v');
  await expect(page.locator('#panel')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#rail')).toBeVisible();
  await expect.poll(x).toBe(-36);
  await page.keyboard.press('f');
  await page.click('#b-unzen');
  await expect(page.locator('#hud')).toBeVisible();
});

test('Contemplar: volver a entrar mientras se sale de la pantalla completa no lo cierra', async ({ page }) => {
  // una pantalla completa de mentira que avisa tarde, como en un equipo lento
  await page.evaluate(() => {
    let el: Element | null = null; const later = (to: Element | null) => new Promise<void>(ok => setTimeout(() => { const was = el; el = to; if (was !== to) document.dispatchEvent(new Event('fullscreenchange')); ok(); }, 300));
    Object.defineProperty(document, 'fullscreenElement', { get: () => el });
    document.exitFullscreen = () => later(null); Element.prototype.requestFullscreen = function () { return later(this); };
  });
  const full = () => page.evaluate(() => !!document.fullscreenElement), zen = page.locator('body.zen');
  await page.keyboard.press('f'); await expect.poll(full).toBe(true);
  await page.keyboard.press('f'); await page.keyboard.press('f');
  await page.waitForTimeout(900);
  await expect(zen).toHaveCount(1);
  await page.evaluate(() => document.exitFullscreen()); // salir por el navegador sí lo cierra
  await expect(zen).toHaveCount(0);
  await page.keyboard.press('f'); await page.keyboard.press('f'); // y salir antes de que llegue no la deja puesta
  await page.waitForTimeout(900);
  expect(await full()).toBe(false);
});

test('Ajustes ofrece instalar la app cuando el navegador lo permite', async ({ page }) => {
  await page.click('[data-panel=settings]');
  await expect(page.locator('#b-install')).toHaveCount(0);
  await page.evaluate(() => { const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { (window as any).asked = true; }, userChoice: Promise.resolve({ outcome: 'accepted' }) }); window.dispatchEvent(e); });
  await page.click('#b-install');
  await expect(toast(page)).toHaveText('Worldbearer ya está instalada');
  expect(await page.evaluate(() => (window as any).asked)).toBe(true);
  expect((await (await page.request.get('/manifest.webmanifest')).json()).icons).toHaveLength(2);
});

test('Añadir abre el formulario de viaje', async ({ page }) => {
  await page.click('[data-panel=import]');
  await page.click('#panel-body [data-new=trip]');
  await expect(page.locator('#panel-title')).not.toHaveText('Añadir');
  await expect(page.locator('#panel-body input').first()).toBeVisible();
});

// dónde cae la figura: centro y radio del globo, y si se ve de los codos a la cintura
const framed = (page: Page) => page.evaluate(() => {
  const [, x, y, k] = /translate\(([-\d.]+)px, ?([-\d.]+)px\) scale\(([\d.]+)/.exec(document.querySelector<HTMLElement>('.stage')!.style.transform)!.map(Number), r = k * 100;
  const panel = document.querySelector<HTMLElement>('#panel')!;
  const right = innerWidth - (innerWidth > 760 ? 72 + (panel.hidden ? 0 : 392) : 0);
  if (innerWidth <= 760) return !(window as any).map.isMoving() && r > 0.4 * innerWidth && x - r > 0 && x + r < right && y - r > 0 && y + r < innerHeight - 130; // en el móvil manda el globo
  return !(window as any).map.isMoving() && x - 1.65 * r > -1 && x + 1.65 * r < right + 1 && y - r > 0 && y + 2.07 * r < innerHeight + 3;
});
const isFramed = (page: Page) => expect.poll(() => framed(page)).toBe(true);

test('Atlas se ve hasta la cintura, o el globo bien grande en el móvil, en cualquier ventana y al volver a alejarse', GPU, async ({ page }) => {
  await expect(page.locator('#scenery-front>canvas')).toHaveClass('on');
  for (const [width, height] of [[1440, 860], [1000, 700], [390, 844], [360, 640], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await isFramed(page);
  }
  await page.keyboard.press('v');
  await isFramed(page);
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).map.jumpTo({ center: [2, 48], zoom: 6, padding: { top: 0, left: 0, right: 72, bottom: 96 } }));
  await expect(page.locator('#scenery-front')).toBeHidden(); // de cerca no se dibuja
  await page.mouse.move(600, 350);
  await expect.poll(async () => { await page.mouse.wheel(0, 800); await page.waitForTimeout(700); return page.locator('#b-out').isDisabled(); }, { intervals: [0] }).toBe(true);
  await isFramed(page);
  // ida y vuelta por el mapa plano y por otro tema
  await page.keyboard.press('m'); await page.keyboard.press('m');
  await isFramed(page);
  await page.click('#b-theme');
  await page.click('#themes [data-theme=hologram]');
  await expect(page.locator('#scenery-front>canvas')).toHaveCount(0);
  await landed(page);
  await pickTheme(page, 'titan');
  await landed(page);
  await isFramed(page);
});

test('la cabeza de Atlas tapa el globo, el globo tapa la espalda y todo vuelve si se pierde la gráfica', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const canvas = page.locator('#scenery-front>canvas');
  await expect(canvas).toHaveClass('on');
  await isFramed(page);
  // opacidad de la figura a varias alturas bajo el centro del globo, en radios
  const alpha = () => page.evaluate(() => new Promise<number[]>(ok => {
    const m = (window as any).map, c = document.querySelector<HTMLCanvasElement>('#scenery-front>canvas')!, gl = c.getContext('webgl2')!;
    m.once('render', () => {
      const [, x, y, k] = /translate\(([-\d.]+)px, ?([-\d.]+)px\) scale\(([\d.]+)/.exec(document.querySelector<HTMLElement>('.stage')!.style.transform)!.map(Number), d = c.width / innerWidth;
      ok([-0.3, 1.3, 2.7].map(h => { const px = new Uint8Array(4); gl.readPixels(x * d, c.height - (y + h * k * 100) * d, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[3]; }));
    });
    m.jumpTo({ pitch: m.getPitch() ? 0 : 1 }); // mover la cámara obliga a redibujar
  }));
  const check = async () => { const [world, head, legs] = await alpha(); expect(world).toBeLessThan(120); expect(head).toBe(255); expect(legs).toBe(0); };
  await check();
  await canvas.evaluate(async (c: HTMLCanvasElement) => {
    const x = c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    const back = new Promise(ok => c.addEventListener('webglcontextrestored', ok, { once: true }));
    c.addEventListener('webglcontextlost', () => setTimeout(() => x.restoreContext(), 50), { once: true });
    x.loseContext(); await back;
  });
  // vuelve en cuanto se rehacen los programas y las texturas
  await expect.poll(async () => (await alpha())[1]).toBe(255);
  await check();
});

test('todos los temas ponen el globo en el mismo sitio y del mismo tamaño', GPU, async ({ page }) => {
  const seen: string[] = [];
  await page.click('#b-theme');
  for (const t of ['hologram', 'titan', 'clean']) {
    await pickTheme(page, t);
    await landed(page);
    await settled(page);
    seen.push(await page.evaluate(() => (document.querySelector<HTMLElement>('.stage')!.style.transform.match(/[\d.]+/g)!).map(x => Math.round(+x * 20) / 20).join()));
  }
  expect(new Set(seen).size).toBe(1);
});

// el viaje ha acabado y no ha dejado nada puesto
const landed = async (page: Page) => {
  await expect(page.locator('html')).not.toHaveClass(/voyaging/, { timeout: process.env.CI ? 90_000 : 30_000 });
  await expect(page.locator('#sky')).toHaveCount(0);
  expect(await page.evaluate(() => { const c = (window as any).map.getCanvas().style; return [c.transform, c.opacity, c.mask].join(''); })).toBe('');
};
/** Al elegir un tema el panel se cierra: si hace falta, se vuelve a abrir */
const pickTheme = async (page: Page, t: string) => { if (!(await page.locator('#themes').isVisible())) await page.click('#b-theme'); await page.click(`#themes [data-theme=${t}]`); };
const globeScale = (page: Page) => page.evaluate(() => Number(/scale\(([\d.]+)/.exec((window as any).map.getCanvas().style.transform)?.[1] ?? 1));

test('cambiar de tema es un viaje: el globo se aleja, se llega al nuevo, aguanta clics seguidos y luego sigue girando', GPU, async ({ page }) => {
  const root = page.locator('html'), body = page.locator('body');
  await page.click('#b-theme');
  await pickTheme(page, 'hologram');
  await expect(root).toHaveClass(/voyaging/);
  await expect(body).toHaveAttribute('data-theme', 'titan'); // aún no: se cambia cuando no se ve
  await expect.poll(() => globeScale(page), { intervals: [30] }).toBeLessThan(0.5);
  await pickTheme(page, 'clean'); // sin esperar a que acabe el anterior
  await expect(body).toHaveAttribute('data-theme', 'hologram');
  await landed(page);
  await expect(body).toHaveAttribute('data-theme', 'clean');
  await pickTheme(page, 'titan');
  await expect(page.locator('#panel')).toBeHidden(); // se cierra solo, sin cortar el viaje
  await expect(root).toHaveClass(/voyaging/);
  await landed(page);
  await expect(body).toHaveAttribute('data-theme', 'titan');
  await expect(page.locator('#scenery-front>canvas')).toHaveClass('on');
  await isFramed(page);
  const a = await lng(page);
  await expect.poll(() => lng(page)).toBeGreaterThan(a + 0.3);
});

test('el viaje entre temas se corta al tocar el mapa y no se ve con animaciones reducidas ni en el mapa plano', async ({ page }) => {
  const root = page.locator('html'), body = page.locator('body');
  await page.click('#b-theme');
  await pickTheme(page, 'clean');
  await expect(root).toHaveClass(/voyaging/);
  await page.mouse.click(300, 500);
  await landed(page);
  await expect(body).toHaveAttribute('data-theme', 'clean');
  await page.keyboard.press('m');
  await expect.poll(() => page.evaluate(() => (window as any).map.getProjection().type)).toBe('mercator');
  await pickTheme(page, 'titan');
  await expect(body).toHaveAttribute('data-theme', 'titan');
  await expect(root).not.toHaveClass(/voyaging/);
  await page.keyboard.press('m');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // quien no quiere animaciones, no las ve
  await pickTheme(page, 'hologram');
  await expect(body).toHaveAttribute('data-theme', 'hologram');
  await expect(root).not.toHaveClass(/voyaging/);
});

test('cambiar de tema mirando algo de cerca vuelve al mismo sitio', async ({ page }) => {
  await page.evaluate(() => (window as any).map.jumpTo({ center: [2, 48], zoom: 9, pitch: 30, padding: { top: 0, left: 0, right: 72, bottom: 96 } }));
  await page.click('#b-theme');
  await expect.poll(() => page.evaluate(() => (window as any).map.isMoving())).toBe(false);
  await pickTheme(page, 'clean');
  await expect.poll(() => page.evaluate(() => (window as any).map.getZoom()), { intervals: [100] }).toBeLessThan(4);
  await landed(page);
  await expect.poll(() => page.evaluate(() => { const m = (window as any).map, c = m.getCenter(); return [c.lng, c.lat, m.getZoom(), m.getPitch()].map((x: number) => +x.toFixed(2)); })).toEqual([2, 48, 9, 30]);
});

test('cambiar de tema con el panel tapando medio mapa deja lo que se miraba en el centro del hueco libre', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => (window as any).map.jumpTo({ center: [2, 48], zoom: 9 }));
  await pickTheme(page, 'clean');
  await expect(page.locator('html')).toHaveClass(/voyaging/);
  await landed(page);
  await expect.poll(() => page.evaluate(() => { const m = (window as any).map; return [m.isMoving(), m.getPadding().bottom]; })).toEqual([false, 130]); // el del panel cerrado
});

test('sin la figura de Atlas también se llega a Titán', async ({ page }) => {
  const bad: string[] = [];
  page.on('console', m => { if (m.type() === 'warning' && m.text().includes('figura')) bad.push(m.text()); });
  await useTheme(page, 'clean');
  await page.route('**/props/atlas.bin*', r => r.fulfill({ status: 200, body: 'roto' }));
  await page.click('#b-theme');
  await pickTheme(page, 'titan');
  await landed(page);
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'titan');
  await expect(page.locator('#scenery-front>canvas')).not.toHaveClass('on');
  expect(bad).toHaveLength(1);
});

const lng = (page: Page) => page.evaluate(() => (window as any).map.getCenter().lng);

test('el globo gira solo, se para al cogerlo y sigue a los 5 segundos', GPU, async ({ page }) => {
  const a = await lng(page);
  await expect.poll(() => lng(page)).toBeGreaterThan(a + 1);
  await page.click('[data-panel=trips]'); // usar un panel no lo para
  await expect.poll(() => page.evaluate(() => (window as any).map.isMoving())).toBe(false);
  const b = await lng(page);
  await expect.poll(() => lng(page), { timeout: 4000 }).toBeGreaterThan(b + 0.3);
  await page.mouse.move(400, 350);
  await page.mouse.down();
  const c = await lng(page);
  await page.waitForTimeout(6000); // mientras lo tengas cogido, quieto
  expect(await lng(page)).toBe(c);
  await page.mouse.up();
  await page.waitForTimeout(3500);
  expect(await lng(page)).toBe(c);
  await expect.poll(() => lng(page)).toBeGreaterThan(c + 0.3);
});

test('dónde estoy: pide permiso, baja hasta allí y lo señala', async ({ page, context }) => {
  await page.click('#b-me');
  await expect(toast(page)).toContainText('No tengo permiso para ver tu ubicación');
  await expect(page.locator('#b-me')).toBeEnabled();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 48.86, longitude: 2.35, accuracy: 30 });
  await page.click('#b-me');
  await expect.poll(() => page.evaluate(() => { const m = (window as any).map, c = m.getCenter(); return !m.isMoving() && [m.getZoom(), c.lng, c.lat].map(x => x.toFixed(2)).join(); })).toBe('14.00,2.35,48.86');
  await expect(page.locator('.me')).toBeVisible();
  await page.click('#b-home'); // y el globo entero vuelve, con la señal puesta
  await settled(page);
  await expect(page.locator('.me')).toHaveCount(1);
  const button = page.locator('#b-me'), me = page.locator('.me');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click(); // el mismo botón la quita
  await expect(me).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(me).toHaveCount(1);
  await page.click('#b-theme');
  await pickTheme(page, 'clean'); // y no se va de viaje a otro tema
  await expect(me).toHaveCount(0);
  await landed(page);
  await expect(me).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

// lo que hay pintado en un fondo que se mueve: una huella y su luz media. Solo se puede leer justo al pintarse
const backdrop = (page: Page) => page.evaluate(() => new Promise<{ light: number; print: string }>(ok => {
  const src = document.querySelector<HTMLCanvasElement>('#backdrop canvas')!, gl = src.getContext('webgl2')!, real = gl.drawArrays;
  gl.drawArrays = (...a) => {
    real.apply(gl, a);
    if (gl.getParameter(gl.FRAMEBUFFER_BINDING)) return; // aún no es la pantalla
    gl.drawArrays = real;
    const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 160; c.height = 100;
    x.fillRect(0, 0, 160, 100); x.drawImage(src, 0, 0, 160, 100);
    const d = x.getImageData(0, 0, 160, 100).data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    ok({ light: sum / 48000, print: c.toDataURL() });
  };
}));

for (const [t, light] of [['navigator', 60], ['forge', 60], ['ukiyo', 230], ['aurora', 60], ['dunes', 70]] as const) {
  test(`${t}: pinta su paisaje, se mueve y adorna el globo si le toca`, GPU, async ({ page }) => {
    const bad: string[] = [];
    page.on('console', m => { if (m.type() === 'warning') bad.push(m.text()); });
    await useTheme(page, t);
    await expect(page.locator('#backdrop canvas').first()).toHaveClass('on');
    const a = await backdrop(page);
    expect(a.light).toBeGreaterThan(3); expect(a.light).toBeLessThan(light);
    await page.waitForTimeout(400);
    expect((await backdrop(page)).print).not.toBe(a.print);
    if (t === 'navigator') await expect.poll(() => page.evaluate(() => !!(window as any).map.getLayer('decor'))).toBe(true);
    expect(bad.filter(m => /fondo|adornos/.test(m))).toEqual([]);
  });
}

test('al cambiar de tema, el fondo nuevo ya está listo cuando se pone: no se compila a la vez que se repinta la interfaz', GPU, async ({ page }) => {
  await page.click('#b-theme');
  await page.evaluate(() => {
    const w = window as any; w.linked = [];
    const real = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (p) { if ((this.canvas as HTMLElement).closest('#backdrop')) w.linked.push(document.body.dataset.theme); return real.call(this, p); };
  });
  await pickTheme(page, 'forge');
  await landed(page);
  const linked = await page.evaluate(() => (window as any).linked as string[]);
  expect(linked.length).toBeGreaterThan(2);
  expect(linked).not.toContain('forge'); // todo se pidió con el tema de antes todavía puesto
});

/** Cuánto pinta el lienzo de los modelos 3D (en miles de puntos) y qué ha pintado */
const props = (page: Page) => page.evaluate(() => new Promise<{ solid: number; print: string }>(ok => {
  const src = document.querySelectorAll<HTMLCanvasElement>('#backdrop canvas')[1], gl = src.getContext('webgl2')!, real = gl.clearColor;
  const read = () => { const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 320; c.height = 200; x.drawImage(src, 0, 0, 320, 200); const d = x.getImageData(0, 0, 320, 200).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; ok({ solid: n / 64, print: c.toDataURL() }); };
  gl.clearColor = (...a) => { real.apply(gl, a); gl.clearColor = real; queueMicrotask(read); }; // al acabar este fotograma, antes de que se borre
}));

for (const t of ['navigator', 'forge', 'ukiyo', 'clean']) {
  test(`${t}: sus modelos 3D cargan, se ven y se mueven`, async ({ page }) => {
    const bad: string[] = [];
    page.on('console', m => { if (m.type() === 'warning') bad.push(m.text()); });
    await useTheme(page, t);
    await expect(page.locator('#backdrop canvas').nth(1)).toHaveClass('on');
    const a = await props(page);
    expect(a.solid).toBeGreaterThan(t === 'clean' ? 0.3 : 5); expect(a.solid).toBeLessThan(200); // el protagonista es el globo
    await page.waitForTimeout(400);
    expect((await props(page)).print).not.toBe(a.print);
    expect(bad.filter(m => /fondo/.test(m))).toEqual([]);
  });
}

test('un tema guardado que ya no existe no rompe nada: sale el de siempre', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('worldbearer-prefs', '{"theme":"neon"}'));
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'titan');
});

test('el paisaje se pinta una vez, se rehace si cambia la ventana, y apuntar a una tarjeta adelanta el suyo', GPU, async ({ page }) => {
  await page.evaluate(() => {
    const w = window as any, real = WebGL2RenderingContext.prototype.texStorage2D; w.baked = [];
    WebGL2RenderingContext.prototype.texStorage2D = function (...a) { if ((this.canvas as HTMLElement).closest?.('#backdrop') && a[3] !== 256) w.baked.push(document.body.dataset.theme); return real.apply(this, a); };
  });
  const baked = () => page.evaluate(() => (window as any).baked.length as number), now = await page.evaluate(() => document.body.dataset.theme);
  await page.click('#b-theme');
  await page.hover('#themes [data-theme=aurora]');
  await expect.poll(baked).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).baked[0])).toBe(now); // aún sin pulsar
  await pickTheme(page, 'aurora');
  await landed(page);
  const once = await baked();
  await page.click('#b-theme'); // el globo se mueve de sitio, y el paisaje con él
  await page.waitForTimeout(500);
  expect(await baked()).toBe(once);
  await page.setViewportSize({ width: 1000, height: 640 });
  await expect.poll(baked).toBeGreaterThan(once);
});

test('el panel Tema nombra a los autores de los modelos 3D, con su licencia', async ({ page }) => {
  await page.click('#b-theme');
  await page.getByText('Autores de los modelos 3D').click();
  const box = page.locator('.credits');
  await expect(box.locator('li').first()).toBeVisible();
  for (const by of ['Matthew Collings', 'Bazylonator', 'CgRam', 'Wabbaboy']) await expect(box).toContainText(by);
  await expect(box.locator('a[href*="creativecommons.org/licenses/by/4.0"]')).toBeVisible();
});

test('un tema sin modelos no gasta un lienzo en ellos, y al volver a uno que sí tiene, salen', GPU, async ({ page }) => {
  await useTheme(page, 'aurora');
  await expect(page.locator('#backdrop canvas').first()).toHaveClass('on');
  await expect(page.locator('#backdrop canvas').nth(1)).toBeHidden();
  await useTheme(page, 'forge');
  await expect(page.locator('#backdrop canvas').nth(1)).toHaveClass('on');
});

test('se llega a un tema con paisaje y el globo queda en su sitio', GPU, async ({ page }) => {
  await page.click('#b-theme');
  await pickTheme(page, 'ukiyo');
  await landed(page);
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'ukiyo');
  await expect(page.locator('#backdrop canvas').first()).toHaveClass('on');
  await isFramed(page);
});

test('cada tema tiene su fondo, más oscuro que el globo; se mueve salvo que se pida calma y no estorba de cerca', async ({ page }) => {
  for (const t of ['titan', 'hologram']) {
    await useTheme(page, t);
    await expect(page.locator('#backdrop canvas').first()).toHaveClass('on');
    const a = await backdrop(page);
    expect(a.light).toBeGreaterThan(3); expect(a.light).toBeLessThan(60);
    await page.waitForTimeout(400);
    expect((await backdrop(page)).print).not.toBe(a.print);
  }
  await page.evaluate(() => (window as any).map.jumpTo({ center: [2, 48], zoom: 8 }));
  await expect(page.locator('#backdrop')).toBeHidden();
  // con las animaciones reducidas se pinta, pero quieto
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('#backdrop canvas').first()).toHaveClass('on');
  const frames = await page.evaluate(() => new Promise<number>(ok => {
    const gl = document.querySelector<HTMLCanvasElement>('#backdrop canvas')!.getContext('webgl2')!, real = gl.drawArrays.bind(gl); let n = 0;
    gl.drawArrays = (...a) => { n++; real(...a); };
    setTimeout(() => ok(n), 600);
  }));
  expect(frames).toBe(0);
});

test('un corte de red no deja huecos: las teselas que fallan se vuelven a pedir', async ({ page }) => {
  await page.evaluate(async () => {
    const w = window as any, real = w.fetch.bind(w); w.offline = true; w.failed = 0;
    w.map.on('error', () => w.failed++);
    w.fetch = (url: any, o: any) => String(url).endsWith('.pbf') && w.offline ? Promise.reject(new TypeError('sin red')) : real(url, o);
    w.map.jumpTo({ center: [10, 45], zoom: 6 });
  });
  const states = () => page.evaluate(() => { const m = (window as any).map.style.tileManagers.omt; return m.getIds().map((i: string) => m.getTileByID(i).state); });
  await expect.poll(states).toContain('errored');
  expect(await page.evaluate(() => { const w = window as any; w.offline = false; return w.failed; })).toBeGreaterThan(0);
  await expect.poll(async () => { const s = await states(); return s.length > 0 && s.every((x: string) => x === 'loaded'); }, { timeout: 15_000 }).toBe(true);
});

test('mientras llega el mapa, el mar es mar y no un rectángulo de tierra', async ({ page }) => {
  // retenidas desde antes de cargar la página: una tesela de las de lejos que se cuele ya taparía el mar
  let release = () => {}; const gate = new Promise<void>(r => { release = r; });
  await page.route('**/*.pbf', async r => { await gate; await r.fulfill({ status: 200, body: '' }); });
  await useTheme(page, 'titan');
  await page.evaluate(() => (window as any).map.jumpTo({ center: [-30, 40], zoom: 8 })); // en mitad del Atlántico
  const colour = () => page.evaluate(() => new Promise<number[]>(done => {
    const m = (window as any).map;
    m.once('render', () => {
      const gl: WebGL2RenderingContext = m.painter.context.gl, px = new Uint8Array(4);
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); done([...px.slice(0, 3)]);
    });
    m.triggerRepaint();
  }));
  await expect.poll(colour).toEqual([82, 63, 40]);
  // al llegar la tesela (aquí vacía, o sea, sin agua) manda ella: su suelo tapa el mar de base
  release();
  await expect.poll(colour).toEqual([150, 121, 79]);
});

// Datos inventados: alguien de Lyon que pasa unos días en Roma y Florencia
const holiday = () => {
  const LYON = [45.76, 4.84], ROMA = [41.89, 12.49], FLORENCIA = [43.77, 11.25], ll = ([a, b]: number[]) => `${a}°, ${b}°`, at = (d: number, h: number) => new Date(Date.UTC(2025, 4, d, h)).toISOString();
  const stay = (a: string, b: string, p: number[], semanticType = 'UNKNOWN') => ({ startTime: a, endTime: b, visit: { topCandidate: { semanticType, placeLocation: { latLng: ll(p) } } } });
  const go = (a: string, b: string, p: number[], q: number[], type: string) => ({ startTime: a, endTime: b, activity: { start: { latLng: ll(p) }, end: { latLng: ll(q) }, distanceMeters: 1, topCandidate: { type } } });
  return json({ semanticSegments: [
    stay(at(1, 0), at(10, 8), LYON, 'HOME'), go(at(10, 9), at(10, 11), LYON, ROMA, 'FLYING'), stay(at(10, 12), at(12, 9), ROMA),
    go(at(12, 10), at(12, 12), ROMA, FLORENCIA, 'IN_TRAIN'), stay(at(12, 13), at(14, 9), FLORENCIA), go(at(14, 10), at(14, 16), FLORENCIA, LYON, 'IN_TRAIN'), stay(at(14, 17), at(28, 8), LYON, 'HOME'),
  ] });
};
const glow = (page: Page, id: string) => page.evaluate(i => (window as any).map.getFeatureState({ source: 'world', id: i }).v ?? 0, id);

test('encuentra viajes en la cronología, se añaden y colorean su país', async ({ page }) => {
  await importTimeline(page, holiday());
  expect(await glow(page, 'IT')).toBe(0);
  await page.click('[data-panel=trips]');
  await page.click('#found button');
  await expect(page.locator('.trip b')).toHaveText('Roma, Florencia');
  await expect(page.locator('.trip small')).toContainText('4 noches');
  await page.click('[data-accept=all]');
  await expect(page.locator('.trip b')).toHaveText('Roma, Florencia');
  await expect(page.locator('.trip small')).toHaveText('Italiamayo, 5 días');
  await expect(page.locator('#found')).toBeHidden(); // no se ofrece dos veces
  expect(await glow(page, 'IT')).toBe(1);

  await page.click('[data-tl="0"]'); // las fechas son las del viaje, no el mes entero
  await expect(page.locator('#cr-sum')).toContainText('3 días con recorridos');
  await page.click('#pl-close');
  await page.click('[data-panel=settings]');
  const shown = () => page.evaluate(() => (window as any).map.getLayoutProperty('visited-near', 'visibility'));
  expect(await shown()).toBe('visible');
  await page.uncheck('#p-visited');
  expect(await shown()).toBe('none');
  await useTheme(page, 'clean'); // un estilo nuevo vuelve a pintarlo
  await expect.poll(() => glow(page, 'IT')).toBe(1);
});

test('un viaje descartado no vuelve a salir', async ({ page }) => {
  await importTimeline(page, holiday());
  await page.click('[data-panel=trips]'); await page.click('#found button');
  await page.click('[data-dismiss="0"]');
  await expect(page.locator('#panel-body')).toContainText('No queda ningún viaje por revisar');
  await page.reload();
  await page.click('[data-panel=trips]');
  await expect(page.locator('#panel-body')).toContainText('Aún no hay viajes');
  await page.waitForTimeout(800);
  await expect(page.locator('#found')).toBeHidden();
});

test('pasar por un país visitado dice cuánto has ido y pulsarlo enseña sus lugares', async ({ page }) => {
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-trips', json([
    { id: '1', k: 'city', name: 'Burgos', cc: 'ES', prov: '09', lat: 42.34, lng: -3.7, y: 2023, m: 3, trip: 'a' }, { id: '2', k: 'city', name: 'Burgos', cc: 'ES', prov: '09', lat: 42.34, lng: -3.7, y: 2025, m: 3, trip: 'b' },
    { id: '3', k: 'city', name: 'Pisa', cc: 'IT', lat: 43.7, lng: 10.4, y: 2024, m: 3, trip: 'c' }]));
  await expect.poll(() => glow(page, 'ES-09')).toBe(1);
  expect(await glow(page, 'IT')).toBeLessThan(1); // más ido, más encendido
  await page.click('#panel-close');
  const over = async (lng: number, lat: number, zoom: number) => {
    await page.evaluate(([x, y, z]) => { const m = (window as any).map; m.stop(); m.jumpTo({ center: [x, y], zoom: z }); return m.once('idle'); }, [lng, lat, zoom]);
    const c = await page.evaluate(([x, y]) => (window as any).map.project([x, y]), [lng, lat]);
    await page.mouse.move(c.x + 3, c.y); await page.mouse.move(c.x, c.y); return c;
  };
  await over(-3.6, 42.9, 6);
  await expect(page.locator('.tip')).toHaveText('Burgos · 2 viajes (2023, 2025)');
  const c = await over(-3.7, 40.4, 4);
  await expect(page.locator('.tip')).toHaveText('España · 2 viajes (2023, 2025)');
  await page.mouse.click(c.x, c.y);
  await expect(page.locator('#panel-title')).toHaveText('Viajes');
  await expect(page.locator('.trip:visible b')).toHaveText('Burgos');
});

test('en un viaje, Cronos dice dónde estás y qué día es', async ({ page }) => {
  await importTimeline(page, holiday());
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#caption')).toBeHidden();
  await page.locator('#pl-seek').fill('80');
  await expect(page.locator('#caption b')).toHaveText('Lyon → Roma');
  await expect(page.locator('#caption span')).toHaveText('sábado, 10 de mayo · día 1 de 5');
  await page.locator('#pl-seek').fill('1000');
  await expect(page.locator('#caption b')).toHaveText('Florencia → Lyon');
  await expect(page.locator('#caption span')).toContainText('día 5 de 5');
  expect((await drawn(page))[0][1].length).toBeGreaterThan(40); // el vuelo, en arco
  await page.click('#pl-close');
  await expect(page.locator('#caption')).toBeHidden();
});

test('el resumen del año se ve y se guarda como imagen', async ({ page }) => {
  await importTimeline(page, holiday());
  await page.click('[data-panel=trips]'); await page.click('#found button'); await page.click('[data-accept=all]');
  await page.click('[data-recap="2025"]');
  await expect(page.locator('#recap')).toHaveAttribute('aria-label', 'Resumen de 2025: 1 viaje, 1 país, 2 lugares, 5 días fuera');
  await expect(page.locator('.facts').first()).toContainText('En movimiento');
  await expect(page.locator('.facts').last()).toContainText('Viajes1'); // y debajo, todos los años juntos
  await expect.poll(() => page.evaluate(() => (document.querySelector('#recap') as HTMLCanvasElement).getContext('2d')!.getImageData(540, 560, 1, 1).data[3])).toBe(255);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#b-recap-save')]);
  expect(d.suggestedFilename()).toBe('worldbearer-2025.png');
});

// Dos calles inventadas que doblan en esquina entre los puntos del paseo de prueba
const street = { type: 'way', id: 1, tags: { highway: 'residential' }, nodes: [1, 2, 3, 4, 5],
  geometry: [[48.858, 2.2945], [48.858, 2.3376], [48.8606, 2.3376], [48.853, 2.3376], [48.853, 2.3499]].map(([lat, lon]) => ({ lat, lon })) };
const overpass = async (page: Page, reply: () => unknown = () => ({ elements: [street] })) => {
  const asked: string[] = [];
  await page.route(/\/api\/interpreter$/, r => { asked.push(decodeURIComponent(r.request().postData() ?? '')); return r.fulfill({ json: reply() }); });
  return asked;
};
const corner = async (page: Page) => (await drawn(page))[0]?.[1].some(([x, y]: number[]) => Math.abs(x - 2.3376) < 1e-4 && Math.abs(y - 48.858) < 1e-4);

test('por las calles: pide permiso, dobla las esquinas, se recuerda y se quita', async ({ page }) => {
  const asked = await overpass(page);
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await page.click('#pl-streets');
  await expect(page.locator('#streets')).toContainText('no tus recorridos ni las fechas');
  await page.click('[data-streets=no]');
  await expect(page.locator('#streets')).toBeHidden();
  expect(asked).toEqual([]); // sin permiso no sale nada

  await page.fill('#pl-seek', '300');
  const date = await page.textContent('#pl-date');
  await page.click('#pl-streets');
  await page.click('[data-streets=on]');
  await expect.poll(() => corner(page)).toBe(true);
  await expect(page.locator('#streets')).toBeHidden();
  await expect(page.locator('#pl-streets')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.textContent('#pl-date')).toBe(date); // en el mismo momento que antes
  expect((await drawn(page)).map((f: any) => f[0])).toEqual(['walk', 'flight']);
  // solo recuadros enteros de 0,02°: ningún punto
  const boxes = asked.join().match(/\(-?[\d.]+(,-?[\d.]+){3}\)/g)!;
  expect(boxes.length).toBeGreaterThan(0);
  for (const v of boxes.join().match(/[\d.]+/g)!) expect(Math.abs(+v * 50 - Math.round(+v * 50))).toBeLessThan(1e-6);
  expect(asked.join()).not.toContain('2.2945');

  // al volver sale ya colocado y sin pedir nada
  const n = asked.length;
  await page.reload();
  await page.waitForFunction(() => (window as any).map.getLayer('tl-line'));
  await page.click('[data-panel=cronos]');
  await page.click('[data-month="2025-05"]');
  await expect.poll(() => corner(page)).toBe(true);
  expect(asked.length).toBe(n);

  await page.click('#pl-streets');
  await expect.poll(() => corner(page)).toBe(false);
  await expect(page.locator('#pl-streets')).toHaveAttribute('aria-pressed', 'false');
});

test('por las calles: se puede parar a medias y seguir luego', async ({ page }) => {
  let ok = false;
  await overpass(page, () => ok ? { elements: [street] } : { remark: 'runtime error', elements: [] });
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await page.click('#pl-streets');
  await page.click('[data-streets=on]');
  await expect(page.locator('#streets')).toContainText('Descargando las calles');
  await page.click('[data-streets=stop]');
  await expect(page.locator('#streets')).toBeHidden();
  await expect(page.locator('#pl-streets')).toHaveAttribute('aria-pressed', 'false');
  ok = true;
  await page.click('#pl-streets');
  await expect.poll(() => corner(page)).toBe(true);
});

test('el tema se cambia desde la columna, sin abrir Ajustes', async ({ page }) => {
  const box = page.locator('#themes'), button = page.locator('#b-theme');
  await page.keyboard.press('t');
  await expect(page.locator('#panel-title')).toHaveText('Tema');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(box.locator('button')).toHaveText([/^Titán./, /^Holograma./, /^Espacio./, /^Navegante./, /^Forja./, /^Ukiyo-e./, /^Aurora./, /^Dunas./]); // nombre y, debajo, de qué va
  // una captura por tema, una debajo de otra
  await expect.poll(() => box.locator('img').evaluateAll(L => L.map(i => (i as HTMLImageElement).naturalWidth))).toEqual(Array(8).fill(696));
  const tops = await box.locator('button').evaluateAll(L => L.map(b => b.getBoundingClientRect()).map(b => [b.left, b.top]));
  expect(new Set(tops.map(t => t[0])).size).toBe(1);
  expect(tops.every((t, i) => !i || t[1] > tops[i - 1][1])).toBe(true);
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await page.click('[data-panel=settings]');
  await expect(page.locator('#panel-body')).toContainText('Accesibilidad');
  await expect(page.locator('#panel-body [data-theme]')).toHaveCount(0);
});

const label = (page: Page) => page.evaluate(() => { const m = (window as any).map; return m.getLayer('places') && [m.getLayoutProperty('places', 'text-size')[3], m.getPaintProperty('places', 'text-color'), m.getPaintProperty('tl-line', 'line-color')[7]]; });
test('accesibilidad: texto grande, contraste, colores y sin animaciones, y se recuerda', async ({ page }) => {
  await page.click('[data-panel=settings]');
  const was = (await page.locator('#rail').boundingBox())!.width;
  await page.check('[name=p-text][value="1.3"]');
  expect((await page.locator('#rail').boundingBox())!.width).toBeCloseTo(was * 1.3, 0);
  await page.check('#p-contrast');
  await page.check('#p-safe');
  await expect.poll(() => label(page)).toEqual([13 * 1.3, '#ffffff', '#56b4e9']);
  await expect.poll(() => page.evaluate(() => (window as any).map.getPadding().right)).toBe(Math.round(1.3 * (72 + 392)));
  await page.check('#p-calm');
  await expect(page.locator('#p-rot')).toBeDisabled();
  await page.click('#panel-close');
  await page.click('#b-theme');
  await pickTheme(page, 'clean');
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'clean'); // sin viaje
  await expect(page.locator('html')).not.toHaveClass(/voyaging/);
  await page.click('#b-in');
  expect(await page.evaluate(() => (window as any).map.isMoving())).toBe(false); // directo
  await page.reload();
  await page.waitForFunction(() => (window as any).map.getLayer('tl-line'));
  expect(await label(page)).toEqual([13 * 1.3, '#ffffff', '#56b4e9']);
  await expect(page.locator('html')).toHaveClass(/calm/);
});

test('con el texto muy grande todo cabe también en el móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem('worldbearer-prefs', '{"text":1.3}'));
  await page.reload();
  await page.waitForFunction(() => (window as any).map.getLayer('tl-line'));
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#player')).toBeVisible();
  const fits = (s: string) => expect.poll(async () => { const b = (await page.locator(s).boundingBox())!; return [s, b.x >= 0, b.x + b.width <= 390.5, b.y + b.height <= 844.5]; }).toEqual([s, true, true, true]);
  for (const s of ['#rail', '#dock button:last-child', '#player', '#pl-close', '#mapc']) await fits(s);
  await page.click('#b-theme');
  for (const s of ['#panel', '#themes button:first-child img']) await fits(s);
});

test('el interruptor de las calles está también en Ajustes', async ({ page }) => {
  await overpass(page);
  await importTimeline(page);
  await page.click('[data-month="2025-05"]');
  await page.click('[data-panel=settings]');
  await page.check('#p-streets');
  await expect.poll(() => corner(page)).toBe(true);
  await page.click('#pl-streets');
  await expect(page.locator('#p-streets')).not.toBeChecked();
});

test('abrir un panel mientras el globo se recoloca no bloquea el mapa', async ({ page }) => {
  await page.waitForFunction(() => (window as any).map?.loaded());
  await page.evaluate(async () => {
    const map = (window as any).map, frames = async (n: number) => { while (n--) await new Promise(requestAnimationFrame); };
    // como al alejar a mano hasta el tope: el mundo entero, pero con el encuadre de cerca, así que se recoloca solo
    map.jumpTo({ padding: { ...map.getPadding(), bottom: 0 } });
    await frames(4);
    document.querySelector<HTMLElement>('[data-panel=find]')!.click();
    await frames(4);
    map.jumpTo({ zoom: 5 }); // si había dos animaciones a la vez, solo se para una y la otra rompe el mapa
    await frames(4);
    map.easeTo({ zoom: 6, duration: 100 });
  });
  // sin gráfica, un fotograma puede tardar más de un segundo; si el mapa se bloquea, no llega nunca
  await expect.poll(() => page.evaluate(() => (window as any).map.getZoom())).toBeCloseTo(6);
});

test('apoyar el proyecto: en la columna y en Ajustes; en el móvil, solo en Ajustes', async ({ page }) => {
  const heart = page.locator('#b-support');
  await expect(heart).toHaveText('Apoyar');
  await expect(heart).toHaveAttribute('href', 'https://github.com/sponsors/Omitg24');
  await page.click('[data-panel=settings]');
  await expect(page.locator('#panel-body a[href="https://github.com/sponsors/Omitg24"]')).toHaveText('apoyarlo en GitHub Sponsors');
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(heart).toBeHidden();
});

test('el idioma se cambia en Ajustes: todo cambia, los datos siguen ahí y se recuerda', async ({ page }) => {
  await importTimeline(page);
  await page.click('[data-panel=settings]');
  await page.click('[data-open=language]');
  await expect(page.locator('#langs button')).toHaveCount(6);
  await expect(page.locator('[data-lang=es]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-lang=en]');
  // tras recargar se vuelve al mismo panel, ya en inglés
  await expect(page.locator('#panel-title')).toHaveText('Language');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#hud-stats')).toContainText('1 month of timeline');
  await expect(page.locator('#hud-theme')).toContainText('Titan');
  await expect(page.locator('#dock [data-panel=trips]')).toHaveText('Trips');
  await expect(page.locator('#b-me')).toHaveAttribute('title', 'Where am I (U)');
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as any).map.getStyle()?.layers) ?? '')).toContain('name:en'); // el estilo puede tardar en cargar
  await page.click('[data-panel=cronos]');
  await page.click('[data-month="2025-05"]');
  await expect(page.locator('#cr-sum')).toContainText('May 2025');
  await expect(page.locator('#cr-sum')).toContainText('1 day with routes');
  await page.click('[data-panel=find]');
  await page.fill('#find', 'florence');
  await expect(page.locator('#find-res b').first()).toHaveText('Florence');
  await page.fill('#find', 'spain');
  await expect(page.locator('#find-res b').first()).toHaveText('Spain');
  await page.click('[data-panel=import]');
  await page.setInputFiles('#f-tl', json('{'));
  await expect(toast(page)).toContainText('not valid JSON'); // el fallo llega del worker como código
  await page.reload();
  await expect(page.locator('#dock [data-panel=trips]')).toHaveText('Trips');
  await expect(page.locator('#panel')).toBeHidden(); // el panel solo vuelve al cambiar de idioma
});

test('la primera vez sale el idioma del navegador; quien ya la usaba sigue en español', async ({ browser }) => {
  for (const [prefs, lang, trips] of [[false, 'de', 'Reisen'], [true, 'es', 'Viajes']] as const) {
    const context = await browser.newContext({ locale: 'de-DE' }), page = await context.newPage();
    await page.route(u => u.hostname !== 'localhost', r => r.abort());
    await page.route(/\/private\/(?!props\/)/, r => r.fulfill({ contentType: 'text/html', body: '' }));
    if (prefs) await page.addInitScript(() => localStorage.setItem('worldbearer-prefs', '{}'));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('#dock [data-panel=trips]')).toHaveText(trips);
    await context.close();
  }
});

// ---------- quien llega por primera vez ----------
const stored = (page: Page) => page.evaluate(() => new Promise<number>(ok => {
  const r = indexedDB.open('worldbearer'); r.onsuccess = () => {
    const db = r.result; if (!db.objectStoreNames.length) { db.close(); return ok(0); }
    const q = ['months', 'trips', 'meta'].map(s => db.transaction(s).objectStore(s).count());
    Promise.all(q.map(c => new Promise<number>(f => { c.onsuccess = () => f(c.result); }))).then(n => { db.close(); ok(n.reduce((a, b) => a + b)); });
  };
}));

test('el ejemplo se reproduce solo, no guarda nada y se quita con un clic', async ({ page }) => {
  await expect(page.locator('#hud-theme')).toBeHidden(); // primero, qué es esto
  await page.click('#b-demo');
  await expect(page.locator('#player')).toBeVisible();
  await expect(page.locator('#demo')).toBeVisible();
  await expect(page.locator('#pl-play')).toHaveAttribute('aria-label', 'Pausar');
  await expect(page.locator('#caption b')).toHaveText('Lisboa → París'); // la ciudad, no el pueblo del aeropuerto
  await expect(page.locator('#hud-stats')).toHaveText('4 viajes4 países12 meses de cronología');
  expect(await stored(page)).toBe(0);
  await page.click('#b-demo-off');
  await expect(page.locator('#player')).toBeHidden(); await expect(page.locator('#demo')).toBeHidden();
  await expect(page.locator('#b-demo')).toBeVisible();
  expect(await stored(page)).toBe(0);
});

test('el contador envía solo el nombre de lo que se hace, y se puede quitar', async ({ page }) => {
  const sent: string[] = [];
  await page.route('https://usage.invalid/**', r => { const u = r.request(); expect(u.headers().referer).toBeUndefined(); sent.push(u.url().replace(/rnd=\d+$/, 'rnd=')); return r.fulfill({ status: 200, body: '' }); });
  const url = (use: string) => `https://usage.invalid/count?p=${use}&e=true&rnd=`;
  await page.reload();
  await expect.poll(() => sent).toEqual([url('open')]);
  await page.click('#b-demo'); // el ejemplo se reproduce solo: eso no es usar Cronos
  await expect(page.locator('#pl-play')).toHaveAttribute('aria-label', 'Pausar');
  await page.click('#b-demo-off');
  await importTimeline(page);
  await expect.poll(() => sent).toEqual(['open', 'demo', 'import'].map(url));
  await page.click('[data-panel=settings]');
  await page.locator('#p-count').uncheck();
  await page.reload();
  await expect(page.locator('#hud-stats')).toHaveText('1 mes de cronología');
  await page.click('[data-panel=settings]');
  await expect(page.locator('#p-count')).not.toBeChecked();
  expect(sent).toHaveLength(3);
});

test('al importar lo tuyo desde el ejemplo, el ejemplo desaparece', async ({ page }) => {
  await page.click('[data-panel=cronos]');
  await page.click('#panel [data-demo]');
  await expect(page.locator('#player')).toBeVisible();
  await importTimeline(page);
  await expect(page.locator('#demo')).toBeHidden();
  await expect(page.locator('#hud-stats')).toHaveText('1 mes de cronología');
  await expect(page.locator('[data-month]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#hud-stats')).toHaveText('1 mes de cronología');
});

test('apuntar un viaje desde el ejemplo lo guarda de verdad', async ({ page }) => {
  await page.click('#b-demo');
  await expect(page.locator('#demo')).toBeVisible();
  await page.click('[data-panel=import]'); await page.click('#panel [data-new=trip]');
  await expect(page.locator('#demo')).toBeHidden();
  await page.fill('#f-q', 'florencia'); await page.locator('#f-res button').first().click();
  await page.fill('#f-y', '2023'); await page.click('#edit .pri');
  await expect(page.locator('.trip b')).toHaveText('Florencia');
  await page.reload();
  await expect(page.locator('#hud-stats')).toHaveText('1 viaje1 país');
});

test('la guía cambia entre Android y iPhone', async ({ page }) => {
  await page.click('[data-panel=import]');
  await expect(page.locator('[data-steps=android]')).toContainText('Servicios de ubicación');
  await expect(page.locator('[data-steps=ios]')).toBeHidden();
  await page.locator('.seg label', { hasText: 'iPhone' }).click();
  await expect(page.locator('[data-steps=ios]')).toContainText('Contenido personal');
  await expect(page.locator('[data-steps=android]')).toBeHidden();
  await expect(page.locator('.note')).toHaveCount(0); // en un ordenador con Chrome no hay nada que avisar
});

test.describe('en un móvil con Android, dentro de Instagram', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 360.0.0.0 Android' });
  test('avisa de que es mejor abrirla fuera, y dice cómo', async ({ page }) => {
    await page.tap('#b-start');
    await expect(page.locator('.note')).toContainText('navegador de Instagram');
    expect(await page.locator('.note a').getAttribute('href')).toMatch(/^intent:\/\/localhost:1420\/#Intent;scheme=http;/);
    await expect(page.locator('[data-steps=android] li').last()).toContainText('Vuelve aquí');
    expect(await page.locator('#f-tl').getAttribute('accept')).toBeNull(); // algunos gestores no reconocen los .json
  });
  test('«atrás» cierra el panel, luego Cronos, y solo entonces sale', async ({ page }) => {
    await page.goto('about:blank'); await page.goto('/');
    await page.waitForFunction(() => (window as any).map?.getLayer('tl-line'));
    await page.tap('#b-demo');
    await expect(page.locator('#player')).toBeVisible();
    await page.tap('[data-panel=trips]');
    await expect(page.locator('#panel')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(page.locator('#panel')).toBeHidden(); await expect(page.locator('#player')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(page.locator('#player')).toBeHidden(); await expect(page.locator('#demo')).toBeHidden();
    await page.tap('[data-panel=find]'); await page.tap('#panel-close'); // cerrado con la cruz, «atrás» no se queda sin hacer nada
    await page.evaluate(() => history.back());
    await expect.poll(() => page.url()).toBe('about:blank');
  });
});

test.describe('en un iPhone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  test('salen sus pasos y el aviso de los 7 días de Safari', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' }));
    await page.reload();
    await page.tap('#b-start');
    await expect(page.locator('[data-steps=ios]')).toBeVisible();
    await expect(page.locator('.note')).toContainText('7 días');
  });
});
