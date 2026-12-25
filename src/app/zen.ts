import type { Map as MLMap } from 'maplibre-gl';
import { reframe } from '../map/camera';
import { $ } from '../ui/dom';
import type { Shell } from './shell';

export const inZen = () => document.body.classList.contains('zen');

/** A solas con el globo: sin nada alrededor y, si se puede, a pantalla completa */
export function createZen(map: MLMap, shell: Shell) {
  function set(on: boolean) {
    if (on === inZen()) return;
    if (on) void shell.show(null);
    document.body.classList.toggle('zen', on); $('#b-unzen').hidden = !on;
    if (on) document.documentElement.requestFullscreen?.().catch(() => { /* sin permiso, se queda en la ventana */ });
    else if (document.fullscreenElement) void document.exitFullscreen();
    $(on ? '#b-unzen' : '#b-zen').focus({ focusVisible: false } as FocusOptions);
    reframe(map);
  }
  $('#b-zen').onclick = () => set(true);
  $('#b-unzen').onclick = () => set(false);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) set(false); }); // Esc sale de las dos cosas a la vez
  return set;
}
