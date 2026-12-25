/**
 * Almacenamiento local (IndexedDB). Todo lo del usuario se queda en su equipo: nada sale a ningún servidor.
 *
 * Almacenes:
 *  - months   clave "AAAA-MM" → MonthDoc (cronología compacta de un mes, ver timeline/types.ts)
 *  - meta     clave libre     → índice de la cronología, ajustes…
 *  - trips    clave id        → Trip (viajes apuntados o detectados, ver trips/model.ts)
 *  - osm      clave celda     → caché de calles de Overpass para la reconstrucción (ver osm/overpass.ts)
 */
const DB_NAME = 'worldbearer';
const VERSION = 1;
export const STORES = ['months', 'meta', 'trips', 'osm'] as const;
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((ok, ko) => {
      const r = indexedDB.open(DB_NAME, VERSION);
      r.onupgradeneeded = () => {
        for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  }
  return dbp;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => ko(tx.error ?? new Error('No se pudo guardar')); });
}

export async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await open();
  return req(db.transaction(store).objectStore(store).get(key));
}

export async function put(store: StoreName, key: string, value: unknown): Promise<void> {
  const db = await open();
  await req(db.transaction(store, 'readwrite').objectStore(store).put(value, key));
}

/** Escribe muchos valores en una sola transacción (mucho más rápido que put uno a uno). */
export async function putMany(store: StoreName, entries: [string, unknown][]): Promise<void> {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const [k, v] of entries) os.put(v, k);
  await done(tx);
}

export async function del(store: StoreName, key: string): Promise<void> {
  const db = await open();
  await req(db.transaction(store, 'readwrite').objectStore(store).delete(key));
}

export async function all<T>(store: StoreName): Promise<[string, T][]> {
  const db = await open();
  const os = db.transaction(store).objectStore(store);
  const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
  return keys.map((k, i) => [String(k), vals[i] as T]);
}

export async function clear(store: StoreName): Promise<void> {
  const db = await open();
  await req(db.transaction(store, 'readwrite').objectStore(store).clear());
}

/** Copia de seguridad de todo menos la caché de calles (se vuelve a descargar sola). */
export async function exportAll(): Promise<Blob> {
  const out: Record<string, [string, unknown][]> = {};
  for (const s of STORES) if (s !== 'osm') out[s] = await all(s);
  return new Blob([JSON.stringify({ app: 'worldbearer', version: 1, exported: new Date().toISOString(), data: out })], { type: 'application/json' });
}

/**
 * Restaura una copia. Primero se comprueba entera y luego se escribe en una única transacción:
 * con una copia dañada o si algo falla a medias, lo que había se queda como estaba.
 */
export async function importAll(file: File): Promise<void> {
  let j: any;
  try { j = JSON.parse(await file.text()); } catch { throw new Error('El archivo no es un JSON válido o está incompleto'); }
  if (j?.app !== 'worldbearer' || !j.data || typeof j.data !== 'object') throw new Error('No es una copia de Worldbearer');
  const stores = STORES.filter(s => s !== 'osm' && j.data[s] !== undefined);
  const okEntry = (s: StoreName, e: unknown) => Array.isArray(e) && typeof e[0] === 'string' && !!e[1] && typeof e[1] === 'object'
    && (s !== 'months' || (/^\d{4}-\d{2}$/.test(e[0]) && ['v', 'a', 'p'].every(f => Array.isArray(e[1][f]))));
  if (!stores.length || stores.some(s => !Array.isArray(j.data[s]) || !j.data[s].every((e: unknown) => okEntry(s, e)))) throw new Error('La copia está dañada');
  const tx = (await open()).transaction(stores, 'readwrite');
  for (const s of stores) { const os = tx.objectStore(s); os.clear(); for (const [k, v] of j.data[s]) os.put(v, k); }
  await done(tx);
}
