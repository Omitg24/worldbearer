import type { Map as MLMap } from 'maplibre-gl';
import { reframe } from '../map/camera';
import { narrow } from '../map/framing';
import { $ } from '../ui/dom';

/**
 * El panel lateral y su columna de botones. No sabe qué hay en cada sección: cada una es un `Panel` de src/panels que se
 * registra en main.ts. Para añadir otra basta con escribirla, registrarla y ponerle un botón en index.html.
 */
export type PanelId = 'edit' | 'found' | 'year' | 'find' | 'trips' | 'cronos' | 'import' | 'theme' | 'settings' | 'language';
type Handler = (i: HTMLInputElement) => unknown;
export interface Panel {
  title: string | (() => string);
  /** El botón de la columna que se enciende, si la sección no tiene uno propio */
  dock?: PanelId;
  /** El HTML. `arg` es lo que se pidió al abrirla (una pestaña, un año…) */
  render(arg?: string): string | Promise<string>;
  /** Con el HTML ya puesto */
  shown?(): void;
  /** Al irse de ella, o antes de volver a pintarla: para soltar lo que tenga a medias */
  left?(): void;
  /**
   * Qué hace cada botón: por su atributo `data-…` (y recibe su valor) o por su `#id`. Valen en cualquier sección, así que
   * un botón que lleva a otra se puede poner donde haga falta.
   */
  actions?: Record<string, (value: string, b: HTMLButtonElement) => unknown>;
  /** Campos, por su id o su nombre: al escribir, al cambiar y al pulsar Intro */
  typed?: Record<string, Handler>;
  changed?: Record<string, Handler>;
  entered?: Record<string, Handler>;
}
/** Lo que una sección necesita del resto */
export interface Shell {
  show(id: PanelId | null, arg?: string): Promise<void>;
  showing(id: PanelId): boolean;
  /**
   * Lo que se ha pedido en la sección `from` pasa en el mapa: en el móvil, donde el panel lo tapa, se cierra para que se
   * vea. Si mientras cargaba se ha ido a otra, no se toca.
   */
  reveal(from: PanelId): void;
}

export function createShell(map: MLMap) {
  const panels = new Map<PanelId, Panel>(), actions = new Map<string, NonNullable<Panel['actions']>[string]>();
  const fields = { typed: new Map<string, Handler>(), changed: new Map<string, Handler>(), entered: new Map<string, Handler>() };
  let open: PanelId | null = null, turn = 0;

  const add = <T>(to: Map<string, T>, from: Record<string, T> = {}) => {
    for (const [k, f] of Object.entries(from)) { if (to.has(k)) throw new Error(`Dos paneles atienden «${k}»`); to.set(k, f); }
  };
  const showing = (id: PanelId) => open === id;

  async function show(id: PanelId | null, arg?: string) {
    const mine = ++turn, moved = !open !== !id, panel = id && panels.get(id)!;
    if (open) panels.get(open)!.left?.();
    open = id;
    for (const b of document.querySelectorAll<HTMLElement>('#dock [data-panel]')) b.setAttribute('aria-pressed', String(!!id && b.dataset.panel === ((panel as Panel).dock ?? id)));
    document.body.classList.toggle('has-panel', !!id);
    $('#panel').hidden = !id;
    if (moved) reframe(map);
    if (!panel) return;
    $('#panel-title').textContent = typeof panel.title === 'string' ? panel.title : panel.title();
    const html = await panel.render(arg);
    if (mine !== turn) return; // mientras cargaba se ha pedido otra, o la misma con otra cosa
    $('#panel-body').innerHTML = html;
    panel.shown?.();
  }
  const reveal = (from: PanelId) => { if (narrow() && open === from) void show(null); };
  const toggle = (id: PanelId) => show(open === id ? null : id);

  const body = $('#panel-body');
  body.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    for (const [k, value] of [['#' + b.id, ''], ...Object.entries(b.dataset)] as [string, string][]) { const act = actions.get(k); if (act) return void act(value, b); }
  });
  const listen = (event: string, to: Map<string, Handler>, when: (e: Event) => boolean = () => true) =>
    body.addEventListener(event, e => { const i = e.target as HTMLInputElement; if (when(e)) void (to.get(i.id) ?? to.get(i.name))?.(i); });
  listen('input', fields.typed); listen('change', fields.changed); listen('keydown', fields.entered, e => (e as KeyboardEvent).key === 'Enter');

  document.querySelectorAll<HTMLElement>('#dock [data-panel]').forEach(b => b.onclick = () => toggle(b.dataset.panel as PanelId));
  $('#panel-close').onclick = () => show(null);
  actions.set('open', id => show(id as PanelId));

  return {
    show, showing, toggle, reveal,
    register(all: Record<PanelId, Panel>) {
      for (const [id, p] of Object.entries(all) as [PanelId, Panel][]) {
        panels.set(id, p); add(actions, p.actions);
        add(fields.typed, p.typed); add(fields.changed, p.changed); add(fields.entered, p.entered);
      }
    },
  };
}
