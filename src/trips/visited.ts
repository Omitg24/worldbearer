import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import type { Theme } from '../map/themes';
import { T } from '../ui/i18n';
import { countryName, plural } from '../ui/text';
import type { Home } from './homes';
import type { Trip } from './model';
import { province } from './provinces';

/**
 * Países y provincias coloreados: más encendidos cuanto más has ido. Los contornos vienen con la app
 * y la intensidad va por `feature-state`, así que cambiarla no rehace ninguna tesela.
 *  - visited-near  las fronteras de OpenStreetMap, como las del mapa (public/fronteras/, solo los países visitados).
 *                  Entran en el mar: van bajo el agua del mapa, que recorta la costa con todo su detalle
 *  - visited-far   de lejos, encima del globo de satélite o de piedra (que taparía a la otra): public/paises.json
 *  - visited-edge  el borde de las provincias, también bajo el agua
 */
export const WORLD = new URL('paises.json', document.baseURI).href;
type World = GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, { id: string; prov: 0 | 1 }>;
let world: Promise<World> | null = null;
export const loadWorld = (): Promise<World> => world ??= fetch(WORLD).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch(e => { world = null; throw e; });
/** Dónde cae un país: la caja de su trozo más grande, sin contar islas ni territorios lejanos */
export async function countryBox(cc: string): Promise<[[number, number], [number, number]] | undefined> {
  const shape = (await loadWorld()).features.find(f => f.properties.id === cc)?.geometry.coordinates;
  const boxes = shape?.map(([ring]) => { const x = ring.map(p => p[0]), y = ring.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; });
  const b = boxes?.sort((a, c) => (c[2] - c[0]) * (c[3] - c[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
  return b && [[b[0], b[1]], [b[2], b[3]]];
}
/** Un país de cerca, con sus provincias. Si no llega, vale su contorno simplificado */
const near = new Map<string, Promise<World['features']>>();
const nearOf = (cc: string) => near.get(cc) ?? near.set(cc, fetch(new URL(`fronteras/${cc}.json`, document.baseURI)).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<World>; }).then(w => w.features)
  .catch(async () => { near.delete(cc); return (await loadWorld().catch(() => null))?.features.filter(f => f.properties.id.slice(0, 2) === cc) ?? []; })).get(cc)!;
interface Seen { trips: number; years: number[]; lived: boolean; v: number }
const shown = { seen: new Map<string, Seen>(), on: true, wanted: true, near: { type: 'FeatureCollection', features: [] } as World, key: '' };
const SOURCES = ['world', 'world-near'];
const LAYERS = ['visited-near', 'visited-far', 'visited-edge'];

/** Cuánto has estado en cada zona: "FR" un país, "ES-42" una provincia. Las casas cuentan como visitadas */
export function seenIn(trips: Trip[], homes: Home[] = []): Map<string, Seen> {
  const at = new Map<string, { trips: Set<string>; years: Set<number>; lived: boolean }>();
  const zones = (e: { cc: string; prov?: string }) => [e.cc, ...(e.cc === 'ES' && e.prov ? [`ES-${e.prov}`] : [])];
  const get = (k: string) => at.get(k) ?? at.set(k, { trips: new Set(), years: new Set(), lived: false }).get(k)!;
  for (const t of trips) for (const e of t.away) for (const k of zones(e)) { const o = get(k); o.trips.add(t.id); o.years.add(e.y); }
  for (const h of homes) for (const k of zones(h)) get(k).lived = true;
  const most = (prov: boolean) => Math.max(1, ...[...at].filter(([k]) => k.includes('-') === prov).map(([, o]) => o.trips.size)), top = [most(false), most(true)];
  return new Map([...at].map(([k, o]) => {
    const max = top[+k.includes('-')], n = Math.max(1, o.trips.size);
    return [k, { trips: o.trips.size, years: [...o.years].sort(), lived: o.lived, v: max > 1 ? 0.4 + 0.6 * Math.log(n) / Math.log(max) : 1 }];
  }));
}

export function addVisitedLayers(map: MLMap, t: Theme) {
  if (!map.getSource('world')) map.addSource('world', { type: 'geojson', data: WORLD, promoteId: 'id', maxzoom: 8, tolerance: 0.2 });
  if (!map.getSource('world-near')) map.addSource('world-near', { type: 'geojson', data: shown.near, promoteId: 'id', maxzoom: 10, tolerance: 0.2 });
  const v = (k: number): any => ['*', k, ['coalesce', ['feature-state', 'v'], 0]], [close, far] = t.visited;
  const color = t.place, isProv: any = ['==', ['get', 'prov'], 1];
  map.addLayer({ id: 'visited-near', type: 'fill', source: 'world-near', maxzoom: 12, paint: { 'fill-color': color, 'fill-antialias': false,
    'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, v(t.globe ? 0 : close), 5.5, v(close), 8, v(close * 0.6), 12, 0] } }, 'water');
  if (t.globe) map.addLayer({ id: 'visited-far', type: 'fill', source: 'world', maxzoom: 5.5, filter: ['!', isProv], paint: { 'fill-color': color, 'fill-antialias': false,
    'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, v(far), 5.5, 0] } }, 'roads-minor');
  map.addLayer({ id: 'visited-edge', type: 'line', source: 'world-near', minzoom: 4, maxzoom: 10, filter: isProv, paint: { 'line-color': color, 'line-width': 1.2,
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0, 5.5, v(0.7), 8, v(0.5), 10, 0] } }, 'water');
  apply(map); showVisited(map, shown.on);
}

function apply(map: MLMap) {
  for (const source of SOURCES) if (map.getSource(source)) {
    map.removeFeatureState({ source });
    for (const [id, { v }] of shown.seen) map.setFeatureState({ source, id }, { v });
  }
}
export function setVisited(map: MLMap, trips: Trip[], homes: Home[]) { shown.seen = seenIn(trips, homes); apply(map); void loadNear(map); }

/** Solo rehace los contornos si han cambiado los países, no cuánto has ido a cada uno */
async function loadNear(map: MLMap) {
  const L = [...shown.seen.keys()].filter(k => !k.includes('-')).sort(), key = L.join();
  if (key === shown.key) return;
  shown.key = key;
  const features = (await Promise.all(L.map(nearOf))).flat();
  if (key !== shown.key) return; // mientras llegaban, han vuelto a cambiar
  shown.near = { type: 'FeatureCollection', features };
  map.getSource<GeoJSONSource>('world-near')?.setData(shown.near);
}

/** `on` lo mueve Cronos, que los apaga mientras enseña un periodo; `wanted` es el ajuste */
export function showVisited(map: MLMap, on = shown.on, wanted = shown.wanted) {
  Object.assign(shown, { on, wanted });
  for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on && wanted ? 'visible' : 'none');
}

/** Al pasar por encima dice cuánto has ido; al pulsar, `open` recibe el nombre del país */
export function initVisited(map: MLMap, open: (country: string) => void) {
  const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: 'tip' });
  const at = (p: maplibregl.Point) => {
    if (document.body.classList.contains('picking')) return;
    const layers = LAYERS.slice(0, 2).filter(id => map.getLayer(id));
    if (!layers.length || map.queryRenderedFeatures(p, { layers: ['places-dot'] }).length) return; // el punto manda sobre el país que tiene debajo
    if (map.queryRenderedFeatures(p, { layers: ['water'] }).length) return; // de cerca los contornos entran en el mar
    const ids = map.queryRenderedFeatures(p, { layers }).map(f => String(f.properties.id)).filter(id => shown.seen.has(id));
    return ids.find(id => id.includes('-') && map.getZoom() > 4.5) ?? ids.find(id => !id.includes('-'));
  };
  let last = '';
  const off = () => { last = ''; tip.remove(); };
  map.on('mousemove', e => {
    if (!shown.on || !shown.wanted || !shown.seen.size || map.isMoving()) return off();
    const id = at(e.point); if (!id) return off();
    if (id !== last) {
      const s = shown.seen.get(id)!, name = id.includes('-') ? province(id.slice(3))?.name ?? id : countryName(id);
      tip.setText([name, s.trips ? `${plural(s.trips, 'trip')} (${s.years.length > 4 ? T.common.range(s.years[0], s.years.at(-1)!) : s.years.join(', ')})` : '', s.lived ? T.homes.lived : ''].filter(Boolean).join(' · '));
      if (!last) tip.addTo(map);
      last = id;
    }
    tip.setLngLat(e.lngLat);
  });
  map.on('mouseout', off); map.on('movestart', off);
  map.on('click', e => {
    if (!shown.on || !shown.wanted) return;
    const id = at(e.point); if (id) { off(); open(countryName(id.slice(0, 2))); }
  });
}
