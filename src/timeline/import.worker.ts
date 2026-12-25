/**
 * Importa una exportación de Google Maps Timeline sin congelar la interfaz (archivos de 100+ MB).
 * El trabajo de verdad está en parse.ts; aquí solo se lee el archivo y se informa del progreso.
 */
import { parseTimeline } from './parse';
import type { ImportMsg } from './types';

const post = (m: ImportMsg) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<File>) => {
  try {
    post({ type: 'progress', stage: 'Leyendo el archivo', pct: 0.05 });
    const text = await e.data.text();
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido o está incompleto.'); }
    post({ type: 'progress', stage: 'Ordenando por meses', pct: 0.3 });
    post({ type: 'done', ...parseTimeline(raw, (stage, pct) => post({ type: 'progress', stage, pct })) });
  } catch (err) {
    post({ type: 'error', message: (err as Error).message });
  }
};
