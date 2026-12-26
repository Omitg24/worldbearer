import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { calmCamera, reframe, settleWhole } from '../map/camera';
import { addDecor } from '../map/decor';
import { framePadding, homeZoom, lockZoom } from '../map/framing';
import { throughGround } from '../map/ground';
import { retryTiles } from '../map/retry';
import { buildStyle } from '../map/style';
import { redrawPlayer } from '../timeline/cronos';
import { addTimelineLayers } from '../timeline/layers';
import { addPlaceLayers } from '../trips/layer';
import { addVisitedLayers } from '../trips/visited';
import { themed } from '../ui/prefs';

/** Por encima del doble no se nota, y en un móvil de triple densidad son más del doble de píxeles que pintar */
const sharp = () => Math.min(2, devicePixelRatio || 1);

/** El mapa, con sus capas propias (que se vuelven a poner con cada estilo) y su encuadre */
export function createMap() {
  const map = new maplibregl.Map({
    container: 'map',
    style: buildStyle(themed()),
    center: [-4, 25], zoom: homeZoom(),
    attributionControl: false,
    maxPitch: 70,
    pixelRatio: sharp(),
    transformRequest: throughGround,
  });
  window.addEventListener('resize', () => { if (map.getPixelRatio() !== sharp()) map.setPixelRatio(sharp()); }); // al pasar a otra pantalla
  // a la izquierda: a la derecha la taparía el panel, y es obligatorio que se vea
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  // se lee al abrir y a los cinco segundos se recoge en su «i», que es lo que permite OpenStreetMap
  map.once('style.load', () => setTimeout(() => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 5000));
  retryTiles(map);
  calmCamera(map);
  map.setPadding(framePadding(true));
  map.on('style.load', () => { const t = themed(); addVisitedLayers(map, t); addPlaceLayers(map, t); addTimelineLayers(map, t); redrawPlayer(map); void addDecor(map, t); });
  map.once('style.load', () => lockZoom(map)); // más lejos que el mundo entero no se va
  map.on('resize', () => reframe(map, 0));
  map.on('moveend', e => { if (!(e as { spin?: boolean }).spin) settleWhole(map); }); // el giro no cambia el encuadre
  return map;
}
