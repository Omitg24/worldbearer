import type { JumpToOptions, Map as MLMap } from 'maplibre-gl';
import { reducedMotion } from '../ui/prefs';
import { atMinZoom, fitZoom, framePadding, HOME_LAT, isFlat, latShift, lockZoom, narrow } from './framing';
import { finishMorph, morphing } from './morph';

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
 * Mover la cámara cuando se para. Nunca dentro del propio `moveend`: si lo que la para es otro movimiento que
 * empieza, MapLibre se queda con dos animaciones a la vez y deja de dibujar. Si al volver ya se mueve, no se hace.
 */
function onceStill(map: MLMap, then: () => void) { queueMicrotask(() => { if (!map.isMoving()) then(); }); }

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
  if (flight) return;
  onceStill(map, () => { if (!flight && !morphing() && !isFlat(map) && atMinZoom(map) && Math.abs(map.getPadding().bottom! - framePadding(true).bottom) > 1) reframe(map, 500, true); });
}

/** Pone el límite de zoom que toca. Si sube, espera a que acabe el movimiento que viene, para no dar un salto */
function relock(map: MLMap) {
  map.setMinZoom(Math.min(map.getMinZoom(), fitZoom(map)));
  map.once('moveend', () => lockZoom(map));
}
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
    const c = map.getCenter(); if (Math.abs(c.lat - at[1]) < 0.5 && Math.abs(((c.lng - at[0]) % 360 + 540) % 360 - 180) < 0.5) onceStill(map, land);
  });
  map.easeTo({ center: at, zoom: fitZoom(map) + latShift(map, at[1]), padding: framePadding(true), bearing: 0, pitch: 0, duration: 1500, easing: t => 1 - (1 - t) ** 3 });
}
