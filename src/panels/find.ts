import type { Map as MLMap } from 'maplibre-gl';
import { goTo, goTrip, visit } from '../app/travel';
import type { Panel, Shell } from '../app/shell';
import { placesOf, trips, type Trip } from '../trips/model';
import { loadPlaces, norm, searchPlaces, type Place } from '../trips/places';
import { countryBox } from '../trips/visited';
import { $, toast } from '../ui/dom';
import { T } from '../ui/i18n';
import { esc, monthYear, plural } from '../ui/text';

/** Buscar cualquier sitio del mundo y volar hasta él */
const findHtml = (trips: number) => `<input id="find" type="search" placeholder="${T.find.hint}" aria-label="${T.page.findTip}" autocomplete="off">
  <div id="find-res"></div><p id="find-tip" class="gap">${T.find.tip}</p>
  ${trips ? `<button class="wide" id="b-random">${T.find.random}</button>` : ''}`;
const resultsHtml = (L: Place[], seen: ReturnType<typeof placesOf>) => L.map(p => {
  const c = seen.find(x => x.cc === p.cc), n = p.k === 'country' ? c?.trips ?? 0 : p.k === 'city' ? c?.places.find(x => norm(x.name) === norm(p.name))?.years.length ?? 0 : 0;
  return `<div class="trip"><button class="go" ${p.k === 'country' ? `data-country="${esc(p.cc)}"` : `data-at="${esc(`${p.lat},${p.lng}`)}"`} title="${T.common.seeMap}"><b>${esc(p.name)}</b><small>${esc(p.hint)}${n ? `<span>${T.find.been(plural(n, 'time'))}</span>` : ''}</small></button></div>`;
}).join('') || `<p class="gap">${T.find.none}</p>`;

export function findPanel(map: MLMap, shell: Shell): Panel {
  let tripList: Trip[] = [];
  // los lugares de Viajes también se atienden aquí
  const reveal = () => { shell.reveal('find'); shell.reveal('trips'); };
  return {
    title: T.page.find,
    async render() { tripList = await trips(); return findHtml(tripList.length); },
    shown() { $('#find').focus(); loadPlaces().catch(() => { /* se avisa al buscar */ }); },
    actions: {
      at: p => { const [lat, lng] = p.split(',').map(Number); goTo(map, { lat, lng }); reveal(); },
      async country(cc) { const box = await countryBox(cc).catch(() => undefined); if (box) { visit(map, box, 7); reveal(); } else toast(T.find.noCountry); },
      '#b-random'() {
        const L = tripList.filter(t => t.away.some(x => x.lat != null)), t = L[Math.floor(Math.random() * L.length)];
        if (!t || !goTrip(map, t)) return toast(T.find.noTrips);
        reveal(); toast([t.places.slice(0, 3).join(', '), t.m ? monthYear(t.y, t.m) : t.y].filter(Boolean).join(', '));
      },
    },
    typed: {
      async find(i) {
        const q = i.value, box = $('#find-res');
        $('#find-tip').hidden = q.trim().length > 1;
        const rows = await loadPlaces().catch(() => null);
        if (!box.isConnected || i.value !== q) return; // se ha seguido escribiendo
        box.innerHTML = q.trim().length < 2 ? '' : rows ? resultsHtml(searchPlaces(rows, q, 12).filter(p => p.k === 'country' || p.lat != null), placesOf(tripList)) : `<p class="gap">${T.find.failed}</p>`;
      },
    },
    // Intro va al primero
    entered: { find: () => document.querySelector<HTMLButtonElement>('#find-res button')?.click() },
  };
}
