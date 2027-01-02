import { inMemory } from '../store/db';
import { prefs } from './prefs';

/**
 * Contador de uso, para saber si la app le sirve a alguien. Solo envía uno de estos nombres, sin nada más: ni lugares, ni
 * fechas, ni archivos, ni identificadores, ni de dónde se viene. Sin cookies. Cómo y por qué, en docs/ARQUITECTURA.md.
 */
export type Use = 'open' | 'demo' | 'import' | 'play' | 'recap';

// solo la pone pages.yml al publicar la web: ni en desarrollo, ni en la app de escritorio, ni en las copias del repo
const URL = import.meta.env.VITE_USAGE_URL as string | undefined;
export const counts = !!URL && !('__TAURI_INTERNALS__' in window);

const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
/** Mientras no se elija en Ajustes, manda lo que pida el navegador */
export const counting = () => counts && (prefs.count ?? !(nav.globalPrivacyControl || nav.doNotTrack === '1'));

const sent = new Set<Use>();
/** Cada cosa, una vez por visita. Lo que se hace dentro del ejemplo no cuenta como propio */
export function count(use: Use) {
  if (!counting() || sent.has(use) || (inMemory() && use !== 'demo')) return;
  sent.add(use);
  fetch(`${URL}?p=${use}&e=true&rnd=${Date.now()}`, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', keepalive: true }).catch(() => {}); // sin red o bloqueado: da igual
}
