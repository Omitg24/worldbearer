import type { Map as MLMap } from 'maplibre-gl';
import { morphing } from './morph';

/**
 * El mundo gira solo hasta que lo coges. Cuando lleva REST ms sin que lo toques, vuelve a arrancar poco a poco.
 * Usar los paneles no lo para; ir a ver un sitio, sí, hasta que vuelvas a tocarlo (`hold`).
 */
const REST = 5000, SPEED = 2.4; // grados por segundo
let held = false;
export function hold(on = true) { held = on; }

export function initSpin(map: MLMap, allowed: () => boolean) {
  const el = map.getContainer();
  let pressed = 0, touched = -Infinity, last = 0, v = 0;
  const touch = () => { touched = performance.now(); held = false; v = 0; };
  el.addEventListener('pointerdown', () => { pressed++; touch(); });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { if (pressed) { pressed = 0; touch(); } });
  for (const ev of ['wheel', 'keydown', 'touchmove']) el.addEventListener(ev, touch, { passive: true });
  const step = (now: number) => {
    requestAnimationFrame(step);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const free = allowed() && !held && !pressed && performance.now() - touched > REST
      && map.getZoom() < 4 && !map.isMoving() && !morphing() && map.getProjection()?.type === 'globe';
    if (!free) { v = 0; return; }
    v += (SPEED - v) * (1 - Math.exp(-dt * 1.2)); // arranca suave
    const c = map.getCenter(); map.jumpTo({ center: [c.lng + v * dt, c.lat] }, { spin: true });
  };
  requestAnimationFrame(step);
}
