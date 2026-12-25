import { modeOf, type Mode, type MonthDoc } from './types';

/** Un tramo dibujable: polilínea con su modo, y la hora (minutos UTC) de cada vértice */
export interface Segment { mode: Mode; t0: number; t1: number; coords: [number, number][]; times: number[] }
export interface Visit { t0: number; t1: number; lng: number; lat: number; kind: number }

const GAP = 20;    // minutos sin señal que cortan un recorrido…
const FAR = 0.03;  // …o salto en grados (~3 km), siempre que no sea dentro de una misma actividad

/**
 * Tramos y visitas entre dos instantes (minutos UTC). Los tramos salen ordenados y sin solaparse.
 * - Los puntos GPS se unen en polilíneas junto con el inicio y el fin de cada actividad, así que los
 *   vuelos y trenes sin señal (o con pocos puntos muy separados) también se dibujan enteros.
 * - Dentro de una actividad nunca se corta; fuera, con un hueco de más de GAP minutos o FAR grados.
 * - Cada polilínea toma el modo de la actividad que la cubre (si no hay, "other").
 * Con «Por las calles», data.ts los cambia luego por su reconstrucción (osm/match.ts).
 */
export function buildSegments(docs: MonthDoc[], from: number, to: number): { segs: Segment[]; visits: Visit[] } {
  const acts: { t0: number; t1: number; mode: Mode; a: number[] }[] = [], visits: Visit[] = [];
  for (const D of docs) {
    for (let i = 0; i < D.a.length; i += 8) {
      if (D.a[i + 1] < from || D.a[i] > to) continue;
      acts.push({ t0: D.a[i], t1: D.a[i + 1], mode: modeOf(D.a[i + 6]), a: D.a.slice(i, i + 8) });
    }
    for (let i = 0; i < D.v.length; i += 5) {
      if (D.v[i + 1] < from || D.v[i] > to) continue;
      visits.push({ t0: D.v[i], t1: D.v[i + 1], lat: D.v[i + 2] / 1e5, lng: D.v[i + 3] / 1e5, kind: D.v[i + 4] });
    }
  }
  acts.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);

  // vértices: extremos de las actividades + puntos GPS. `o` desempata a igual hora: inicio, puntos, fin
  type Vertex = { t: number; lng: number; lat: number; act: number; o: 0 | 1 | 2 };
  const V: Vertex[] = [];
  let end = -Infinity;
  acts.forEach((q, act) => {
    // si dos actividades se solapan manda la primera, y la segunda empieza donde acaba esa
    const t0 = Math.max(q.t0, end);
    if (t0 > q.t1) { q.t0 = q.t1 = NaN; return; }
    q.t0 = t0; end = q.t1;
    V.push({ t: t0, lat: q.a[2] / 1e5, lng: q.a[3] / 1e5, act, o: 0 }, { t: q.t1, lat: q.a[4] / 1e5, lng: q.a[5] / 1e5, act, o: 2 });
  });
  const live = acts.map((q, i) => ({ t0: q.t0, t1: q.t1, i })).filter(q => !Number.isNaN(q.t0));
  for (const D of docs) {
    let j = 0;
    for (let i = 0; i < D.p.length; i += 3) {
      const t = D.p[i];
      if (t < from || t > to) continue;
      while (j < live.length && live[j].t1 < t) j++;
      V.push({ t, lat: D.p[i + 1] / 1e5, lng: D.p[i + 2] / 1e5, act: j < live.length && live[j].t0 <= t ? live[j].i : -1, o: 1 });
    }
  }
  V.sort((a, b) => a.t - b.t || a.act - b.act || a.o - b.o);

  const segs: Segment[] = [];
  let cur: Segment | null = null, last: Vertex | null = null;
  const push = () => { if (cur && cur.coords.length > 1) segs.push(cur); cur = null; };
  for (const v of V) {
    const mode: Mode = v.act < 0 ? 'other' : acts[v.act].mode;
    const cut = !last || (!(v.act >= 0 && v.act === last.act) && (v.t - last.t > GAP || Math.abs(v.lat - last.lat) + Math.abs(v.lng - last.lng) > FAR));
    if (cut || cur!.mode !== mode) {
      push();
      // al cambiar de modo sin corte, el tramo nuevo arranca en el último punto del anterior
      cur = cut ? { mode, t0: v.t, t1: v.t, coords: [], times: [] } : { mode, t0: last!.t, t1: v.t, coords: [[last!.lng, last!.lat]], times: [last!.t] };
    }
    cur!.coords.push([v.lng, v.lat]); cur!.times.push(v.t); cur!.t1 = v.t;
    last = v;
  }
  push();
  return { segs, visits };
}

/** Índice del último elemento con valor <= x en una lista ordenada (-1 si no hay) */
export function lastAtOrBefore(n: number, valueAt: (i: number) => number, x: number) {
  let lo = -1, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (valueAt(m) <= x) lo = m; else hi = m; }
  return lo;
}

/** Posición en un tramo a una hora: vértice ya pasado e interpolación hasta el siguiente */
export function positionAt(s: Segment, t: number): { index: number; pos: [number, number] } {
  const n = s.coords.length, i = Math.max(0, lastAtOrBefore(n, k => s.times[k], t));
  if (i >= n - 1) return { index: n - 1, pos: s.coords[n - 1] };
  const a = s.coords[i], b = s.coords[i + 1], k = Math.max(0, Math.min(1, (t - s.times[i]) / (s.times[i + 1] - s.times[i])));
  return { index: i, pos: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] };
}

/**
 * Los vuelos, en arco. De un avión suele saberse poco más que de dónde sale y adónde llega: entre dos puntos muy
 * separados se sigue el círculo máximo y, si no hay nada por medio, con algo de curva hacia el norte (o hacia el sur, en
 * el otro hemisferio), como en los mapas de las aerolíneas. Solo para dibujar: los kilómetros se cuentan sin la curva.
 */
export function arcs(segs: Segment[]): Segment[] {
  const R = Math.PI / 180, STEPS = 48;
  return segs.map(s => {
    if (s.mode !== 'flight') return s;
    const coords: [number, number][] = [s.coords[0]], times = [s.times[0]];
    const unit = ([x, y]: [number, number]) => [Math.cos(y * R) * Math.cos(x * R), Math.cos(y * R) * Math.sin(x * R), Math.sin(y * R)];
    const angle = (i: number) => { const a = unit(s.coords[i - 1]), b = unit(s.coords[i]); return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); };
    const w = s.coords.map((_, i) => i ? angle(i) : 0), total = w.reduce((a, b) => a + b, 0);
    for (let i = 1; i < s.coords.length; i++) {
      const p = s.coords[i - 1], q = s.coords[i];
      if (w[i] > 0.015 && w[i] < 3.1) { // unos 100 km; en las antípodas no hay un único camino
        const a = unit(p), b = unit(q), bend = w[i] > total * 0.8 ? 0.12 * Math.min(w[i], 0.5) * (p[1] + q[1] < 0 ? -1 : 1) : 0;
        // perpendicular al recorrido: hacia ahí se comba
        const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = Math.hypot(...n) || 1, side = bend / len * (n[2] < 0 ? -1 : 1);
        for (let k = 1; k < STEPS; k++) {
          const f = k / STEPS, u = Math.sin((1 - f) * w[i]) / Math.sin(w[i]), v = Math.sin(f * w[i]) / Math.sin(w[i]), c = side * 4 * f * (1 - f);
          const [x, y, z] = [0, 1, 2].map(j => a[j] * u + b[j] * v + n[j] * c), before = coords.at(-1)![0];
          const lng = Math.atan2(y, x) / R; // sin saltos al cruzar el antimeridiano
          coords.push([lng + 360 * Math.round((before - lng) / 360), Math.atan2(z, Math.hypot(x, y)) / R]);
          times.push(s.times[i - 1] + (s.times[i] - s.times[i - 1]) * f);
        }
      }
      coords.push([q[0] + 360 * Math.round((coords.at(-1)![0] - q[0]) / 360), q[1]]); times.push(s.times[i]);
    }
    return { ...s, coords, times };
  });
}

/** Minutos "de reproducción" que dura cualquier parada, sea de 10 min o de 10 horas */
export const IDLE = 4;

/** Tabla [tiempo real, tiempo de reproducción]: los tramos cuentan enteros y los huecos, como mucho IDLE */
export function buildWarp(segs: Segment[]): [number, number][] {
  const W: [number, number][] = [];
  let acc = 0, prev = segs[0]?.t0 ?? 0;
  for (const s of segs) {
    acc += Math.min(IDLE, Math.max(0, s.t0 - prev)); W.push([s.t0, acc]);
    acc += s.t1 - s.t0; W.push([s.t1, acc]);
    prev = s.t1;
  }
  return W;
}

/** tiempo de reproducción → tiempo real */
export function realAt(W: [number, number][], pb: number) {
  if (!W.length) return 0;
  const i = Math.max(0, lastAtOrBefore(W.length, k => W[k][1], pb));
  if (i >= W.length - 1) return W[W.length - 1][0];
  const [t0, p0] = W[i], [t1, p1] = W[i + 1];
  return t0 + (t1 - t0) * Math.max(0, Math.min(1, (pb - p0) / (p1 - p0)));
}

/** tiempo real → tiempo de reproducción: la inversa de realAt */
export function playAt(W: [number, number][], t: number) {
  if (!W.length) return 0;
  const i = lastAtOrBefore(W.length, k => W[k][0], t);
  if (i < 0) return 0;
  if (i >= W.length - 1) return W[W.length - 1][1];
  const [t0, p0] = W[i], [t1, p1] = W[i + 1];
  return p0 + (p1 - p0) * (t1 > t0 ? (t - t0) / (t1 - t0) : 0);
}

/** Kilómetros por modo y días con algún recorrido de un periodo */
export function summarize(segs: Segment[]) {
  const km: Record<Mode, number> = { walk: 0, car: 0, train: 0, flight: 0, other: 0 }, days = new Set<number>(), R = Math.PI / 180;
  for (const s of segs) {
    days.add(Math.floor(s.t0 / 1440));
    for (let i = 1; i < s.coords.length; i++) {
      const [x0, y0] = s.coords[i - 1], [x1, y1] = s.coords[i];
      const h = Math.sin((y1 - y0) * R / 2) ** 2 + Math.cos(y0 * R) * Math.cos(y1 * R) * Math.sin((x1 - x0) * R / 2) ** 2;
      km[s.mode] += 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
  }
  return { km, days: days.size };
}
