import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKWARD, batches, CAR, fetchCells, flagsOf, FORWARD, needed, RAIL, WALK, waysIn } from '../../src/osm/overpass';
import * as db from '../../src/store/db';
import { loadIndex, saveImport, segments } from '../../src/timeline/data';
import { parseTimeline } from '../../src/timeline/parse';
import { importLegacy, trips } from '../../src/trips/model';

const file = (x: unknown) => new File([typeof x === 'string' ? x : JSON.stringify(x)], 'x.json');
beforeEach(async () => { for (const s of db.STORES) await db.clear(s); });

describe('el ejemplo, en memoria', () => {
  it('ni lee ni escribe los datos de verdad, y al quitarlo siguen como estaban', async () => {
    await db.put('trips', 'mio', { k: 'city' });
    db.useMemory({ trips: [['demo', { k: 'city' }]] });
    expect([...await db.keysOf('trips')]).toEqual(['demo']);
    await db.change('trips', [['otro', 1]], ['demo']); await db.put('meta', 'x', 1);
    expect(await db.all('trips')).toEqual([['otro', 1]]);
    await db.clear(...db.STORES);
    db.useMemory(null);
    expect([...await db.keysOf('trips')]).toEqual(['mio']);
    expect(await db.get('meta', 'x')).toBeUndefined();
  });
});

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
  it.each([['no es json'], [{ app: 'otra cosa' }], [[]], [[{ k: 'city', cc: 'FR' }]], [[null]], [[city({ name: 'X', lat: '"><b>', lng: 1 })]]])('rechaza %j sin guardar nada', async x => {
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

describe('almacenamiento', () => {
  it('si algo no se puede guardar, no se queda a medias', async () => {
    await db.put('trips', 'a', { k: 'city' });
    await expect(db.change('trips', [['b', { k: 'city' }], ['c', { no: () => 0 }]], ['a'])).rejects.toThrow();
    await expect(db.save({ months: [['2025-05', {}]], meta: [['timeline', () => 0]] })).rejects.toThrow();
    expect(await db.all('trips')).toEqual([['a', { k: 'city' }]]);
    expect(await db.all('months')).toEqual([]);
  });
  it('si la base no se abre, la próxima vez se vuelve a intentar', async () => {
    vi.resetModules();
    const again = await import('../../src/store/db'), open = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => { throw new Error('ocupada'); });
    await expect(again.all('trips')).rejects.toThrow('ocupada');
    expect(await again.all('trips')).toEqual([]);
    open.mockRestore();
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
  it('junta las celdas vecinas y separa las de carreteras', () => {
    expect(batches(['0_0', '1_1', '2_2', '3_0', '0_0|m', '4_4|m'])).toEqual([['0_0', '1_1', '2_2'], ['3_0'], ['0_0|m', '4_4|m']]);
    expect(needed(new Set(['1_1']), new Set(['1_1', '1_2']))).toEqual(['1_1', '1_2|m']);
  });
  it('entiende los sentidos y para quién es cada vía', () => {
    expect(flagsOf({ highway: 'residential' })).toBe(WALK | CAR);
    expect(flagsOf({ highway: 'motorway' })).toBe(CAR | FORWARD);
    expect(flagsOf({ highway: 'primary', oneway: '-1' })).toBe(WALK | CAR | BACKWARD);
    expect(flagsOf({ highway: 'footway', oneway: 'yes' })).toBe(WALK);
    expect([flagsOf({ railway: 'tram' }), flagsOf({ highway: 'construction' })]).toEqual([RAIL, 0]);
  });
  it('no guarda respuestas a medias, reintenta y luego usa la caché', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const way = { type: 'way', id: 7, tags: { highway: 'residential' }, nodes: [1, 2], geometry: [{ lat: 1.005, lon: 2.005 }, { lat: 1.006, lon: 2.03 }] };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ remark: 'runtime error: Query timed out', elements: [] }))
      .mockResolvedValueOnce(Response.json({ elements: [way] }));
    vi.stubGlobal('fetch', fetch);
    const p = fetchCells(['50_100', '50_101']);
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(2000); expect(fetch).toHaveBeenCalledTimes(2); });
    await p;
    const L = await waysIn(['50_100', '50_101', '50_101|m']); // toca las dos celdas, pero sale una vez
    expect(L.map(w => [w.id, w.flags, [...w.nodes], [...w.geom]])).toEqual([[7, WALK | CAR, [1, 2], [20050000, 10050000, 20300000, 10060000]]]);
    await fetchCells(['50_100', '50_101|m']);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
