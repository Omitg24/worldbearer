import type { Map as MLMap } from 'maplibre-gl';
import type { Look } from '../app/look';
import type { Panel, Shell } from '../app/shell';
import { reframe } from '../map/camera';
import { switchStreets } from '../timeline/cronos';
import { streetsOn } from '../timeline/streets';
import { showVisited } from '../trips/visited';
import { $, toast } from '../ui/dom';
import { initInstall, install, installHtml } from '../ui/install';
import { applyPrefs, highContrast, prefs, reducedMotion, savePrefs, TEXT_SIZES, type Prefs } from '../ui/prefs';

const check = (id: string, on: boolean, name: string, more = '', off = false) =>
  `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${name}${more && `<small>${more}</small>`}</span></label>`;

const settingsHtml = (p: Prefs, calm: boolean, contrast: boolean, streets: boolean) => `
  <h3>Accesibilidad</h3>
  <fieldset class="seg"><legend>Tamaño del texto</legend>${TEXT_SIZES.map(([v, n]) => `<label><input type="radio" name="p-text" value="${v}" ${p.text === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
  ${check('p-calm', calm, 'Reducir las animaciones', 'El globo no gira solo y los cambios son directos.')}
  ${check('p-contrast', contrast, 'Más contraste', 'Textos y bordes más marcados.')}
  ${check('p-safe', p.safe, 'Colores para daltonismo', 'Los medios de transporte se distinguen mejor.')}
  <h3>Globo</h3>
  ${check('p-rot', p.rotate, 'Girar el globo cuando no lo toco', '', calm)}
  ${check('p-visited', p.visited, 'Colorear los países y provincias visitados')}
  <h3>Cronos</h3>
  ${check('p-streets', streets, 'Recorridos por las calles', 'Descarga de OpenStreetMap las calles de las zonas por las que pasaste. Sus servidores ven esas zonas, de unos 2 km, pero no tus recorridos ni las fechas.')}
  ${installHtml()}
  <h3>Teclado</h3>
  <dl class="keys"><dt>V C N A</dt><dd>Viajes, Cronos, Añadir, Ajustes</dd><dt>R B</dt><dd>Resumen, Buscar</dd><dt>F</dt><dd>Contemplar el globo a pantalla completa</dd><dt>Espacio</dt><dd>Reproducir o pausar</dd><dt>T</dt><dd>Cambiar de tema</dd><dt>U</dt><dd>Ver dónde estoy</dd><dt>G</dt><dd>Ver el globo entero</dd><dt>M</dt><dd>Cambiar entre globo y mapa plano</dd><dt>Esc</dt><dd>Cerrar el panel</dd></dl>
  <h3>Datos</h3><button id="b-wipe" class="danger">Borrar todos mis datos de este equipo</button>`;

/** `wipe`: borra todos los datos y deja la app como recién instalada */
export function settingsPanel(map: MLMap, shell: Shell, look: Look, wipe: () => Promise<void>): Panel {
  const refresh = () => { if (shell.showing('settings')) void shell.show('settings'); };
  initInstall(refresh);
  /** Un interruptor que se guarda; `then` lo aplica */
  const pref = (key: 'visited' | 'calm' | 'contrast' | 'safe' | 'rotate', then?: (i: HTMLInputElement) => void) => (i: HTMLInputElement) => { prefs[key] = i.checked; savePrefs(); then?.(i); };
  return {
    title: 'Ajustes',
    render: () => settingsHtml(prefs, reducedMotion(), highContrast(), streetsOn()),
    actions: {
      async '#b-install'() { if (await install()) toast('Worldbearer ya está instalada'); refresh(); },
      '#b-wipe'(_, b) {
        if (b.classList.contains('armed')) return wipe();
        b.classList.add('armed'); b.textContent = '¿Seguro? Pulsa otra vez';
      },
    },
    changed: {
      'p-text': i => { prefs.text = +i.value; savePrefs(); look.restyle(() => reframe(map)); },
      'p-calm': pref('calm', i => { applyPrefs(); $<HTMLInputElement>('#p-rot').disabled = i.checked; }),
      'p-contrast': pref('contrast', () => look.restyle()),
      'p-safe': pref('safe', () => look.restyle()),
      'p-visited': pref('visited', () => showVisited(map, undefined, prefs.visited)),
      'p-rot': pref('rotate'),
      'p-streets': i => switchStreets(i.checked),
    },
  };
}
