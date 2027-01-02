import '@fontsource-variable/cinzel/index.css';
import '@fontsource-variable/exo-2/index.css';
import './styles.css';
import { bindBack } from './app/back';
import { createControls } from './app/controls';
import { createDemo } from './app/demo';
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
import { count } from './ui/usage';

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
const shell = createShell(map), setZen = createZen(map, shell), demo = createDemo(map, shell, refresh), importer = createImporter(shell, demo, refresh);

initPlayer(map);
initPlaceTooltip(map);
showVisited(map, true, prefs.visited);
initVisited(map, async country => { // al pulsar un país, sus lugares
  await shell.show('trips', 'places');
  const i = $<HTMLInputElement>('#trip-filter'); if (i) { i.value = country; i.dispatchEvent(new Event('input', { bubbles: true })); }
});
initSpin(map, () => prefs.rotate && !reducedMotion() && !voyaging() && $('#player').hidden && !document.body.classList.contains('picking'));

async function wipe() {
  await demo.leave(); // lo que se borra es lo de verdad
  await db.clear(...db.STORES);
  stopAutoload(); clearCache(); forgetFound(); controls.dropMe(); closePlayer(map);
  void refresh(); toast(T.settings.wiped); void shell.show(null);
}

shell.register({
  trips: tripsPanel(map, shell),
  found: foundPanel(map, shell, refresh),
  edit: editPanel(map, shell, demo.leave, refresh),
  cronos: cronosPanel(map, shell, demo.start),
  year: yearPanel(shell),
  find: findPanel(map, shell),
  import: importPanel(importer, demo.leave),
  theme: themePanel(look, shell),
  language: languagePanel(),
  settings: settingsPanel(map, shell, look, wipe),
});

const open = (id: Parameters<typeof shell.toggle>[0]) => () => shell.toggle(id);
bindShortcuts({
  v: open('trips'), c: open('cronos'), r: open('year'), b: open('find'), n: open('import'), i: open('import'), t: open('theme'), a: open('settings'),
  g: controls.home, u: controls.findMe, m: controls.toggleFlat, f: () => setZen(true), escape: () => shell.show(null),
}, setZen);

$('#hud').addEventListener('click', e => {
  const b = (e.target as Element).closest('button');
  if (b?.id === 'b-start') void shell.show('import'); else if (b?.id === 'b-demo') void demo.start();
});
const panel = $('#panel'), player = $('#player');
bindBack([
  { open: () => !panel.hidden, close: () => void shell.show(null) },
  { open: () => !player.hidden, close: () => { if (db.inMemory()) void demo.leave(); else closePlayer(map); } },
], [panel, player]);
void refresh();
count('open');
if (langChanged()) void shell.show('language'); // se vuelve a donde se estaba
