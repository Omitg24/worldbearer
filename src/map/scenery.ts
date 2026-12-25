import type { Map as MLMap } from 'maplibre-gl';
import type { Theme } from './themes';

/**
 * Escenario alrededor del globo: lo que lo "sostiene".
 *  - hologram  base con anillos y haz de luz que sube hacia el globo (como el atlas original)
 *  - titan     un coloso de piedra que sostiene el mundo sobre los hombros (inspirado en el Atlas Farnesio,
 *              escultura romana de dominio público). AHORA: silueta provisional en SVG. PENDIENTE: modelo 3D
 *              con three.js dentro de MapLibre (CustomLayerInterface), ver docs/TEMAS.md.
 *  - none      nada
 *
 * Va en un lienzo detrás del mapa (el mapa es transparente fuera del globo) y se recoloca según el tamaño
 * del globo en pantalla. Al acercarse el globo llena la pantalla y el escenario se desvanece solo.
 */
let el: HTMLElement, mapRef: MLMap, kind: Theme['scenery'] = 'none', raf = 0;

export function initScenery(map: MLMap) {
  el = document.getElementById('scenery')!;
  mapRef = map;
  const kick = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); };
  map.on('move', kick); map.on('resize', kick);
}

export function setScenery(t: Theme) {
  kind = t.scenery;
  el.className = 'sc-' + kind;
  el.innerHTML = kind === 'hologram' ? HOLO : kind === 'titan' ? TITAN : '';
  place();
}

/** Radio del globo en píxeles CSS (medido con MapLibre 5: mundo de 512·2^zoom px de circunferencia). */
export function globeRadius(map: MLMap) {
  return 512 * Math.pow(2, map.getZoom()) / (2 * Math.PI);
}

function place() {
  if (!el || kind === 'none') return;
  const c = mapRef.getContainer(), W = c.clientWidth, H = c.clientHeight, r = globeRadius(mapRef);
  // visible mientras el globo cabe en pantalla; se apaga al acercarse
  const op = Math.max(0, Math.min(1, (0.62 * H - r) / (0.2 * H)));
  el.style.opacity = op.toFixed(2);
  el.style.setProperty('--r', r.toFixed(1) + 'px');
  el.style.setProperty('--cx', (W / 2).toFixed(1) + 'px');
  el.style.setProperty('--cy', (H / 2).toFixed(1) + 'px');
}

const HOLO = `
<div class="holo-beam"></div>
<svg class="holo-base" viewBox="-100 -30 200 60"><g fill="none" stroke="currentColor">
  <ellipse rx="96" ry="22" stroke-width="1.2"/><ellipse rx="78" ry="17" stroke-width=".8" stroke-dasharray="6 4"/>
  <ellipse rx="56" ry="12" stroke-width="1.6"/><ellipse rx="30" ry="6" stroke-width=".8"/></g></svg>`;

// Silueta provisional: torso con los brazos en alto bajo el globo. Se sustituirá por el modelo 3D.
const TITAN = `
<svg class="titan" viewBox="-100 -10 200 160"><defs>
  <linearGradient id="st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a7a66"/><stop offset="1" stop-color="#2a221b"/></linearGradient></defs>
  <path fill="url(#st)" d="M-62 0 C-70 18 -58 40 -40 52 C-34 56 -30 62 -28 70 L-26 150 L26 150 L28 70 C30 62 34 56 40 52 C58 40 70 18 62 0
    C52 14 40 22 26 26 C18 18 10 14 0 14 C-10 14 -18 18 -26 26 C-40 22 -52 14 -62 0Z"/>
  <ellipse cx="0" cy="34" rx="15" ry="18" fill="url(#st)"/></svg>`;
