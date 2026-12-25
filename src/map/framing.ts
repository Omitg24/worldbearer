import type { Map as MLMap } from 'maplibre-gl';
import { prefs } from '../ui/prefs';

/**
 * Encuadre: el mapa ocupa toda la ventana, pero la cámara se centra en el hueco que dejan libre la
 * columna de herramientas, el panel y el reproductor. Medidas a juego con las variables de styles.css, que
 * crecen con el ajuste de tamaño del texto.
 */
const RAIL = 72, DRAWER = 392, BOTTOM = 96;
export const narrow = () => innerWidth <= 760;

/**
 * El globo entero: radio y altura del centro, iguales en todos los temas (entre ellos solo cambia lo que hay debajo).
 * El borde de abajo de la ventana cae en la cintura de Atlas, a 2,07 radios del centro; de codo a codo mide 3,3.
 * En el móvil manda el globo: llena casi todo el ancho y a Atlas se le cortan los codos.
 */
function wholeFrame(): { r: number; y: number } {
  const p = framePadding();
  if (narrow()) {
    const h = innerHeight - p.bottom, r = Math.min(0.42 * h, 0.44 * innerWidth);
    return { r, y: Math.min(innerHeight / 2, Math.max(h / 2, Math.min(h - r - 8, 184 * prefs.text + r))) }; // si cabe, por debajo del texto de la cabecera
  }
  const h = innerHeight, r = Math.min(0.28 * h, 0.29 * (innerWidth - p.right));
  return { r, y: Math.min(h - 2.07 * r, h / 2) };
}

/** `whole`: el encuadre para ver el globo entero, con sitio debajo para el escenario */
export function framePadding(whole = false): { top: number; left: number; right: number; bottom: number } {
  if (whole) return { ...framePadding(), bottom: Math.round(innerHeight - 2 * wholeFrame().y) };
  if (document.body.classList.contains('zen')) return { top: 0, left: 0, right: 0, bottom: 0 }; // a solas con el globo
  const k = prefs.text, open = !document.getElementById('panel')!.hidden;
  return narrow()
    ? { top: 0, left: 0, right: 0, bottom: open ? Math.round(innerHeight * 0.55 + 64 * k) : Math.round(130 * k) }
    : { top: 0, left: 0, right: Math.round(k * (RAIL + (open ? DRAWER : 0))), bottom: Math.round(k * BOTTOM) };
}

/**
 * Radio con el que se ve el globo, en píxeles CSS. MapLibre agranda la esfera según la latitud del centro
 * (R) y la mira en perspectiva desde una distancia f, así que el borde visible queda algo por dentro.
 */
export const HOME_LAT = 25; // latitud a la que se mira el globo entero
const FOV = 36.87, focal = (H: number, fov = FOV) => H / 2 / Math.tan(fov * Math.PI / 360);
export function globeView(map: MLMap) {
  const R = 512 * 2 ** map.getZoom() / (2 * Math.PI) / Math.cos(map.getCenter().lat * Math.PI / 180);
  return { R, f: focal(map.getContainer().clientHeight, map.getVerticalFieldOfView()) };
}
export function globeRadius(map: MLMap) {
  const { R, f } = globeView(map);
  return f * R / Math.sqrt(f * f + 2 * f * R);
}

/**
 * Zoom con el que el mundo entero cabe holgado en el hueco libre. Es también el mínimo: más lejos no se puede ir.
 * Está medido en el ecuador, como el minZoom de MapLibre; en el globo, a otra latitud hay que sumarle latShift.
 */
export function fitZoom(map?: MLMap, flat = !!map && isFlat(map)) {
  if (flat) return Math.log2(Math.max(innerWidth - framePadding().right, innerHeight) / 512);
  const { r } = wholeFrame(), q = r * r / focal(innerHeight);
  const R = q + Math.sqrt(q * q + r * r); // la inversa de globeRadius
  return Math.log2(R * 2 * Math.PI / 512);
}
// hasta que carga el estilo no hay proyección: se cuenta como globo
export const isFlat = (map: MLMap) => map.getProjection()?.type === 'mercator';
export const latShift = (map: MLMap, lat = map.getCenter().lat, flat = isFlat(map)) => flat ? 0 : Math.log2(Math.cos(lat * Math.PI / 180));

/** Zoom de arranque: el mapa todavía no existe */
export const homeZoom = () => fitZoom() + Math.log2(Math.cos(HOME_LAT * Math.PI / 180));

/** ¿Está ya tan lejos como se puede? */
export const atMinZoom = (map: MLMap) => map.getZoom() - latShift(map) <= map.getMinZoom() + 0.01;

export function lockZoom(map: MLMap) { map.setMinZoom(fitZoom(map)); }
