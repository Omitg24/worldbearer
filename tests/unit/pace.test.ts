import { describe, expect, it } from 'vitest';
import { buildPacedWarp, paceOf } from '../../src/timeline/pace';
import { playAt, realAt, type Segment, type Visit } from '../../src/timeline/segments';
import type { Mode } from '../../src/timeline/types';

// casa inventada en medio de Francia; las distancias son las que importan
const HOME: [number, number] = [2, 46], PARIS: [number, number] = [2.35, 48.86], OFFICE: [number, number] = [2.1, 46.05], FAR_OFFICE: [number, number] = [2.8, 46];
const near = ([x, y]: [number, number], d = 0.004): [number, number] => [x + d, y + d];
const seg = (day: number, h: number, min: number, a: [number, number], b: [number, number], mode: Mode = 'walk'): Segment =>
  ({ mode, t0: day * 1440 + h * 60, t1: day * 1440 + h * 60 + min, coords: [a, b], times: [day * 1440 + h * 60, day * 1440 + h * 60 + min] });
const work = (d: number, to = OFFICE) => [seg(d, 8, 30, HOME, to, 'car'), seg(d, 17, 30, to, HOME, 'car')];
const stroll = (d: number) => [seg(d, 12, 20, HOME, near(HOME)), seg(d, 13, 20, near(HOME), HOME)];
const paris = (d: number) => [seg(d, 10, 60, PARIS, near(PARIS, 0.02)), seg(d, 16, 60, near(PARIS, 0.02), PARIS)];
const week = [...work(1), ...work(2), ...stroll(3), seg(4, 9, 180, HOME, PARIS, 'train'), ...paris(5), ...paris(6), seg(7, 9, 180, PARIS, HOME, 'train'), ...work(8)];
const atHome: Visit = { t0: 1440, t1: 1900, lng: HOME[0], lat: HOME[1], kind: 1 };
const days = (S: Segment[], p: string[]) => Object.fromEntries(S.map((s, i) => [Math.floor(s.t0 / 1440), p[i]]));
const ALL = { 1: 'daily', 2: 'daily', 3: 'home', 4: 'trip', 5: 'trip', 6: 'trip', 7: 'trip', 8: 'daily' };

describe('paceOf', () => {
  it('distingue estar en casa, la rutina y un viaje', () => {
    expect(days(week, paceOf(week, [atHome]))).toEqual(ALL);
  });
  it('sin visitas marcadas como casa, usa la casa apuntada o el sitio donde más se ha parado', () => {
    expect(days(week, paceOf(week, [], () => ({ lng: HOME[0], lat: HOME[1] })))).toEqual(ALL);
    expect(days(week, paceOf(week))).toEqual(ALL);
  });
  it('un periodo entero fuera sigue siendo viaje si se sabe dónde vives', () => {
    expect(paceOf(paris(5), [], () => ({ lng: HOME[0], lat: HOME[1] }))).toEqual(['trip', 'trip']);
  });
  it('ir a trabajar lejos cada día es rutina; ir una vez, no', () => {
    const S = [1, 2, 3, 4, 5, 6].flatMap(d => work(d, FAR_OFFICE));
    expect(new Set(paceOf(S, [atHome]))).toEqual(new Set(['daily']));
    expect(new Set(paceOf(work(1, FAR_OFFICE), [atHome]))).toEqual(new Set(['trip']));
  });
  it('tras una mudanza, la casa nueva manda', () => {
    const there: Visit = { ...atHome, t0: 60 * 1440, t1: 60 * 1440 + 600, lng: PARIS[0], lat: PARIS[1] };
    expect(days([...stroll(2), ...paris(61)], paceOf([...stroll(2), ...paris(61)], [atHome, there]))).toEqual({ 2: 'home', 61: 'daily' });
  });
  it('viendo solo el viaje, el hotel no pasa por casa: se mira dónde vivías antes y después', () => {
    const stay = (day: number, [lng, lat]: [number, number], kind: number): Visit => ({ t0: day * 1440, t1: day * 1440 + 900, lng, lat, kind });
    const only = [...paris(5), ...paris(6)];
    expect(new Set(paceOf(only, [], undefined, [stay(-20, HOME, 1)]))).toEqual(new Set(['trip']));
    expect(new Set(paceOf(only, [], undefined, [1, 2, 3, 9, 10].map(d => stay(d, HOME, 0))))).toEqual(new Set(['trip'])); // sin marcar, donde más has parado
  });
  it('el día que sales de viaje, lo que haces aún cerca de casa es rutina', () => {
    expect(paceOf([...stroll(4), seg(4, 15, 180, HOME, PARIS, 'train')], [atHome])).toEqual(['daily', 'daily', 'trip']);
    const S = [seg(4, 9, 60, HOME, OFFICE, 'car'), seg(4, 15, 180, HOME, PARIS, 'train')], V = buildPacedWarp(S, paceOf(S, [atHome]));
    expect(V[1][1] - V[0][1]).toBeCloseTo(0.9, 6); // deprisa, pero sin dar un salto
  });
  it('sin nada no falla', () => { expect(paceOf([])).toEqual([]); expect(buildPacedWarp([], [])).toEqual([]); });
});

describe('buildPacedWarp', () => {
  const W = buildPacedWarp(week, paceOf(week, [atHome])), of = (d: number) => week.filter(s => Math.floor(s.t0 / 1440) === d);
  const secs = (d: number) => playAt(W, of(d).at(-1)!.t1) - playAt(W, of(d)[0].t0); // de la primera salida a la última llegada
  it('un día de viaje dura mucho más en pantalla que uno de rutina, y este más que uno en casa', () => {
    expect(secs(5)).toBeGreaterThan(10);
    expect(secs(2)).toBeLessThan(2);
    expect(secs(3)).toBeLessThan(secs(2));
  });
  it('en un viaje, pasear va con calma y los traslados, rápido', () => {
    const FAR: [number, number] = [-70, 40], walk = seg(5, 10, 120, PARIS, near(PARIS, 0.05)); // unos 6,7 km
    const legs = { walk, metro: seg(5, 13, 30, PARIS, near(PARIS, 0.05), 'train'), car: seg(5, 15, 180, PARIS, HOME, 'car'), flight: seg(6, 10, 600, PARIS, FAR, 'flight') };
    const L = Object.values(legs), V = buildPacedWarp(L, L.map(() => 'trip')), on = Object.fromEntries(Object.keys(legs).map((k, i) => [k, V[2 * i + 1][1] - V[2 * i][1]]));
    expect(on.walk).toBeGreaterThan(20);
    for (const k of ['metro', 'car', 'flight']) expect(on[k]).toBeLessThan(4.1);
    expect(on.flight).toBeGreaterThan(2); // da tiempo a ver el arco
  });
  it('sin identificar, manda la velocidad: estar parado con el GPS bailando no gasta tiempo', () => {
    const time = (s: Segment) => { const V = buildPacedWarp([s], ['trip']); return V[1][1] - V[0][1]; };
    expect(time(seg(5, 10, 700, PARIS, near(PARIS, 0.001), 'other'))).toBeLessThan(1.5);
    expect(time(seg(5, 10, 60, PARIS, near(PARIS, 0.02), 'other'))).toBeCloseTo(time(seg(5, 10, 60, PARIS, near(PARIS, 0.02))), 6); // a paso de paseo
    expect(time(seg(5, 10, 60, PARIS, near(PARIS, 0.5), 'other'))).toBeLessThan(3);
  });
  it('nunca va hacia atrás, y playAt deshace realAt', () => {
    for (let i = 1; i < W.length; i++) { expect(W[i][1]).toBeGreaterThanOrEqual(W[i - 1][1]); expect(W[i][0]).toBeGreaterThanOrEqual(W[i - 1][0]); }
    for (const s of week) { const t = (s.t0 + s.t1) / 2; expect(realAt(W, playAt(W, t))).toBeCloseTo(t, 6); }
    expect(playAt(W, 0)).toBe(0); expect(playAt(W, 1e9)).toBe(W.at(-1)![1]);
  });
});
