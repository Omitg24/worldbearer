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
  await new Promise<void>((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error); });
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

export async function importAll(file: File): Promise<void> {
  const j = JSON.parse(await file.text());
  if (j?.app !== 'worldbearer' || !j.data) throw new Error('No es una copia de Worldbearer');
  for (const s of STORES) if (j.data[s]) { await clear(s); await putMany(s, j.data[s]); }
}
