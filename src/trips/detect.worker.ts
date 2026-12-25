/** Busca viajes en la cronología guardada, sin congelar la interfaz. El trabajo de verdad está en detect.ts. */
import * as db from '../store/db';
import type { MonthDoc } from '../timeline/types';
import type { Lang } from '../ui/i18n';
import { detectTrips } from './detect';
import { homes } from './model';
import { loadPlaces } from './places';

self.onmessage = async (e: MessageEvent<{ places: string; lang: Lang }>) => {
  const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
  try {
    const [docs, H, rows] = await Promise.all([db.all<MonthDoc>('months'), homes(), loadPlaces(e.data.places, e.data.lang)]);
    post(detectTrips(docs.map(([, d]) => d), H, rows));
  } catch (err) { post({ error: (err as Error).message }); }
};
