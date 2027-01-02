import type { Map as MLMap } from 'maplibre-gl';
import type { Panel, Shell } from '../app/shell';
import { keepData } from '../store/autoload';
import { showPeriod } from '../timeline/cronos';
import type { Proposal } from '../trips/detect';
import { accept, dismiss, foundTrips } from '../trips/found';
import { toast } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { errorText, LOCALE, T } from '../ui/i18n';
import { countryName, esc, listOf, plural } from '../ui/text';

const DAY = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
/** Viajes que salen de la cronología y aún no están apuntados */
function foundHtml(L: Proposal[], usual: string[]) {
  const habit = usual.length ? `<p class="gap">${T.found.habit(esc(listOf(usual.slice(0, 5))))}</p>` : '';
  if (!L.length) return `<p>${T.found.none}</p>${habit}<button class="wide" data-open="trips">${T.found.back}</button>`;
  return `<p>${T.found.intro}</p>
    <button class="wide pri" data-accept="all">${T.found.addAll(L.length)}</button>` + L.map((p, i) => {
      const title = p.add.map(a => a.name), old = p.trip && (p.trip.places[0] ?? countryName(p.trip.countries[0]));
      return `<div class="trip"><button class="go" data-found="${i}" title="${T.common.seeTimeline}"><b>${old ? T.found.missing(esc(old)) : ''}${esc(title.slice(0, 4).join(', '))}${title.length > 4 ? T.common.more(title.length - 4) : ''}</b><small>${esc(DAY.formatRange(p.t0 * 6e4, p.t1 * 6e4))}<span>${plural(p.nights, 'night')}</span></small></button>
        <button class="icon" data-accept="${i}" title="${old ? T.found.complete : T.found.add}" aria-label="${T.found.addOf(esc(title[0]))}">${ICONS.add}</button><button class="icon" data-dismiss="${i}" title="${T.found.dismiss}" aria-label="${T.found.dismissOf(esc(title[0]))}">${ICONS.close}</button></div>`;
    }).join('') + habit;
}

/** `saved`: qué hacer cuando se ha apuntado algo */
export function foundPanel(map: MLMap, shell: Shell, saved: () => Promise<void>): Panel {
  let found: Proposal[] = [];
  // un doble clic no los apunta dos veces
  const busy = () => { for (const b of document.querySelectorAll<HTMLButtonElement>('#panel-body button')) b.disabled = true; };
  return {
    title: T.found.title, dock: 'trips',
    async render() {
      try { const { list, usual } = await foundTrips(); found = list; return foundHtml(list, usual); } catch (err) { return `<p>${T.found.failed(esc(errorText(err)))}</p>`; }
    },
    actions: {
      async found(i) {
        const p = found[+i];
        if (!(await showPeriod(map, p.t0, p.t1, p.places.filter(x => x.nights).map(x => x.name).join(', ')))) return toast(T.found.noDates);
        shell.reveal('found');
      },
      async accept(which) {
        const L = which === 'all' ? found : [found[+which]];
        busy(); await accept(L); keepData(); toast(plural(L.length, 'added')); await saved();
        if (shell.showing('found')) await shell.show(which === 'all' ? 'trips' : 'found');
      },
      async dismiss(i) { busy(); await dismiss(found[+i]); if (shell.showing('found')) await shell.show('found'); },
    },
  };
}
