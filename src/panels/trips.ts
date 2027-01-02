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
import { T } from '../ui/i18n';
import { countryName, esc, MES, plural } from '../ui/text';

/** Viajes: lo apuntado, en tres pestañas (viajes, lugares y casas), con buscador */
type Tab = 'trips' | 'places' | 'homes';
const TABS: [Tab, string][] = [['trips', T.page.trips], ['places', T.trips.places], ['homes', T.trips.homes]];
const tabs = (on: Tab) => `<div class="tabs" role="group" aria-label="${T.trips.show}">${TABS.map(([id, n]) => `<button data-tab="${id}" aria-pressed="${id === on}">${n}</button>`).join('')}</div>`;
const search = (hint: string) => `<input id="trip-filter" type="search" placeholder="${hint}" aria-label="${hint}">`;
const noMatch = `<p id="no-match" hidden>${T.trips.noMatch}</p>`;

function tripsHtml(L: Trip[]) {
  const top = tabs('trips') + `<button class="wide pri" data-new="trip">${T.common.addTrip}</button><div id="found" hidden></div>`;
  if (!L.length) return `${top}<p class="gap">${T.trips.none}</p><button class="wide" data-open="import">${T.trips.importTrips}</button>`;
  let y: number | null = null;
  return top + search(T.trips.search) + L.map((t, i) => {
    const cc = t.countries.map(countryName), title = (t.places.length ? t.places : cc).slice(0, 4).join(', ') + (t.places.length > 4 ? T.common.more(t.places.length - 4) : '');
    const when = [MES[t.m] ?? '', t.days ? plural(t.days, 'day') : ''].filter(Boolean).join(', ');
    const head = t.y !== y ? `<h3 data-g="${esc(y = t.y)}">${esc(t.y)}<button class="link" data-recap="${esc(t.y)}" aria-label="${T.common.recapOf(esc(t.y))}">${T.page.year}</button></h3>` : '';
    return `${head}<div class="trip" data-find="${esc(norm([...t.places, ...cc, t.y, MES[t.m] ?? ''].join(' ')))}">
      <button class="go" data-go="${i}" title="${T.common.seeMap}"><b>${esc(title)}</b><small>${esc(cc.join(', '))}${when ? `<span>${esc(when)}</span>` : ''}</small></button>
      <button class="icon" data-tl="${i}" title="${T.common.seeTimeline}" aria-label="${T.common.seeTimeline}">${ICONS.cronos}</button><button class="icon" data-edit="${i}" title="${T.common.edit}" aria-label="${T.common.editOf(esc(title))}">${ICONS.edit}</button></div>`;
  }).join('') + noMatch;
}

function placesHtml(L: ReturnType<typeof placesOf>) {
  if (!L.length) return `${tabs('places')}<p class="gap">${T.trips.noPlaces}</p>`;
  return tabs('places') + search(T.trips.searchPlaces) + L.map(c => {
    const n = countryName(c.cc);
    return `<h3 data-g="${esc(n)}">${esc(n)}<small>${plural(c.trips, 'trip')}</small></h3>` + c.places.map(p => {
      const at = p.lat != null && p.lng != null, years = [...new Set(p.years)].sort((a, b) => a - b).join(', ');
      return `<div class="trip" data-find="${esc(norm(`${p.name} ${n} ${years}`))}"><button class="go" ${at ? `data-at="${esc(`${p.lat},${p.lng}`)}" title="${T.common.seeMap}"` : 'disabled'}><b>${esc(p.name)}</b><small>${esc(years)}${p.years.length > 1 ? `<span>${plural(p.years.length, 'time')}</span>` : ''}</small></button></div>`;
    }).join('');
  }).join('') + noMatch;
}

function homesHtml(L: Home[]) {
  return tabs('homes') + `<button class="wide pri" data-new="home">${T.common.addHome}</button>` + (L.length
    ? `<ol class="homes">${L.map((h, i) => `<li class="trip"><button class="go" data-home="${i}" title="${T.common.seeMap}"><b>${esc(h.name)}</b><small>${esc(homeWhen(h))}</small></button><button class="icon" data-edit-home="${i}" title="${T.common.edit}" aria-label="${T.common.editOf(esc(h.name))}">${ICONS.edit}</button></li>`).join('')}</ol>
      <p>${T.trips.homesNote}</p>`
    : `<p class="gap">${T.trips.noHomes}</p>`);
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
  box.hidden = false; box.innerHTML = `<button class="wide" data-open="found">${T.trips.review(plural(list.length, 'found'))}</button>`;
}

export function tripsPanel(map: MLMap, shell: Shell): Panel {
  let tab: Tab = 'trips', tripList: Trip[] = [], homeList: Home[] = []; // lo que se ve, en el mismo orden
  return {
    title: T.page.trips,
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
      go: i => { if (goTrip(map, tripList[+i])) shell.reveal('trips'); else toast(T.trips.noCoords); },
      home: i => { const p = homePoint(homeList[+i]); if (p) { goTo(map, p); shell.reveal('trips'); } else toast(T.trips.noPoint); },
      async tl(i) {
        const t = tripList[+i];
        if (await showPeriod(map, ...spanOf(t), t.places.join(', '))) {
          shell.reveal('trips'); // en el móvil se ve ya; con sitio, al lado sale el resumen
          return shell.showing('trips') ? shell.show('cronos') : undefined;
        }
        toast(T.trips.noDates);
      },
    },
    typed: { 'trip-filter': filter },
  };
}
