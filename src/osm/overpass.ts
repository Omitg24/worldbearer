import * as db from '../store/db';

/**
 * Calles bajo demanda para la reconstrucción de recorridos (match.ts).
 *
 * El mapa base ya trae calles de todo el mundo (teselas vectoriales), pero para "pegar" un recorrido GPS
 * a las calles hace falta el grafo: qué calle conecta con cuál, sentidos, tipo de vía. Eso se pide a
 * Overpass (OpenStreetMap), que admite peticiones desde el navegador (CORS).
 *
 * Solo se pide lo necesario: celdas de 0,02° (~2 km) por las que pasa algún recorrido, y se guardan en
 * IndexedDB ("osm") para no volver a pedirlas. De Overpass para fuera solo van los recuadros: ni puntos ni fechas.
 *  - "y_x"    todas las vías, para donde andas o donde empieza y acaba un trayecto
 *  - "y_x|m"  solo carreteras y trenes, para lo que hay entre medias
 *
 * Normas de uso de Overpass: pocas peticiones a la vez y nada de bombardear. Por eso las celdas vecinas van juntas y
 * las peticiones de una en una, con reintentos espaciados y repartiendo entre servidores.
 */
export const CELL = 0.02;
// Los públicos, de todo el mundo y sin clave: https://wiki.openstreetmap.org/wiki/Overpass_API. El principal (overpass-api.de)
// pide que no lo usen apps como esta, y corta la conexión
const ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
];

export const WALK = 1, CAR = 2, RAIL = 4, FORWARD = 8, BACKWARD = 16; // los dos últimos: sentido único para coches
/** `nodes`: identificadores de OSM (dos vías se cruzan si comparten uno); `geom`: [lng, lat, …] en 1e-7 grados */
export interface Way { id: number; flags: number; nodes: Float64Array; geom: Int32Array }

const MAIN = 'motorway|trunk|primary|secondary|tertiary|unclassified', RAILS = 'rail|narrow_gauge|subway|light_rail|tram';
const RAILWAY = new RegExp(`^(${RAILS})$`);
const CARS = new RegExp(`^((${MAIN}|road)(_link)?|residential|living_street|service)$`), NO_WALK = /^(motorway|trunk)(_link)?$/, NOT_YET = /^(construction|proposed|planned|razed|abandoned|platform|raceway)$/;

export function flagsOf(tags: Record<string, string>) {
  const hw = tags.highway ?? '', road = hw && !NOT_YET.test(hw), one = tags.oneway ?? '';
  let f = (road && !NO_WALK.test(hw) ? WALK : 0) | (CARS.test(hw) ? CAR : 0) | (RAILWAY.test(tags.railway ?? '') ? RAIL : 0);
  if (f & CAR) f |= one === '-1' ? BACKWARD : /^(yes|true|1)$/.test(one) || (one !== 'no' && (/^(roundabout|circular)$/.test(tags.junction ?? '') || /^motorway/.test(hw))) ? FORWARD : 0;
  return f;
}

export const cellKey = (lat: number, lng: number) => `${Math.floor(lat / CELL + 1e-9)}_${Math.floor(lng / CELL + 1e-9)}`;

/** Las celdas que hacen falta, sin repetir: donde está la completa sobra la de carreteras */
export const needed = (full: Set<string>, main: Set<string>) => [...full, ...[...main].filter(k => !full.has(k)).map(k => k + '|m')];

/** Junta celdas vecinas del mismo tipo en peticiones de tamaño razonable */
export function batches(keys: string[]): string[][] {
  const blocks = new Map<string, string[]>();
  for (const k of keys) {
    const main = k.endsWith('|m'), [y, x] = k.split('|')[0].split('_').map(Number), side = main ? 5 : 3, b = `${Math.floor(y / side)}_${Math.floor(x / side)}${main}`;
    blocks.set(b, [...blocks.get(b) ?? [], k]);
  }
  return [...blocks.values()];
}

const pause = (s: number) => new Promise(r => setTimeout(r, s * 1000));
/** Segundos que se espera a que un servidor empiece a contestar, y a que acabe */
const ANSWER = 45, WHOLE = 180;
async function post(url: string, q: string): Promise<any[]> {
  const stop = new AbortController(); let timer = setTimeout(() => stop.abort(), ANSWER * 1000);
  try {
    const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: stop.signal });
    if (!r.ok) throw new Error('Overpass ocupado: ' + r.status);
    clearTimeout(timer); timer = setTimeout(() => stop.abort(), WHOLE * 1000); // ya contesta: una ciudad entera son muchos megas
    const j = await r.json();
    // si se le acaba el tiempo o la memoria responde 200 con datos a medias y un aviso: no se guarda
    if (/error/i.test(j.remark ?? '')) throw new Error('Overpass: ' + j.remark);
    return j.elements;
  } finally { clearTimeout(timer); }
}

/** El último servidor que ha contestado: se empieza por él, para no tropezar en cada petición con uno caído */
let good = 0;
/** Son servidores gratuitos y a ratos rechazan peticiones: se pregunta a todos y, si ninguno puede, se espera cada vez más */
const WAITS = [3, 6, 12, 20, 30];
async function ask(q: string): Promise<any[]> {
  const first = good; let last: unknown, empty = false;
  for (let round = 0; round <= WAITS.length; round++) {
    if (round) await pause(WAITS[round - 1]);
    for (let i = 0; i < ENDPOINTS.length; i++) {
      const at = (first + i) % ENDPOINTS.length;
      try {
        const L = await post(ENDPOINTS[at], q);
        // «aquí no hay nada» se guardaría para siempre, y a veces es un fallo: tienen que decirlo dos veces
        if (!L.length && !empty) { empty = true; continue; }
        good = at; return L;
      } catch (err) { last = err; }
    }
  }
  throw last;
}

/** Descarga y guarda las celdas que falten. `progress` recibe cuántas peticiones van y cuántas son */
export async function fetchCells(keys: string[], progress: (done: number, of: number) => void = () => {}): Promise<void> {
  const have = await db.keysOf('osm'), todo = batches(keys.filter(k => !have.has(k) && !(k.endsWith('|m') && have.has(k.slice(0, -2)))));
  for (const [i, batch] of todo.entries()) {
    progress(i, todo.length);
    const main = batch[0].endsWith('|m'), found = new Map<string, Way[]>(batch.map(k => [k.split('|')[0], []]));
    const boxes = [...found.keys()].map(k => { const [y, x] = k.split('_').map(Number); return [y, x, y + 1, x + 1].map(v => (v * CELL).toFixed(2)).join(','); });
    const roads = main ? `["highway"~"^(${MAIN})(_link)?$"]` : '["highway"]';
    const seen = new Set<number>();
    for (const el of await ask(`[out:json][timeout:60];(${boxes.map(b => `way${roads}(${b});way["railway"~"^(${RAILS})$"](${b});`).join('')});out geom qt;`)) {
      if (el.type !== 'way' || !el.geometry || !el.nodes || seen.has(el.id)) continue;
      seen.add(el.id);
      const flags = flagsOf(el.tags ?? {}); if (!(flags & (WALK | CAR | RAIL))) continue;
      const w: Way = { id: el.id, flags, nodes: Float64Array.from(el.nodes), geom: Int32Array.from(el.geometry.flatMap((g: any) => [Math.round(g.lon * 1e7), Math.round(g.lat * 1e7)])) };
      for (const k of cellsOf(w)) found.get(k)?.push(w);
    }
    await db.putMany('osm', [...found].map(([k, ways]) => [main ? k + '|m' : k, ways]));
    if (i < todo.length - 1) await new Promise(r => setTimeout(r, 250));
  }
  progress(todo.length, todo.length);
}

/** Celdas por las que pasa una vía */
function cellsOf({ geom }: Way) {
  const s = new Set<string>(), c = (v: number) => Math.floor(v / 1e7 / CELL + 1e-9);
  for (let i = 2; i < geom.length; i += 2) {
    const [x0, x1] = [c(Math.min(geom[i - 2], geom[i])), c(Math.max(geom[i - 2], geom[i]))], [y0, y1] = [c(Math.min(geom[i - 1], geom[i + 1])), c(Math.max(geom[i - 1], geom[i + 1]))];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.add(`${y}_${x}`);
  }
  return s;
}

/** Las vías ya guardadas de unas celdas, cada una una vez */
export async function waysIn(keys: string[]): Promise<Way[]> {
  const out = new Map<number, Way>();
  for (const L of await Promise.all(keys.map(async k => await db.get<Way[]>('osm', k) ?? (k.endsWith('|m') ? await db.get<Way[]>('osm', k.slice(0, -2)) : undefined)))) for (const w of L ?? []) out.set(w.id, w);
  return [...out.values()];
}
