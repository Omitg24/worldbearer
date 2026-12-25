/** Lo que comparten los lienzos WebGL propios: la figura (statue.ts), la sala (hall.ts) y el cielo (sky.ts) */
export const HEAD = '#version 300 es\nprecision highp float;precision highp sampler2DShadow;\n';

export const norm = (v: number[]) => { const l = Math.hypot(...v); return v.map(x => x / l); };
export const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vec = (v: number[]) => `vec3(${v.map(x => x.toFixed(5)).join()})`;

export const NOISE = `
float hash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 film(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}`;

/** El sol de Titán: el mismo para la figura y para la sala */
export const LIGHT = norm([-0.8, 0.66, 0.42]);
const SIDE = norm(cross([0, 1, 0], LIGHT)), UP = cross(LIGHT, SIDE);
/** uBox: altura del centro del mapa de sombras y su alcance */
export const TO_LIGHT = `
const vec3 L=${vec(LIGHT)};uniform vec2 uBox;
vec3 toLight(vec3 p){p.y-=uBox.x;return vec3(dot(p,${vec(SIDE)}),dot(p,${vec(UP)}),-dot(p,L))/uBox.y;}`;
export const SHADOW_AT = `
uniform sampler2DShadow uShadow;
float shadowAt(vec3 p,float soft){
  vec3 s=toLight(p)*.5+.5;float sum=0.;
  for(int i=0;i<16;i++){float r=sqrt((float(i)+.5)/16.)*soft,a=float(i)*2.4;sum+=texture(uShadow,vec3(s.xy+r*vec2(cos(a),sin(a)),s.z-.0012));}
  return sum/16.;
}`;

/** Empieza a compilar y vuelve enseguida: hay que esperar a `linked` antes de usarlo */
export function program(gl: WebGL2RenderingContext, vert: string, frag: string) {
  const p = gl.createProgram(), at: Record<string, WebGLUniformLocation | null> = {};
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s);
  }
  gl.linkProgram(p);
  return { p, u: (name: string) => at[name] ??= gl.getUniformLocation(p, name) };
}

/** Espera a que estén compilados sin parar la página, si el navegador sabe hacerlo aparte */
export async function linked(gl: WebGL2RenderingContext, ps: { p: WebGLProgram }[]) {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  while (ext && !gl.isContextLost() && !ps.every(({ p }) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) await new Promise(ok => setTimeout(ok, 8));
  if (gl.isContextLost()) throw new Error('Se ha perdido la gráfica');
  for (const { p } of ps) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p), ...(gl.getAttachedShaders(p) ?? []).map(s => gl.getShaderInfoLog(s))].join('\n'));
}

/** Sube una malla y devuelve cómo dibujarla y cómo borrarla. `attribs`: [número, componentes, tipo, normalizado, desde] */
export function upload(gl: WebGL2RenderingContext, data: AllowSharedBufferSource, index: Uint32Array, stride: number, attribs: [number, number, number, boolean, number][]) {
  const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (const [i, size, type, normalized, from] of attribs) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, normalized, stride, from); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  return {
    draw() { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0); },
    free() { gl.deleteVertexArray(vao); gl.deleteBuffer(vb); gl.deleteBuffer(ib); },
  };
}
