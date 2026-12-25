import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl';
import type { Theme } from '../map/themes';
import { lastAtOrBefore, positionAt, type Segment, type Visit } from './segments';

/**
 * Capas de la cronología en MapLibre. Todo va a la GPU: miles de tramos se mueven sin coste al hacer zoom.
 * Lo dibujado se recuerda aquí (`shown`) porque al cambiar de tema el estilo nuevo llega sin fuentes ni capas.
 *  - tl       todos los tramos del periodo (al reproducir, cada uno se enciende al acabar, sin rehacer datos)
 *  - tl-now   lo que cambia en cada fotograma: el tramo en curso, cortado en la posición actual (tl-cur), y el punto que
 *             avanza (tl-head). Van en la misma fuente para mandar un solo mensaje al worker de MapLibre
 *  - tl-vis   visitas (círculos)
 */
const EMPTY = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
const shown = { tl: EMPTY, vis: EMPTY, cut: null as number | null, t1: [] as number[] };
let lit: number | null = null; // tramos encendidos en el estilo de ahora; null = todos, sin mirar cuál

export function addTimelineLayers(map: MLMap, t: Theme) {
  for (const id of ['tl', 'tl-now', 'tl-vis']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: id === 'tl' ? shown.tl : id === 'tl-vis' ? shown.vis : EMPTY });
  const color: any = ['match', ['get', 'mode'], 'walk', t.trace.walk, 'car', t.trace.car, 'train', t.trace.train, 'flight', t.trace.flight, t.trace.other];
  const w = (k: number): any => ['interpolate', ['linear'], ['zoom'], 2, 1.2 * k, 10, 2.2 * k, 16, 4 * k];
  const width = w(1);
  map.addLayer({ id: 'tl-glow', type: 'line', source: 'tl', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': w(3.2), 'line-opacity': GLOW, 'line-blur': 2 } });
  map.addLayer({ id: 'tl-line', type: 'line', source: 'tl', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-dasharray': ['case', ['==', ['get', 'mode'], 'flight'], ['literal', [2, 2]], ['literal', [1, 0]]] } });
  map.addLayer({ id: 'tl-cur', type: 'line', source: 'tl-now', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': w(1.3) } });
  map.addLayer({ id: 'tl-vis', type: 'circle', source: 'tl-vis', minzoom: 6,
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 1.5, 14, 5], 'circle-color': t.trace.visit, 'circle-opacity': 0.85,
      'circle-stroke-color': 'rgba(0,0,0,0.5)', 'circle-stroke-width': 1 } });
  map.addLayer({ id: 'tl-head', type: 'circle', source: 'tl-now', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': t.trace.car, 'circle-stroke-width': 3 } });
  lit = null; applyCut(map);
}

export function setTimelineData(map: MLMap, segs: Segment[], visits: Visit[]) {
  shown.tl = {
    type: 'FeatureCollection',
    features: segs.map((s, id) => ({ type: 'Feature', id, properties: { mode: s.mode }, geometry: { type: 'LineString', coordinates: s.coords } })),
  };
  shown.vis = {
    type: 'FeatureCollection',
    features: visits.map(v => ({ type: 'Feature', properties: { kind: v.kind }, geometry: { type: 'Point', coordinates: [v.lng, v.lat] } })),
  };
  shown.t1 = segs.map(s => s.t1);
  if (map.getSource('tl')) map.removeFeatureState({ source: 'tl' });
  if (lit != null) lit = 0;
  map.getSource<GeoJSONSource>('tl')?.setData(shown.tl);
  map.getSource<GeoJSONSource>('tl-vis')?.setData(shown.vis);
}

/**
 * Durante la reproducción: muestra solo los tramos terminados en `cut` o antes (null = todos). Se encienden con
 * `feature-state`, que solo retoca esos tramos en la GPU: con un filtro, MapLibre rehace las teselas del periodo entero
 * cada vez que acaba uno, y con un año cargado eso son tirones.
 */
export function setTimelineCut(map: MLMap, cut: number | null) {
  if (cut === shown.cut) return;
  shown.cut = cut; applyCut(map);
}
const GLOW = 0.18, whenLit = (k: number): any => ['case', ['boolean', ['feature-state', 'on'], false], k, 0];
function applyCut(map: MLMap) {
  if (!map.getLayer('tl-line')) return;
  const cut = shown.cut, all = cut == null;
  if (all !== (lit == null)) {
    map.setPaintProperty('tl-glow', 'line-opacity', all ? GLOW : whenLit(GLOW)); map.setPaintProperty('tl-line', 'line-opacity', all ? 1 : whenLit(1));
    map.removeFeatureState({ source: 'tl' }); lit = all ? null : 0;
  }
  if (all || lit == null) return;
  const n = lastAtOrBefore(shown.t1.length, i => shown.t1[i], cut) + 1; // van ordenados y sin solaparse
  for (let i = lit; i < n; i++) map.setFeatureState({ source: 'tl', id: i }, { on: true });
  for (let i = n; i < lit; i++) map.setFeatureState({ source: 'tl', id: i }, { on: false });
  lit = n;
}

/** Punto que avanza y tramo en curso hasta ese punto. Devuelve la posición. */
export function setHead(map: MLMap, seg: Segment | null, t: number): [number, number] | null {
  const h = seg && positionAt(seg, t);
  map.getSource<GeoJSONSource>('tl-now')?.setData(seg && h ? { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { mode: seg.mode }, geometry: { type: 'LineString', coordinates: [...seg.coords.slice(0, h.index + 1), h.pos] } },
    { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: h.pos } },
  ] } : EMPTY);
  return h ? h.pos : null;
}
