/**
 * Encargos a un worker. Todos hablan igual: los `progress` que hagan falta y, al final, `done` con el resultado o `error`
 * con el código del fallo (ui/errors.ts).
 */
type Message = { type: 'progress' | 'done' | 'error' };
type Of<M extends Message, K extends Message['type']> = Extract<M, { type: K }>;

/** Manda el encargo y espera el resultado. El worker se cierra al acabar; si lo cierra otro antes, no se resuelve nunca */
export function runWorker<M extends Message>(w: Worker, input: unknown, progress: (m: Of<M, 'progress'>) => void = () => {}): Promise<Of<M, 'done'>> {
  return new Promise((ok, ko) => {
    w.onmessage = (e: MessageEvent<M>) => {
      const m = e.data;
      if (m.type === 'progress') return progress(m as Of<M, 'progress'>);
      w.terminate();
      if (m.type === 'error') ko(new Error((m as unknown as { message: string }).message)); else ok(m as Of<M, 'done'>);
    };
    w.onerror = e => { w.terminate(); ko(new Error(e.message || 'worker')); };
    w.postMessage(input);
  });
}

/** Desde dentro del worker, contesta a la página */
export const reply = <M extends Message>(m: M) => (self as unknown as Worker).postMessage(m);
