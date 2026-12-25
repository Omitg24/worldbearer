import { describe, expect, it } from 'vitest';
import { arcs, buildSegments, buildWarp, IDLE, positionAt, realAt, summarize, type Segment } from '../../src/timeline/segments';
import { ACTS, type MonthDoc } from '../../src/timeline/types';

type Act = [t0: number, t1: number, from: [number, number], to: [number, number], type: (typeof ACTS)[number]];
type Point = [t: number, lat: number, lng: number];
const e5 = (x: number) => Math.round(x * 1e5);
const doc = (acts: Act[], points: Point[], v: number[] = []): MonthDoc => ({
  m: '2025-05', v, pid: [], p: points.flatMap(([t, a, b]) => [t, e5(a), e5(b)]),
  a: acts.flatMap(([t0, t1, s, e, k]) => [t0, t1, e5(s[0]), e5(s[1]), e5(e[0]), e5(e[1]), ACTS.indexOf(k), 0]),
});
const build = (...docs: MonthDoc[]) => buildSegments(docs, 0, 10000).segs;

describe('buildSegments', () => {
  it('dibuja entero un vuelo con pocos puntos muy separados', () => {
    const s = build(doc([[0, 120, [40, -3], [48, 2], 'FLYING']], [[30, 42, -2], [90, 46, 1]]));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ mode: 'flight', t0: 0, t1: 120, times: [0, 30, 90, 120] });
    expect(s[0].coords).toEqual([[-3, 40], [-2, 42], [1, 46], [2, 48]]);
  });
  it('dibuja una actividad sin puntos GPS de inicio a fin', () => {
    expect(build(doc([[0, 60, [40, -3], [41, -2], 'IN_TRAIN']], []))[0]).toMatchObject({ mode: 'train', coords: [[-3, 40], [-2, 41]] });
  });
  it('fuera de actividades corta por hueco de tiempo o por salto', () => {
    const s = build(doc([], [[0, 1, 1], [5, 1.001, 1], [40, 1.002, 1], [45, 1.003, 1], [50, 2, 2], [55, 2.001, 2]]));
    expect(s.map(x => [x.mode, x.t0, x.t1])).toEqual([['other', 0, 5], ['other', 40, 45], ['other', 50, 55]]);
  });
  it('al cambiar de modo el tramo nuevo arranca donde y cuando acabó el anterior', () => {
    const [a, b] = build(doc([[0, 10, [1, 1], [1.01, 1], 'WALKING'], [12, 20, [1.01, 1.001], [1.1, 1], 'IN_BUS']], []));
    expect([a.mode, b.mode]).toEqual(['walk', 'car']);
    expect(b.t0).toBe(a.t1);
    expect(b.coords[0]).toEqual(a.coords.at(-1));
  });
  it('los tramos salen ordenados y sin solaparse aunque las actividades se pisen', () => {
    const s = build(doc([[0, 30, [1, 1], [1.01, 1], 'WALKING'], [20, 40, [1.01, 1], [1.02, 1], 'CYCLING'], [5, 10, [9, 9], [9, 8], 'FLYING']], [[25, 1.005, 1]]));
    expect(s.every((x, i) => x.t1 >= x.t0 && (!i || x.t0 >= s[i - 1].t1))).toBe(true);
    expect(s.some(x => x.mode === 'flight')).toBe(false);
  });
  it('incluye lo que empezó el mes anterior y descarta lo de fuera', () => {
    const prev = doc([[90, 110, [1, 1], [1.01, 1], 'WALKING'], [10, 20, [1, 1], [2, 1], 'IN_BUS']], [[50, 1, 1]], [80, 130, e5(1), e5(1), 1, 0, 9, 0, 0, 0]);
    const r = buildSegments([prev, doc([], [[105, 1.005, 1]])], 100, 200);
    expect(r.segs).toHaveLength(1);
    expect(r.segs[0].times).toEqual([90, 105, 110]);
    expect(r.visits).toEqual([{ t0: 80, t1: 130, lat: 1, lng: 1, kind: 1 }]);
  });
  it('sin datos no inventa nada', () => { expect(buildSegments([], 0, 1)).toEqual({ segs: [], visits: [] }); });
});

describe('reproducción', () => {
  const seg = (times: number[], coords: [number, number][]): Segment => ({ mode: 'walk', t0: times[0], t1: times.at(-1)!, times, coords });
  it('positionAt usa la hora de cada vértice', () => {
    const s = seg([0, 10, 100], [[0, 0], [1, 0], [2, 0]]);
    expect(positionAt(s, -5).pos).toEqual([0, 0]);
    expect(positionAt(s, 5)).toEqual({ index: 0, pos: [0.5, 0] });
    expect(positionAt(s, 55)).toEqual({ index: 1, pos: [1.5, 0] });
    expect(positionAt(s, 999)).toEqual({ index: 2, pos: [2, 0] });
  });
  it('comprime las paradas y conserva los tramos', () => {
    const W = buildWarp([seg([100, 110], [[0, 0], [1, 1]]), seg([700, 720], [[1, 1], [2, 2]])]);
    expect(W.at(-1)![1]).toBe(10 + IDLE + 20);
    expect(realAt(W, 0)).toBe(100);
    expect(realAt(W, 5)).toBe(105);
    expect(realAt(W, 10 + IDLE / 2)).toBe(405);
    expect(realAt(W, 10 + IDLE + 5)).toBe(705);
    expect(realAt(W, 1e9)).toBe(720);
    expect(realAt([], 3)).toBe(0);
  });
  it('resume kilómetros por medio y días', () => {
    const { km, days } = summarize([seg([0, 10], [[0, 0], [0, 1]]), { ...seg([1500, 1600], [[0, 0], [1, 0]]), mode: 'train' }]);
    expect(km.walk).toBeCloseTo(111.2, 0); expect(km.train).toBeCloseTo(111.2, 0); expect(km.car).toBe(0);
    expect(days).toBe(2);
  });
});

describe('vuelos en arco', () => {
  const fly = (a: [number, number], b: [number, number]) => arcs([{ mode: 'flight', t0: 0, t1: 100, coords: [a, b], times: [0, 100] }])[0];
  it('se comba hacia el norte, acaba donde acababa y conserva las horas', () => {
    const s = fly([-4, 40], [12, 42]), mid = s.coords[24];
    expect(s.coords[0]).toEqual([-4, 40]); expect(s.coords.at(-1)).toEqual([12, 42]);
    expect(mid[1]).toBeGreaterThan(42); expect(s.times[24]).toBeCloseTo(50);
    expect(fly([12, 42], [-4, 40]).coords[24][1]).toBeGreaterThan(42); // a la vuelta, también
    expect(fly([18, -34], [28, -26]).coords[24][1]).toBeLessThan(-30); // en el sur, hacia el sur
  });
  it('cruza el antimeridiano sin dar la vuelta al mundo', () => {
    const s = fly([140, 35], [-120, 37]);
    for (let i = 1; i < s.coords.length; i++) expect(Math.abs(s.coords[i][0] - s.coords[i - 1][0])).toBeLessThan(20);
  });
  it('no toca lo demás ni un vuelo con todos sus puntos', () => {
    const car = { mode: 'car' as const, t0: 0, t1: 1, coords: [[0, 0], [9, 9]] as [number, number][], times: [0, 1] };
    expect(arcs([car])[0]).toBe(car);
    const pts = Array.from({ length: 5 }, (_, i): [number, number] => [i * 0.5, 40]);
    expect(arcs([{ mode: 'flight', t0: 0, t1: 4, coords: pts, times: [0, 1, 2, 3, 4] }])[0].coords).toHaveLength(5);
  });
});
