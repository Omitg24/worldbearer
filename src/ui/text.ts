export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Redondeado y con punto de millares también en los de cuatro cifras, que el español de los navegadores se lo salta */
export const num = (n: number) => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' } as object);
export const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
export const MES = ['', 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const names = new Intl.DisplayNames('es', { type: 'region' });
export const countryName = (cc: string) => { try { return names.of(cc.toUpperCase()) ?? cc; } catch { return cc; } };
