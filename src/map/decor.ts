import type { Map as MLMap } from 'maplibre-gl';
import type { Theme } from './themes';

/** Lo que algunos temas añaden al globo, visto de lejos: los dibujos del mapa de Navegante */

/** Dibujos a tinta de 200×200 */
const INK = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200" fill="none" stroke="#4a2d16" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ray = (a: number, long: number, wide: number) => {
  const at = (r: number, t: number) => `${(100 + r * Math.sin(t * Math.PI / 180)).toFixed(1)} ${(100 - r * Math.cos(t * Math.PI / 180)).toFixed(1)}`;
  return `<path fill="#4a2d16" stroke-width="2" d="M100 100L${at(wide, a - 45)}L${at(long, a)}Z"/><path fill="#ead7a8" stroke-width="2" d="M100 100L${at(wide, a + 45)}L${at(long, a)}Z"/>`;
};
const DRAWINGS: Record<string, string> = {
  rose: INK(`<circle cx="100" cy="100" r="62"/><circle cx="100" cy="100" r="55" stroke-width="2"/>${[45, 135, 225, 315].map(a => ray(a, 66, 17)).join('')}${[0, 90, 180, 270].map(a => ray(a, 92, 22)).join('')}`),
  // serpiente: la cabeza, dos lomos que asoman y la cola
  serpent: INK(`<path fill="#c9a86c" d="M22 132c4-30 6-58 22-72 12-10 34-8 40 6 2 6-2 10-8 10l-16 2c-8 8-6 34 0 54z"/><circle cx="60" cy="66" r="3" fill="#4a2d16"/><path d="M46 58l-8-14M54 54l-2-14M34 84l10 4M30 104l12 3"/>
    <path fill="#c9a86c" d="M78 132c2-34 40-34 44 0z"/><path d="M90 116l4-8M102 112l2-9"/><path fill="#c9a86c" d="M132 132c2-24 28-24 32 0z"/><path d="M176 132c2-16 2-24 12-34M188 98l-10-4M188 98l4 10"/><path d="M10 142c10-8 18-8 28 0s18 8 28 0 18-8 28 0 18 8 28 0 18-8 28 0 18 8 28 0" stroke-width="3"/>`),
  ship: INK(`<path fill="#8b5a2b" d="M34 128h132c-6 22-16 32-30 32H68c-16 0-28-12-34-32z"/><path d="M34 128l-10-16M166 128l14-20M70 126V44M108 126V26M144 126V54"/>
    <path fill="#ead7a8" d="M52 60c12 6 26 6 38 0 6 16 6 30 0 46-12-6-26-6-38 0 6-16 6-30 0-46zM86 40c14 6 30 6 44 0 7 22 7 42 0 64-14-6-30-6-44 0 7-22 7-42 0-64zM130 66c9 4 20 4 30 0 5 13 5 25 0 38-10-5-21-5-30 0 5-13 5-25 0-38z"/><path fill="#a8321f" d="M108 26l20 5-20 7z"/><path d="M14 170c12-8 20-8 32 0s20 8 32 0 20-8 32 0 20 8 32 0 20-8 32 0" stroke-width="3"/>`),
  whale: INK(`<path fill="#c9a86c" d="M22 124c0-40 40-56 82-46 30 7 42 28 56 26 8-1 12-12 10-26 14 2 20 12 18 22-4 24-30 44-70 44z"/><circle cx="48" cy="112" r="3.500" fill="#4a2d16"/><path d="M24 128c14 2 26-2 34-8M74 70c0-16-8-26-20-26M74 70c0-16 8-26 20-26M96 128c4 10 12 14 20 14"/><path d="M10 152c12-8 20-8 32 0s20 8 32 0 20-8 32 0 20 8 32 0 20-8 32 0" stroke-width="3"/>`),
};
const SEAS: [string, number, number, number][] = [ // dibujo, longitud, latitud y tamaño
  ['rose', -38, 31, 1], ['serpent', -22, -14, 0.9], ['ship', -45, 48, 0.62], ['whale', -28, -42, 0.85], ['ship', 72, -12, 0.7], ['serpent', 88, -36, 0.85],
  ['rose', -140, 12, 1], ['whale', -165, 40, 0.8], ['serpent', -112, -32, 0.95], ['ship', 168, 14, 0.7], ['whale', 60, 14, 0.42], ['ship', -150, -22, 0.7],
];

export async function addDecor(map: MLMap, t: Theme) {
  if (!t.decor) return;
  const here = () => document.body.dataset.theme === t.id && !!map.getLayer('countries');
  try {
    const images = await Promise.all(Object.entries(DRAWINGS).map(async ([name, svg]) => {
      const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await i.decode(); return [name, i] as const;
    }));
    if (!here() || map.getSource('decor')) return;
    for (const [name, i] of images) if (!map.hasImage(name)) map.addImage(name, i, { pixelRatio: 2 });
    map.addSource('decor', { type: 'geojson', data: { type: 'FeatureCollection', features: SEAS.map(([icon, lng, lat, size]) => ({ type: 'Feature', properties: { icon, size }, geometry: { type: 'Point', coordinates: [lng, lat] } })) } });
    map.addLayer({ id: 'decor', type: 'symbol', source: 'decor', maxzoom: 5.5, layout: {
      'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['exponential', 2], ['zoom'], 0, ['*', 0.3, ['get', 'size']], 5, ['*', 9.6, ['get', 'size']]],
      'icon-pitch-alignment': 'map', 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
    }, paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 2.5, 0.8, 4.5, 0] } }, 'countries');
  } catch (err) { console.warn('El globo se queda sin sus adornos', err); }
}
