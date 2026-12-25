import type { Importer } from '../app/importer';
import type { Panel } from '../app/shell';
import * as db from '../store/db';
import type { Stage } from '../timeline/types';
import { exportTrips } from '../trips/model';
import { $, download, toast } from '../ui/dom';
import { errorText, T } from '../ui/i18n';

/** Añadir: apuntar a mano, importar archivos y las copias de seguridad */
const html = `
  <div class="row"><button data-new="trip">${T.common.addTrip}</button><button data-new="home">${T.common.addHome}</button></div>
  <h3>${T.import.timeline}</h3>
  <label class="file pri"><b>${T.import.pick}</b><span>${T.import.pickNote}</span><input type="file" id="f-tl" accept=".json,application/json"></label>
  <div id="imp-prog" class="prog" role="status" hidden><div></div><span></span></div>
  <h3>${T.import.how}</h3>
  <ol>${T.import.steps.map(s => `<li>${s}</li>`).join('')}</ol>
  <p>${T.import.local}</p>
  <h3>${T.import.file}</h3>
  <div class="row"><label class="file"><b>${T.trips.importTrips}</b><input type="file" id="f-trips" accept=".json"></label><button id="b-trips">${T.import.exportTrips}</button></div>
  <p>${T.import.fileNote}</p>
  <h3>${T.import.backup}</h3>
  <div class="row"><button id="b-export">${T.import.save}</button><label class="file"><b>${T.import.restore}</b><input type="file" id="f-restore" accept=".json"></label></div>`;

function progress(stage: Stage, done: number) {
  const p = $('#imp-prog'); if (!p) return; // se ha cambiado de panel
  p.hidden = false; (p.firstElementChild as HTMLElement).style.width = done * 100 + '%'; p.querySelector('span')!.textContent = T.import.stages[stage];
}
async function restore(f: File) {
  try { await db.importAll(f); location.reload(); } catch (err) { toast(T.import.failed(errorText(err))); }
}
/** Se vacía el campo al acabar, para poder elegir otra vez el mismo archivo */
const file = (use: (f: File) => Promise<unknown>) => async (i: HTMLInputElement) => { const f = i.files?.[0]; if (!f) return; await use(f); i.value = ''; };

export const importPanel = (importer: Importer): Panel => ({
  title: T.page.add,
  render: () => html,
  actions: {
    '#b-export': async () => download(await db.exportAll(), 'worldbearer-copia.json'),
    '#b-trips': async () => download(await exportTrips(), 'atlas-viajes.json'),
  },
  changed: {
    'f-tl': file(async f => { if (!(await importer.timeline(f, progress)) && $('#imp-prog')) $('#imp-prog').hidden = true; }),
    'f-trips': file(importer.trips),
    'f-restore': file(restore),
  },
});
