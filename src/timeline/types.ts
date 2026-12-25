/**
 * Formato compacto de la cronología (el mismo que usaba el atlas original, ver docs/DATOS.md).
 * Tiempos en minutos desde 1970 (UTC); coordenadas en enteros de 1e-5 grados (~1 m).
 */
export interface MonthDoc {
  m: string;          // "AAAA-MM"
  /** Visitas: [t0, t1, lat, lng, tipo] × n   (tipo: 0 sin tipo, 1 casa, 2 trabajo, 3 buscado, 4 alias) */
  v: number[];
  /** placeId de cada visita, en el mismo orden */
  pid: string[];
  /** Actividades: [t0, t1, lat0, lng0, lat1, lng1, tipo, metros] × n   (tipo: índice en ACTS) */
  a: number[];
  /** Puntos GPS del recorrido: [t, lat, lng] × n */
  p: number[];
}

export interface TimelineIndex {
  acts: string[];
  months: Record<string, [visits: number, activities: number, points: number]>;
  from: string;
  imported: string;
}

export const ACTS = [
  'UNKNOWN_ACTIVITY_TYPE', 'WALKING', 'IN_PASSENGER_VEHICLE', 'IN_BUS', 'IN_VEHICLE', 'IN_TRAIN', 'IN_SUBWAY',
  'CYCLING', 'FLYING', 'IN_TRAM', 'IN_FERRY', 'MOTORCYCLING', 'SAILING', 'RUNNING', 'IN_CABLECAR',
] as const;

/** Grupo de color de cada actividad (los colores los pone el tema) */
export type Mode = 'walk' | 'car' | 'train' | 'flight' | 'other';
/** En el orden en que se enseñan; sus nombres, en ui/locales/ */
export const MODES: Mode[] = ['walk', 'car', 'train', 'flight', 'other'];
export function modeOf(act: number): Mode {
  switch (ACTS[act]) {
    case 'WALKING': case 'RUNNING': case 'CYCLING': return 'walk';
    case 'IN_PASSENGER_VEHICLE': case 'IN_VEHICLE': case 'IN_BUS': case 'MOTORCYCLING': return 'car';
    case 'IN_TRAIN': case 'IN_SUBWAY': case 'IN_TRAM': return 'train';
    case 'FLYING': return 'flight';
    default: return 'other';
  }
}

/** Por dónde va la importación */
export type Stage = 'read' | 'sort' | 'timeline' | 'points' | 'save';
/** Mensajes entre la app y el worker de importación */
export type ImportMsg =
  | { type: 'progress'; stage: Stage; pct: number }
  | { type: 'done'; index: TimelineIndex; months: MonthDoc[] }
  | { type: 'error'; message: string };
