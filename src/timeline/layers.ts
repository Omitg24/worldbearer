import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl';
import type { Theme } from '../map/themes';
import type { Segment, Visit } from './data';

/**
 * Capas de la cronología en MapLibre. Todo va a la GPU: miles de tramos se mueven sin coste al hacer zoom.
 *  - tl       todos los tramos del periodo (durante la reproducción se filtran por tiempo, sin rehacer datos)
 *  - tl-cur   el tramo que se está recorriendo ahora, cortado en la posición actual
 *  - tl-vis   visitas (círculos)
 *  - tl-head  el punto que avanza
 */
const EMPTY = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;

export function addTimelineLayers(map: MLMap, t: Theme) {
  for (const id of ['tl', 'tl-cur', 'tl-vis', 'tl-head']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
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
}

export function setTimelineData(map: MLMap, segs: Segment[], visits: Visit[]) {
  (map.getSource('tl') as GeoJSONSource)?.setData({
    type: 'FeatureCollection',
    features: segs.map(s => ({ type: 'Feature', properties: { mode: s.mode, t0: s.t0, t1: s.t1 }, geometry: { type: 'LineString', coordinates: s.coords } })),
  });
  (map.getSource('tl-vis') as GeoJSONSource)?.setData({
    type: 'FeatureCollection',
    features: visits.map(v => ({ type: 'Feature', properties: { kind: v.kind }, geometry: { type: 'Point', coordinates: [v.lng, v.lat] } })),
  });
}

/** Durante la reproducción: muestra solo lo ya recorrido (filtro en GPU) */
export function setTimelineCursor(map: MLMap, cur: number | null) {
  const f: any = cur == null ? null : ['<=', ['get', 't1'], cur];
  for (const id of ['tl-glow', 'tl-line', 'tl-vis']) if (map.getLayer(id)) map.setFilter(id, id === 'tl-vis' ? null : f);
}

export function setHead(map: MLMap, seg: Segment | null, cur: number, pos: [number, number] | null) {
  (map.getSource('tl-cur') as GeoJSONSource)?.setData(seg && pos ? {
    type: 'Feature', properties: { mode: seg.mode },
    geometry: { type: 'LineString', coordinates: [...seg.coords.filter((_, i) => i <= headIndex(seg, cur)), pos] },
  } : EMPTY);
  (map.getSource('tl-head') as GeoJSONSource)?.setData(pos ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: pos } } : EMPTY);
}

/** índice del último vértice ya pasado: el tiempo se reparte por distancia a lo largo del tramo */
function headIndex(s: Segment, cur: number) {
  const f = s.t1 > s.t0 ? (cur - s.t0) / (s.t1 - s.t0) : 1;
  return Math.floor(f * (s.coords.length - 1));
}

export function positionAt(s: Segment, cur: number): [number, number] {
  const n = s.coords.length - 1, f = Math.max(0, Math.min(1, s.t1 > s.t0 ? (cur - s.t0) / (s.t1 - s.t0) : 1)) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i;
  const a = s.coords[i], b = s.coords[i + 1] ?? a;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
