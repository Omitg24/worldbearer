/** Las mallas que prepara scripts/props.mjs, listas para la gráfica */
export interface Mesh { data: ArrayBuffer; index: Uint32Array; lo: Float32Array; size: Float32Array }

/** Dónde va cada componente guardado: [desde qué byte, cuántos bytes ocupa] */
type Layout = { stride: number; parts: [at: number, bytes: 1 | 2][] };
const bytes = (from: number, n: number): [number, 1][] => Array.from({ length: n }, (_, i) => [from + i, 1]);
const words = (from: number, n: number): [number, 2][] => Array.from({ length: n }, (_, i) => [from + 2 * i, 2]);
/** Posición (3 × u16), 2 bytes, normal (3 × i16), 2 bytes, color y luz ambiente (4 × u8), metal, rugosidad, textura y luz propia (4 × u8), uv (2 × f16) */
const PROP: Layout = { stride: 28, parts: [...words(0, 3), ...words(8, 3), ...bytes(16, 8), ...words(24, 2)] };

async function unpack(url: string, { stride, parts }: Layout): Promise<Mesh> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const b = new Uint8Array(buf), [n, m] = new Uint32Array(buf, 0, 2);
  let o = 32;
  const data = new ArrayBuffer(n * stride), u16 = new Uint16Array(data), u8 = new Uint8Array(data);
  for (const [at, size] of parts) {
    if (size === 2) for (let i = 0, p = 0, w = at / 2; i < n; i++, w += stride / 2) u16[w] = p = (p + b[o + i] + (b[o + n + i] << 8)) & 0xffff;
    else for (let i = 0, p = 0, w = at; i < n; i++, w += stride) u8[w] = p = (p + b[o + i]) & 0xff;
    o += n * size;
  }
  const index = new Uint32Array(m);
  for (let i = 0, p = 0; i < m; i++) { const z = b[o + i] | b[o + m + i] << 8 | b[o + 2 * m + i] << 16 | b[o + 3 * m + i] << 24; index[i] = p += z >>> 1 ^ -(z & 1); }
  return { data, index, lo: new Float32Array(buf, 8, 3), size: new Float32Array(buf, 20, 3) };
}
export const loadProp = (url: string) => unpack(url, PROP);

/**
 * Las texturas de un modelo: una imagen con tres columnas (color, relieve y rugosidad·metal·luz) y una fila por material.
 * Se sube de una vez y la propia gráfica la reparte en capas: la 3·fila+columna.
 */
export async function loadSkin(gl: WebGL2RenderingContext, url: string): Promise<WebGLTexture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const image = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const S = image.width / 3, rows = image.height / S, whole = gl.createTexture(), skin = gl.createTexture(), from = gl.createFramebuffer(), to = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, whole);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, image.width, image.height);
  // por franjas y cediendo el paso: una imagen grande de golpe se come varios fotogramas
  for (let r = 0; r < image.height; r += 1024) {
    const h = Math.min(1024, image.height - r), band = await createImageBitmap(image, 0, r, image.width, h, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (gl.isContextLost()) throw new Error('Se ha perdido la gráfica');
    gl.bindTexture(gl.TEXTURE_2D, whole); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, gl.RGBA, gl.UNSIGNED_BYTE, band); band.close();
    await new Promise(ok => setTimeout(ok, 4));
  }
  image.close();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, skin);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(S)) + 1, gl.RGBA8, S, S, rows * 3);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, whole, 0);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
  for (let i = 0; i < rows * 3; i++) {
    const x = i % 3 * S, y = Math.floor(i / 3) * S;
    gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, skin, 0, i); gl.blitFramebuffer(x, y, x + S, y + S, 0, 0, S, S, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(from); gl.deleteFramebuffer(to); gl.deleteTexture(whole);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const fine = gl.getExtension('EXT_texture_filter_anisotropic');
  if (fine) gl.texParameterf(gl.TEXTURE_2D_ARRAY, fine.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return skin;
}
