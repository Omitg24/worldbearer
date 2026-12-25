import * as db from '../store/db';
import { LANG } from '../ui/i18n';
import { entriesOf, propose, type Detected, type Proposal } from './detect';
import { saveEntries, trips } from './model';

/** Viajes encontrados en la cronología y pendientes de revisar. Se buscan una vez y se recuerdan hasta que cambian los datos. */
let search: Promise<Detected> | null = null;
export const forgetFound = () => { search = null; };

const run = () => new Promise<Detected>((ok, ko) => {
  const w = new Worker(new URL('./detect.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = e => { w.terminate(); if (e.data.error) ko(new Error(e.data.error)); else ok(e.data); };
  w.onerror = e => { w.terminate(); ko(new Error(e.message || 'worker')); };
  w.postMessage({ places: new URL('ciudades.tsv', document.baseURI).href, lang: LANG });
});

const DISMISSED = 'dismissed';
const dismissed = async () => (await db.get<{ keys: string[] }>('meta', DISMISSED))?.keys ?? [];

export async function foundTrips(): Promise<{ list: Proposal[]; usual: string[] }> {
  if (!(await db.get('meta', 'timeline'))) return { list: [], usual: [] };
  const mine = search ??= run();
  mine.catch(() => { if (search === mine) search = null; }); // la próxima vez se vuelve a intentar
  const [{ trips: found, usual }, L, no] = await Promise.all([mine, trips(), dismissed()]);
  return { list: propose(found, L, no), usual };
}

export const accept = (L: Proposal[]) => saveEntries(L.flatMap(entriesOf));
export async function dismiss(p: Proposal) { await db.put('meta', DISMISSED, { keys: [...await dismissed(), p.key] }); }
