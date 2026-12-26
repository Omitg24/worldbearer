import type { Map as MLMap } from 'maplibre-gl';
import { globeRadius, globeView } from './framing';
import type { Theme } from './themes';
import { createBackdrop } from './backdrop';
import { createStatue, type Statue, type View } from './statue';

/**
 * Escenario alrededor del globo: el halo del tema y lo que lo "sostiene".
 *  - hologram  proyector: suelo de rejilla en perspectiva con los anillos de luz del prototipo
 *  - titan     un Atlas de bronce en 3D con el mundo sobre los hombros (ver statue.ts), delante del mapa
 *  - los demás solo el halo y, sobre el globo, su luz y su sombra
 *
 * Detrás de todo, el fondo de cada tema (ver backdrop.ts).
 *
 * Va detrás del mapa (transparente fuera del globo), salvo #scenery-front, que va delante. Lo de detrás está dibujado para un globo de radio 100 y se
 * escala entero con un transform: mover el mapa no recalcula nada más. Al acercarse, se desvanece y se apaga.
 */
let el: HTMLElement, front: HTMLElement, mapRef: MLMap, statue: Statue | null = null, backdrop: ReturnType<typeof createBackdrop>, dim = 0, last = '';
let floor: HTMLCanvasElement | null = null; // el suelo del proyector: se pinta una vez y se guarda
let coming: { canvas: HTMLCanvasElement; statue: Statue; hall: Promise<boolean> } | null = null; // la figura de Titán, de camino

export function initScenery(map: MLMap) {
  el = document.getElementById('scenery')!;
  front = document.getElementById('scenery-front')!;
  backdrop = createBackdrop(document.getElementById('backdrop')!);
  mapRef = map;
  map.on('render', place); // en el mismo fotograma que el globo, para que no se separen
}

/**
 * Deja listo lo de un tema antes de ponerlo. Compilar sus sombreadores a la vez que se repinta la interfaz con los
 * colores nuevos congela la pantalla: el navegador hace cola detrás. Así, al ponerlo, ya está hecho.
 */
export function prepareScenery(t: Theme): Promise<unknown> {
  const back = backdrop.prepare(t.scenery);
  if (t.scenery === 'hologram') floor ??= drawFloor(document.createElement('canvas'));
  if (t.scenery === 'titan' && !statue && !coming) { const canvas = document.createElement('canvas'), s = createStatue(canvas); coming = { canvas, statue: s, hall: s.enter() }; }
  return Promise.all([back, coming?.hall]);
}

export function setScenery(t: Theme, flat = false) {
  dim = +flat; last = '';
  backdrop.set(t.scenery);
  el.className = front.className = 'sc-' + t.scenery;
  el.innerHTML = `<div class="stage">${t.scenery === 'titan' ? TITAN : ''}<canvas class="halo"></canvas></div>`;
  light(el.querySelector('.halo')!, 150, [0, 0], HALO[t.scenery] ?? HALO.other!);
  if (t.scenery === 'titan') light(el.querySelector('.ember')!, 150, [0, 0], [[0, [255, 120, 45], .34], [150, [255, 120, 45], 0]]);
  if (t.scenery !== 'titan') {
    dropStatue(); front.innerHTML = t.scenery !== 'hologram' ? '<div class="stage"><canvas class="shade"></canvas></div>' : '';
    const shade = front.querySelector<HTMLCanvasElement>('.shade'), from: [number, number] = t.scenery === 'ukiyo' ? [-36, -44] : [-40, -48];
    if (shade) light(shade, 100, from, SHADE[t.scenery] ?? SHADE.other!, 100);
  }
  else if (!statue) { const canvas = coming?.canvas ?? document.createElement('canvas'); front.replaceChildren(canvas); statue = coming?.statue ?? createStatue(canvas); }
  if (t.scenery === 'hologram') el.firstElementChild!.prepend(floor ??= drawFloor(document.createElement('canvas')));
  place();
}

/** Al salir de Titán la figura no vuelve: sin soltarla, su malla, sus texturas y su sombra siguen ocupando la gráfica */
function dropStatue() { if (coming?.statue === statue) coming = null; statue?.free(); statue = null; }

/** Apaga el escenario según se desenrolla el globo: 0 = globo, 1 = mapamundi (ver morph.ts) */
export function dimScenery(k: number) { dim = k; last = ''; place(); }

/**
 * Lo que un viaje entre temas (voyage.ts) cambia de cómo se ve el globo: tamaño respecto al de reposo, altura de su
 * centro en pantalla y cuánto se ve cada cosa, de 0 a 1.
 */
export interface Pose { k: number; y?: number; globe?: number; scene?: number; halo?: number; floor?: number; hall?: View['hall'] }
let pose: Pose | null = null;
export function setPose(p: Pose | null) {
  pose = p; last = '';
  const c = mapRef.getCanvas().style;
  if (p) {
    const { x, y } = rest();
    c.transformOrigin = `${x}px ${y}px`; c.transform = `translateY(${((p.y ?? y) - y).toFixed(2)}px) scale(${p.k.toFixed(5)})`; c.opacity = String(p.globe ?? 1);
  } else c.transformOrigin = c.transform = c.opacity = '';
  for (const [name, v] of [['--floor', p?.floor], ['--halo', p?.halo]] as const) if (v == null) el.style.removeProperty(name); else el.style.setProperty(name, v.toFixed(3));
  place();
}
export const enterHall = () => coming?.hall ?? statue?.enter() ?? Promise.resolve(false);
export const leaveHall = () => { if (coming && coming.statue !== statue) coming.statue.free(); coming = null; statue?.leave(); place(); };

/** Dónde queda el globo en pantalla sin viaje. La cámara apunta a la superficie: con la vista inclinada, su centro queda más abajo */
export function rest() {
  const c = mapRef.project(mapRef.getCenter()), { R, f } = globeView(mapRef), pitch = mapRef.getPitch() * Math.PI / 180;
  return { x: c.x, y: c.y + f * R * Math.sin(pitch) / (f + R * Math.cos(pitch)), aim: c.y, R, f, pitch, r: globeRadius(mapRef) };
}
/** Dónde se ve ahora mismo, contando el viaje */
export function globeAt() { const g = rest(); return { x: g.x, y: pose?.y ?? g.y, r: g.r * (pose?.k ?? 1) }; }

function place() {
  if (!el) return;
  const H = mapRef.getContainer().clientHeight, g = rest(), k = pose?.k ?? 1, r = g.r * k, y = pose?.y ?? g.y;
  // visible mientras el globo cabe en pantalla; se apaga al acercarse
  const seen = Math.max(0, 1 - dim * 6) * (pose?.scene ?? 1), op = seen * Math.max(0, Math.min(1, (0.62 * H - r) / (0.2 * H)));
  // más pequeño es más lejos: el radio de la esfera que se ve con ese tamaño (la inversa de globeRadius)
  const q = r * r / g.f, R = k === 1 ? g.R : q + Math.sqrt(q * q + r * r);
  const view: View = { w: mapRef.getContainer().clientWidth, h: H, x: g.x, y: y + g.aim - g.y, f: g.f, R, pitch: g.pitch };
  // el fondo aguanta más, porque aún asoma por las esquinas; con la sala de Titán delante del todo, no se ve
  backdrop.draw(view, pose?.hall?.open === 1 ? 0 : seen * Math.max(0, Math.min(1, (1.1 * H - r) / (0.4 * H))));
  el.style.visibility = front.style.visibility = op ? 'visible' : 'hidden';
  if (!op) return;
  statue?.draw({ ...view, hall: pose?.hall });
  const tr = `translate(${g.x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(r / 100).toFixed(4)})`, now = tr + op.toFixed(3);
  if (now === last) return;
  last = now;
  el.style.opacity = front.style.opacity = op.toFixed(2);
  for (const s of [el, front]) { const stage = s.querySelector<HTMLElement>('.stage'); if (stage) stage.style.transform = tr; }
}

/**
 * Luz alrededor del globo y sobre él, para uno de radio 100: [distancia, color, opacidad]. `hot` y `bg` son los del tema.
 * El halo de los demás: un borde marcado y poca bruma. La sombra: la luz viene de arriba a la izquierda, la noche al otro lado.
 */
type Stop = [at: number, color: 'hot' | 'bg' | [number, number, number], alpha: number];
type Stops = Partial<Record<Theme['scenery'] | 'other', Stop[]>>;
const HALO: Stops = {
  space: [[97, [140, 190, 255], 0], [99, [140, 190, 255], .75], [104, [80, 140, 230], .28], [116, [60, 110, 200], .08], [132, [60, 110, 200], 0]],
  hologram: [[97, [16, 150, 185], 0], [99, [16, 150, 185], .62], [110, [12, 125, 160], .3], [126, [8, 90, 120], .1], [146, [8, 90, 120], 0]],
  titan: [[97, [255, 170, 90], 0], [99, [255, 170, 90], .5], [112, [255, 130, 60], .16], [140, [255, 130, 60], 0]],
  ukiyo: [[97, [250, 242, 220], 0], [100, [250, 242, 220], .9], [112, [250, 242, 220], .35], [138, [250, 242, 220], 0]],
  forge: [[97, 'hot', 0], [99, 'hot', .4], [101.5, 'hot', .09], [112, 'hot', .02], [126, 'hot', 0]], // corto, para no velar el yunque
  other: [[97, 'hot', 0], [99, 'hot', .5], [105, 'hot', .17], [115, 'hot', .05], [132, 'hot', 0]],
};
const SHADE: Stops = {
  space: [[0, [255, 255, 255], .1], [69, [255, 255, 255], 0], [69, [2, 6, 16], 0], [134, [2, 6, 16], .3], [204, [2, 5, 12], .86]],
  ukiyo: [[109, [26, 39, 68], 0], [198, [26, 39, 68], .34]],
  other: [[0, [255, 255, 255], .12], [73, [255, 255, 255], 0], [73, 'bg', 0], [143, 'bg', .34], [204, 'bg', .78]],
};
/**
 * Pinta uno de esos degradados, punto a punto y una sola vez al poner el tema. En CSS el navegador compila un sombreador
 * para cada uno la primera vez que asoma, y eso congelaba la llegada a un tema hasta 350 ms.
 */
function light(c: HTMLCanvasElement, half: number, from: [number, number], stops: Stop[], edge = Infinity) {
  const N = c.width = c.height = 512, x = c.getContext('2d', { willReadFrequently: true })!, img = x.createImageData(N, N), px = img.data, css = getComputedStyle(document.body);
  const own = (name: string) => { x.fillStyle = css.getPropertyValue(name).trim(); x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const theme = { hot: own('--hot'), bg: own('--bg') }, S = stops.map(([at, k, a]) => [at, typeof k === 'string' ? theme[k] : k, a] as const);
  // tabla por distancia, a 16 pasos por unidad: color y opacidad ya mezclados
  const STEP = 16, table = new Float32Array(300 * STEP * 4);
  for (let i = 0; i < table.length / 4; i++) {
    const d = i / STEP, n = S.findIndex(s => s[0] > d), p = S[n < 0 ? S.length - 1 : Math.max(0, n - 1)], q = n < 0 ? p : S[n], t = p === q ? 0 : Math.max(0, d - p[0]) / (q[0] - p[0]), a = p[2] + (q[2] - p[2]) * t;
    for (let k = 0; k < 3; k++) table[i * 4 + k] = a ? (p[1][k] * p[2] * (1 - t) + q[1][k] * q[2] * t) / a : p[1][k];
    table[i * 4 + 3] = a * 255;
  }
  const u = 2 * half / N, [fx, fy] = from;
  for (let j = 0, o = 0; j < N; j++) {
    const Y = (j + .5) * u - half, dy = (Y - fy) ** 2;
    for (let i = 0; i < N; i++, o += 4) {
      const X = (i + .5) * u - half, k = (Math.sqrt((X - fx) ** 2 + dy) * STEP | 0) * 4, a = table[k + 3];
      if (!a) continue;
      const cut = edge === Infinity ? 1 : (edge - Math.sqrt(X * X + Y * Y)) / u + .5;
      if (cut <= 0) continue;
      px[o] = table[k]; px[o + 1] = table[k + 1]; px[o + 2] = table[k + 2];
      px[o + 3] = a * Math.min(1, cut) + ((i * 7 + j * 13) & 15) / 16 - .5; // una pizca de grano, para que no salgan bandas
    }
  }
  x.putImageData(img, 0, 0);
}

/**
 * Suelo del proyector. Se pinta una sola vez, al poner el tema; luego solo se mueve y escala con el escenario.
 * Es un plano visto en perspectiva: P lleva un punto del suelo (X a los lados, Z hacia el fondo) al lienzo.
 */
function drawFloor(c: HTMLCanvasElement) {
  c.className = 'floor';
  const r = 300, W = 8 * r, H = 3 * r, cx = 4 * r, cy = 1.05 * r, dpr = Math.min(devicePixelRatio || 1, 1.5); // r: radio del globo en este lienzo
  c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d')!; x.scale(dpr, dpr);
  const Z0 = 4 * r, P = (X: number, Z: number) => [cx + Z0 * X / Z, cy + Z0 * 0.88 * r * (1 / Z - 1 / Z0)] as const;

  // rejilla: cada tramo se apaga según lo lejos que está del centro
  const step = 0.4 * r, near = Z0 - 3.1 * r, far = Z0 + 3.6 * r;
  x.lineWidth = 1.6;
  const seg = (X1: number, Z1: number, X2: number, Z2: number) => {
    const a = Math.max(0, 1 - Math.hypot((X1 + X2) / 2, (Z1 + Z2) / 2 - Z0) / (3.4 * r)) ** 1.4;
    if (a < 0.01) return;
    x.strokeStyle = `rgba(41,231,255,${(0.34 * a).toFixed(3)})`;
    x.beginPath(); x.moveTo(...P(X1, Z1)); x.lineTo(...P(X2, Z2)); x.stroke();
  };
  for (let i = -10; i <= 10; i++) for (let Z = near; Z < far; Z += step / 2) seg(i * step, Z, i * step, Z + step / 2);
  for (let Z = near; Z <= far; Z += step) for (let X = -4 * r; X < 4 * r; X += step / 2) seg(X, Z, X + step / 2, Z);

  // charco de luz bajo el globo
  x.save(); x.translate(cx, cy); x.scale(1, 0.26);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 1.55 * r);
  g.addColorStop(0, 'rgba(160,246,255,.5)'); g.addColorStop(0.35, 'rgba(41,231,255,.2)'); g.addColorStop(1, 'rgba(41,231,255,0)');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1.55 * r, 0, 2 * Math.PI); x.fill(); x.restore();

  const ring = (k: number, color: string, width: number, blur: number, dash: number[] = []) => {
    x.beginPath();
    for (let i = 0; i <= 160; i++) { const t = i / 80 * Math.PI; x.lineTo(...P(k * r * Math.cos(t), Z0 + k * r * Math.sin(t))); }
    x.setLineDash(dash); x.strokeStyle = color; x.lineWidth = width; x.shadowColor = '#29e7ff'; x.shadowBlur = blur; x.stroke();
  };
  ring(2.1, 'rgba(41,231,255,.22)', 2, 0); ring(1.45, 'rgba(41,231,255,.55)', 3, 6, [14, 10]); ring(1.05, 'rgba(80,236,255,.9)', 3, 22);
  return c;
}

const TITAN = '<canvas class="ember"></canvas>';
