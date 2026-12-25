import { expect, test } from 'vitest';
import { detectTrips, entriesOf, propose } from '../../src/trips/detect';
import type { Stored, Trip } from '../../src/trips/model';
import { parsePlaces } from '../../src/trips/places';
import type { MonthDoc } from '../../src/timeline/types';

// Datos inventados: alguien que vive en Lyon
const rows = parsePlaces(['Paris\tFR\t48.853\t2.349\t\t', 'Lyon\tFR\t45.748\t4.847\t\t', 'Rome\tIT\t41.892\t12.511\t\t', 'Florence\tIT\t43.779\t11.246\t\t', 'Pisa\tIT\t43.708\t10.404\t\t', 'Annecy\tFR\t45.909\t6.125\t\t'].join('\n'));
const LYON = [45.75, 4.85], ROMA = [41.89, 12.5], FLORENCIA = [43.77, 11.25], PISA = [43.72, 10.4], ANNECY = [45.9, 6.12];
const at = (m: number, d: number, h = 0) => Date.UTC(2024, m - 1, d, h) / 6e4;
type V = [number, number, number[], number?];
const doc = (...L: V[]): MonthDoc => ({ m: '2024-05', v: L.flatMap(([a, b, [la, ln], k = 0]) => [a, b, la * 1e5, ln * 1e5, k]), pid: [], a: [], p: [] });
const ITALY: V[] = [
  [at(5, 1), at(5, 10, 8), LYON, 1],
  [at(5, 10, 20), at(5, 12, 9), ROMA],
  [at(5, 12, 14), at(5, 13, 9), FLORENCIA], [at(5, 13, 11), at(5, 13, 16), PISA], [at(5, 13, 18), at(5, 14, 9), FLORENCIA],
  [at(5, 14, 20), at(5, 30), LYON, 1],
];
const trip = (...entries: Partial<Stored>[]) => ({ id: 'x', y: 2024, m: 5, entries: entries.map((e, i) => ({ id: String(i), k: 'city', y: 2024, m: 5, ...e })) }) as Trip;

test('las noches lejos de casa son un viaje, con sus ciudades, excursiones y fechas', () => {
  const { trips } = detectTrips([doc(...ITALY)], [], rows);
  expect(trips).toHaveLength(1);
  expect(trips[0]).toMatchObject({ t0: at(5, 10, 8), t1: at(5, 14, 20), nights: 4 });
  expect(trips[0].places.map(p => [p.name, p.nights])).toEqual([['Rome', 2], ['Florence', 2], ['Pisa', 0]]);
  const E = entriesOf(propose(trips, [])[0]);
  expect(E.map(e => [e.name, e.y, e.m, e.d])).toEqual([['Rome', 2024, 5, 2], ['Florence', 2024, 5, 3], ['Pisa', 2024, 5, undefined]]);
  expect(new Set(E.map(e => e.trip)).size).toBe(1);
});

test('sin casa marcada, es donde más duermes; y la que apuntaste también vale', () => {
  const plain = ITALY.map(([a, b, p]) => [a, b, p] as V);
  expect(detectTrips([doc(...plain)], [], rows).trips).toHaveLength(1);
  const home = { id: 'h', k: 'home', lvl: 'city', name: 'Roma', cc: 'IT', lat: 41.89, lng: 12.5 } as Stored;
  expect(detectTrips([doc(...plain.slice(1, 2))], [home], rows).trips).toEqual([]);
});

test('una mudanza o el sitio al que vas cada mes no son viajes', () => {
  expect(detectTrips([doc([at(1, 1), at(2, 1), LYON, 1], [at(2, 1, 12), at(6, 1), ROMA])], [], rows).trips).toEqual([]);
  const L: V[] = [];
  for (let m = 1; m <= 6; m++) L.push([at(m, 1), at(m, 20), LYON, 1], [at(m, 20, 4 + 10), at(m, 22, 10), ANNECY], [at(m, 22, 14), at(m, 28), LYON, 1]);
  expect(detectTrips([doc(...L)], [], rows)).toEqual({ trips: [], usual: ['Annecy'] });
});

test('completa lo apuntado con lo que falta y no repite lo ya revisado', () => {
  const { trips } = detectTrips([doc(...ITALY)], [], rows), roma = { name: 'Roma', cc: 'IT', lat: 41.9, lng: 12.5, trip: 'r' };
  const [p] = propose(trips, [trip(roma)]);
  expect([p.trip?.id, p.add.map(a => a.name)]).toEqual(['x', ['Florence', 'Pisa']]);
  expect(entriesOf(p).every(e => e.trip === 'r')).toBe(true);
  expect(propose(trips, [trip(roma, { name: 'Florencia', cc: 'IT', lat: 43.77, lng: 11.25 }, { name: 'Pisa', cc: 'IT' })])).toEqual([]);
  expect(propose(trips, [trip({ name: 'París', cc: 'FR', lat: 48.85, lng: 2.35 })])[0].trip).toBeUndefined(); // mismo mes, otro sitio
  expect(propose(trips, [trip({ ...roma, m: 7 })])[0].trip).toBeUndefined();
  expect(propose(trips, [trip({ ...roma, t0: at(5, 9), t1: at(5, 15) })])).toEqual([]);
  expect(propose(trips, [], [propose(trips, [])[0].key])).toEqual([]);
});
