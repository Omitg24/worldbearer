import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { THEMES, type ThemeId } from './map/themes';
import { buildStyle } from './map/style';
import { initScenery, setScenery } from './map/scenery';
import { addTimelineLayers } from './timeline/layers';
import { clearCache, importTimeline, loadIndex } from './timeline/data';
import { closePlayer, initPlayer, redrawPlayer, showPeriod } from './timeline/cronos';
import { trips, importLegacy, type Trip } from './trips/model';
import * as db from './store/db';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const MES = ['', 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

let toastTimer = 0;
function toast(msg: string) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t.classList.remove('on'), 3500);
}

/* ---------- ajustes ---------- */
const PREFS_KEY = 'worldbearer-prefs';
const prefs = loadPrefs();
function loadPrefs(): { theme: ThemeId; rotate: boolean } {
  let p: any = null;
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { /* ajustes dañados: se usan los de fábrica */ }
  return {
    theme: Object.hasOwn(THEMES, p?.theme) ? p.theme : 'hologram',
    rotate: typeof p?.rotate === 'boolean' ? p.rotate : !matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

/* ---------- mapa ---------- */
const map = new maplibregl.Map({
  container: 'map',
  style: buildStyle(THEMES[prefs.theme]),
  center: [-4, 30], zoom: 1.4,
  attributionControl: false,
  maxPitch: 70,
});
// a la izquierda: a la derecha la taparía el panel, y es obligatorio que se vea
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
(window as any).map = map; // útil en la consola

map.on('style.load', () => { addTimelineLayers(map, THEMES[prefs.theme]); redrawPlayer(map); });
initScenery(map);
initPlayer(map);

function applyTheme(id: ThemeId) {
  prefs.theme = id; savePrefs();
  document.body.dataset.theme = id;
  map.setStyle(buildStyle(THEMES[id]));   // style.load vuelve a añadir las capas de la cronología
  setScenery(THEMES[id]);
}
document.body.dataset.theme = prefs.theme;
setScenery(THEMES[prefs.theme]);

// giro lento del globo mientras no tocas nada
let lastTouch = 0, lastSpin = 0;
for (const ev of ['mousedown', 'wheel', 'touchstart', 'keydown']) window.addEventListener(ev, () => { lastTouch = performance.now(); }, { passive: true });
(function spin(now = 0) {
  const dt = Math.min(0.1, (now - lastSpin) / 1000); lastSpin = now;
  if (prefs.rotate && performance.now() - lastTouch > 8000 && map.getZoom() < 4 && !map.isMoving() && $('#player').hidden) {
    const c = map.getCenter(); map.jumpTo({ center: [c.lng + 1.8 * dt, c.lat] });
  }
  requestAnimationFrame(spin);
})();

/* ---------- paneles ---------- */
type PanelId = 'trips' | 'cronos' | 'import' | 'settings';
let open: PanelId | null = null;
const TITLES: Record<PanelId, string> = { trips: 'Viajes', cronos: 'Cronos', import: 'Importar', settings: 'Ajustes' };

async function openPanel(id: PanelId | null) {
  open = open === id ? null : id;
  for (const b of document.querySelectorAll<HTMLElement>('#dock button')) b.setAttribute('aria-pressed', String(b.dataset.panel === open));
  $('#panel').hidden = !open;
  if (!open) return;
  $('#panel-title').textContent = TITLES[id!];
  const html = await RENDER[id!]();
  if (open === id) $('#panel-body').innerHTML = html; // pudo cambiarse de panel mientras cargaba
}
document.querySelectorAll<HTMLElement>('#dock button').forEach(b => b.onclick = () => openPanel(b.dataset.panel as PanelId));
$('#panel-close').onclick = () => openPanel(null);
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; // Ctrl+C es copiar, no abrir Cronos
  if (e.target instanceof Element && e.target.closest('input:not([type=checkbox]),select,textarea')) return;
  const k = ({ v: 'trips', c: 'cronos', i: 'import', a: 'settings' } as Record<string, PanelId>)[e.key.toLowerCase()];
  if (k) openPanel(k);
  if (e.key === 'Escape') openPanel(null);
});

let tripList: Trip[] = []; // los que se ven en el panel, en el mismo orden

const RENDER: Record<PanelId, () => Promise<string>> = {
  async trips() {
    const L = tripList = await trips();
    if (!L.length) return `<p class="empty">Aún no hay viajes. Puedes importar los del atlas antiguo en <b>Importar</b>.</p>`;
    let y = 0, h = `<p class="meta">${plural(L.length, 'viaje', 'viajes')}</p>`;
    L.forEach((t, i) => {
      if (t.y !== y) { y = t.y; h += `<h3>${esc(y)}</h3>`; }
      h += `<div class="it" data-trip="${i}"><b>${esc((t.places.length ? t.places : t.countries).slice(0, 4).join(' · '))}</b>
        <small>${MES[t.m] ? MES[t.m] + ' ' : ''}${esc(t.y)}${t.days ? ' · ' + esc(plural(t.days, 'día', 'días')) : ''}</small>
        <div class="acts"><button data-go="${i}">Ver en el mapa</button><button data-tl="${i}">Ver cronología</button></div></div>`;
    });
    return h;
  },
  async cronos() {
    const idx = await loadIndex();
    if (!idx) return `<p class="empty">Todavía no hay cronología. Importa tu <b>Cronología.json</b> desde <b>Importar</b>.</p>`;
    const ks = Object.keys(idx.months).filter(k => /^\d{4}-\d{2}$/.test(k)).sort(), years = [...new Set(ks.map(k => k.slice(0, 4)))].reverse();
    return `<p class="meta">${plural(ks.length, 'mes', 'meses')}, de ${esc(ks[0])} a ${esc(ks[ks.length - 1])} · ${esc(idx.from)}</p>` + years.map(y =>
      `<h3>${y}</h3><div class="months">${Array.from({ length: 12 }, (_, i) => {
        const k = `${y}-${String(i + 1).padStart(2, '0')}`, has = idx.months[k];
        return `<button data-month="${k}" ${has ? '' : 'disabled'}>${MES[i + 1].slice(0, 3)}</button>`;
      }).join('')}</div><button class="wide" data-year="${y}">Todo ${y}</button>`).join('');
  },
  async import() {
    return `<p>Tu cronología se procesa <b>en tu equipo</b>: no se sube a ningún sitio.</p>
      <label class="file">Cronología de Google Maps (.json)<input type="file" id="f-tl" accept=".json,application/json"></label>
      <p class="meta">En el móvil: Google Maps → tu foto → Cronología → ⋮ → Ajustes de ubicación y privacidad → Exportar datos de Cronología.</p>
      <div id="imp-prog" class="prog" hidden><div></div><span></span></div>
      <h3>Viajes del atlas antiguo</h3>
      <label class="file">Viajes (.json)<input type="file" id="f-trips" accept=".json"></label>
      <h3>Copia de seguridad</h3>
      <div class="row"><button id="b-export">Exportar mis datos</button><label class="file inline">Restaurar<input type="file" id="f-restore" accept=".json"></label></div>`;
  },
  async settings() {
    return `<h3>Tema</h3><div class="seg">${Object.values(THEMES).map(t =>
      `<button data-theme="${t.id}" aria-pressed="${t.id === prefs.theme}">${t.name}</button>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="p-rot" ${prefs.rotate ? 'checked' : ''}> Girar el globo cuando no lo toco</label>
      <h3>Datos</h3><button id="b-wipe" class="danger">Borrar todos mis datos de este equipo</button>`;
  },
};

$('#panel-body').addEventListener('click', async e => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.theme) { applyTheme(d.theme as ThemeId); open = null; openPanel('settings'); return; }
  if (d.month || d.year) {
    const [y, m] = (d.month || d.year + '-01').split('-').map(Number), from = Date.UTC(y, m - 1, 1) / 6e4, to = (d.month ? Date.UTC(y, m, 1) : Date.UTC(y + 1, 0, 1)) / 6e4 - 1;
    const n = await showPeriod(map, from, to, d.month ? `${MES[m]} ${y}` : String(y));
    if (!n) toast('No hay recorridos en ese periodo');
    return;
  }
  if (d.go) {
    const at = tripList[+d.go].entries.find(x => x.lat != null && x.lng != null);
    if (at) map.flyTo({ center: [at.lng!, at.lat!], zoom: 9 }); else toast('Ese viaje no tiene ningún lugar con coordenadas');
    return;
  }
  if (d.tl) {
    const t = tripList[+d.tl], from = Date.UTC(t.y, (t.m || 1) - 1, 1) / 6e4, to = (t.m ? Date.UTC(t.y, t.m, 1) : Date.UTC(t.y + 1, 0, 1)) / 6e4 - 1;
    if (!(await showPeriod(map, from, to, t.places.join(' · ')))) toast('Tu cronología no tiene datos de esas fechas');
    else openPanel(null);
    return;
  }
  if (b.id === 'b-export') {
    const a = document.createElement('a'); a.href = URL.createObjectURL(await db.exportAll()); a.download = 'worldbearer-copia.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000); return;
  }
  if (b.id === 'b-wipe') {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '¿Seguro? Pulsa otra vez'; return; }
    for (const s of db.STORES) await db.clear(s);
    clearCache(); closePlayer(map); hud(); toast('Datos borrados'); openPanel(null); return;
  }
});
$('#panel-body').addEventListener('change', async e => {
  const i = e.target as HTMLInputElement;
  if (i.id === 'p-rot') { prefs.rotate = i.checked; savePrefs(); }
  const f = i.files?.[0]; if (!f) return;
  if (i.id === 'f-tl') await doImport(f);
  try {
    if (i.id === 'f-trips') { toast(`${plural(await importLegacy(f), 'entrada importada', 'entradas importadas')}`); hud(); }
    if (i.id === 'f-restore') { await db.importAll(f); location.reload(); }
  } catch (err) { toast('No se pudo importar: ' + (err as Error).message); }
  i.value = ''; // para poder elegir otra vez el mismo archivo
});

/* ---------- importar (también arrastrando el archivo a la ventana) ---------- */
async function doImport(f: File) {
  const p = $('#imp-prog');
  const set = (s: string, x: number) => { if (p) { p.hidden = false; (p.firstElementChild as HTMLElement).style.width = x * 100 + '%'; p.querySelector('span')!.textContent = s; } };
  try {
    const idx = await importTimeline(f, set);
    const n = Object.keys(idx.months).length;
    toast(`Cronología importada: ${plural(n, 'mes', 'meses')}`); hud();
    open = null; openPanel('cronos');
  } catch (err) { toast('No se pudo importar: ' + (err as Error).message); if (p) p.hidden = true; }
}
window.addEventListener('dragover', e => { e.preventDefault(); $('#drop').hidden = false; });
window.addEventListener('dragleave', (e: DragEvent) => { if (!e.relatedTarget) $('#drop').hidden = true; });
window.addEventListener('drop', (e: DragEvent) => { e.preventDefault(); $('#drop').hidden = true; const f = e.dataTransfer?.files?.[0]; if (f) doImport(f); });

/* ---------- cabecera ---------- */
async function hud() {
  const [idx, L] = await Promise.all([loadIndex(), trips()]);
  const nc = new Set(L.flatMap(t => t.countries)).size, nm = Object.keys(idx?.months ?? {}).length;
  $('#hud-stats').innerHTML = idx || L.length
    ? `<span><b>${L.length}</b> ${L.length === 1 ? 'viaje' : 'viajes'}</span><span><b>${nc}</b> ${nc === 1 ? 'país' : 'países'}</span>${idx ? `<span><b>${nm}</b> ${nm === 1 ? 'mes' : 'meses'} de cronología</span>` : ''}`
    : 'Arrastra tu Cronología.json aquí o pulsa <b>Importar</b>';
}
hud();
