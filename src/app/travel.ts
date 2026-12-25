import type { Map as MLMap } from 'maplibre-gl';
import { flyToBounds } from '../map/camera';
import { hold } from '../map/spin';
import { closePlayer } from '../timeline/cronos';
import type { Trip } from '../trips/model';

/** Llevar la cámara a un sitio a petición de alguien: se cierra Cronos y el globo deja de girar */
export function visit(map: MLMap, bounds: [[number, number], [number, number]], zoom: number) { closePlayer(map); hold(); flyToBounds(map, bounds, zoom); }
export const goTo = (map: MLMap, { lat, lng }: { lat: number; lng: number }) => visit(map, [[lng, lat], [lng, lat]], 8);

/** Encuadra un viaje entero; false si no tiene ningún lugar con coordenadas */
export function goTrip(map: MLMap, t: Trip) {
  const at = t.away.filter(x => x.lat != null && x.lng != null);
  if (!at.length) return false;
  const xs = at.map(x => x.lng!), ys = at.map(x => x.lat!);
  visit(map, [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], 9);
  return true;
}
