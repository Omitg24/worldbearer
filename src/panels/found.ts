import type { Map as MLMap } from 'maplibre-gl';
import type { Panel, Shell } from '../app/shell';
import { keepData } from '../store/autoload';
import { showPeriod } from '../timeline/cronos';
import type { Proposal } from '../trips/detect';
import { accept, dismiss, foundTrips } from '../trips/found';
import { toast } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { countryName, esc, plural } from '../ui/text';

const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
/** Viajes que salen de la cronología y aún no están apuntados */
function foundHtml(L: Proposal[], usual: string[]) {
  const habit = usual.length ? `<p class="gap">No cuento las escapadas a ${esc(new Intl.ListFormat('es').format(usual.slice(0, 5)))}: vas tan a menudo que parece parte de tu día a día. Si alguna fue un viaje, añádela a mano.</p>` : '';
  if (!L.length) return `<p>No queda ningún viaje por revisar.</p>${habit}<button class="wide" data-open="trips">Volver a mis viajes</button>`;
  return `<p>Son las veces que dormiste lejos de casa. Pulsa una para verla en Cronos, y añade solo las que quieras.</p>
    <button class="wide pri" data-accept="all">${L.length > 1 ? `Añadir los ${L.length}` : 'Añadirlo'}</button>` + L.map((p, i) => {
      const title = p.add.map(a => a.name), old = p.trip && (p.trip.places[0] ?? countryName(p.trip.countries[0]));
      return `<div class="trip"><button class="go" data-found="${i}" title="Ver cronología"><b>${old ? `${esc(old)}: falta ` : ''}${esc(title.slice(0, 4).join(', '))}${title.length > 4 ? ` y ${title.length - 4} más` : ''}</b><small>${esc(DAY.formatRange(p.t0 * 6e4, p.t1 * 6e4))}<span>${plural(p.nights, 'noche', 'noches')}</span></small></button>
        <button class="icon" data-accept="${i}" title="${old ? 'Completar el viaje' : 'Añadir a mis viajes'}" aria-label="Añadir ${esc(title[0])}">${ICONS.add}</button><button class="icon" data-dismiss="${i}" title="Descartar" aria-label="Descartar ${esc(title[0])}">${ICONS.close}</button></div>`;
    }).join('') + habit;
}

/** `saved`: qué hacer cuando se ha apuntado algo */
export function foundPanel(map: MLMap, shell: Shell, saved: () => Promise<void>): Panel {
  let found: Proposal[] = [];
  // un doble clic no los apunta dos veces
  const busy = () => { for (const b of document.querySelectorAll<HTMLButtonElement>('#panel-body button')) b.disabled = true; };
  return {
    title: 'Viajes encontrados', dock: 'trips',
    async render() {
      try { const { list, usual } = await foundTrips(); found = list; return foundHtml(list, usual); } catch (err) { return `<p>No se pudo buscar en tu cronología: ${esc((err as Error).message)}</p>`; }
    },
    actions: {
      async found(i) {
        const p = found[+i];
        if (!(await showPeriod(map, p.t0, p.t1, p.places.filter(x => x.nights).map(x => x.name).join(', ')))) toast('No hay recorridos en esas fechas');
      },
      async accept(which) {
        const L = which === 'all' ? found : [found[+which]];
        busy(); await accept(L); keepData(); toast(L.length > 1 ? `${L.length} viajes añadidos` : 'Viaje añadido'); await saved();
        if (shell.showing('found')) await shell.show(which === 'all' ? 'trips' : 'found');
      },
      async dismiss(i) { busy(); await dismiss(found[+i]); if (shell.showing('found')) await shell.show('found'); },
    },
  };
}
