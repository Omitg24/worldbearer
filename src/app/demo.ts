import type { Map as MLMap } from 'maplibre-gl';
import { goHome } from '../map/camera';
import * as db from '../store/db';
import { closePlayer, playNow, showPeriod } from '../timeline/cronos';
import { clearCache } from '../timeline/data';
import type { MonthDoc } from '../timeline/types';
import { forgetFound } from '../trips/found';
import type { Stored } from '../trips/model';
import { cityAt, loadPlaces } from '../trips/places';
import { $, toast } from '../ui/dom';
import { T } from '../ui/i18n';
import { reducedMotion } from '../ui/prefs';
import { count } from '../ui/usage';
import type { Shell } from './shell';

/**
 * «Ver un ejemplo»: una cronología inventada (public/demo.json, que hace scripts/demo.mjs) para ver Cronos sin tener que
 * exportar la tuya. Vive solo en memoria: mientras se ve, la base de datos de verdad ni se lee ni se escribe, y al salir
 * todo vuelve a estar como estaba. En cuanto se mete algo propio, el ejemplo se quita solo.
 */
export interface Demo {
  start(): Promise<void>;
  /** Vuelve a los datos de verdad. Si no se estaba viendo el ejemplo, no hace nada */
  leave(): Promise<void>;
  /** Como `leave`, y además no deja empezar otro hasta que se llame a lo que devuelve */
  block(): Promise<() => void>;
}

/** Los viajes de demo.json: mes, días de salida y vuelta, y dónde (lat, lng, país y días) */
const TRIPS: [month: number, from: number, to: number, places: [number, number, string, number][]][] = [
  [3, 12, 15, [[48.853, 2.35, 'FR', 4]]],
  [5, 7, 12, [[41.901, 12.483, 'IT', 3], [43.773, 11.256, 'IT', 3]]],
  [7, 18, 22, [[40.753, -73.977, 'US', 5]]],
  [10, 9, 15, [[35.69, 139.7, 'JP', 3], [35.004, 135.768, 'JP', 3]]],
];
const YEAR = 2026, minute = (m: number, d: number) => Date.UTC(YEAR, m - 1, d) / 6e4;
const spanOf = ([m, from, to]: (typeof TRIPS)[number]): [number, number] => [minute(m, from), minute(m, to + 1) - 1];

/** `refresh` vuelve a leer los datos y los pone en la cabecera y en el globo */
export function createDemo(map: MLMap, shell: Shell, refresh: () => Promise<void>): Demo {
  let blocked = 0, loading = false;

  /** Cambia de dónde salen los datos, y olvida todo lo que se hubiera leído del otro sitio */
  async function use(rows: Parameters<typeof db.useMemory>[0]) {
    closePlayer(map); db.useMemory(rows); clearCache(); forgetFound();
    document.body.classList.toggle('demo', !!rows); $('#demo').hidden = !rows;
    await refresh();
  }

  async function start() {
    if (loading || blocked || db.inMemory()) return;
    loading = true;
    try {
      const [docs, rows] = await Promise.all([
        fetch(`${import.meta.env.BASE_URL}demo.json`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MonthDoc[]>; }), loadPlaces()]);
      if (blocked) return; // mientras cargaba se ha puesto a importar lo suyo
      const entries = TRIPS.flatMap((t, i) => t[3].map(([lat, lng, cc, d], j): [string, Stored] => {
        const [t0, t1] = spanOf(t), id = `demo-${i}-${j}`;
        return [id, { id, k: 'city', name: cityAt(rows, lat, lng)!.name, cc, lat, lng, y: YEAR, m: t[0], d, trip: `demo-${i}`, t: j, t0, t1 }];
      }));
      const months = Object.fromEntries(docs.map(d => [d.m, [d.v.length / 5, d.a.length / 8, d.p.length / 3]]));
      await use({ months: docs.map(d => [d.m, d]), trips: entries, meta: [['timeline', { acts: [], months, from: 'demo', imported: '' }]] });
      count('demo');
      await shell.show(null);
      const load = await showPeriod(map, ...spanOf(TRIPS[0]), entries[0][1].name);
      // primero se ve el viaje entero y luego empieza. Sin animaciones, que lo ponga en marcha quien lo ve
      if (load && !reducedMotion()) map.once('moveend', () => { if (db.inMemory() && !document.body.classList.contains('has-panel')) playNow(); });
    } catch { toast(T.demo.failed); } finally { loading = false; }
  }

  async function leave() { if (db.inMemory()) { await use(null); goHome(map); } }
  async function block() { blocked++; await leave(); return () => { blocked--; }; }
  $('#b-demo-off').onclick = () => { void shell.show(null); void leave(); };
  return { start, leave, block };
}
