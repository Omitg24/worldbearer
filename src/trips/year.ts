import { segments } from '../timeline/data';
import { summarize } from '../timeline/segments';
import { streetsOn } from '../timeline/streets';
import type { Mode } from '../timeline/types';
import { kmBetween } from './detect';
import { homeAt, homePoint, type Home } from './homes';
import type { Trip } from './model';

/** Las cuentas de un año y las de todos juntos. Cómo se enseñan: panels/year.ts y panels/year-image.ts */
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

/** Lo principal: cantidad y su nombre, en singular y plural */
export const facts = (s: YearStats) => ([[s.trips, 'viaje', 'viajes'], [s.countries.length, 'país', 'países'], [s.places.length, 'lugar', 'lugares'], [s.days, 'día fuera', 'días fuera']] as [number, string, string][]).filter(([n]) => n);

/** Todos los años juntos */
export function lifeStats(L: Trip[]) {
  const places = new Set(L.flatMap(t => t.away).filter(e => e.k !== 'country').map(e => `${e.cc}|${e.name}`)), count = new Map<string, number>(), by = new Map<number, number>();
  for (const t of L) { by.set(t.y, (by.get(t.y) ?? 0) + 1); for (const c of t.countries) count.set(c, (count.get(c) ?? 0) + 1); }
  const top = [...count].sort((a, b) => b[1] - a[1]), busy = [...by].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  return { trips: L.length, days: L.reduce((n, t) => n + t.days, 0), countries: count.size, places: places.size, top: top[0], busy };
}
