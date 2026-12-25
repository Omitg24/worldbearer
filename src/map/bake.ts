import { linked, program } from './gl';

/**
 * La parte quieta de un paisaje: montañas, dunas, cuevas. Se calcula una sola vez, con todo el detalle que haga falta y a
 * la resolución de la pantalla, y se guarda en una textura; luego, en cada fotograma, solo hay que leerla.
 *
 * Se pinta por franjas, unos milisegundos cada vez, para no parar lo que se esté viendo. Si la gráfica es lenta, sale con
 * menos puntos. Es más ancha que la ventana: al abrir un panel el paisaje se corre a un lado y no hay que repetirla.
 */
export const FULL = '#version 300 es\nprecision highp float;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}';
const SHOTS = [[-.125, -.375], [.375, -.125], [-.375, .125], [.125, .375]] as const; // desde dónde se mira dentro de cada punto
const WIDE = 1.4, MOST = 6e6, LONG = 2500; // cuánto más ancha; puntos de la ventana como mucho; y ms que puede tardar en total

/** Espera a que la gráfica acabe lo pedido, sin parar la página */
async function done(gl: WebGL2RenderingContext) {
  const t = performance.now(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
  gl.flush();
  do await new Promise(ok => setTimeout(ok, 1)); while (!gl.isContextLost() && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED);
  gl.deleteSync(sync);
  if (gl.isContextLost()) throw new Error('Se ha perdido la gráfica');
  return performance.now() - t;
}

/** Números al azar, siempre los mismos: así el paisaje es igual en todos los equipos. En cada punto van también los de sus vecinos, para leerlos de una vez */
export function dice(gl: WebGL2RenderingContext) {
  const N = 256, px = new Uint8Array(N * N * 4), at = (x: number, y: number) => {
    let n = Math.imul(Math.imul(x << 24 >> 24, 1597334673) ^ Math.imul(y << 24 >> 24, 3812015801), 1597334673);
    n ^= n >>> 15; n = Math.imul(n, 2246822519); return (n ^ n >>> 13) >>> 24;
  };
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++) { px[o++] = at(x, y); px[o++] = at(x + 1, y); px[o++] = at(x, y + 1); px[o++] = at(x + 1, y + 1); }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  return tex;
}

export interface Still { tex: WebGLTexture; w: number; h: number; area: number } // para qué ventana es, y su medio ancho en altos de ventana

export async function createBake(gl: WebGL2RenderingContext, frag: string) {
  const s = program(gl, FULL, frag), none = gl.createVertexArray(), random = dice(gl);
  await linked(gl, [s]);
  let now: Still | null = null, turn = 0;
  /** La pinta para una ventana de ese tamaño. Devuelve si ha llegado a cambiarla: si entretanto se pide otra, se deja */
  const paint = async (w: number, h: number): Promise<boolean> => {
    const mine = ++turn, most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, area = WIDE / 2 * w / h, fb = gl.createFramebuffer();
    let tex: WebGLTexture | null = null, d = Math.min(2, devicePixelRatio || 1, Math.sqrt(MOST / (w * h)), most / (w * WIDE), most / h), W = 0, H = 0;
    const fresh = () => {
      gl.deleteTexture(tex); tex = gl.createTexture(); W = Math.max(1, Math.round(w * WIDE * d)); H = Math.max(1, Math.round(h * d));
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    fresh();
    try {
      for (let y = 0, rows = 8, tried = false; y < H;) {
        const n = Math.min(rows, H - y);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, W, n);
        gl.useProgram(s.p); gl.uniform2f(s.u('uSize'), W, H); gl.uniform2f(s.u('uArea'), area, .5 * w / h); gl.bindVertexArray(none); gl.bindTexture(gl.TEXTURE_2D, random);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(s.u('uPart'), 1 / SHOTS.length);
        for (const at of SHOTS) { gl.uniform2f(s.u('uShot'), at[0], at[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); }
        gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const ms = await done(gl);
        if (mine !== turn) { gl.deleteTexture(tex); return false; }
        const all = ms * H / n; // abajo está lo más costoso: sale por lo alto
        if (!tried && y >= 8 && (tried = true) && all > 2 * LONG) { d *= Math.max(.2, Math.sqrt(LONG / all)); fresh(); y = 0; rows = 8; continue; }
        y += n; rows = Math.max(4, Math.min(256, ms < 7 ? rows * 2 : ms > 14 ? rows >> 1 : rows));
      }
    } finally { gl.deleteFramebuffer(fb); }
    if (now) gl.deleteTexture(now.tex);
    now = { tex: tex!, w, h, area };
    return true;
  };
  return {
    paint,
    get now() { return now; },
    free() { turn++; if (now) gl.deleteTexture(now.tex); gl.deleteTexture(random); gl.deleteProgram(s.p); gl.deleteVertexArray(none); },
  };
}
