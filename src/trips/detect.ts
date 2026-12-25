import type { MonthDoc } from '../timeline/types';
import { homeAt, homePoint, type Home } from './homes';
import type { Stored, Trip } from './model';
import { cityAt, norm, type Row } from './places';

/**
 * Viajes a partir de la cronología. Se mira dónde dormiste cada noche: si fue lejos de casa, es un viaje, y dura hasta
 * que vuelves. Los sitios donde duermes cada dos por tres (la casa del pueblo, la de tu pareja) no cuentan.
 * Funciones puras; se ejecutan en detect.worker.ts porque recorren toda la cronología.
 */
export interface FoundPlace { name: string; cc: string; prov?: string; lat: number; lng: number; nights: number }
/** Tiempos en minutos UTC, de la salida a la vuelta */
export interface Found { t0: number; t1: number; nights: number; places: FoundPlace[] }
export interface Detected { trips: Found[]; usual: string[] }

const DAY = 1440, AWAY_KM = 40, SAME_KM = 15, OUTING_KM = 25;
/** Noches sin datos que se perdonan en mitad de un viaje, y noches a partir de las que ya es una mudanza */
const BLIND = 2, MOVED = 60;
/** Dormir en el mismo sitio en tantas escapadas distintas dentro de un año es costumbre, no viaje */
const HABIT = 5;

interface Point { lat: number; lng: number }
interface Spot extends Point { t: number; until: number }
const RAD = Math.PI / 180;
export const kmBetween = (a: Point, b: Point) => {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lng - a.lng) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
/** Hora local aproximada por la longitud: basta para saber qué es de noche */
const local = (t: number, lng: number) => t + lng * 4;
const localDay = (t: number, lng: number) => Math.floor(local(t, lng) / DAY);

/** Todo lo que dice dónde estabas, en orden: las visitas (que cubren un rato) y los extremos de cada trayecto */
function spots(docs: MonthDoc[]) {
  const S: Spot[] = [], homes: Spot[] = [], stays: Spot[] = [];
  for (const D of docs) {
    for (let i = 0; i < D.v.length; i += 5) {
      const s = { t: D.v[i], until: D.v[i + 1], lat: D.v[i + 2] / 1e5, lng: D.v[i + 3] / 1e5 };
      S.push(s); stays.push(s); if (D.v[i + 4] === 1) homes.push(s);
    }
    for (let i = 0; i < D.a.length; i += 8) S.push(
      { t: D.a[i], until: D.a[i], lat: D.a[i + 2] / 1e5, lng: D.a[i + 3] / 1e5 },
      { t: D.a[i + 1], until: D.a[i + 1], lat: D.a[i + 4] / 1e5, lng: D.a[i + 5] / 1e5 });
  }
  const order = (a: Spot, b: Spot) => a.t - b.t;
  return { S: S.sort(order), homes: homes.sort(order), stays: stays.sort(order) };
}

interface Night extends Point { day: number; t: number }
/** Dónde estabas a las 3 de la madrugada, si lo anterior y lo siguiente que se sabe coinciden en el sitio */
function nights(S: Spot[]): Night[] {
  const out: Night[] = [];
  let long: Spot | undefined; // la visita que llega más lejos en el tiempo de las ya empezadas
  for (let i = 0; i < S.length; i++) {
    const a = S[i], b = S[i + 1];
    if (!long || a.until > long.until) long = a;
    const here = long.until > a.t ? long : a, end = b ? b.t : a.until;
    for (let day = Math.ceil((local(a.t, here.lng) - 180) / DAY); ; day++) {
      const t = day * DAY + 180 - here.lng * 4;
      if (t >= Math.max(end, a.t + 1)) break;
      if (t < here.until || (b && b.t - a.t < 2 * DAY && kmBetween(a, b) < SAME_KM)) { if (out.at(-1)?.day !== day) out.push({ day, t, lat: here.lat, lng: here.lng }); }
      else if (!b || b.t - a.t >= 2 * DAY) break;
    }
  }
  return out;
}

/** Casas posibles en una noche: la que marca Google más cercana en el tiempo, la que hayas apuntado y, sin ninguna, donde más dormiste ese año */
function homeFinder(N: Night[], known: Spot[], noted: Home[]) {
  const usual = new Map<number, Point>(), year = (t: number) => new Date(t * 60000).getUTCFullYear();
  const at = new Map<string, Night & { n: number }>();
  for (const n of N) {
    const k = `${year(n.t)}|${n.lat.toFixed(1)}|${n.lng.toFixed(1)}`, o = at.get(k) ?? { ...n, n: 0 };
    o.n++; at.set(k, o);
  }
  for (const o of [...at.values()].sort((a, b) => a.n - b.n)) usual.set(year(o.t), o); // gana la última: la de más noches
  let i = 0;
  return (t: number): Point[] => { // las noches se piden en orden
    while (i < known.length - 1 && Math.abs(known[i + 1].t - t) <= Math.abs(known[i].t - t)) i++;
    const d = new Date(t * 60000), h = homeAt(noted, d.getUTCFullYear(), d.getUTCMonth() + 1);
    const L = [known[i] && Math.abs(known[i].t - t) < 120 * DAY ? known[i] : undefined, h && h.lvl !== 'country' ? homePoint(h) : undefined].filter(x => x !== undefined);
    return L.length ? L : [usual.get(year(t))].filter(x => x !== undefined);
  };
}

export function detectTrips(docs: MonthDoc[], noted: Home[], rows: Row[]): Detected {
  const { S, homes, stays } = spots(docs), N = nights(S), home = homeFinder(N, homes, noted);
  const runs: { N: Night[]; home: Point[] }[] = [];
  let run: Night[] = [], base: Point[] = [];
  const close = () => { if (run.length) runs.push({ N: run, home: base }); run = []; };
  for (const n of N) {
    if (run.length && n.day - run.at(-1)!.day > BLIND + 1) close();
    const H = home(n.t);
    if (!H.length || H.some(h => kmBetween(h, n) < AWAY_KM)) { close(); continue; }
    if (!run.length) base = H;
    run.push(n);
  }
  close();

  const cache = new Map<string, ReturnType<typeof cityAt>>();
  const city = (p: Point) => { const k = `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`; if (!cache.has(k)) cache.set(k, cityAt(rows, p.lat, p.lng)); return cache.get(k); };
  const trips: Found[] = [];
  for (const { N: L, home: H } of runs) {
    if (L.length > MOVED) continue;
    const places: FoundPlace[] = [];
    const add = (p: Point, n: number) => {
      const c = city(p); if (!c) return;
      const old = places.find(o => o.name === c.name && o.cc === c.cc || kmBetween(o, { lat: c.lat!, lng: c.lng! }) < SAME_KM);
      if (old) old.nights += n; else places.push({ name: c.name, cc: c.cc, ...(c.prov && { prov: c.prov }), lat: c.lat!, lng: c.lng!, nights: n });
    };
    for (const n of L) add(n, 1);
    // salida y vuelta: lo último y lo primero que se sabe de ti cerca de casa, como mucho un día antes y después
    const first = L[0].t, last = L.at(-1)!.t, near = (s: Spot) => H.some(h => kmBetween(h, s) < AWAY_KM);
    let t0 = first - DAY, t1 = last + DAY;
    for (const s of S) {
      if (s.t > last + DAY) break;
      if (s.until >= first - DAY && s.t < first && near(s)) t0 = Math.max(t0, Math.min(first, s.until));
      if (s.t > last && near(s)) { t1 = s.t; break; }
    }
    // excursiones: ratos largos en otra ciudad, sin dormir allí
    const slept = [...places];
    for (const s of stays) {
      if (s.t > t1) break;
      if (s.t < t0 || s.until - s.t < 180 || near(s) || slept.some(p => kmBetween(p, s) < OUTING_KM) || places.length >= slept.length + 6) continue;
      add(s, 0);
    }
    if (places.length) trips.push({ t0, t1, nights: localDay(last, L.at(-1)!.lng) - localDay(first, L[0].lng) + 1, places });
  }

  // ¿costumbre? Tantas escapadas al mismo sitio principal en los 12 meses de alrededor
  const main = (f: Found) => f.places.reduce((a, b) => b.nights > a.nights ? b : a);
  const usual = new Set<string>();
  const fresh = trips.filter(f => {
    const p = main(f), n = trips.filter(o => Math.abs(o.t0 - f.t0) < 183 * DAY && kmBetween(main(o), p) < SAME_KM).length;
    if (n >= HABIT) usual.add(p.name);
    return n < HABIT;
  });
  return { trips: fresh, usual: [...usual] };
}

/** Un viaje encontrado frente a lo ya apuntado: `trip` es el que se completaría y `add`, los lugares que faltan */
export interface Proposal extends Found { key: string; trip?: Trip; add: FoundPlace[] }

/**
 * Quita lo que ya está apuntado. Si coincide en fechas y en algún lugar con un viaje tuyo, propone solo los lugares que
 * le faltan; si no, un viaje nuevo.
 */
export function propose(found: Found[], trips: Trip[], dismissed: string[] = []): Proposal[] {
  const out: Proposal[] = [], skip = new Set(dismissed.map(k => k.split('-')[0])); // vale el día: el nombre cambia con el idioma
  for (const f of found) {
    const key = `${Math.floor(f.t0 / DAY)}-${f.places[0].name}`; if (skip.has(key.split('-')[0])) continue;
    // si el viaje salió de la cronología, ya lo revisaste: aunque hayas quitado algún lugar, no se vuelve a ofrecer
    if (trips.some(t => t.entries.some(e => e.t0 != null && e.t0 < f.t1 && e.t1! > f.t0))) continue;
    const a = new Date(f.t0 * 60000), b = new Date(f.t1 * 60000), from = a.getUTCFullYear() * 12 + a.getUTCMonth() + 1, to = b.getUTCFullYear() * 12 + b.getUTCMonth() + 1;
    const when = (e: Stored) => e.m ? e.y * 12 + e.m >= from && e.y * 12 + e.m <= to : e.y >= a.getUTCFullYear() && e.y <= b.getUTCFullYear();
    const at = (e: Stored, p: FoundPlace, km: number) => e.k === 'city' ? e.lat != null && e.lng != null ? kmBetween({ lat: e.lat, lng: e.lng }, p) < km : norm(e.name) === norm(p.name) : e.cc === p.cc && (!e.prov || e.prov === p.prov);
    const trip = trips.find(t => t.entries.some(e => when(e) && f.places.some(p => at(e, p, 60))));
    const add = trip ? f.places.filter(p => !trip.entries.some(e => e.k === 'city' && (at(e, p, SAME_KM) || norm(e.name) === norm(p.name)))) : f.places;
    if (add.length) out.push({ ...f, key, trip, add });
  }
  return out.sort((x, y) => y.t0 - x.t0);
}

/** Las entradas que guardar al aceptar una propuesta */
export function entriesOf(p: Proposal): Stored[] {
  const d = new Date(local(p.t0, p.places[0].lng) * 60000), old = p.trip?.entries ?? [];
  const trip = old.find(e => e.trip)?.trip ?? crypto.randomUUID(), base = Math.max(p.t0 * 60000, ...old.map(e => (e.t ?? 0) + 1));
  const days = (f: FoundPlace) => f.nights + (!p.trip && f === p.places.filter(x => x.nights).at(-1) ? 1 : 0); // el último día no tiene noche
  return [
    ...old.filter(e => !e.trip).map(e => ({ ...e, trip })), // un lugar suelto pasa a ser un viaje para que quepan más
    ...p.add.map((f, i): Stored => ({
      id: crypto.randomUUID(), k: 'city', name: f.name, cc: f.cc, ...(f.prov && { prov: f.prov }), lat: f.lat, lng: f.lng,
      y: p.trip?.y ?? d.getUTCFullYear(), ...(p.trip ? p.trip.m && { m: p.trip.m } : { m: d.getUTCMonth() + 1 }),
      ...(days(f) && { d: days(f) }), trip, t: base + i, t0: p.t0, t1: p.t1,
    })),
  ];
}
