import type { JumpToOptions, Map as MLMap } from 'maplibre-gl';
import { prefs, reducedMotion } from '../ui/prefs';
import { finishMorph, morphing } from './morph';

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

/** Con las animaciones reducidas, la cámara va directa. MapLibre solo mira lo que pide el sistema, no el ajuste de la app */
export function calmCamera(map: MLMap) {
  const ease = map.easeTo.bind(map), fly = map.flyTo.bind(map);
  // `noMoveStart` es la inercia al soltar el mapa: sin animaciones, se queda donde se suelta
  map.easeTo = (o, e) => ease(!reducedMotion() ? { ...o, essential: true } : o.noMoveStart ? { noMoveStart: true, animate: false } : { ...o, animate: false }, e);
  map.flyTo = (o, e) => reducedMotion() ? map.jumpTo(o as JumpToOptions, e) : fly({ ...o, essential: true }, e);
}

// vuelo en marcha: si el hueco cambia a medio camino, se repite hacia el mismo sitio en vez de cortarlo
let flight: (() => void) | null = null;
function flying(map: MLMap, again: () => void) { flight = again; map.once('moveend', () => { flight = null; }); }

/**
 * Recoloca el mapa al abrir o cerrar el panel (o al cambiar el tamaño de la ventana) sin cambiar lo que se
 * está mirando. Si se veía el mundo entero, se vuelve a ajustar al hueco nuevo.
 */
export function reframe(map: MLMap, duration = 450, whole?: boolean) {
  finishMorph(); // dos animaciones no pueden llevar la cámara a la vez
  whole ??= atMinZoom(map);
  const again = flight;
  if (again) { flight = null; return again(); }
  map.stop();
  relock(map);
  map.easeTo({ padding: framePadding(whole && !isFlat(map)), duration, ...(whole && { zoom: fitZoom(map) + latShift(map) }) });
  // a medio ajuste ya no se nota que se veía entero: se recuerda por si el hueco cambia otra vez
  if (whole && map.isMoving()) flying(map, () => reframe(map, duration, true));
}

/** Al llegar al tope alejando a mano, el globo vuelve a su sitio para que quepa el escenario */
export function settleWhole(map: MLMap) {
  if (!flight && !morphing() && !isFlat(map) && atMinZoom(map) && Math.abs(map.getPadding().bottom! - framePadding(true).bottom) > 1) reframe(map, 500, true);
}

/**
 * Radio con el que se ve el globo, en píxeles CSS. MapLibre agranda la esfera según la latitud del centro
 * (R) y la mira en perspectiva desde una distancia f, así que el borde visible queda algo por dentro.
 */
const HOME_LAT = 25, FOV = 36.87, focal = (H: number, fov = FOV) => H / 2 / Math.tan(fov * Math.PI / 360);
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
const isFlat = (map: MLMap) => map.getProjection()?.type === 'mercator';
export const latShift = (map: MLMap, lat = map.getCenter().lat, flat = isFlat(map)) => flat ? 0 : Math.log2(Math.cos(lat * Math.PI / 180));

/** Zoom de arranque: el mapa todavía no existe */
export const homeZoom = () => fitZoom() + Math.log2(Math.cos(HOME_LAT * Math.PI / 180));

/** ¿Está ya tan lejos como se puede? */
export const atMinZoom = (map: MLMap) => map.getZoom() - latShift(map) <= map.getMinZoom() + 0.01;

/** Pone el límite de zoom que toca. Si sube, espera a que acabe el movimiento que viene, para no dar un salto */
function relock(map: MLMap) {
  map.setMinZoom(Math.min(map.getMinZoom(), fitZoom(map)));
  map.once('moveend', () => lockZoom(map));
}
export function lockZoom(map: MLMap) { map.setMinZoom(fitZoom(map)); }

export function goHome(map: MLMap) {
  finishMorph();
  map.stop();
  relock(map);
  map.setMinZoom(fitZoom(map) - 2); // flyTo recorta el destino con el mínimo sin contar la latitud; al llegar se repone
  map.flyTo({ center: [map.getCenter().lng, HOME_LAT], zoom: fitZoom(map) + latShift(map, HOME_LAT), bearing: 0, pitch: 0, padding: framePadding(!isFlat(map)), duration: 1600 });
  if (!map.isMoving()) return; // sin animaciones ya se ha llegado
  flying(map, () => goHome(map));
  // un vuelo que sale de cerca (ahí MapLibre trabaja en plano) y acaba en el globo llega con el zoom algo desviado
  map.once('moveend', () => {
    const zoom = fitZoom(map) + latShift(map, HOME_LAT);
    if (Math.abs(map.getCenter().lat - HOME_LAT) < 0.01 && Math.abs(map.getZoom() - zoom) > 0.001) map.jumpTo({ zoom });
  });
}

/** `bounds`: esquinas suroeste y noreste, [lng, lat]. Pueden coincidir, para ir a un solo punto. */
export function flyToBounds(map: MLMap, bounds: [[number, number], [number, number]], maxZoom = 14) {
  finishMorph();
  // cameraForBounds cuenta con el margen actual: se pone el de destino para calcular y se deja como estaba
  map.stop();
  const [[w, s], [E, n]] = bounds, e = 1e-4; // con una caja de tamaño cero, a veces no sabe qué zoom poner
  const was = map.getPadding(), padding = framePadding();
  map.setPadding(padding);
  const cam = map.cameraForBounds([[w - e, s - e], [E + e, n + e]], { padding: narrow() ? 30 : 70, maxZoom });
  map.setPadding(was);
  if (!cam) return;
  map.flyTo({ ...cam, padding, duration: 1400 });
  if (map.isMoving()) flying(map, () => flyToBounds(map, bounds, maxZoom));
}

/**
 * Viaje a un sitio desde lejos, en dos tiempos: el mundo gira hasta ponerlo delante y luego se baja hasta él.
 * Si ya se está cerca del suelo, o en el mapa plano, va directo.
 */
export function descendTo(map: MLMap, at: [number, number], zoom: number) {
  finishMorph();
  map.stop();
  const again = () => descendTo(map, at, zoom), padding = framePadding();
  const land = () => { flying(map, again); map.flyTo({ center: at, zoom, padding, bearing: 0, pitch: 0, curve: 1.15, duration: 3200 }); };
  if (isFlat(map) || map.getZoom() > 5) return land();
  relock(map);
  flying(map, again);
  map.once('moveend', () => { // si por el camino se ha cogido el globo, no se sigue
    const c = map.getCenter(); if (Math.abs(c.lat - at[1]) < 0.5 && Math.abs(((c.lng - at[0]) % 360 + 540) % 360 - 180) < 0.5) land();
  });
  map.easeTo({ center: at, zoom: fitZoom(map) + latShift(map, at[1]), padding: framePadding(true), bearing: 0, pitch: 0, duration: 1500, easing: t => 1 - (1 - t) ** 3 });
}
