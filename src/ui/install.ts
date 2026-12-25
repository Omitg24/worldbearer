/**
 * Instalar la app desde el navegador (manifest.webmanifest y sw.js, que genera vite.config.ts), sin tienda ni
 * instalador. El programa de escritorio (Tauri) es la misma app en su propia ventana: allí no hay nada que instalar.
 */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let ask: InstallEvent | null = null;
const desktop = '__TAURI_INTERNALS__' in window;
const installed = () => desktop || matchMedia('(display-mode: standalone)').matches;
const RELEASES = 'https://github.com/Omitg24/worldbearer/releases/latest';

export function initInstall(changed: () => void) {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e as InstallEvent; changed(); });
  window.addEventListener('appinstalled', () => { ask = null; changed(); });
  // solo en la versión publicada: en desarrollo, guardar archivos estorba
  if (import.meta.env.PROD && !desktop) navigator.serviceWorker?.register(import.meta.env.BASE_URL + 'sw.js').catch(err => console.warn('Sin modo sin conexión', err));
}
export async function install() { const e = ask; ask = null; await e?.prompt(); return (await e?.userChoice)?.outcome === 'accepted'; }

export const installHtml = () => installed() ? '' : `<h3>Aplicación</h3>
  ${ask ? '<button class="wide pri" id="b-install">Instalar en este equipo</button><p class="gap">Se abre en su propia ventana y arranca también sin conexión.</p>'
    : '<p>Para tenerla como una app: en Chrome o Edge, menú del navegador e «Instalar»; en Safari, «Añadir al Dock» o «Añadir a pantalla de inicio».</p>'}
  <p class="gap">También hay <a href="${RELEASES}" target="_blank" rel="noopener noreferrer">programa para Windows, macOS y Linux</a>.</p>`;
