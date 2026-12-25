import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl';
import type { Theme } from '../map/themes';
import { positionAt, type Segment, type Visit } from './segments';

/**
 * Capas de la cronología en MapLibre. Todo va a la GPU: miles de tramos se mueven sin coste al hacer zoom.
 * Lo dibujado se recuerda aquí (`shown`) porque al cambiar de tema el estilo nuevo llega sin fuentes ni capas.
 *  - tl       todos los tramos del periodo (durante la reproducción se filtran por tiempo, sin rehacer datos)
 *  - tl-cur   el tramo que se está recorriendo ahora, cortado en la posición actual
 *  - tl-vis   visitas (círculos)
 *  - tl-head  el punto que avanza
 */
const EMPTY = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
const shown = { tl: EMPTY, vis: EMPTY, cut: null as number | null };

export function addTimelineLayers(map: MLMap, t: Theme) {
  for (const id of ['tl', 'tl-cur', 'tl-vis', 'tl-head']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: id === 'tl' ? shown.tl : id === 'tl-vis' ? shown.vis : EMPTY });
  const color: any = ['match', ['get', 'mode'], 'walk', t.trace.walk, 'car', t.trace.car, 'train', t.trace.train, 'flight', t.trace.flight, t.trace.other];
  const w = (k: number): any => ['interpolate', ['linear'], ['zoom'], 2, 1.2 * k, 10, 2.2 * k, 16, 4 * k];
  const width = w(1);
  map.addLayer({ id: 'tl-glow', type: 'line', source: 'tl', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': w(3.2), 'line-opacity': 0.18, 'line-blur': 2 } });
  map.addLayer({ id: 'tl-line', type: 'line', source: 'tl', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-dasharray': ['case', ['==', ['get', 'mode'], 'flight'], ['literal', [2, 2]], ['literal', [1, 0]]] } });
  map.addLayer({ id: 'tl-cur', type: 'line', source: 'tl-cur', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': w(1.3) } });
  map.addLayer({ id: 'tl-vis', type: 'circle', source: 'tl-vis', minzoom: 6,
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 1.5, 14, 5], 'circle-color': t.trace.visit, 'circle-opacity': 0.85,
      'circle-stroke-color': 'rgba(0,0,0,0.5)', 'circle-stroke-width': 1 } });
  map.addLayer({ id: 'tl-head', type: 'circle', source: 'tl-head',
    paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': t.trace.car, 'circle-stroke-width': 3 } });
  applyCut(map);
}

export function setTimelineData(map: MLMap, segs: Segment[], visits: Visit[]) {
  shown.tl = {
    type: 'FeatureCollection',
    features: segs.map(s => ({ type: 'Feature', properties: { mode: s.mode, t1: s.t1 }, geometry: { type: 'LineString', coordinates: s.coords } })),
  };
  shown.vis = {
    type: 'FeatureCollection',
    features: visits.map(v => ({ type: 'Feature', properties: { kind: v.kind }, geometry: { type: 'Point', coordinates: [v.lng, v.lat] } })),
  };
  map.getSource<GeoJSONSource>('tl')?.setData(shown.tl);
  map.getSource<GeoJSONSource>('tl-vis')?.setData(shown.vis);
}

/**
 * Durante la reproducción: muestra solo los tramos terminados en `cut` o antes (null = todos).
 * Cambiar un filtro obliga a MapLibre a rehacer las teselas de esa fuente, así que solo se toca cuando
 * acaba un tramo, no en cada fotograma.
 */
export function setTimelineCut(map: MLMap, cut: number | null) {
  if (cut === shown.cut) return;
  shown.cut = cut; applyCut(map);
}
function applyCut(map: MLMap) {
  for (const id of ['tl-glow', 'tl-line']) if (map.getLayer(id)) map.setFilter(id, shown.cut == null ? null : ['<=', ['get', 't1'], shown.cut]);
}

/** Punto que avanza y tramo en curso hasta ese punto. Devuelve la posición. */
export function setHead(map: MLMap, seg: Segment | null, t: number): [number, number] | null {
  const h = seg && positionAt(seg, t);
  map.getSource<GeoJSONSource>('tl-cur')?.setData(seg && h ? {
    type: 'Feature', properties: { mode: seg.mode },
    geometry: { type: 'LineString', coordinates: [...seg.coords.slice(0, h.index + 1), h.pos] },
  } : EMPTY);
  map.getSource<GeoJSONSource>('tl-head')?.setData(h ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: h.pos } } : EMPTY);
  return h ? h.pos : null;
}
