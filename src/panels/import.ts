import type { Importer } from '../app/importer';
import type { Panel } from '../app/shell';
import * as db from '../store/db';
import { exportTrips } from '../trips/model';
import { $, download, toast } from '../ui/dom';

/** Añadir: apuntar a mano, importar archivos y las copias de seguridad */
const html = `
  <div class="row"><button data-new="trip">Añadir viaje</button><button data-new="home">Añadir casa</button></div>
  <h3>Cronología</h3>
  <label class="file pri"><b>Elegir cronología</b><span>El archivo .json que exporta Google Maps. También puedes soltarlo en la ventana.</span><input type="file" id="f-tl" accept=".json,application/json"></label>
  <div id="imp-prog" class="prog" role="status" hidden><div></div><span></span></div>
  <h3>Cómo conseguirla en el móvil</h3>
  <ol><li>Abre Google Maps, toca tu foto y entra en <b>Tu cronología</b>.</li><li>Abre el menú ⋮ y <b>Ajustes de ubicación y privacidad</b>.</li><li>Toca <b>Exportar datos de Cronología</b> y pasa el archivo a este equipo.</li></ol>
  <p>Todo se procesa aquí. Tu cronología no se sube a ningún sitio.</p>
  <h3>Archivo de viajes y casas</h3>
  <div class="row"><label class="file"><b>Importar viajes</b><input type="file" id="f-trips" accept=".json"></label><button id="b-trips">Exportar viajes</button></div>
  <p>El archivo exportado tiene el mismo formato que el que importas, con todo lo que hayas añadido o corregido.</p>
  <h3>Copia de seguridad</h3>
  <div class="row"><button id="b-export">Guardar copia</button><label class="file"><b>Restaurar copia</b><input type="file" id="f-restore" accept=".json"></label></div>`;

function progress(stage: string, done: number) {
  const p = $('#imp-prog'); if (!p) return; // se ha cambiado de panel
  p.hidden = false; (p.firstElementChild as HTMLElement).style.width = done * 100 + '%'; p.querySelector('span')!.textContent = stage;
}
async function restore(f: File) {
  try { await db.importAll(f); location.reload(); } catch (err) { toast('No se pudo importar: ' + (err as Error).message); }
}
/** Se vacía el campo al acabar, para poder elegir otra vez el mismo archivo */
const file = (use: (f: File) => Promise<unknown>) => async (i: HTMLInputElement) => { const f = i.files?.[0]; if (!f) return; await use(f); i.value = ''; };

export const importPanel = (importer: Importer): Panel => ({
  title: 'Añadir',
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
