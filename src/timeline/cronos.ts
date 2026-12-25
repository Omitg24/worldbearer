import type { Map as MLMap } from 'maplibre-gl';
import { segments, type Segment } from './data';
import { setTimelineData, setTimelineCursor, setHead, positionAt } from './layers';

/**
 * Cronos: elegir un periodo y reproducirlo.
 *
 * La reproducción "salta" el tiempo muerto: se avanza a velocidad constante mientras te mueves y
 * los ratos quieto (noches, horas de trabajo) se comprimen. La cámara sigue al punto y ajusta el zoom
 * según cómo te mueves (andando se acerca, en avión se aleja).
 */
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const IDLE = 4; // minutos "de reproducción" que dura cualquier parada, sea de 10 min o de 10 horas

const S = {
  segs: [] as Segment[],
  W: [] as [number, number][],   // tabla tiempo real → tiempo de reproducción
  T: 0, pb: 0, play: false, speed: 4, follow: true, label: '', last: 0,
};

export async function showPeriod(map: MLMap, from: number, to: number, label: string) {
  const { segs, visits } = await segments(from, to);
  S.segs = segs; S.label = label; S.pb = 0; S.play = false;
  // tiempo de reproducción: los tramos cuentan entero; los huecos entre tramos valen IDLE
  S.W = []; let acc = 0, prev = segs[0]?.t0 ?? from;
  for (const s of segs) { acc += Math.min(IDLE, Math.max(0, s.t0 - prev)); S.W.push([s.t0, acc]); acc += s.t1 - s.t0; S.W.push([s.t1, acc]); prev = s.t1; }
  S.T = acc;
  setTimelineData(map, segs, visits);
  setTimelineCursor(map, null); setHead(map, null, 0, null);
  $('#player').hidden = !segs.length;
  ui();
  if (segs.length) fit(map, segs);
  return segs.length;
}

function fit(map: MLMap, segs: Segment[]) {
  let a = 180, b = 90, c = -180, d = -90;
  for (const s of segs) for (const [x, y] of s.coords) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  map.fitBounds([[a, b], [c, d]], { padding: 80, duration: 1200, maxZoom: 14 });
}

/** tiempo de reproducción → tiempo real */
function realAt(pb: number) {
  const W = S.W; if (!W.length) return 0;
  let lo = 0, hi = W.length - 1;
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (W[m][1] <= pb) lo = m; else hi = m; }
  const [t0, p0] = W[lo], [t1, p1] = W[hi];
  return p1 > p0 ? t0 + (t1 - t0) * Math.min(1, (pb - p0) / (p1 - p0)) : t0;
}

const ZOOM = { walk: 15, car: 11.5, train: 9.5, flight: 4.5, other: 12 } as const;

function frame(map: MLMap, now: number) {
  if (!S.play) return;
  const dt = Math.min(0.1, (now - S.last) / 1000); S.last = now;
  S.pb = Math.min(S.T, S.pb + dt * S.speed * 6); // ×1 = 6 min de reproducción por segundo
  draw(map);
  if (S.pb >= S.T) { S.play = false; ui(); return; }
  requestAnimationFrame(t => frame(map, t));
}

function draw(map: MLMap) {
  const cur = realAt(S.pb);
  setTimelineCursor(map, cur);
  const seg = S.segs.find(s => cur >= s.t0 && cur <= s.t1) ?? null;
  const pos = seg ? positionAt(seg, cur) : null;
  setHead(map, seg, cur, pos);
  if (S.follow && pos && seg) {
    const z = map.getZoom(), zt = ZOOM[seg.mode];
    map.jumpTo({ center: pos, zoom: z + (zt - z) * (zt < z ? 0.08 : 0.03) }); // alejarse rápido, acercarse despacio
  }
  ui(cur);
}

function ui(cur?: number) {
  $('#pl-play').textContent = S.play ? '❚❚' : '▶';
  ($('#pl-seek') as HTMLInputElement).value = String(S.T ? Math.round(S.pb / S.T * 1000) : 0);
  $('#pl-date').textContent = cur ? new Date(cur * 60000).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : S.label;
}

export function initPlayer(map: MLMap) {
  $('#pl-play').onclick = () => {
    if (!S.segs.length) return;
    if (S.pb >= S.T) S.pb = 0;
    S.play = !S.play; S.last = performance.now(); ui();
    if (S.play) requestAnimationFrame(t => frame(map, t));
  };
  ($('#pl-seek') as HTMLInputElement).oninput = e => { S.pb = +(e.target as HTMLInputElement).value / 1000 * S.T; draw(map); };
  ($('#pl-speed') as HTMLSelectElement).onchange = e => { S.speed = +(e.target as HTMLSelectElement).value; };
  $('#pl-follow').onclick = e => { S.follow = !S.follow; (e.target as HTMLElement).setAttribute('aria-pressed', String(S.follow)); };
  $('#pl-close').onclick = () => {
    S.play = false; S.segs = []; $('#player').hidden = true;
    setTimelineData(map, [], []); setTimelineCursor(map, null); setHead(map, null, 0, null);
  };
}
