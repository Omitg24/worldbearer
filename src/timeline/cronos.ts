import type { Map as MLMap } from 'maplibre-gl';
import { segments } from './data';
import { setHead, setTimelineCut, setTimelineData } from './layers';
import { buildWarp, lastAtOrBefore, realAt, type Segment } from './segments';

/**
 * Cronos: elegir un periodo y reproducirlo.
 *
 * La reproducción "salta" el tiempo muerto: se avanza a velocidad constante mientras te mueves y
 * los ratos quieto (noches, horas de trabajo) se comprimen. La cámara sigue al punto y ajusta el zoom
 * según cómo te mueves (andando se acerca, en avión se aleja).
 */
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

const S = {
  segs: [] as Segment[],
  W: [] as [number, number][],   // tabla tiempo real → tiempo de reproducción
  T: 0, pb: 0, raf: 0, speed: 4, follow: true, label: '', last: 0,
  cur: null as number | null,    // instante mostrado; null = periodo entero, sin reproducir
};

export async function showPeriod(map: MLMap, from: number, to: number, label: string) {
  const { segs, visits } = await segments(from, to);
  pause();
  Object.assign(S, { segs, label, pb: 0, cur: null, W: buildWarp(segs) });
  S.T = S.W.at(-1)?.[1] ?? 0;
  setTimelineData(map, segs, visits);
  setTimelineCut(map, null); setHead(map, null, 0);
  $('#player').hidden = !segs.length;
  ui();
  if (segs.length) fit(map, segs);
  return segs.length;
}

export function closePlayer(map: MLMap) {
  pause();
  Object.assign(S, { segs: [], W: [], T: 0, pb: 0, cur: null });
  $('#player').hidden = true;
  setTimelineData(map, [], []); setTimelineCut(map, null); setHead(map, null, 0);
}

/** Tras cambiar de tema: vuelve a poner el punto donde estaba (sin mover la cámara) */
export function redrawPlayer(map: MLMap) { if (S.cur != null) draw(map, 0); }

function fit(map: MLMap, segs: Segment[]) {
  let a = 180, b = 90, c = -180, d = -90;
  for (const s of segs) for (const [x, y] of s.coords) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  // centrado en el hueco que deja libre el panel lateral, si cabe
  const p = $('#panel'), free = p.hidden ? innerWidth : p.getBoundingClientRect().left;
  map.fitBounds([[a, b], [c, d]], { padding: { top: 80, bottom: 100, left: 60, right: free > 400 ? innerWidth - free + 40 : 60 }, duration: 1200, maxZoom: 14 });
}

const ZOOM = { walk: 15, car: 11.5, train: 9.5, flight: 4.5, other: 12 } as const;

function pause() { cancelAnimationFrame(S.raf); S.raf = 0; }

function frame(map: MLMap, now: number) {
  const dt = Math.max(0, Math.min(0.1, (now - S.last) / 1000)); S.last = now;
  S.pb = Math.min(S.T, S.pb + dt * S.speed * 6); // ×1 = 6 min de reproducción por segundo
  S.raf = S.pb >= S.T ? 0 : requestAnimationFrame(t => frame(map, t));
  draw(map, dt);
}

/** `dt` (segundos) marca cuánto se acerca la cámara a su zoom; 0 = no mover la cámara */
function draw(map: MLMap, dt: number) {
  const cur = S.cur = realAt(S.W, S.pb);
  // tramo en curso o, en una parada, el último recorrido (el punto espera donde se quedó)
  const i = Math.max(0, lastAtOrBefore(S.segs.length, k => S.segs[k].t0, cur)), seg = S.segs[i];
  if (!seg) return;
  setTimelineCut(map, cur >= seg.t1 ? seg.t1 : S.segs[i - 1]?.t1 ?? -1);
  const pos = setHead(map, seg, cur);
  if (S.follow && pos && dt) {
    const z = map.getZoom(), zt = ZOOM[seg.mode];
    // alejarse rápido, acercarse despacio; igual de suave a 60 que a 144 Hz
    map.jumpTo({ center: pos, zoom: z + (zt - z) * (1 - Math.exp(-dt * (zt < z ? 5 : 1.8))) });
  }
  ui();
}

function ui() {
  const b = $('#pl-play');
  b.textContent = S.raf ? '❚❚' : '▶'; b.setAttribute('aria-label', S.raf ? 'Pausar' : 'Reproducir');
  $<HTMLInputElement>('#pl-seek').value = String(S.T ? Math.round(S.pb / S.T * 1000) : 0);
  $('#pl-date').textContent = S.cur != null ? new Date(S.cur * 60000).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : S.label;
}

export function initPlayer(map: MLMap) {
  $('#pl-play').onclick = () => {
    if (!S.segs.length) return;
    if (S.raf) { pause(); ui(); return; }
    if (S.pb >= S.T) S.pb = 0;
    S.last = performance.now(); S.raf = requestAnimationFrame(t => frame(map, t));
    ui();
  };
  $('#pl-seek').oninput = e => { S.pb = +(e.target as HTMLInputElement).value / 1000 * S.T; draw(map, 1 / 60); };
  $('#pl-speed').onchange = e => { S.speed = +(e.target as HTMLSelectElement).value; };
  $('#pl-follow').onclick = e => { S.follow = !S.follow; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(S.follow)); };
  $('#pl-close').onclick = () => closePlayer(map);
}
