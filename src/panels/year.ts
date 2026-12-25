import type { Panel, Shell } from '../app/shell';
import { loadIndex } from '../timeline/data';
import { MODES, type Mode } from '../timeline/types';
import { homes, trips, type Trip } from '../trips/model';
import { facts, lifeStats, withKm, yearStats, type YearStats } from '../trips/year';
import { $, download, toast } from '../ui/dom';
import { prefs } from '../ui/prefs';
import { countryName, esc, num, plural } from '../ui/text';
import { canShare, drawYear, recapFile } from './year-image';

const list = new Intl.ListFormat('es', { type: 'conjunction' });
function lifeHtml(L: Trip[]) {
  if (!L.length) return '';
  const s = lifeStats(L), rows: [string, string][] = [['Viajes', num(s.trips)], ['Países', num(s.countries)], ['Lugares', num(s.places)]];
  if (s.days) rows.push(['Días fuera', num(s.days)]);
  if (s.top?.[1] > 1) rows.push(['Tu país más repetido', `${countryName(s.top[0])}, ${s.top[1]} viajes`]);
  if (s.busy?.[1] > 1) rows.push(['Tu año más viajero', `${s.busy[0]}, ${s.busy[1]} viajes`]);
  return `<h3>En total</h3><dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}

function yearHtml(s: YearStats, years: number[], canShare: boolean, all: Trip[]) {
  if (!years.length) return `<p>Aquí verás cada año de un vistazo: viajes, países, kilómetros y una imagen para compartir.</p><button class="wide pri" data-new="trip">Añadir viaje</button><button class="wide" data-open="import">Importar mis datos</button>`;
  const i = years.indexOf(s.y), go = (y: number | undefined, sign: string, label: string) => `<button class="icon" ${y ? `data-recap="${y}"` : 'disabled'} aria-label="${label}">${sign}</button>`;
  const rows = [
    s.fresh.length && ['Por primera vez', list.format(s.fresh.map(countryName))],
    s.far && ['Lo más lejos de casa', `${s.far.name}, a ${num(s.far.km)} km`],
    s.km && ['En movimiento', `${num(s.total)} km en ${plural(s.out, 'día', 'días')}`],
    ...s.km ? (Object.entries(MODES) as [Mode, string][]).filter(([m]) => m !== 'other' && s.km![m] >= 1).map(([m, n]) => [n, `${num(s.km![m])} km`]) : [],
  ].filter(x => !!x) as [string, string][];
  return `<div class="years">${go(years[i + 1], '‹', 'Año anterior')}<b>${s.y}</b>${go(years[i - 1], '›', 'Año siguiente')}</div>
    <canvas id="recap" width="1080" height="1350" role="img" aria-label="Resumen de ${s.y}: ${esc(facts(s).map(([n, a, b]) => plural(n, a, b)).join(', '))}"></canvas>
    <div class="row"><button class="pri" id="b-recap-save">Guardar imagen</button>${canShare ? '<button id="b-recap-share">Compartir</button>' : ''}</div>
    ${rows.length ? `<dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
    <p class="gap">La imagen lleva los sitios a los que viajaste, pero no dónde vives ni tus recorridos.</p>${lifeHtml(all)}`;
}

/** El resumen de un año: se elige con `data-recap`, desde aquí o desde otro panel */
export function yearPanel(shell: Shell): Panel {
  let chosen = 0, recap = yearStats(0, [], []);
  const canvas = () => $<HTMLCanvasElement>('#recap');
  return {
    title: 'Resumen',
    async render(year) {
      if (year) chosen = +year;
      const [L, H, idx] = await Promise.all([trips(), homes(), loadIndex()]);
      const years = [...new Set([...L.map(t => t.y), ...Object.keys(idx?.months ?? {}).map(k => +k.slice(0, 4))])].sort((a, b) => b - a);
      if (!years.includes(chosen)) chosen = L.find(t => years.includes(t.y))?.y ?? years[0] ?? 0;
      recap = await withKm(yearStats(chosen, L, H));
      return yearHtml(recap, years, canShare(), L);
    },
    shown() { if (canvas()) drawYear(canvas(), recap, prefs.theme).catch(() => toast('No se pudo dibujar el resumen')); },
    actions: {
      recap: year => shell.show('year', year),
      '#b-recap-save': async () => download(await recapFile(canvas(), recap.y), `worldbearer-${recap.y}.png`),
      async '#b-recap-share'() {
        await navigator.share({ files: [await recapFile(canvas(), recap.y)] }).catch(err => { if ((err as Error).name !== 'AbortError') toast('No se pudo compartir la imagen'); });
      },
    },
  };
}
