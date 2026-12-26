import type { Map as MLMap } from 'maplibre-gl';
import { goHome } from '../map/camera';
import { atMinZoom } from '../map/framing';
import { forgetMe, locate, located } from '../map/locate';
import { morph } from '../map/morph';
import { dimScenery } from '../map/scenery';
import { hold } from '../map/spin';
import { pausePlayer } from '../timeline/cronos';
import { $, toast } from '../ui/dom';
import { T } from '../ui/i18n';

/** Los botones del mapa: zoom, dónde estoy, el globo entero y el mapa plano */
export function createControls(map: MLMap) {
  const out = $<HTMLButtonElement>('#b-out'), me = $<HTMLButtonElement>('#b-me');
  let flat = false;

  for (const ev of ['zoom', 'moveend', 'idle'] as const) map.on(ev, () => { out.disabled = atMinZoom(map); });
  out.disabled = true; // se arranca con el globo entero
  out.onclick = () => { map.zoomOut(); };
  $('#b-in').onclick = () => { map.zoomIn(); };

  const setFlat = (on: boolean, home = false) => { flat = on; $('#b-flat').setAttribute('aria-pressed', String(on)); morph(map, on, dimScenery, home); };
  const toggleFlat = () => setFlat(!flat);
  $('#b-flat').onclick = toggleFlat;

  /** El globo entero. Desde el mapa plano, se enrolla y se aleja a la vez */
  const home = () => { hold(false); if (flat) setFlat(false, true); else goHome(map); };
  $('#b-home').onclick = home;

  /** El botón dice si la señal de dónde estás está puesta */
  function showMe() {
    const on = located(), name = on ? T.page.meOff : T.page.me;
    me.setAttribute('aria-pressed', String(on)); me.title = `${name} (U)`; me.setAttribute('aria-label', name);
  }
  function dropMe() { forgetMe(); showMe(); }
  async function findMe() {
    if (me.disabled) return;
    if (located()) return dropMe(); // el mismo botón la quita
    me.disabled = true; me.classList.add('busy');
    pausePlayer(); hold(); // ni Cronos ni el giro deben llevarse la cámara
    const err = await locate(map);
    me.disabled = false; me.classList.remove('busy');
    showMe();
    if (!located()) hold(false);
    if (err) toast(err);
  }
  me.onclick = findMe;

  return { home, toggleFlat, findMe, dropMe, isFlat: () => flat };
}
