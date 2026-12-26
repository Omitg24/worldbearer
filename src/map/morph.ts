import { reducedMotion } from '../ui/prefs';
import type { Map as MLMap } from 'maplibre-gl';
import { atMinZoom, fitZoom, framePadding, HOME_LAT, latShift, lockZoom } from './framing';

/**
 * Desenrolla el globo en un mapamundi, y al revés. MapLibre ya sabe mezclar las dos proyecciones en la GPU (es lo
 * que hace sola al acercarse mucho); aquí se conduce esa mezcla con el tiempo en vez de con el zoom, así que en
 * cada fotograma solo cambia un número.
 *
 * Solo hay API pública para saltar de una a otra. Durante la animación se usa `style.projection`, interno: si una
 * versión futura lo cambia, `drive` avisa con false y el cambio pasa a ser instantáneo, sin romper nada.
 */
const MS = 1500;
const GLOBE = ['interpolate', ['linear'], ['zoom'], 11, 'vertical-perspective', 12, 'mercator']; // lo que MapLibre entiende por 'globe'

function drive(map: MLMap, type: unknown): boolean {
  const pr = (map as any).style?.projection;
  if (typeof pr?._transitionable?.untransitioned !== 'function' || typeof (map as any)._update !== 'function') return false;
  pr.setProjection({ type });
  pr._transitioning = pr._transitionable.untransitioned(); // sin la transición propia de los estilos
  (map as any)._update(true);
  return true;
}

/**
 * Mezcla con una proporción fija de plano. MapLibre no entiende el valor suelto (se queda en globo), pero sí una
 * expresión según el zoom: se coloca de forma que en el zoom actual dé justo `k`. Nunca llega a plano del todo: con 1,
 * MapLibre pasa a las reglas del mapa plano, y un vuelo que empiece ahí (tecla G) acabaría con el zoom que no es.
 */
const mix = (map: MLMap, flatness: number) => { const z = map.getZoom(), k = Math.min(0.999, flatness); return drive(map, ['interpolate', ['linear'], ['zoom'], z - k, 'vertical-perspective', z + 1 - k, 'mercator']); };

let end: (() => void) | null = null;

/** Si hay un cambio a medias, lo termina de golpe */
export function finishMorph() { end?.(); }
export const morphing = () => !!end;

/** `onFrame` recibe cuánto hay de plano, de 0 (globo) a 1 (mapamundi). `home`: acaba con el globo entero, se mire lo que se mire */
export function morph(map: MLMap, flat: boolean, onFrame: (k: number) => void, home = false) {
  finishMorph();
  map.stop();
  const whole = home || atMinZoom(map), z0 = map.getZoom(), { lng, lat } = map.getCenter(), lat1 = home ? HOME_LAT : lat;
  const b0 = map.getBearing(), t0 = map.getPitch(), b1 = home ? 0 : b0, t1 = home ? 0 : t0;
  map.setMinZoom(Math.min(map.getMinZoom(), fitZoom(map, true), fitZoom(map, false)));
  if (!flat) map.setProjection({ type: 'globe' });
  // de mundo entero a mundo entero; si se estaba mirando algo de cerca, no se mueve
  const z1 = !whole ? z0 : flat ? fitZoom(map, true) : fitZoom(map, false) + latShift(map, lat1, false);

  const p0 = map.getPadding(), p1 = whole ? framePadding(!flat) : p0;

  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf); end = null;
    if (flat) map.setProjection({ type: 'mercator' }); else drive(map, GLOBE);
    map.jumpTo({ center: [lng, lat1], zoom: z1, bearing: b1, pitch: t1, padding: p1 });
    lockZoom(map);
    onFrame(+flat);
  };
  end = stop;
  if (reducedMotion()) return stop();

  // el centro se mueve al ritmo al que se aleja: de cerca, poco a poco, para que el suelo no pase volando
  const far = 2 ** (z0 - z1) - 1, pan = (z: number, e: number) => Math.abs(far) < 0.01 ? e : (2 ** (z0 - z) - 1) / far;

  let start = 0;
  const step = (now: number) => {
    start ||= now;
    const x = Math.min(1, (now - start) / MS), e = x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2, k = flat ? e : 1 - e, z = z0 + (z1 - z0) * e;
    if (x === 1) return stop();
    map.jumpTo({ center: [lng, lat + (lat1 - lat) * pan(z, e)], zoom: z, bearing: b0 + (b1 - b0) * e, pitch: t0 + (t1 - t0) * e, padding: { ...p1, bottom: p0.bottom! + (p1.bottom! - p0.bottom!) * e } });
    mix(map, k);
    onFrame(k);
    raf = requestAnimationFrame(step);
  };
  // el primer fotograma, ya: al volver, 'globe' arrancaría redondo
  if (!mix(map, flat ? 0 : 1)) return stop();
  raf = requestAnimationFrame(step);
}
