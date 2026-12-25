import * as db from './db';

/**
 * Tus archivos, sin tener que elegirlos cada vez.
 *
 * Lo importado se queda en IndexedDB y sigue ahí al volver a abrir. Pero cada navegador (y la app de escritorio)
 * tiene la suya y empieza vacía: en desarrollo, si está vacía, se cargan solos los archivos de private/, que git
 * ignora y que solo sirve el servidor de tu propio equipo. En la versión compilada este código ni se incluye.
 */
const OFF = 'worldbearer-no-autoload';
/** Al borrar los datos a propósito no deben volver solos */
export const stopAutoload = () => localStorage.setItem(OFF, '1');

/** Pide al navegador que no borre los datos si se queda sin sitio en el disco */
export const keepData = () => navigator.storage?.persist?.().catch(() => false);

export async function privateFiles(): Promise<{ trips?: File; timeline?: File }> {
  if (!import.meta.env.DEV || localStorage.getItem(OFF)) return {};
  const grab = async (name: string) => {
    const r = await fetch('/private/' + encodeURIComponent(name)).catch(() => null);
    // sin el archivo, el servidor de desarrollo contesta con la página
    return r?.ok && r.headers.get('content-type')?.includes('json') ? new File([await r.blob()], name) : undefined;
  };
  const [trips, meta] = await Promise.all([db.all('trips'), db.get('meta', 'timeline')]);
  return { trips: trips.length ? undefined : await grab('atlas-viajes.json'), timeline: meta ? undefined : await grab('Cronología.json') };
}
