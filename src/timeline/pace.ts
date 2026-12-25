import type { Segment, Visit } from './segments';
import type { Mode } from './types';

/**
 * El ritmo automático de Cronos: los días en casa pasan volando, la rutina deprisa y los viajes con calma.
 * Cada día (UTC) se clasifica por lo lejos que se llega de casa ese día, y de ahí sale cuánto dura en pantalla.
 */
export type Pace = 'home' | 'daily' | 'trip';
export interface Point { lat: number; lng: number }

const HOME_KM = 1.5, TRIP_KM = 40;
/** Segundos en pantalla de un día entero de rutina, contando recorridos y paradas */
const DAY = { home: 0.25, daily: 0.9 };
/** En un viaje: minutos reales por segundo según cómo te mueves, y lo que dura como mucho un recorrido */
const RATE: Record<Mode, number> = { walk: 8, other: 14, car: 22, train: 30, flight: 70 };
const LONGEST = 14, SHORTEST = 0.4;
/** Un vuelo no baja de esto: hay que ver el arco y adónde lleva */
const FLIGHT = 4;
/** En un viaje, las paradas se notan; de noche, un poco más */
const STOP = 0.9, NIGHT = 1.3;

const RAD = Math.PI / 180;
/** Distancia aproximada, de sobra para decidir si algo está cerca o lejos */
const km = (a: Point, lng: number, lat: number) => Math.hypot((lat - a.lat), (((lng - a.lng + 540) % 360) - 180) * Math.cos(a.lat * RAD)) * 111.2;
const dayOf = (t: number) => Math.floor(t / 1440);

/**
 * Dónde estaba tu casa cada día. Por orden: la visita que Google marca como casa más cercana en el tiempo, la casa que
 * hayas apuntado para esa fecha o, si no hay nada, el sitio donde más horas has estado parado en el periodo.
 */
function homeFinder(segs: Segment[], visits: Visit[], noted: (t: number) => Point | undefined) {
  const known = visits.filter(v => v.kind === 1).sort((a, b) => a.t0 - b.t0);
  let usual: Point | undefined | null = null;
  const mostly = () => {
    if (usual !== null) return usual;
    const at = new Map<string, Point & { t: number }>();
    for (let i = 1; i < segs.length; i++) {
      const [lng, lat] = segs[i - 1].coords.at(-1)!, k = `${lat.toFixed(2)},${lng.toFixed(2)}`, o = at.get(k) ?? { lat, lng, t: 0 };
      o.t += segs[i].t0 - segs[i - 1].t1; at.set(k, o);
    }
    let best: (Point & { t: number }) | undefined;
    for (const o of at.values()) if (!best || o.t > best.t) best = o;
    return usual = best;
  };
  let i = 0;
  return (day: number): Point | undefined => { // los días se piden en orden
    if (!known.length) return noted(day * 1440 + 720) ?? mostly();
    const t = day * 1440 + 720;
    while (i < known.length - 1 && Math.abs(known[i + 1].t0 - t) <= Math.abs(known[i].t0 - t)) i++;
    return known[i];
  };
}

/** Cómo fue el día de cada tramo. Los tramos llegan ordenados */
export function paceOf(segs: Segment[], visits: Visit[] = [], noted: (t: number) => Point | undefined = () => undefined): Pace[] {
  const home = homeFinder(segs, visits, noted), days = new Map<number, { far: number; at: string; back: boolean; first: number }>();
  segs.forEach((s, i) => {
    const day = dayOf(s.t0), h = home(day), d = days.get(day) ?? { far: h ? 0 : Infinity, at: '', back: false, first: i };
    if (h) {
      for (const [lng, lat] of s.coords) { const x = km(h, lng, lat); if (x > d.far) { d.far = x; d.at = `${lat.toFixed(1)},${lng.toFixed(1)}`; } }
      const [a, b] = [segs[d.first].coords[0], s.coords.at(-1)!];
      d.back = km(h, a[0], a[1]) < 5 && km(h, b[0], b[1]) < 5;
    }
    days.set(day, d);
  });
  // ir y volver en el día al mismo sitio lejano una y otra vez no es un viaje: es ir a trabajar
  const often = new Map<string, number>();
  for (const d of days.values()) if (d.back && d.far > TRIP_KM) often.set(d.at, (often.get(d.at) ?? 0) + 1);
  const kind = new Map<number, Pace>();
  for (const [k, d] of days) {
    const commute = d.back && often.get(d.at)! >= Math.max(5, days.size * 0.15);
    kind.set(k, d.far <= HOME_KM ? 'home' : d.far <= TRIP_KM || commute ? 'daily' : 'trip');
  }
  return segs.map(s => kind.get(dayOf(s.t0))!);
}

/** Como buildWarp, pero en segundos de pantalla y con cada día a su ritmo */
export function buildPacedWarp(segs: Segment[], pace: Pace[]): [number, number][] {
  const W: [number, number][] = [], total = new Map<number, number>();
  segs.forEach(s => total.set(dayOf(s.t0), (total.get(dayOf(s.t0)) ?? 0) + s.t1 - s.t0 + 1));
  let acc = 0;
  segs.forEach((s, i) => {
    const p = pace[i], min = s.t1 - s.t0, prev = segs[i - 1];
    if (prev) {
      const gap = Math.max(0, s.t0 - prev.t1), trip = p === 'trip' || pace[i - 1] === 'trip';
      acc += trip ? Math.min(gap >= 300 ? NIGHT : STOP, gap / 12) : Math.min(0.04, gap / 100);
    }
    W.push([s.t0, acc]);
    acc += p === 'trip' ? Math.max(s.mode === 'flight' ? FLIGHT : 0, Math.min(LONGEST, SHORTEST + min / RATE[s.mode])) : DAY[p] * (min + 1) / total.get(dayOf(s.t0))!;
    W.push([s.t1, acc]);
  });
  return W;
}
