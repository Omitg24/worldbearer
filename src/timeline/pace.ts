import { kmApart, RAD, type Point } from '../lib/geo';
import type { Segment, Visit } from './segments';

/**
 * El ritmo automático de Cronos: los días en casa pasan volando, la rutina deprisa y los viajes con calma.
 * Cada día (UTC) se clasifica por lo lejos que se llega de casa ese día, y de ahí sale cuánto dura en pantalla. En los
 * viajes, lo que se ve despacio es lo que se anda: los traslados solo cuentan de dónde a dónde.
 */
export type Pace = 'home' | 'daily' | 'trip';

const HOME_KM = 1.5, TRIP_KM = 40;
/** Segundos en pantalla de un día entero de rutina, contando recorridos y paradas */
const DAY = { home: 0.25, daily: 0.9 };
/**
 * En un viaje, un paseo dura según lo que se anda y no según las horas: así el punto va siempre a paso de paseo y una
 * mañana en un museo no lo deja clavado. En km por segundo y, para los saltos del GPS, minutos por segundo.
 */
const WALK = { km: 0.25, min: 2, longest: 40 };
/** Un traslado: lo que dura como poco, los minutos que añaden otro segundo y lo que dura como mucho */
const RIDE = { least: 0.6, min: 60, longest: 3 };
/** Un vuelo necesita algo más: hay que ver el arco y adónde lleva */
const FLIGHT = { least: 2.5, min: 300, longest: 4 };
/** km/h. Sin saber cómo ibas, hasta aquí se cuenta como andar */
const ON_FOOT = 7;
/** En un viaje, las paradas se notan; de noche, un poco más */
const STOP = 0.9, NIGHT = 1.3;

/** Distancia aproximada, de sobra para decidir si algo está cerca o lejos */
const km = (a: Point, lng: number, lat: number) => Math.hypot((lat - a.lat), (((lng - a.lng + 540) % 360) - 180) * Math.cos(a.lat * RAD)) * 111.2;
const dayOf = (t: number) => Math.floor(t / 1440);

/**
 * Dónde estaba tu casa cada día. Por orden: la visita que Google marca como casa más cercana en el tiempo, la casa que
 * hayas apuntado para esa fecha o, si no hay nada, el sitio donde más horas has estado parado en el periodo y alrededor.
 */
function homeFinder(segs: Segment[], visits: Visit[], noted: (t: number) => Point | undefined, around: Visit[]) {
  const known = [...visits, ...around].filter(v => v.kind === 1).sort((a, b) => a.t0 - b.t0);
  let usual: Point | undefined | null = null;
  const mostly = () => {
    if (usual !== null) return usual;
    const at = new Map<string, Point & { t: number }>();
    const stay = (lng: number, lat: number, t: number) => { const k = `${lat.toFixed(2)},${lng.toFixed(2)}`, o = at.get(k) ?? { lat, lng, t: 0 }; o.t += t; at.set(k, o); };
    for (let i = 1; i < segs.length; i++) stay(...segs[i - 1].coords.at(-1)!, segs[i].t0 - segs[i - 1].t1);
    for (const v of around) stay(v.lng, v.lat, v.t1 - v.t0);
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

/**
 * Cómo fue el día de cada tramo. Los tramos llegan ordenados. `around` son las visitas de antes y después del periodo:
 * viendo solo un viaje, sin ellas el hotel pasaría por tu casa.
 */
export function paceOf(segs: Segment[], visits: Visit[] = [], noted: (t: number) => Point | undefined = () => undefined, around: Visit[] = []): Pace[] {
  const home = homeFinder(segs, visits, noted, around), local: boolean[] = [], days = new Map<number, { far: number; at: string; back: boolean; first: number }>();
  segs.forEach((s, i) => {
    const day = dayOf(s.t0), h = home(day), d = days.get(day) ?? { far: h ? 0 : Infinity, at: '', back: false, first: i };
    if (h) {
      let far = 0;
      for (const [lng, lat] of s.coords) { const x = km(h, lng, lat); far = Math.max(far, x); if (x > d.far) { d.far = x; d.at = `${lat.toFixed(1)},${lng.toFixed(1)}`; } }
      local[i] = far <= TRIP_KM;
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
  // el día que sales o vuelves, lo que haces aún cerca de casa no es el viaje
  return segs.map((s, i) => { const k = kind.get(dayOf(s.t0))!; return k === 'trip' && local[i] ? 'daily' : k; });
}

/** Lo que dura en pantalla un recorrido de un viaje */
function tripSeconds(s: Segment) {
  const min = s.t1 - s.t0, ride = ({ least, min: per, longest }: typeof RIDE) => Math.min(longest, least + min / per);
  if (s.mode === 'flight') return ride(FLIGHT);
  if (s.mode === 'car' || s.mode === 'train') return ride(RIDE);
  let length = 0;
  for (let i = 1; i < s.coords.length; i++) length += kmApart(...s.coords[i - 1], ...s.coords[i]);
  if (s.mode === 'other' && length * 60 > ON_FOOT * min) return ride(RIDE);
  return Math.min(WALK.longest, length / WALK.km, min / WALK.min);
}

/** Como buildWarp, pero en segundos de pantalla y con cada día a su ritmo */
export function buildPacedWarp(segs: Segment[], pace: Pace[]): [number, number][] {
  const W: [number, number][] = [], total = new Map<number, number>();
  segs.forEach(s => total.set(dayOf(s.t0), (total.get(dayOf(s.t0)) ?? 0) + s.t1 - s.t0 + 1));
  const away = new Set(segs.filter((_, i) => pace[i] === 'trip').map(s => dayOf(s.t0))); // días de viaje
  let acc = 0;
  segs.forEach((s, i) => {
    const p = pace[i], min = s.t1 - s.t0, prev = segs[i - 1];
    if (prev) {
      const gap = Math.max(0, s.t0 - prev.t1), trip = p === 'trip' || pace[i - 1] === 'trip';
      acc += trip ? Math.min(gap >= 300 ? NIGHT : STOP, gap / 12) : Math.min(0.04, gap / 100);
    }
    W.push([s.t0, acc]);
    // de camino al aeropuerto se va deprisa, pero que se vea
    acc += p === 'trip' ? tripSeconds(s) : away.has(dayOf(s.t0)) ? Math.min(DAY.daily, tripSeconds(s)) : DAY[p] * (min + 1) / total.get(dayOf(s.t0))!;
    W.push([s.t1, acc]);
  });
  return W;
}
