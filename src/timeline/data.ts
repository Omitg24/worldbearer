import * as db from '../store/db';
import { modeOf, type ImportMsg, type MonthDoc, type TimelineIndex, type Mode } from './types';

/** Importa un archivo de Google Maps en un worker y lo guarda por meses en IndexedDB. */
export function importTimeline(file: File, onProgress: (stage: string, pct: number) => void): Promise<TimelineIndex> {
  return new Promise((ok, ko) => {
    const w = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = async (e: MessageEvent<ImportMsg>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.stage, m.pct);
      else if (m.type === 'error') { w.terminate(); ko(new Error(m.message)); }
      else {
        w.terminate();
        onProgress('Guardando en tu equipo', 0.95);
        // fusiona con lo que ya hubiera: un mes nuevo sustituye al viejo (el export nuevo trae lo mismo y más)
        const old = (await db.get<TimelineIndex>('meta', 'timeline'))?.months ?? {};
        await db.putMany('months', m.months.map(d => [d.m, d]));
        const index = { ...m.index, months: { ...old, ...m.index.months } };
        await db.put('meta', 'timeline', index);
        ok(index);
      }
    };
    w.onerror = e => { w.terminate(); ko(new Error(e.message)); };
    w.postMessage(file);
  });
}

export const loadIndex = () => db.get<TimelineIndex>('meta', 'timeline');

const cache = new Map<string, MonthDoc>();
async function month(k: string): Promise<MonthDoc | undefined> {
  if (!cache.has(k)) { const d = await db.get<MonthDoc>('months', k); if (d) cache.set(k, d); }
  return cache.get(k);
}

/** Un tramo dibujable: polilínea con su modo y su intervalo de tiempo */
export interface Segment { mode: Mode; t0: number; t1: number; coords: [number, number][] }
export interface Visit { t0: number; t1: number; lng: number; lat: number; kind: number }

/**
 * Tramos y visitas entre dos instantes (minutos UTC).
 * - Los puntos GPS se unen en polilíneas; se corta si hay más de 20 min o ~3 km entre puntos.
 * - Cada polilínea toma el modo de la actividad que la cubre (si no hay, "other").
 * - Las actividades sin puntos GPS dentro (vuelos, trenes sin señal) se dibujan de su inicio a su fin.
 * TODO (ver docs/HOJA-DE-RUTA.md): sustituir los tramos por su reconstrucción sobre las calles (osm/match).
 */
export async function segments(from: number, to: number): Promise<{ segs: Segment[]; visits: Visit[] }> {
  const ks: string[] = [];
  for (let d = new Date(from * 60000); d.getTime() / 60000 <= to; d.setUTCMonth(d.getUTCMonth() + 1, 1)) ks.push(d.toISOString().slice(0, 7));
  const docs = (await Promise.all(ks.map(month))).filter(Boolean) as MonthDoc[];
  const segs: Segment[] = [], visits: Visit[] = [];
  for (const D of docs) {
    const acts: { t0: number; t1: number; mode: Mode; a: number[]; covered: boolean }[] = [];
    for (let i = 0; i < D.a.length; i += 8) {
      const a = D.a.slice(i, i + 8);
      if (a[1] < from || a[0] > to) continue;
      acts.push({ t0: a[0], t1: a[1], mode: modeOf(a[6]), a, covered: false });
    }
    const modeAt = (t: number) => { const x = acts.find(q => t >= q.t0 && t <= q.t1); if (x) x.covered = true; return x?.mode ?? 'other'; };
    let cur: Segment | null = null, lt = 0, la = 0, ln = 0;
    for (let i = 0; i < D.p.length; i += 3) {
      const t = D.p[i], lat = D.p[i + 1] / 1e5, lng = D.p[i + 2] / 1e5;
      if (t < from || t > to) continue;
      const far = Math.abs(lat - la) + Math.abs(lng - ln) > 0.03;
      const mode = modeAt(t);
      if (!cur || t - lt > 20 || far || mode !== cur.mode) {
        if (cur && cur.coords.length > 1) segs.push(cur);
        cur = { mode, t0: t, t1: t, coords: cur && !far && t - lt <= 20 ? [cur.coords[cur.coords.length - 1]] : [] };
      }
      cur.coords.push([lng, lat]); cur.t1 = t; lt = t; la = lat; ln = lng;
    }
    if (cur && cur.coords.length > 1) segs.push(cur);
    for (const q of acts) if (!q.covered) segs.push({ mode: q.mode, t0: q.t0, t1: q.t1, coords: [[q.a[3] / 1e5, q.a[2] / 1e5], [q.a[5] / 1e5, q.a[4] / 1e5]] });
    for (let i = 0; i < D.v.length; i += 5) {
      if (D.v[i + 1] < from || D.v[i] > to) continue;
      visits.push({ t0: D.v[i], t1: D.v[i + 1], lat: D.v[i + 2] / 1e5, lng: D.v[i + 3] / 1e5, kind: D.v[i + 4] });
    }
  }
  segs.sort((a, b) => a.t0 - b.t0);
  return { segs, visits };
}
