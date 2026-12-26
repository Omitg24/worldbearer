import { LOCALE, T, type Messages } from './i18n';

export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Redondeado y con separador de millares también en los de cuatro cifras, que el español de los navegadores se lo salta */
export const num = (n: number) => Math.round(n).toLocaleString(LOCALE, { useGrouping: 'always' } as object);

export type Noun = keyof Messages['count'];
const rules = new Intl.PluralRules(LOCALE);
/** Cómo se llama lo que se cuenta, según cuántos hay; y con la cantidad delante */
export const noun = (n: number, what: Noun) => T.count[what][rules.select(n) === 'one' ? 0 : 1];
export const plural = (n: number, what: Noun) => `${num(n)} ${noun(n, what)}`;

const months = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(LOCALE, { ...o, timeZone: 'UTC' }); return ['', ...Array.from({ length: 12 }, (_, i) => f.format(Date.UTC(2024, i, 15)))]; };
/** De enero (1) a diciembre (12) */
export const MES = months({ month: 'long' });
export const MES_CORTO = months({ month: 'short' });
const MONTH_YEAR = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "marzo de 2024" */
export const monthYear = (y: number, m: number) => MONTH_YEAR.format(Date.UTC(y, m - 1, 15));

const and = new Intl.ListFormat(LOCALE, { type: 'conjunction' });
/** "Francia, Italia y Perú" */
export const listOf = (L: string[]) => and.format(L);

const names = new Intl.DisplayNames(LOCALE, { type: 'region' });
const known = new Map<string, string>();
/** Se recuerdan: el buscador los pide una vez por cada localidad, y al navegador le cuesta */
export function countryName(cc: string) {
  let name = known.get(cc);
  if (name === undefined) { try { name = names.of(cc.toUpperCase()) ?? cc; } catch { name = cc; } known.set(cc, name); }
  return name;
}
