import { HEAD, LIGHT, NOISE, SHADOW_AT, TO_LIGHT, linked, program, upload } from './gl';

/**
 * La sala de Titán: solo se ve al llegar al tema, mientras la cámara avanza hacia Atlas (ver voyage.ts). Va en el mismo
 * lienzo y con las mismas unidades que la figura: el radio del globo es 1 y su centro, el origen.
 */
export const GROUND = -5.95, PLINTH = -3.06; // suelo y base de la escultura
const WALL = -5.4, DOOR = 2.55, DOOR_TOP = 2.1;
const [STONE, FLOOR, BRONZE, CLOTH, FRAME] = [0, 1, 2, 3, 4];

function geometry() {
  const v: number[] = [], tri: number[] = []; // posición, normal, (u, v) del material y material
  const at = () => v.length / 9;
  const quad = (o: number[], a: number[], b: number[], n: number[], mat: number, uv = [0, 0, 1, 1]) => {
    const k = at();
    for (const [s, t] of [[0, 0], [1, 0], [0, 1], [1, 1]]) v.push(...o.map((x, i) => x + a[i] * s + b[i] * t), ...n, uv[0] + (uv[2] - uv[0]) * s, uv[1] + (uv[3] - uv[1]) * t, mat);
    tri.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  };
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: number) => {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    quad([x0, y0, z1], [w, 0, 0], [0, h, 0], [0, 0, 1], mat, [0, 0, w, h]);
    quad([x0, y0, z0], [0, 0, d], [0, h, 0], [-1, 0, 0], mat, [0, 0, d, h]); quad([x1, y0, z0], [0, 0, d], [0, h, 0], [1, 0, 0], mat, [0, 0, d, h]);
    quad([x0, y1, z0], [w, 0, 0], [0, 0, d], [0, 1, 0], mat, [0, 0, w, d]); quad([x0, y0, z0], [w, 0, 0], [0, 0, d], [0, -1, 0], mat, [0, 0, w, d]);
  };
  // perfil [radio, altura, hondura de las estrías] girado alrededor del eje
  const lathe = (cx: number, cz: number, prof: number[][]) => {
    const N = 160, k = at(), rad = (r: number, f: number, a: number) => r * (1 - f * Math.abs(Math.sin(a * 10)));
    prof.forEach(([r, y, f], j) => {
      const [p, q] = [prof[Math.max(0, j - 1)], prof[Math.min(prof.length - 1, j + 1)]], slope = -(q[0] - p[0]) / ((q[1] - p[1]) || 1e-3);
      for (let i = 0; i <= N; i++) {
        const a = i / N * 2 * Math.PI, R = rad(r, f, a), e = 0.01, dr = (rad(r, f, a + e) - rad(r, f, a - e)) / (2 * e);
        const nx = Math.sin(a) * R - Math.cos(a) * dr, nz = Math.cos(a) * R + Math.sin(a) * dr, l = Math.hypot(nx, nz, slope * R) || 1;
        v.push(cx + Math.sin(a) * R, y, cz + Math.cos(a) * R, nx / l, slope * R / l, nz / l, a, y, STONE);
      }
    });
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < N; i++) { const o = k + j * (N + 1) + i; tri.push(o, o + 1, o + N + 1, o + 1, o + N + 2, o + N + 1); }
  };
  const column = (x: number, z: number) => {
    const g = GROUND, r = 0.66, top = 5.2;
    box(x - 1, x + 1, g, g + 0.28, z - 1, z + 1, STONE);
    lathe(x, z, [[0.92, g + 0.28, 0], [0.98, g + 0.38, 0], [0.92, g + 0.5, 0], [0.78, g + 0.55, 0], [0.84, g + 0.66, 0], [0.72, g + 0.76, 0], [r, g + 0.8, 0.09],
      [r * 0.985, g + 4, 0.09], [r * 0.93, g + 7.5, 0.09], [r * 0.86, top, 0.09], [r * 0.95, top + 0.15, 0], [1.05, top + 0.6, 0]]);
    box(x - 1.1, x + 1.1, top + 0.6, top + 0.9, z - 1.1, z + 1.1, STONE);
  };

  quad([-16, GROUND, 24], [32, 0, 0], [0, 0, -30], [0, 1, 0], FLOOR, [-16, 24, 16, -6]);
  quad([-16, GROUND, WALL], [32, 0, 0], [0, 18, 0], [0, 0, 1], STONE, [0, 0, 32, 18]);
  // pedestal: dos escalones y el dado
  box(-3, 3, GROUND, GROUND + 0.22, -2.9, 2.9, STONE); box(-2.6, 2.6, GROUND + 0.22, GROUND + 0.44, -2.5, 2.5, STONE);
  box(-1.4, 1.4, GROUND + 0.44, PLINTH - 0.2, -1.4, 1.4, FRAME); box(-1.55, 1.55, PLINTH - 0.2, PLINTH, -1.55, 1.55, STONE); // el dado y su cornisa: la figura está de rodillas y el pedestal la sube
  // puertas de bronce con su marco
  for (const s of [-1, 1]) {
    quad([s < 0 ? -DOOR : 0.02, GROUND, WALL + 0.12], [DOOR - 0.02, 0, 0], [0, DOOR_TOP - GROUND, 0], [0, 0, 1], BRONZE, [0, 0, 2, 7]);
    box(s < 0 ? -DOOR - 0.62 : DOOR, s < 0 ? -DOOR : DOOR + 0.62, GROUND, DOOR_TOP + 0.62, WALL, WALL + 0.4, FRAME);
  }
  box(-DOOR, DOOR, DOOR_TOP, DOOR_TOP + 0.62, WALL, WALL + 0.4, FRAME);
  box(-DOOR - 0.9, DOOR + 0.9, DOOR_TOP + 0.62, DOOR_TOP + 0.9, WALL, WALL + 0.7, STONE);
  for (const s of [-1, 1]) { column(s * 5.6, -3.2); column(s * 5.2, 2.4); column(s * 5.2, 8); }
  // estandartes: una rejilla que el sombreador ondula
  for (const s of [-1, 1]) {
    const NX = 36, NY = 48, k = at(), x0 = s * 4.05 - 0.78;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) v.push(x0 + 1.56 * i / NX, 3.3 - 6.7 * j / NY, WALL + 1.1, 0, 0, 1, i / NX, j / NY, CLOTH);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const o = k + j * (NX + 1) + i; tri.push(o, o + NX + 1, o + 1, o + 1, o + NX + 1, o + NX + 2); }
    box(x0 - 0.12, x0 + 1.68, 3.26, 3.36, WALL + 1.05, WALL + 1.15, FRAME);
  }
  return { data: new Float32Array(v), index: new Uint32Array(tri) };
}

const VERT = HEAD + `
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNor;layout(location=2) in vec3 aMat;
uniform vec3 uGlobe;uniform vec2 uAt,uFocal,uDepth;uniform float uTime;
out vec3 vPos,vNor;out vec2 vUv;flat out int vMat;
void main(){
  vPos=aPos;vNor=aNor;vUv=aMat.xy;vMat=int(aMat.z+.5);
  if(vMat==${CLOTH}){float loose=aMat.y,s=sign(aPos.x);
    vPos.z+=.07*cos(aMat.x*19.+sin(aMat.y*3.+uTime*.5))*(.35+.65*loose)+.2*loose*sin(aMat.y*4.2-uTime*1.5+s);
    vPos.x+=.07*loose*sin(uTime*1.1+aMat.y*2.5+s*2.);}
  vec3 q=vPos+uGlobe;
  gl_Position=vec4(q.xy*uFocal-q.z*uAt,(-q.z*(uDepth.y+uDepth.x)-2.*uDepth.y*uDepth.x)/(uDepth.y-uDepth.x),-q.z);
}`;
const FRAG = HEAD + `
in vec3 vPos,vNor;in vec2 vUv;flat in int vMat;out vec4 color;uniform vec3 uGlobe;uniform vec2 uHall;
${TO_LIGHT}${SHADOW_AT}${NOISE}
// greca: un dibujo de 8 por 7 casillas que se repite
const int KEY[7]=int[7](255,1,125,69,93,65,127);
float greca(vec2 p){if(p.y<0.||p.y>=1.)return 0.;int x=int(mod(p.x*7.,8.)),y=6-int(p.y*7.);return float((KEY[y]>>x)&1);}
// la letra griega, dibujada para esta sala: < 0, dentro; la y va hacia abajo. Un aro más grueso a los lados, como en una
// capital romana, abierto por abajo en cuña, y dos pies que acaban en punta hacia arriba
float omega(vec2 p){
  p.x=abs(p.x);float y=p.y+.16,r=length(vec2(p.x,y)),side=p.x/max(r,1e-3);
  float gap=.2-p.x+.4*(p.y-.55),ring=abs(r-.72)-mix(.07,.19,side*side),foot=max(max(.62-.32*smoothstep(.62,.98,p.x)-p.y,p.y-.84),max(gap,p.x-.98));
  return min(y>.25?max(ring,gap):ring,foot);
}
float line(float d,float w){float f=fwidth(d);return 1.-smoothstep(w,w+f,d);}
void main(){
  vec3 n=normalize(vNor),eye=normalize(-uGlobe-vPos),base;float gloss=.12,tight=18.,h=0.;
  if(vMat==${CLOTH}){
    // tela roja con ribete, greca y una omega bordada en oro; acaba en punta
    float w=abs(vUv.x-.5)*2.;if(vUv.y>.88+.12*(1.-w))discard;
    n=normalize(cross(dFdx(vPos),dFdy(vPos)));if(dot(n,eye)<0.)n=-n;
    float edge=max(smoothstep(.86,.875,w)*(1.-smoothstep(.93,.945,w)),step(.86+.12*(1.-w),vUv.y));
    float key=greca(vec2(vUv.x*8.3,(vUv.y-.7)/.06))*step(w,.82);
    float rows=max(line(abs(vUv.y-.685),.003),line(abs(vUv.y-.775),.003))*step(w,.86);
    float o=omega(vec2((vUv.x-.5)*1.56,(vUv.y-.35)*6.7)/.58),mark=1.-smoothstep(0.,fwidth(o),o);
    float gold=max(max(edge,key),max(rows,mark));
    base=mix(vec3(.36,.018,.014),vec3(.72,.46,.14),gold)*(.85+.3*noise(vPos*vec3(90.,30.,1.)));gloss=.1+.5*gold;
  }else if(vMat==${BRONZE}){
    // dos columnas de cuarterones por hoja, con remaches
    vec2 c=fract(vUv)-.5,s=vec2(DOORW,1.15);vec2 e=(.5-abs(c))*s;float d=min(e.x,e.y);
    h=smoothstep(.1,.14,d)-smoothstep(.16,.24,d)*.8+smoothstep(.34,.4,d)*.5;
    vec2 q=abs(e-.055);h+=.8*(1.-smoothstep(.025,.04,length(e-.055)));
    float old=fbm(vPos*vec3(1.6,1.1,1.));
    base=mix(vec3(.42,.25,.095),vec3(.17,.15,.095),smoothstep(.4,.7,old));gloss=.9;tight=26.;
  }else if(vMat==${FLOOR}){
    vec2 t=vUv/1.6,c=abs(fract(t)-.5),i=floor(t);float gap=line(.5-max(c.x,c.y),.012);
    float m=fbm(vec3(vUv*.9,hash(vec3(i,1.))*9.));
    base=mix(vec3(.13,.105,.08),vec3(.22,.18,.135),m)*(.82+.36*hash(vec3(i,3.)))*(1.-.75*gap);gloss=.5;tight=40.;
  }else{
    float broad=fbm(vPos*.9),veins=fbm(vPos*vec3(2.,1.1,2.)+broad*3.);
    base=mix(vec3(.40,.335,.25),vec3(.25,.195,.135),smoothstep(.36,.66,broad));base=mix(base,vec3(.15,.105,.07),smoothstep(.54,.72,veins)*.5);
    if(vMat==${FRAME}){bool tall=abs(vPos.x)>2.55&&vPos.z<-4.;
      vec2 k=tall?vec2(vUv.y,vUv.x/.62):vec2(vUv.x,vUv.y/(vPos.z<-4.?.62:.49));
      if(abs(n.z)>.5&&k.y<1.){float key=greca(vec2(k.x*1.9,(k.y-.2)/.6));base=mix(base,vec3(.62,.38,.13),key*.85);gloss+=.5*key;}
    }else if(vPos.z<${(WALL + 0.05).toFixed(2)}){ // sillares del muro
      float row=floor(vUv.y/1.1);vec2 b=vec2(fract(vUv.x/2.3+.5*mod(row,2.)),fract(vUv.y/1.1));
      base*=.72*(1.-.6*max(line(min(b.x,1.-b.x)*2.3,.015),line(min(b.y,1.-b.y)*1.1,.015)));}
    h=fbm(vPos*9.)*.12;
  }
  if(h>0.){vec3 dx=dFdx(vPos),dy=dFdy(vPos),a=cross(dy,n),b=cross(n,dx);float det=dot(dx,a);
    n=normalize(max(abs(det),1e-9)*n-.035*sign(det)*(dFdx(h)*a+dFdy(h)*b));}
  // un haz de sol que entra por arriba a la izquierda y cae sobre la escultura; el resto, penumbra cálida
  vec3 o=vPos-vec3(0.,-2.4,0.);float off=length(o-dot(o,L)*L),shaft=smoothstep(4.3,1.6,off);
  float near=sqrt(max(dot(vPos,vPos)-dot(vPos,L)*dot(vPos,L),0.)),world=dot(vPos,L)<0.?smoothstep(.88,1.1,near):1.;
  float key=max(dot(n,L),0.)*shaft*world*shadowAt(vPos+n*.03,.005);
  vec3 lamp=vec3(sign(vPos.x)*2.9,-3.6,1.2)-vPos;float ld=dot(lamp,lamp);
  float warm=max(dot(n,normalize(lamp))*.7+.3,0.)*7./(3.+ld);
  float up=n.y*.5+.5,foot=1.-.55*exp(-(vPos.y-(${GROUND.toFixed(2)}))*1.6)*step(abs(n.y),.5);
  float under=vMat==${FLOOR}?smoothstep(2.4,4.4,max(abs(vPos.x),abs(vPos.z)))*.5+.5:1.;
  vec3 lin=vec3(1.,.79,.56)*2.6*key+vec3(1.,.5,.2)*warm*1.15*foot+(mix(vec3(.10,.07,.05),vec3(.16,.16,.18),up)*1.5)*foot*under;
  vec3 hf=normalize(L+eye),hl=normalize(normalize(lamp)+eye);
  vec3 shine=vec3(1.,.8,.55)*pow(max(dot(n,hf),0.),tight)*key*2.+vec3(1.,.55,.25)*pow(max(dot(n,hl),0.),tight)*warm*1.6;
  vec3 c=base*lin+shine*gloss*(base+.06);
  float far=length(vPos+uGlobe),high=smoothstep(1.,6.,vPos.y);
  c*=(1.-high*.85)*mix(1.,.55,smoothstep(3.,-6.,vPos.z))*smoothstep(.6,3.,far);
  c=pow(film(c*1.05),vec3(1./2.2))*uHall.x;
  color=vec4(c*uHall.y,uHall.y);
}`.replace('DOORW', (DOOR / 2).toFixed(3));

// el rayo de luz, con polvo flotando
const RAY_VERT = HEAD + `
uniform vec3 uGlobe;uniform vec2 uAt,uFocal,uDepth;out vec2 vUv;
void main(){
  vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1);vUv=vec2(k.x*2.-1.,k.y);
  vec3 L=vec3(${LIGHT.map(x => x.toFixed(4)).join()}),p=vec3(0.,-2.4,.4)+L*mix(-3.2,13.,k.y)+normalize(vec3(L.y,-L.x,0.))*vUv.x*mix(3.1,2.2,k.y);
  vec3 q=p+uGlobe;gl_Position=vec4(q.xy*uFocal-q.z*uAt,(-q.z*(uDepth.y+uDepth.x)-2.*uDepth.y*uDepth.x)/(uDepth.y-uDepth.x),-q.z);
}`;
const RAY_FRAG = HEAD + `${NOISE}
in vec2 vUv;uniform vec2 uHall;uniform float uTime;out vec4 color;
void main(){
  float edge=pow(max(0.,1.-vUv.x*vUv.x),1.5),streak=.55+.45*noise(vec3(vUv.x*7.,uTime*.12,2.))+.25*noise(vec3(vUv.x*22.,uTime*.2,5.));
  float dust=smoothstep(.93,1.,noise(vec3(vUv.x*46.,vUv.y*150.-uTime*.6,uTime*.35)))*.5;
  float a=edge*(streak*.17+dust*.16)*smoothstep(0.,.22,vUv.y)*uHall.x*uHall.y;
  color=vec4(vec3(1.,.8,.55)*a,0.);
}`;

export interface HallView { globe: [number, number, number]; at: [number, number]; focal: [number, number]; depth: [number, number]; light: number; open: number; time: number; box: [number, number] }

export async function createHall(gl: WebGL2RenderingContext) {
  const g = geometry(), F = gl.FLOAT;
  const mesh = upload(gl, g.data, g.index, 36, [[0, 3, F, false, 0], [1, 3, F, false, 12], [2, 3, F, false, 24]]);
  const room = program(gl, VERT, FRAG), ray = program(gl, RAY_VERT, RAY_FRAG), none = gl.createVertexArray();
  await linked(gl, [room, ray]);
  return {
    /** El mapa de sombras tiene que estar puesto en la unidad 0 */
    draw(v: HallView) {
      for (const { p, u } of [room, ray]) {
        gl.useProgram(p);
        gl.uniform3f(u('uGlobe'), ...v.globe); gl.uniform2f(u('uAt'), ...v.at); gl.uniform2f(u('uFocal'), ...v.focal); gl.uniform2f(u('uDepth'), ...v.depth);
        gl.uniform2f(u('uHall'), v.light, v.open); gl.uniform1f(u('uTime'), v.time); gl.uniform2f(u('uBox'), ...v.box);
        if (p === room.p) { mesh.draw(); continue; }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
        gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND); gl.depthMask(true);
      }
    },
    free() { mesh.free(); gl.deleteProgram(room.p); gl.deleteProgram(ray.p); gl.deleteVertexArray(none); },
  };
}
