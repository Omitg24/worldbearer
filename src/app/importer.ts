import { keepData, privateFiles } from '../store/autoload';
import { importTimeline } from '../timeline/data';
import type { Stage } from '../timeline/types';
import { forgetFound, foundTrips } from '../trips/found';
import { importLegacy } from '../trips/model';
import { $, toast } from '../ui/dom';
import { errorText, T } from '../ui/i18n';
import { plural } from '../ui/text';
import { count } from '../ui/usage';
import type { Demo } from './demo';
import type { Shell } from './shell';

/** Meter archivos en la app: desde el panel Añadir, soltándolos en la ventana o, en desarrollo, de private/ */
export interface Importer {
  /** false si no se pudo; el aviso ya se ha dado */
  timeline(f: File, progress: (stage: Stage, done: number) => void): Promise<boolean>;
  trips(f: File): Promise<void>;
}
const failed = (err: unknown) => toast(T.import.failed(errorText(err)));
/** Lo que se suelta puede ser la cronología o el archivo de viajes: se mira cómo empieza */
const isTrips = async (f: File) => /"k"\s*:\s*"(city|country|region|home)"/.test(await f.slice(0, 4000).text());

/** `saved`: qué hacer cuando hay datos nuevos. Lo que se mete es de verdad: si se ve el ejemplo, se quita antes */
export function createImporter(shell: Shell, demo: Demo, saved: () => Promise<void>): Importer {
  async function trips(f: File) {
    const free = await demo.block();
    try { toast(plural(await importLegacy(f), 'entry')); keepData(); await saved(); } catch (err) { failed(err); } finally { free(); }
  }
  async function timeline(f: File, progress: (stage: Stage, done: number) => void) {
    const free = await demo.block();
    try {
      const { months } = await importTimeline(f, progress);
      keepData(); forgetFound(); count('import');
      toast(T.import.done(plural(Object.keys(months).length, 'month'))); void saved();
      void shell.show('cronos');
      void foundTrips().then(({ list }) => { if (list.length && !shell.showing('found')) toast(T.import.offer(plural(list.length, 'found'))); }, () => {});
      return true;
    } catch (err) { failed(err); return false; } finally { free(); }
  }

  const drop = $('#drop');
  window.addEventListener('dragover', e => { e.preventDefault(); drop.hidden = false; });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.hidden = true; });
  window.addEventListener('drop', async e => {
    e.preventDefault(); drop.hidden = true;
    const f = e.dataTransfer?.files?.[0]; if (!f) return;
    if (await isTrips(f)) await trips(f); else await timeline(f, () => {});
  });

  privateFiles().then(async files => {
    if (files.trips) await trips(files.trips);
    if (!files.timeline) return;
    const free = await demo.block();
    const { months } = await importTimeline(files.timeline, s => toast(T.import.stages[s])).finally(free);
    forgetFound(); toast(T.import.done(plural(Object.keys(months).length, 'month'))); void saved();
  }).catch(failed);

  return { timeline, trips };
}
