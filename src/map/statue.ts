import meshUrl from '../assets/props/atlas.bin?url';
import skinUrl from '../assets/props/atlas.webp?url';
import { HEAD, NOISE, SHADOW_AT, TO_LIGHT, linked, program, upload } from './gl';
import { createHall } from './hall';
import { loadProp, loadSkin, type Mesh } from './mesh';

/**
 * El Atlas del tema Titán: una malla de bronce con sus texturas (scripts/props.mjs) dibujada con WebGL sobre el mapa, con la misma cámara que
 * MapLibre. El globo entra como esfera invisible en la profundidad: así tapa lo que queda detrás y deja delante la
 * cabeza y los dedos. De paso le pone el volumen, la luz y la sombra que le hace la figura.
 *
 * Unidades: el radio del globo es 1 y su centro el origen; x a la derecha, y arriba, z hacia quien mira.
 * Solo se dibuja cuando cambia la cámara; girar el globo no la cambia.
 *
 * Al llegar al tema (voyage.ts) se ve entera y dentro de su sala: `enter` prepara la sala, `leave` la borra.
 */
export interface View {
  w: number; h: number;   // tamaño de la ventana, en píxeles CSS
  x: number; y: number;   // punto de la pantalla al que apunta la cámara
  f: number;              // distancia focal
  R: number;              // radio de la esfera
  pitch: number;          // inclinación de la vista, en radianes
  hall?: { light: number; open: number; time: number }; // luz de la sala, cuánto se ve (de 0 a 1) y segundos, para lo que se mueve
}
export interface Statue {
  draw(v: View): void;
  /** Prepara la sala; false si no se puede (sin WebGL o sin la malla) */
  enter(): Promise<boolean>;
  leave(): void;
  /** Suelta la gráfica: ya no se puede volver a usar */
  free(): void;
}

const SHADOW = 2048, HALL_PIXELS = 2.8e6; // la sala llena la pantalla: en 4K se dibuja a menos resolución
const BUST: [number, number] = [-1.1, 2.9], WHOLE: [number, number] = [-2.9, 4.4]; // mapas de sombras: altura del centro y alcance
const TILT = 0.35; // cuánto acompaña la figura al inclinar la vista

let mesh: Promise<Mesh> | null = null;
/** Adelanta la descarga, para que esté todo al llegar */
export function preload() { (mesh ??= loadProp(meshUrl)).catch(() => { /* se avisa al usarla */ }); }

/** La cámara de MapLibre en las unidades de la figura: centro del globo, punto de la pantalla al que apunta y focal */
export function lens(v: View) {
  const s = Math.sin(v.pitch), c = Math.cos(v.pitch);
  return {
    globe: [0, -s, -v.f / v.R - c] as [number, number, number],
    at: [2 * v.x / v.w - 1, 1 - 2 * v.y / v.h] as [number, number],
    focal: [2 * v.f / v.w, 2 * v.f / v.h] as [number, number],
  };
}

/** Devuelve algo que dibujar aunque falle: sin WebGL o sin la malla, el tema se queda sin figura y ya está */
export function createStatue(canvas: HTMLCanvasElement): Statue {
  let paint: Awaited<ReturnType<typeof build>> | null = null, view: View | null = null, key = '', turn = 0;
  const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  const start = async () => {
    if (!gl) return;
    const mine = ++turn; // si la gráfica se pierde y vuelve a medias, manda el último intento
    try {
      const p = await build(gl, await (mesh ??= loadProp(meshUrl)));
      if (mine !== turn) return;
      paint = p;
      key = ''; if (view) api.draw(view);
      canvas.classList.add('on');
    } catch (err) { if (mine !== turn) return; mesh = null; console.warn('No se pudo preparar la figura de Atlas', err); }
  };
  const api: Statue = {
    draw(v) {
      view = v;
      const k = [v.w, v.h, v.x.toFixed(1), v.y.toFixed(1), v.R.toFixed(1), v.pitch.toFixed(3), devicePixelRatio, v.hall?.time].join();
      if (!paint || k === key) return;
      key = k;
      const d = Math.min(2, devicePixelRatio || 1, v.hall ? Math.sqrt(HALL_PIXELS / (v.w * v.h)) : 2), W = Math.round(v.w * d), H = Math.round(v.h * d);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      paint.draw(v);
    },
    async enter() {
      try {
        await ready;
        return paint ? await paint.enter() : false;
      } catch (err) { console.warn('No se pudo preparar la sala de Atlas', err); return false; }
    },
    leave() { key = ''; paint?.leave(); },
    free() { turn++; paint = null; gl?.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); turn++; paint = null; });
  canvas.addEventListener('webglcontextrestored', start);
  const ready = start();
  return api;
}

/* ---------- sombreadores ---------- */
const VERT = HEAD + `
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNor;layout(location=2) in vec4 aCol;layout(location=3) in vec4 aSkin;layout(location=4) in vec2 aUv;
uniform vec3 uLo,uSize,uGlobe;uniform vec2 uTurn,uAt,uFocal;uniform vec2 uDepth;
out vec3 vPos,vNor,vEye;out vec4 vMat;out vec2 vUv; // vMat: luz ambiente, metal y rugosidad
void main(){
  vPos=uLo+aPos*uSize;vNor=aNor;vMat=vec4(aCol.a,aSkin.xy,0.);vUv=aUv;
  vec3 q=vec3(vPos.x,vPos.y*uTurn.x+vPos.z*uTurn.y,vPos.z*uTurn.x-vPos.y*uTurn.y)+uGlobe;
  vEye=vec3(-uGlobe.x,-uGlobe.y*uTurn.x+uGlobe.z*uTurn.y,-uGlobe.z*uTurn.x-uGlobe.y*uTurn.y);
  gl_Position=vec4(q.xy*uFocal-q.z*uAt,(-q.z*(uDepth.y+uDepth.x)-2.*uDepth.y*uDepth.x)/(uDepth.y-uDepth.x),-q.z);
}`;
const DEPTH_VERT = HEAD + `layout(location=0) in vec3 aPos;uniform vec3 uLo,uSize;${TO_LIGHT}
void main(){gl_Position=vec4(toLight(uLo+aPos*uSize),1.);}`;
const FRAG = HEAD + `precision highp sampler2DArray;
in vec3 vPos,vNor,vEye;in vec4 vMat;in vec2 vUv;out vec4 color;
uniform sampler2DArray uSkin;uniform bool uIsGlobe;uniform vec2 uHall; // luz de la sala y cuánto se ve
${TO_LIGHT}${SHADOW_AT}${NOISE}

// lo que se pinta encima del globo: sombra propia, la de la figura y un reflejo mate
vec4 globe(vec3 n,vec3 v){
  float sun=smoothstep(-.35,.75,dot(n,L)),lit=sun*mix(.35,1.,shadowAt(vPos*1.004,.012));
  float neck=smoothstep(.55,.97,dot(n,normalize(vec3(.05,-.8,.5))))*.3;
  float dark=1.-(1.-.64*(1.-lit))*(1.-neck);
  vec3 add=vec3(1.,.82,.6)*(pow(max(dot(n,normalize(L+v)),0.),7.)*.13*lit);
  return vec4(add*uHall.x,1.-(1.-dark*.96)*uHall.x);
}

const vec3 SUN=vec3(1.,.79,.56),RIM=vec3(.42,.52,.70),FIRE=vec3(1.,.42,.16);
const vec3 rimAt=normalize(vec3(.85,.25,-.5)),fireAt=normalize(vec3(.35,-.75,.45));
/** Lo que se refleja de la sala en esa dirección, más borroso cuanto más áspero */
vec3 around(vec3 d,float rough,float sun){
  float k=mix(60.,2.5,sqrt(rough));
  vec3 c=mix(vec3(.15,.085,.05),vec3(.30,.29,.30),smoothstep(-.9,.9,d.y))*(1.+(1.-rough)*1.4*(noise(d*3.+4.)-.5));
  c+=SUN*mix(2.6,.6,rough)*exp(k*(dot(d,L)-1.))*sun+RIM*mix(2.4,.7,rough)*exp(k*.6*(dot(d,rimAt)-1.))+FIRE*mix(.9,.3,rough)*exp(k*.5*(dot(d,fireAt)-1.));
  float b=dot(vPos,d),h=b*b-dot(vPos,vPos)+1.;                       // el globo, reflejado
  return mix(c,vec3(.17,.11,.065),step(0.,h)*step(b,0.)*(1.-.5*rough));
}
float sheen(float nh,float nl,float nv,float a){float d=(nh*a*a-nh)*nh+1.;a*=a;return a/(d*d)*.5/(nl*sqrt(nv*nv*(1.-a)+a)+nv*sqrt(nl*nl*(1.-a)+a)+1e-4);}

void main(){
  vec3 n=normalize(vNor),v=normalize(vEye-vPos);
  if(uIsGlobe){color=globe(n,v);return;}
  if(!gl_FrontFacing)n=-n;
  vec3 smoothN=n,dx=dFdx(vPos),dy=dFdy(vPos);vec2 ux=dFdx(vUv),uy=dFdy(vUv);
  vec4 A=texture(uSkin,vec3(vUv,0.)),R=texture(uSkin,vec3(vUv,2.));vec3 b=texture(uSkin,vec3(vUv,1.)).xyz*2.-1.;
  vec3 p2=cross(dy,n),p1=cross(n,dx),T=p2*ux.x+p1*uy.x,B=p2*ux.y+p1*uy.y;float m=max(dot(T,T),dot(B,B)); // el relieve, sin tangentes guardadas
  if(m>0.)n=normalize((T*b.x-B*b.y)/sqrt(m)+n*b.z);
  // la textura no llega a los poros: el grano de la fundición se añade aquí
  float grain=fbm(vPos*42.);
  vec3 q1=cross(dy,n),q2=cross(n,dx);float det=dot(dx,q1);
  n=normalize(max(abs(det),1e-9)*n-.0012*sign(det)*(dFdx(grain)*q1+dFdy(grain)*q2));

  float ao=vMat.x,metal=vMat.y*R.g,rough=clamp(vMat.z*R.r*(.85+.3*grain),.26,1.);
  vec3 wide=fwidth(n);rough=min(1.,sqrt(rough*rough+min(.18,.5*dot(wide,wide)))); // sin chispas donde el relieve es más fino que un punto
  vec3 base=pow(A.rgb,vec3(2.2))*vec3(1.75,1.5,1.3);
  base=mix(base*.45,base,smoothstep(.15,.75,vMat.x));                                                         // más oscuro en los huecos
  float l=length(vPos),cover=clamp(dot(smoothN,-vPos/l)*.5+.5,0.,1.)/(l*l);ao*=1.-.85*min(1.,cover);              // lo que tapa el globo
  float lined=dot(vPos,L),near=sqrt(max(dot(vPos,vPos)-lined*lined,0.)),world=lined<0.?smoothstep(.88,1.1,near):1.; // la sombra del globo sobre la figura
  float shade=shadowAt(vPos+smoothN*.02,.0045)*world,key=max(dot(n,L),0.)*shade,nv=max(dot(n,v),.04);
  vec3 f0=mix(vec3(.04),base,metal),body=base*(1.-metal*.75),h=normalize(L+v);
  vec3 lin=body*mix(vec3(.13,.085,.06),vec3(.17,.18,.21),n.y*.5+.5)*ao*1.5;
  lin+=SUN*3.2*key*(body*.5+min(4.,sheen(max(dot(n,h),0.),key+1e-3,nv,rough*rough))*(f0+(1.-f0)*pow(1.-max(dot(v,h),0.),5.)));
  lin+=(RIM*1.1*max(dot(n,rimAt),0.)+FIRE*.5*max(dot(n,fireAt),0.))*body*ao;
  vec4 k=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float g=min(k.x*k.x,exp2(-9.28*nv))*k.x+k.y;vec2 ab=vec2(-1.04,1.04)*g+k.zw;
  lin+=around(reflect(-v,n),rough,mix(.25,1.,shade))*(f0*ab.x+ab.y)*clamp(pow(nv+ao,exp2(-16.*rough-1.))-1.+ao,0.,1.)*1.5;
  float a=max(smoothstep(-2.42,-1.95,vPos.y),uHall.y);                             // de cintura para abajo, a la sombra
  vec3 c=pow(film(lin*max(mix(.35,1.,smoothstep(-2.3,-1.2,vPos.y)),uHall.y)),vec3(1./2.2))*uHall.x;
  color=vec4(c*a,a);
}`;

async function build(gl: WebGL2RenderingContext, m: Mesh) {
  const { p, u } = program(gl, VERT, FRAG), depth = program(gl, DEPTH_VERT, HEAD + 'void main(){}');
  const [skin] = await Promise.all([loadSkin(gl, skinUrl), linked(gl, [{ p }, depth])]);
  const figure = { ...m, ...upload(gl, m.data, m.index, 28, [[0, 3, gl.UNSIGNED_SHORT, true, 0], [1, 3, gl.SHORT, true, 8], [2, 4, gl.UNSIGNED_BYTE, true, 16], [3, 4, gl.UNSIGNED_BYTE, true, 20], [4, 2, gl.HALF_FLOAT, false, 24]]) };
  const [NU, NV] = [128, 64], pts: number[] = [], tri: number[] = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const a = i / NU * 2 * Math.PI, t = j / NV * Math.PI; pts.push(Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a));
    if (i < NU && j < NV) { const k = j * (NU + 1) + i; tri.push(k, k + 1, k + NU + 1, k + 1, k + NU + 2, k + NU + 1); }
  }
  const ball = upload(gl, new Float32Array(pts), new Uint32Array(tri), 0, [[0, 3, gl.FLOAT, false, 0], [1, 3, gl.FLOAT, false, 0]]);
  gl.enable(gl.DEPTH_TEST);

  // la luz y la figura no se mueven entre sí: cada mapa de sombras se hace una sola vez
  const shadows = (box: [number, number]) => {
    const tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth.p); gl.uniform2f(depth.u('uBox'), ...box);
    gl.uniform3fv(depth.u('uLo'), figure.lo); gl.uniform3fv(depth.u('uSize'), figure.size); figure.draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    return tex;
  };
  const bust = shadows(BUST);
  let hall: { room: Awaited<ReturnType<typeof createHall>>; tex: WebGLTexture } | null = null, visit = 0;

  const leave = () => { visit++; hall?.room.free(); if (hall) gl.deleteTexture(hall.tex); hall = null; };
  return {
    async enter() {
      leave();
      const mine = visit, room = await createHall(gl);
      if (mine !== visit) { room.free(); return false; } // ha tardado tanto que el viaje ya acabó
      hall = { room, tex: shadows(WHOLE) };
      return true;
    },
    leave,
    draw(v: View) {
      const { globe, at, focal } = lens(v), z = globe[2];
      const inside = hall && v.hall, box = inside ? WHOLE : BUST;
      const near = Math.max(0.05, -z - 4), range: [number, number] = inside ? [0.4, 60] : [near, near + 9];
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, inside ? hall!.tex : bust);
      gl.useProgram(p);
      gl.uniform1i(u('uSkin'), 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, skin); gl.activeTexture(gl.TEXTURE0);
      gl.uniform3f(u('uGlobe'), ...globe); gl.uniform2f(u('uAt'), ...at); gl.uniform2f(u('uFocal'), ...focal); gl.uniform2f(u('uDepth'), ...range); gl.uniform2f(u('uBox'), ...box);
      gl.uniform2f(u('uTurn'), Math.cos(TILT * v.pitch), Math.sin(TILT * v.pitch));
      gl.uniform2f(u('uHall'), v.hall?.light ?? 1, inside ? v.hall!.open : 0);
      gl.uniform1i(u('uIsGlobe'), 1); gl.uniform3f(u('uLo'), 0, 0, 0); gl.uniform3f(u('uSize'), 1, 1, 1); ball.draw();
      gl.uniform1i(u('uIsGlobe'), 0);
      gl.uniform3fv(u('uLo'), figure.lo); gl.uniform3fv(u('uSize'), figure.size); figure.draw();
      if (inside) hall!.room.draw({ globe, at, focal, depth: range, box, ...v.hall! });
    },
  };
}
