import type { Importer } from '../app/importer';
import type { Panel } from '../app/shell';
import * as db from '../store/db';
import type { Stage } from '../timeline/types';
import { exportTrips } from '../trips/model';
import { android, forgets, insideApp, ios, outside, phone } from '../ui/browser';
import { $, download, toast } from '../ui/dom';
import { errorText, T } from '../ui/i18n';
import { installed } from '../ui/install';
import { esc } from '../ui/text';

/** Los nombres de los menús son los de la ayuda de Google en cada idioma: si cambian, aquí están los de ahora */
const HELP = 'https://support.google.com/maps/answer/6258979';
const steps = (os: 'android' | 'ios') => `<ol data-steps="${os}" ${(os === 'ios') === ios ? '' : 'hidden'}>${[...T.import[os], phone ? T.import.here : T.import.send].map(s => `<li>${s}</li>`).join('')}</ol>`;

/** Lo que hay que saber antes de importar según desde dónde se abra; en un ordenador normal, nada */
const warning = () => insideApp ? `<div class="note"><b>${T.import.inside(insideApp)}</b><p>${T.import.insideNote}</p>
    ${android ? `<a class="button pri" href="${esc(outside())}">${T.import.openOut}</a>` : `<p>${T.import.openMenu}</p>`}<button id="b-copy">${T.import.copyLink}</button></div>`
  : forgets && !installed() ? `<div class="note"><b>${T.import.forgets}</b><p>${ios ? T.import.forgetsPhone : T.import.forgetsMac}</p></div>` : '';

/** Añadir: apuntar a mano, importar archivos y las copias de seguridad */
const html = () => `
  <div class="row"><button data-new="trip">${T.common.addTrip}</button><button data-new="home">${T.common.addHome}</button></div>
  <h3>${T.import.timeline}</h3>
  ${warning()}
  <fieldset class="seg"><legend>${T.import.how}</legend>${(['android', 'ios'] as const).map(os => `<label><input type="radio" name="g-os" value="${os}" ${(os === 'ios') === ios ? 'checked' : ''}><span>${os === 'ios' ? 'iPhone' : 'Android'}</span></label>`).join('')}</fieldset>
  ${steps('android')}${steps('ios')}
  <p class="help">${T.import.changes} <a href="${HELP}" target="_blank" rel="noopener noreferrer">${T.import.help}</a></p>
  <label class="file pri"><b>${T.import.pick}</b><span>${T.import.pickNote}${phone ? '' : ` ${T.import.dropNote}`}</span><input type="file" id="f-tl" ${phone ? '' : 'accept=".json,application/json"'}></label>
  <div id="imp-prog" class="prog" role="status" hidden><div></div><span></span></div>
  <p class="gap">${T.import.local}</p>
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

/** `own` quita el ejemplo, si se está viendo: las copias son de los datos de verdad */
export const importPanel = (importer: Importer, own: () => Promise<void>): Panel => ({
  title: T.page.add,
  render: html,
  actions: {
    '#b-export': async () => { await own(); download(await db.exportAll(), 'worldbearer-copia.json'); },
    '#b-trips': async () => { await own(); download(await exportTrips(), 'atlas-viajes.json'); },
    async '#b-copy'() { await navigator.clipboard.writeText(location.origin + location.pathname).then(() => toast(T.import.copied), () => toast(location.host + location.pathname)); },
  },
  changed: {
    'f-tl': file(async f => { if (!(await importer.timeline(f, progress)) && $('#imp-prog')) $('#imp-prog').hidden = true; }),
    'f-trips': file(importer.trips),
    'f-restore': file(async f => { await own(); await restore(f); }),
    'g-os': i => { for (const ol of document.querySelectorAll<HTMLElement>('#panel-body [data-steps]')) ol.hidden = ol.dataset.steps !== i.value; },
  },
});
