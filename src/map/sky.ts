import { HEAD, linked, program } from './gl';

/**
 * El fondo de los viajes entre temas (ver voyage.ts), detrás del globo y por delante del fondo del tema: el espacio con sus estrellas y, al llegar al
 * holograma, el haz del proyector y la esfera de líneas. Solo existe mientras dura el viaje.
 */
export interface Sky {
  x: number; y: number; r: number; // centro y radio del globo en pantalla, en píxeles CSS
  space: number;  // cuánto tapa el fondo del tema, de 0 a 1
  stars: number;  // brillo de las estrellas
  speed: number;  // hacia delante (positivo) o alejándose
  glow: number;   // destello del planeta visto de lejos
  tint?: [number, number, number]; // su color; si no, azul
  wire: number;   // hasta dónde llega la esfera de líneas, de 0 (abajo) a 1
  beam: number;   // luz del proyector y de las líneas
  lat: number; lng: number;
}
const STARS = 1300;

const FULL = HEAD + 'void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}';
const BACK = HEAD + `
uniform vec3 uGlobe,uTint;uniform float uSpace,uGlow,uWire,uBeam,uTime;uniform vec2 uTurn;out vec4 color;
// rejilla de meridianos y paralelos cada 15 grados
float grid(vec3 n){
  float c=cos(uTurn.x),s=sin(uTurn.x);n=vec3(n.x,n.y*c+n.z*s,n.z*c-n.y*s);
  vec2 g=vec2(atan(n.x,n.z)+uTurn.y,asin(clamp(n.y,-1.,1.)))/.2617994;
  vec2 w=vec2(1./max(.12,sqrt(1.-n.y*n.y)),1.)*2.6/uGlobe.z/.2617994,d=abs(fract(g-.5)-.5);
  vec2 l=1.-smoothstep(w*.35,w,d);
  return max(l.x*step(abs(n.y),.97),l.y);
}
void main(){
  vec2 p=(gl_FragCoord.xy-uGlobe.xy)/uGlobe.z;float q=dot(p,p);
  vec3 c=vec3(0);
  float far=length(gl_FragCoord.xy-uGlobe.xy);
  c+=uTint*uGlow*(exp(-far*far/900.)*.9+.35*exp(-far/60.));
  if(uBeam>0.){
    vec3 cy=vec3(.16,.9,1.);
    float top=-1.+2.12*uWire,flick=.92+.08*sin(uTime*47.)*sin(uTime*31.);
    if(q<1.){float z=sqrt(1.-q),on=step(p.y,top);
      c+=cy*on*uBeam*flick*(grid(vec3(p,z))*.85+grid(vec3(p,-z))*.22+.05+.4*pow(1.-z,3.));
      c+=cy*uBeam*exp(-abs(p.y-top)*uGlobe.z*.22)*1.1*step(uWire,.999);}
    // el haz: del foco del suelo al borde del globo
    float h=(p.y+1.38)/1.3,half_=mix(.1,1.02,clamp(h,0.,1.));
    float inside=smoothstep(half_,half_*.72,abs(p.x))*smoothstep(0.,.06,h)*smoothstep(1.5,.2,h);
    c+=cy*uBeam*flick*inside*(.13+.05*sin(p.x*60.+uTime*3.));
  }
  color=vec4(c,max(uSpace,clamp(max(c.r,max(c.g,c.b)),0.,1.)));
}`;
const STAR_VERT = HEAD + `
uniform vec3 uGlobe;uniform vec2 uSize;uniform float uTravel,uStretch,uPx;out vec2 vAt;out vec4 vTint;out float vLen;
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){
  float i=float(gl_InstanceID)+1.;
  float z=fract(h(i*.73)-uTravel);z=mix(.06,1.,z);
  vec2 dir=vec2(h(i),h(i*1.37+.5))*2.-1.;
  vec2 a=dir*.62*uSize.x/z,b=dir*.62*uSize.x/(z+uStretch);
  vec2 along=a-b;float len=length(along);along=len>.001?along/len:vec2(1,0);
  float w=uPx*(.55+1.5*h(i*2.1)*h(i*3.3))*mix(1.9,.7,z);
  vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  vec2 at=mix(b,a,k.x*.5+.5)+along*k.x*w+vec2(-along.y,along.x)*k.y*w;
  vAt=vec2(k.x*(len*.5+w)/w,k.y);vLen=len*.5/w;
  float t=h(i*5.7);
  vTint=vec4(t<.2?vec3(1.,.82,.62):t<.6?vec3(.72,.84,1.):vec3(1),smoothstep(1.,.75,z)*smoothstep(.06,.12,z)/(1.+len/w*.12));
  gl_Position=vec4((uGlobe.xy+at)/uSize*2.-1.,0,1);
}`;
const STAR_FRAG = HEAD + `
in vec2 vAt;in vec4 vTint;in float vLen;uniform float uStars;out vec4 color;
void main(){float d=length(vec2(max(abs(vAt.x)-vLen,0.),vAt.y)),a=smoothstep(1.,.1,d)*vTint.a*uStars;color=vec4(vTint.rgb*a,a);}`;

type Made = ReturnType<typeof make>;
let spare: Made = null;
/** Compila el cielo antes de que haga falta (al abrir el panel Tema): el primer viaje arranca sin esperar */
export function warmSky() { spare ??= make(); }
/** null si no hay WebGL: el viaje sigue sin fondo */
export function createSky() {
  const sky = spare ?? make(); spare = null;
  sky?.show();
  return sky;
}

function make() {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  canvas.id = 'sky'; canvas.setAttribute('aria-hidden', 'true');
  const back = program(gl, FULL, BACK), star = program(gl, STAR_VERT, STAR_FRAG);
  gl.bindVertexArray(gl.createVertexArray());
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let travel = 0, time = 0, ready = false;
  linked(gl, [back, star]).then(() => { ready = true; }, err => { if (canvas.isConnected) console.warn('El viaje va sin estrellas', err); });
  return {
    show() { document.getElementById('backdrop')!.after(canvas); }, // tapa el fondo del tema
    draw(s: Sky, dt: number) {
      if (!ready) return;
      const d = Math.min(1.5, devicePixelRatio || 1), W = Math.round(innerWidth * d), H = Math.round(innerHeight * d);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      travel += s.speed * dt; time += dt;
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const globe = [s.x * d, H - s.y * d, Math.max(1, s.r * d)] as const, rad = Math.PI / 180;
      gl.useProgram(back.p);
      gl.uniform3f(back.u('uGlobe'), ...globe); gl.uniform1f(back.u('uSpace'), s.space); gl.uniform1f(back.u('uGlow'), s.glow);
      gl.uniform3f(back.u('uTint'), ...(s.tint ?? [0.35, 0.62, 1]));
      gl.uniform1f(back.u('uWire'), s.wire); gl.uniform1f(back.u('uBeam'), s.beam); gl.uniform1f(back.u('uTime'), time);
      gl.uniform2f(back.u('uTurn'), s.lat * rad, s.lng * rad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (s.stars < 0.004) return;
      gl.useProgram(star.p);
      gl.uniform3f(star.u('uGlobe'), ...globe); gl.uniform2f(star.u('uSize'), W, H); gl.uniform1f(star.u('uPx'), d);
      gl.uniform1f(star.u('uTravel'), ((travel % 1) + 1) % 1); gl.uniform1f(star.u('uStretch'), Math.abs(s.speed) * 0.035); gl.uniform1f(star.u('uStars'), s.stars);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, STARS);
    },
    free() { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); },
  };
}
