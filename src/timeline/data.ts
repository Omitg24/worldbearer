import { runWorker } from '../lib/worker';
import * as db from '../store/db';
import { onStreets, signature, type Routes } from '../osm/match';
import { countsOf, mergeMonth } from './parse';
import { buildSegments, type Segment, type Visit } from './segments';
import type { ImportMsg, MonthDoc, Stage, TimelineIndex } from './types';

export const loadIndex = () => db.get<TimelineIndex>('meta', 'timeline');

const cache = new Map<string, MonthDoc>();
/** Hay que llamarla siempre que cambie lo guardado (importar, borrar) */
export const clearCache = () => cache.clear();

async function month(k: string): Promise<MonthDoc | undefined> {
  if (!cache.has(k)) { const d = await db.get<MonthDoc>('months', k); if (d) cache.set(k, d); }
  return cache.get(k);
}

/** Guarda los meses importados, fusionándolos con lo que ya hubiera. */
export async function saveImport(index: TimelineIndex, months: MonthDoc[]): Promise<TimelineIndex> {
  const old = (await loadIndex())?.months ?? {};
  const merged = await Promise.all(months.map(async d => mergeMonth(d.m in old ? await db.get<MonthDoc>('months', d.m) : undefined, d)));
  const out = { ...index, months: { ...old, ...Object.fromEntries(merged.map(d => [d.m, countsOf(d)])) } };
  await db.save({ months: merged.map(d => [d.m, d]), meta: [['timeline', out]] }); // juntos: el índice no puede decir otra cosa que los meses
  clearCache();
  return out;
}

/** Importa un archivo de Google Maps en un worker y lo guarda por meses en IndexedDB. */
export async function importTimeline(file: File, onProgress: (stage: Stage, pct: number) => void): Promise<TimelineIndex> {
  const w = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
  const { index, months } = await runWorker<ImportMsg>(w, file, m => onProgress(m.stage, m.pct));
  onProgress('save', 0.95);
  return saveImport(index, months);
}

/** Meses con datos que tocan un periodo */
function monthsOf(from: number, to: number) {
  const ks: string[] = [], d = new Date(from * 60000);
  d.setUTCMonth(d.getUTCMonth() - 1, 1); // el mes anterior también: puede tener algo que acabe dentro del periodo
  for (; d.getTime() / 60000 <= to; d.setUTCMonth(d.getUTCMonth() + 1, 1)) ks.push(d.toISOString().slice(0, 7));
  return ks;
}

/** Los meses de un periodo que aún no están puestos sobre las calles */
export async function monthsToRebuild(from: number, to: number): Promise<string[]> {
  const out: string[] = [];
  for (const k of monthsOf(from, to)) {
    const d = await month(k); if (!d || !d.a.some((_, i) => i % 8 === 0 && d.a[i] <= to && d.a[i + 1] >= from)) continue;
    if ((await db.get<Routes>('routes', k))?.sig !== signature(d)) out.push(k);
  }
  return out;
}

/**
 * Las visitas de alrededor de un periodo, para saber dónde vivías entonces. Se va mes a mes hacia fuera y se para en
 * cuanto aparece una marcada como casa; en cada lado, como mucho cuatro meses.
 */
export async function visitsAround(from: number, to: number): Promise<Visit[]> {
  const out: Visit[] = [], at = (t: number, months: number) => { const d = new Date(t * 60000); d.setUTCMonth(d.getUTCMonth() + months, 1); return d.toISOString().slice(0, 7); };
  for (let i = 0; i <= 4; i++) {
    for (const k of new Set([at(from, -i), at(to, i)])) {
      const d = await month(k); if (!d) continue;
      for (let j = 0; j < d.v.length; j += 5) if (d.v[j + 1] < from || d.v[j] > to) out.push({ t0: d.v[j], t1: d.v[j + 1], lat: d.v[j + 2] / 1e5, lng: d.v[j + 3] / 1e5, kind: d.v[j + 4] });
    }
    if (out.some(v => v.kind === 1)) break;
  }
  return out;
}

/** Tramos y visitas entre dos instantes (minutos UTC). Con `streets`, sobre las calles lo que ya esté reconstruido. */
export async function segments(from: number, to: number, streets = false): Promise<{ segs: Segment[]; visits: Visit[] }> {
  const docs = (await Promise.all(monthsOf(from, to).map(month))).filter(x => x !== undefined), out = buildSegments(docs, from, to);
  if (!streets) return out;
  const routes = await Promise.all(docs.map(async d => { const r = await db.get<Routes>('routes', d.m); return r?.sig === signature(d) ? r : undefined; }));
  return { ...out, segs: onStreets(out.segs, routes.filter(r => r !== undefined)) };
}
