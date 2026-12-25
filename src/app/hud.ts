import type { Map as MLMap } from 'maplibre-gl';
import { loadIndex } from '../timeline/data';
import { setHomes, setPlaces } from '../trips/layer';
import { homes, trips } from '../trips/model';
import { setVisited } from '../trips/visited';
import { $ } from '../ui/dom';
import { T } from '../ui/i18n';
import { plural } from '../ui/text';

/** Vuelve a leer los datos y los pone donde siempre se ven: las cuentas de la cabecera y los lugares del globo */
export async function refreshData(map: MLMap) {
  const [idx, L, H] = await Promise.all([loadIndex(), trips(), homes()]);
  const nc = new Set(L.flatMap(t => t.countries)).size, nm = Object.keys(idx?.months ?? {}).length;
  setPlaces(map, L); setHomes(map, H); setVisited(map, L, H);
  $('#hud-stats').innerHTML = nm || L.length
    ? `<p>${[L.length && `<span>${plural(L.length, 'trip')}</span>`, nc && `<span>${plural(nc, 'country')}</span>`, nm && `<span>${T.hud.months(plural(nm, 'month'))}</span>`].filter(Boolean).join('')}</p>`
    : `<p>${T.hud.intro}</p><button class="pri" id="b-start">${T.common.importTimeline}</button>`;
}
