import { kmApart } from '../lib/geo';
import { reducedMotion } from '../ui/prefs';
import { AIRPORT_KM, cityAt, loadPlaces, type Place, type Row } from '../trips/places';
import { LOCALE, T } from '../ui/i18n';
import { countryName } from '../ui/text';
import type { Pace } from './pace';
import type { Segment } from './segments';

/**
 * El rótulo de los viajes en Cronos: en qué ciudad estás (o de dónde a dónde vas) y qué día del viaje es.
 * Se llama en cada fotograma, pero solo hace algo al cambiar de tramo o de día.
 */
const FAR = 60; // km: a partir de aquí un tramo es un trayecto entre dos sitios
const S = { segs: [] as Segment[], pace: [] as Pace[], rows: null as Row[] | null, days: new Map<number, [n: number, of: number]>(), air: [] as [number, number][], names: new Map<number, [from: string, to: string, country: string]>(), title: '', sub: '', at: null as [number, number] | null };
const DATE = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
/** Día del calendario en la hora del equipo, la misma que enseña el reproductor */
const dayOf = (t: number) => Math.floor((t - new Date(t * 60000).getTimezoneOffset()) / 1440);
const box = () => document.getElementById('caption')!;

export function startCaptions(segs: Segment[], pace: Pace[]) {
  clearCaption();
  Object.assign(S, { segs, pace, days: tripDays(segs, pace), air: segs.flatMap(s => s.mode === 'flight' ? [s.coords[0], s.coords.at(-1)!] : []) });
  if (pace.includes('trip')) loadPlaces().then(r => { S.rows = r; if (S.at) setCaption(...S.at); }, () => {}); // sin la lista no hay rótulo, y no pasa nada
}
export function clearCaption() { S.segs = []; S.at = null; S.names.clear(); S.title = S.sub = ''; box().hidden = true; }

/** Qué día de viaje es cada uno. Un día sin moverse no lo corta */
export function tripDays(segs: Segment[], pace: Pace[]) {
  const D = [...new Set(segs.flatMap((s, i) => pace[i] === 'trip' ? [dayOf(s.t0)] : []))], other = new Set(segs.flatMap((s, i) => pace[i] === 'trip' ? [] : [dayOf(s.t0)]));
  const out = new Map<number, [number, number]>();
  for (let i = 0, j; i < D.length; i = j) {
    for (j = i + 1; j < D.length && D[j] - D[j - 1] <= 3; j++) { let home = false; for (let d = D[j - 1] + 1; d < D[j]; d++) home ||= other.has(d); if (home) break; }
    for (let d = D[i]; d <= D[j - 1]; d++) out.set(d, [d - D[i] + 1, D[j - 1] - D[i] + 1]);
  }
  return out;
}

function nameOf(i: number) {
  if (!S.names.has(i)) {
    const s = S.segs[i], a = s.coords[0], b = s.coords.at(-1)!, at = (p: [number, number]) => cityAt(S.rows!, p[1], p[0], S.air.some(a => kmApart(...a, ...p) < 4) ? AIRPORT_KM : undefined); // en un aeropuerto, su ciudad
    const far = kmApart(...a, ...b) > FAR, to = at(b), from: Place | undefined = far ? at(a) : undefined;
    S.names.set(i, [from && from.name !== to?.name ? from.name : '', to?.name ?? '', to ? countryName(to.cc) : '']);
  }
  return S.names.get(i)!;
}

/** `i`: el tramo en curso; `t`: el instante, en minutos UTC */
export function setCaption(i: number, t: number) {
  S.at = [i, t];
  const el = box(), n = S.days.get(dayOf(t));
  if (!S.rows || S.pace[i] !== 'trip' || !n) { if (!el.hidden) el.hidden = true; S.title = S.sub = ''; return; }
  // en una parada larga manda el sitio al que se llegó
  const [from, to, land] = nameOf(i), going = from && t <= S.segs[i].t1, title = going ? `${from} → ${to}` : to, country = going ? '' : land;
  const sub = [country, DATE.format(t * 60000), n[1] > 1 && T.cronos.dayOf(...n)].filter(Boolean).join(' · ');
  if (title === S.title && sub === S.sub) return;
  const moved = title !== S.title; S.title = title; S.sub = sub;
  el.hidden = false; el.firstElementChild!.textContent = title; el.lastElementChild!.textContent = sub;
  if (moved && !reducedMotion()) el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
