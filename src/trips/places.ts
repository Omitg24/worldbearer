import { LANG, T, type Lang } from '../ui/i18n';
import { countryName } from '../ui/text';
import { PROVINCES } from './provinces';

/**
 * Buscador de lugares sin conexión: unas 65.000 localidades de GeoNames (public/ciudades.tsv, ver CREDITOS.md), más
 * países y provincias. Se carga la primera vez que se abre el formulario; lo que buscas no sale de tu equipo.
 */
export interface Place { k: 'city' | 'region' | 'country'; name: string; cc: string; lat?: number; lng?: number; prov?: string; hint: string }

export interface Row { place: Place; keys: string; alt?: string }
/** Sin tildes ni mayúsculas */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Una línea: nombre, país, lat, lng, provincia INE, otros nombres y, si es distinto, el español. Vienen ordenadas de más a menos habitantes. En los demás idiomas se usa el primero, y el español también vale para buscar. */
export function parsePlaces(tsv: string, lang: Lang = LANG): Row[] {
  const cities: Row[] = [], cc = new Set<string>();
  for (const l of tsv.split('\n')) {
    const [own, c, lat, lng, prov, others, es] = l.split('\t'); if (!c) continue;
    const spanish = lang === 'es' && es, name = spanish || own, alt = spanish ? [own, others].filter(Boolean).join(',') : [others, es].filter(Boolean).join(',');
    cc.add(c);
    const hint = c === 'ES' ? PROVINCES[+prov - 1]?.name ?? countryName(c) : countryName(c);
    cities.push({ place: { k: 'city', name, cc: c, lat: +lat, lng: +lng, ...(prov && { prov }), hint }, keys: '|' + norm(name + (alt ? '|' + alt.replaceAll(',', '|') : '')) + '|', ...(alt && { alt }) });
  }
  const wide: Row[] = [
    ...[...cc].map(c => ({ place: { k: 'country' as const, name: countryName(c), cc: c, hint: T.find.country }, keys: '|' + norm(countryName(c)) + '|' })),
    ...PROVINCES.map(p => ({ place: { k: 'region' as const, name: p.name, cc: 'ES', prov: p.code, lat: p.lat, lng: p.lng, hint: T.find.region }, keys: '|' + norm(p.name) + '|' })),
  ];
  return [...wide, ...cities];
}

/** Si se ha buscado por otro de sus nombres ("Florencia"), se ofrece con ese y no con el de GeoNames ("Florence") */
function called(r: Row, k: string): Place {
  if (norm(r.place.name).startsWith(k)) return r.place;
  const as = r.alt?.split(',').filter(a => norm(a).startsWith(k)).sort((a, b) => a.length - b.length)[0];
  return as ? { ...r.place, name: as } : r.place;
}

/** Primero lo que se llama exactamente así, luego lo que empieza así y por último lo que lo lleva dentro */
export function searchPlaces(rows: Row[], q: string, max = 7): Place[] {
  const k = norm(q).replaceAll('|', ''); if (k.length < 2) return [];
  const out: Place[][] = [[], [], []], tests = [`|${k}|`, `|${k}`, ` ${k}`];
  for (const r of rows) {
    const i = tests.findIndex(t => r.keys.includes(t));
    if (i >= 0 && out[i].length < max) out[i].push(called(r, k));
    if (out[0].length === max) break;
  }
  return out.flat().slice(0, max);
}

/** La localidad más cercana a un punto, para ponerle nombre a lo que se marca en el mapa */
export function nearestPlace(rows: Row[], lat: number, lng: number): Place | undefined {
  let best: Place | undefined, bd = Infinity;
  const kx = Math.cos(lat * Math.PI / 180);
  for (const { place: p } of rows) {
    if (p.k !== 'city') continue;
    const d = (p.lat! - lat) ** 2 + (((p.lng! - lng + 540) % 360 - 180) * kx) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** Con un aeropuerto se mira más lejos: se vuela a París, no a Roissy */
export const AIRPORT_KM = 45;

/**
 * La ciudad en la que se diría que estás: la más poblada a menos de `km` y, si no hay ninguna, la más cercana.
 * Así un hotel de las afueras sale con el nombre de la ciudad y no con el del barrio.
 */
export function cityAt(rows: Row[], lat: number, lng: number, km = 8): Place | undefined {
  const kx = Math.cos(lat * Math.PI / 180), near = (km / 111.2) ** 2; // vienen ordenadas por habitantes: vale la primera
  return rows.find(({ place: p }) => p.k === 'city' && Math.abs(p.lat! - lat) < km / 111 && (p.lat! - lat) ** 2 + (((p.lng! - lng + 540) % 360 - 180) * kx) ** 2 < near)?.place ?? nearestPlace(rows, lat, lng);
}

let rows: Promise<Row[]> | null = null;
/** En un worker hay que darle la dirección: allí las relativas no parten de la página */
export const loadPlaces = (url = import.meta.env.BASE_URL + 'ciudades.tsv', lang: Lang = LANG) => rows ??= fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then(tsv => parsePlaces(tsv, lang))
  .catch(e => { rows = null; throw e; }); // la próxima vez se vuelve a intentar
