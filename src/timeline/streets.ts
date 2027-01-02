import { runWorker } from '../lib/worker';
import { inMemory } from '../store/db';
import type { StreetsMsg } from '../osm/streets.worker';

/**
 * «Por las calles»: el interruptor y el trabajo de fondo. La primera vez se pide permiso, porque hay que descargar de
 * OpenStreetMap las calles de las zonas por las que pasaste; después, cada periodo que se abre se reconstruye solo.
 */
const KEY = 'worldbearer-streets';
let on = localStorage.getItem(KEY) === 'on', worker: Worker | null = null;
/** En el ejemplo no: sus recorridos ya van por las calles, y el worker miraría los datos de verdad */
export const streetsOn = () => on && !inMemory();
export const asked = () => localStorage.getItem(KEY) !== null;
export function setStreets(v: boolean) { on = v; localStorage.setItem(KEY, v ? 'on' : 'off'); if (!v) stopStreets(); }
export function stopStreets() { worker?.terminate(); worker = null; }

/** Reconstruye esos meses. Se resuelve al acabar; si se para antes, no se resuelve nunca y no pasa nada */
export async function rebuildStreets(months: string[], progress: (m: Extract<StreetsMsg, { type: 'progress' }>) => void): Promise<void> {
  stopStreets();
  const w = worker = new Worker(new URL('../osm/streets.worker.ts', import.meta.url), { type: 'module' });
  await runWorker<StreetsMsg>(w, months, progress).finally(() => { if (worker === w) worker = null; });
}
