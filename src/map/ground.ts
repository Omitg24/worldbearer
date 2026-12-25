import { addProtocol, AJAXError, type RequestTransformFunction } from 'maplibre-gl';
import { TILES } from './style';

/**
 * El suelo de cada tesela.
 *
 * En OpenMapTiles la tierra es «lo que no es agua», así que el fondo del mapa es de color tierra y, donde
 * una tesela aún no ha llegado, salía un rectángulo de tierra en mitad del mar. Ahora debajo hay un mar
 * de costa simplificada que viene con la app (public/ocean.json), y a cada tesela se le añade un cuadrado
 * de tierra (capa «ground») que lo tapa al llegar: el mar de base solo se ve en los huecos.
 */
const SCHEME = 'ground';

/** Las capas de una tesela vectorial (MVT) van una tras otra: para añadir una basta con pegar sus bytes al final */
const GROUND = (() => {
  const varint = (n: number): number[] => n > 127 ? [(n & 127) | 128, ...varint(n >>> 7)] : [n];
  const field = (id: number, bytes: number[]) => [id << 3 | 2, ...varint(bytes.length), ...bytes];
  const go = (n: number) => varint(n < 0 ? -2 * n - 1 : 2 * n);
  const EDGE = 64, SIDE = 4096 + 2 * EDGE; // el mismo margen que traen las demás capas
  const square = [9, ...go(-EDGE), ...go(-EDGE), 26, ...go(SIDE), 0, 0, ...go(SIDE), ...go(-SIDE), 0, 15];
  const feature = [3 << 3, 3 /* polígono */, ...field(4, square)];
  return new Uint8Array(field(3, [15 << 3, 2 /* versión */, ...field(1, [...new TextEncoder().encode('ground')]), ...field(2, feature), 5 << 3, ...varint(4096)]));
})();

export function withGround(tile: ArrayBuffer): ArrayBuffer {
  const out = new Uint8Array(tile.byteLength + GROUND.length);
  out.set(new Uint8Array(tile)); out.set(GROUND, tile.byteLength);
  return out.buffer;
}

/** Desvía por aquí las teselas vectoriales y su ficha, donde se declara la capa nueva; el resto de peticiones, tal cual */
export const throughGround: RequestTransformFunction = (url, type) =>
  ({ url: type === 'Tile' && /^https:.*\.pbf$/.test(url) || type === 'Source' && url === TILES ? `${SCHEME}://${url}` : url });

addProtocol(SCHEME, async ({ url }, { signal }) => {
  const r = await fetch(url.slice(SCHEME.length + 3), { signal });
  if (!r.ok) throw new AJAXError(r.status, r.statusText, r.url, new Blob());
  if (!url.endsWith('.pbf')) { const j = await r.json(); return { data: { ...j, ...(j.vector_layers && { vector_layers: [...j.vector_layers, { id: 'ground', fields: {} }] }) } }; }
  return { data: withGround(await r.arrayBuffer()), cacheControl: r.headers.get('Cache-Control'), expires: r.headers.get('Expires') };
});
