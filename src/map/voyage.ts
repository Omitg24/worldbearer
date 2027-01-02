import type { Map as MLMap } from 'maplibre-gl';
import { reframe } from './camera';
import { atMinZoom, framePadding, narrow } from './framing';
import { enterHall, globeAt, leaveHall, prepareScenery, rest, setPose, type Pose } from './scenery';
import { createSky, type Sky } from './sky';
import { preload } from './statue';
import { finishMorph } from './morph';
import { THEMES, type ThemeId } from './themes';
import { reducedMotion } from '../ui/prefs';

/**
 * Cambiar de tema es viajar a otro mundo. El de ahora se aleja hasta ser un punto; ahí, sin que se vea, se cambia el
 * tema; y se llega al nuevo a su manera: casi todos, entre estrellas; Holograma, encendiendo el proyector; Titán, entrando
 * en la sala de Atlas.
 *
 * El mapa no se vuelve a dibujar mientras tanto: solo cambia la *pose* (dónde y de qué tamaño se ve el globo), que
 * siguen a la vez el lienzo del mapa, el escenario y la figura. Al acabar no queda nada puesto.
 */
const DOT = 0.011; // tamaño del globo cuando es solo un punto
const PATIENCE = 1500; // sin red el mapa puede no terminar nunca de cargar: a partir de aquí se enseña como esté

interface Trip { finish(): void }
let trip: Trip | null = null;
export const voyaging = () => !!trip;
/** Si hay un viaje a medias, lo termina de golpe: el tema nuevo queda puesto */
export function finishVoyage() { trip?.finish(); }

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const part = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const inOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
const wait = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const STOP = Symbol();

/** `change` pone el tema nuevo; se llama siempre, haya viaje o no */
export function voyage(map: MLMap, to: ThemeId, change: () => void) {
  finishVoyage(); finishMorph(); // a medio desenrollar no hay un encuadre al que volver
  if (document.hidden || reducedMotion()) return change();
  if (map.getProjection()?.type === 'mercator') { // en el mapa plano no hay globo del que irse: se funde y ya está
    if (document.startViewTransition) document.startViewTransition(change).ready.catch(() => { /* otra encima */ }); else change();
    return;
  }
  const root = document.documentElement, from = document.body.dataset.theme, canvas = map.getCanvas(), sky = createSky();
  const s: Sky = { x: 0, y: 0, r: 1, space: 0, stars: 0, speed: 0, glow: 0, wire: 0, beam: 0, lat: 0, lng: 0 };
  if (to !== 'clean') s.tint = THEMES[to].map.atmosphere.match(/[\d.]+/g)!.slice(0, 3).map(x => +x / 255) as [number, number, number];
  let pose: Pose = { k: 1 }, changed = false, raf = 0, last = 0;
  let step: ((dt: number) => void) | null = null;
  // si se miraba algo de cerca, se sube, se viaja y se vuelve
  const c = map.getCenter(), whole = atMinZoom(map), back = whole && !map.getPitch() && !map.getBearing() ? null
    : { center: c, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
  const spot = () => ({ ...back, padding: framePadding(whole) }); // el hueco, al volver: por el camino se puede haber cerrado el panel

  const swap = () => { if (changed) return; changed = true; if (back?.pitch) map.jumpTo({ pitch: 0 }); change(); };
  const stop = () => {
    cancelAnimationFrame(raf); trip = null; step = null;
    setPose(null); leaveHall(); sky?.free();
    canvas.style.mask = ''; root.classList.remove('voyaging');
  };
  const me: Trip = trip = { finish() { map.stop(); swap(); stop(); if (back) map.jumpTo(spot()); } };
  const mine = () => { if (trip !== me) throw STOP; };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now; // tras un tirón se sigue por donde iba
    try { step?.(dt); setPose(pose); const g = globeAt(); sky?.draw(Object.assign(s, g), dt); }
    catch (err) { console.warn('Cambio de tema sin animación', err); me.finish(); }
  };
  /** Un tramo de la película: `f` recibe por dónde va, de 0 a 1 */
  const play = async (ms: number, f: (t: number) => void) => {
    let t = 0;
    await new Promise<void>(ok => { step = dt => { t = Math.min(1, t + dt * 1000 / ms); f(t); if (t === 1) { step = null; ok(); } }; });
    mine();
  };

  const leaveOld = () => play(620, t => {
    pose = { k: 1 / (1 + 90 * t ** 3.2), scene: from === 'clean' ? 1 : 1 - part(t, 0, 0.45), globe: 1 - part(t, 0.85, 1) };
    s.space = part(t, 0, 0.55); s.stars = part(t, 0.05, 0.4); s.speed = -0.9 * part(t, 0.1, 0.9);
  });

  const toStars = async () => {
    const v = s.speed, glow = s.glow;
    await play(1400, t => {
      pose = { k: DOT ** ((1 - t) ** 1.9), globe: part(t, 0.02, 0.2) }; // crece desde el primer momento, y frena al llegar
      s.speed = v * (1 - part(t, 0.3, 1)); s.glow = glow * (1 - part(t, 0.05, 0.5));
      const seen = to === 'clean' ? 0.6 : 0.3; // el paisaje, si lo hay, asoma antes
      s.stars = 1 - part(t, seen + 0.1, 1); s.space = 1 - part(t, seen, 1);
    });
  };

  const toHologram = () => {
    s.stars = 0; s.lat = map.getCenter().lat; s.lng = map.getCenter().lng;
    return play(1900, t => {
      const on = t < 0.12 ? +(Math.sin(t * 260) > 0.2) * 0.6 : 1; // el foco tarda en arrancar
      s.beam = on * part(t, 0, 0.08) * (1 - part(t, 0.8, 1)); s.wire = part(t, 0.12, 0.52); s.space = 1 - part(t, 0.45, 0.95);
      const { y, r } = rest(), edge = y + r * 1.03 - 2.06 * r * part(t, 0.42, 0.86);
      canvas.style.mask = t < 0.86 ? `linear-gradient(#0000 ${edge.toFixed(1)}px,#000 ${(edge + 3).toFixed(1)}px)` : '';
      const blink = t > 0.86 && t < 0.94 ? 0.72 + 0.28 * +(Math.sin(t * 420) > 0) : 1;
      pose = { k: 1, floor: part(t, 0.06, 0.5) * on, halo: part(t, 0.7, 1), globe: blink };
      s.lng += 0.12;
    });
  };

  const toTitan = () => {
    s.stars = 0;
    const home = rest(), f = home.f, pad = framePadding(), W = innerWidth - pad.right, H = innerHeight - (narrow() ? pad.bottom : 0);
    // de la cúpula al suelo hay 9,2 radios; `size`: lo que mide un radio del globo en pantalla
    const size0 = Math.min(H / 9.2, W / (narrow() ? 5 : 6.4)), y0 = (H - 9.2 * size0) / 2 + 2.25 * size0;
    const d0 = f / size0, d1 = f / home.R + 1, size1 = f / d1;
    let time = 0, was = 0;
    return play(3400, t => {
      time += (t - was) * 3.4; was = t;
      const near = inOut(clamp((t - 0.3) / 0.7)), d = d0 * (1.16 - 0.16 * part(t, 0, 0.45)) * (1 - near) + d1 * near, size = f / d;
      const R = f / (d - 1), r = f * R / Math.sqrt(f * f + 2 * f * R);
      const open = 1 - part(near, 0.5, 0.97);
      pose = { k: r / home.r, y: y0 + (home.y - y0) * (size - size0) / (size1 - size0), hall: { light: part(t, 0, 0.22), open, time } };
      s.space = open;
    });
  };

  const run = async () => {
    if (to === 'titan') preload();
    const prepared = prepareScenery(THEMES[to]); // mientras el de ahora se aleja
    if (back) { // primero, arriba
      const up = new Promise(ok => map.once('moveend', ok));
      if (atMinZoom(map)) map.easeTo({ pitch: 0, bearing: 0, duration: 400 }); else reframe(map, 1000, true);
      await Promise.race([up, wait(PATIENCE)]); mine();
    }
    await leaveOld();
    // de camino: las estrellas dan la vuelta sin pararse y el mundo nuevo ya brilla al fondo, dure lo que dure la espera
    pose = { k: DOT, globe: 0, scene: 0 };
    const stars = to !== 'titan' && to !== 'hologram';
    step = dt => { const a = 1 - Math.exp(-dt * 9); s.speed += (0.8 - s.speed) * a; if (stars) s.glow += (1 - s.glow) * a; };
    await Promise.race([prepared, wait(PATIENCE)]); mine();
    swap();
    // con las teselas puestas basta: esperar al reposo del mapa es esperar también a que se fundan unos rótulos que no se ven
    const look = () => { if (map.isStyleLoaded() && map.areTilesLoaded() && (!THEMES[to].decor || map.getLayer('decor'))) loaded(); };
    let loaded = () => { /* luego */ };
    const tiles = new Promise<void>(ok => { loaded = ok; map.on('render', look); });
    const hall = to === 'titan' ? enterHall() : Promise.resolve(false);
    if (!stars) play(220, t => { s.stars = 1 - part(t, 0, 1); }).catch(() => { /* interrumpido */ });
    await Promise.race([Promise.all([tiles, hall, wait(90)]), wait(PATIENCE)]); map.off('render', look); mine();
    step = null;
    const ready = await Promise.race([hall, Promise.resolve(false)]); mine();
    await (to === 'hologram' ? toHologram() : ready ? toTitan() : toStars());
    stop();
    if (back) map.easeTo({ ...spot(), duration: 1600 });
  };
  root.classList.add('voyaging');
  raf = requestAnimationFrame(frame);
  run().catch(err => { if (err !== STOP) { console.warn('Cambio de tema sin animación', err); me.finish(); } });
}
