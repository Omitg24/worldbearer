import type { Map as MLMap } from 'maplibre-gl';
import { T } from '../ui/i18n';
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
export const formTitle = () => D.kind === 'trip' ? (D.old.length ? T.form.editTrip : T.common.addTrip) : (D.old.length ? T.form.editHome : T.common.addHome);

const year = (id: string, label: string, v?: number, hint = '') => `<label>${label}<input id="${id}" type="number" min="1900" max="2100" inputmode="numeric" placeholder="${hint}" value="${v ?? ''}"></label>`;
const month = (id: string, label: string, v?: number) => `<label>${label}<select id="${id}"><option value="">${T.form.unknown}</option>${MES.slice(1).map((m, i) => `<option value="${i + 1}" ${v === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`;

export function formHtml() {
  const h = D.kind === 'home' ? D.rows[0] : undefined;
  return `<form id="edit" autocomplete="off" novalidate>
    <label>${D.kind === 'trip' ? T.form.whereTrip : T.form.whereHome}<input id="f-q" type="search" role="combobox" aria-expanded="false" aria-controls="f-res" placeholder="${T.find.hint}"></label>
    <div id="f-res"></div>
    <button type="button" class="link" id="f-pick">${T.form.pick}</button>
    <div id="f-rows"></div>
    <div class="pair">${D.kind === 'trip' ? year('f-y', T.form.year, D.y) + month('f-m', T.form.month, D.m)
      : year('f-from', T.form.from, h?.from, T.form.always) + month('f-fm', T.form.month, h?.fm) + year('f-to', T.form.to, h?.to, T.form.today) + month('f-tm', T.form.month, h?.tm)}</div>
    <p id="f-err" role="alert"></p>
    <div class="row"><button type="button" id="f-cancel">${T.form.cancel}</button><button class="pri">${T.form.save}</button></div>
    ${D.old.length ? `<button type="button" class="danger wide" id="f-del">${D.kind === 'trip' ? T.form.delTrip : T.form.delHome}</button>` : ''}
  </form>`;
}

/** Conecta el formulario recién pintado. `done` se llama al terminar; con true si se ha guardado algo. Devuelve cómo dejar de marcar en el mapa */
export function bindForm(map: MLMap, say: (s: string) => void, done: (saved: boolean, kind: Kind) => void) {
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const form = $<HTMLFormElement>('edit'), q = $('f-q'), res = $('f-res'), err = $('f-err');
  let hits: Place[] = [];

  const drawRows = () => {
    $('f-rows').innerHTML = D.rows.map((r, i) => `<fieldset data-i="${i}"><div><input data-f="name" value="${esc(r.name)}" maxlength="80" aria-label="${T.form.name}"><button type="button" class="icon" data-rm aria-label="${T.form.remove(esc(r.name))}">${ICONS.close}</button></div>
      ${D.kind === 'trip' ? `<div><input data-f="d" type="number" min="1" max="999" value="${r.d ?? ''}" placeholder="${T.form.days}" aria-label="${T.form.daysIn(esc(r.name))}"><input data-f="note" value="${esc(r.note ?? '')}" maxlength="200" placeholder="${T.form.note}" aria-label="${T.form.noteOf(esc(r.name))}"></div>` : ''}</fieldset>`).join('');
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
        || (text.trim().length > 1 ? `<p>${T.form.notListed}</p>` : '');
      q.setAttribute('aria-expanded', String(!!hits.length));
    } catch { res.innerHTML = `<p>${T.form.noList}</p>`; }
  };

  let onPick: ((e: any) => void) | null = null;
  const stopPick = () => { if (onPick) map.off('click', onPick); onPick = null; document.body.classList.remove('picking'); };
  $('f-pick').onclick = () => {
    if (onPick) return stopPick();
    document.body.classList.add('picking'); say(T.form.click);
    map.on('click', onPick = async e => {
      stopPick(); if (!form.isConnected) return;
      const { lat, lng } = e.lngLat.wrap(), at = { lat: +lat.toFixed(4), lng: +lng.toFixed(4) };
      const near = await loadPlaces().then(r => nearestPlace(r, lat, lng)).catch(() => undefined);
      if (!near) return say(T.form.noCountry);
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
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = T.common.sure; return; }
    await saveEntries([], D.old.map(e => e.id)); say(T.form.deleted); done(true, D.kind);
  };

  const num = (id: string) => +$(id).value || undefined;
  form.onsubmit = async e => {
    e.preventDefault();
    const fail = (s: string, id: string) => { err.textContent = s; $(id).focus(); };
    if (!D.rows.length) return fail(T.form.noPlace, 'f-q');
    if (D.rows.some(r => !r.name)) return fail(T.form.noName, 'f-q');
    for (const i of form.querySelectorAll<HTMLInputElement>('input[type=number][id]')) if (i.value && !i.checkValidity()) return fail(T.form.badYear, i.id);
    let put: Stored[];
    if (D.kind === 'home') {
      const from = num('f-from'), to = num('f-to'), fm = from && num('f-fm'), tm = to && num('f-tm');
      if (from && to && from * 12 + (fm ?? 1) > to * 12 + (tm ?? 12)) return fail(T.form.backwards, 'f-to');
      const { from: _a, fm: _b, to: _c, tm: _d, ...rest } = D.rows[0];
      put = [{ id: D.old[0]?.id ?? crypto.randomUUID(), t: D.old[0]?.t ?? Date.now(), ...rest, ...(from && { from }), ...(fm && { fm }), ...(to && { to }), ...(tm && { tm }) } as Stored];
      put[0].id = D.old[0]?.id ?? put[0].id;
    } else {
      const y = num('f-y'), m = num('f-m');
      if (!y) return fail(T.form.noYear, 'f-y');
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
    stopPick(); say(T.form.saved); done(true, D.kind);
  };
  drawRows();
  if (!D.old.length) q.focus();
  return stopPick;
}
