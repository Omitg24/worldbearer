import * as db from '../store/db';

/**
 * Descarga de calles bajo demanda para la reconstrucción de recorridos (map matching).
 *
 * El mapa base ya trae calles de todo el mundo (teselas vectoriales), pero para "pegar" un recorrido GPS
 * a las calles hace falta el grafo: qué calle conecta con cuál, sentidos, tipo de vía. Eso se pide a
 * Overpass (OpenStreetMap), que admite peticiones desde el navegador (CORS).
 *
 * Solo se pide lo necesario: celdas de 0,02° (~2 km) por las que pasa algún recorrido, y se guardan en
 * IndexedDB ("osm") para no volver a pedirlas. Si vas a Zúrich e importas la cronología nueva, se piden
 * las celdas de Zúrich la primera vez y listo.
 *
 * Normas de uso de Overpass: pocas peticiones a la vez y nada de bombardear. Por eso va en cola, de una
 * en una, con reintentos espaciados y repartiendo entre servidores.
 */
export const CELL = 0.02;
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export interface Way { id: number; hw: string; oneway: boolean; rail: boolean; geom: [number, number][] }

export const cellKey = (lat: number, lng: number) => `${Math.floor(lat / CELL)}_${Math.floor(lng / CELL)}`;

/** Celdas que tocan unos puntos [lng, lat] (con un margen de una celda) */
export function cellsFor(points: [number, number][]) {
  const s = new Set<string>();
  for (const [lng, lat] of points) {
    const y = Math.floor(lat / CELL), x = Math.floor(lng / CELL);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s.add(`${y + dy}_${x + dx}`);
  }
  return [...s];
}

let queue = Promise.resolve();

/** Calles de una celda: de la caché si ya está, si no de Overpass (en cola, una petición a la vez) */
export function cellWays(key: string): Promise<Way[]> {
  const job = queue.then(async () => {
    const hit = await db.get<Way[]>('osm', key);
    if (hit) return hit;
    const [y, x] = key.split('_').map(Number), s = y * CELL, w = x * CELL, n = s + CELL, e = w + CELL;
    const q = `[out:json][timeout:60];(way["highway"](${s},${w},${n},${e});way["railway"~"rail|subway|light_rail|tram"](${s},${w},${n},${e}););out geom qt;`;
    let lastErr: unknown;
    for (let attempt = 0; attempt < ENDPOINTS.length * 2; attempt++) {
      try {
        const r = await fetch(ENDPOINTS[attempt % ENDPOINTS.length], { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
        if (r.status === 429 || r.status >= 500) throw new Error('Overpass ocupado: ' + r.status);
        const j = await r.json();
        // si se le acaba el tiempo o la memoria responde 200 con datos a medias y un aviso: no se guarda
        if (/error/i.test(j.remark ?? '')) throw new Error('Overpass: ' + j.remark);
        const ways: Way[] = j.elements.filter((el: any) => el.type === 'way' && el.geometry).map((el: any) => ({
          id: el.id, hw: el.tags.highway || '', rail: !!el.tags.railway, oneway: el.tags.oneway === 'yes' || el.tags.junction === 'roundabout',
          geom: el.geometry.map((g: any) => [g.lon, g.lat]),
        }));
        await db.put('osm', key, ways);
        return ways;
      } catch (err) { lastErr = err; await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); }
    }
    throw lastErr;
  });
  queue = job.then(() => undefined, () => undefined);
  return job;
}
