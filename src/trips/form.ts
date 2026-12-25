import type { Map as MLMap } from 'maplibre-gl';
import { esc, MES } from '../ui/text';
import { ICONS } from '../ui/icons';
import { saveEntries, type Entry, type Stored, type Trip } from './model';
import { loadPlaces, nearestPlace, searchPlaces, type Place } from './places';

/** Formulario para apuntar o corregir un viaje (varios lugares) o una casa (uno solo, con desde y hasta). */
type Kind = 'trip' | 'home';
type Row = Partial<Stored> & Pick<Entry, 'k' | 'name' | 'cc'>;
interface Draft { kind: Kind; old: Stored[]; rows: Row[]; y?: number; m?: number }

let D: Draft = { kind: 'trip', old: [], rows: [] };
export const editTrip = (t?: Trip) => { D = { kind: 'trip', old: t?.entries ?? [], rows: (t?.entries ?? []).map(e => ({ ...e })), y: t ? t.y : new Date().getFullYear(), m: t?.m || undefined }; };
export const editHome = (h?: Stored) => { D = { kind: 'home', old: h ? [h] : [], rows: h ? [{ ...h }] : [] }; };
export const formTitle = () => `${D.old.length ? 'Editar' : 'Añadir'} ${D.kind === 'trip' ? 'viaje' : 'casa'}`;

const year = (id: string, label: string, v?: number, hint = '') => `<label>${label}<input id="${id}" type="number" min="1900" max="2100" inputmode="numeric" placeholder="${hint}" value="${v ?? ''}"></label>`;
const month = (id: string, label: string, v?: number) => `<label>${label}<select id="${id}"><option value="">No lo sé</option>${MES.slice(1).map((m, i) => `<option value="${i + 1}" ${v === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`;

export function formHtml() {
  const h = D.kind === 'home' ? D.rows[0] : undefined;
  return `<form id="edit" autocomplete="off" novalidate>
    <label>${D.kind === 'trip' ? '¿Dónde estuviste?' : '¿Dónde vivías?'}<input id="f-q" type="search" role="combobox" aria-expanded="false" aria-controls="f-res" placeholder="Ciudad, provincia o país"></label>
    <div id="f-res"></div>
    <button type="button" class="link" id="f-pick">Marcarlo en el mapa</button>
    <div id="f-rows"></div>
    <div class="pair">${D.kind === 'trip' ? year('f-y', 'Año', D.y) + month('f-m', 'Mes', D.m)
      : year('f-from', 'Desde el año', h?.from, 'Siempre') + month('f-fm', 'Mes', h?.fm) + year('f-to', 'Hasta el año', h?.to, 'Hoy') + month('f-tm', 'Mes', h?.tm)}</div>
    <p id="f-err" role="alert"></p>
    <div class="row"><button type="button" id="f-cancel">Cancelar</button><button class="pri">Guardar</button></div>
    ${D.old.length ? `<button type="button" class="danger wide" id="f-del">Borrar ${D.kind === 'trip' ? 'este viaje' : 'esta casa'}</button>` : ''}
  </form>`;
}

/** Conecta el formulario recién pintado. `done` se llama al terminar; con true si se ha guardado algo */
export function bindForm(map: MLMap, say: (s: string) => void, done: (saved: boolean, kind: Kind) => void) {
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const form = $<HTMLFormElement>('edit'), q = $('f-q'), res = $('f-res'), err = $('f-err');
  let hits: Place[] = [];

  const drawRows = () => {
    $('f-rows').innerHTML = D.rows.map((r, i) => `<fieldset data-i="${i}"><div><input data-f="name" value="${esc(r.name)}" maxlength="80" aria-label="Nombre del lugar"><button type="button" class="icon" data-rm aria-label="Quitar ${esc(r.name)}">${ICONS.close}</button></div>
      ${D.kind === 'trip' ? `<div><input data-f="d" type="number" min="1" max="999" value="${r.d ?? ''}" placeholder="Días" aria-label="Días en ${esc(r.name)}"><input data-f="note" value="${esc(r.note ?? '')}" maxlength="200" placeholder="Nota" aria-label="Nota de ${esc(r.name)}"></div>` : ''}</fieldset>`).join('');
  };
  const add = (p: Place) => {
    const { hint: _, ...e } = p, row: Row = D.kind === 'home' ? { ...e, k: 'home', lvl: p.k } : e;
    if (D.kind === 'home') D.rows = [{ ...row, note: D.rows[0]?.note }]; else D.rows.push(row);
    hits = []; q.value = ''; res.innerHTML = ''; q.setAttribute('aria-expanded', 'false'); err.textContent = '';
    drawRows(); q.focus();
  };
  const search = async () => {
    const text = q.value;
    try {
      const rows = await loadPlaces();
      if (text !== q.value) return; // ya se ha seguido escribiendo
      hits = searchPlaces(rows, text);
      res.innerHTML = hits.map((p, i) => `<button type="button" data-hit="${i}"><b>${esc(p.name)}</b><small>${esc(p.hint)}</small></button>`).join('')
        || (text.trim().length > 1 ? '<p>No aparece en la lista. Márcalo en el mapa y ponle nombre.</p>' : '');
      q.setAttribute('aria-expanded', String(!!hits.length));
    } catch { res.innerHTML = '<p>No se ha podido cargar la lista de lugares. Márcalo en el mapa.</p>'; }
  };

  let onPick: ((e: any) => void) | null = null;
  const stopPick = () => { if (onPick) map.off('click', onPick); onPick = null; document.body.classList.remove('picking'); };
  $('f-pick').onclick = () => {
    if (onPick) return stopPick();
    document.body.classList.add('picking'); say('Haz clic en el mapa, en el sitio exacto');
    map.on('click', onPick = async e => {
      stopPick(); if (!form.isConnected) return;
      const { lat, lng } = e.lngLat.wrap(), at = { lat: +lat.toFixed(4), lng: +lng.toFixed(4) };
      const near = await loadPlaces().then(r => nearestPlace(r, lat, lng)).catch(() => undefined);
      if (!near) return say('No se ha podido saber en qué país está ese punto');
      add({ ...near, ...at });
    });
  };

  q.oninput = search; void loadPlaces().catch(() => {}); // se va cargando mientras se empieza a escribir
  q.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); if (hits[0]) add(hits[0]); }
    if (e.key === 'ArrowDown') { e.preventDefault(); res.querySelector('button')?.focus(); }
  };
  res.onkeydown = e => {
    const at = document.activeElement, to = e.key === 'ArrowDown' ? at?.nextElementSibling : e.key === 'ArrowUp' ? at?.previousElementSibling ?? q : null;
    if (to) { e.preventDefault(); (to as HTMLElement).focus(); }
  };
  res.onclick = e => { const b = (e.target as Element).closest<HTMLElement>('[data-hit]'); if (b) add(hits[+b.dataset.hit!]); };
  $('f-rows').oninput = e => {
    const i = e.target as HTMLInputElement, r = D.rows[+i.closest<HTMLElement>('fieldset')!.dataset.i!], f = i.dataset.f as 'name' | 'd' | 'note', v = i.value.trim();
    if (f === 'name') r.name = v; else if (!v) delete r[f]; else if (f === 'd') r.d = Math.max(1, Math.round(+v)); else r.note = v;
  };
  $('f-rows').onclick = e => { const b = (e.target as Element).closest('[data-rm]'); if (!b) return; D.rows.splice(+b.closest<HTMLElement>('fieldset')!.dataset.i!, 1); drawRows(); };
  $('f-cancel').onclick = () => { stopPick(); done(false, D.kind); };
  const del = $<HTMLButtonElement>('f-del');
  if (del) del.onclick = async () => {
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = '¿Seguro? Pulsa otra vez'; return; }
    await saveEntries([], D.old.map(e => e.id)); say('Borrado'); done(true, D.kind);
  };

  const num = (id: string) => +$(id).value || undefined;
  form.onsubmit = async e => {
    e.preventDefault();
    const fail = (s: string, id: string) => { err.textContent = s; $(id).focus(); };
    if (!D.rows.length) return fail('Falta el lugar: búscalo arriba y elígelo de la lista.', 'f-q');
    if (D.rows.some(r => !r.name)) return fail('Hay un lugar sin nombre.', 'f-q');
    for (const i of form.querySelectorAll<HTMLInputElement>('input[type=number][id]')) if (i.value && !i.checkValidity()) return fail('El año tiene que estar entre 1900 y 2100.', i.id);
    let put: Stored[];
    if (D.kind === 'home') {
      const from = num('f-from'), to = num('f-to'), fm = from && num('f-fm'), tm = to && num('f-tm');
      if (from && to && from * 12 + (fm ?? 1) > to * 12 + (tm ?? 12)) return fail('La fecha de salida es anterior a la de llegada.', 'f-to');
      const { from: _a, fm: _b, to: _c, tm: _d, ...rest } = D.rows[0];
      put = [{ id: D.old[0]?.id ?? crypto.randomUUID(), t: D.old[0]?.t ?? Date.now(), ...rest, ...(from && { from }), ...(fm && { fm }), ...(to && { to }), ...(tm && { tm }) } as Stored];
      put[0].id = D.old[0]?.id ?? put[0].id;
    } else {
      const y = num('f-y'), m = num('f-m');
      if (!y) return fail('Pon al menos el año.', 'f-y');
      const trip = D.old.find(o => o.trip)?.trip ?? crypto.randomUUID(), moved = y !== D.y || m !== D.m || !D.old.length;
      put = D.rows.map((r, i) => {
        const o = { id: crypto.randomUUID(), t: Date.now() + i, trip, ...r } as Stored;
        // si no se ha tocado la fecha, cada lugar conserva la suya: un viaje puede pasar de un mes a otro
        if (moved || !r.id) { o.y = y; if (m) o.m = m; else delete o.m; delete o.t0; delete o.t1; }
        return o;
      });
    }
    for (const o of put) if (!o.note) delete o.note;
    const keep = new Set(put.map(o => o.id));
    await saveEntries(put, D.old.map(o => o.id).filter(id => !keep.has(id)));
    stopPick(); say('Guardado'); done(true, D.kind);
  };
  drawRows();
  if (!D.old.length) q.focus();
}
