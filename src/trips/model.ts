import * as db from '../store/db';
import { fail } from '../ui/errors';
import { LOCALE } from '../ui/i18n';
import { isDailyLife, sortHomes, type Home } from './homes';

/**
 * Viajes. Mismo modelo que el atlas original para poder importar sus datos (ver docs/DATOS.md).
 * Un "viaje" son varias entradas (lugares) que comparten `trip`.
 */
export interface Entry {
  k: 'city' | 'country' | 'region' | 'home';
  name: string;
  cc: string;          // país ISO-3166 alfa-2
  prov?: string;       // provincia/región (código INE en España)
  lat?: number; lng?: number;
  y: number; m?: number;   // año y mes (1-12)
  d?: number;          // días
  trip?: string;       // id del viaje al que pertenece
  note?: string;
  // solo en k='home': qué es (ciudad, provincia o país) y desde/hasta
  lvl?: 'city' | 'region' | 'country';
  from?: number; fm?: number; to?: number; tm?: number;
  t?: number;          // marca de orden
  t0?: number; t1?: number; // salida y vuelta exactas (minutos UTC), si el viaje salió de la cronología
}

export type Stored = Entry & { id: string };

/** `entries` son todas; `places`, los lugares que no eran tu vida diaria */
export interface Trip { id: string; y: number; m: number; entries: Stored[]; away: Stored[]; countries: string[]; places: string[]; days: number; span?: [number, number] }

export async function entries(): Promise<Stored[]> { return (await db.all<Entry>('trips')).map(([id, e]) => ({ id, ...e })); }

/** Agrupa las entradas en viajes, del más reciente al más antiguo */
export async function trips(): Promise<Trip[]> {
  const all = await entries(), homes = all.filter(e => e.k === 'home'), g = new Map<string, Stored[]>();
  for (const e of all) {
    if (e.k === 'home') continue;
    const k = e.trip || `${e.y}-${e.m ?? 0}-${e.cc}-${e.name}`;
    (g.get(k) ?? g.set(k, []).get(k)!).push(e);
  }
  return [...g.entries()].map(([id, es]) => {
    es.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
    // la ciudad donde vivías no es un destino; si no hay otra cosa, se respeta lo que apuntaste
    let away = es.filter(e => !isDailyLife(homes, e)); if (!away.length) away = es;
    const dated = es.find(e => e.t0 != null && e.t1 != null);
    return { id, y: es[0].y, m: es[0].m ?? 0, entries: es, away, countries: [...new Set(away.map(e => e.cc))],
      places: [...new Set(away.filter(e => e.k !== 'country').map(e => e.name))], days: es.reduce((n, e) => n + (e.d ?? 0), 0), ...(dated && { span: [dated.t0!, dated.t1!] as [number, number] }) };
  }).sort((a, b) => b.y * 13 + b.m - (a.y * 13 + a.m));
}

export async function homes(): Promise<Home[]> { return sortHomes((await entries()).filter(e => e.k === 'home')); }

/** Lugares visitados, por país: el país con más viajes primero y, dentro, el lugar más visitado primero */
export function placesOf(L: Trip[]) {
  const at = new Map<string, { cc: string; trips: Set<string>; places: Map<string, { name: string; lat?: number; lng?: number; years: number[] }> }>();
  for (const t of L) for (const e of t.away) {
    const c = at.get(e.cc) ?? { cc: e.cc, trips: new Set(), places: new Map() }; at.set(e.cc, c); c.trips.add(t.id);
    if (e.k === 'country') continue;
    const p = c.places.get(e.name) ?? { name: e.name, lat: e.lat, lng: e.lng, years: [] }; c.places.set(e.name, p); p.years.push(e.y);
  }
  return [...at.values()].map(c => ({ cc: c.cc, trips: c.trips.size, places: [...c.places.values()].sort((a, b) => b.years.length - a.years.length || a.name.localeCompare(b.name, LOCALE)) }))
    .sort((a, b) => b.trips - a.trips);
}

/** Guarda y borra entradas de una vez */
export const saveEntries = (put: Stored[], remove: string[] = []) => db.change('trips', put.map(e => [e.id, e]), remove);

/** Todo lo apuntado (viajes y casas), en el mismo formato que se importa: un array de entradas */
export async function exportTrips(): Promise<Blob> {
  const L = (await entries()).sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  return new Blob([JSON.stringify(L, null, 1)], { type: 'application/json' });
}

/**
 * Importa los viajes del atlas original: un JSON con un array de entradas (lo que había en la colección
 * "trips" del artifact, una por línea o en array). Ver docs/DATOS.md.
 */
export async function importLegacy(file: File) {
  const txt = await file.text();
  let rows: any[];
  try { const j = JSON.parse(txt); rows = Array.isArray(j) ? j : [j]; } catch {
    try { rows = txt.split('\n').filter(l => l.trim()).map(l => JSON.parse(l)); } catch { throw fail('json'); }
  }
  // el id va también dentro de la entrada, como en el archivo
  const list = rows.map(r => r?.data ? [r.id ?? crypto.randomUUID(), r.data] : [r?.id ?? crypto.randomUUID(), r]) as [string, Entry][];
  // home no lleva año; el resto lo necesita para ordenarse en la lista. Las coordenadas pueden faltar, pero no ser otra cosa
  const place = (e: Entry) => [e.lat, e.lng].every(x => x == null || Number.isFinite(x));
  if (!list.length || !list.every(([, e]) => typeof e?.k === 'string' && typeof e.cc === 'string' && (e.k === 'home' || Number.isFinite(e.y)) && place(e))) throw fail('trips');
  await db.putMany('trips', list);
  return list.length;
}
