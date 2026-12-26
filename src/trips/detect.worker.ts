/** Busca viajes en la cronología guardada, sin congelar la interfaz. El trabajo de verdad está en detect.ts. */
import { reply } from '../lib/worker';
import * as db from '../store/db';
import type { MonthDoc } from '../timeline/types';
import type { Lang } from '../ui/i18n';
import { detectTrips, type Detected } from './detect';
import { homes } from './model';
import { loadPlaces } from './places';

export type DetectMsg = ({ type: 'done' } & Detected) | { type: 'error'; message: string };

self.onmessage = async (e: MessageEvent<{ places: string; lang: Lang }>) => {
  try {
    const [docs, H, rows] = await Promise.all([db.all<MonthDoc>('months'), homes(), loadPlaces(e.data.places, e.data.lang)]);
    reply<DetectMsg>({ type: 'done', ...detectTrips(docs.map(([, d]) => d), H, rows) });
  } catch (err) { reply<DetectMsg>({ type: 'error', message: (err as Error).message }); }
};
