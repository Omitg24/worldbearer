import type { Map as MLMap } from 'maplibre-gl';
import { goTo, goTrip, visit } from '../app/travel';
import type { Panel } from '../app/shell';
import { placesOf, trips, type Trip } from '../trips/model';
import { loadPlaces, norm, searchPlaces, type Place } from '../trips/places';
import { countryBox } from '../trips/visited';
import { $, toast } from '../ui/dom';
import { esc, MES, plural } from '../ui/text';

/** Buscar cualquier sitio del mundo y volar hasta él */
const findHtml = (trips: number) => `<input id="find" type="search" placeholder="Ciudad, provincia o país" aria-label="Buscar un lugar" autocomplete="off">
  <div id="find-res"></div><p id="find-tip" class="gap">Busca cualquier sitio del mundo. La búsqueda se hace en este equipo.</p>
  ${trips ? `<button class="wide" id="b-random">Llévame a un viaje al azar</button>` : ''}`;
const resultsHtml = (L: Place[], seen: ReturnType<typeof placesOf>) => L.map(p => {
  const c = seen.find(x => x.cc === p.cc), n = p.k === 'country' ? c?.trips ?? 0 : p.k === 'city' ? c?.places.find(x => norm(x.name) === norm(p.name))?.years.length ?? 0 : 0;
  return `<div class="trip"><button class="go" ${p.k === 'country' ? `data-country="${esc(p.cc)}"` : `data-at="${p.lat},${p.lng}"`} title="Ver en el mapa"><b>${esc(p.name)}</b><small>${esc(p.hint)}${n ? `<span>Has ido ${plural(n, 'vez', 'veces')}</span>` : ''}</small></button></div>`;
}).join('') || '<p class="gap">No encuentro ese sitio. Prueba con otro nombre.</p>';

export function findPanel(map: MLMap): Panel {
  let tripList: Trip[] = [];
  return {
    title: 'Buscar',
    async render() { tripList = await trips(); return findHtml(tripList.length); },
    shown() { $('#find').focus(); loadPlaces().catch(() => { /* se avisa al buscar */ }); },
    actions: {
      at: p => { const [lat, lng] = p.split(',').map(Number); goTo(map, { lat, lng }); },
      async country(cc) { const box = await countryBox(cc).catch(() => undefined); if (box) visit(map, box, 7); else toast('Ese país no está en el mapa'); },
      '#b-random'() {
        const L = tripList.filter(t => t.away.some(x => x.lat != null)), t = L[Math.floor(Math.random() * L.length)];
        if (!t || !goTrip(map, t)) toast('Ningún viaje tiene lugares con coordenadas');
        else toast([t.places.slice(0, 3).join(', '), [MES[t.m], t.y].filter(Boolean).join(' de ')].filter(Boolean).join(', '));
      },
    },
    typed: {
      async find(i) {
        const q = i.value, box = $('#find-res');
        $('#find-tip').hidden = q.trim().length > 1;
        const rows = await loadPlaces().catch(() => null);
        if (!box.isConnected || i.value !== q) return; // se ha seguido escribiendo
        box.innerHTML = q.trim().length < 2 ? '' : rows ? resultsHtml(searchPlaces(rows, q, 12).filter(p => p.k === 'country' || p.lat != null), placesOf(tripList)) : '<p class="gap">No se pudo cargar la lista de lugares.</p>';
      },
    },
    // Intro va al primero
    entered: { find: () => document.querySelector<HTMLButtonElement>('#find-res button')?.click() },
  };
}
