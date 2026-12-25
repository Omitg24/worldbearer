import type { Map as MLMap } from 'maplibre-gl';
import { goTo, goTrip } from '../app/travel';
import type { Panel, Shell } from '../app/shell';
import { showPeriod } from '../timeline/cronos';
import { editHome, editTrip } from '../trips/form';
import { foundTrips } from '../trips/found';
import { homePoint, homeWhen, type Home } from '../trips/homes';
import { homes, placesOf, trips, type Trip } from '../trips/model';
import { norm } from '../trips/places';
import { $, toast } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { countryName, esc, MES, plural } from '../ui/text';

/** Viajes: lo apuntado, en tres pestañas (viajes, lugares y casas), con buscador */
type Tab = 'trips' | 'places' | 'homes';
const TABS: [Tab, string][] = [['trips', 'Viajes'], ['places', 'Lugares'], ['homes', 'Casas']];
const tabs = (on: Tab) => `<div class="tabs" role="group" aria-label="Qué ver">${TABS.map(([id, n]) => `<button data-tab="${id}" aria-pressed="${id === on}">${n}</button>`).join('')}</div>`;
const search = (hint: string) => `<input id="trip-filter" type="search" placeholder="${hint}" aria-label="${hint}">`;
const noMatch = `<p id="no-match" hidden>Nada coincide con la búsqueda.</p>`;

function tripsHtml(L: Trip[]) {
  const top = tabs('trips') + `<button class="wide pri" data-new="trip">Añadir viaje</button><div id="found" hidden></div>`;
  if (!L.length) return `${top}<p class="gap">Aún no hay viajes apuntados. Si tienes un archivo con ellos, impórtalo.</p><button class="wide" data-open="import">Importar viajes</button>`;
  let y: number | null = null;
  return top + search('Buscar lugar, país o año') + L.map((t, i) => {
    const cc = t.countries.map(countryName), title = (t.places.length ? t.places : cc).slice(0, 4).join(', ') + (t.places.length > 4 ? ` y ${t.places.length - 4} más` : '');
    const when = [MES[t.m] ?? '', t.days ? plural(t.days, 'día', 'días') : ''].filter(Boolean).join(', ');
    const head = t.y !== y ? `<h3 data-g="${esc(y = t.y)}">${esc(t.y)}<button class="link" data-recap="${esc(t.y)}" aria-label="Resumen de ${esc(t.y)}">Resumen</button></h3>` : '';
    return `${head}<div class="trip" data-find="${esc(norm([...t.places, ...cc, t.y, MES[t.m] ?? ''].join(' ')))}">
      <button class="go" data-go="${i}" title="Ver en el mapa"><b>${esc(title)}</b><small>${esc(cc.join(', '))}${when ? `<span>${esc(when)}</span>` : ''}</small></button>
      <button class="icon" data-tl="${i}" title="Ver cronología" aria-label="Ver cronología">${ICONS.cronos}</button><button class="icon" data-edit="${i}" title="Editar" aria-label="Editar ${esc(title)}">${ICONS.edit}</button></div>`;
  }).join('') + noMatch;
}

function placesHtml(L: ReturnType<typeof placesOf>) {
  if (!L.length) return `${tabs('places')}<p class="gap">Aquí verás cada sitio en el que has estado, agrupado por país.</p>`;
  return tabs('places') + search('Buscar lugar o país') + L.map(c => {
    const n = countryName(c.cc);
    return `<h3 data-g="${esc(n)}">${esc(n)}<small>${plural(c.trips, 'viaje', 'viajes')}</small></h3>` + c.places.map(p => {
      const at = p.lat != null && p.lng != null, years = [...new Set(p.years)].sort((a, b) => a - b).join(', ');
      return `<div class="trip" data-find="${esc(norm(`${p.name} ${n} ${years}`))}"><button class="go" ${at ? `data-at="${p.lat},${p.lng}" title="Ver en el mapa"` : 'disabled'}><b>${esc(p.name)}</b><small>${esc(years)}${p.years.length > 1 ? `<span>${p.years.length} veces</span>` : ''}</small></button></div>`;
    }).join('');
  }).join('') + noMatch;
}

function homesHtml(L: Home[]) {
  return tabs('homes') + `<button class="wide pri" data-new="home">Añadir casa</button>` + (L.length
    ? `<ol class="homes">${L.map((h, i) => `<li class="trip"><button class="go" data-home="${i}" title="Ver en el mapa"><b>${esc(h.name)}</b><small>${esc(homeWhen(h))}</small></button><button class="icon" data-edit-home="${i}" title="Editar" aria-label="Editar ${esc(h.name)}">${ICONS.edit}</button></li>`).join('')}</ol>
      <p>La ciudad en la que vivías en cada momento no cuenta como destino de tus viajes.</p>`
    : `<p class="gap">Apunta dónde has vivido y desde cuándo. Se marca en el globo y en Cronos, y tu día a día deja de contar como viaje.</p>`);
}

/** Los minutos (UTC) que abarca un viaje; sin fechas exactas, su mes o su año */
const spanOf = (t: Trip): [number, number] => t.span ?? [Date.UTC(t.y, (t.m || 1) - 1, 1) / 6e4, (t.m ? Date.UTC(t.y, t.m, 1) : Date.UTC(t.y + 1, 0, 1)) / 6e4 - 1];

/** Deja solo lo que coincide, y los títulos de los grupos en los que queda algo */
function filter(i: HTMLInputElement) {
  const q = norm(i.value), seen = new Set<string>();
  let group = '';
  for (const el of document.querySelectorAll<HTMLElement>('#panel-body > h3, #panel-body > .trip')) {
    if (el.dataset.g) { group = el.dataset.g; continue; }
    el.hidden = !el.dataset.find!.includes(q); if (!el.hidden) seen.add(group);
  }
  for (const h of document.querySelectorAll<HTMLElement>('#panel-body > h3')) h.hidden = !seen.has(h.dataset.g!);
  $('#no-match').hidden = seen.size > 0;
}

/** Avisa si la cronología tiene algún viaje sin apuntar. Buscarlos tarda: el panel no espera */
async function offerFound() {
  const box = $('#found'), { list } = await foundTrips().catch(() => ({ list: [] }));
  if (!box?.isConnected || !list.length) return;
  box.hidden = false; box.innerHTML = `<button class="wide" data-open="found">Revisar ${plural(list.length, 'viaje encontrado', 'viajes encontrados')} en tu cronología</button>`;
}

export function tripsPanel(map: MLMap, shell: Shell): Panel {
  let tab: Tab = 'trips', tripList: Trip[] = [], homeList: Home[] = []; // lo que se ve, en el mismo orden
  return {
    title: 'Viajes',
    /** `to`: la pestaña; sin ella, la última que se vio */
    async render(to) {
      if (to) tab = to as Tab;
      [tripList, homeList] = await Promise.all([trips(), homes()]);
      return tab === 'trips' ? tripsHtml(tripList) : tab === 'places' ? placesHtml(placesOf(tripList)) : homesHtml(homeList);
    },
    shown() { if (tab === 'trips') void offerFound(); },
    actions: {
      tab: to => shell.show('trips', to),
      edit: i => { editTrip(tripList[+i]); return shell.show('edit'); },
      editHome: i => { editHome(homeList[+i]); return shell.show('edit'); },
      go: i => { if (!goTrip(map, tripList[+i])) toast('Ese viaje no tiene ningún lugar con coordenadas'); },
      home: i => { const p = homePoint(homeList[+i]); if (p) goTo(map, p); else toast('Esa casa no tiene un punto en el mapa: edítala y vuelve a elegir el sitio'); },
      async tl(i) {
        const t = tripList[+i];
        if (await showPeriod(map, ...spanOf(t), t.places.join(', '))) return shell.show('cronos');
        toast('Tu cronología no tiene datos de esas fechas');
      },
    },
    typed: { 'trip-filter': filter },
  };
}
