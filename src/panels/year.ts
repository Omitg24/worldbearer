import type { Panel, Shell } from '../app/shell';
import { loadIndex } from '../timeline/data';
import { MODES } from '../timeline/types';
import { homes, trips, type Trip } from '../trips/model';
import { facts, lifeStats, withKm, yearStats, type YearStats } from '../trips/year';
import { $, download, toast } from '../ui/dom';
import { prefs } from '../ui/prefs';
import { LOCALE, T } from '../ui/i18n';
import { count } from '../ui/usage';
import { countryName, esc, listOf, noun, num, plural } from '../ui/text';
import { canShare, drawYear, recapFile } from './year-image';

const cap = (s: string) => s[0].toLocaleUpperCase(LOCALE) + s.slice(1);
function lifeHtml(L: Trip[]) {
  if (!L.length) return '';
  const s = lifeStats(L), rows: [string, string][] = [[cap(noun(2, 'trip')), num(s.trips)], [cap(noun(2, 'country')), num(s.countries)], [cap(noun(2, 'place')), num(s.places)]];
  if (s.days) rows.push([T.year.away, num(s.days)]);
  if (s.top?.[1] > 1) rows.push([T.year.topCountry, `${countryName(s.top[0])}, ${plural(s.top[1], 'trip')}`]);
  if (s.busy?.[1] > 1) rows.push([T.year.topYear, `${s.busy[0]}, ${plural(s.busy[1], 'trip')}`]);
  return `<h3>${T.year.total}</h3><dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}

function yearHtml(s: YearStats, years: number[], canShare: boolean, all: Trip[]) {
  if (!years.length) return `<p>${T.year.empty}</p><button class="wide pri" data-new="trip">${T.common.addTrip}</button><button class="wide" data-open="import">${T.year.importData}</button>`;
  const i = years.indexOf(s.y), go = (y: number | undefined, sign: string, label: string) => `<button class="icon" ${y ? `data-recap="${y}"` : 'disabled'} aria-label="${label}">${sign}</button>`;
  const rows = [
    s.fresh.length && [T.year.fresh, listOf(s.fresh.map(countryName))],
    s.far && [T.year.far, T.year.farAt(s.far.name, num(s.far.km))],
    s.km && [T.year.moving, T.year.movingIn(num(s.total), plural(s.out, 'day'))],
    ...s.km ? MODES.filter(m => m !== 'other' && s.km![m] >= 1).map(m => [T.modes[m], `${num(s.km![m])} km`]) : [],
  ].filter(x => !!x) as [string, string][];
  return `<div class="years">${go(years[i + 1], '‹', T.year.prev)}<b>${s.y}</b>${go(years[i - 1], '›', T.year.next)}</div>
    <canvas id="recap" width="1080" height="1350" role="img" aria-label="${T.common.recapOf(s.y)}: ${esc(facts(s).map(([n, what]) => plural(n, what)).join(', '))}"></canvas>
    <div class="row"><button class="pri" id="b-recap-save">${T.year.save}</button>${canShare ? `<button id="b-recap-share">${T.year.share}</button>` : ''}</div>
    ${rows.length ? `<dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
    <p class="gap">${T.year.note}</p>${lifeHtml(all)}`;
}

/** El resumen de un año: se elige con `data-recap`, desde aquí o desde otro panel */
export function yearPanel(shell: Shell): Panel {
  let chosen = 0, recap = yearStats(0, [], []);
  const canvas = () => $<HTMLCanvasElement>('#recap');
  return {
    title: T.page.year,
    async render(year) {
      if (year) chosen = +year;
      const [L, H, idx] = await Promise.all([trips(), homes(), loadIndex()]);
      const years = [...new Set([...L.map(t => t.y), ...Object.keys(idx?.months ?? {}).map(k => +k.slice(0, 4))])].sort((a, b) => b - a);
      if (!years.includes(chosen)) chosen = L.find(t => years.includes(t.y))?.y ?? years[0] ?? 0;
      const y = chosen, stats = await withKm(yearStats(y, L, H));
      if (y === chosen) recap = stats; // si no, ya se ha pedido otro
      return yearHtml(stats, years, canShare(), L);
    },
    shown() { if (canvas()) drawYear(canvas(), recap, prefs.theme).catch(() => toast(T.year.noDraw)); },
    actions: {
      recap: year => shell.show('year', year),
      '#b-recap-save': async () => { download(await recapFile(canvas(), recap.y), `worldbearer-${recap.y}.png`); count('recap'); },
      async '#b-recap-share'() {
        await navigator.share({ files: [await recapFile(canvas(), recap.y)] }).then(() => count('recap'), err => { if ((err as Error).name !== 'AbortError') toast(T.year.noShare); });
      },
    },
  };
}
