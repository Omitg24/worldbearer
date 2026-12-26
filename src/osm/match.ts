import { RAD } from '../lib/geo';
import type { Segment } from '../timeline/segments';
import type { MonthDoc } from '../timeline/types';
import { BACKWARD, CAR, CELL, cellKey, FORWARD, RAIL, WALK, type Way } from './overpass';

/**
 * Recorridos sobre las calles (map matching). Funciones puras: se ejecutan en streets.worker.ts.
 *
 * Para cada punto GPS se miran las vías cercanas en las que podría estar, y entre todas las combinaciones se elige la
 * que menos se aleja de los puntos y menos rodeos da (Viterbi, como en Newson y Krumm, 2009). Así un punto que cae más
 * cerca de la calzada contraria no estropea el recorrido. Donde no hay una ruta creíble, el tramo se queda recto.
 */
type Kind = 'walk' | 'car' | 'train';
interface Rule { flag: number; radius: number; sigma: number; stretch: number; extra: number; speed: number }
/** radio de búsqueda y error típico del GPS (m); ruta más larga admitida (× distancia + m); velocidad máxima (m/s: a pie entran las bicis) */
const RULES: Record<Kind, Rule> = {
  walk: { flag: WALK, radius: 55, sigma: 12, stretch: 1.6, extra: 250, speed: 7 },
  car: { flag: CAR, radius: 75, sigma: 15, stretch: 1.7, extra: 600, speed: 50 },
  train: { flag: RAIL, radius: 160, sigma: 40, stretch: 1.5, extra: 900, speed: 85 },
};
const CHOICES = 4, NEAR = 20;
/** Entre dos puntos más separados que esto no se busca: sería inventar (y descargar medio país) */
export const FAR = 80_000;
export const matchable = (s: Segment): s is Segment & { mode: Kind } => s.mode in RULES;

const M = 111_320;
const meters = (x0: number, y0: number, x1: number, y1: number) => Math.hypot((x1 - x0) * Math.cos((y0 + y1) / 2 * RAD), y1 - y0) * M;

/** Celdas de calles que hacen falta para un tramo: todas las vías junto a los puntos y las carreteras de entre medias */
export function cellsFor(s: Segment, full: Set<string>, main: Set<string>) {
  const around = (set: Set<string>, x: number, y: number, m: number) => {
    const k = Math.cos(y * RAD), n = Math.ceil(2 * m / CELL), mx = m / k, nx = Math.ceil(2 * mx / CELL);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= nx; j++) set.add(cellKey(y - m + 2 * m * i / n, x - mx + 2 * mx * j / nx));
  };
  s.coords.forEach(([x, y], i) => {
    around(s.mode === 'train' ? main : full, x, y, 0.003);
    if (!i) return;
    const [px, py] = s.coords[i - 1], d = meters(px, py, x, y);
    if (d < 500 || d > (s.mode === 'walk' ? 8000 : FAR)) return;
    const n = Math.ceil(d / M / 0.01), m = s.mode === 'walk' ? 0.004 : Math.min(0.03, 0.005 + d / M * 0.12);
    for (let k = 1; k < n; k++) around(s.mode === 'walk' ? full : main, px + (x - px) * k / n, py + (y - py) * k / n, m);
  });
}

/* ---------- grafo ---------- */
export interface Graph {
  x: Float64Array; y: Float64Array;                                     // nodos, en grados
  from: Int32Array; to: Int32Array; len: Float64Array; flags: Uint8Array; // aristas
  first: Int32Array; next: Int32Array;                                  // aristas de cada nodo: 2e = desde `from`, 2e + 1 = desde `to`
  grid: Map<number, number[]>;
  dist: Float64Array; prev: Int32Array; mark: Int32Array; round: number; // cuentas de la búsqueda, reutilizadas
}
const G = 0.002, slot = (x: number, y: number) => (Math.floor(x / G) + 100_000) * 200_000 + Math.floor(y / G) + 50_000;

export function buildGraph(ways: Way[]): Graph {
  const id = new Map<number, number>(), X: number[] = [], Y: number[] = [];
  const total = ways.reduce((n, w) => n + w.nodes.length - 1, 0), from = new Int32Array(total), to = new Int32Array(total), len = new Float64Array(total), flags = new Uint8Array(total);
  let e = 0;
  for (const w of ways) {
    let a = -1;
    for (let i = 0; i < w.nodes.length; i++) {
      let b = id.get(w.nodes[i]);
      if (b === undefined) { b = X.length; id.set(w.nodes[i], b); X.push(w.geom[2 * i] / 1e7); Y.push(w.geom[2 * i + 1] / 1e7); }
      if (a >= 0 && a !== b) { from[e] = a; to[e] = b; len[e] = meters(X[a], Y[a], X[b], Y[b]); flags[e++] = w.flags; }
      a = b;
    }
  }
  const n = X.length, first = new Int32Array(n).fill(-1), next = new Int32Array(2 * e), grid = new Map<number, number[]>();
  for (let i = 0; i < e; i++) {
    next[2 * i] = first[from[i]]; first[from[i]] = 2 * i; next[2 * i + 1] = first[to[i]]; first[to[i]] = 2 * i + 1;
    const [ax, bx, ay, by] = [X[from[i]], X[to[i]], Y[from[i]], Y[to[i]]];
    for (let x = Math.floor(Math.min(ax, bx) / G); x <= Math.floor(Math.max(ax, bx) / G); x++) for (let y = Math.floor(Math.min(ay, by) / G); y <= Math.floor(Math.max(ay, by) / G); y++) {
      const k = slot((x + 0.5) * G, (y + 0.5) * G), L = grid.get(k); if (L) L.push(i); else grid.set(k, [i]);
    }
  }
  return { x: Float64Array.from(X), y: Float64Array.from(Y), from: from.subarray(0, e), to: to.subarray(0, e), len, flags, first, next, grid, dist: new Float64Array(n), prev: new Int32Array(n), mark: new Int32Array(n), round: 0 };
}

/** Un sitio sobre una arista: a qué fracción de ella y a cuántos metros del punto GPS */
interface Spot { e: number; f: number; d: number; x: number; y: number }

function spotsNear(g: Graph, x: number, y: number, r: Rule): Spot[] {
  const k = Math.cos(y * RAD), ry = r.radius / M, rx = ry / k, best = new Map<number, Spot>(), seen = new Set<number>();
  for (let i = Math.floor((x - rx) / G); i <= Math.floor((x + rx) / G); i++) for (let j = Math.floor((y - ry) / G); j <= Math.floor((y + ry) / G); j++) for (const e of g.grid.get(slot((i + 0.5) * G, (j + 0.5) * G)) ?? []) {
    if (!(g.flags[e] & r.flag) || seen.has(e)) continue;
    seen.add(e);
    const ax = (g.x[g.from[e]] - x) * k * M, ay = (g.y[g.from[e]] - y) * M, dx = (g.x[g.to[e]] - x) * k * M - ax, dy = (g.y[g.to[e]] - y) * M - ay, l = dx * dx + dy * dy;
    const f = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, px = ax + f * dx, py = ay + f * dy, d = Math.hypot(px, py);
    if (d <= r.radius) best.set(e, { e, f, d, x: x + px / k / M, y: y + py / M });
  }
  // aristas seguidas de la misma calle dan casi el mismo sitio: con una basta
  const out: Spot[] = [];
  for (const s of [...best.values()].sort((a, b) => a.d - b.d)) {
    if (out.length < CHOICES && !out.some(o => meters(o.x, o.y, s.x, s.y) < 4 && !((g.flags[o.e] ^ g.flags[s.e]) & (FORWARD | BACKWARD)))) out.push(s);
  }
  return out;
}

/** Las rutas más cortas desde un sitio hasta otros, sin pasar de `max` metros. Dijkstra con montículo */
function routes(g: Graph, a: Spot, goals: Spot[], r: Rule, max: number): ({ len: number; path: number[] } | null)[] {
  const car = r.flag === CAR, ahead = (e: number) => !car || !(g.flags[e] & BACKWARD), back = (e: number) => !car || !(g.flags[e] & FORWARD);
  const round = ++g.round, H: number[] = [], C: number[] = []; // nodos y costes, en paralelo
  const push = (n: number, c: number, p: number) => {
    if (c > max || (g.mark[n] === round && g.dist[n] <= c)) return;
    g.mark[n] = round; g.dist[n] = c; g.prev[n] = p;
    let i = H.length; H.push(n); C.push(c);
    while (i) { const u = (i - 1) >> 1; if (C[u] <= c) break; H[i] = H[u]; C[i] = C[u]; i = u; }
    H[i] = n; C[i] = c;
  };
  const L = g.len[a.e];
  if (ahead(a.e)) push(g.to[a.e], (1 - a.f) * L, -1);
  if (back(a.e)) push(g.from[a.e], a.f * L, -1);
  const best = goals.map(b => {
    if (b.e !== a.e) return { len: Infinity, node: -1 };
    const go = (b.f - a.f) * L; // en la misma arista; un poco hacia atrás en un sentido único es ruido del GPS
    return go >= 0 ? ahead(a.e) || go < 30 ? { len: ahead(a.e) ? go : 0, node: -1 } : { len: Infinity, node: -1 } : back(a.e) || -go < 30 ? { len: back(a.e) ? -go : 0, node: -1 } : { len: Infinity, node: -1 };
  });
  while (H.length) {
    const n = H[0], c = C[0], ln = H.pop()!, lc = C.pop()!, size = H.length;
    if (size) {
      let i = 0;
      for (let k = 1; k < size; k = 2 * i + 1) { if (k + 1 < size && C[k + 1] < C[k]) k++; if (C[k] >= lc) break; H[i] = H[k]; C[i] = C[k]; i = k; }
      H[i] = ln; C[i] = lc;
    }
    if (c > g.dist[n]) continue;
    if (best.every(b => b.len <= c)) break;
    goals.forEach((b, i) => {
      if (n === g.from[b.e] && ahead(b.e) && c + b.f * g.len[b.e] < best[i].len) best[i] = { len: c + b.f * g.len[b.e], node: n };
      if (n === g.to[b.e] && back(b.e) && c + (1 - b.f) * g.len[b.e] < best[i].len) best[i] = { len: c + (1 - b.f) * g.len[b.e], node: n };
    });
    for (let h = g.first[n]; h >= 0; h = g.next[h]) {
      const e = h >> 1; if (!(g.flags[e] & r.flag) || !(h & 1 ? back(e) : ahead(e))) continue;
      push(h & 1 ? g.from[e] : g.to[e], c + g.len[e], n);
    }
  }
  return best.map(b => {
    if (b.len > max) return null;
    const path: number[] = [];
    for (let n = b.node; n >= 0; n = g.prev[n]) path.push(n);
    return { len: b.len, path: path.reverse() };
  });
}

/** Trozo de recorrido entre dos puntos GPS, ya sobre las calles (o recto, si `ok` es falso) */
export interface Piece { t0: number; t1: number; ok: boolean; coords: [number, number][] }

/** Pega un tramo a las calles. null si no se ha podido en ninguna parte */
export function matchSegment(g: Graph, s: Segment): Piece[] | null {
  if (!matchable(s)) return null;
  const r = RULES[s.mode], P: { t: number; x: number; y: number }[] = [];
  s.coords.forEach(([x, y], i) => {
    const p = { t: s.times[i], x, y }, last = P.at(-1);
    if (!last || meters(last.x, last.y, x, y) >= NEAR) P.push(p);
    else if (i === s.coords.length - 1 && P.length > 1) P[P.length - 1] = p; // el final cuenta siempre
  });
  if (P.length < 2) return null;
  type State = Spot & { cost: number; from: number; path: number[] };
  const steps: State[][] = P.map(p => spotsNear(g, p.x, p.y, r).map(c => ({ ...c, cost: 0.5 * (c.d / r.sigma) ** 2, from: -1, path: [] })));
  for (let i = 1; i < P.length; i++) {
    const A = steps[i - 1], B = steps[i]; if (!A.length || !B.length) continue;
    const gc = meters(P[i - 1].x, P[i - 1].y, P[i].x, P[i].y); if (gc > FAR) continue;
    // las horas vienen en minutos: dos puntos del mismo minuto pueden estar casi a uno de distancia
    const max = Math.min(r.stretch * gc + r.extra, (P[i].t - P[i - 1].t + 1) * 60 * r.speed), own = B.map(b => b.cost), found = B.map(() => ({ cost: Infinity, from: -1, path: [] as number[] }));
    A.forEach((a, k) => a.cost < Infinity && routes(g, a, B, r, max).forEach((w, j) => {
      const cost = w ? a.cost + own[j] + Math.abs(w.len - gc) / (40 + 0.15 * gc) : Infinity;
      if (w && cost < found[j].cost) found[j] = { cost, from: k, path: w.path };
    }));
    // si a alguno se llega, los que no quedan descartados; si no se llega a ninguno, se empieza de nuevo desde aquí
    if (found.some(f => f.from >= 0)) B.forEach((b, j) => Object.assign(b, found[j]));
  }
  const pick: (State | undefined)[] = P.map(() => undefined);
  for (let i = P.length - 1; i >= 0; i--) {
    const after = pick[i + 1];
    pick[i] = after && after.from >= 0 ? steps[i][after.from] : steps[i].reduce<State | undefined>((a, b) => !a || b.cost < a.cost ? b : a, undefined);
  }
  const out: Piece[] = [], at = (i: number): [number, number] => { const c = pick[i]; return c ? [c.x, c.y] : [P[i].x, P[i].y]; };
  for (let i = 1; i < P.length; i++) {
    const c = pick[i], ok = !!c && c.from >= 0;
    out.push({ t0: P[i - 1].t, t1: P[i].t, ok, coords: simplify([at(i - 1), ...(ok ? c.path.map((n): [number, number] => [g.x[n], g.y[n]]) : []), at(i)]) });
  }
  return out.some(p => p.ok) ? out : null;
}

/** Douglas-Peucker, a unos 2 m */
function simplify(p: [number, number][], tolerance = 2.2e-5): [number, number][] {
  const keep = new Uint8Array(p.length), stack: [number, number][] = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!, dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l = Math.hypot(dx, dy); let far = tolerance, at = -1;
    for (let i = a + 1; i < b; i++) { const qx = p[i][0] - p[a][0], qy = p[i][1] - p[a][1], d = l ? Math.abs(dx * qy - dy * qx) / l : Math.hypot(qx, qy); if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/* ---------- guardar y volver a montar ---------- */
/** Un mes ya reconstruido (almacén `routes`). `r`: trozos [t0, t1, n, lat0, lng0, dlat, dlng, …] en 1e-5 grados; `sig` dice de qué datos salió */
export interface Routes { sig: string; r: number[]; ok: number; pairs: number }

/** Cambia si cambian los recorridos del mes, y entonces hay que rehacerlo */
export function signature(d: MonthDoc) { let h = 7; for (const L of [d.a, d.p]) for (const v of L) h = (Math.imul(h, 31) + v) | 0; return `1:${d.a.length}:${d.p.length}:${h}`; }

export function pack(P: Piece[], r: number[]) {
  for (const p of P) {
    const q = p.coords.map(([x, y]) => [Math.round(y * 1e5), Math.round(x * 1e5)]);
    r.push(p.t0, p.t1, q.length, q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) r.push(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  }
}

/** Cambia los tramos por su versión sobre las calles. Conserva cuántos son y sus horas de inicio y fin */
export function onStreets(segs: Segment[], docs: Routes[]): Segment[] {
  const P: { t0: number; t1: number; at: number; r: number[] }[] = [];
  for (const { r } of docs) for (let i = 0; i < r.length; i += 5 + 2 * (r[i + 2] - 1)) P.push({ t0: r[i], t1: r[i + 1], at: i, r });
  P.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
  let j = 0, end: { t: number; was: [number, number]; now: [number, number] } | null = null;
  return segs.map(s => {
    const prev = end; end = null;
    const joined = (c: [number, number][], t: number[]): Segment => {
      // si este tramo salía del final del anterior, que siga saliendo de ahí
      if (prev && prev.t === s.t0 && prev.was[0] === s.coords[0][0] && prev.was[1] === s.coords[0][1] && (c[0][0] !== prev.now[0] || c[0][1] !== prev.now[1])) { c = [prev.now, ...c]; t = [s.t0, ...t]; }
      end = { t: s.t1, was: s.coords.at(-1)!, now: c.at(-1)! };
      return { ...s, coords: c, times: t };
    };
    if (!matchable(s)) return joined(s.coords, s.times);
    while (j < P.length && P[j].t0 < s.t0) j++;
    const coords: [number, number][] = [], times: number[] = []; let k = j;
    for (; k < P.length && P[k].t1 <= s.t1 && (P[k].t0 < s.t1 || s.t0 === s.t1); k++) {
      const { r, at, t0, t1 } = P[k], n = r[at + 2]; let la = r[at + 3], ln = r[at + 4];
      const c: [number, number][] = [[ln / 1e5, la / 1e5]], d = [0];
      for (let i = 1; i < n; i++) { la += r[at + 3 + 2 * i]; ln += r[at + 4 + 2 * i]; c.push([ln / 1e5, la / 1e5]); d.push(d[i - 1] + meters(...c[i - 1], ...c[i])); }
      // dentro del trozo se va a velocidad constante
      c.forEach((q, i) => { if (i || !coords.length) { coords.push(q); times.push(t0 + (t1 - t0) * (d[n - 1] ? d[i] / d[n - 1] : i / (n - 1))); } });
    }
    j = k;
    if (coords.length < 2) return joined(s.coords, s.times);
    // lo que no cubre la reconstrucción, como estaba
    const a = times[0], b = times.at(-1)!, head = s.times.filter(t => t < a).length, tail = s.times.findIndex(t => t > b);
    return joined([...s.coords.slice(0, head), ...coords, ...(tail < 0 ? [] : s.coords.slice(tail))], [...s.times.slice(0, head), ...times, ...(tail < 0 ? [] : s.times.slice(tail))]);
  });
}
