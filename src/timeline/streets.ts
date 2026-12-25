import type { StreetsMsg } from '../osm/streets.worker';

/**
 * «Por las calles»: el interruptor y el trabajo de fondo. La primera vez se pide permiso, porque hay que descargar de
 * OpenStreetMap las calles de las zonas por las que pasaste; después, cada periodo que se abre se reconstruye solo.
 */
const KEY = 'worldbearer-streets';
let on = localStorage.getItem(KEY) === 'on', worker: Worker | null = null;
export const streetsOn = () => on;
export const asked = () => localStorage.getItem(KEY) !== null;
export function setStreets(v: boolean) { on = v; localStorage.setItem(KEY, v ? 'on' : 'off'); if (!v) stopStreets(); }
export function stopStreets() { worker?.terminate(); worker = null; }

/** Reconstruye esos meses. Se resuelve al acabar; si se para antes, no se resuelve nunca y no pasa nada */
export function rebuildStreets(months: string[], progress: (m: Extract<StreetsMsg, { type: 'progress' }>) => void): Promise<void> {
  stopStreets();
  return new Promise((ok, ko) => {
    const w = worker = new Worker(new URL('../osm/streets.worker.ts', import.meta.url), { type: 'module' });
    const end = () => { w.terminate(); if (worker === w) worker = null; };
    w.onmessage = (e: MessageEvent<StreetsMsg>) => {
      if (e.data.type === 'progress') return progress(e.data);
      end(); if (e.data.type === 'error') ko(new Error(e.data.message)); else ok();
    };
    w.onerror = e => { end(); ko(new Error(e.message || 'falló la reconstrucción')); };
    w.postMessage(months);
  });
}
