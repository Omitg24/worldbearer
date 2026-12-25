import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cellsFor, cellWays } from '../../src/osm/overpass';
import * as db from '../../src/store/db';
import { loadIndex, saveImport, segments } from '../../src/timeline/data';
import { parseTimeline } from '../../src/timeline/parse';
import { importLegacy, trips } from '../../src/trips/model';

const file = (x: unknown) => new File([typeof x === 'string' ? x : JSON.stringify(x)], 'x.json');
beforeEach(async () => { for (const s of db.STORES) await db.clear(s); });

describe('viajes', () => {
  const city = (o: object) => ({ k: 'city', cc: 'FR', y: 2025, m: 5, ...o });
  it('agrupa por viaje, ordena y deja fuera las casas', async () => {
    await importLegacy(file([
      { id: '1', ...city({ name: 'París', trip: 'a', d: 3, t: 2 }) }, { id: '2', ...city({ name: 'Lyon', trip: 'a', d: 2, t: 1 }) },
      { id: '3', ...city({ name: 'Roma', cc: 'IT', y: 2026 }) }, { id: '4', k: 'home', name: 'Casa', cc: 'ES' },
    ]));
    const L = await trips();
    expect(L.map(t => t.places)).toEqual([['Roma'], ['Lyon', 'París']]);
    expect(L[1]).toMatchObject({ days: 5, countries: ['FR'], y: 2025, m: 5 });
  });
  it('acepta el volcado {id, data} por líneas', async () => {
    expect(await importLegacy(file(['a', 'b'].map(id => JSON.stringify({ id, data: city({ name: id }) })).join('\r\n') + '\n'))).toBe(2);
  });
  it.each([['no es json'], [{ app: 'otra cosa' }], [[]], [[{ k: 'city', cc: 'FR' }]], [[null]]])('rechaza %j sin guardar nada', async x => {
    await expect(importLegacy(file(x))).rejects.toThrow();
    expect(await trips()).toEqual([]);
  });
});

describe('cronología guardada', () => {
  const T = Date.UTC(2025, 4, 1, 10) / 60000;
  const tl = (lat: number) => parseTimeline({ semanticSegments: [{ startTime: '2025-05-01T10:00:00Z', timelinePath: [
    { point: `${lat}°, 1°`, time: '2025-05-01T10:00:00Z' }, { point: `${lat}°, 1.001°`, time: '2025-05-01T10:05:00Z' }] }] });
  const save = (lat: number) => { const r = tl(lat); return saveImport(r.index, r.months); };
  it('reimportar un mes ya visto enseña los datos nuevos', async () => {
    await save(10);
    expect((await segments(T, T + 60)).segs[0].coords[0]).toEqual([1, 10]);
    await save(20);
    expect((await segments(T, T + 60)).segs[0].coords[0]).toEqual([1, 20]);
  });
  it('conserva los meses que no vienen en el archivo nuevo', async () => {
    await db.put('meta', 'timeline', { acts: [], from: '', imported: '', months: { '2020-01': [1, 1, 1] } });
    await save(10);
    expect((await loadIndex())!.months).toEqual({ '2020-01': [1, 1, 1], '2025-05': [0, 0, 2] });
  });
});

describe('copia de seguridad', () => {
  it('ida y vuelta, sin la caché de calles', async () => {
    await db.put('trips', 'a', { k: 'city' }); await db.put('osm', '1_1', []);
    const copy = file(await (await db.exportAll()).text());
    expect(await copy.text()).not.toContain('osm');
    await db.clear('trips');
    await db.importAll(copy);
    expect(await db.all('trips')).toEqual([['a', { k: 'city' }]]);
  });
  it.each([
    ['{"app":'], [{}], [{ app: 'worldbearer', data: {} }], [{ app: 'worldbearer', data: { trips: 'x' } }],
    [{ app: 'worldbearer', data: { trips: [], months: [['2025-05', { v: [] }]] } }],
  ])('una copia mala (%j) no borra lo que hay', async bad => {
    await db.put('trips', 'a', { k: 'city' });
    await expect(db.importAll(file(bad))).rejects.toThrow();
    expect(await db.all('trips')).toHaveLength(1);
  });
});

describe('Overpass', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it('celdas con una de margen', () => { expect(cellsFor([[0.01, 0.01]])).toHaveLength(9); });
  it('no guarda respuestas a medias, reintenta y luego usa la caché', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const way = { type: 'way', id: 7, tags: { highway: 'residential' }, geometry: [{ lat: 1, lon: 2 }] };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ remark: 'runtime error: Query timed out', elements: [] }))
      .mockResolvedValueOnce(Response.json({ elements: [way] }));
    vi.stubGlobal('fetch', fetch);
    const p = cellWays('50_100');
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(2000); expect(fetch).toHaveBeenCalledTimes(2); });
    expect(await p).toEqual([{ id: 7, hw: 'residential', rail: false, oneway: false, geom: [[2, 1]] }]);
    await cellWays('50_100');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
