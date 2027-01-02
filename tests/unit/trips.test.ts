import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import * as db from '../../src/store/db';
import { homeAt, homePoint, homeWhen, isDailyLife, type Home } from '../../src/trips/homes';
import { exportTrips, homes, importLegacy, placesOf, saveEntries, trips, type Stored } from '../../src/trips/model';
import { AIRPORT_KM, cityAt, nearestPlace, parsePlaces, searchPlaces } from '../../src/trips/places';

// Datos inventados: de la provincia de Soria a la ciudad de Lyon y vuelta
const H: Home[] = [
  { id: 'h3', k: 'home', lvl: 'region', name: 'Soria', cc: 'ES', prov: '42', from: 2022, fm: 6 } as Home,
  { id: 'h1', k: 'home', lvl: 'region', name: 'Soria', cc: 'ES', prov: '42', to: 2020, tm: 3 } as Home,
  { id: 'h2', k: 'home', lvl: 'city', name: 'Lyon', cc: 'FR', lat: 45.76, lng: 4.83, from: 2020, fm: 3, to: 2022, tm: 6 } as Home,
];
const E = (o: Partial<Stored>) => ({ id: o.name, k: 'city', cc: 'FR', ...o }) as Stored;
beforeEach(() => db.clear('trips'));

test('sabe qué casa tocaba en cada fecha, también al volver', () => {
  const at = (y: number, m: number) => homeAt(H, y, m)?.id;
  expect([at(1999, 1), at(2020, 2), at(2020, 3), at(2021, 7), at(2022, 5), at(2022, 6), at(2030, 1)]).toEqual(['h1', 'h1', 'h2', 'h2', 'h2', 'h3', 'h3']);
  expect(homeAt([H[2]], 2019, 1)).toBeUndefined();
  expect([H[1], H[2], H[0]].map(homeWhen)).toEqual(['hasta mar 2020', 'mar 2020 a jun 2022', 'desde jun 2022']);
  expect(homePoint(H[0])?.lat).toBeCloseTo(41.6, 0);
});

test('la ciudad donde vives es vida diaria; una escapada por tu provincia, no', () => {
  expect(isDailyLife(H, E({ name: 'Lyon', y: 2021, m: 5 }))).toBe(true);
  expect(isDailyLife(H, E({ name: 'Lyon', y: 2019, m: 5 }))).toBe(false);
  expect(isDailyLife(H, E({ name: 'Lyon', y: 2020 }))).toBe(false); // año de mudanza y sin mes: no se sabe
  expect(isDailyLife(H, E({ name: 'Lyon', y: 2021 }))).toBe(true);
  expect(isDailyLife(H, E({ name: 'Almazán', cc: 'ES', prov: '42', y: 2023, m: 1 }))).toBe(false);
  expect(isDailyLife(H, E({ k: 'region', name: 'Soria', cc: 'ES', prov: '42', y: 2023, m: 1 }))).toBe(true);
});

test('la casa no cuenta como destino, pero nada apuntado desaparece', async () => {
  await saveEntries([...H, E({ name: 'Lyon', trip: 'a', y: 2021, m: 5 }), E({ name: 'Niza', trip: 'a', y: 2021, m: 5 }), E({ id: 'solo', name: 'Lyon', trip: 'b', y: 2021, m: 8 })]);
  const L = await trips();
  expect(L.map(t => [t.id, t.places, t.entries.length])).toEqual([['b', ['Lyon'], 1], ['a', ['Niza'], 2]]);
  expect((await homes()).map(h => h.id)).toEqual(['h1', 'h2', 'h3']);
  expect(placesOf(L)[0].places.map(p => p.name)).toEqual(['Lyon', 'Niza']);
});

test('exportar da el mismo contenido que se importó', async () => {
  const rows = [E({ name: 'Niza', trip: 'a', y: 2021, m: 5, d: 2, note: 'ñ', t: 1 }), ...H.map((h, i) => ({ ...h, t: 2 + i }))];
  await importLegacy(new File([JSON.stringify(rows)], 'x.json'));
  expect(JSON.parse(await (await exportTrips()).text())).toEqual(rows);
});

test('en un aeropuerto cuenta la ciudad a la que se vuela, no el pueblo de al lado', () => {
  const rows = parsePlaces('Paris\tFR\t48.853\t2.349\t\t\tParís\nRoissy\tFR\t49.004\t2.517'), CDG = [49.0097, 2.5479] as const;
  expect(cityAt(rows, ...CDG)?.name).toBe('Roissy');
  expect(cityAt(rows, ...CDG, AIRPORT_KM)?.name).toBe('París');
});

test('busca lugares por cualquiera de sus nombres y sin tildes', () => {
  const rows = parsePlaces('Florence\tIT\t43.779\t11.246\t\tFirenze,Florencia\nMálaga\tES\t36.720\t-4.420\t29\nFlorencia\tCO\t1.614\t-75.606\nSan José\tCR\t9.933\t-84.083');
  expect(searchPlaces(rows, 'florencia').map(p => [p.name, p.cc])).toEqual([['Florencia', 'IT'], ['Florencia', 'CO']]);
  expect(searchPlaces(rows, 'flore')[0].name).toBe('Florence');
  expect(searchPlaces(rows, 'malaga').map(p => [p.k, p.prov])).toEqual([['region', '29'], ['city', '29']]);
  expect(searchPlaces(rows, 'jose')[0].name).toBe('San José');
  expect(searchPlaces(rows, 'italia')[0]).toMatchObject({ k: 'country', cc: 'IT' });
  expect(searchPlaces(rows, 'f')).toEqual([]);
  expect(nearestPlace(rows, 43.5, 11)?.cc).toBe('IT');
});
