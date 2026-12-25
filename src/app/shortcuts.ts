import { togglePlay } from '../timeline/cronos';
import { inZen } from './zen';

/** Los atajos: una letra (o `escape`) y lo que hace. El espacio reproduce y pausa Cronos */
export function bindShortcuts(keys: Record<string, () => unknown>, setZen: (on: boolean) => void) {
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; // Ctrl+C es copiar, no abrir Cronos
    if (e.target instanceof Element && e.target.closest('input:not([type=checkbox]):not([type=range]),select,textarea')) return;
    const onControl = e.target instanceof Element && e.target.closest('button,input,label'); // ahí el espacio ya hace algo
    if (e.key === ' ' && !onControl) { e.preventDefault(); togglePlay(); return; }
    const key = e.key.toLowerCase();
    if (inZen()) { if (key === 'f' || key === 'escape') return setZen(false); if (key !== 'g' && key !== 'm') return; } // sin columna no se abren paneles
    if (Object.hasOwn(keys, key)) keys[key]();
  });
}
