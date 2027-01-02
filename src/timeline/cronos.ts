import type { Map as MLMap } from 'maplibre-gl';
import { flyToBounds } from '../map/camera';
import { framePadding } from '../map/framing';
import { homePointAt } from '../trips/homes';
import { showPlaces } from '../trips/layer';
import { homes } from '../trips/model';
import { $ } from '../ui/dom';
import { LOCALE, T } from '../ui/i18n';
import { ICONS } from '../ui/icons';
import { count } from '../ui/usage';
import { segments, visitsAround } from './data';
import { streetsOn } from './streets';
import { createStreetsBox, type StreetsBox } from './streets-box';
import { clearCaption, setCaption, startCaptions } from './caption';
import { setHead, setTimelineCut, setTimelineData } from './layers';
import { buildPacedWarp, paceOf, type Pace } from './pace';
import { arcs, buildWarp, lastAtOrBefore, playAt, realAt, summarize, type Segment } from './segments';
import type { Mode } from './types';

/**
 * Cronos: elegir un periodo y reproducirlo.
 *
 * De fábrica el ritmo es automático (pace.ts): los días en casa pasan volando y los viajes, con calma. También se puede
 * ir a velocidad constante; en los dos casos, los ratos quieto (noches, horas de trabajo) se comprimen. La cámara sigue al punto y ajusta el zoom
 * según cómo te mueves (andando se acerca, en avión se aleja).
 */
const S = {
  segs: [] as Segment[],         // con los vuelos en arco
  raw: [] as Segment[],          // como vienen, para las cuentas
  W: [] as [number, number][],   // tabla tiempo real → tiempo de reproducción (en automático, segundos de pantalla; si no, minutos)
  pace: [] as Pace[],            // cómo fue el día de cada tramo
  T: 0, pb: 0, raf: 0, auto: true, speed: 1, follow: true, loose: 0, label: '', last: 0,
  from: 0, to: 0, load: 0,       // periodo, y número de carga para descartar las que llegan tarde
  key: '', mode: null as Mode | null,
  day: null as Pace | null,      // en automático, cómo es el día que se está viendo
  cur: null as number | null,    // instante mostrado; null = periodo entero, sin reproducir
};

let streets: StreetsBox; // el diálogo de «Por las calles», que trabaja sobre el periodo abierto
export const switchStreets = (on: boolean) => streets.set(on);

export async function showPeriod(map: MLMap, from: number, to: number, label: string, key = '') {
  const load = ++S.load;
  streets.cancel();
  const [{ segs: raw, visits }, H] = await Promise.all([segments(from, to, streetsOn()), homes()]);
  const around = visits.some(v => v.kind === 1) ? [] : await visitsAround(from, to);
  if (load !== S.load) return raw.length; // mientras tanto se ha pedido otro
  const segs = arcs(raw);
  pause();
  Object.assign(S, { from, to, segs, raw, label, key: segs.length ? key : '', pb: 0, cur: null, mode: null,
    pace: paceOf(raw, visits, t => homePointAt(H, t), around) });
  warp(); startCaptions(raw, S.pace);
  setTimelineData(map, segs, visits);
  setTimelineCut(map, null); setHead(map, null, 0);
  $('#player').hidden = !segs.length;
  showPlaces(map, !segs.length);
  drawRibbon();
  ui();
  if (segs.length) { fit(map, segs); void streets.resume(); }
  return segs.length;
}

/** Cambia los recorridos del periodo sin perder el momento que se estaba viendo ni parar la reproducción */
async function swap(map: MLMap) {
  const load = S.load, { segs: raw, visits } = await segments(S.from, S.to, streetsOn());
  if (load !== S.load || raw.length !== S.raw.length) return;
  Object.assign(S, { raw, segs: arcs(raw) }); // mismos tramos y mismas horas: el ritmo no cambia
  startCaptions(raw, S.pace);
  setTimelineCut(map, null); setTimelineData(map, S.segs, visits);
  if (S.cur != null) draw(map, 0); else setHead(map, null, 0);
  document.dispatchEvent(new Event('cronos-changed')); // los kilómetros sí
}

function warp() { S.W = S.auto ? buildPacedWarp(S.segs, S.pace) : buildWarp(S.segs); S.T = S.W.at(-1)?.[1] ?? 0; }

const SPEED_KEY = 'worldbearer-speed';
/** "auto-1" es el ritmo automático y "4", la velocidad constante. Al cambiar se sigue en el mismo instante */
function setSpeed(v: string) {
  const auto = v.startsWith('auto-'), was = S.auto, at = S.cur;
  S.auto = auto; S.speed = +v.replace('auto-', '');
  if (auto === was || !S.segs.length) return;
  warp(); S.pb = at == null ? 0 : playAt(S.W, at);
  drawRibbon(); ui();
}

export function closePlayer(map: MLMap) {
  pause(); S.load++; streets.cancel();
  clearCaption();
  Object.assign(S, { segs: [], raw: [], pace: [], W: [], T: 0, pb: 0, cur: null, key: '', mode: null });
  $('#player').hidden = true; showPlaces(map, true);
  setTimelineData(map, [], []); setTimelineCut(map, null); setHead(map, null, 0);
}

/** Tras cambiar de tema: vuelve a poner el punto donde estaba (sin mover la cámara) */
export function redrawPlayer(map: MLMap) { drawRibbon(); if (S.cur != null) draw(map, 0); }

function fit(map: MLMap, segs: Segment[]) {
  let a = 180, b = 90, c = -180, d = -90;
  for (const s of segs) for (const [x, y] of s.coords) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  flyToBounds(map, [[a, b], [c, d]]);
}

const ROUTINE = 10.5;
const ZOOM = { walk: 15, other: 14 } as const;
/** Un traslado se mira desde donde quepa entero, entre estos dos límites: cuanto más largo, más arriba */
const RIDE = { car: [6, 12.5], train: [5, 12.5], flight: [2.2, 7] } as const;
function zoomOf(s: Segment) {
  if (s.mode === 'walk' || s.mode === 'other') return ZOOM[s.mode];
  const [a, b] = s.coords[0], [c, d] = s.coords.at(-1)!, deg = Math.hypot((c - a) * Math.cos((b + d) / 2 * Math.PI / 180), d - b), [far, close] = RIDE[s.mode];
  return Math.max(far, Math.min(close, Math.log2(360 / Math.max(1e-3, deg))));
}

function pause() { cancelAnimationFrame(S.raf); S.raf = 0; }

export function pausePlayer() { if (S.raf) { pause(); ui(); } }

function frame(map: MLMap, now: number) {
  const dt = Math.max(0, Math.min(0.1, (now - S.last) / 1000)); S.last = now;
  S.pb = Math.min(S.T, S.pb + dt * S.speed * (S.auto ? 1 : 6)); // constante, ×1 = 6 min de reproducción por segundo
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
    // la rutina pasa tan deprisa que de cerca marea: se mira desde más arriba y la cámara la sigue con calma
    const quick = S.auto && S.pace[i] !== 'trip', z = map.getZoom(), zt = quick ? Math.min(ROUTINE, zoomOf(seg)) : zoomOf(seg);
    const c = map.getCenter(), dx = (pos[0] - c.lng + 540) % 360 - 180, near = quick || S.loose > 0.001 ? 1 - Math.exp(-dt * 3 / Math.max(S.loose, 0.001)) : 1;
    S.loose = quick ? 1 : S.loose * Math.exp(-dt * 2.5); // al empezar un viaje, la cámara se va pegando al punto
    // alejarse rápido, acercarse despacio; igual de suave a 60 que a 144 Hz
    map.jumpTo({ center: [c.lng + dx * near, c.lat + (pos[1] - c.lat) * near], padding: framePadding(), zoom: z + (zt - z) * (1 - Math.exp(-dt * (zt < z ? 5 : 1.8))) });
  }
  setCaption(i, cur);
  S.mode = cur < seg.t1 ? seg.mode : null; S.day = S.auto ? S.pace[i] : null;
  ui();
}

const CLOCK = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }); // crearlo en cada fotograma sale caro
const text = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };

/** Se llama en cada fotograma: solo toca lo que ha cambiado */
function ui() {
  const b = $('#pl-play'), playing = String(!!S.raf);
  if (b.dataset.playing !== playing) { b.dataset.playing = playing; b.innerHTML = S.raf ? ICONS.pause : ICONS.play; b.setAttribute('aria-label', S.raf ? T.page.pause : T.page.play); }
  const seek = $<HTMLInputElement>('#pl-seek'), at = String(S.T ? Math.round(S.pb / S.T * 1000) : 0), mode = $('#pl-mode'), tint = S.mode && S.day !== 'home' && S.day !== 'daily' ? `tx-${S.mode}` : '';
  if (seek.value !== at) seek.value = at;
  text($('#pl-date'), S.cur != null ? CLOCK.format(S.cur * 60000) : S.label);
  text(mode, S.cur == null ? '' : S.day === 'home' ? T.cronos.home : S.day === 'daily' ? T.cronos.daily : S.mode ? T.modes[S.mode] : T.cronos.stop);
  if (mode.className !== tint) mode.className = tint;
}

/** La cinta se pinta una vez por periodo (y al cambiar de tema o de tamaño), nunca por fotograma */
function drawRibbon() {
  const c = $<HTMLCanvasElement>('#pl-ribbon'), w = c.clientWidth, h = c.clientHeight, dpr = devicePixelRatio || 1;
  if (!w || !S.T) return;
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d')!, css = getComputedStyle(document.body), k = c.width / S.T, tint: Partial<Record<Mode, string>> = {};
  S.segs.forEach((s, i) => {
    g.fillStyle = tint[s.mode] ??= css.getPropertyValue(`--tr-${s.mode}`); // un año son miles de tramos
    // W tiene dos filas por tramo: su inicio y su fin en tiempo de reproducción
    const a = S.W[2 * i][1] * k, b = S.W[2 * i + 1][1] * k, full = s.mode === 'other' ? 0.35 : 1;
    g.fillRect(a, c.height * (1 - full), Math.max(1, b - a), c.height * full);
  });
}

/** Qué periodo se está viendo y su resumen, para el panel */
export const shownPeriod = () => ({ key: S.key, summary: S.segs.length ? { label: S.label, ...summarize(S.raw) } : null });

/** Ponerlo en marcha, si no lo está ya */
export function playNow() { if (!S.raf) togglePlay(); }
export function togglePlay() { if (S.segs.length) $('#pl-play').click(); }

export function initPlayer(map: MLMap) {
  new ResizeObserver(drawRibbon).observe($('#pl-ribbon'));
  $('#pl-play').onclick = () => {
    if (!S.segs.length) return;
    if (S.raf) { pause(); ui(); return; }
    if (S.pb >= S.T) S.pb = 0;
    S.last = performance.now(); S.raf = requestAnimationFrame(t => frame(map, t));
    ui(); count('play');
  };
  $('#pl-seek').oninput = e => { S.pb = +(e.target as HTMLInputElement).value / 1000 * S.T; draw(map, 0.4); };
  const speed = $<HTMLSelectElement>('#pl-speed'), saved = localStorage.getItem(SPEED_KEY);
  if ([...speed.options].some(o => o.value === saved)) speed.value = saved!;
  setSpeed(speed.value);
  speed.onchange = () => { setSpeed(speed.value); localStorage.setItem(SPEED_KEY, speed.value); };
  $('#pl-follow').onclick = e => { S.follow = !S.follow; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(S.follow)); };
  streets = createStreetsBox({ period: () => S.segs.length ? { from: S.from, to: S.to, load: S.load } : null, swap: () => swap(map) });
  $('#pl-close').onclick = () => closePlayer(map);
}
