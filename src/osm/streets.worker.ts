/**
 * Reconstruye los recorridos de unos meses sobre las calles: pide las que falten, las pega y guarda el resultado.
 * Los cálculos están en match.ts y las descargas en overpass.ts. Para pararlo basta con terminar el worker: cada mes se
 * guarda al acabarlo, y las calles según llegan.
 */
import * as db from '../store/db';
import { buildSegments, type Segment } from '../timeline/segments';
import type { MonthDoc } from '../timeline/types';
import { buildGraph, cellsFor, matchable, matchSegment, pack, signature, type Routes } from './match';
import { fetchCells, needed, waysIn } from './overpass';

export type StreetsMsg = { type: 'progress'; month: number; of: number; stage: 'download' | 'match'; pct: number } | { type: 'done' } | { type: 'error'; message: string };
const post = (m: StreetsMsg) => (self as unknown as Worker).postMessage(m);
/** Celdas por grafo: uno del mes entero podría no caber en memoria */
const BLOCK = 120;

self.onmessage = async (e: MessageEvent<string[]>) => {
  try {
    for (const [i, k] of e.data.entries()) {
      const doc = await db.get<MonthDoc>('months', k); if (!doc) continue;
      const sig = signature(doc); if ((await db.get<Routes>('routes', k))?.sig === sig) continue;
      const say = (stage: 'download' | 'match', pct: number) => post({ type: 'progress', month: i + 1, of: e.data.length, stage, pct });
      const segs = buildSegments([doc], -Infinity, Infinity).segs.filter(matchable);
      // tramos seguidos que comparten zona, juntos
      const groups: { segs: Segment[]; full: Set<string>; main: Set<string> }[] = [];
      for (const s of segs) {
        const full = new Set<string>(), main = new Set<string>(), g = groups.at(-1); cellsFor(s, full, main);
        if (g && new Set([...g.full, ...g.main, ...full, ...main]).size <= BLOCK) { g.segs.push(s); for (const c of full) g.full.add(c); for (const c of main) g.main.add(c); }
        else groups.push({ segs: [s], full, main });
      }
      say('download', 0);
      const all = groups.map(g => needed(g.full, g.main));
      await fetchCells(needed(new Set(groups.flatMap(g => [...g.full])), new Set(groups.flatMap(g => [...g.main]))), (done, of) => say('download', of ? done / of : 1));
      const out: Routes = { sig, r: [], ok: 0, pairs: 0 };
      for (const [n, g] of groups.entries()) {
        say('match', n / groups.length);
        const graph = buildGraph(await waysIn(all[n]));
        for (const s of g.segs) {
          const P = matchSegment(graph, s);
          out.pairs += P?.length ?? s.coords.length - 1; out.ok += P?.filter(p => p.ok).length ?? 0;
          if (P) pack(P, out.r);
        }
      }
      await db.put('routes', k, out);
    }
    post({ type: 'done' });
  } catch (err) { post({ type: 'error', message: (err as Error).message }); }
};
