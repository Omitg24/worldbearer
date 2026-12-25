import type { Map as MLMap } from 'maplibre-gl';
import { loadIndex } from '../timeline/data';
import { setHomes, setPlaces } from '../trips/layer';
import { homes, trips } from '../trips/model';
import { setVisited } from '../trips/visited';
import { $ } from '../ui/dom';
import { plural } from '../ui/text';

/** Vuelve a leer los datos y los pone donde siempre se ven: las cuentas de la cabecera y los lugares del globo */
export async function refreshData(map: MLMap) {
  const [idx, L, H] = await Promise.all([loadIndex(), trips(), homes()]);
  const nc = new Set(L.flatMap(t => t.countries)).size, nm = Object.keys(idx?.months ?? {}).length;
  setPlaces(map, L); setHomes(map, H); setVisited(map, L, H);
  $('#hud-stats').innerHTML = nm || L.length
    ? `<p>${[L.length && `<span>${plural(L.length, 'viaje', 'viajes')}</span>`, nc && `<span>${plural(nc, 'país', 'países')}</span>`, nm && `<span>${plural(nm, 'mes', 'meses')} de cronología</span>`].filter(Boolean).join('')}</p>`
    : `<p>Tus viajes y tu cronología de Google Maps, sobre el mundo entero.</p><button class="pri" id="b-start">Importar cronología</button>`;
}
