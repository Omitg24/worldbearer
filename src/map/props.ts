import { HEAD, NOISE, linked, program, upload } from './gl';
import { createHole } from './hole';
import { loadProp, loadSkin } from './mesh';
import { SAND, WAVE } from './scenes';
import type { View } from './statue';
import type { Theme } from './themes';

/**
 * Los modelos 3D de los temas, delante del paisaje y detrás del globo: el soporte del globo, los candelabros, la brújula
 * y el barco del camarote; el yunque y el martillo de la Forja; el barco y el torii del Ukiyo-e, y el agujero negro del
 * Espacio (hole.ts). (El Atlas de Titán va aparte, en statue.ts.)
 *
 * Los de Dunas no son públicos: solo salen si al compilar están en private/props/, que git ignora. Sin ellos, el tema
 * es solo el desierto.
 *
 * Los prepara scripts/props.mjs, con sus texturas. Se dibujan con materiales físicos (color, relieve, rugosidad y metal),
 * lo que reflejan del sitio, la luz ambiente guardada en la malla y la sombra que se hacen a sí mismos. Se colocan en los
 * mismos puntos que el paisaje (scenes.ts): x desde el centro del globo, y de 0 (abajo) a 1, y z hacia quien mira.
 */
const FILES = import.meta.glob<string>(['../assets/props/*.bin', '../../private/props/{worm,flyer}.bin'], { query: '?url', import: 'default', eager: true });
const SKINS = import.meta.glob<string>(['../assets/props/*.webp', '../../private/props/{worm,flyer}.webp'], { query: '?url', import: 'default', eager: true });
const find = (all: Record<string, string>, name: string): string | undefined => all[`../assets/props/${name}`] ?? all[`../../private/props/${name}`];
const PRIVATE: Partial<Record<Theme['scenery'], string[]>> = { dunes: ['worm', 'flyer'] };

export interface Stage { size: [number, number]; globe: readonly [number, number, number]; time: number }

/** De los puntos del paisaje (ver scenes.ts) a la pantalla, con un poco de perspectiva: z hacia quien mira */
const PLACE = `
uniform vec2 uSize;uniform vec3 uGlobe;out vec3 vP;
vec4 place(vec3 q){float k=1./(1.-.55*q.z);vec2 p=vec2(0.,.45)+(q.xy-vec2(0.,.45))*k;vP=vec3(p,q.z);
  return vec4((p.x*uSize.y+uGlobe.x)/uSize.x*2.-1.,p.y*2.-1.,-q.z*.45,1.);}`;

/** La pieza en su sitio. uFlap: cuánto baten las alas y desde qué distancia; uSway: cuánto se mece lo de arriba */
const BODY = `
layout(location=0) in vec3 aPos;
uniform vec3 uLo,uBox,uAt;uniform mat3 uTurn;uniform float uScale;uniform vec2 uFlap,uSway;
vec3 local(){vec3 p=uLo+aPos*uBox;
  if(uFlap.x!=0.)p.y+=uFlap.x*max(abs(p.x)-uFlap.y,0.)*(p.z>uLo.z+uBox.z*.62?1.:-1.);
  float h=max(p.y,0.);p.xz+=uSway*h*h;return p;}
vec3 stand(vec3 p){return uTurn*p*uScale+uAt;}`;
/** El mapa de sombras, visto desde la luz: centro y radio de la pieza */
const TO_KEY = `
uniform vec3 uKey;uniform vec4 uBound;
vec3 toKey(vec3 w){vec3 s=normalize(cross(vec3(0.,1.,.01),uKey)),u=cross(uKey,s),d=(w-uBound.xyz)/uBound.w;return vec3(dot(d,s),dot(d,u),-dot(d,uKey));}`;
const SHADE_VERT = HEAD + `${BODY}${TO_KEY}void main(){gl_Position=vec4(toKey(stand(local())),1.);}`;
const SHADE_FRAG = HEAD + 'void main(){}';

const VERT = HEAD + `${PLACE}${BODY}
layout(location=1) in vec3 aNor;layout(location=2) in vec4 aCol;layout(location=3) in vec4 aMat;layout(location=4) in vec2 aUv;
uniform float uEdge;out vec3 vN,vC,vW,vL;out vec4 vM;out vec2 vU;flat out float vRow; // vM: luz ambiente, metal, rugosidad y luz propia
void main(){
  vec3 p=local();vL=p;vW=stand(p);vN=uTurn*aNor;vC=aCol.rgb*aCol.rgb;vM=vec4(aCol.a,aMat.x,aMat.y,aMat.w);vRow=floor(aMat.z*255.+.5);vU=aUv;gl_Position=place(vW);
  if(uEdge>0.){gl_Position.xy+=normalize(vN.xy+1e-5)*uEdge*2./uSize;gl_Position.z+=.004;} // el trazo de tinta
}`;
const FRAG = HEAD + `precision highp sampler2DArray;precision highp sampler2DArrayShadow;
${NOISE}${SAND}${WAVE}${TO_KEY}
in vec3 vP,vN,vC,vW,vL;in vec4 vM;in vec2 vU;flat in float vRow;out vec4 color;
uniform sampler2DArray uSkin;uniform sampler2DArrayShadow uShade;uniform float uLayer;
uniform vec3 uKeyC,uSky,uEarth,uTint;uniform vec4 uLamp,uFog,uInk,uBall;uniform vec3 uLampC,uBallC;
uniform mat3 uTurn;uniform float uTime,uClip,uGain,uDust;uniform vec2 uGrit; // uClip: 0 nada, 1..4 olas, 5 y pico, la arena a esa altura; uGrit: relieve añadido, cuánto y cómo de fino
float lit(vec3 n){
  vec3 s=toKey(vW+n*.014*uBound.w)*.5+.5;float sum=0.,spin=hash(vec3(gl_FragCoord.xy,1.))*6.283;
  for(int i=0;i<12;i++){float r=sqrt((float(i)+.5)/12.)*.0075,a=float(i)*2.4+spin;sum+=texture(uShade,vec4(s.xy+r*vec2(cos(a),sin(a)),uLayer,s.z-.0025));}
  return sum/12.;
}
/** Lo que se ve del sitio en esa dirección, más borroso cuanto más áspero */
vec3 around(vec3 d,float rough){
  float w=mix(.16,1.1,rough),sharp=mix(70.,2.5,sqrt(rough));
  vec3 c=mix(uEarth,uSky,smoothstep(-w,w,d.y))*(1.+(1.-rough)*1.3*(noise(d*3.1+4.)-.5)*2.*.6);
  c+=uKeyC*.55*mix(1.6,.35,rough)*exp(sharp*(dot(d,uKey)-1.));
  c+=mix(uSky,uKeyC,.25)*mix(1.1,.2,rough)*exp(sharp*.6*(dot(d,normalize(vec3(.75,.25,-.35)))-1.)); // un contraluz, para que se recorte el canto
  if(uBall.w>0.){vec3 o=vW-uBall.xyz;float b=dot(o,d),q=dot(o,o)-uBall.w*uBall.w,h=b*b-q;c=mix(c,uBallC,step(0.,h)*step(b,0.)*(1.-.5*rough));} // el globo, reflejado
  return c;
}
float sheen(float nh,float nl,float nv,float a){float d=(nh*a*a-nh)*nh+1.;a*=a;return a/(d*d)*.5/(nl*sqrt(nv*nv*(1.-a)+a)+nv*sqrt(nl*nl*(1.-a)+a)+1e-4);}
void main(){
  float cut=1.;
  if(uClip>4.5)cut=vP.y-sand(vP.x,uClip-5.);
  else if(uClip>.5){for(int k=int(uClip);k<5;k++){float x,h;cut=min(cut,vP.y-wave(vP.x,float(k),uTime,x,h));}}
  if(cut<0.)discard;
  if(uInk.a>1.5){color=vec4(uInk.rgb,1.);return;}
  float at=min(vRow,80.)*3.;vec4 A=texture(uSkin,vec3(vU,at)),R=texture(uSkin,vec3(vU,at+2.));vec3 b=texture(uSkin,vec3(vU,at+1.)).xyz*2.-1.;
  vec3 n=normalize(vN),dx=dFdx(vW),dy=dFdy(vW);vec2 ux=dFdx(vU),uy=dFdy(vU);if(!gl_FrontFacing)n=-n;
  vec3 base=vC*uTint;float ao=vM.x,metal=vM.y,rough=vM.z,glow=vM.w;
  if(vRow<200.){
    base*=pow(A.rgb,vec3(2.2));rough*=R.r;metal*=R.g;glow*=R.b;
    vec3 p2=cross(dy,n),p1=cross(n,dx),T=p2*ux.x+p1*uy.x,B=p2*ux.y+p1*uy.y;float m=max(dot(T,T),dot(B,B)); // el relieve, sin tangentes guardadas
    if(m>0.)n=normalize((T*b.x-B*b.y)/sqrt(m)+n*b.z);
  }
  if(uGrit.x>0.&&rough>.2){vec3 q=vL*uGrit.y;float e=.35,h=fbm(q);n=normalize(n-uTurn*(vec3(fbm(q+vec3(e,0.,0.)),fbm(q+vec3(0.,e,0.)),fbm(q+vec3(0.,0.,e)))-h)*uGrit.x);base*=.75+.5*h;}
  vec3 eye=normalize(vec3(-vP.x*.55,(.45-vP.y)*.55,1.));float nv=max(dot(n,eye),.04);
  if(uInk.a>.5){ // estampa: tres tintas planas y el papel que asoma
    float tone=(max(dot(n,uKey),0.)*lit(n)*.75+.25)*mix(.55,1.,ao);vec3 flat_=sqrt(base);float g=dot(flat_,vec3(.3,.6,.1));flat_=mix(vec3(g),flat_,1.2);
    flat_=mix(uFog.rgb,flat_*1.25,.72)*(tone>.52?1.05:tone>.27?.80:.56);color=vec4(mix(flat_,uFog.rgb,uFog.a),1.);return;
  }
  rough=clamp(rough,.06,1.);
  vec3 wide=fwidth(n);rough=min(1.,sqrt(rough*rough+min(.18,.5*dot(wide,wide))));                        // sin chispas donde el relieve es más fino que un punto
  float open=1.;if(uBall.w>0.){vec3 d=uBall.xyz-vW;float l=length(d),q=uBall.w/l;open=1.-clamp(dot(n,d/l)*.5+.5,0.,1.)*q*q;} // lo que tapa el globo
  ao*=open;float a=rough*rough;vec3 f0=mix(vec3(.04),base,metal),body=base*(1.-metal);
  vec3 to=uLamp.xyz-vW;float near=1./(1.+dot(to,to)*uLamp.w);to=normalize(to);
  float key=max(dot(n,uKey),0.),lamp=max(dot(n,to),0.);if(key>0.)key*=lit(n);
  vec3 h1=normalize(uKey+eye),h2=normalize(to+eye),lin=body*mix(uEarth,uSky,n.y*.5+.5)*ao;
  lin+=uKeyC*key*(body+min(4.,sheen(max(dot(n,h1),0.),key,nv,a))*(f0+(1.-f0)*pow(1.-max(dot(eye,h1),0.),5.)));
  lin+=uLampC*lamp*near*mix(.25,1.,ao)*(body+min(4.,sheen(max(dot(n,h2),0.),lamp,nv,a))*(f0+(1.-f0)*pow(1.-max(dot(eye,h2),0.),5.)));
  vec4 k=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float g=min(k.x*k.x,exp2(-9.28*nv))*k.x+k.y;vec2 ab=vec2(-1.04,1.04)*g+k.zw;
  lin+=around(reflect(-eye,n),rough)*(f0*ab.x+ab.y)*clamp(pow(nv+ao,exp2(-16.*rough-1.))-1.+ao,0.,1.);
  lin+=base*glow;
  vec3 c=pow(film(lin*uGain),vec3(1./2.2));
  color=vec4(mix(c,uFog.rgb,uClip>4.5?max(uFog.a,uDust*exp(-cut*24.)):uFog.a),1.);
}`;

/** Lo que no tiene cuerpo: 0 resplandor, 1 llama, 2 polvo, 3 sombra en la mesa */
const PUFF_VERT = HEAD + `${PLACE}uniform vec3 uAt;uniform vec2 uHalf;out vec2 q;
void main(){q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;gl_Position=place(uAt);gl_Position.xy+=q*uHalf*2.*vec2(uSize.y/uSize.x,1.);vP.xy+=q*uHalf;}`;
const PUFF_FRAG = HEAD + `${NOISE}${SAND}
in vec3 vP;in vec2 q;out vec4 color;uniform int uKind;uniform vec3 uColor;uniform float uTime,uSeed;
void main(){
  float r=length(q);if(r>1.)discard;
  if(uKind==0){color=vec4(uColor*pow(1.-r,2.6),0.);return;}
  if(uKind==3){color=vec4(0.,0.,0.,uColor.r*smoothstep(1.,.35,r));return;}
  if(uKind==1){float t=q.y*.5+.5,x=q.x-.22*sin(uTime*5.3+uSeed*9.+t*2.4)*t*t,w=.46*pow(t,.45)*pow(1.-t,.8)*1.7;float a=smoothstep(w,w*.35,abs(x));
    vec3 c=mix(vec3(1.,.50,.12),vec3(1.,.93,.70),smoothstep(.75,.15,abs(x)/max(w,.01)+t*.35));c=mix(vec3(.25,.35,.9),c,smoothstep(.02,.2,t));color=vec4(c*a,a*.6);return;}
  float d=fbm(vec3(q*vec2(2.6,2.1)+vec2(uSeed,-uTime*.16),uTime*.09+uSeed)),k=smoothstep(.30,.75,d+.22*(1.-r))*smoothstep(1.,.25,r)*smoothstep(.10,.17,vP.y);
  color=vec4(uColor*(.65+.7*d),1.)*k*.85;
}`;

type V3 = [number, number, number];
/** Giro: primero alrededor de y, luego hacia quien mira (x) y al final en el plano de la pantalla (z) */
const turn = (y: number, x = 0, z = 0) => {
  const [a, b, c, d, e, f] = [Math.cos(y), Math.sin(y), Math.cos(x), Math.sin(x), Math.cos(z), Math.sin(z)];
  const m = [[a, 0, b], [d * b, c, -d * a], [-c * b, d, c * a]], r = [e, -f, f, e]; // Rx·Ry, y Rz delante
  const top = m[0].map((v, i) => r[0] * v + r[1] * m[1][i]), mid = m[0].map((v, i) => r[2] * v + r[3] * m[1][i]);
  return [top[0], mid[0], m[2][0], top[1], mid[1], m[2][1], top[2], mid[2], m[2][2]]; // por columnas
};
/** Luz del sitio: la principal (de dónde viene y su color), lo que llega de arriba y de abajo, y una lámpara cercana (sitio y cuánto se apaga). `ball`: el globo, que tapa y se refleja */
interface Light { key: V3; keyC: V3; sky: V3; earth: V3; lamp?: [number, number, number, number]; lampC?: V3; gain?: number; ink?: V3; ball?: [number, number, number, number]; ballC?: V3 }
interface Pose { at: V3; scale: number; turn: number[]; tint?: V3; fog?: [number, number, number, number]; clip?: number; dust?: number; flap?: [number, number]; sway?: [number, number]; grit?: [number, number] }

const SHADE = 1024;
async function kit(gl: WebGL2RenderingContext, files: string[]) {
  const body = program(gl, VERT, FRAG), shade = program(gl, SHADE_VERT, SHADE_FRAG), puff = program(gl, PUFF_VERT, PUFF_FRAG), none = gl.createVertexArray();
  const skinOf = (f: string) => find(SKINS, f + '.webp');
  const [meshes, skins] = await Promise.all([Promise.all(files.map(f => loadProp(find(FILES, f + '.bin')!))), Promise.all(files.map(f => { const url = skinOf(f); return url ? loadSkin(gl, url) : null; })), linked(gl, [body, shade, puff])]);
  // lo que no tiene texturas usa una de un punto
  const plain = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, plain); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(12).fill(255));
  const parts = Object.fromEntries(files.map((f, i) => {
    const m = meshes[i], lo = [...m.lo] as V3, size = [...m.size] as V3;
    return [f, { lo, size, mid: lo.map((x, k) => x + size[k] / 2) as V3, reach: Math.hypot(...size) / 2, skin: skins[i] ?? plain, ...upload(gl, m.data, m.index, 28, [[0, 3, gl.UNSIGNED_SHORT, true, 0], [1, 3, gl.SHORT, true, 8], [2, 4, gl.UNSIGNED_BYTE, true, 16], [3, 4, gl.UNSIGNED_BYTE, true, 20], [4, 2, gl.HALF_FLOAT, false, 24]]) }];
  }));
  // una capa de sombra por pieza; solo se rehace la de la que se ha movido
  let shades: WebGLTexture | null = null, layers = 0; const target = gl.createFramebuffer(), cast: string[] = [];
  const room = (n: number) => {
    if (n <= layers) return;
    gl.deleteTexture(shades); shades = gl.createTexture(); layers = n; cast.length = 0;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, shades); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, SHADE, SHADE, n);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
  };
  const place = (u: typeof body.u, { size, globe }: Stage) => { gl.uniform2f(u('uSize'), ...size); gl.uniform3f(u('uGlobe'), ...globe); };
  const pose = (u: typeof body.u, name: string, o: Pose, l: Light) => {
    const { lo, size, mid, reach } = parts[name], m = o.turn, c = [0, 1, 2].map(i => o.at[i] + o.scale * (m[i] * mid[0] + m[3 + i] * mid[1] + m[6 + i] * mid[2]));
    gl.uniform3f(u('uLo'), ...lo); gl.uniform3f(u('uBox'), ...size); gl.uniform3f(u('uAt'), ...o.at); gl.uniform1f(u('uScale'), o.scale); gl.uniformMatrix3fv(u('uTurn'), false, m);
    gl.uniform2f(u('uFlap'), ...(o.flap ?? [0, 0])); gl.uniform2f(u('uSway'), ...(o.sway ?? [0, 0])); gl.uniform3f(u('uKey'), ...unit(l.key)); gl.uniform4f(u('uBound'), c[0], c[1], c[2], o.scale * reach * 1.08);
  };
  return {
    /** `first`: por qué capa de sombra empieza, si en el mismo fotograma se llama más de una vez */
    models(s: Stage, l: Light, list: [string, Pose][], first = 0) {
      room(first + list.length);
      gl.useProgram(shade.p); gl.disable(gl.BLEND); let away = false;
      list.forEach(([name, o], i) => {
        const now = [name, ...l.key, ...o.turn.map(x => x.toFixed(4)), ...(o.flap ?? []), ...(o.sway ?? []).map(x => x.toFixed(4))].join(); // moverse sin girar no cambia la sombra propia
        if (cast[first + i] === now) return;
        cast[first + i] = now;
        if (!away) { away = true; gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, SHADE, SHADE); }
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, shades, 0, first + i); gl.clear(gl.DEPTH_BUFFER_BIT);
        pose(shade.u, name, o, l); parts[name].draw();
      });
      if (away) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, ...s.size); }
      gl.enable(gl.BLEND);
      const { p, u } = body; gl.useProgram(p); place(u, s);
      gl.uniform1i(u('uSkin'), 0); gl.uniform1i(u('uShade'), 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shades); gl.activeTexture(gl.TEXTURE0);
      gl.uniform3f(u('uKeyC'), ...l.keyC); gl.uniform3f(u('uSky'), ...l.sky); gl.uniform3f(u('uEarth'), ...l.earth);
      gl.uniform4f(u('uLamp'), ...(l.lamp ?? [0, 0, 0, 1])); gl.uniform3f(u('uLampC'), ...(l.lampC ?? [0, 0, 0])); gl.uniform1f(u('uGain'), l.gain ?? 1); gl.uniform1f(u('uTime'), s.time);
      gl.uniform4f(u('uBall'), ...(l.ball ?? [0, 0, 0, 0])); gl.uniform3f(u('uBallC'), ...(l.ballC ?? [0, 0, 0]));
      list.forEach(([name, o], i) => {
        const m = parts[name]; pose(u, name, o, l); gl.bindTexture(gl.TEXTURE_2D_ARRAY, m.skin); gl.uniform1f(u('uLayer'), first + i);
        gl.uniform3f(u('uTint'), ...(o.tint ?? [1, 1, 1])); gl.uniform4f(u('uFog'), ...(o.fog ?? [0, 0, 0, 0])); gl.uniform1f(u('uClip'), o.clip ?? 0); gl.uniform1f(u('uDust'), o.dust ?? 0); gl.uniform2f(u('uGrit'), ...(o.grit ?? [0, 0]));
        gl.uniform1f(u('uEdge'), 0); gl.uniform4f(u('uInk'), ...(l.ink ?? [0, 0, 0]), l.ink ? 1 : 0); m.draw();
        if (l.ink) { gl.uniform1f(u('uEdge'), Math.max(1, s.size[1] / 900)); gl.uniform4f(u('uInk'), ...l.ink, 2); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); m.draw(); gl.disable(gl.CULL_FACE); }
      });
    },
    puffs(s: Stage, kind: 0 | 1 | 2 | 3, list: { at: V3; half: [number, number]; color?: V3 }[]) {
      const { p, u } = puff; gl.useProgram(p); place(u, s); gl.uniform1i(u('uKind'), kind); gl.uniform1f(u('uTime'), s.time); gl.depthMask(false); gl.bindVertexArray(none);
      list.forEach((o, i) => { gl.uniform3f(u('uAt'), ...o.at); gl.uniform2f(u('uHalf'), ...o.half); gl.uniform3f(u('uColor'), ...(o.color ?? [1, 1, 1])); gl.uniform1f(u('uSeed'), i * 1.7); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
      gl.depthMask(true);
    },
    free() { for (const m of Object.values(parts)) { m.free(); gl.deleteTexture(m.skin); } gl.deleteTexture(plain); gl.deleteTexture(shades); gl.deleteFramebuffer(target); for (const s of [body, shade, puff]) gl.deleteProgram(s.p); gl.deleteVertexArray(none); },
  };
}
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * Medidas de la escena, en altos de ventana: medio ancho, cuánto encogen las piezas si es estrecha, el borde de abajo del
 * globo, y el globo (altura de su centro y radio). `narrow`: un móvil; a los lados del globo no cabe nada y todo va debajo.
 */
interface Space { s: Stage; half: number; k: number; t: number; low: number; narrow: boolean; ball: [y: number, r: number] }
type Scene = (gl: WebGL2RenderingContext) => Promise<{ draw(v: Space): void; free(): void }>;

/** Dónde está algo que cruza la pantalla: de -1 a 1, en `secs` segundos */
const cross = (t: number, secs: number, from = 0) => ((t / secs + from) % 1) * 2 - 1;

const SCENES: Partial<Record<Theme['scenery'], Scene>> = {
  async navigator(gl) {
    const k3 = await kit(gl, ['candelabra', 'candles', 'compass', 'ship', 'stand']);
    // las puntas de las velas, tal como las da scripts/props.mjs
    const BIG: V3[] = [[.008, .99, .007], [.22, .886, .007], [-.205, .886, .007], [.106, .892, .194], [-.111, .892, -.175], [.117, .892, -.189], [-.098, .895, .179]], SMALL: V3[] = [[.011, .994, .01], [-.269, .947, .01], [.291, .945, .01]];
    return {
      free: k3.free,
      draw({ s, half, k, t, ball: [by, br], narrow }) {
        const X = -Math.min(half * (narrow ? .7 : .62), .55), flick = .9 + .06 * Math.sin(t * 7.1) + .04 * Math.sin(t * 11.7 + 1), big = .36 * k, small = .17 * k, shipX = Math.min(half * .62, .52), ship = .33 * k;
        const lift = .2, tb = turn(.3, lift), ts = turn(-.5, lift), A: V3 = [X, .105, 0], B: V3 = [X + .20 * k, .075, .05], C: V3 = [Math.min(half * .40, .335), .095, .10], D: V3 = [shipX, .11, 0];
        const tip = (o: V3, m: number[], size: number) => ([x, y, z]: V3): V3 => [0, 1, 2].map(i => o[i] + size * (m[i] * x + m[3 + i] * y + m[6 + i] * z)) as V3;
        const flames = [...BIG.map(tip(A, tb, big)), ...SMALL.map(tip(B, ts, small))];
        k3.puffs(s, 3, [{ at: [X, .108, 0], half: [.125 * k, .028 * k], color: [.75, 0, 0] }, { at: [B[0], .078, .05], half: [.075 * k, .02 * k], color: [.7, 0, 0] }, { at: [C[0], .10, .08], half: [.085 * k, .03 * k], color: [.8, 0, 0] }, { at: [-.02 * br, by - 1.70 * br, 0], half: [.86 * br, .24 * br], color: [.85, 0, 0] }, { at: [shipX, .112, 0], half: [.17 * k, .024 * k], color: [.8, 0, 0] }]);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const light: Light = { key: [-.62, .55, .56], keyC: [1.15 * flick, .66 * flick, .32 * flick], sky: [.17, .115, .08], earth: [.085, .045, .025], lamp: [X + .05, .47, .22, 3.2], lampC: [2.2 * flick, 1.3 * flick, .6 * flick], ball: [0, by, 0, br], ballC: [.20, .13, .07] };
        k3.models(s, light, [
          ['stand', { at: [0, by, 0], scale: br * 1.012, turn: turn(.10, .16), tint: [1.25, 1.12, .84] }],
          ['candelabra', { at: A, scale: big, turn: tb }], ['candles', { at: B, scale: small, turn: ts }],
          ['compass', { at: C, scale: .15 * k, turn: turn(.6, .42) }], ['ship', { at: D, scale: ship, turn: turn(Math.PI + .5, .12), tint: [1.25, 1.1, .95] }],
        ]);
        k3.puffs(s, 1, flames.map((p, i) => ({ at: [p[0], p[1] + (i < 7 ? .014 : .011) * k, p[2] + .01] as V3, half: i < 7 ? [.0085 * k, .018 * k] : [.0068 * k, .0145 * k] })));
        k3.puffs(s, 0, flames.map((p, i) => ({ at: [p[0], p[1] + .012 * k, p[2] + .02] as V3, half: [.07 * k, .07 * k], color: [.32 * flick, .17 * flick, .055 * flick].map(c => c * (i < 7 ? 1 : .7)) as V3 })));
      },
    };
  },
  async forge(gl) {
    const k3 = await kit(gl, ['anvil', 'hammer']);
    return {
      free: k3.free,
      draw({ s, t, low, narrow }) {
        // el globo descansa en el yunque, y el tocón en la roca; al acercarse, se hunden juntos
        const size = Math.max(.2, low - .012), y = low - size * .985, glow = .9 + .1 * Math.sin(t * .9);
        const light: Light = { key: [-.62, .50, .60], keyC: [2.3, 1.25, .74], sky: [.075, .055, .055], earth: [.62 * glow, .19 * glow, .05 * glow], lamp: [-.34, .30, .50, 5], lampC: [3.4 * glow, 1.5 * glow, .55 * glow], ball: [0, s.globe[1] / s.size[1], 0, s.globe[2] / s.size[1]], ballC: [.10, .04, .02], gain: 1.15 };
        k3.puffs(s, 3, [{ at: [0, y + .03 * size, .02], half: [.42 * size, .11 * size], color: [.9, 0, 0] }, ...narrow ? [] : [{ at: [.62 * size, y + .07 * size, .12] as V3, half: [.34 * size, .05 * size] as [number, number], color: [.7, 0, 0] as V3 }]]);
        k3.models(s, light, [
          ['anvil', { at: [0, y, 0], scale: size, turn: turn(.22, .10) }],
          ...narrow ? [] : [['hammer', { at: [.93 * size, y + .10 * size, .16], scale: .62 * size, turn: turn(.4, .25, 1.36) }] as [string, Pose]],
        ]);
      },
    };
  },
  async ukiyo(gl) {
    const k3 = await kit(gl, ['ship', 'torii']);
    return {
      free: k3.free,
      draw({ s, half, k, t }) {
        const up = (1 - k) * .11, light: Light = { key: [.6, .65, .5], keyC: [1, 1, 1], sky: [1, 1, 1], earth: [1, 1, 1], ink: [.10, .15, .25] }, paper = [.90, .83, .70] as const, x = Math.min(half * .60, .50) + .02 * Math.sin(t * .05);
        k3.models(s, light, [
          ['ship', { at: [x, .155 + up * .6 + .008 * Math.sin(t * .5), 0], scale: .30 * k, turn: turn(.35, 0, .035 * Math.sin(t * .43)), tint: [1.9, 1.6, 1.35], fog: [...paper, .14], clip: 1 }],
          ['torii', { at: [-Math.min(half * .5, .43), .105 + up, .05], scale: .27 * k, turn: turn(.42, .03), fog: [...paper, .06], clip: 2 }],
        ]);
      },
    };
  },
  async dunes(gl) {
    const k3 = await kit(gl, ['worm', 'flyer']);
    const CYCLE = 90, WORM = .42,  ease = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };
    return {
      free: k3.free,
      draw({ s, half, k, t, low, narrow }) {
        const X = narrow ? -.17 : -Math.min(half * .88, .80), size = narrow ? Math.min(k, .42) : k, haze = [.36, .165, .075] as const, light: Light = { key: [-.74, .42, .52], keyC: [2.5, 1.45, .74], sky: [.30, .17, .13], earth: [.36, .175, .085], gain: .72 };
        // sale, se queda un buen rato y vuelve a hundirse
        const c = t % CYCLE, out = c < 62 ? 1 : c < 70 ? 1 - ease((c - 62) / 8) : c < 80 ? 0 : ease((c - 80) / 10), stir = .35 + .65 * (c > 60 && c < 72 || c > 78 ? 1 : 0);
        const tall = .50 * size, foot = narrow ? .13 : .185;
        if (out > 0) k3.models(s, light, [['worm', { at: [X, foot - (1 - out) * tall * 1.15, -.05], scale: tall, turn: turn(WORM + .10 * Math.sin(t * .13), .06), sway: [.05 * Math.sin(t * .31), .04 * Math.sin(t * .23)], tint: [.86, .70, .56], fog: [...haze, .10], clip: 5 + foot, dust: .85, grit: [.6, 40] }]]);
        const base = X;
        k3.puffs(s, 2, [{ at: [base - .05 * k, .245, .1], half: [.17 * k, .075 * k], color: [.50, .26, .115] }, { at: [base + .10 * k, .24, .12], half: [.2 * k, .06 + .05 * stir * k], color: [.56, .30, .135] }, { at: [base, .27, .08], half: [.13 * k, .14 * stir * k], color: [.44, .22, .10] }]);
        const list = [0, 1, 2].map((i): [string, Pose] => {
          const u = cross(t, 64, .065 - i * .04), x = u * (half + .25), y = (narrow ? low - .06 : .60) + .07 * k * Math.sin(u * 2.2 + 1) + [0, .055, -.045][i] + .006 * Math.sin(t * 1.3 + i * 2);
          return ['flyer', { at: [x, y, .15 - i * .12], scale: [.40, .28, .21][i] * k, turn: turn(-2.25, .40, .08 * Math.cos(u * 2.2 + 1) - .05), flap: [.09 * Math.sin(t * 31 + i * 2), .07], tint: [1.25, 1.15, 1.05], fog: [...haze, .08 + .14 * i] }];
        });
        k3.models(s, light, list, 1);
      },
    };
  },
  async space(gl) {
    const hole = await createHole(gl);
    return {
      free: hole.free,
      draw({ s, half, k, t, narrow }) {
        // va con las estrellas, no con el globo: su sitio se mide en la ventana. La cámara sube y baja muy despacio y el anillo se abre y se cierra
        const [W, H] = s.size;
        gl.disable(gl.DEPTH_TEST); hole.draw(s, W / 2 + (narrow ? .02 : Math.min(half * .62, .60)) * H, H * (narrow ? .315 : .765), H * .0205 * k, -.24 + .05 * Math.sin(t * .05), .15 + .075 * Math.sin(t * .09)); gl.enable(gl.DEPTH_TEST);
      },
    };
  },
};

/** Los temas que tienen piezas, y sus archivos si no son públicos */
export const hasProps = (kind: Theme['scenery']) => kind in SCENES && (PRIVATE[kind] ?? []).every(f => find(FILES, f + '.bin'));

export async function createProps(gl: WebGL2RenderingContext, kind: Theme['scenery'], globeIn: (gl: WebGL2RenderingContext, v: View) => readonly [number, number, number]) {
  const scene = await SCENES[kind]!(gl);
  return {
    draw(v: View, time: number) {
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, globe = globeIn(gl, v), half = .5 * W / H, t = time + 40;
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clear(gl.DEPTH_BUFFER_BIT);
      scene.draw({ s: { size: [W, H], globe, time: t }, half, k: Math.min(1, Math.max(.52, half / .72)), t, narrow: half < .5, low: (globe[1] - globe[2]) / H, ball: [globe[1] / H, globe[2] / H] });
    },
    free: scene.free,
  };
}
