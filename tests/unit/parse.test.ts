import { describe, expect, it } from 'vitest';
import { mergeMonth, parseTimeline } from '../../src/timeline/parse';
import { ACTS, type MonthDoc } from '../../src/timeline/types';

// Todo inventado: puntos turísticos de París y fechas al azar
const min = (iso: string) => Date.parse(iso) / 60000;
const T0 = '2025-05-01T10:00:00.000Z', T1 = '2025-05-01T10:30:00.000Z';

describe('parseTimeline', () => {
  it('lee la exportación de Android', () => {
    const { index, months } = parseTimeline({ semanticSegments: [
      { startTime: T0, endTime: T1, visit: { topCandidate: { placeId: 'x', semanticType: 'INFERRED_HOME', placeLocation: { latLng: '48.85800°, 2.29450°' } } } },
      { startTime: T0, endTime: T1, activity: { start: { latLng: '48.858°, 2.2945°' }, end: { latLng: '48.853°, 2.3499°' }, distanceMeters: 4200.4, topCandidate: { type: 'IN_TRAIN' } } },
      { startTime: T0, endTime: T1, timelinePath: [{ point: '48.853°, 2.3499°', time: T1 }, { point: '48.858°, 2.2945°', time: T0 }] },
    ] });
    expect(index.from).toBe('Google Maps (Android)');
    expect(index.months).toEqual({ '2025-05': [1, 1, 2] });
    expect(months[0]).toEqual({
      m: '2025-05', pid: ['x'],
      v: [min(T0), min(T1), 4885800, 229450, 1],
      a: [min(T0), min(T1), 4885800, 229450, 4885300, 234990, ACTS.indexOf('IN_TRAIN'), 4200],
      p: [min(T0), 4885800, 229450, min(T1), 4885300, 234990], // ordenados por hora
    });
  });

  it('lee la de iOS, con sus tipos en minúsculas y con espacios', () => {
    const { index, months: [d] } = parseTimeline([
      { startTime: T0, endTime: T1, visit: { topCandidate: { placeID: 'y', semanticType: 'Inferred Work', placeLocation: 'geo:48.858,2.2945' } } },
      { startTime: T0, endTime: T1, activity: { start: 'geo:48.858,2.2945', end: 'geo:48.853,2.3499', distanceMeters: '4200', topCandidate: { type: 'in passenger vehicle' } } },
      { startTime: T0, endTime: T1, timelinePath: [{ point: 'geo:48.86,2.33', durationMinutesOffsetFromStartTime: '15' }] },
    ]);
    expect(index.from).toBe('Google Maps (iOS)');
    expect(d.v[4]).toBe(2);
    expect(d.pid).toEqual(['y']);
    expect(ACTS[d.a[6]]).toBe('IN_PASSENGER_VEHICLE');
    expect(d.p).toEqual([min(T0) + 15, 4886000, 233000]);
  });

  it('lee Records.json con timestamp o timestampMs', () => {
    const { index, months: [d] } = parseTimeline({ locations: [
      { latitudeE7: 488580000, longitudeE7: 22945000, timestampMs: String(Date.parse(T1)) },
      { latitudeE7: 488530000, longitudeE7: 23499000, timestamp: T0 },
      { timestamp: T0 },
    ] });
    expect(index.from).toBe('Google Takeout');
    expect(d.p).toEqual([min(T0), 4885300, 234990, min(T1), 4885800, 229450]);
  });

  it('salta entradas rotas sin tirar la importación', () => {
    const { index } = parseTimeline({ semanticSegments: [
      null, {}, { startTime: 'ayer', visit: {} }, { startTime: T0, visit: {} }, { startTime: T0, timelineMemory: {} },
      { startTime: T0, timelinePath: [{ point: 'nada', time: T0 }, { point: '1°, 2°', time: 'mal' }, { point: '1°, 2°', time: T0 }] },
    ] });
    expect(index.months).toEqual({ '2025-05': [0, 0, 1] });
  });

  it('reparte en meses UTC un recorrido que cruza de mes', () => {
    const { index } = parseTimeline({ semanticSegments: [{ startTime: '2025-05-31T23:50:00Z', endTime: '2025-06-01T00:10:00Z',
      timelinePath: [{ point: '1°, 2°', time: '2025-05-31T23:55:00Z' }, { point: '1°, 2°', time: '2025-06-01T00:05:00Z' }] }] });
    expect(Object.keys(index.months)).toEqual(['2025-05', '2025-06']);
  });

  it.each([[null], [{}], [42], [{ semanticSegments: 'x' }]])('rechaza lo que no es una cronología: %j', raw => {
    expect(() => parseTimeline(raw)).toThrow('No reconozco');
  });
  it('avisa si está vacía', () => { expect(() => parseTimeline([])).toThrow('no contiene'); });
});

describe('mergeMonth', () => {
  const full: MonthDoc = { m: '2025-05', v: [0, 1, 2, 3, 0], pid: ['x'], a: [], p: [1, 1, 1] };
  it('el mes nuevo sustituye al viejo', () => {
    const fresh = { ...full, p: [] };
    expect(mergeMonth(full, fresh)).toBe(fresh);
    expect(mergeMonth(undefined, fresh)).toBe(fresh);
  });
  it('unos puntos sueltos no borran visitas ni actividades', () => {
    expect(mergeMonth(full, { m: '2025-05', v: [], pid: [], a: [], p: [1, 1, 1, 2, 2, 2] })).toEqual({ ...full, p: [1, 1, 1, 2, 2, 2] });
  });
});
