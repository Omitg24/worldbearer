/** Cuentas sobre la esfera que hacen falta en varios sitios */
export interface Point { lat: number; lng: number }

export const RAD = Math.PI / 180;

/** Kilómetros en línea recta (haversine). Con números sueltos, para recorrer miles de puntos sin crear objetos */
export function kmApart(lng0: number, lat0: number, lng1: number, lat1: number) {
  const h = Math.sin((lat1 - lat0) * RAD / 2) ** 2 + Math.cos(lat0 * RAD) * Math.cos(lat1 * RAD) * Math.sin((lng1 - lng0) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const kmBetween = (a: Point, b: Point) => kmApart(a.lng, a.lat, b.lng, b.lat);
