
/**
 * Importa una exportación de Google Maps Timeline y la convierte al formato compacto por meses.
 * Corre en un Web Worker: un archivo de 100+ MB no congela la interfaz.
 *
 * Formatos admitidos (ver docs/DATOS.md):
 *  1. Exportación del móvil, Android ("Cronología.json" / "Timeline.json"): { semanticSegments: [...] }
 *     coordenadas como "43.36123°, -5.84476°"
 *  2. Exportación del móvil, iOS: [ { startTime, visit | activity | timelinePath } ]
 *     coordenadas como "geo:43.36123,-5.84476"; los puntos llevan durationMinutesOffsetFromStartTime
 *  3. Google Takeout antiguo ("Records.json"): { locations: [ { latitudeE7, longitudeE7, timestamp } ] }
 *     solo puntos GPS, sin visitas ni actividades
 */
import { ACTS, type ImportMsg, type MonthDoc, type TimelineIndex } from './types';

const SEM: Record<string, number> = {
  UNKNOWN: 0, INFERRED_HOME: 1, HOME: 1, INFERRED_WORK: 2, WORK: 2, SEARCHED_ADDRESS: 3, ALIASED_LOCATION: 4,
};

const post = (m: ImportMsg) => (self as unknown as Worker).postMessage(m);

function ll(s: string | undefined): [number, number] | null {
  if (!s) return null;
  const m = s.replace('geo:', '').replace(/°/g, '').split(',');
  if (m.length < 2) return null;
  const a = parseFloat(m[0]), b = parseFloat(m[1]);
  return Number.isFinite(a) && Number.isFinite(b) ? [Math.round(a * 1e5), Math.round(b * 1e5)] : null;
}
const em = (iso: string) => Math.floor(Date.parse(iso) / 60000);
const monthOf = (minutes: number) => new Date(minutes * 60000).toISOString().slice(0, 7);

self.onmessage = async (e: MessageEvent<File>) => {
  try {
    post({ type: 'progress', stage: 'Leyendo el archivo', pct: 0.05 });
    const raw = JSON.parse(await e.data.text());
    post({ type: 'progress', stage: 'Ordenando por meses', pct: 0.3 });

    const M = new Map<string, MonthDoc>();
    const doc = (k: string) => {
      let d = M.get(k);
      if (!d) { d = { m: k, v: [], pid: [], a: [], p: [] }; M.set(k, d); }
      return d;
    };
    const actIdx = (t?: string) => { const i = ACTS.indexOf((t || '') as (typeof ACTS)[number]); return i < 0 ? 0 : i; };

    const segs: any[] = Array.isArray(raw) ? raw : raw.semanticSegments;
    if (segs) {
      const n = segs.length;
      segs.forEach((s, i) => {
        if (i % 20000 === 0) post({ type: 'progress', stage: 'Leyendo la cronología', pct: 0.3 + 0.6 * (i / n) });
        if (!s.startTime) return;
        const t0 = em(s.startTime), t1 = s.endTime ? em(s.endTime) : t0, k = monthOf(t0);
        if (s.visit) {
          const tc = s.visit.topCandidate || {};
          const p = ll(typeof tc.placeLocation === 'string' ? tc.placeLocation : tc.placeLocation?.latLng);
          if (!p) return;
          const d = doc(k);
          d.v.push(t0, t1, p[0], p[1], SEM[tc.semanticType] ?? 0);
          d.pid.push(tc.placeId || tc.placeID || '');
        } else if (s.activity) {
          const a = s.activity;
          const p0 = ll(a.start?.latLng ?? a.start), p1 = ll(a.end?.latLng ?? a.end);
          if (!p0 || !p1) return;
          doc(k).a.push(t0, t1, p0[0], p0[1], p1[0], p1[1], actIdx(a.topCandidate?.type?.toUpperCase?.()), Math.round(+a.distanceMeters || 0));
        } else if (s.timelinePath) {
          for (const q of s.timelinePath) {
            const p = ll(q.point);
            if (!p) continue;
            const t = q.time ? em(q.time) : t0 + (+q.durationMinutesOffsetFromStartTime || 0);
            doc(monthOf(t)).p.push(t, p[0], p[1]);
          }
        }
      });
    } else if (raw.locations) {
      const L = raw.locations, n = L.length;
      L.forEach((q: any, i: number) => {
        if (i % 100000 === 0) post({ type: 'progress', stage: 'Leyendo puntos GPS', pct: 0.3 + 0.6 * (i / n) });
        const t = q.timestamp ? em(q.timestamp) : Math.floor(+q.timestampMs / 60000);
        if (!Number.isFinite(t) || q.latitudeE7 == null) return;
        doc(monthOf(t)).p.push(t, Math.round(q.latitudeE7 / 100), Math.round(q.longitudeE7 / 100));
      });
    } else {
      throw new Error('No reconozco este archivo. Exporta la cronología desde Google Maps en el móvil (Ajustes → Cronología → Exportar).');
    }

    // los puntos de un mes pueden llegar desordenados: se ordenan por tiempo
    for (const d of M.values()) {
      const P = d.p, idx = Array.from({ length: P.length / 3 }, (_, i) => i).sort((x, y) => P[3 * x] - P[3 * y]);
      d.p = idx.flatMap(i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    }
    const months = [...M.values()].sort((a, b) => a.m.localeCompare(b.m));
    const index: TimelineIndex = {
      acts: [...ACTS],
      months: Object.fromEntries(months.map(d => [d.m, [d.v.length / 5, d.a.length / 8, d.p.length / 3]])),
      from: Array.isArray(raw) ? 'Google Maps (iOS)' : raw.semanticSegments ? 'Google Maps (Android)' : 'Google Takeout',
      imported: new Date().toISOString().slice(0, 10),
    };
    post({ type: 'done', index, months });
  } catch (err) {
    post({ type: 'error', message: (err as Error).message });
  }
};
