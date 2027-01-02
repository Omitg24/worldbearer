import type { Map as MLMap } from 'maplibre-gl';
import type { Look } from '../app/look';
import type { Panel, Shell } from '../app/shell';
import { reframe } from '../map/camera';
import { switchStreets } from '../timeline/cronos';
import { streetsOn } from '../timeline/streets';
import { showVisited } from '../trips/visited';
import { $, toast } from '../ui/dom';
import { LANG, LANGS, T } from '../ui/i18n';
import { initInstall, install, installHtml } from '../ui/install';
import { supportHtml } from '../ui/support';
import { counting, counts } from '../ui/usage';
import { applyPrefs, highContrast, prefs, reducedMotion, savePrefs, TEXT_SIZES, type Prefs } from '../ui/prefs';

const check = (id: string, on: boolean, name: string, more = '', off = false) =>
  `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${name}${more && `<small>${more}</small>`}</span></label>`;

const settingsHtml = (p: Prefs, calm: boolean, contrast: boolean, streets: boolean) => `
  <button class="wide pick" data-open="language"><span>${T.settings.language}</span><b>${LANGS[LANG]}</b></button>
  ${supportHtml()}
  <h3>${T.settings.access}</h3>
  <fieldset class="seg"><legend>${T.settings.size}</legend>${TEXT_SIZES.map((v, i) => `<label><input type="radio" name="p-text" value="${v}" ${p.text === v ? 'checked' : ''}><span>${T.settings.sizes[i]}</span></label>`).join('')}</fieldset>
  ${check('p-calm', calm, T.settings.calm, T.settings.calmNote)}
  ${check('p-contrast', contrast, T.settings.contrast, T.settings.contrastNote)}
  ${check('p-safe', p.safe, T.settings.safe, T.settings.safeNote)}
  <h3>${T.settings.globe}</h3>
  ${check('p-rot', p.rotate, T.settings.rotate, '', calm)}
  ${check('p-visited', p.visited, T.settings.visited)}
  <h3>${T.page.cronos}</h3>
  ${check('p-streets', streets, T.settings.streets, T.settings.streetsNote)}
  ${installHtml()}
  <h3>${T.settings.keyboard}</h3>
  <dl class="keys">${T.settings.keys.map(([k, does]) => `<dt>${k}</dt><dd>${does}</dd>`).join('')}</dl>
  <h3>${T.settings.data}</h3>
  ${counts ? check('p-count', counting(), T.settings.count, T.settings.countNote) : ''}
  <button id="b-wipe" class="danger">${T.settings.wipe}</button>`;

/** `wipe`: borra todos los datos y deja la app como recién instalada */
export function settingsPanel(map: MLMap, shell: Shell, look: Look, wipe: () => Promise<void>): Panel {
  const refresh = () => { if (shell.showing('settings')) void shell.show('settings'); };
  initInstall(refresh);
  /** Un interruptor que se guarda; `then` lo aplica */
  const pref = (key: 'visited' | 'calm' | 'contrast' | 'safe' | 'rotate' | 'count', then?: (i: HTMLInputElement) => void) => (i: HTMLInputElement) => { prefs[key] = i.checked; savePrefs(); then?.(i); };
  return {
    title: T.page.settings,
    render: () => settingsHtml(prefs, reducedMotion(), highContrast(), streetsOn()),
    actions: {
      async '#b-install'() { if (await install()) toast(T.install.done); refresh(); },
      '#b-wipe'(_, b) {
        if (b.classList.contains('armed')) return wipe();
        b.classList.add('armed'); b.textContent = T.common.sure;
      },
    },
    changed: {
      'p-text': i => { prefs.text = +i.value; savePrefs(); look.restyle(() => reframe(map)); },
      'p-calm': pref('calm', i => { applyPrefs(); $<HTMLInputElement>('#p-rot').disabled = i.checked; }),
      'p-contrast': pref('contrast', () => look.restyle()),
      'p-safe': pref('safe', () => look.restyle()),
      'p-visited': pref('visited', () => showVisited(map, undefined, prefs.visited)),
      'p-rot': pref('rotate'),
      'p-count': pref('count'),
      'p-streets': i => switchStreets(i.checked),
    },
  };
}
