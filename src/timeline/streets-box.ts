import { $ } from '../ui/dom';
import { T } from '../ui/i18n';
import { plural } from '../ui/text';
import { monthsToRebuild } from './data';
import { asked, rebuildStreets, setStreets, stopStreets, streetsOn } from './streets';

/**
 * «Por las calles»: el botón del reproductor y su recuadro, que pide permiso, cuenta cómo va y avisa si falla. No sabe
 * nada de la reproducción: solo pregunta qué periodo hay y pide que se vuelva a dibujar.
 */
export interface StreetsHost {
  /** El periodo abierto; `load` cambia con cada uno, para descartar lo que llega tarde */
  period(): { from: number; to: number; load: number } | null;
  /** Vuelve a leer los recorridos del periodo y los cambia sin mover nada más */
  swap(): Promise<void>;
}
export type StreetsBox = ReturnType<typeof createStreetsBox>;

/** Más meses que estos no se descargan sin preguntar: son muchas peticiones a un servidor que es de todos */
const MANY = 3;

export function createStreetsBox(host: StreetsHost) {
  function box(html: string) {
    if (html) $('#toast').classList.remove('on'); // se pondría encima
    const el = $('#streets'); el.hidden = !html; el.innerHTML = html; $('#pl-streets').setAttribute('aria-pressed', String(streetsOn()));
    const c = $<HTMLInputElement>('#p-streets'); if (c) c.checked = streetsOn(); // el mismo interruptor, en Ajustes
  }

  /** Los meses que faltan del periodo, o null si no hay nada que hacer o ya se ha pedido otro */
  async function pending() {
    const p = host.period(); if (!p || !streetsOn()) return null;
    const months = await monthsToRebuild(p.from, p.to);
    return host.period()?.load === p.load && streetsOn() ? { months, current: () => host.period()?.load === p.load } : null;
  }

  async function resume() {
    const p = await pending(); if (!p) return;
    if (p.months.length <= MANY) return rebuild();
    box(`<p>${T.streets.missing(plural(p.months.length, 'month'))}</p><div class="row"><button class="pri" data-streets="go">${T.streets.download}</button><button data-streets="no">${T.streets.later}</button></div>`);
  }

  /** Pone sobre las calles el periodo que se ve. Mientras trabaja se puede seguir usando todo */
  async function rebuild() {
    const p = await pending(); if (!p) return;
    if (!p.months.length) return box('');
    box(`<p></p><div class="prog"><div></div></div><div class="row"><button data-streets="stop">${T.streets.stop}</button></div>`);
    const says = $('#streets p'), bar = $('#streets .prog div');
    try {
      await rebuildStreets(p.months, m => {
        says.textContent = (m.stage === 'download' ? T.streets.downloading : T.streets.placing) + (m.of > 1 ? T.streets.monthOf(m.month, m.of) : '');
        bar.style.transform = `scaleX(${(m.month - 1 + (m.stage === 'download' ? 0.8 * m.pct : 0.8 + 0.2 * m.pct)) / m.of})`;
      });
      if (p.current()) { box(''); await host.swap(); }
    } catch {
      if (!p.current()) return;
      await host.swap(); // lo que diera tiempo
      box(`<p>${T.streets.failed}</p><div class="row"><button data-streets="retry" class="pri">${T.streets.retry}</button><button data-streets="off">${T.streets.leave}</button></div>`);
    }
  }

  async function set(on: boolean) {
    setStreets(on); box('');
    if (!host.period()) return;
    await host.swap(); if (on) await resume();
  }
  async function ask() {
    if (streetsOn() || asked()) return set(!streetsOn());
    box(`<b>${T.streets.title}</b><p>${T.streets.ask}</p><p>${T.streets.each}</p><div class="row"><button class="pri" data-streets="on">${T.streets.download}</button><button data-streets="no">${T.streets.later}</button></div>`);
  }

  const answers: Record<string, () => void> = {
    no: () => box(''),
    on: () => { setStreets(true); box(''); void resume(); },
    off: () => { setStreets(false); box(''); void host.swap(); },
    go: () => { void rebuild(); box(' '); },
  };
  answers.stop = answers.off; answers.retry = answers.go;
  $('#streets').onclick = e => { const to = (e.target as Element).closest<HTMLElement>('[data-streets]')?.dataset.streets; if (to) answers[to]?.(); };
  $('#pl-streets').onclick = () => void ask();
  $('#pl-streets').setAttribute('aria-pressed', String(streetsOn()));

  return { resume, set, /** Se cambia de periodo: lo que hubiera en marcha ya no sirve */ cancel() { stopStreets(); box(''); } };
}
