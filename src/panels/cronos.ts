import type { Map as MLMap } from 'maplibre-gl';
import type { Panel, Shell } from '../app/shell';
import { showPeriod, shownPeriod } from '../timeline/cronos';
import { loadIndex } from '../timeline/data';
import { MODES, type Mode, type TimelineIndex } from '../timeline/types';
import { homeAt, type Home } from '../trips/homes';
import { homes } from '../trips/model';
import { toast } from '../ui/dom';
import { esc, MES, num, plural } from '../ui/text';

/** Cronos: un calendario para elegir qué mes o qué año se reproduce */
type Summary = { label: string; km: Record<Mode, number>; days: number } | null;

function cronosHtml(idx: TimelineIndex | undefined, sel: string, sum: Summary, homes: Home[]) {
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

function summaryHtml(s: Summary) {
  const all = Object.entries(MODES) as [Mode, string][];
  if (!s) return `<div class="legend">${all.map(([m, n]) => `<span><i class="tr-${m}"></i>${n}</span>`).join('')}</div>`;
  const L = all.filter(([m]) => m !== 'other' && s.km[m] >= 0.5), max = Math.max(...L.map(([m]) => s.km[m]));
  return `<h3>${esc(s.label)}</h3><p>${plural(s.days, 'día con recorridos', 'días con recorridos')}</p><dl class="bars">${L.map(([m, n]) =>
    `<dt>${n}</dt><dd><i class="tr-${m}" style="width:${Math.max(1, s.km[m] / max * 100).toFixed(1)}%"></i></dd><dd>${num(s.km[m])} km</dd>`).join('')}</dl>`;
}

export function cronosPanel(map: MLMap, shell: Shell): Panel {
  // si mientras cargaba se cambió de panel, no se le devuelve a este
  const refresh = () => { if (shell.showing('cronos')) void shell.show('cronos'); };
  document.addEventListener('cronos-changed', refresh);
  const show = async (from: number, to: number, label: string, key: string) => {
    if (!(await showPeriod(map, from / 6e4, to / 6e4 - 1, label, key))) toast('No hay recorridos en ese periodo');
    refresh();
  };
  return {
    title: 'Cronos',
    async render() { const [idx, H] = await Promise.all([loadIndex(), homes()]), p = shownPeriod(); return cronosHtml(idx, p.key, p.summary, H); },
    actions: {
      month: k => { const [y, m] = k.split('-').map(Number); return show(Date.UTC(y, m - 1, 1), Date.UTC(y, m, 1), `${MES[m]} de ${y}`, k); },
      year: k => show(Date.UTC(+k, 0, 1), Date.UTC(+k + 1, 0, 1), k, k),
    },
  };
}
