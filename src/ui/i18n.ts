import es from './locales/es';

/**
 * Los idiomas. `T` son los textos del que está puesto: el español va siempre con la app y los demás se cargan si hacen falta.
 * Se elige al arrancar y cambiarlo recarga la página: así ningún sitio tiene que saber rehacerse en otro idioma.
 * Para añadir uno: su archivo en locales/ y una línea en LANGS y en MORE.
 */
export type Messages = typeof es;
export const LANGS = { es: 'Español', en: 'English', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português (Brasil)' };
export type Lang = keyof typeof LANGS;
const MORE: Record<Exclude<Lang, 'es'>, () => Promise<{ default: Messages }>> = {
  en: () => import('./locales/en'), fr: () => import('./locales/fr'), de: () => import('./locales/de'), it: () => import('./locales/it'), pt: () => import('./locales/pt'),
};
/** Con qué región se escriben fechas y números si el navegador no dice otra */
const REGION: Record<Lang, string> = { es: 'es-ES', en: 'en-GB', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', pt: 'pt-BR' };

const KEY = 'worldbearer-lang', page = typeof document !== 'undefined'; // en un worker no se enseña nada: da igual el idioma
const known = (l: string | null): l is Lang => !!l && Object.hasOwn(LANGS, l);

/** El elegido; la primera vez, el del navegador si lo hay. Quien ya usaba la app antes de haber idiomas sigue en español */
function pick(): Lang {
  if (!page) return 'es';
  const saved = localStorage.getItem(KEY); if (known(saved)) return saved;
  const lang = localStorage.getItem('worldbearer-prefs') ? 'es' : navigator.languages.map(l => l.slice(0, 2).toLowerCase()).find(known) ?? 'es';
  localStorage.setItem(KEY, lang);
  return lang;
}
export const LANG = pick();
export const LOCALE = (page && navigator.languages.find(l => l.toLowerCase().startsWith(LANG + '-'))) || REGION[LANG];
export const T: Messages = LANG === 'es' ? es : await MORE[LANG]().then(m => m.default, () => es);

const CHANGED = 'worldbearer-lang-changed';
export function setLang(l: Lang) { if (l === LANG) return; localStorage.setItem(KEY, l); sessionStorage.setItem(CHANGED, '1'); location.reload(); }
/** ¿Se acaba de recargar por cambiar de idioma? Solo lo dice una vez */
export function langChanged() { const was = sessionStorage.getItem(CHANGED) !== null; sessionStorage.removeItem(CHANGED); return was; }

export const errorText = (err: unknown) => { const m = (err as Error).message; return Object.hasOwn(T.errors, m) ? T.errors[m as keyof Messages['errors']] : m; };

/** Los textos de index.html: `data-t` el contenido, `data-tip` el rótulo (con su tecla, `data-key`) y `data-label` el nombre para lectores de pantalla */
export function translatePage() {
  document.documentElement.lang = LANG;
  const text = (k?: string) => T.page[k as keyof Messages['page']];
  for (const el of document.querySelectorAll<HTMLElement>('[data-t],[data-tip],[data-label]')) {
    const { t, tip, label, key } = el.dataset;
    if (t) el.textContent = text(t);
    if (tip) { el.title = text(tip) + (key ? ` (${key})` : ''); if (!t && !label) el.setAttribute('aria-label', text(tip)); }
    if (label) el.setAttribute(el instanceof HTMLOptGroupElement ? 'label' : 'aria-label', text(label));
  }
}
