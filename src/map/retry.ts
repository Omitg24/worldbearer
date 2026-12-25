import type { Map as GlMap } from 'maplibre-gl';

/** Esperas entre intentos, en ms. Agotadas, solo se vuelve a probar al recuperar la conexión */
const WAITS = [1_000, 3_000, 8_000, 20_000, 60_000];

type Spot = { z: number; x: number; y: number };
type TileError = { sourceId?: string; error?: { status?: number }; tile?: { tileID: { canonical: Spot } } };

/**
 * Vuelve a pedir las teselas que fallan. MapLibre no lo hace: un corte de red de un segundo
 * dejaba un rectángulo sin mapa hasta salir de la zona y volver.
 * Solo trabaja cuando hay un fallo, y agrupa los de cada fuente en una petición.
 */
export function retryTiles(map: GlMap): void {
  const failed = new Map<string, { source: string; at: Spot; tries: number; due: number }>();
  let timer = 0;

  const retry = (all = false) => {
    clearTimeout(timer); timer = 0;
    const now = performance.now(), bySource = new Map<string, Spot[]>();
    for (const f of failed.values()) {
      if (!all && f.due > now) continue;
      f.due = Infinity; // hasta que vuelva a fallar
      bySource.set(f.source, [...bySource.get(f.source) ?? [], f.at]);
    }
    // si ya no está a la vista, MapLibre la pasa por alto
    for (const [source, tiles] of bySource) if (map.getSource(source)) map.refreshTiles(source, tiles);
    plan();
  };
  const plan = () => {
    const next = Math.min(...[...failed.values()].map(f => f.due));
    clearTimeout(timer);
    timer = next < Infinity ? window.setTimeout(retry, Math.max(0, next - performance.now())) : 0;
  };

  map.on('error', e => {
    const { sourceId: source, tile, error } = e as unknown as TileError;
    if (!source || !tile) { console.error(e.error); return; } // con un oyente propio, MapLibre ya no los escribe
    const { z, x, y } = tile.tileID.canonical, key = `${source}/${z}/${x}/${y}`;
    const tries = failed.get(key)?.tries ?? 0, status = error?.status ?? 0;
    // un 4xx no se arregla insistiendo, salvo que el servidor pida calma (429)
    const hopeless = status >= 400 && status < 500 && status !== 429;
    if (hopeless) { failed.delete(key); return; }
    failed.set(key, { source, at: { z, x, y }, tries: tries + 1, due: tries < WAITS.length ? performance.now() + WAITS[tries] : Infinity });
    plan();
  });
  map.on('sourcedata', e => {
    const t = (e as unknown as TileError).tile;
    if (!failed.size || !t || (t as { state?: string }).state !== 'loaded') return;
    const { z, x, y } = t.tileID.canonical;
    failed.delete(`${e.sourceId}/${z}/${x}/${y}`);
  });
  window.addEventListener('online', () => { for (const f of failed.values()) f.tries = 0; retry(true); });
}
