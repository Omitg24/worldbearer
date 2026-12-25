import type { StyleSpecification } from 'maplibre-gl';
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
const FONT = ['Noto Sans Regular'];

export function buildStyle(t: Theme): StyleSpecification {
  const c = t.map;
  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: GLYPHS,
    sky: {
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
      'sky-color': 'rgba(0,0,0,0)', // transparente: detrás se ve el escenario (scenery.ts) y el fondo del tema
      'horizon-color': c.atmosphere,
      'fog-color': c.atmosphere,
    },
    sources: {
      omt: { type: 'vector', url: TILES, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© colaboradores de OpenStreetMap</a>' },
    },
    layers: [
      // en OpenMapTiles la tierra es "lo que no es agua": el fondo es tierra y el agua (océanos incluidos) va encima
      { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
      { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover', paint: { 'fill-color': c.landcover, 'fill-opacity': 0.5 } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.water } },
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
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': c.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 6, 1.6] },
      },
      {
        id: 'coast-glow', type: 'line', source: 'omt', 'source-layer': 'water',
        paint: { 'line-color': c.border, 'line-width': 0.6, 'line-opacity': 0.5 },
      },
      {
        id: 'places', type: 'symbol', source: 'omt', 'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['country', 'city', 'town']]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']],
          'text-font': FONT,
          'text-size': ['match', ['get', 'class'], 'country', 13, 'city', 12, 11],
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.4 },
      },
    ],
  };
}
