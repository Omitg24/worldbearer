import { keepData, privateFiles } from '../store/autoload';
import { importTimeline } from '../timeline/data';
import { forgetFound, foundTrips } from '../trips/found';
import { importLegacy } from '../trips/model';
import { $, toast } from '../ui/dom';
import { plural } from '../ui/text';
import type { Shell } from './shell';

/** Meter archivos en la app: desde el panel Añadir, soltándolos en la ventana o, en desarrollo, de private/ */
export interface Importer {
  /** false si no se pudo; el aviso ya se ha dado */
  timeline(f: File, progress: (stage: string, done: number) => void): Promise<boolean>;
  trips(f: File): Promise<void>;
}
const failed = (err: unknown) => toast('No se pudo importar: ' + (err as Error).message);
/** Lo que se suelta puede ser la cronología o el archivo de viajes: se mira cómo empieza */
const isTrips = async (f: File) => /"k"\s*:\s*"(city|country|region|home)"/.test(await f.slice(0, 4000).text());

/** `saved`: qué hacer cuando hay datos nuevos */
export function createImporter(shell: Shell, saved: () => Promise<void>): Importer {
  async function trips(f: File) {
    try { toast(plural(await importLegacy(f), 'entrada importada', 'entradas importadas')); keepData(); await saved(); } catch (err) { failed(err); }
  }
  async function timeline(f: File, progress: (stage: string, done: number) => void) {
    try {
      const { months } = await importTimeline(f, progress);
      keepData(); forgetFound();
      toast(`Cronología importada: ${plural(Object.keys(months).length, 'mes', 'meses')}`); void saved();
      void shell.show('cronos');
      void foundTrips().then(({ list }) => { if (list.length && !shell.showing('found')) toast(`${plural(list.length, 'viaje encontrado', 'viajes encontrados')} en tu cronología. Está todo en Viajes`); }, () => {});
      return true;
    } catch (err) { failed(err); return false; }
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
    const { months } = await importTimeline(files.timeline, s => toast(`Cargando tu cronología. ${s}`));
    forgetFound(); toast(`Cronología cargada: ${plural(Object.keys(months).length, 'mes', 'meses')}`); void saved();
  }).catch(err => toast('No se pudo cargar private/: ' + (err as Error).message));

  return { timeline, trips };
}
