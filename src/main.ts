import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource-variable/cinzel/index.css';
import '@fontsource-variable/exo-2/index.css';
import './styles.css';
import { atMinZoom, calmCamera, flyToBounds, framePadding, goHome, homeZoom, lockZoom, reframe, settleWhole } from './map/camera';
import { throughGround } from './map/ground';
import { retryTiles } from './map/retry';
import { THEMES, type ThemeId } from './map/themes';
import { buildStyle } from './map/style';
import { dimScenery, initScenery, setScenery, prepareScenery } from './map/scenery';
import { finishMorph, morph } from './map/morph';
import { warmSky } from './map/sky';
import { finishVoyage, voyage, voyaging } from './map/voyage';
import { hold, initSpin } from './map/spin';
import { forgetMe, locate, located } from './map/locate';
import { addDecor } from './map/decor';
import { addTimelineLayers } from './timeline/layers';
import { clearCache, importTimeline, loadIndex } from './timeline/data';
import { closePlayer, initPlayer, pausePlayer, redrawPlayer, showPeriod, shownPeriod, switchStreets, togglePlay } from './timeline/cronos';
import { bindForm, editHome, editTrip, formHtml, formTitle } from './trips/form';
import { homePoint, type Home } from './trips/homes';
import { addPlaceLayers, initPlaceTooltip, setHomes, setPlaces } from './trips/layer';
import { exportTrips, homes, importLegacy, placesOf, trips, type Trip } from './trips/model';
import { loadPlaces, norm, searchPlaces } from './trips/places';
import { accept, dismiss, forgetFound, foundTrips } from './trips/found';
import type { Proposal } from './trips/detect';
import { addVisitedLayers, countryBox, initVisited, setVisited, showVisited } from './trips/visited';
import { canShare, drawYear, recapFile, withKm, yearPanel, yearStats } from './ui/year';
import { initInstall, install } from './ui/install';
import { cronosPanel, findPanel, foundPanel, foundPlaces, homesPanel, importPanel, placesPanel, settingsPanel, themesPanel, tripsPanel, type Tab } from './ui/panels';
import { esc, MES, plural } from './ui/text';
import { ICONS } from './ui/icons';
import { applyPrefs, highContrast, onSystemChange, prefs, reducedMotion, savePrefs, themed } from './ui/prefs';
import { streetsOn } from './timeline/streets';
import * as db from './store/db';
import { keepData, privateFiles, stopAutoload } from './store/autoload';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
for (const b of document.querySelectorAll<HTMLElement>('[data-icon]')) b.insertAdjacentHTML('afterbegin', ICONS[b.dataset.icon as keyof typeof ICONS]);

let toastTimer = 0;
function toast(msg: string) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t.classList.remove('on'), 3500);
}

/* ---------- ajustes ---------- */
applyPrefs();

/* ---------- mapa ---------- */
/** Por encima del doble no se nota, y en un móvil de triple densidad son más del doble de píxeles que pintar */
const sharp = () => Math.min(2, devicePixelRatio || 1);
const map = new maplibregl.Map({
  container: 'map',
  style: buildStyle(themed()),
  center: [-4, 25], zoom: homeZoom(),
  attributionControl: false,
  maxPitch: 70,
  pixelRatio: sharp(),
  transformRequest: throughGround,
});
window.addEventListener('resize', () => { if (map.getPixelRatio() !== sharp()) map.setPixelRatio(sharp()); }); // al pasar a otra pantalla
// a la izquierda: a la derecha la taparía el panel, y es obligatorio que se vea
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
(window as any).map = map; // útil en la consola
retryTiles(map);
calmCamera(map);

map.setPadding(framePadding(true));

map.on('style.load', () => { addVisitedLayers(map, themed()); addPlaceLayers(map, themed()); addTimelineLayers(map, themed()); redrawPlayer(map); void addDecor(map, themed()); });
initScenery(map);
initPlayer(map);
initPlaceTooltip(map);
showVisited(map, true, prefs.visited);
initVisited(map, async country => {
  tab = 'places'; await setPanel('trips');
  const i = $<HTMLInputElement>('#trip-filter'); if (i) { i.value = country; i.dispatchEvent(new Event('input', { bubbles: true })); }
});
map.once('style.load', () => lockZoom(map)); // más lejos que el mundo entero no se va
map.on('resize', () => reframe(map, 0));
map.on('moveend', e => { if (!(e as { spin?: boolean }).spin) settleWhole(map); }); // el giro no cambia el encuadre
for (const ev of ['zoom', 'moveend', 'idle'] as const) map.on(ev, () => { $<HTMLButtonElement>('#b-out').disabled = atMinZoom(map); });
$<HTMLButtonElement>('#b-out').disabled = true; // se arranca con el globo entero

let flat = false;
function setFlat(on: boolean) {
  flat = on;
  $('#b-flat').setAttribute('aria-pressed', String(on));
  morph(map, on, dimScenery);
}
$('#b-in').onclick = () => { map.zoomIn(); };
$('#b-out').onclick = () => { map.zoomOut(); };
const home = () => { hold(false); goHome(map); };
$('#b-home').onclick = home;
/** El botón dice si la señal de dónde estás está puesta */
function showMe() {
  const on = located(), b = $('#b-me'), name = on ? 'Quitar mi posición' : 'Dónde estoy';
  b.setAttribute('aria-pressed', String(on)); b.title = `${name} (U)`; b.setAttribute('aria-label', name);
}
function dropMe() { forgetMe(); showMe(); }
async function findMe() {
  const b = $<HTMLButtonElement>('#b-me'); if (b.disabled) return;
  if (located()) return dropMe(); // el mismo botón la quita
  b.disabled = true; b.classList.add('busy');
  pausePlayer(); hold(); // ni Cronos ni el giro deben llevarse la cámara
  const err = await locate(map);
  b.disabled = false; b.classList.remove('busy');
  showMe();
  if (!located()) hold(false);
  if (err) toast(err);
}
$('#b-me').onclick = findMe;
$('#b-flat').onclick = () => setFlat(!flat);

/** El icono de la pestaña acompaña al tema: el de piedra en los cálidos, el azul en los fríos */
const WARM: ThemeId[] = ['titan', 'navigator', 'forge', 'dunes'];
const setIcon = (id: ThemeId) => { $<HTMLLinkElement>('link[rel=icon]').href = `${import.meta.env.BASE_URL}icon/icon-${WARM.includes(id) ? 'titan' : 'holo'}-small.svg`; };
/** Bajo el título, qué tema está puesto y de qué va */
const nameTheme = (id: ThemeId) => { $('#hud-theme').innerHTML = `<b>${THEMES[id].name}</b> ${THEMES[id].about}`; };
function applyTheme(id: ThemeId) {
  if (id === prefs.theme) return;
  prefs.theme = id; savePrefs();
  dropMe(); // la señal es de lo que se estaba mirando: no se lleva al mundo nuevo
  for (const b of document.querySelectorAll<HTMLElement>('#themes [data-theme]')) b.setAttribute('aria-pressed', String(b.dataset.theme === id));
  pausePlayer(); // Cronos no debe llevarse la cámara a mitad de viaje
  voyage(map, id, () => {
    finishMorph();
    document.body.dataset.theme = id; setIcon(id); nameTheme(id);
    map.setStyle(buildStyle(themed(id), flat));   // style.load vuelve a añadir las capas de la cronología
    setScenery(THEMES[id], flat);
  });
}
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
document.body.dataset.theme = prefs.theme; setIcon(prefs.theme); nameTheme(prefs.theme);
setScenery(THEMES[prefs.theme]);

/** Cambios que afectan a los colores o las letras del mapa: se rehace el estilo sin mover nada */
function restyle(then?: () => void) {
  finishVoyage(); finishMorph(); applyPrefs();
  if (then) map.once('style.load', then);
  map.setStyle(buildStyle(themed(), flat), { diff: false }); // style.load vuelve a añadir las capas propias
}
onSystemChange(() => { const was = document.body.classList.contains('contrast'); if (was !== highContrast()) restyle(); else applyPrefs(); });

initSpin(map, () => prefs.rotate && !reducedMotion() && !voyaging() && $('#player').hidden && !document.body.classList.contains('picking'));

/* ---------- paneles ---------- */
type PanelId = 'edit' | 'found' | 'year' | 'find' | 'trips' | 'cronos' | 'import' | 'theme' | 'settings';
let open: PanelId | null = null;
const TITLES: Record<PanelId, string> = { edit: '', found: 'Viajes encontrados', year: 'Resumen', find: 'Buscar', trips: 'Viajes', cronos: 'Cronos', import: 'Añadir', theme: 'Tema', settings: 'Ajustes' };

async function setPanel(id: PanelId | null) {
  const moved = !open !== !id;
  open = id;
  for (const b of document.querySelectorAll<HTMLElement>('#dock [data-panel]')) b.setAttribute('aria-pressed', String(b.dataset.panel === (id === 'edit' || id === 'found' ? 'trips' : id)));
  document.body.classList.toggle('has-panel', !!id);
  $('#panel').hidden = !id;
  if (moved) reframe(map);
  if (!id) return;
  $('#panel-title').textContent = id === 'edit' ? formTitle() : TITLES[id];
  const html = await RENDER[id]();
  if (open !== id) return; // pudo cambiarse de panel mientras cargaba
  $('#panel-body').innerHTML = html;
  if (id === 'find') { $('#find').focus(); loadPlaces().catch(() => { /* se avisa al buscar */ }); }
  if (id === 'trips' && tab === 'trips') void offerFound();
  if (id === 'year' && $('#recap')) drawYear($<HTMLCanvasElement>('#recap'), recap, prefs.theme).catch(() => toast('No se pudo dibujar el resumen'));
  if (id === 'edit') bindForm(map, toast, (saved, kind) => { if (saved) { keepData(); hud(); if (kind === 'home') forgetFound(); } tab = kind === 'home' ? 'homes' : 'trips'; setPanel('trips'); });
}
const togglePanel = (id: PanelId) => setPanel(open === id ? null : id);

/** A solas con el globo: sin nada alrededor y, si se puede, a pantalla completa */
function setZen(on: boolean) {
  if (on === document.body.classList.contains('zen')) return;
  if (on) void setPanel(null);
  document.body.classList.toggle('zen', on); $('#b-unzen').hidden = !on;
  if (on) document.documentElement.requestFullscreen?.().catch(() => { /* sin permiso, se queda en la ventana */ });
  else if (document.fullscreenElement) void document.exitFullscreen();
  if (on) $('#b-unzen').focus({ focusVisible: false } as FocusOptions); else $('#b-zen').focus({ focusVisible: false } as FocusOptions);
  reframe(map);
}
$('#b-zen').onclick = () => setZen(true);
$('#b-unzen').onclick = () => setZen(false);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setZen(false); }); // Esc sale de las dos cosas a la vez
initInstall(() => { if (open === 'settings') void setPanel('settings'); });

document.querySelectorAll<HTMLElement>('#dock [data-panel]').forEach(b => b.onclick = () => togglePanel(b.dataset.panel as PanelId));
$('#panel-close').onclick = () => setPanel(null);
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; // Ctrl+C es copiar, no abrir Cronos
  if (e.target instanceof Element && e.target.closest('input:not([type=checkbox]):not([type=range]),select,textarea')) return;
  const onControl = e.target instanceof Element && e.target.closest('button,input,label'); // ahí el espacio ya hace algo
  if (e.key === ' ' && !onControl) { e.preventDefault(); togglePlay(); return; }
  if (document.body.classList.contains('zen')) { if (/^(f|escape)$/i.test(e.key)) setZen(false); if (!/^[gm]$/i.test(e.key)) return; } // sin columna no se abren paneles
  const act = ({
    v: () => togglePanel('trips'), c: () => togglePanel('cronos'), n: () => togglePanel('import'), i: () => togglePanel('import'), a: () => togglePanel('settings'),
    g: home, u: findMe, m: () => setFlat(!flat), t: () => togglePanel('theme'), r: () => togglePanel('year'), b: () => { void togglePanel('find'); }, f: () => setZen(true), escape: () => setPanel(null),
  } as Record<string, () => void>)[e.key.toLowerCase()];
  act?.();
});

let tab: Tab = 'trips', homeList: Home[] = [];
let tripList: Trip[] = []; // los que se ven en el panel, en el mismo orden
let foundList: Proposal[] = [], recapYear = 0, recap = yearStats(0, [], []);

/** Avisa en Viajes si la cronología tiene alguno sin apuntar. Buscarlos tarda: el panel no espera */
async function offerFound() {
  const box = $('#found'), { list } = await foundTrips().catch(() => ({ list: [] }));
  if (!box?.isConnected || !list.length) return;
  box.hidden = false; box.innerHTML = `<button class="wide" data-open="found">Revisar ${plural(list.length, 'viaje encontrado', 'viajes encontrados')} en tu cronología</button>`;
}

const RENDER: Record<PanelId, () => Promise<string>> = {
  edit: async () => formHtml(),
  found: async () => {
    try { const { list, usual } = await foundTrips(); foundList = list; return foundPanel(list, usual); } catch (err) { return `<p>No se pudo buscar en tu cronología: ${esc((err as Error).message)}</p>`; }
  },
  year: async () => {
    const [L, H, idx] = await Promise.all([trips(), homes(), loadIndex()]);
    const years = [...new Set([...L.map(t => t.y), ...Object.keys(idx?.months ?? {}).map(k => +k.slice(0, 4))])].sort((a, b) => b - a);
    if (!years.includes(recapYear)) recapYear = L.find(t => years.includes(t.y))?.y ?? years[0] ?? 0;
    recap = await withKm(yearStats(recapYear, L, H));
    return yearPanel(recap, years, canShare(), L);
  },
  trips: async () => {
    [tripList, homeList] = await Promise.all([trips(), homes()]);
    return tab === 'trips' ? tripsPanel(tripList) : tab === 'places' ? placesPanel(placesOf(tripList)) : homesPanel(homeList);
  },
  cronos: async () => { const [idx, H] = await Promise.all([loadIndex(), homes()]), p = shownPeriod(); return cronosPanel(idx, p.key, p.summary, H); },
  find: async () => { tripList = await trips(); return findPanel(tripList.length); },
  import: async () => importPanel(),
  theme: async () => { if (!reducedMotion()) warmSky(); return themesPanel(prefs.theme); },
  settings: async () => settingsPanel(prefs, reducedMotion(), highContrast(), streetsOn()),
};

/** Lleva la cámara a un viaje; false si no tiene ningún sitio con coordenadas */
function goTrip(t: Trip) {
  const at = t.away.filter(x => x.lat != null && x.lng != null);
  if (!at.length) return false;
  const xs = at.map(x => x.lng!), ys = at.map(x => x.lat!);
  closePlayer(map); hold(); flyToBounds(map, [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], 9);
  return true;
}

document.addEventListener('cronos-changed', () => { if (open === 'cronos') setPanel('cronos'); });
$('#panel-body').addEventListener('click', async e => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.open) return setPanel(d.open as PanelId);
  if (d.theme) return applyTheme(d.theme as ThemeId);
  if (d.recap) { recapYear = +d.recap; return setPanel('year'); }
  if (b.id === 'b-recap-save') return download(await recapFile($<HTMLCanvasElement>('#recap'), recap.y), `worldbearer-${recap.y}.png`);
  if (b.id === 'b-recap-share') { await navigator.share({ files: [await recapFile($<HTMLCanvasElement>('#recap'), recap.y)] }).catch(err => { if ((err as Error).name !== 'AbortError') toast('No se pudo compartir la imagen'); }); return; }
  if (d.found) { const p = foundList[+d.found]; if (!(await showPeriod(map, p.t0, p.t1, p.places.filter(x => x.nights).map(x => x.name).join(', ')))) toast('No hay recorridos en esas fechas'); return; }
  if (d.accept || d.dismiss) {
    const L = d.accept === 'all' ? foundList : [foundList[+(d.accept ?? d.dismiss)!]];
    for (const x of document.querySelectorAll<HTMLButtonElement>('#panel-body button')) x.disabled = true; // un doble clic no los apunta dos veces
    if (d.accept) { await accept(L); keepData(); toast(L.length > 1 ? `${L.length} viajes añadidos` : 'Viaje añadido'); await hud(); } else await dismiss(L[0]);
    if (open === 'found') await setPanel(d.accept === 'all' ? 'trips' : 'found');
    return;
  }
  if (d.tab) { tab = d.tab as Tab; return setPanel('trips'); }
  if (d.new || d.edit || d.editHome) {
    if (d.new === 'home' || d.editHome) editHome(homeList[+(d.editHome ?? -1)]); else editTrip(tripList[+(d.edit ?? -1)]);
    return setPanel('edit');
  }
  if (d.at || d.home) {
    const p = d.home ? homePoint(homeList[+d.home]) : { lat: +d.at!.split(',')[0], lng: +d.at!.split(',')[1] };
    if (!p) { toast('Esa casa no tiene un punto en el mapa: edítala y vuelve a elegir el sitio'); return; }
    closePlayer(map); hold(); flyToBounds(map, [[p.lng, p.lat], [p.lng, p.lat]], 8); return;
  }
  if (d.country) {
    const box = await countryBox(d.country).catch(() => undefined);
    if (!box) { toast('Ese país no está en el mapa'); return; }
    closePlayer(map); hold(); flyToBounds(map, box, 7); return;
  }
  if (b.id === 'b-random') {
    const L = tripList.filter(t => t.away.some(x => x.lat != null)), t = L[Math.floor(Math.random() * L.length)];
    if (!t || !goTrip(t)) toast('Ningún viaje tiene lugares con coordenadas');
    else toast([t.places.slice(0, 3).join(', '), [MES[t.m], t.y].filter(Boolean).join(' de ')].filter(Boolean).join(', '));
    return;
  }
  if (b.id === 'b-install') { if (await install()) toast('Worldbearer ya está instalada'); if (open === 'settings') void setPanel('settings'); return; }
  if (d.month || d.year) {
    const [y, m] = (d.month || d.year + '-01').split('-').map(Number), from = Date.UTC(y, m - 1, 1) / 6e4, to = (d.month ? Date.UTC(y, m, 1) : Date.UTC(y + 1, 0, 1)) / 6e4 - 1;
    const n = await showPeriod(map, from, to, d.month ? `${MES[m]} de ${y}` : String(y), d.month || d.year);
    if (!n) toast('No hay recorridos en ese periodo');
    if (open === 'cronos') setPanel('cronos'); // si mientras cargaba se cambió de panel, no se le devuelve a este
    return;
  }
  if (d.go) {
    if (!goTrip(tripList[+d.go])) toast('Ese viaje no tiene ningún lugar con coordenadas');
    return;
  }
  if (d.tl) {
    const t = tripList[+d.tl], from = t.span?.[0] ?? Date.UTC(t.y, (t.m || 1) - 1, 1) / 6e4, to = t.span?.[1] ?? (t.m ? Date.UTC(t.y, t.m, 1) : Date.UTC(t.y + 1, 0, 1)) / 6e4 - 1;
    if (!(await showPeriod(map, from, to, t.places.join(', ')))) toast('Tu cronología no tiene datos de esas fechas');
    else setPanel('cronos');
    return;
  }
  if (b.id === 'b-export') return download(await db.exportAll(), 'worldbearer-copia.json');
  if (b.id === 'b-trips') return download(await exportTrips(), 'atlas-viajes.json');
  if (b.id === 'b-wipe') {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '¿Seguro? Pulsa otra vez'; return; }
    for (const s of db.STORES) await db.clear(s);
    stopAutoload(); clearCache(); forgetFound(); dropMe(); closePlayer(map); hud(); toast('Datos borrados'); setPanel(null); return;
  }
});
$('#panel-body').addEventListener('input', e => {
  const i = e.target as HTMLInputElement; if (i.id !== 'trip-filter') return;
  const q = norm(i.value), seen = new Set<string>();
  let group = '';
  for (const el of document.querySelectorAll<HTMLElement>('#panel-body > h3, #panel-body > .trip')) {
    if (el.dataset.g) { group = el.dataset.g; continue; }
    el.hidden = !el.dataset.find!.includes(q); if (!el.hidden) seen.add(group);
  }
  for (const h of document.querySelectorAll<HTMLElement>('#panel-body > h3')) h.hidden = !seen.has(h.dataset.g!);
  $('#no-match').hidden = seen.size > 0;
});
$('#panel-body').addEventListener('input', async e => {
  const i = e.target as HTMLInputElement; if (i.id !== 'find') return;
  const q = i.value, box = $('#find-res');
  $('#find-tip').hidden = q.trim().length > 1;
  const rows = await loadPlaces().catch(() => null);
  if (!box.isConnected || i.value !== q) return; // se ha seguido escribiendo
  box.innerHTML = q.trim().length < 2 ? '' : rows ? foundPlaces(searchPlaces(rows, q, 12).filter(p => p.k === 'country' || p.lat != null), placesOf(tripList)) : '<p class="gap">No se pudo cargar la lista de lugares.</p>';
});
// Intro va al primero
$('#panel-body').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as Element).id === 'find') document.querySelector<HTMLButtonElement>('#find-res button')?.click(); });
$('#panel-body').addEventListener('change', async e => {
  const i = e.target as HTMLInputElement;
  if (i.id === 'p-visited') { prefs.visited = i.checked; savePrefs(); showVisited(map, undefined, prefs.visited); }
  if (i.name === 'p-text') { prefs.text = +i.value; savePrefs(); restyle(() => reframe(map)); }
  if (i.id === 'p-calm') { prefs.calm = i.checked; savePrefs(); applyPrefs(); $<HTMLInputElement>('#p-rot').disabled = i.checked; }
  if (i.id === 'p-contrast') { prefs.contrast = i.checked; savePrefs(); restyle(); }
  if (i.id === 'p-safe') { prefs.safe = i.checked; savePrefs(); restyle(); }
  if (i.id === 'p-streets') await switchStreets(map, i.checked);
  if (i.id === 'p-rot') { prefs.rotate = i.checked; savePrefs(); }
  const f = i.files?.[0]; if (!f) return;
  if (i.id === 'f-tl') await doImport(f);
  if (i.id === 'f-trips') await doTrips(f);
  try {
    if (i.id === 'f-restore') { await db.importAll(f); location.reload(); }
  } catch (err) { toast('No se pudo importar: ' + (err as Error).message); }
  i.value = ''; // para poder elegir otra vez el mismo archivo
});

/* ---------- importar (también arrastrando el archivo a la ventana) ---------- */
function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
async function doTrips(f: File) {
  try { toast(`${plural(await importLegacy(f), 'entrada importada', 'entradas importadas')}`); keepData(); await hud(); } catch (err) { toast('No se pudo importar: ' + (err as Error).message); }
}
/** Lo que se suelta en la ventana puede ser la cronología o el archivo de viajes: se mira cómo empieza */
const isTrips = async (f: File) => /"k"\s*:\s*"(city|country|region|home)"/.test(await f.slice(0, 4000).text());

async function doImport(f: File) {
  const p = $('#imp-prog');
  const set = (s: string, x: number) => { if (p) { p.hidden = false; (p.firstElementChild as HTMLElement).style.width = x * 100 + '%'; p.querySelector('span')!.textContent = s; } };
  try {
    const idx = await importTimeline(f, set);
    const n = Object.keys(idx.months).length;
    keepData(); forgetFound();
    toast(`Cronología importada: ${plural(n, 'mes', 'meses')}`); hud();
    setPanel('cronos');
    void foundTrips().then(({ list }) => { if (list.length && open !== 'found') toast(`${plural(list.length, 'viaje encontrado', 'viajes encontrados')} en tu cronología. Está todo en Viajes`); }, () => {});
  } catch (err) { toast('No se pudo importar: ' + (err as Error).message); if (p) p.hidden = true; }
}
window.addEventListener('dragover', e => { e.preventDefault(); $('#drop').hidden = false; });
window.addEventListener('dragleave', (e: DragEvent) => { if (!e.relatedTarget) $('#drop').hidden = true; });
window.addEventListener('drop', (e: DragEvent) => { e.preventDefault(); $('#drop').hidden = true; const f = e.dataTransfer?.files?.[0]; if (f) isTrips(f).then(y => y ? doTrips(f) : doImport(f)); });

/* ---------- cabecera ---------- */
async function hud() {
  const [idx, L, H] = await Promise.all([loadIndex(), trips(), homes()]);
  const nc = new Set(L.flatMap(t => t.countries)).size, nm = Object.keys(idx?.months ?? {}).length;
  setPlaces(map, L); setHomes(map, H); setVisited(map, L, H);
  $('#hud-stats').innerHTML = nm || L.length
    ? `<p>${[L.length && `<span>${plural(L.length, 'viaje', 'viajes')}</span>`, nc && `<span>${plural(nc, 'país', 'países')}</span>`, nm && `<span>${plural(nm, 'mes', 'meses')} de cronología</span>`].filter(Boolean).join('')}</p>`
    : `<p>Tus viajes y tu cronología de Google Maps, sobre el mundo entero.</p><button class="pri" id="b-start">Importar cronología</button>`;
}
$('#hud').addEventListener('click', e => { if ((e.target as Element).closest('#b-start')) setPanel('import'); });
hud();
privateFiles().then(async ({ trips: t, timeline }) => {
  if (t) await doTrips(t);
  if (!timeline) return;
  const idx = await importTimeline(timeline, s => toast(`Cargando tu cronología. ${s}`));
  forgetFound(); toast(`Cronología cargada: ${plural(Object.keys(idx.months).length, 'mes', 'meses')}`); hud();
}).catch(err => toast('No se pudo cargar private/: ' + (err as Error).message));
