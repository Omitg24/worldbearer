import maplibregl, { type Map as MLMap } from 'maplibre-gl';
import { descendTo } from './camera';

/**
 * "¿Dónde estoy?": pide permiso, pone una señal en tu sitio y lleva la cámara hasta allí. La posición la da el
 * navegador o el sistema; aquí no se guarda ni se manda a ningún sitio.
 */
let marker: maplibregl.Marker | null = null, turn = 0;

const WHY: Record<number, string> = {
  1: 'No tengo permiso para ver tu ubicación. Puedes darlo en los ajustes del navegador o del sistema',
  2: 'No se ha podido saber dónde estás. Comprueba que la ubicación está activada',
  3: 'Tu ubicación está tardando demasiado. Prueba otra vez',
};

/** Devuelve el mensaje de error, o nada si ha ido bien */
export async function locate(map: MLMap): Promise<string | undefined> {
  if (!navigator.geolocation) return 'Este equipo no permite saber la ubicación';
  const mine = ++turn;
  let c: GeolocationCoordinates;
  try {
    c = (await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }))).coords;
  } catch (e) { return WHY[(e as GeolocationPositionError).code] ?? WHY[2]; }
  if (mine !== turn) return; // mientras se averiguaba, se ha quitado
  const at: [number, number] = [c.longitude, c.latitude];
  marker?.remove();
  const el = document.createElement('div'); el.className = 'me'; el.title = 'Estás aquí';
  marker = new maplibregl.Marker({ element: el, opacityWhenCovered: '0' }).setLngLat(at).addTo(map);
  // sin GPS la posición puede fallar por kilómetros: cuanto menos segura, desde más arriba
  descendTo(map, at, c.accuracy > 20_000 ? 8 : c.accuracy > 2_000 ? 11 : 14);
}
/** Quita la señal, y la que esté en camino */
export function forgetMe() { turn++; marker?.remove(); marker = null; }
export const located = () => !!marker;
