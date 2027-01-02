import { DEFAULT_THEME, THEMES, type Theme, type ThemeId } from '../map/themes';

/** Ajustes de quien usa la app. Se guardan en localStorage y se aplican al arrancar y al cambiarlos */
const KEY = 'worldbearer-prefs';
export const TEXT_SIZES = [1, 1.15, 1.3];
export interface Prefs {
  theme: ThemeId; rotate: boolean; visited: boolean;
  text: number;                         // escala de la interfaz y de los nombres del mapa
  calm?: boolean; contrast?: boolean;   // sin definir: lo que diga el sistema
  count?: boolean;                      // contador de uso de la web (usage.ts); sin definir: lo que pida el navegador
  safe: boolean;                        // colores de transporte que se distinguen con daltonismo
}

function load(): Prefs {
  let p: any = null;
  try { p = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ajustes dañados: se usan los de fábrica */ }
  const maybe = (v: unknown) => typeof v === 'boolean' ? v : undefined;
  return {
    theme: Object.hasOwn(THEMES, p?.theme) ? p.theme : DEFAULT_THEME,
    rotate: p?.rotate !== false, visited: p?.visited !== false,
    text: TEXT_SIZES.includes(p?.text) ? p.text : 1,
    calm: maybe(p?.calm), contrast: maybe(p?.contrast), count: maybe(p?.count), safe: p?.safe === true,
  };
}
export const prefs = load();
export const savePrefs = () => localStorage.setItem(KEY, JSON.stringify(prefs));

const calmer = matchMedia('(prefers-reduced-motion: reduce)'), stronger = matchMedia('(prefers-contrast: more)');
export const reducedMotion = () => prefs.calm ?? calmer.matches;
export const highContrast = () => prefs.contrast ?? stronger.matches;

/** Lo que se arregla solo con CSS. El mapa va aparte: hay que rehacer su estilo (`restyle` en app/look.ts) */
export function applyPrefs() {
  const root = document.documentElement;
  root.style.setProperty('--ts', String(prefs.text));
  root.classList.toggle('calm', reducedMotion());
  document.body.classList.toggle('contrast', highContrast());
  document.body.classList.toggle('safe', prefs.safe);
}
/** Avisa si cambia lo que pide el sistema */
export function onSystemChange(f: () => void) { for (const m of [calmer, stronger]) m.addEventListener('change', f); }

/** Paleta de Okabe e Ito, pensada para los distintos tipos de daltonismo. A juego con `.safe` en styles.css */
const SAFE = { walk: '#f0e442', car: '#d55e00', train: '#56b4e9', flight: '#cc79a7', other: '#e5e5e5' };
/** Sobre un tema claro, el amarillo y el gris de la paleta no se ven */
const SAFE_LIGHT = { ...SAFE, walk: '#000000', train: '#0072b2', other: '#5a5a5a' };
/** El tema con los ajustes de accesibilidad puestos */
export function themed(id: ThemeId = prefs.theme): Theme {
  const t = THEMES[id];
  return { ...t, text: prefs.text,
    map: highContrast() ? { ...t.map, label: '#ffffff', labelHalo: 'rgba(0,0,0,.95)' } : t.map,
    trace: prefs.safe ? { ...t.trace, ...(t.light ? SAFE_LIGHT : SAFE) } : t.trace };
}
