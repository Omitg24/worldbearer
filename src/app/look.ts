import type { Map as MLMap } from 'maplibre-gl';
import { finishMorph } from '../map/morph';
import { initScenery, prepareScenery, setScenery } from '../map/scenery';
import { buildStyle } from '../map/style';
import { THEMES, type ThemeId } from '../map/themes';
import { finishVoyage, voyage, voyaging } from '../map/voyage';
import { $ } from '../ui/dom';
import { T } from '../ui/i18n';
import { applyPrefs, highContrast, onSystemChange, prefs, reducedMotion, savePrefs, themed } from '../ui/prefs';

/** El aspecto: qué tema está puesto, cómo se cambia y los ajustes que obligan a rehacer el estilo del mapa */
export interface Look { apply(id: ThemeId): void; restyle(then?: () => void): void }

/** El icono de la pestaña acompaña al tema: el de piedra en los cálidos, el azul en los fríos */
const WARM: ThemeId[] = ['titan', 'navigator', 'forge', 'dunes'];
/** La página con los colores del tema y, bajo el título, cuál es y de qué va */
function dress(id: ThemeId) {
  document.body.dataset.theme = id;
  $<HTMLLinkElement>('link[rel=icon]').href = `${import.meta.env.BASE_URL}icon/icon-${WARM.includes(id) ? 'titan' : 'holo'}-small.svg`;
  $('#hud-theme').innerHTML = `<b>${T.themes[id][0]}</b> ${T.themes[id][1]}`;
}

/** `leaving` se llama antes de salir hacia otro tema */
export function createLook(map: MLMap, isFlat: () => boolean, leaving: () => void): Look {
  function apply(id: ThemeId) {
    if (id === prefs.theme) return;
    prefs.theme = id; savePrefs();
    for (const b of document.querySelectorAll<HTMLElement>('#themes [data-theme]')) b.setAttribute('aria-pressed', String(b.dataset.theme === id));
    leaving();
    voyage(map, id, () => {
      finishMorph();
      dress(id);
      map.setStyle(buildStyle(themed(id), isFlat())); // style.load vuelve a añadir las capas propias
      setScenery(THEMES[id], isFlat());
    });
  }
  /** Cambios que afectan a los colores o las letras del mapa: se rehace el estilo sin mover nada */
  function restyle(then?: () => void) {
    finishVoyage(); finishMorph(); applyPrefs();
    if (then) map.once('style.load', then);
    map.setStyle(buildStyle(themed(), isFlat()), { diff: false });
  }

  initScenery(map);
  dress(prefs.theme); setScenery(THEMES[prefs.theme]);
  onSystemChange(() => { const was = document.body.classList.contains('contrast'); if (was !== highContrast()) restyle(); else applyPrefs(); });

  // en cuanto se apunta a una tarjeta se va preparando su tema: al pulsarla, casi siempre está listo
  let aim = 0;
  for (const ev of ['pointerover', 'focusin'] as const) $('#panel-body').addEventListener(ev, e => {
    const id = (e.target as Element).closest<HTMLElement>('#themes [data-theme]')?.dataset.theme as ThemeId | undefined;
    clearTimeout(aim);
    if (id && id !== prefs.theme && !voyaging() && !reducedMotion()) aim = window.setTimeout(() => { if (id !== prefs.theme && !voyaging()) void prepareScenery(THEMES[id]); }, 90);
  });
  // tocar el mapa, o pedirle algo, termina el viaje en el acto; abrir y cerrar paneles, no
  for (const ev of ['pointerdown', 'wheel'] as const) window.addEventListener(ev, e => { if ((e.target as Element).closest?.('#map,#mapc,#player' + (ev === 'wheel' ? '' : ',#themes'))) finishVoyage(); }, { capture: true, passive: true });
  window.addEventListener('keydown', e => { if (/^([gmu +-]|Arrow.*)$/i.test(e.key)) finishVoyage(); }, true);

  return { apply, restyle };
}
