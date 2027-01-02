// Rehace public/demo.json: la cronología inventada de «Ver un ejemplo». Alguien que vive en Lisboa y en 2026 viaja a
// París, Roma y Florencia, Nueva York y Japón. Los paseos van de monumento en monumento por calles de verdad, que se
// piden una vez a routing.openstreetmap.de (datos de OpenStreetMap); la app no vuelve a pedir nada.
//   node scripts/demo.mjs
import { writeFileSync } from 'node:fs';

const YEAR = 2026;
const HOME = [38.7107, -9.1434], WORK = [38.7680, -9.0990], LIS = [38.7742, -9.1342];
const wait = ms => new Promise(ok => setTimeout(ok, ms));
/** Por las calles, pasando por esos puntos */
async function route(how, pts) {
  const url = `https://routing.openstreetmap.de/routed-${how}/route/v1/driving/${pts.map(([a, b]) => `${b},${a}`).join(';')}?overview=full&geometries=geojson`;
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'demo-data-script' } }).catch(() => null);
    if (r?.ok) { const j = await r.json(); await wait(1100); return j.routes[0].geometry.coordinates.map(([x, y]) => [y, x]); }
    await wait(3000 * (i + 1));
  }
  throw new Error('Sin ruta: ' + url);
}
const km = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) * 111.2;
/** Fuera lo que no cambia el dibujo: se queda a unos 5 m */
function simple(P, tol = 0.005) {
  if (P.length < 3) return P;
  const [a, b] = [P[0], P.at(-1)], k = Math.cos(a[0] * Math.PI / 180), dx = (b[1] - a[1]) * k, dy = b[0] - a[0], L = dx * dx + dy * dy;
  let far = 0, at = 0;
  for (let i = 1; i < P.length - 1; i++) {
    const x = (P[i][1] - a[1]) * k, y = P[i][0] - a[0], t = L ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0, d = Math.hypot(x - t * dx, y - t * dy) * 111.2;
    if (d > far) { far = d; at = i; }
  }
  return far < tol ? [a, b] : [...simple(P.slice(0, at + 1), tol).slice(0, -1), ...simple(P.slice(at), tol)];
}

const months = new Map(), e5 = x => Math.round(x * 1e5);
const doc = t => { const m = new Date(t * 60000).toISOString().slice(0, 7); if (!months.has(m)) months.set(m, { m, v: [], pid: [], a: [], p: [] }); return months.get(m); };
const at = (m, d, h = 0, min = 0) => Date.UTC(YEAR, m - 1, d, h, min) / 60000;
const ACT = { walk: 1, car: 2, train: 5, metro: 6, flight: 8 };
const stay = (t0, t1, [a, b], kind = 0) => { const d = doc(t0); d.v.push(t0, t1, e5(a), e5(b), kind); d.pid.push(''); };
/** Un recorrido: los puntos se reparten el tiempo según la distancia */
function go(t0, min, how, P) {
  const along = [0]; for (let i = 1; i < P.length; i++) along.push(along[i - 1] + km(P[i - 1], P[i]));
  const all = along.at(-1) || 1, d = doc(t0), [a, b] = [P[0], P.at(-1)];
  d.a.push(t0, t0 + min, e5(a[0]), e5(a[1]), e5(b[0]), e5(b[1]), ACT[how], Math.round(all * 1000));
  for (let i = 1; i < P.length - 1; i++) d.p.push(t0 + Math.round(min * along[i] / all), e5(P[i][0]), e5(P[i][1]));
}
const walk = async (t0, pts) => { const P = simple(await route('foot', pts)); let L = 0; for (let i = 1; i < P.length; i++) L += km(P[i - 1], P[i]); const min = Math.round(L * 20); go(t0, min, 'walk', P); return t0 + min; };

const toAir = simple(await route('car', [HOME, LIS]), 0.02), fromAir = toAir.toReversed();
const away = []; // días fuera
/** Un viaje: salida, hoteles con sus paseos diarios y vuelta. Las horas son UTC; `tz`, lo que hay que restar allí */
async function trip(m, d, { air, fly, tz = 0, stays }) {
  for (let i = 0; i <= stays.reduce((n, s) => n + s.days.length, 0); i++) away.push(Math.floor(at(m, d) / 1440) + i);
  go(at(m, d, 6), 25, 'car', toAir);
  go(at(m, d, 8), fly, 'flight', [LIS, air]);
  let t = at(m, d, 8) + fly + 50, day = d, here = air;
  for (const [i, s] of stays.entries()) {
    if (i) { go(at(m, day, 8 - tz), s.ride, 'train', [here, ...s.via, s.hotel]); t = at(m, day, 8 - tz) + s.ride; }
    else { const P = simple(await route('car', [air, s.hotel]), 0.02); go(t, 45, 'metro', P); t += 45; }
    here = s.hotel;
    for (const [k, legs] of s.days.entries()) {
      let now = Math.max(t + 60, at(m, day, 10 - tz));
      for (const leg of legs) now = await walk(now, leg) + 75;
      stay(now, at(m, day + 1, 7 - tz), s.hotel); day++; t = at(m, day, 7 - tz);
    }
  }
  const back = simple(await route('car', [here, stays.at(-1).air ?? air]), 0.02), out = stays.at(-1).air ?? air;
  go(at(m, day, 8 - tz), 50, 'metro', back);
  const land = at(m, day, 11 - tz) + fly;
  go(at(m, day, 11 - tz), fly, 'flight', [out, LIS]);
  go(land + 40, 25, 'car', fromAir);
  stay(land + 70, land + 400, HOME, 1);
}

const PARIS = { hotel: [48.8530, 2.3499], louvre: [48.8611, 2.3358], tuileries: [48.8638, 2.3270], concorde: [48.8656, 2.3212], arc: [48.8738, 2.2950], troca: [48.8616, 2.2893], eiffel: [48.8584, 2.2945], invalides: [48.8567, 2.3126], orsay: [48.8600, 2.3266], opera: [48.8719, 2.3316], moulin: [48.8841, 2.3322], sacre: [48.8862, 2.3430], republique: [48.8675, 2.3638], vosges: [48.8555, 2.3655], lux: [48.8467, 2.3370], pantheon: [48.8462, 2.3464] };
await trip(3, 12, { air: [49.0097, 2.5479], fly: 150, stays: [{ hotel: PARIS.hotel, days: [
  [[PARIS.hotel, PARIS.louvre, PARIS.tuileries, PARIS.concorde], [PARIS.concorde, PARIS.orsay, PARIS.hotel]],
  [[PARIS.hotel, PARIS.pantheon, PARIS.lux, PARIS.invalides, PARIS.eiffel], [PARIS.eiffel, PARIS.troca, PARIS.arc]],
  [[PARIS.opera, PARIS.moulin, PARIS.sacre], [PARIS.sacre, PARIS.republique, PARIS.vosges, PARIS.hotel]],
] }] });
const ROME = { hotel: [41.9009, 12.4833], colosseo: [41.8902, 12.4922], foro: [41.8925, 12.4853], venezia: [41.8958, 12.4826], pantheon: [41.8986, 12.4769], navona: [41.8992, 12.4731], angelo: [41.9031, 12.4663], pietro: [41.9022, 12.4539], spagna: [41.9057, 12.4823], popolo: [41.9109, 12.4763], tras: [41.8896, 12.4697] };
const FLO = { hotel: [43.7765, 11.2480], duomo: [43.7731, 11.2558], signoria: [43.7696, 11.2558], ponte: [43.7680, 11.2531], pitti: [43.7652, 11.2500], mich: [43.7629, 11.2650], croce: [43.7687, 11.2626] };
await trip(5, 7, { air: [41.8003, 12.2389], fly: 170, tz: 2, stays: [
  { hotel: ROME.hotel, days: [[[ROME.hotel, ROME.pantheon, ROME.navona]], [[ROME.hotel, ROME.venezia, ROME.foro, ROME.colosseo], [ROME.colosseo, ROME.tras, ROME.navona]], [[ROME.hotel, ROME.angelo, ROME.pietro], [ROME.pietro, ROME.popolo, ROME.spagna]]] },
  { hotel: FLO.hotel, ride: 95, via: [[42.45, 12.38], [43.00, 11.96], [43.46, 11.87]], air: [43.8086, 11.2012], days: [[[FLO.hotel, FLO.duomo, FLO.signoria, FLO.ponte, FLO.pitti]], [[FLO.hotel, FLO.croce, FLO.mich], [FLO.mich, FLO.ponte, FLO.hotel]]] },
] });
const NY = { hotel: [40.7527, -73.9772], times: [40.7580, -73.9855], park: [40.7644, -73.9730], bethesda: [40.7740, -73.9710], met: [40.7794, -73.9632], bryant: [40.7536, -73.9832], flat: [40.7411, -73.9897], union: [40.7359, -73.9911], wash: [40.7308, -73.9973], soho: [40.7233, -74.0030], wtc: [40.7116, -74.0132], battery: [40.7033, -74.0170], hall: [40.7127, -74.0060], dumbo: [40.7033, -73.9890], highline: [40.7420, -74.0060] };
await trip(7, 18, { air: [40.6446, -73.7822], fly: 470, tz: -4, stays: [{ hotel: NY.hotel, days: [
  [[NY.hotel, NY.bryant, NY.times]], [[NY.hotel, NY.park, NY.bethesda, NY.met], [NY.met, NY.park, NY.times]], [[NY.hotel, NY.flat, NY.union, NY.wash, NY.soho], [NY.soho, NY.wtc, NY.battery]], [[NY.hall, NY.dumbo], [NY.highline, NY.flat, NY.hotel]],
] }] });
const TYO = { hotel: [35.6900, 139.7000], gyoen: [35.6852, 139.7100], meiji: [35.6764, 139.6993], harajuku: [35.6702, 139.7027], shibuya: [35.6595, 139.7005], asakusa: [35.7148, 139.7967], ueno: [35.7141, 139.7741], akiba: [35.6984, 139.7731], ginza: [35.6717, 139.7650], palace: [35.6812, 139.7610] };
const KYO = { hotel: [35.0037, 135.7680], gion: [35.0037, 135.7750], yasaka: [34.9987, 135.7790], kiyo: [34.9949, 135.7850], ginkaku: [35.0270, 135.7982], nanzen: [35.0114, 135.7930], nijo: [35.0142, 135.7480] };
await trip(10, 9, { air: [35.5494, 139.7798], fly: 860, tz: 9, stays: [
  { hotel: TYO.hotel, days: [[[TYO.hotel, TYO.gyoen]], [[TYO.hotel, TYO.meiji, TYO.harajuku, TYO.shibuya]], [[TYO.asakusa, TYO.ueno, TYO.akiba], [TYO.palace, TYO.ginza]]] },
  { hotel: KYO.hotel, ride: 150, via: [[35.256, 139.155], [34.972, 138.389], [34.704, 137.735], [35.171, 136.882]], air: [34.4320, 135.2304], days: [[[KYO.hotel, KYO.gion, KYO.yasaka, KYO.kiyo]], [[KYO.hotel, KYO.nijo], [KYO.ginkaku, KYO.nanzen, KYO.gion]]] },
] });

// el resto del año, la rutina: de casa al trabajo y algún paseo
const toWork = simple(await route('car', [HOME, WORK]), 0.02), park = simple(await route('foot', [HOME, [38.7139, -9.1335], [38.7079, -9.1366], HOME]), 0.01);
for (let d = Math.floor(at(1, 2) / 1440); d <= Math.floor(at(12, 20) / 1440); d++) {
  if (away.includes(d) || away.includes(d - 1)) continue;
  const t = d * 1440, week = new Date(t * 60000).getUTCDay();
  if (week % 6) { go(t + 510, 30, 'metro', toWork); stay(t + 541, t + 1050, WORK, 2); go(t + 1055, 30, 'metro', toWork.toReversed()); stay(t + 1090, t + 1430, HOME, 1); }
  else if (week === 6) { go(t + 660, 50, 'walk', park); stay(t + 720, t + 1400, HOME, 1); }
}
const out = [...months.values()].sort((a, b) => a.m.localeCompare(b.m));
for (const d of out) { const i = Array.from({ length: d.p.length / 3 }, (_, k) => k).sort((a, b) => d.p[3 * a] - d.p[3 * b]); d.p = i.flatMap(k => d.p.slice(3 * k, 3 * k + 3)); }
writeFileSync(new URL('../public/demo.json', import.meta.url), JSON.stringify(out));
console.log(out.map(d => `${d.m}: ${d.v.length / 5} visitas, ${d.a.length / 8} recorridos, ${d.p.length / 3} puntos`).join('\n'));
