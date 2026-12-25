import * as db from '../store/db';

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
  // solo en k='home': desde/hasta
  from?: number; fm?: number; to?: number; tm?: number;
  t?: number;          // marca de orden
}

export interface Trip { id: string; y: number; m: number; entries: (Entry & { id: string })[]; countries: string[]; places: string[]; days: number }

export async function entries() { return (await db.all<Entry>('trips')).map(([id, e]) => ({ id, ...e })); }

/** Agrupa las entradas en viajes, del más reciente al más antiguo */
export async function trips(): Promise<Trip[]> {
  const g = new Map<string, (Entry & { id: string })[]>();
  for (const e of await entries()) {
    if (e.k === 'home') continue;
    const k = e.trip || `${e.y}-${e.m ?? 0}-${e.cc}-${e.name}`;
    (g.get(k) ?? g.set(k, []).get(k)!).push(e);
  }
  return [...g.entries()].map(([id, es]) => {
    es.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
    return { id, y: es[0].y, m: es[0].m ?? 0, entries: es, countries: [...new Set(es.map(e => e.cc))],
      places: [...new Set(es.filter(e => e.k !== 'country').map(e => e.name))], days: es.reduce((n, e) => n + (e.d ?? 0), 0) };
  }).sort((a, b) => b.y * 13 + b.m - (a.y * 13 + a.m));
}

/**
 * Importa los viajes del atlas original: un JSON con un array de entradas (lo que había en la colección
 * "trips" del artifact, una por línea o en array). Ver docs/DATOS.md.
 */
export async function importLegacy(file: File) {
  const txt = await file.text();
  let rows: any[];
  try { const j = JSON.parse(txt); rows = Array.isArray(j) ? j : [j]; } catch {
    try { rows = txt.split('\n').filter(l => l.trim()).map(l => JSON.parse(l)); } catch { throw new Error('El archivo no es un JSON válido'); }
  }
  const list = rows.map(r => r?.data ? [r.id ?? crypto.randomUUID(), r.data] : [r?.id ?? crypto.randomUUID(), r]) as [string, Entry][];
  // home no lleva año; el resto lo necesita para ordenarse en la lista
  if (!list.length || !list.every(([, e]) => typeof e?.k === 'string' && typeof e.cc === 'string' && (e.k === 'home' || Number.isFinite(e.y)))) throw new Error('No es un archivo de viajes del atlas');
  await db.putMany('trips', list);
  return list.length;
}

// PENDIENTE (docs/HOJA-DE-RUTA.md): detección automática de viajes a partir de la cronología
// (noches fuera de casa / distancia), con la fusión que ya se hizo a mano: si coincide con un viaje
// apuntado en esas fechas se amplía con los lugares que falten; si no, se crea uno nuevo.
