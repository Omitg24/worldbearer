import type { Map as MLMap } from 'maplibre-gl';
import { flyToBounds, framePadding } from '../map/camera';
import { homeAt, homePoint } from '../trips/homes';
import { showPlaces } from '../trips/layer';
import { homes } from '../trips/model';
import { ICONS } from '../ui/icons';
import { plural } from '../ui/text';
import { monthsToRebuild, segments } from './data';
import { asked, rebuildStreets, setStreets, stopStreets, streetsOn } from './streets';
import { clearCaption, setCaption, startCaptions } from './caption';
import { setHead, setTimelineCut, setTimelineData } from './layers';
import { buildPacedWarp, paceOf, type Pace } from './pace';
import { arcs, buildWarp, lastAtOrBefore, playAt, realAt, summarize, type Segment } from './segments';
import { MODES, type Mode } from './types';

/**
 * Cronos: elegir un periodo y reproducirlo.
 *
 * De fábrica el ritmo es automático (pace.ts): los días en casa pasan volando y los viajes, con calma. También se puede
 * ir a velocidad constante; en los dos casos, los ratos quieto (noches, horas de trabajo) se comprimen. La cámara sigue al punto y ajusta el zoom
 * según cómo te mueves (andando se acerca, en avión se aleja).
 */
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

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

export async function showPeriod(map: MLMap, from: number, to: number, label: string, key = '') {
  const load = ++S.load;
  stopStreets(); streetsBox('');
  const [{ segs: raw, visits }, H] = await Promise.all([segments(from, to, streetsOn()), homes()]);
  if (load !== S.load) return raw.length; // mientras tanto se ha pedido otro
  const segs = arcs(raw);
  pause();
  Object.assign(S, { from, to, segs, raw, label, key: segs.length ? key : '', pb: 0, cur: null, mode: null,
    pace: paceOf(raw, visits, t => { const d = new Date(t * 60000), h = homeAt(H, d.getUTCFullYear(), d.getUTCMonth() + 1); return h && h.lvl !== 'country' ? homePoint(h) : undefined; }) });
  warp(); startCaptions(raw, S.pace);
  setTimelineData(map, segs, visits);
  setTimelineCut(map, null); setHead(map, null, 0);
  $('#player').hidden = !segs.length;
  showPlaces(map, !segs.length);
  drawRibbon();
  ui();
  if (segs.length) { fit(map, segs); if (streetsOn()) void resume(map); }
  return segs.length;
}

/* ---------- por las calles ---------- */
function streetsBox(html: string) {
  if (html) $('#toast').classList.remove('on'); // se pondría encima
  const el = $('#streets'); el.hidden = !html; el.innerHTML = html; $('#pl-streets').setAttribute('aria-pressed', String(streetsOn()));
  const c = $<HTMLInputElement>('#p-streets'); if (c) c.checked = streetsOn(); // el mismo interruptor, en Ajustes
}

/** Más meses que estos no se descargan sin preguntar: son muchas peticiones a un servidor que es de todos */
const MANY = 3;
async function resume(map: MLMap) {
  const load = S.load, n = (await monthsToRebuild(S.from, S.to)).length;
  if (load !== S.load || !streetsOn()) return;
  if (n <= MANY) return rebuild(map);
  streetsBox(`<p>Faltan las calles de ${plural(n, 'mes', 'meses')} de este periodo. Descargarlas puede tardar bastante; mientras, puedes seguir usando la app.</p><div class="row"><button class="pri" data-streets="go">Descargar calles</button><button data-streets="no">Ahora no</button></div>`);
}

/** Pone sobre las calles el periodo que se ve. Mientras trabaja se puede seguir usando todo */
async function rebuild(map: MLMap) {
  const load = S.load, months = await monthsToRebuild(S.from, S.to);
  if (load !== S.load || !streetsOn()) return;
  if (!months.length) return streetsBox('');
  streetsBox(`<p></p><div class="prog"><div></div></div><div class="row"><button data-streets="stop">Parar</button></div>`);
  const p = $('#streets p'), bar = $('#streets .prog div');
  try {
    await rebuildStreets(months, m => {
      text(p, (m.stage === 'download' ? 'Descargando las calles' : 'Colocando tus recorridos') + (m.of > 1 ? `. Mes ${m.month} de ${m.of}` : ''));
      bar.style.transform = `scaleX(${(m.month - 1 + (m.stage === 'download' ? 0.8 * m.pct : 0.8 + 0.2 * m.pct)) / m.of})`;
    });
    if (load === S.load) { streetsBox(''); await swap(map); }
  } catch {
    if (load !== S.load) return;
    await swap(map); // lo que diera tiempo
    streetsBox(`<p>No se han podido descargar las calles. El servidor de OpenStreetMap puede estar ocupado: lo ya descargado se queda guardado.</p><div class="row"><button data-streets="retry" class="pri">Reintentar</button><button data-streets="off">Dejarlo</button></div>`);
  }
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

export async function switchStreets(map: MLMap, on: boolean) {
  setStreets(on); streetsBox('');
  if (!S.segs.length) return;
  await swap(map); if (on) await resume(map);
}
async function askStreets(map: MLMap) {
  if (streetsOn() || asked()) return switchStreets(map, !streetsOn());
  streetsBox(`<b>Tus recorridos, por las calles</b><p>En vez de líneas rectas. Para eso se piden a los servidores de OpenStreetMap las calles de las zonas por las que pasaste: verán los recuadros del mapa, de unos 2 km, pero no tus recorridos ni las fechas.</p><p>Se hará con cada periodo que abras. Si es largo, se preguntará antes.</p><div class="row"><button class="pri" data-streets="on">Descargar calles</button><button data-streets="no">Ahora no</button></div>`);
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
  pause(); S.load++; stopStreets(); streetsBox('');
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
const ZOOM = { walk: 15, car: 11.5, train: 9.5, flight: 5.5, other: 12 } as const;
/** Un vuelo se mira desde donde quepa entero: cuanto más largo, más arriba */
function zoomOf(s: Segment) {
  if (s.mode !== 'flight') return ZOOM[s.mode];
  const [a, b] = s.coords[0], [c, d] = s.coords.at(-1)!, deg = Math.max(0.5, Math.hypot((c - a) * Math.cos((b + d) / 2 * Math.PI / 180), d - b));
  return Math.max(2.2, Math.min(7, Math.log2(360 / deg)));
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

const CLOCK = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }); // crearlo en cada fotograma sale caro
const text = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };

/** Se llama en cada fotograma: solo toca lo que ha cambiado */
function ui() {
  const b = $('#pl-play'), playing = String(!!S.raf);
  if (b.dataset.playing !== playing) { b.dataset.playing = playing; b.innerHTML = S.raf ? ICONS.pause : ICONS.play; b.setAttribute('aria-label', S.raf ? 'Pausar' : 'Reproducir'); }
  const seek = $<HTMLInputElement>('#pl-seek'), at = String(S.T ? Math.round(S.pb / S.T * 1000) : 0), mode = $('#pl-mode'), tint = S.mode && S.day !== 'home' && S.day !== 'daily' ? `tx-${S.mode}` : '';
  if (seek.value !== at) seek.value = at;
  text($('#pl-date'), S.cur != null ? CLOCK.format(S.cur * 60000) : S.label);
  text(mode, S.cur == null ? '' : S.day === 'home' ? 'En casa' : S.day === 'daily' ? 'Día a día' : S.mode ? MODES[S.mode] : 'Parada');
  if (mode.className !== tint) mode.className = tint;
}

/** La cinta se pinta una vez por periodo (y al cambiar de tema o de tamaño), nunca por fotograma */
function drawRibbon() {
  const c = $<HTMLCanvasElement>('#pl-ribbon'), w = c.clientWidth, h = c.clientHeight, dpr = devicePixelRatio || 1;
  if (!w || !S.T) return;
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d')!, css = getComputedStyle(document.body), k = c.width / S.T;
  S.segs.forEach((s, i) => {
    g.fillStyle = css.getPropertyValue(`--tr-${s.mode}`);
    // W tiene dos filas por tramo: su inicio y su fin en tiempo de reproducción
    const a = S.W[2 * i][1] * k, b = S.W[2 * i + 1][1] * k, full = s.mode === 'other' ? 0.35 : 1;
    g.fillRect(a, c.height * (1 - full), Math.max(1, b - a), c.height * full);
  });
}

/** Qué periodo se está viendo y su resumen, para el panel */
export const shownPeriod = () => ({ key: S.key, summary: S.segs.length ? { label: S.label, ...summarize(S.raw) } : null });

export function togglePlay() { if (S.segs.length) $('#pl-play').click(); }

export function initPlayer(map: MLMap) {
  new ResizeObserver(drawRibbon).observe($('#pl-ribbon'));
  $('#pl-play').onclick = () => {
    if (!S.segs.length) return;
    if (S.raf) { pause(); ui(); return; }
    if (S.pb >= S.T) S.pb = 0;
    S.last = performance.now(); S.raf = requestAnimationFrame(t => frame(map, t));
    ui();
  };
  $('#pl-seek').oninput = e => { S.pb = +(e.target as HTMLInputElement).value / 1000 * S.T; draw(map, 0.4); };
  const speed = $<HTMLSelectElement>('#pl-speed'), saved = localStorage.getItem(SPEED_KEY);
  if ([...speed.options].some(o => o.value === saved)) speed.value = saved!;
  setSpeed(speed.value);
  speed.onchange = () => { setSpeed(speed.value); localStorage.setItem(SPEED_KEY, speed.value); };
  $('#pl-follow').onclick = e => { S.follow = !S.follow; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(S.follow)); };
  $('#pl-streets').onclick = () => void askStreets(map);
  $('#pl-streets').setAttribute('aria-pressed', String(streetsOn()));
  $('#streets').onclick = e => {
    const to = (e.target as Element).closest<HTMLElement>('[data-streets]')?.dataset.streets; if (!to) return;
    if (to === 'no') return streetsBox('');
    if (to === 'on') { setStreets(true); streetsBox(''); return void resume(map); }
    if (to === 'off' || to === 'stop') { setStreets(false); streetsBox(''); void swap(map); return; }
    void rebuild(map); streetsBox(' ');
  };
  $('#pl-close').onclick = () => closePlayer(map);
}
