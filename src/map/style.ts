import type { StyleSpecification } from 'maplibre-gl';
import { LANG } from '../ui/i18n';
import type { Theme } from './themes';

/**
 * Estilo del mapa base a partir de un tema.
 *
 * Teselas vectoriales de OpenFreeMap (esquema OpenMapTiles, planeta entero, gratis y sin clave):
 * cualquier sitio del mundo tiene calles al hacer zoom, sin descargar nada a mano.
 * La GPU dibuja todo (vectores), así que el zoom es fluido de globo a calle.
 *
 * Si algún día OpenFreeMap no basta: cualquier fuente con esquema OpenMapTiles sirve cambiando TILES/GLYPHS
 * (por ejemplo un .pmtiles propio con Protomaps). Ver docs/MAPA.md.
 */
export const TILES = 'https://tiles.openfreemap.org/planet';
export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
/** El mundo de lejos: va dentro de la app (scripts/earth.py y scripts/stone.py) */
const HERE = new URL('.', document.baseURI).href;
const CREDIT = { earth: 'NASA Blue Marble', stone: 'Natural Earth' };
/** Meridianos y paralelos cada 15° */
const GRID: GeoJSON.Feature = {
  type: 'Feature', properties: {},
  geometry: { type: 'MultiLineString', coordinates: [
    ...Array.from({ length: 24 }, (_, i) => Array.from({ length: 33 }, (_, j) => [i * 15 - 180, j * 5 - 80])),
    ...Array.from({ length: 11 }, (_, i) => Array.from({ length: 73 }, (_, j) => [j * 5 - 180, i * 15 - 75])),
  ] },
};
const FONT = ['Noto Sans Regular'];

export function buildStyle(t: Theme, flat = false): StyleSpecification {
  const k = t.text ?? 1;
  const c = t.map;
  const fade: any = ['interpolate', ['linear'], ['zoom'], 3.5, 1, 6, 0];
  const country: any = ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]];
  return {
    version: 8,
    projection: { type: flat ? 'mercator' : 'globe' },
    glyphs: GLYPHS,
    sky: {
      'atmosphere-blend': 0, // la de MapLibre es siempre blanca y azul; el halo del tema lo pone scenery.ts
      'sky-color': 'rgba(0,0,0,0)', // transparente: detrás se ve el escenario (scenery.ts) y el fondo del tema
      'horizon-color': c.atmosphere,
      'fog-color': c.atmosphere,
    },
    sources: {
      ...(c.grid && { grid: { type: 'geojson' as const, data: GRID } }),
      ...(t.globe && { far: { type: 'raster' as const, tiles: [`${HERE}${t.globe}/{z}/{x}/{y}.webp`], tileSize: 512, maxzoom: 3, attribution: CREDIT[t.globe] } }),
      ocean: { type: 'geojson', data: `${HERE}ocean.json`, maxzoom: 8 },
      omt: { type: 'vector', url: TILES, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© colaboradores de OpenStreetMap</a>' },
    },
    layers: [
      // en OpenMapTiles la tierra es "lo que no es agua": el fondo es tierra y el agua (océanos incluidos) va encima.
      // El mar de base solo asoma donde falta la tesela: cada una trae su suelo, que lo tapa (ground.ts)
      { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
      { id: 'ocean', type: 'fill', source: 'ocean', paint: { 'fill-color': c.water } },
      { id: 'ground', type: 'fill', source: 'omt', 'source-layer': 'ground', paint: { 'fill-color': c.land, 'fill-antialias': false } },
      { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover', paint: { 'fill-color': c.landcover, 'fill-opacity': 0.5 } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.water } },
      ...(t.globe ? [{ id: 'far', type: 'raster' as const, source: 'far', maxzoom: 5.5, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, t.relief?.opacity ?? 1, 5.5, 0] as any, 'raster-fade-duration': 0,
        ...(t.relief && { 'raster-saturation': -1, 'raster-contrast': t.relief.contrast, 'raster-brightness-min': t.relief.light[0], 'raster-brightness-max': t.relief.light[1] }) } }] : []),
      // de cerca estorban: la cuadrícula y el resplandor se apagan al bajar a las ciudades
      ...(c.grid ? [{ id: 'grid', type: 'line' as const, source: 'grid', maxzoom: 6, paint: { 'line-color': c.grid, 'line-width': 1, 'line-opacity': fade } }] : []),
      ...(c.glow ? [
        { id: 'coast-halo', type: 'line' as const, source: 'omt', 'source-layer': 'water', maxzoom: 6, paint: { 'line-color': c.glow, 'line-width': 5, 'line-blur': 3, 'line-opacity': fade } },
        { id: 'borders-halo', type: 'line' as const, source: 'omt', 'source-layer': 'boundary', maxzoom: 6, filter: country, paint: { 'line-color': c.glow, 'line-width': 5, 'line-blur': 3, 'line-opacity': fade } },
      ] : []),
      {
        id: 'roads-minor', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
        paint: { 'line-color': c.roadMinor, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 0.3, 18, 4] },
      },
      {
        id: 'roads', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        paint: { 'line-color': c.road, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 0.3, 18, 8] },
      },
      {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 8,
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': c.roadMinor, 'line-width': 1, 'line-dasharray': [3, 3] },
      },
      {
        id: 'borders-sub', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 3,
        filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': c.borderSub, 'line-width': 0.8, 'line-dasharray': [2, 2] },
      },
      {
        id: 'borders', type: 'line', source: 'omt', 'source-layer': 'boundary',
        filter: country,
        paint: { 'line-color': c.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 6, 1.6] },
      },
      {
        id: 'coast-glow', type: 'line', source: 'omt', 'source-layer': 'water',
        paint: { 'line-color': c.coast ?? c.border, 'line-width': c.glow ? 1 : 0.6, 'line-opacity': c.glow ? 0.8 : 0.5 },
      },
      {
        // de lejos solo los países principales: mucho margen entre nombres y prioridad por importancia
        id: 'countries', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 8,
        filter: ['==', ['get', 'class'], 'country'],
        layout: {
          'text-field': ['coalesce', ['get', `name:${LANG}`], ['get', 'name']],
          'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 11 * k, 6, 15 * k], 'text-max-width': 7, 'text-letter-spacing': 0.04,
          'symbol-sort-key': ['get', 'rank'], 'text-padding': ['interpolate', ['linear'], ['zoom'], 1, 26, 4, 4],
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.2, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.7, 4, 1] },
      },
      {
        id: 'places', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4,
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
        layout: {
          'text-field': ['coalesce', ['get', `name:${LANG}`], ['get', 'name']],
          'text-font': FONT,
          'text-size': ['match', ['get', 'class'], 'city', 13 * k, 11 * k],
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.4 },
      },
    ],
  };
}
