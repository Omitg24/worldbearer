import { ACTS, type MonthDoc, type TimelineIndex } from './types';

/**
 * Convierte una exportación de Google Maps Timeline al formato compacto por meses.
 * Lógica pura (sin worker ni base de datos) para poder probarla; la llama import.worker.ts.
 *
 * Formatos admitidos (ver docs/DATOS.md):
 *  1. Exportación del móvil, Android ("Cronología.json" / "Timeline.json"): { semanticSegments: [...] }
 *     coordenadas como "40.41680°, -3.70380°"
 *  2. Exportación del móvil, iOS: [ { startTime, visit | activity | timelinePath } ]
 *     coordenadas como "geo:40.41680,-3.70380"; los puntos llevan durationMinutesOffsetFromStartTime
 *  3. Google Takeout antiguo ("Records.json"): { locations: [ { latitudeE7, longitudeE7, timestamp } ] }
 *     solo puntos GPS, sin visitas ni actividades
 */
const SEM: Record<string, number> = {
  UNKNOWN: 0, INFERRED_HOME: 1, HOME: 1, INFERRED_WORK: 2, WORK: 2, SEARCHED_ADDRESS: 3, ALIASED_LOCATION: 4,
};

function ll(s: unknown): [number, number] | null {
  if (typeof s !== 'string') return null;
  const m = s.replace('geo:', '').replace(/°/g, '').split(',');
  if (m.length < 2) return null;
  const a = parseFloat(m[0]), b = parseFloat(m[1]);
  return Number.isFinite(a) && Number.isFinite(b) ? [Math.round(a * 1e5), Math.round(b * 1e5)] : null;
}
const em = (iso: string) => Math.floor(Date.parse(iso) / 60000);
const monthOf = (minutes: number) => new Date(minutes * 60000).toISOString().slice(0, 7);
/** Android escribe "IN_TRAIN"; iOS, "in train" */
const norm = (s: unknown) => (typeof s === 'string' ? s.trim().toUpperCase().replace(/\s+/g, '_') : '');
const actIdx = (t: unknown) => Math.max(0, (ACTS as readonly string[]).indexOf(norm(t)));

export function parseTimeline(raw: any, onProgress: (stage: string, pct: number) => void = () => {}): { index: TimelineIndex; months: MonthDoc[] } {
  const M = new Map<string, MonthDoc>();
  const doc = (k: string) => {
    let d = M.get(k);
    if (!d) { d = { m: k, v: [], pid: [], a: [], p: [] }; M.set(k, d); }
    return d;
  };

  const segs = Array.isArray(raw) ? raw : raw?.semanticSegments;
  if (Array.isArray(segs)) {
    const n = segs.length;
    segs.forEach((s: any, i: number) => {
      if (i % 20000 === 0) onProgress('Leyendo la cronología', 0.3 + 0.6 * (i / n));
      const t0 = em(s?.startTime);
      if (!Number.isFinite(t0)) return; // una fecha rota no debe tirar la importación entera
      const end = em(s.endTime), t1 = Number.isFinite(end) ? Math.max(t0, end) : t0;
      if (s.visit) {
        const tc = s.visit.topCandidate || {};
        const p = ll(tc.placeLocation?.latLng ?? tc.placeLocation);
        if (!p) return;
        const d = doc(monthOf(t0));
        d.v.push(t0, t1, p[0], p[1], SEM[norm(tc.semanticType)] ?? 0);
        d.pid.push(tc.placeId || tc.placeID || '');
      } else if (s.activity) {
        const a = s.activity;
        const p0 = ll(a.start?.latLng ?? a.start), p1 = ll(a.end?.latLng ?? a.end);
        if (!p0 || !p1) return;
        doc(monthOf(t0)).a.push(t0, t1, p0[0], p0[1], p1[0], p1[1], actIdx(a.topCandidate?.type), Math.round(+a.distanceMeters || 0));
      } else if (Array.isArray(s.timelinePath)) {
        for (const q of s.timelinePath) {
          const p = ll(q.point), t = q.time ? em(q.time) : t0 + (+q.durationMinutesOffsetFromStartTime || 0);
          if (p && Number.isFinite(t)) doc(monthOf(t)).p.push(t, p[0], p[1]);
        }
      }
    });
  } else if (Array.isArray(raw?.locations)) {
    const L = raw.locations, n = L.length;
    L.forEach((q: any, i: number) => {
      if (i % 100000 === 0) onProgress('Leyendo puntos GPS', 0.3 + 0.6 * (i / n));
      const t = q.timestamp ? em(q.timestamp) : Math.floor(+q.timestampMs / 60000);
      if (!Number.isFinite(t) || !Number.isFinite(q.latitudeE7) || !Number.isFinite(q.longitudeE7)) return;
      doc(monthOf(t)).p.push(t, Math.round(q.latitudeE7 / 100), Math.round(q.longitudeE7 / 100));
    });
  } else {
    throw new Error('No reconozco este archivo. Exporta la cronología desde Google Maps en el móvil (Ajustes → Cronología → Exportar).');
  }
  if (!M.size) throw new Error('El archivo no contiene ningún dato de cronología.');

  // los puntos de un mes pueden llegar desordenados: se ordenan por tiempo
  for (const d of M.values()) {
    const P = d.p, idx = Array.from({ length: P.length / 3 }, (_, i) => i).sort((x, y) => P[3 * x] - P[3 * y]);
    d.p = idx.flatMap(i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
  }
  const months = [...M.values()].sort((a, b) => a.m.localeCompare(b.m));
  return {
    months,
    index: {
      acts: [...ACTS],
      months: Object.fromEntries(months.map(d => [d.m, countsOf(d)])),
      from: Array.isArray(raw) ? 'Google Maps (iOS)' : raw.semanticSegments ? 'Google Maps (Android)' : 'Google Takeout',
      imported: new Date().toISOString().slice(0, 10),
    },
  };
}

export const countsOf = (d: MonthDoc): [number, number, number] => [d.v.length / 5, d.a.length / 8, d.p.length / 3];

/**
 * Un mes reimportado sustituye al viejo (el export nuevo trae lo mismo y más), con una excepción:
 * si solo trae puntos GPS (Records.json) no borra las visitas y actividades que ya hubiera.
 */
export function mergeMonth(old: MonthDoc | undefined, fresh: MonthDoc): MonthDoc {
  if (!old || fresh.v.length || fresh.a.length || !(old.v.length || old.a.length)) return fresh;
  return { ...old, p: fresh.p.length > old.p.length ? fresh.p : old.p };
}
