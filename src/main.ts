import '@fontsource-variable/cinzel/index.css';
import '@fontsource-variable/exo-2/index.css';
import './styles.css';
import { createControls } from './app/controls';
import { refreshData } from './app/hud';
import { createImporter } from './app/importer';
import { createLook } from './app/look';
import { createMap } from './app/map';
import { createShell } from './app/shell';
import { bindShortcuts } from './app/shortcuts';
import { createZen } from './app/zen';
import { initSpin } from './map/spin';
import { voyaging } from './map/voyage';
import { cronosPanel } from './panels/cronos';
import { editPanel } from './panels/edit';
import { findPanel } from './panels/find';
import { foundPanel } from './panels/found';
import { importPanel } from './panels/import';
import { languagePanel } from './panels/language';
import { settingsPanel } from './panels/settings';
import { themePanel } from './panels/theme';
import { tripsPanel } from './panels/trips';
import { yearPanel } from './panels/year';
import { stopAutoload } from './store/autoload';
import * as db from './store/db';
import { closePlayer, initPlayer, pausePlayer } from './timeline/cronos';
import { clearCache } from './timeline/data';
import { forgetFound } from './trips/found';
import { initPlaceTooltip } from './trips/layer';
import { initVisited, showVisited } from './trips/visited';
import { $, toast } from './ui/dom';
import { langChanged, T, translatePage } from './ui/i18n';
import { ICONS } from './ui/icons';
import { applyPrefs, prefs, reducedMotion } from './ui/prefs';

/** El arranque: crea cada pieza y le da a cada una lo que necesita de las demás. Aquí no se decide nada más */
translatePage();
for (const b of document.querySelectorAll<HTMLElement>('[data-icon]')) b.insertAdjacentHTML('afterbegin', ICONS[b.dataset.icon as keyof typeof ICONS]);
applyPrefs();

const map = createMap();
(window as any).map = map; // útil en la consola, y para las pruebas
const refresh = () => refreshData(map);

const controls = createControls(map);
// la señal de dónde estás es del mundo que se deja, y Cronos no debe llevarse la cámara a mitad de viaje
const look = createLook(map, controls.isFlat, () => { controls.dropMe(); pausePlayer(); });
const shell = createShell(map), setZen = createZen(map, shell), importer = createImporter(shell, refresh);

initPlayer(map);
initPlaceTooltip(map);
showVisited(map, true, prefs.visited);
initVisited(map, async country => { // al pulsar un país, sus lugares
  await shell.show('trips', 'places');
  const i = $<HTMLInputElement>('#trip-filter'); if (i) { i.value = country; i.dispatchEvent(new Event('input', { bubbles: true })); }
});
initSpin(map, () => prefs.rotate && !reducedMotion() && !voyaging() && $('#player').hidden && !document.body.classList.contains('picking'));

async function wipe() {
  for (const s of db.STORES) await db.clear(s);
  stopAutoload(); clearCache(); forgetFound(); controls.dropMe(); closePlayer(map);
  void refresh(); toast(T.settings.wiped); void shell.show(null);
}

shell.register({
  trips: tripsPanel(map, shell),
  found: foundPanel(map, shell, refresh),
  edit: editPanel(map, shell, refresh),
  cronos: cronosPanel(map, shell),
  year: yearPanel(shell),
  find: findPanel(map),
  import: importPanel(importer),
  theme: themePanel(look),
  language: languagePanel(),
  settings: settingsPanel(map, shell, look, wipe),
});

const open = (id: Parameters<typeof shell.toggle>[0]) => () => shell.toggle(id);
bindShortcuts({
  v: open('trips'), c: open('cronos'), r: open('year'), b: open('find'), n: open('import'), i: open('import'), t: open('theme'), a: open('settings'),
  g: controls.home, u: controls.findMe, m: controls.toggleFlat, f: () => setZen(true), escape: () => shell.show(null),
}, setZen);

$('#hud').addEventListener('click', e => { if ((e.target as Element).closest('#b-start')) void shell.show('import'); });
void refresh();
if (langChanged()) void shell.show('language'); // se vuelve a donde se estaba
