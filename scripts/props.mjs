/**
 * Prepara los modelos 3D de los temas (los dibuja src/map/props.ts): glTF -> src/assets/props/<nombre>.bin y .webp
 * (los marcados con private, en private/props/: no se suben al repo)
 *   node scripts/props.mjs <carpeta con los modelos> [nombre…]
 * De dónde sale cada uno y su licencia, en CREDITOS.md; aquí abajo, el archivo que se espera de cada uno.
 *
 * Los lee con three.js en un Chromium sin red (entiende Draco y las texturas), simplifica y calcula cuánta luz ambiente
 * llega a cada vértice. Salen con altura (o lado mayor) 1, apoyados en y = 0 y centrados, y arriba, z al frente.
 *
 * Las texturas de cada material van en una sola imagen: tres columnas (color, relieve, y rugosidad·metal·luz propia) y
 * una fila por material. Los materiales lisos no gastan fila: su color va en los vértices.
 *
 * Formato del .bin (comprimido con deflate, cada componente por separado y como diferencia con el anterior):
 *   n u32, índices u32, lo f32×3, tamaño f32×3 · posición u16×3 · normal i16×3 · color u8×3 y luz ambiente u8 ·
 *   metal, rugosidad, fila de la textura (255: ninguna) y luz propia u8 · uv f16×2 · índices u32 en zigzag
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { deflateSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const PH = id => `${id}/${id}.gltf`;
/**
 * tris: triángulos finales; tex: lado de cada textura; only/skip: qué materiales entran; size 'max': el lado mayor mide 1;
 * smooth: rehace las normales, con el ángulo a partir del cual hay arista; paint: por nombre de material, el primero que
 * encaje: [r, g, b, metal, rugosidad, luz propia]; spin: giro alrededor de y, en grados; box: solo lo que cae en esa caja (0 a 1); sand: quita la arena; mirror: del revés, como en un espejo;
 * round: parte cada lado en tantos trozos y los curva según las normales, para que no se noten los polígonos
 */
const MODELS = {
  // Titán: la figura se mide por la esfera que lleva, que no se guarda (ahí va el globo del mapa)
  atlas: { file: '32002a1d.glb', only: '^02', globe: '03-_Default', tex: 1024, round: 4, spin: 0 },
  // Navegante
  ship: { file: PH('dutch_ship_large_01'), tris: 60_000, tex: 1024 },
  candelabra: { file: PH('brass_candleholders'), node: 'brass_candleholder_03', tris: 26_000, tex: 1024 },
  candles: { file: PH('brass_candleholders'), node: 'brass_candleholder_02', tris: 10_000, tex: 512 },
  compass: { file: PH('seadogs_compass'), tris: 20_000, tex: 1024, size: 'max' },
  stand: { file: '78b47132.glb', only: 'Globe_Base', globe: 'Globe.003', tex: 1024 },
  // Forja
  anvil: { file: 'f6123f83.glb', tex: 1024 },
  hammer: { file: '8d265573.glb', tex: 1024, box: [[0, 0, 0], [.52, 1, 1]] },
  // Ukiyo-e
  torii: { file: 'e12d2fa1.glb', tex: 1024 },
  // Dunas
  worm: { private: true, file: '8d4fe90e.glb', tex: 1024, smooth: 50, sand: true, mirror: true, tris: 70_000 },
  flyer: { private: true, file: '2167c358.glb', size: 'max', paint: { '[Gg]lass|[Ww]indow|[Cc]anopy': [.03, .035, .04, 0, .10], '[Ll]ight': [1, .85, .6, 0, .5, 1], '[Ww]ing|[Bb]lade': [.50, .43, .34, .3, .45], '': [.33, .28, .22, .7, .45] } },
};
const [dir, ...only] = process.argv.slice(2), ROOT = new URL('..', import.meta.url), THREE = new URL('node_modules/three/', ROOT), outOf = name => new URL(MODELS[name].private ? 'private/props/' : 'src/assets/props/', ROOT);
if (!dir) throw new Error('Falta la carpeta de los modelos');
for (const name of Object.keys(MODELS)) mkdirSync(outOf(name), { recursive: true });
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);

const browser = await chromium.launch(), page = await browser.newPage();
page.on('pageerror', e => console.log(e.message));
await page.route('**/*', r => {
  const url = decodeURIComponent(new URL(r.request().url()).pathname);
  if (url === '/') return r.fulfill({ contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script>' });
  const inside = normalize(url).replace(/^[\\/]+/, ''), file = inside.startsWith('three') ? new URL(inside.slice(6).replaceAll('\\', '/'), THREE) : join(dir, inside.slice(7));
  if (inside.includes('..') || !existsSync(file)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ contentType: /\.js$/.test(url) ? 'text/javascript' : /\.wasm$/.test(url) ? 'application/wasm' : /\.jpg$/.test(url) ? 'image/jpeg' : 'application/octet-stream', body: readFileSync(file) });
});
await page.goto('http://modelos.local/');

const F = 16; // por vértice: posición 3, normal 3, color 3, metal, rugosidad, fila, luz propia, uv 2, (hueco)
/** Todos los triángulos sueltos y la imagen con las texturas */
const read = opt => page.evaluate(async ({ file, node, only, skip, paint, tex: SIZE, globe, F, sand }) => {
  const T = await import('three'), { GLTFLoader } = await import('/three/examples/jsm/loaders/GLTFLoader.js'), { DRACOLoader } = await import('/three/examples/jsm/loaders/DRACOLoader.js');
  const draco = new DRACOLoader(); draco.setDecoderPath('/three/examples/jsm/libs/draco/gltf/');
  const loader = new GLTFLoader(); loader.setDRACOLoader(draco);
  const { scene } = await loader.loadAsync('/models/' + file), out = [], flames = [], rows = [], names = {}, ball = new T.Box3();
  scene.updateMatrixWorld(true);
  const row = m => {
    if (!SIZE || !(m.map || m.normalMap || m.metalnessMap || m.emissiveMap)) return 255;
    let i = rows.indexOf(m); if (i < 0) i = rows.push(m) - 1; return i;
  };
  (node ? scene.getObjectByName(node) : scene).traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, m = o.material, name = m.name;
    if (globe && name === globe) { ball.expandByObject(o, true); return; }
    if (only && !new RegExp(only).test(name) || skip && new RegExp(skip).test(name)) return;
    if (!g.attributes.normal) g.computeVertexNormals();
    names[name] = [(names[name]?.[0] ?? 0) + g.attributes.position.count / 3, '#' + m.color.getHexString(), +(m.metalness ?? 0).toFixed(2), +(m.roughness ?? 1).toFixed(2), m.map ? 'T' : ''];
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, nm = new T.Matrix3().getNormalMatrix(o.matrixWorld), flip = o.matrixWorld.determinant() < 0;
    const p = new T.Vector3(), n = new T.Vector3(), base = m.color.clone().convertLinearToSRGB();
    const tint = sand && m.map ? (() => { const c = new OffscreenCanvas(1024, 1024), x = c.getContext('2d'); x.drawImage(m.map.image, 0, 0, 1024, 1024); return x.getImageData(0, 0, 1024, 1024).data; })() : null, w = x => Math.min(1023, Math.floor((x - Math.floor(x)) * 1024));
    const flame = name.includes('flame'), own = Object.entries(paint ?? {}).find(([k]) => new RegExp(k).test(name))?.[1], R = own ? 255 : flame ? 255 : row(m);
    const glow = own ? own[5] ?? 0 : m.emissiveMap ? 1 : Math.max(m.emissive?.r ?? 0, m.emissive?.g ?? 0, m.emissive?.b ?? 0);
    for (let k = 0; k < P.count; k++) {
      const i = flip ? k - k % 3 + 2 - k % 3 : k;
      p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      if (flame) { flames.push(p.x, p.y, p.z); continue; }
      const c = own?.slice(0, 3) ?? [base.r, base.g, base.b].map((x, j) => x * (C ? C.array[i * C.itemSize + j] / (C.normalized ? (C.array.BYTES_PER_ELEMENT === 2 ? 65535 : 255) : 1) : 1));
      out.push(p.x, p.y, p.z, n.x, n.y, n.z, ...c, own ? own[3] : m.metalness ?? 0, own ? own[4] : m.roughness ?? 1, R, glow, U ? U.getX(i) : 0, U ? U.getY(i) : 0, tint ? (o => +(tint[o] - tint[o + 2] > .30 * tint[o]))((w(U.getY(i)) * 1024 + w(U.getX(i))) * 4) : 0);
    }
  });
  const b64 = async blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); });
  let image = null;
  if (rows.length) {
    const c = document.createElement('canvas'); c.width = SIZE * 3; c.height = SIZE * rows.length; const x = c.getContext('2d', { willReadFrequently: true });
    const tile = tex => { const t = new OffscreenCanvas(SIZE, SIZE), y = t.getContext('2d'); if (tex?.image) { y.imageSmoothingQuality = 'high'; y.drawImage(tex.image, 0, 0, SIZE, SIZE); } return y.getImageData(0, 0, SIZE, SIZE); };
    rows.forEach((m, r) => {
      const A = tile(m.map), n = tile(m.normalMap), M = tile(m.metalnessMap ?? m.roughnessMap), E = tile(m.emissiveMap);
      for (let i = 0; i < A.data.length; i += 4) {
        if (!m.map) A.data[i] = A.data[i + 1] = A.data[i + 2] = 255;
        if (!m.normalMap) { n.data[i] = n.data[i + 1] = 128; n.data[i + 2] = 255; }
        const rough = m.roughnessMap ? M.data[i + 1] : 255, metal = m.metalnessMap ? M.data[i + 2] : 255, e = m.emissiveMap ? Math.max(E.data[i], E.data[i + 1], E.data[i + 2]) : 0;
        if (e > 40) for (let k = 0; k < 3; k++) A.data[i + k] = Math.max(A.data[i + k], E.data[i + k]); // lo que luce, con el color de su luz
        M.data[i] = rough; M.data[i + 1] = metal; M.data[i + 2] = e; A.data[i + 3] = n.data[i + 3] = M.data[i + 3] = 255;
      }
      [A, n, M].forEach((d, k) => x.putImageData(d, k * SIZE, r * SIZE));
    });
    image = await b64(await new Promise(ok => c.toBlob(ok, 'image/webp', .86)));
  }
  return { data: await b64(new Blob([new Float32Array(out)])), flames, image, rows: rows.length, names, ball: ball.isEmpty() ? null : [ball.min.toArray(), ball.max.toArray()] };
}, { ...opt, F });

async function convert(name) {
  const opt = MODELS[name], got = await read(opt), raw = Buffer.from(got.data, 'base64');
  let v = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  if (process.env.LIST) console.log(name, JSON.stringify(got.names));
  const bounds = a => [0, 1, 2].map(k => { let lo = 1e9, hi = -1e9; for (let i = k; i < a.length; i += F) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } return [lo, hi]; });
  let box = bounds(v);
  if (opt.box) { // solo una parte: los triángulos cuyo centro cae en esa caja
    const w = []; for (let t = 0; t < v.length; t += 3 * F) if ([0, 1, 2].every(k => { const m = ((v[t + k] + v[t + F + k] + v[t + 2 * F + k]) / 3 - box[k][0]) / (box[k][1] - box[k][0]); return m >= opt.box[0][k] && m <= opt.box[1][k]; })) for (let k = 0; k < 3 * F; k++) w.push(v[t + k]);
    v = Float32Array.from(w); box = bounds(v);
  }
  let foot = null; if (opt.sand) { ({ v, foot } = unsand(v)); box = bounds(v); }
  for (let i = F - 1; i < v.length; i += F) v[i] = 0;
  let s = 1 / (opt.size ? Math.max(...box.map(([a, b]) => b - a)) : box[1][1] - box[1][0]), mid = [(box[0][0] + box[0][1]) / 2, box[1][0], (box[2][0] + box[2][1]) / 2];
  if (foot) [mid[0], mid[2]] = foot; // plantado en su pie
  if (got.ball) { // un soporte se mide por el globo que lleva: radio 1 y el centro en el origen
    const [a, b] = got.ball; s = 2 / (b[1] - a[1]); mid = a.map((x, k) => (x + b[k]) / 2);
  }
  for (let i = 0; i < v.length; i += F) for (let k = 0; k < 3; k++) v[i + k] = (v[i + k] - mid[k]) * s;
  if (opt.mirror) for (let t = 0; t < v.length; t += 3 * F) {
    for (let k = 0; k < F; k++) { const x = v[t + k]; v[t + k] = v[t + 2 * F + k]; v[t + 2 * F + k] = x; }
    for (let c = 0; c < 3; c++) { v[t + c * F] *= -1; v[t + c * F + 3] *= -1; }
  }
  if (opt.smooth) smooth(v, opt.smooth);
  if (opt.spin) { const a = opt.spin * Math.PI / 180, c = Math.cos(a), d = Math.sin(a); for (let i = 0; i < v.length; i += F) for (const k of [0, 3]) { const [x, z] = [v[i + k], v[i + k + 2]]; v[i + k] = c * x + d * z; v[i + k + 2] = c * z - d * x; } }
  if (opt.round) v = curve(v, opt.round);

  // soldar
  const ids = new Map(), at = [], idx = new Uint32Array(v.length / F);
  for (let i = 0; i < idx.length; i++) {
    let key = ''; for (let k = 0; k < F; k++) key += Math.round(v[i * F + k] * (k < 3 ? 60000 : k < 6 ? 60 : k < 13 ? 255 : 8192)) + ',';
    let id = ids.get(key); if (id === undefined) { ids.set(key, id = at.length); at.push(i); } idx[i] = id;
  }
  const count = at.length, pos = new Float32Array(count * 3), att = new Float32Array(count * (F - 3));
  at.forEach((from, i) => { pos.set(v.subarray(from * F, from * F + 3), i * 3); att.set(v.subarray(from * F + 3, from * F + F), i * (F - 3)); });
  let tri = idx, err = 0; const A = F - 3;
  if (opt.tris && idx.length / 3 > opt.tris) {
    [tri, err] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, att, A, [.3, .3, .3, .4, .4, .4, .2, .2, 9, .2, 1, 1, 0], null, opt.tris * 3, 0.03, ['Prune']);
    if (tri.length / 3 > opt.tris * 1.3) { // piezas sueltas que no se dejan: se quitan las normales de la cuenta
      const [t2, e2] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, att, A, [.02, .02, .02, .1, .1, .1, 0, 0, 9, 0, .1, .1, 0], null, opt.tris * 3, 0.08, ['Prune', 'Permissive']);
      tri = t2; err = e2;
    }
  }
  tri = Uint32Array.from(tri);
  const [remap, n] = MeshoptEncoder.reorderMesh(tri, true, true), p = new Float32Array(n * 3), a = new Float32Array(n * A);
  for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) { p.set(pos.subarray(i * 3, i * 3 + 3), remap[i] * 3); a.set(att.subarray(i * A, i * A + A), remap[i] * A); }
  pack(name, p, a, A, tri, ambient(p, a, A, tri), n);
  if (got.image) writeFileSync(new URL(name + '.webp', outOf(name)), Buffer.from(got.image, 'base64'));
  console.log(name, 'triángulos', idx.length / 3, '->', tri.length / 3, 'vértices', n, 'error', err.toFixed(4), 'texturas', got.rows, got.image ? (got.image.length * .75 / 1e3).toFixed(0) + ' kB' : '');
  if (got.flames.length) { // las llamas no van en la malla: solo dónde están
    const Q = []; for (let i = 0; i < got.flames.length; i += 3) { const q = [0, 1, 2].map(k => (got.flames[i + k] - mid[k]) * s), f = Q.find(f => Math.hypot(f[0] - q[0], f[2] - q[2]) < 0.05); if (f) f[1] = Math.min(f[1], q[1]); else Q.push(q); }
    console.log('  llamas', JSON.stringify(Q.map(f => f.map(x => +x.toFixed(3)))));
  }
}

/**
 * El gusano viene fundido con su duna: al pie, la arena se reconoce por el color. De lo demás se queda el trozo más grande y lo
 * que lleva cerca de la boca (labios y dientes); fuera la figura que daba la escala.
 */
function unsand(v) {
  const T = v.length / F / 3, ids = new Map(), up = [], find = x => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, own = new Int32Array(T).fill(-1);
  const FOOT = -58.2, skin = o => v[o + 11] === 0, sand = o => v[o + 15] + v[o + F + 15] + v[o + 2 * F + 15] > 1, ring = [];
  for (let o = 0; o < v.length; o += 3 * F) if (skin(o) && !sand(o) && v[o + 1] > FOOT && v[o + 1] < FOOT + 1.5) ring.push([v[o], v[o + 2]]);
  const cx = [0, 1].map(k => ring.map(q => q[k]).sort((a, b) => a - b)[ring.length >> 1]), far = ring.map(q => Math.hypot(q[0] - cx[0], q[1] - cx[1])).sort((a, b) => a - b)[Math.floor(ring.length * .97)] * 1.02;
  for (let t = 0; t < T; t++) { // por encima del pie todo es gusano; por debajo, lo que no es arena y está junto a él
    const o = t * 3 * F; if (skin(o) && v[o + 1] < FOOT && (sand(o) || Math.hypot(v[o] - cx[0], v[o + 2] - cx[1]) > far)) continue;
    let first = -1; for (let c = 0; c < 3; c++) { const q = o + c * F, key = [0, 1, 2].map(k => Math.round(v[q + k] * 1e3)).join(); let id = ids.get(key); if (id === undefined) { ids.set(key, id = up.length); up.push(id); } if (c) up[find(id)] = find(first); else first = id; } own[t] = first;
  }
  const groups = new Map(); for (let t = 0; t < T; t++) if (own[t] >= 0) { const g = find(own[t]); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(t); }
  const info = [...groups.values()].map(ts => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const t of ts) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const x = v[(t * 3 + c) * F + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); } return { ts, lo, hi, row: v[ts[0] * 3 * F + 11] }; }).sort((a, b) => b.ts.length - a.ts.length);
  if (process.env.LIST) for (const g of info.filter(g => Math.max(...g.hi.map((x, k) => x - g.lo[k])) > 3).slice(0, 12)) console.log(g.ts.length, 'fila', g.row, g.lo.map(x => x.toFixed(1)).join(' '), '|', g.hi.map(x => x.toFixed(1)).join(' '));
  const body = info[0], keep = info.filter(g => g === body || g.row > 0 && g.row < 4 && g.lo.every((x, k) => x > body.lo[k] - 1 && g.hi[k] < body.hi[k] + 1)), out = [];
  for (const g of keep) for (const t of g.ts) for (let k = 0; k < 3 * F; k++) out.push(v[t * 3 * F + k]);
  return { v: Float32Array.from(out), foot: cx };
}

/** Normales nuevas: cada esquina promedia las caras vecinas que no hagan arista con la suya */
function smooth(v, deg) {
  const T = v.length / F / 3, cos = Math.cos(deg * Math.PI / 180), face = new Float32Array(T * 4), near = new Map();
  for (let t = 0; t < T; t++) {
    const o = t * 3 * F, e = [0, 1, 2].map(k => v[o + F + k] - v[o + k]), f = [0, 1, 2].map(k => v[o + 2 * F + k] - v[o + k]), c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...c);
    face.set([...c.map(x => x / (l || 1)), l], t * 4);
    for (let c = 0; c < 3; c++) { const q = o + c * F, key = [0, 1, 2].map(k => Math.round(v[q + k] * 20000)).join(); if (!near.has(key)) near.set(key, []); near.get(key).push(t); }
  }
  for (const [, ts] of near) ts.sort();
  for (let t = 0; t < T; t++) for (let c = 0; c < 3; c++) {
    const q = (t * 3 + c) * F, key = [0, 1, 2].map(k => Math.round(v[q + k] * 20000)).join(), n = [0, 0, 0];
    for (const u of near.get(key)) if (face[u * 4] * face[t * 4] + face[u * 4 + 1] * face[t * 4 + 1] + face[u * 4 + 2] * face[t * 4 + 2] > cos) for (let k = 0; k < 3; k++) n[k] += face[u * 4 + k] * face[u * 4 + 3];
    const l = Math.hypot(...n); if (l) for (let k = 0; k < 3; k++) v[q + 3 + k] = n[k] / l;
  }
}

/** Triángulos curvos (PN): cada uno pasa a ser N² sobre la superficie que marcan sus normales */
function curve(v, N) {
  const T = v.length / F / 3, sum = new Map(), key = o => [0, 1, 2].map(k => Math.round(v[o + k] * 20000)).join(), out = new Float32Array(T * N * N * 3 * F); let w = 0;
  // donde se corta la textura hay varias normales en el mismo punto: para la forma se usa la media, o se abrirían grietas
  for (let o = 0; o < v.length; o += F) { const k = key(o), n = sum.get(k) ?? [0, 0, 0]; for (let j = 0; j < 3; j++) n[j] += v[o + 3 + j]; sum.set(k, n); }
  for (const n of sum.values()) { const l = Math.hypot(...n) || 1; for (let j = 0; j < 3; j++) n[j] /= l; }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let t = 0; t < T; t++) {
    const O = [0, 1, 2].map(c => (t * 3 + c) * F), P = O.map(o => [v[o], v[o + 1], v[o + 2]]), M = O.map(o => sum.get(key(o)));
    const side = (i, j) => { const d = dot(P[j].map((x, k) => x - P[i][k]), M[i]); return P[i].map((x, k) => (2 * x + P[j][k] - d * M[i][k]) / 3); };
    const E = [[0, 1], [1, 0], [1, 2], [2, 1], [2, 0], [0, 2]].map(([i, j]) => side(i, j)), mid = [0, 1, 2].map(k => E.reduce((s, e) => s + e[k], 0) / 4 - (P[0][k] + P[1][k] + P[2][k]) / 6);
    const point = (i, j) => {
      const b = i / N, c = j / N, a = 1 - b - c, q = [a, b, c];
      for (let k = 0; k < F; k++) out[w + k] = k === 11 ? v[O[0] + k] : a * v[O[0] + k] + b * v[O[1] + k] + c * v[O[2] + k];
      for (let k = 0; k < 3; k++) out[w + k] = P[0][k] * a ** 3 + P[1][k] * b ** 3 + P[2][k] * c ** 3 + 3 * (E[0][k] * a * a * b + E[1][k] * a * b * b + E[2][k] * b * b * c + E[3][k] * b * c * c + E[4][k] * c * c * a + E[5][k] * c * a * a) + 6 * mid[k] * a * b * c;
      const l = Math.hypot(out[w + 3], out[w + 4], out[w + 5]) || 1; for (let k = 3; k < 6; k++) out[w + k] /= l;
      w += F;
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) { point(i, j); point(i + 1, j); point(i, j + 1); if (i + j < N - 1) { point(i + 1, j); point(i + 1, j + 1); point(i, j + 1); } }
  }
  return out;
}

/** Luz ambiente: qué parte del cielo ve cada vértice */
function ambient(p, a, A, tri) {
  const DIRS = 200, N = 640, n = p.length / 3, light = new Float32Array(n), total = new Float32Array(n), Z = new Float32Array(N * N), X = new Float32Array(n), Y = new Float32Array(n), W = new Float32Array(n);
  const mid = [0, 1, 2].map(k => { let lo = 1e9, hi = -1e9; for (let i = k; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return (lo + hi) / 2; });
  let ext = 0; for (let i = 0; i < n; i++) ext = Math.max(ext, Math.hypot(p[i * 3] - mid[0], p[i * 3 + 1] - mid[1], p[i * 3 + 2] - mid[2])); ext *= 1.02;
  for (let s = 0; s < DIRS; s++) {
    const y = 1 - 2 * (s + 0.5) / DIRS, h = Math.sqrt(1 - y * y), t0 = s * 2.399963, D = [h * Math.cos(t0), y, h * Math.sin(t0)], l = Math.hypot(D[0], D[2]) || 1, R = [D[2] / l, 0, -D[0] / l], U = [D[1] * R[2], D[2] * R[0] - D[0] * R[2], -D[1] * R[0]];
    for (let i = 0; i < n; i++) { const x = p[i * 3] - mid[0], q = p[i * 3 + 1] - mid[1], z = p[i * 3 + 2] - mid[2]; X[i] = ((x * R[0] + z * R[2]) / ext + 1) * N / 2; Y[i] = ((x * U[0] + q * U[1] + z * U[2]) / ext + 1) * N / 2; W[i] = (x * D[0] + q * D[1] + z * D[2]) / ext; }
    Z.fill(-1e9);
    for (let t = 0; t < tri.length; t += 3) {
      const A = tri[t], B = tri[t + 1], C = tri[t + 2], ar = (X[B] - X[A]) * (Y[C] - Y[A]) - (X[C] - X[A]) * (Y[B] - Y[A]); if (!ar) continue;
      const v1 = Math.min(N - 1, Math.max(Y[A], Y[B], Y[C])), u0 = Math.max(0, Math.ceil(Math.min(X[A], X[B], X[C]))), u1 = Math.min(N - 1, Math.max(X[A], X[B], X[C]));
      for (let v = Math.max(0, Math.ceil(Math.min(Y[A], Y[B], Y[C]))); v <= v1; v++) for (let u = u0; u <= u1; u++) {
        const w1 = ((u - X[A]) * (Y[C] - Y[A]) - (X[C] - X[A]) * (v - Y[A])) / ar, w2 = ((X[B] - X[A]) * (v - Y[A]) - (u - X[A]) * (Y[B] - Y[A])) / ar;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const z = W[A] + w1 * (W[B] - W[A]) + w2 * (W[C] - W[A]); if (z > Z[v * N + u]) Z[v * N + u] = z;
      }
    }
    for (let i = 0; i < n; i++) {
      const c = a[i * A] * D[0] + a[i * A + 1] * D[1] + a[i * A + 2] * D[2]; if (c <= 0) continue;
      total[i] += c; const u = Math.min(N - 1, Math.max(0, Math.round(X[i]))), v = Math.min(N - 1, Math.max(0, Math.round(Y[i])));
      if (Z[v * N + u] < W[i] + 0.008 + 0.008 / Math.max(c, 0.15)) light[i] += c;
    }
  }
  return light.map((x, i) => x / (total[i] || 1));
}

function half(x) { // a coma flotante de 16 bits
  const f = new Float32Array([x]), u = new Uint32Array(f.buffer)[0], s = u >>> 16 & 0x8000, e = (u >>> 23 & 255) - 112, m = u >>> 13 & 1023;
  return e <= 0 ? s : e > 30 ? s | 0x7bff : s | e << 10 | m;
}
function pack(name, p, a, A, tri, light, n) {
  const lo = [0, 1, 2].map(k => { let m = 1e9; for (let i = k; i < p.length; i += 3) m = Math.min(m, p[i]); return m; }), sz = [0, 1, 2].map(k => { let m = -1e9; for (let i = k; i < p.length; i += 3) m = Math.max(m, p[i]); return m - lo[k]; }), out = [];
  const planes = (vals, bytes) => { for (let j = 0; j < bytes; j++) { const q = Buffer.alloc(vals.length); for (let i = 0; i < vals.length; i++) q[i] = vals[i] >>> (8 * j); out.push(q); } };
  const delta = (get, mask) => { const r = new Uint32Array(n); let prev = 0; for (let i = 0; i < n; i++) { const x = get(i) & mask; r[i] = (x - prev) & mask; prev = x; } return r; };
  const byte = x => Math.round(255 * Math.min(1, Math.max(0, x)));
  const head = Buffer.alloc(32); head.writeUInt32LE(n, 0); head.writeUInt32LE(tri.length, 4); lo.forEach((x, k) => head.writeFloatLE(x, 8 + k * 4)); sz.forEach((x, k) => head.writeFloatLE(x, 20 + k * 4)); out.push(head);
  for (let k = 0; k < 3; k++) planes(delta(i => Math.round((p[i * 3 + k] - lo[k]) / sz[k] * 65535), 0xffff), 2);
  for (let k = 0; k < 3; k++) planes(delta(i => Math.round(a[i * A + k] * 1023) * 32, 0xffff), 2); // 11 bits: bastan para reflejos limpios
  for (let k = 0; k < 3; k++) planes(delta(i => byte(a[i * A + 3 + k]), 0xff), 1);
  planes(delta(i => byte(light[i]), 0xff), 1);
  planes(delta(i => byte(a[i * A + 6]), 0xff), 1); planes(delta(i => byte(a[i * A + 7]), 0xff), 1); planes(delta(i => a[i * A + 8], 0xff), 1); planes(delta(i => byte(a[i * A + 9]), 0xff), 1);
  for (let k = 0; k < 2; k++) planes(delta(i => half(a[i * A + 10 + k]), 0xffff), 2);
  const dz = new Uint32Array(tri.length); for (let i = 0, prev = 0; i < tri.length; i++) { const d = tri[i] - prev; prev = tri[i]; dz[i] = d << 1 ^ d >> 31; } planes(dz, 4);
  const bin = deflateSync(Buffer.concat(out), { level: 9 });
  writeFileSync(new URL(name + '.bin', outOf(name)), bin);
  console.log(name + '.bin', 'desde', lo.map(x => x.toFixed(2)).join(' '), 'tamaño', sz.map(x => x.toFixed(2)).join(' '), (bin.length / 1e3).toFixed(0), 'kB');
}
for (const name of only.length ? only : Object.keys(MODELS)) await convert(name);
await browser.close();
