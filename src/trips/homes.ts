import type { Point } from '../lib/geo';
import { T } from '../ui/i18n';
import { MES_CORTO } from '../ui/text';
import type { Entry, Stored } from './model';
import { province } from './provinces';

/** Dónde has vivido. Funciones puras: reciben las casas ya cargadas. */
export type Home = Stored;

const OPEN = 1e6; // sin fecha: desde siempre o hasta hoy
const start = (h: Entry) => h.from ? h.from * 12 + (h.fm ?? 1) : -OPEN;
const end = (h: Entry) => h.to ? h.to * 12 + (h.tm ?? 12) : OPEN;

/** De la más antigua a la actual */
export const sortHomes = (L: Home[]) => [...L].sort((a, b) => start(a) - start(b));

/** La casa que tocaba ese mes. En el mes de una mudanza valen las dos: cuenta la nueva. */
export function homeAt(homes: Home[], y: number, m: number): Home | undefined {
  const t = y * 12 + m;
  return sortHomes(homes).filter(h => start(h) <= t && t <= end(h)).at(-1);
}

/**
 * ¿Ese lugar era tu vida diaria? Solo si vivías justo ahí: la misma ciudad (aunque se apuntara con el nombre de otro idioma), o la misma provincia si lo apuntado es la
 * provincia entera. Una escapada dentro de tu región sigue siendo un viaje. Sin mes no se puede saber en el año de
 * una mudanza, así que se mira el año completo.
 */
export function isDailyLife(homes: Home[], e: Entry): boolean {
  if (e.k === 'home') return false;
  const same = (h?: Home) => !!h && h.cc === e.cc && (h.lvl === 'region' ? e.k === 'region' && h.prov === e.prov : h.lvl === 'country' ? e.k === 'country' : e.k === 'city' && (h.name === e.name || (h.lat != null && h.lat === e.lat && h.lng === e.lng)));
  return (e.m ? [e.m] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).every(m => same(homeAt(homes, e.y, m)));
}

/** Punto donde pintarla: la ciudad, o el centro de la provincia */
export function homePoint(h: Home): Point | undefined {
  return h.lat != null && h.lng != null ? { lat: h.lat, lng: h.lng } : h.cc === 'ES' ? province(h.prov) : undefined;
}

/** Dónde estaba tu casa en ese instante (minutos UTC). De un país entero no se sabe el punto */
export function homePointAt(homes: Home[], t: number): Point | undefined {
  const d = new Date(t * 60000), h = homeAt(homes, d.getUTCFullYear(), d.getUTCMonth() + 1);
  return h && h.lvl !== 'country' ? homePoint(h) : undefined;
}

const ym = (y: number, m?: number) => (m ? MES_CORTO[m] + ' ' : '') + y;
/** "sept 2020 a ago 2022", "hasta ago 2020", "desde ago 2022" */
export function homeWhen(h: Entry) {
  if (h.from && h.to) return T.common.range(ym(h.from, h.fm), ym(h.to, h.tm));
  return h.from ? T.homes.since(ym(h.from, h.fm)) : h.to ? T.homes.until(ym(h.to, h.tm)) : T.homes.always;
}
