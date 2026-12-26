import { describe, expect, it, vi } from 'vitest';
import { kmBetween } from '../../src/lib/geo';
import { runWorker } from '../../src/lib/worker';

type Msg = { type: 'progress'; pct: number } | { type: 'done'; sum: number } | { type: 'error'; message: string };
const fake = () => ({ postMessage: vi.fn(), terminate: vi.fn(), onmessage: null as any, onerror: null as any });
const run = (w: ReturnType<typeof fake>, progress?: (m: { pct: number }) => void) => runWorker<Msg>(w as unknown as Worker, 'encargo', progress);

describe('encargos a un worker', () => {
  it('cuenta cómo va, da el resultado y lo cierra', async () => {
    const w = fake(), seen: number[] = [], p = run(w, m => seen.push(m.pct));
    expect(w.postMessage).toHaveBeenCalledWith('encargo');
    w.onmessage({ data: { type: 'progress', pct: 0.5 } });
    expect(w.terminate).not.toHaveBeenCalled();
    w.onmessage({ data: { type: 'done', sum: 3 } });
    expect(await p).toMatchObject({ sum: 3 });
    expect(seen).toEqual([0.5]); expect(w.terminate).toHaveBeenCalledOnce();
  });
  it('un fallo llega con su código, lo mande el worker o el navegador', async () => {
    const a = fake(), b = fake(), pa = run(a), pb = run(b);
    a.onmessage({ data: { type: 'error', message: 'json' } }); b.onerror({ message: '' });
    await expect(pa).rejects.toThrow('json'); await expect(pb).rejects.toThrow('worker');
    expect(a.terminate).toHaveBeenCalledOnce(); expect(b.terminate).toHaveBeenCalledOnce();
  });
});

it('mide distancias, también al cruzar el antimeridiano', () => {
  expect(kmBetween({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.2, 1);
  expect(kmBetween({ lat: 0, lng: 179.5 }, { lat: 0, lng: -179.5 })).toBeCloseTo(111.2, 1);
});
