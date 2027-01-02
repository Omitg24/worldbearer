import { fail } from '../ui/errors';

/**
 * Almacenamiento local (IndexedDB). Todo lo del usuario se queda en su equipo: nada sale a ningún servidor.
 *
 * Almacenes:
 *  - months   clave "AAAA-MM" → MonthDoc (cronología compacta de un mes, ver timeline/types.ts)
 *  - meta     clave libre     → índice de la cronología, ajustes…
 *  - trips    clave id        → Trip (viajes apuntados o detectados, ver trips/model.ts)
 *  - osm      clave celda     → caché de calles de Overpass para la reconstrucción (ver osm/overpass.ts)
 *  - routes   clave "AAAA-MM" → recorridos de un mes sobre las calles (ver osm/match.ts)
 */
const DB_NAME = 'worldbearer';
const VERSION = 2;
export const STORES = ['months', 'meta', 'trips', 'osm', 'routes'] as const;
/** Se vuelven a sacar de lo demás: no van en la copia */
const DERIVED: readonly string[] = ['osm', 'routes'];
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase> | null = null;

/** Con el ejemplo puesto (app/demo.ts), todo se lee y se escribe aquí y la base de datos no se toca. Los workers no lo ven */
let memory: Map<StoreName, Map<string, unknown>> | null = null;
export const inMemory = () => !!memory;
export function useMemory(rows: Partial<Record<StoreName, [string, unknown][]>> | null) { memory = rows && new Map(STORES.map(s => [s, new Map(rows[s])])); }

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((ok, ko) => {
      const r = indexedDB.open(DB_NAME, VERSION);
      r.onupgradeneeded = () => {
        for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
      };
      // si otra pestaña trae una versión nueva, se le deja sitio
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; ok(r.result); };
      r.onerror = () => ko(r.error);
    });
    dbp.catch(() => { dbp = null; }); // la próxima vez se vuelve a intentar
  }
  return dbp;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => ko(tx.error ?? fail('save')); });
}

export async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  if (memory) return memory.get(store)!.get(key) as T | undefined;
  const db = await open();
  return req(db.transaction(store).objectStore(store).get(key));
}

type Writer = { put(value: unknown, key: string): unknown; delete(key: string): unknown; clear(): unknown };
/** Escribe en una sola transacción, o todo o nada, y no acaba hasta que está guardado de verdad */
async function write(stores: StoreName[], work: (store: (s: StoreName) => Writer) => void): Promise<void> {
  if (memory) { const at = memory; return work(s => { const m = at.get(s)!; return { put: (v, k) => m.set(k, v), delete: k => m.delete(k), clear: () => m.clear() }; }); }
  const tx = (await open()).transaction(stores, 'readwrite'), saved = done(tx);
  try { work(s => tx.objectStore(s)); } catch (err) { saved.catch(() => { /* se cuenta el fallo de verdad */ }); tx.abort(); throw err; }
  await saved;
}

type Rows = [key: string, value: unknown][];
export const put = (store: StoreName, key: string, value: unknown) => write([store], at => { at(store).put(value, key); });
/** Muchos valores de una vez (mucho más rápido que put uno a uno), también en varios almacenes */
export const save = (rows: Partial<Record<StoreName, Rows>>) => write(Object.keys(rows) as StoreName[], at => {
  for (const [s, L] of Object.entries(rows) as [StoreName, Rows][]) for (const [k, v] of L) at(s).put(v, k);
});
export const putMany = (store: StoreName, rows: Rows) => save({ [store]: rows });
/** Guarda y borra a la vez */
export const change = (store: StoreName, puts: Rows, dels: string[]) => write([store], at => {
  for (const k of dels) at(store).delete(k);
  for (const [k, v] of puts) at(store).put(v, k);
});
export const clear = (...stores: StoreName[]) => write(stores, at => { for (const s of stores) at(s).clear(); });

export async function all<T>(store: StoreName): Promise<[string, T][]> {
  if (memory) return [...memory.get(store)!] as [string, T][];
  const db = await open();
  const os = db.transaction(store).objectStore(store);
  const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
  return keys.map((k, i) => [String(k), vals[i] as T]);
}

export async function keysOf(store: StoreName): Promise<Set<string>> {
  if (memory) return new Set(memory.get(store)!.keys());
  return new Set((await req((await open()).transaction(store).objectStore(store).getAllKeys())).map(String));
}

/** Copia de seguridad de todo menos las calles y los recorridos sobre ellas (se vuelven a sacar). */
export async function exportAll(): Promise<Blob> {
  const out: Record<string, [string, unknown][]> = {};
  for (const s of STORES) if (!DERIVED.includes(s)) out[s] = await all(s);
  return new Blob([JSON.stringify({ app: 'worldbearer', version: 1, exported: new Date().toISOString(), data: out })], { type: 'application/json' });
}

/**
 * Restaura una copia. Primero se comprueba entera y luego se escribe en una única transacción:
 * con una copia dañada o si algo falla a medias, lo que había se queda como estaba.
 */
export async function importAll(file: File): Promise<void> {
  let j: any;
  try { j = JSON.parse(await file.text()); } catch { throw fail('json'); }
  if (j?.app !== 'worldbearer' || !j.data || typeof j.data !== 'object') throw fail('copy');
  const stores = STORES.filter(s => !DERIVED.includes(s) && j.data[s] !== undefined);
  const okEntry = (s: StoreName, e: unknown) => Array.isArray(e) && typeof e[0] === 'string' && !!e[1] && typeof e[1] === 'object'
    && (s !== 'months' || (/^\d{4}-\d{2}$/.test(e[0]) && ['v', 'a', 'p'].every(f => Array.isArray(e[1][f]))));
  if (!stores.length || stores.some(s => !Array.isArray(j.data[s]) || !j.data[s].every((e: unknown) => okEntry(s, e)))) throw fail('damaged');
  await write(stores, at => { for (const s of stores) { at(s).clear(); for (const [k, v] of j.data[s]) at(s).put(v, k); } });
}
