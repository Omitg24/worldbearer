import { describe, expect, test } from 'vitest';
import { buildGraph, matchSegment, onStreets, pack, type Routes } from '../../src/osm/match';
import { CAR, FORWARD, RAIL, WALK, type Way } from '../../src/osm/overpass';
import type { Segment } from '../../src/timeline/segments';

// Un barrio inventado en el ecuador: 0,001° son 111 m. Los nodos se llaman por su sitio: así las calles se cruzan
const way = (id: number, flags: number, ...pts: [number, number][]): Way => ({ id, flags, nodes: Float64Array.from(pts.map(([x, y]) => (x + 500) * 10_000 + y + 500)), geom: Int32Array.from(pts.flatMap(([x, y]) => [x * 1e4, y * 1e4])) });
const row = (y: number): [number, number][] => [0, 5, 10, 15, 20].map(x => [x, y]), col = (x: number): [number, number][] => [0, 5, 10].map(y => [x, y]);
const go = (mode: Segment['mode'], ...p: [x: number, y: number, t: number][]): Segment => ({ mode, t0: p[0][2], t1: p.at(-1)![2], coords: p.map(([x, y]) => [x / 1000, y / 1000]), times: p.map(q => q[2]) });
const near = (L: [number, number][], x: number, y: number) => L.some(([a, b]) => Math.hypot(a * 1000 - x, b * 1000 - y) < 0.1);
const STREETS = [way(1, WALK | CAR, ...row(0)), way(2, WALK | CAR, ...row(10)), way(3, WALK | CAR, ...col(0)), way(4, WALK | CAR, ...col(20))];

test('dobla la esquina en vez de atajar por las casas', () => {
  const P = matchSegment(buildGraph(STREETS), go('walk', [12, 0.2, 0], [20.2, 6, 30]))!;
  expect(P).toHaveLength(1); expect(P[0]).toMatchObject({ t0: 0, t1: 30, ok: true });
  expect(near(P[0].coords, 20, 0)).toBe(true);
  expect(P[0].coords[0][1]).toBeCloseTo(0, 6); // pegado a la calle
});

test('elige la calzada por la que se puede ir, aunque la otra quede más cerca', () => {
  // dos calzadas separadas 33 m: la de abajo va al este y la de arriba, al oeste
  const g = buildGraph([way(1, CAR | FORWARD, [0, 0], [100, 0]), way(2, CAR | FORWARD, [100, 0.3], [0, 0.3])]);
  const P = matchSegment(g, go('car', [10, 0.05, 0], [40, 0.2, 3], [70, 0.05, 6]))!;
  expect(P.every(p => p.ok && p.coords.every(c => Math.abs(c[1]) < 1e-6))).toBe(true);
});

test('cada uno por su vía, y recto donde no hay ruta creíble', () => {
  expect(matchSegment(buildGraph([way(1, CAR, ...row(0))]), go('walk', [1, 0, 0], [9, 0, 20]))).toBeNull(); // andando por la autopista, no
  expect(matchSegment(buildGraph([way(1, RAIL, ...row(0))]), go('train', [1, 0.5, 0], [19, 0.5, 3]))![0].ok).toBe(true);
  const g = buildGraph([way(1, WALK, ...row(0)), way(2, WALK, [30, 0], [40, 0])]); // un trozo suelto
  expect(matchSegment(g, go('walk', [1, 0, 0], [15, 0, 20], [35, 0, 60]))!.map(p => p.ok)).toEqual([true, false]);
  expect(matchSegment(buildGraph(STREETS), go('flight', [0, 0, 0], [20, 0, 9]))).toBeNull();
  // en un minuto no da tiempo a rodear la manzana
  expect(matchSegment(buildGraph([way(1, WALK, [0, 0], [0, 10], [2, 10], [2, 0])]), go('walk', [0, 0, 0], [2, 0, 1]))).toBeNull();
});

describe('volver a montar', () => {
  const walk = go('walk', [12, 0.2, 0], [20.2, 6, 30]), on = go('other', [20.2, 6, 30], [30, 30, 40]);
  const r: Routes = { sig: '', r: [], ok: 1, pairs: 1 };
  pack(matchSegment(buildGraph(STREETS), walk)!, r.r);
  test('mismos tramos y mismas horas, con la forma de la calle y a velocidad constante', () => {
    const [a, b] = onStreets([walk, on], [r]);
    expect([a.t0, a.t1, a.times[0], a.times.at(-1)]).toEqual([0, 30, 0, 30]);
    expect(near(a.coords, 20, 0)).toBe(true);
    expect(a.times[1]).toBeCloseTo(30 * 8 / 14, 0); // 8 de los 14 tramos de calle hasta la esquina
    expect(b.coords[0]).toEqual(a.coords.at(-1)); // el siguiente sale de donde acaba este
    expect(b.coords.length).toBe(b.times.length);
  });
  test('sin reconstrucción se queda como estaba', () => {
    expect(onStreets([walk, on], [])).toEqual([walk, on]);
    expect(onStreets([go('walk', [0, 0, 100], [1, 1, 130])], [r])[0].coords).toHaveLength(2); // otras fechas
  });
});
