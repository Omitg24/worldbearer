import { FULL, createBake, dice } from './bake';
import { HEAD, NOISE, linked, program } from './gl';
import { createHall } from './hall';
import { createProps, hasProps } from './props';
import { SCENES, type Scene } from './scenes';
import { lens, type View } from './statue';
import type { Theme } from './themes';
import { reducedMotion } from '../ui/prefs';

/**
 * Lo que se ve detrás del globo en cada tema, siempre apagado para que mande el globo:
 *  - hologram  la sala del proyector: resplandor y rejilla tenue, aros con marcas que giran, motas de luz y paneles de datos
 *  - titan     la misma sala por la que se llega (hall.ts), a oscuras y desenfocada, con los estandartes al viento
 *  - space     estrellas, la Vía Láctea, una galaxia y la Luna
 *  - los demás, un paisaje cada uno (scenes.ts)
 *
 * Va en su propio lienzo, detrás de todo, y encima otro con los modelos 3D (props.ts), más nítido. El espacio está quieto
 * y se pinta una sola vez; lo demás se mueve, a 30 fotogramas por segundo; de los paisajes, lo que está quieto se
 * guarda (bake.ts) y solo se rehace lo que se mueve. Con las
 * animaciones reducidas no se mueve nada, y tapado no se dibuja.
 */
type Kind = Theme['scenery'];
interface Painter { moving: boolean; pixels: number; key(v: View): string; draw(v: View, time: number): void; free(): void }

const GAP = 1000 / 30 - 4; // ms entre fotogramas

const SPACE = HEAD + `${NOISE}
uniform vec2 uSize;uniform float uPx;out vec4 color;
const vec3 SUN=normalize(vec3(-.62,.5,.55)); // la misma luz que ilumina la Tierra: arriba a la izquierda
vec3 stars(vec2 at,float cell,float few,float seed){
  vec2 q=at/cell,i=floor(q);float a=hash(vec3(i,seed)),b=hash(vec3(i,seed+3.7)),c=hash(vec3(i,seed+8.1));
  if(c<few)return vec3(0);
  float m=pow((c-few)/(1.-few),5.),d=length(q-i-vec2(.2+.6*a,.2+.6*b))*cell;
  float core=smoothstep(.75+.95*m,.0,d)*(.5+.9*m)+.3*m*exp(-d*.5);
  return core*(a<.22?vec3(1.,.8,.62):a<.6?vec3(.72,.84,1.):vec3(1));
}
void main(){
  vec2 px=gl_FragCoord.xy/uPx,p=(gl_FragCoord.xy-.5*uSize)/min(uSize.x,uSize.y),half_=.5*uSize/min(uSize.x,uSize.y);
  // la Vía Láctea cruza la pantalla en diagonal
  vec2 along=normalize(vec2(.86,.5));float t=dot(p,along),d=dot(p,vec2(-along.y,along.x))-.06+.05*sin(t*2.1);
  float cloud=fbm(vec3(p*3.1,2.)),fine=fbm(vec3(p*9.+cloud*2.,5.)),band=exp(-d*d*17.);
  float dust=smoothstep(.42,.68,fbm(vec3(t*2.6,d*8.,9.)+cloud))*exp(-d*d*70.);
  vec3 c=vec3(.006,.009,.018)+vec3(.012,.02,.05)*cloud;
  c+=band*(.25+1.1*cloud*fine)*mix(vec3(.10,.13,.23),vec3(.26,.19,.16),exp(-d*d*60.))*(1.-.8*dust);
  c+=vec3(.13,.035,.09)*pow(max(0.,fbm(vec3(p*2.2,14.))-.42),1.5)*1.7+vec3(.02,.07,.11)*pow(max(0.,fbm(vec3(p*1.7,21.))-.4),1.4)*2.;
  c+=stars(px,9.,.975-.05*band,1.)*.8+stars(px,23.,.84,2.)*.95+stars(px,71.,.72,4.);
  // una galaxia lejana, de canto
  vec2 g=p-half_*vec2(-.36,.72);g=mat2(.8,.6,-.6,.8)*g;g.y*=3.2;float gr=length(g);
  c+=(vec3(1.,.86,.7)*exp(-gr*95.)*.5+vec3(.5,.6,.9)*exp(-gr*34.)*.2);
  // la Luna, abajo a la izquierda
  float edge=1.5*uPx/min(uSize.x,uSize.y);
  vec2 m=(p-half_*vec2(-.74,-.42))/.062;float r=length(m);
  if(r<1.05){vec3 n=vec3(m,sqrt(max(0.,1.-r*r)));float seas=smoothstep(.42,.6,fbm(n*1.9+4.)),rough=fbm(n*9.);
    vec3 b=n;b.xy+=.35*(vec2(fbm(n*7.+.06),fbm(n*7.+vec3(0,.06,3.)))-.48);
    vec3 moon=vec3(.62,.6,.57)*(1.-.42*seas)*(.7+.5*rough)*smoothstep(-.04,.75,dot(normalize(b),SUN));
    c=mix(c,moon*.6+.004,smoothstep(1.,1.-edge/.062,r));}
  color=vec4(c+(hash(vec3(px,1.))-.5)/255.,1.);
}`;

const HOLO = HEAD + `${NOISE}
uniform vec3 uGlobe;uniform vec2 uSize;uniform float uTime,uPx;out vec4 color;
float line(float d,float w,float f){return 1.-smoothstep(w,w+f,abs(d));}
void main(){
  vec2 q=(gl_FragCoord.xy-uGlobe.xy)/uGlobe.z;float r=length(q),a=atan(q.y,q.x),f=1.6/uGlobe.z,deg=a*57.29578;
  // al fondo, una pared curva de paneles con datos que pasan
  float u=atan(q.x*.42)/.42,col=floor(u/.46),x=fract(u/.46),speed=.05+.1*hash(vec3(col,1.,2.)),y=q.y*9.+uTime*speed*9.*(hash(vec3(col,4.,2.))>.5?1.:-1.),row=floor(y);
  float len=hash(vec3(col,row,3.)),on=step(.35,hash(vec3(col,floor(row/7.),5.)));
  float bar=smoothstep(.1,.14,x)*smoothstep(.14+.7*len,.1+.7*len,x)*smoothstep(.18,.32,fract(y))*smoothstep(.72,.58,fract(y));
  float seam=line(min(x,1.-x),.004,.03),side=smoothstep(1.25,2.3,abs(q.x))*smoothstep(2.1,.9,abs(q.y));
  float wall=(bar*on*(.35+.65*hash(vec3(col,row,8.)))*.075+seam*.05+.018)*side;
  // aros: como los de un instrumento de medida, cada uno a su paso
  float t=uTime*2.,rings=0.;
  rings+=line(r-1.34,.002,f)*.34*step(.22,fract((deg+t*1.3)/120.));
  rings+=line(r-1.42,.012,f)*.30*step(.86,fract((deg-t*2.)/90.));
  float tick=abs(fract((deg-t*.5)/3.+.5)-.5)*3.*.01745*r,big=step(abs(fract((deg-t*.5)/15.+.5)-.5)*15.,1.5);
  rings+=line(tick,.002,f)*step(1.56,r)*step(r,1.60+.05*big)*(.28+.3*big);
  rings+=line(r-1.86,.0015,f)*.24+line(r-1.9,.008,f)*.26*step(.7,fract((deg+t*.8)/60.));
  rings+=line(r-2.42,.0015,f)*.14*step(.5,fract((deg-t*.3)/4.));
  rings*=smoothstep(-1.15,-.1,q.y);                          // abajo está el suelo del proyector
  // motas que suben
  float motes=0.;
  for(int k=0;k<2;k++){float s=k==0?.3:.47;vec2 g=vec2(q.x,q.y-uTime*(k==0?.035:.06))/s,i=floor(g);vec3 h=vec3(i,float(k)+11.);
    float b=hash(h);vec2 o=vec2(.2+.6*hash(h+3.),.2+.6*hash(h+7.));float d=length(g-i-o)*s;
    motes+=step(.45,b)*exp(-d*d*(k==0?9000.:3500.))*(.35+.3*sin(uTime*(.6+b)+b*40.));}
  vec3 c=vec3(.16,.86,1.)*(wall+rings*.62)+vec3(.5,.95,1.)*motes*.55*smoothstep(3.2,1.,r);
  c+=vec3(.02,.12,.15)*exp(-r*r*.22);
  // el aire de la sala: resplandor detrás del globo, rejilla tenue y las esquinas a oscuras. En CSS, el navegador se paraba a compilar cada degradado al llegar
  vec2 at=gl_FragCoord.xy/uSize,g=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)/uPx,o=vec2(uGlobe.x/uSize.x,.56);
  float d=length((at-o)/(1.4142*max(o,1.-o))),grid=max(step(mod(g.x,56.),1.),step(mod(g.y,56.),1.));
  vec3 air=mix(vec3(.004,.027,.047),vec3(.16,.91,1.),grid*.045);
  air=mix(air,d<.5?mix(vec3(.031,.173,.227),vec3(.008,.051,.078),d*2.):vec3(.008,.051,.078),d<.5?mix(.9,.6,d*2.):.6*smoothstep(.85,.5,d));
  air*=1.-.6*smoothstep(.55,1.,length((at-.5)/.7071));
  color=vec4(air+c+(hash(vec3(gl_FragCoord.xy,1.))-.5)/255.,1.);
}`;

const TITAN = HEAD + `
uniform sampler2D uRoom;uniform vec3 uGlobe;uniform vec2 uSize;out vec4 color;
void main(){
  vec2 at=gl_FragCoord.xy/uSize,q=(gl_FragCoord.xy-uGlobe.xy)/uGlobe.z;vec3 c=vec3(0);
  for(int i=0;i<28;i++){float r=sqrt((float(i)+.5)/28.)*.0105,a=float(i)*2.4;c+=texture(uRoom,at+r*vec2(cos(a)*uSize.y/uSize.x,sin(a))).rgb;}
  c/=28.;
  float grey=dot(c,vec3(.3,.6,.1));c=mix(vec3(grey),c,.8);
  c*=.4*smoothstep(3.9,1.2,length(q*vec2(.8,1.)))*smoothstep(-2.15,-.9,q.y); // la cintura de Atlas sigue perdiéndose en la sombra
  color=vec4(c+vec3(.043,.028,.02)*.6,1.);
}`;

/** Un sombreador que llena la pantalla */
async function screen(gl: WebGL2RenderingContext, frag: string) {
  const s = program(gl, FULL, frag), none = gl.createVertexArray();
  await linked(gl, [s]);
  return {
    draw(set: (u: typeof s.u) => void) { gl.useProgram(s.p); set(s.u); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); },
    free() { gl.deleteProgram(s.p); gl.deleteVertexArray(none); },
  };
}
const place = (v: View) => [v.w, v.h, v.x.toFixed(1), v.y.toFixed(1), v.R.toFixed(1), v.pitch.toFixed(3)].join();
/** Centro y radio del globo en píxeles del lienzo */
const globeIn = (gl: WebGL2RenderingContext, v: View) => {
  const d = gl.drawingBufferWidth / v.w, y = v.y + v.f * v.R * Math.sin(v.pitch) / (v.f + v.R * Math.cos(v.pitch));
  return [v.x * d, gl.drawingBufferHeight - y * d, v.f * v.R / Math.sqrt(v.f * v.f + 2 * v.f * v.R) * d] as const;
};

/** Un paisaje de scenes.ts: la parte quieta, guardada, y encima lo que se mueve */
const landscape = ({ still, live }: Scene) => async (gl: WebGL2RenderingContext, room: () => [number, number], ready: () => void): Promise<Painter> => {
  const [s, bake] = await Promise.all([screen(gl, live), still ? createBake(gl, still) : null]), random = dice(gl);
  await bake?.paint(...room());
  let soon = 0, want = '';
  return {
    moving: true, pixels: 3.7e6, key: place,
    draw(v, time) {
      const now = bake?.now;
      if (now && (now.w !== v.w || now.h !== v.h) && want !== (want = `${v.w},${v.h}`)) { // la ventana ha cambiado: se estira la que hay y, cuando se quede quieta, se hace otra
        clearTimeout(soon);
        soon = window.setTimeout(() => bake!.paint(v.w, v.h).then(ok => { if (ok) ready(); }, () => { /* sin gráfica: se rehará todo */ }), 250);
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, random); gl.activeTexture(gl.TEXTURE0);
      if (now) gl.bindTexture(gl.TEXTURE_2D, now.tex);
      s.draw(u => {
        gl.uniform3f(u('uGlobe'), ...globeIn(gl, v)); gl.uniform2f(u('uSize'), gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u('uTime'), time + 40);
        gl.uniform1f(u('uArea'), now?.area ?? 1); gl.uniform1i(u('uDice'), 1);
      });
    },
    free() { clearTimeout(soon); s.free(); bake?.free(); gl.deleteTexture(random); },
  };
};

const PAINTERS: Record<Kind, (gl: WebGL2RenderingContext, room: () => [number, number], ready: () => void) => Promise<Painter>> = {
  navigator: landscape(SCENES.navigator), forge: landscape(SCENES.forge),
  ukiyo: landscape(SCENES.ukiyo), aurora: landscape(SCENES.aurora), dunes: landscape(SCENES.dunes),
  async space(gl) {
    const s = await screen(gl, SPACE);
    return {
      moving: false, pixels: 6e6, key: v => `${v.w},${v.h}`, free: s.free, // las estrellas no siguen al globo: abrir un panel no las repinta
      draw(v) { s.draw(u => { gl.uniform2f(u('uSize'), gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u('uPx'), gl.drawingBufferWidth / v.w); }); },
    };
  },
  async hologram(gl) {
    const s = await screen(gl, HOLO);
    return { moving: true, pixels: 3.2e6, key: place, free: s.free, draw(v, time) { s.draw(u => { gl.uniform3f(u('uGlobe'), ...globeIn(gl, v)); gl.uniform2f(u('uSize'), gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u('uPx'), gl.drawingBufferWidth / v.w); gl.uniform1f(u('uTime'), time); }); } };
  },
  async titan(gl) {
    const [room, out] = await Promise.all([createHall(gl), screen(gl, TITAN)]);
    // aquí no está la figura: el mapa de sombras es un punto con todo a la luz
    const lit = gl.createTexture(), tex = gl.createTexture(), fb = gl.createFramebuffer(), depth = gl.createRenderbuffer();
    gl.bindTexture(gl.TEXTURE_2D, lit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, new Uint16Array([65535]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    let W = 0, H = 0;
    return {
      moving: true, pixels: 5e5, key: place,
      draw(v, time) {
        if (W !== gl.drawingBufferWidth || H !== gl.drawingBufferHeight) {
          W = gl.drawingBufferWidth; H = gl.drawingBufferHeight;
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
          gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.enable(gl.DEPTH_TEST);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.bindTexture(gl.TEXTURE_2D, lit);
        room.draw({ ...lens(v), depth: [0.4, 60], box: [0, 60], light: 1, open: 1, time });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        out.draw(u => { gl.uniform3f(u('uGlobe'), ...globeIn(gl, v)); gl.uniform2f(u('uSize'), W, H); });
      },
      free() { room.free(); out.free(); for (const t of [lit, tex]) gl.deleteTexture(t); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(depth); },
    };
  },
};

/** Un lienzo de pantalla completa y lo que pinta en cada tema (`make` no da nada si el tema no lo usa) */
function surface(box: HTMLElement, antialias: boolean, make: (gl: WebGL2RenderingContext, kind: Kind) => Promise<Painter> | null, ready: () => void) {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { antialias, premultipliedAlpha: true, powerPreference: 'high-performance' });
  box.append(canvas);
  let kind: Kind | null = null, painter: Painter | null = null, turn = 0, key = '', next: { kind: Kind; coming: Promise<Painter> | null } | null = null;
  const build = (k: Kind) => { const coming = gl && make(gl, k); coming?.catch(() => { /* se avisa al ponerlo */ }); return coming; };
  const drop = () => { next?.coming?.then(p => p.free(), () => { /* no llegó a nada */ }); next = null; };
  const start = async () => {
    const mine = ++turn;
    painter?.free(); painter = null; key = ''; canvas.classList.remove('on');
    const coming = next && next.kind === kind ? next.coming : kind && build(kind);
    if (next?.kind === kind) next = null; else drop();
    canvas.hidden = !coming;
    if (!coming) return;
    try {
      const p = await coming;
      if (mine !== turn) return p.free(); // ya se ha elegido otro tema
      painter = p; ready(); canvas.classList.add('on');
    } catch (err) { if (mine === turn) console.warn('El tema se queda sin parte de su fondo', err); }
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); turn++; painter = next = null; });
  canvas.addEventListener('webglcontextrestored', start);
  return {
    /** Va haciendo el de otro tema mientras se sigue viendo este */
    prepare(k: Kind) { if (next?.kind !== k) { drop(); next = { kind: k, coming: build(k) }; } return next!.coming; },
    set(k: Kind) { kind = k; void start(); },
    get moving() { return !!painter?.moving; },
    /** Hay algo nuevo que enseñar aunque no se haya movido nada */
    stale() { key = ''; ready(); },
    /** Sin `force`, solo si ha cambiado algo de lo que depende */
    paint(view: View, time: number, force: boolean) {
      if (!gl || !painter) return;
      const k = painter.key(view) + devicePixelRatio;
      if (k === key && !(force && painter.moving)) return;
      key = k;
      const d = Math.min(2, devicePixelRatio || 1, Math.sqrt(painter.pixels / (view.w * view.h))), W = Math.round(view.w * d), H = Math.round(view.h * d);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      painter.draw(view, time);
    },
  };
}

/** Sin WebGL, o si algo falla, el tema se queda con su fondo liso */
export function createBackdrop(box: HTMLElement) {
  let kind: Kind | null = null, view: View | null = null, raf = 0, last = 0, time = 0;
  box.replaceChildren();
  const tick = (now: number) => {
    if (!view || reducedMotion() || !layers.some(l => l.moving)) { raf = 0; return; }
    raf = requestAnimationFrame(tick);
    if (now - last < GAP) return;
    time += Math.min(0.1, (now - last) / 1000); last = now;
    for (const l of layers) l.paint(view, time, true); // el mismo reloj para los dos: el barco va con las olas
  };
  const update = () => {
    if (!view) return;
    for (const l of layers) l.paint(view, time, false);
    if (!raf && !reducedMotion() && layers.some(l => l.moving)) raf = requestAnimationFrame(tick);
  };
  const layers = [
    surface(box, false, (gl, k) => PAINTERS[k](gl, () => view ? [view.w, view.h] : [box.clientWidth, box.clientHeight], () => layers[0].stale()), update),
    surface(box, true, (gl, k) => hasProps(k) ? createProps(gl, k, globeIn).then(p => ({ moving: true, pixels: 3.2e6, key: place, ...p })) : null, update),
  ];
  return {
    set(k: Kind) { if (k !== kind) { kind = k; for (const l of layers) l.set(k); } },
    /** Compila y descarga lo de un tema antes de ponerlo; acaba cuando está listo, o cuando no va a poder ser */
    prepare: (k: Kind) => Promise.allSettled(layers.map(l => l.prepare(k))),
    /** `opacity` 0: no se ve, y no se dibuja */
    draw(v: View, opacity: number) {
      box.style.visibility = opacity ? 'visible' : 'hidden'; box.style.opacity = opacity.toFixed(2);
      view = opacity ? v : null;
      update();
    },
  };
}
