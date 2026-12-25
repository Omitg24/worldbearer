import { credits } from './credits';
import { installHtml } from './install';
import { THEMES } from '../map/themes';
import { TEXT_SIZES, type Prefs } from './prefs';
import { MODES, type Mode, type TimelineIndex } from '../timeline/types';
import { homeAt, homeWhen, type Home } from '../trips/homes';
import type { placesOf, Trip } from '../trips/model';
import { norm, type Place } from '../trips/places';
import { ICONS } from './icons';
import type { Proposal } from '../trips/detect';
import { countryName, esc, MES, num, plural } from './text';

/** HTML de los paneles. Solo pinta: los clics se atienden en main.ts. */
export type Tab = 'trips' | 'places' | 'homes';
const TABS: [Tab, string][] = [['trips', 'Viajes'], ['places', 'Lugares'], ['homes', 'Casas']];
const tabs = (on: Tab) => `<div class="tabs" role="group" aria-label="Qué ver">${TABS.map(([id, n]) => `<button data-tab="${id}" aria-pressed="${id === on}">${n}</button>`).join('')}</div>`;
const search = (hint: string) => `<input id="trip-filter" type="search" placeholder="${hint}" aria-label="${hint}">`;
const noMatch = `<p id="no-match" hidden>Nada coincide con la búsqueda.</p>`;

export function tripsPanel(L: Trip[]) {
  const top = tabs('trips') + `<button class="wide pri" data-new="trip">Añadir viaje</button><div id="found" hidden></div>`;
  if (!L.length) return `${top}<p class="gap">Aún no hay viajes apuntados. Si tienes un archivo con ellos, impórtalo.</p><button class="wide" data-open="import">Importar viajes</button>`;
  let y: number | null = null;
  return top + search('Buscar lugar, país o año') + L.map((t, i) => {
    const cc = t.countries.map(countryName), title = (t.places.length ? t.places : cc).slice(0, 4).join(', ') + (t.places.length > 4 ? ` y ${t.places.length - 4} más` : '');
    const when = [MES[t.m] ?? '', t.days ? plural(t.days, 'día', 'días') : ''].filter(Boolean).join(', ');
    const head = t.y !== y ? `<h3 data-g="${esc(y = t.y)}">${esc(t.y)}<button class="link" data-recap="${esc(t.y)}" aria-label="Resumen de ${esc(t.y)}">Resumen</button></h3>` : '';
    return `${head}<div class="trip" data-find="${esc(norm([...t.places, ...cc, t.y, MES[t.m] ?? ''].join(' ')))}">
      <button class="go" data-go="${i}" title="Ver en el mapa"><b>${esc(title)}</b><small>${esc(cc.join(', '))}${when ? `<span>${esc(when)}</span>` : ''}</small></button>
      <button class="icon" data-tl="${i}" title="Ver cronología" aria-label="Ver cronología">${ICONS.cronos}</button><button class="icon" data-edit="${i}" title="Editar" aria-label="Editar ${esc(title)}">${ICONS.edit}</button></div>`;
  }).join('') + noMatch;
}

const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
/** Viajes que salen de la cronología y aún no están apuntados */
export function foundPanel(L: Proposal[], usual: string[]) {
  const habit = usual.length ? `<p class="gap">No cuento las escapadas a ${esc(new Intl.ListFormat('es').format(usual.slice(0, 5)))}: vas tan a menudo que parece parte de tu día a día. Si alguna fue un viaje, añádela a mano.</p>` : '';
  if (!L.length) return `<p>No queda ningún viaje por revisar.</p>${habit}<button class="wide" data-open="trips">Volver a mis viajes</button>`;
  return `<p>Son las veces que dormiste lejos de casa. Pulsa una para verla en Cronos, y añade solo las que quieras.</p>
    <button class="wide pri" data-accept="all">${L.length > 1 ? `Añadir los ${L.length}` : 'Añadirlo'}</button>` + L.map((p, i) => {
      const title = p.add.map(a => a.name), old = p.trip && (p.trip.places[0] ?? countryName(p.trip.countries[0]));
      return `<div class="trip"><button class="go" data-found="${i}" title="Ver cronología"><b>${old ? `${esc(old)}: falta ` : ''}${esc(title.slice(0, 4).join(', '))}${title.length > 4 ? ` y ${title.length - 4} más` : ''}</b><small>${esc(DAY.formatRange(p.t0 * 6e4, p.t1 * 6e4))}<span>${plural(p.nights, 'noche', 'noches')}</span></small></button>
        <button class="icon" data-accept="${i}" title="${old ? 'Completar el viaje' : 'Añadir a mis viajes'}" aria-label="Añadir ${esc(title[0])}">${ICONS.add}</button><button class="icon" data-dismiss="${i}" title="Descartar" aria-label="Descartar ${esc(title[0])}">${ICONS.close}</button></div>`;
    }).join('') + habit;
}

export function placesPanel(L: ReturnType<typeof placesOf>) {
  if (!L.length) return `${tabs('places')}<p class="gap">Aquí verás cada sitio en el que has estado, agrupado por país.</p>`;
  return tabs('places') + search('Buscar lugar o país') + L.map(c => {
    const n = countryName(c.cc);
    return `<h3 data-g="${esc(n)}">${esc(n)}<small>${plural(c.trips, 'viaje', 'viajes')}</small></h3>` + c.places.map(p => {
      const at = p.lat != null && p.lng != null, years = [...new Set(p.years)].sort((a, b) => a - b).join(', ');
      return `<div class="trip" data-find="${esc(norm(`${p.name} ${n} ${years}`))}"><button class="go" ${at ? `data-at="${p.lat},${p.lng}" title="Ver en el mapa"` : 'disabled'}><b>${esc(p.name)}</b><small>${esc(years)}${p.years.length > 1 ? `<span>${p.years.length} veces</span>` : ''}</small></button></div>`;
    }).join('');
  }).join('') + noMatch;
}

export function homesPanel(L: Home[]) {
  return tabs('homes') + `<button class="wide pri" data-new="home">Añadir casa</button>` + (L.length
    ? `<ol class="homes">${L.map((h, i) => `<li class="trip"><button class="go" data-home="${i}" title="Ver en el mapa"><b>${esc(h.name)}</b><small>${esc(homeWhen(h))}</small></button><button class="icon" data-edit-home="${i}" title="Editar" aria-label="Editar ${esc(h.name)}">${ICONS.edit}</button></li>`).join('')}</ol>
      <p>La ciudad en la que vivías en cada momento no cuenta como destino de tus viajes.</p>`
    : `<p class="gap">Apunta dónde has vivido y desde cuándo. Se marca en el globo y en Cronos, y tu día a día deja de contar como viaje.</p>`);
}

export type Summary = { label: string; km: Record<Mode, number>; days: number } | null;

export function cronosPanel(idx: TimelineIndex | undefined, sel: string, sum: Summary, homes: Home[] = []) {
  const who = [...new Set(homes.map(h => h.name))], tint = (h?: Home) => h ? `--h:var(--home-${who.indexOf(h.name) % 3 + 1})` : '';
  const ks = Object.keys(idx?.months ?? {}).filter(k => /^\d{4}-\d{2}$/.test(k)).sort();
  if (!idx || !ks.length) return `<p>Importa tu cronología de Google Maps para volver a recorrer cualquier mes.</p><button class="wide pri" data-open="import">Importar cronología</button>`;
  // intensidad por cantidad de datos, en escala logarítmica: unos pocos meses tienen muchísimos puntos
  const amount = (k: string) => { const c = idx.months[k]; return c ? Math.log1p(c[0] + c[1] + c[2]) : 0; }, max = Math.max(...ks.map(amount));
  const first = +ks[0].slice(0, 4), last = +ks.at(-1)!.slice(0, 4);
  let rows = '';
  for (let y = last; y >= first; y--) {
    rows += `<button class="yr" data-year="${y}" aria-pressed="${sel === String(y)}" title="Ver todo ${y}">${y}</button>`;
    for (let m = 1; m <= 12; m++) {
      const k = `${y}-${String(m).padStart(2, '0')}`, a = amount(k), h = homeAt(homes, y, m), where = h ? `, vivías en ${esc(h.name)}` : '';
      rows += a ? `<button class="mo" data-month="${k}" aria-pressed="${sel === k}" style="--a:${(0.15 + 0.85 * (a / max) ** 3).toFixed(2)};${tint(h)}" title="${MES[m]} ${y}${where}" aria-label="${MES[m]} ${y}"></button>`
        : `<i class="mo" style="${tint(h)}"></i>`;
    }
  }
  return `<p>Elige un mes, o pulsa un año para verlo entero.</p>
    <div class="cal"><span></span>${MES.slice(1).map(m => `<span aria-hidden="true">${m[0]}</span>`).join('')}${rows}</div>
    ${who.length ? `<div class="legend">${who.map(n => `<span><i style="background:var(--home-${who.indexOf(n) % 3 + 1})"></i>Vivías en ${esc(n)}</span>`).join('')}</div>` : ''}
    <div id="cr-sum">${summaryHtml(sum)}</div>${sel ? `<button class="wide" data-recap="${sel.slice(0, 4)}">Resumen de ${sel.slice(0, 4)}</button>` : ''}`;
}

export function summaryHtml(s: Summary) {
  const all = Object.entries(MODES) as [Mode, string][];
  if (!s) return `<div class="legend">${all.map(([m, n]) => `<span><i class="tr-${m}"></i>${n}</span>`).join('')}</div>`;
  const L = all.filter(([m]) => m !== 'other' && s.km[m] >= 0.5), max = Math.max(...L.map(([m]) => s.km[m]));
  return `<h3>${esc(s.label)}</h3><p>${plural(s.days, 'día con recorridos', 'días con recorridos')}</p><dl class="bars">${L.map(([m, n]) =>
    `<dt>${n}</dt><dd><i class="tr-${m}" style="width:${Math.max(1, s.km[m] / max * 100).toFixed(1)}%"></i></dd><dd>${num(s.km[m])} km</dd>`).join('')}</dl>`;
}

export const importPanel = () => `
  <div class="row"><button data-new="trip">Añadir viaje</button><button data-new="home">Añadir casa</button></div>
  <h3>Cronología</h3>
  <label class="file pri"><b>Elegir cronología</b><span>El archivo .json que exporta Google Maps. También puedes soltarlo en la ventana.</span><input type="file" id="f-tl" accept=".json,application/json"></label>
  <div id="imp-prog" class="prog" role="status" hidden><div></div><span></span></div>
  <h3>Cómo conseguirla en el móvil</h3>
  <ol><li>Abre Google Maps, toca tu foto y entra en <b>Tu cronología</b>.</li><li>Abre el menú ⋮ y <b>Ajustes de ubicación y privacidad</b>.</li><li>Toca <b>Exportar datos de Cronología</b> y pasa el archivo a este equipo.</li></ol>
  <p>Todo se procesa aquí. Tu cronología no se sube a ningún sitio.</p>
  <h3>Archivo de viajes y casas</h3>
  <div class="row"><label class="file"><b>Importar viajes</b><input type="file" id="f-trips" accept=".json"></label><button id="b-trips">Exportar viajes</button></div>
  <p>El archivo exportado tiene el mismo formato que el que importas, con todo lo que hayas añadido o corregido.</p>
  <h3>Copia de seguridad</h3>
  <div class="row"><button id="b-export">Guardar copia</button><label class="file"><b>Restaurar copia</b><input type="file" id="f-restore" accept=".json"></label></div>`;

/** Capturas de cada tema: scripts/previews.mjs */
const PREVIEW = import.meta.glob<string>('../assets/themes/*.webp', { eager: true, import: 'default' });
/** Cada tarjeta lleva `data-theme`, así que se pinta con los colores de su tema */
export const themesPanel = (now: string) => `<div id="themes" role="group" aria-label="Tema">${Object.values(THEMES).map(t =>
  `<button data-theme="${t.id}" aria-pressed="${t.id === now}"><img src="${PREVIEW[`../assets/themes/${t.id}.webp`]}" alt="" width="696" height="392"><span>${t.name}<small>${t.about}</small></span></button>`).join('')}</div>${credits()}`;

/** Buscar cualquier sitio del mundo y volar hasta él */
export const findPanel = (trips: number) => `<input id="find" type="search" placeholder="Ciudad, provincia o país" aria-label="Buscar un lugar" autocomplete="off">
  <div id="find-res"></div><p id="find-tip" class="gap">Busca cualquier sitio del mundo. La búsqueda se hace en este equipo.</p>
  ${trips ? `<button class="wide" id="b-random">Llévame a un viaje al azar</button>` : ''}`;
export const foundPlaces = (L: Place[], seen: ReturnType<typeof placesOf>) => L.map(p => {
  const c = seen.find(x => x.cc === p.cc), n = p.k === 'country' ? c?.trips ?? 0 : p.k === 'city' ? c?.places.find(x => norm(x.name) === norm(p.name))?.years.length ?? 0 : 0;
  return `<div class="trip"><button class="go" ${p.k === 'country' ? `data-country="${esc(p.cc)}"` : `data-at="${p.lat},${p.lng}"`} title="Ver en el mapa"><b>${esc(p.name)}</b><small>${esc(p.hint)}${n ? `<span>Has ido ${plural(n, 'vez', 'veces')}</span>` : ''}</small></button></div>`;
}).join('') || '<p class="gap">No encuentro ese sitio. Prueba con otro nombre.</p>';

const check = (id: string, on: boolean, name: string, more = '', off = false) =>
  `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${name}${more && `<small>${more}</small>`}</span></label>`;

export const settingsPanel = (p: Prefs, calm: boolean, contrast: boolean, streets: boolean) => `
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
