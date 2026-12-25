import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import type { Theme } from '../map/themes';
import { T } from '../ui/i18n';
import { listOf } from '../ui/text';
import { homePoint, homeWhen, type Home } from './homes';
import type { Trip } from './model';
import { showVisited } from './visited';

/** Lugares visitados sobre el globo: un punto de luz por sitio, mayor cuantas más veces has ido. */
const LAYERS = ['places-glow', 'places-dot'];
const homesShown = { data: { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection };
const shown = { data: { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection, visible: true };

export function addPlaceLayers(map: MLMap, t: Theme) {
  if (!map.getSource('trips')) map.addSource('trips', { type: 'geojson', data: shown.data });
  const size = (k: number): any => ['interpolate', ['linear'], ['zoom'], 1, ['*', k, ['+', 1.6, ['*', 0.5, ['get', 'n']]]], 8, ['*', k, ['+', 4, ['get', 'n']]]];
  map.addLayer({ id: 'places-glow', type: 'circle', source: 'trips', paint: { 'circle-radius': size(3.4), 'circle-color': t.place, 'circle-blur': 1, 'circle-opacity': 0.5 } });
  map.addLayer({ id: 'places-dot', type: 'circle', source: 'trips', paint: { 'circle-radius': size(1), 'circle-color': t.place, 'circle-stroke-color': t.map.labelHalo, 'circle-stroke-width': 1 } });
  // las casas son contexto: un anillo con su nombre, también mientras Cronos reproduce
  if (!map.getSource('homes')) map.addSource('homes', { type: 'geojson', data: homesShown.data });
  map.addLayer({ id: 'homes-ring', type: 'circle', source: 'homes', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 6, 8, 15], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': t.map.label, 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'homes-label', type: 'symbol', source: 'homes', minzoom: 3,
    layout: { 'text-field': ['concat', T.homes.label, ['get', 'name'], '\n', ['get', 'when']], 'text-font': ['Noto Sans Regular'], 'text-size': 13 * (t.text ?? 1), 'text-anchor': 'bottom', 'text-offset': [0, -1.3], 'text-max-width': 16 },
    paint: { 'text-color': t.map.label, 'text-halo-color': t.map.labelHalo, 'text-halo-width': 1.6 } });
  showPlaces(map, shown.visible);
}

/** Un anillo por sitio, con todas sus etapas: se puede volver a una casa */
export function setHomes(map: MLMap, homes: Home[]) {
  const at = new Map<string, { name: string; lng: number; lat: number; when: string[] }>();
  for (const h of homes) {
    const p = homePoint(h); if (!p) continue;
    const o = at.get(h.name) ?? { name: h.name, ...p, when: [] }; o.when.push(homeWhen(h)); at.set(h.name, o);
  }
  homesShown.data = { type: 'FeatureCollection', features: [...at.values()].map(o => ({ type: 'Feature', properties: { name: o.name, when: listOf(o.when) }, geometry: { type: 'Point', coordinates: [o.lng, o.lat] } })) };
  map.getSource<GeoJSONSource>('homes')?.setData(homesShown.data);
}

export function setPlaces(map: MLMap, trips: Trip[]) {
  const at = new Map<string, { name: string; lng: number; lat: number; years: Set<number>; n: number }>();
  for (const t of trips) for (const e of t.away) {
    if (e.lat == null || e.lng == null) continue;
    const k = `${e.lat.toFixed(2)},${e.lng.toFixed(2)}`, o = at.get(k) ?? { name: e.name, lng: e.lng, lat: e.lat, years: new Set(), n: 0 };
    o.n++; o.years.add(e.y); at.set(k, o);
  }
  shown.data = {
    type: 'FeatureCollection',
    features: [...at.values()].map(o => ({ type: 'Feature', properties: { name: o.name, n: Math.min(6, o.n), years: [...o.years].sort().join(', ') }, geometry: { type: 'Point', coordinates: [o.lng, o.lat] } })),
  };
  map.getSource<GeoJSONSource>('trips')?.setData(shown.data);
}

/** Se apagan mientras Cronos enseña un periodo, para que solo se vea el recorrido */
export function showPlaces(map: MLMap, on: boolean) {
  shown.visible = on; showVisited(map, on);
  for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
}

export function initPlaceTooltip(map: MLMap) {
  const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'tip' });
  map.on('mousemove', 'places-dot', e => {
    const f = e.features?.[0]; if (!f || f.geometry.type !== 'Point') return;
    map.getCanvas().style.cursor = 'pointer';
    tip.setLngLat(f.geometry.coordinates as [number, number]).setText(`${f.properties.name}, ${f.properties.years}`).addTo(map);
  });
  map.on('mouseleave', 'places-dot', () => { map.getCanvas().style.cursor = ''; tip.remove(); });
}
