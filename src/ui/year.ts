import { THEMES, type ThemeId } from '../map/themes';
import { segments } from '../timeline/data';
import { summarize } from '../timeline/segments';
import { streetsOn } from '../timeline/streets';
import { MODES, type Mode } from '../timeline/types';
import { kmBetween } from '../trips/detect';
import { homeAt, homePoint, type Home } from '../trips/homes';
import type { Trip } from '../trips/model';
import { loadWorld } from '../trips/visited';
import { countryName, esc, num, plural } from './text';

/** El resumen de un año: las cuentas, el panel y una imagen para compartir. Todo se calcula y se dibuja en el equipo. */
export interface YearStats {
  y: number; trips: number; days: number; countries: string[]; fresh: string[]; places: { name: string; lat?: number; lng?: number }[];
  far?: { name: string; km: number }; km?: Record<Mode, number>; total: number; out: number;
}

export function yearStats(y: number, all: Trip[], homes: Home[]): YearStats {
  const L = all.filter(t => t.y === y), before = new Set(all.filter(t => t.y < y).flatMap(t => t.countries));
  const countries = [...new Set(L.flatMap(t => t.countries))], places = new Map<string, { name: string; lat?: number; lng?: number }>();
  let far: YearStats['far'];
  for (const t of L) for (const e of t.away) {
    if (e.k !== 'country') places.set(`${e.cc}|${e.name}`, { name: e.name, lat: e.lat, lng: e.lng });
    const h = homeAt(homes, y, e.m ?? 6), p = h && h.lvl !== 'country' ? homePoint(h) : undefined;
    if (p && e.lat != null && e.lng != null) { const km = kmBetween(p, { lat: e.lat, lng: e.lng }); if (km > (far?.km ?? 0)) far = { name: e.name, km }; }
  }
  // «por primera vez» solo tiene sentido si hay años anteriores con los que comparar; donde has vivido no es nuevo
  const lived = new Set(homes.map(h => h.cc)), fresh = before.size ? countries.filter(c => !before.has(c) && !lived.has(c)) : [];
  return { y, trips: L.length, days: L.reduce((n, t) => n + t.days, 0), countries, fresh, places: [...places.values()], far, total: 0, out: 0 };
}

/** Añade los kilómetros de la cronología de ese año, si hay */
export async function withKm(s: YearStats): Promise<YearStats> {
  const { segs } = await segments(Date.UTC(s.y, 0, 1) / 6e4, Date.UTC(s.y + 1, 0, 1) / 6e4 - 1, streetsOn());
  if (!segs.length) return s;
  const { km, days } = summarize(segs);
  return { ...s, km, out: days, total: Object.values(km).reduce((a, b) => a + b, 0) };
}

const list = new Intl.ListFormat('es', { type: 'conjunction' });
const facts = (s: YearStats) => ([[s.trips, 'viaje', 'viajes'], [s.countries.length, 'país', 'países'], [s.places.length, 'lugar', 'lugares'], [s.days, 'día fuera', 'días fuera']] as [number, string, string][]).filter(([n]) => n);

/** Todos los años juntos */
export function lifeStats(L: Trip[]) {
  const places = new Set(L.flatMap(t => t.away).filter(e => e.k !== 'country').map(e => `${e.cc}|${e.name}`)), count = new Map<string, number>(), by = new Map<number, number>();
  for (const t of L) { by.set(t.y, (by.get(t.y) ?? 0) + 1); for (const c of t.countries) count.set(c, (count.get(c) ?? 0) + 1); }
  const top = [...count].sort((a, b) => b[1] - a[1]), busy = [...by].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  return { trips: L.length, days: L.reduce((n, t) => n + t.days, 0), countries: count.size, places: places.size, top: top[0], busy };
}
function lifeHtml(L: Trip[]) {
  if (!L.length) return '';
  const s = lifeStats(L), rows: [string, string][] = [['Viajes', num(s.trips)], ['Países', num(s.countries)], ['Lugares', num(s.places)]];
  if (s.days) rows.push(['Días fuera', num(s.days)]);
  if (s.top?.[1] > 1) rows.push(['Tu país más repetido', `${countryName(s.top[0])}, ${s.top[1]} viajes`]);
  if (s.busy?.[1] > 1) rows.push(['Tu año más viajero', `${s.busy[0]}, ${s.busy[1]} viajes`]);
  return `<h3>En total</h3><dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}

export function yearPanel(s: YearStats, years: number[], canShare: boolean, all: Trip[]) {
  if (!years.length) return `<p>Aquí verás cada año de un vistazo: viajes, países, kilómetros y una imagen para compartir.</p><button class="wide pri" data-new="trip">Añadir viaje</button><button class="wide" data-open="import">Importar mis datos</button>`;
  const i = years.indexOf(s.y), go = (y: number | undefined, sign: string, label: string) => `<button class="icon" ${y ? `data-recap="${y}"` : 'disabled'} aria-label="${label}">${sign}</button>`;
  const rows = [
    s.fresh.length && ['Por primera vez', list.format(s.fresh.map(countryName))],
    s.far && ['Lo más lejos de casa', `${s.far.name}, a ${num(s.far.km)} km`],
    s.km && ['En movimiento', `${num(s.total)} km en ${plural(s.out, 'día', 'días')}`],
    ...s.km ? (Object.entries(MODES) as [Mode, string][]).filter(([m]) => m !== 'other' && s.km![m] >= 1).map(([m, n]) => [n, `${num(s.km![m])} km`]) : [],
  ].filter(x => !!x) as [string, string][];
  return `<div class="years">${go(years[i + 1], '‹', 'Año anterior')}<b>${s.y}</b>${go(years[i - 1], '›', 'Año siguiente')}</div>
    <canvas id="recap" width="1080" height="1350" role="img" aria-label="Resumen de ${s.y}: ${esc(facts(s).map(([n, a, b]) => plural(n, a, b)).join(', '))}"></canvas>
    <div class="row"><button class="pri" id="b-recap-save">Guardar imagen</button>${canShare ? '<button id="b-recap-share">Compartir</button>' : ''}</div>
    ${rows.length ? `<dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
    <p class="gap">La imagen lleva los sitios a los que viajaste, pero no dónde vives ni tus recorridos.</p>${lifeHtml(all)}`;
}

/** Una sola vez, no por fotograma: por eso vale un lienzo 2D */
export async function drawYear(c: HTMLCanvasElement, s: YearStats, theme: ThemeId) {
  const [W] = await Promise.all([loadWorld(), Promise.all(['500 100px "Cinzel Variable"', '400 30px "Exo 2 Variable"', '650 30px "Exo 2 Variable"'].map(f => document.fonts.load(f)))]);
  const t = THEMES[theme], g = c.getContext('2d')!, w = c.width, css = getComputedStyle(document.body), v = (n: string) => css.getPropertyValue(n).trim();
  const [bg, fg, dim, hot] = ['--bg', '--fg', '--dim', '--hot'].map(v), title = '"Cinzel Variable",serif', body = '"Exo 2 Variable",sans-serif';
  const X = w / 2, Y = 560, R = 370, rad = Math.PI / 180;
  g.fillStyle = bg; g.fillRect(0, 0, w, c.height);
  const halo = g.createRadialGradient(X, Y, R * 0.96, X, Y, R * 1.5);
  halo.addColorStop(0, hot); halo.addColorStop(0.05, `color-mix(in srgb, ${hot} 35%, transparent)`); halo.addColorStop(1, 'transparent');
  g.globalAlpha = 0.6; g.fillStyle = halo; g.fillRect(0, 0, w, c.height); g.globalAlpha = 1;

  // el globo se gira hacia donde está el centro de lo visitado
  const at = s.places.filter(p => p.lat != null && p.lng != null) as { lat: number; lng: number }[], m = [0, 0, 0];
  for (const p of at) { m[0] += Math.cos(p.lat * rad) * Math.cos(p.lng * rad); m[1] += Math.cos(p.lat * rad) * Math.sin(p.lng * rad); m[2] += Math.sin(p.lat * rad); }
  const lng0 = at.length ? Math.atan2(m[1], m[0]) : 0, lat0 = at.length ? Math.max(-0.9, Math.min(0.9, Math.atan2(m[2], Math.hypot(m[0], m[1])))) : 0.4;
  const [S0, C0] = [Math.sin(lat0), Math.cos(lat0)];
  /** Proyección ortográfica, en radios: z < 0 es la cara de atrás */
  const project = (lng: number, lat: number) => {
    const a = lng * rad - lng0, b = lat * rad;
    return [Math.cos(b) * Math.sin(a), C0 * Math.sin(b) - S0 * Math.cos(b) * Math.cos(a), S0 * Math.sin(b) + C0 * Math.cos(b) * Math.cos(a)];
  };
  /** Un contorno cortado por el horizonte: donde se esconde, se sigue el borde del disco hasta donde vuelve a salir */
  const trace = (ring: number[][]) => {
    const L = ring.slice(1).map(p => project(p[0], p[1])), from = L.findIndex((p, i) => p[2] >= 0 && L.at(i - 1)![2] < 0);
    if (from < 0 && L[0][2] < 0) return;
    let left: number | null = null;
    const edge = (p: number[], q: number[]) => { const k = p[2] / (p[2] - q[2]); return Math.atan2(p[1] + (q[1] - p[1]) * k, p[0] + (q[0] - p[0]) * k); };
    const start = Math.max(0, from);
    for (let i = 0; i <= L.length; i++) {
      const p = L.at((start + i - 1) % L.length)!, q = L[(start + i) % L.length];
      if (p[2] >= 0 && q[2] < 0) left = edge(p, q);
      if (p[2] < 0 && q[2] >= 0 && left != null) { const d = ((edge(p, q) - left) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; g.arc(X, Y, R, -left, -left - d, d > 0); left = null; }
      if (q[2] >= 0 && i < L.length) { if (i) g.lineTo(X + q[0] * R, Y - q[1] * R); else g.moveTo(X + q[0] * R, Y - q[1] * R); }
    }
    g.closePath();
  };
  g.save(); g.beginPath(); g.arc(X, Y, R, 0, 7); g.fillStyle = t.map.water; g.fill(); g.clip();
  const been = new Set(s.countries), shape = (f: (typeof W)['features'][number]) => {
    g.beginPath();
    for (const poly of f.geometry.coordinates) poly.forEach(trace);
  };
  g.lineWidth = 1.2; g.strokeStyle = t.map.border;
  for (const on of [false, true]) for (const f of W.features) if (!f.properties.prov && been.has(f.properties.id) === on) {
    shape(f); g.fillStyle = on ? t.place : t.map.land; g.fill('evenodd'); g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1;
  }
  const light = g.createRadialGradient(X - R * 0.4, Y - R * 0.5, 0, X, Y, R * 1.05);
  light.addColorStop(0, 'rgba(255,255,255,.12)'); light.addColorStop(0.5, 'transparent'); light.addColorStop(1, 'rgba(0,0,0,.6)');
  g.fillStyle = light; g.fillRect(X - R, Y - R, 2 * R, 2 * R);
  for (const p of at) { const [x, y, z] = project(p.lng, p.lat); if (z < 0) continue; g.beginPath(); g.arc(X + x * R, Y - y * R, 7, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = bg; g.stroke(); }
  g.restore();

  g.textAlign = 'center'; g.fillStyle = hot; g.font = `500 130px ${title}`; g.fillText(String(s.y), X, 145);
  const F: [string, string][] = [...facts(s).map(([n, a, b]): [string, string] => [num(n), n === 1 ? a : b]), ...s.km ? [[num(s.total), 'km'] as [string, string]] : []];
  F.forEach(([n, label], i) => {
    const x = w * (i + 0.5) / F.length;
    g.fillStyle = fg; g.font = `650 ${F.length > 4 ? 58 : 70}px ${body}`; g.fillText(n, x, 1055); g.fillStyle = dim; g.font = `400 30px ${body}`; g.fillText(label, x, 1100);
  });
  // los países, en dos líneas como mucho
  g.font = `400 34px ${body}`; g.fillStyle = fg;
  const names = s.countries.map(countryName), lines = [''];
  names.forEach((n, i) => {
    const more = names.length - i, add = (lines.at(-1) ? ' · ' : '') + n;
    if (g.measureText(lines.at(-1) + add + (lines.length > 1 && more > 1 ? ` y ${more} más` : '')).width < w - 120) lines[lines.length - 1] += add;
    else if (lines.length < 2) lines.push(n);
    else if (lines.length === 2) { lines[1] += ` y ${more} más`; lines.push(''); }
  });
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, X, 1185 + i * 46));
  g.fillStyle = dim; g.font = `500 28px ${title}`; g.fillText('Worldbearer', X, 1312);
}

const file = (c: HTMLCanvasElement, y: number) => new Promise<File>((ok, ko) => c.toBlob(b => b ? ok(new File([b], `worldbearer-${y}.png`, { type: 'image/png' })) : ko(new Error('no se pudo crear la imagen')), 'image/png'));
export const recapFile = file;
export const canShare = () => { try { return !!navigator.canShare?.({ files: [new File([], 'a.png', { type: 'image/png' })] }); } catch { return false; } };
