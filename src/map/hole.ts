import { HEAD, NOISE, linked, program } from './gl';
import type { Stage } from './props';

/** El agujero negro del Espacio, con su disco girando */
const HOLE_VERT = HEAD + `uniform vec2 uSize;uniform vec4 uHole;out vec2 q; // centro y radio en píxeles; giro
const vec2 HALF=vec2(14.5,8.5);
void main(){vec2 c=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;q=c*HALF;gl_Position=vec4((uHole.xy+q*uHole.z)/uSize*2.-1.,0.,1.);}`;
/**
 * Cada rayo se dobla de verdad (la geodésica de la luz junto a un agujero sin giro; la unidad es su radio): por eso el
 * disco de detrás se ve por encima y por debajo de la sombra, y las estrellas se corren alrededor.
 */
const HOLE_FRAG = HEAD + `${NOISE}
in vec2 q;out vec4 color;uniform float uTime;uniform vec4 uHole;
uniform float uTilt;
// vetas finas a lo largo de la órbita, jirones sueltos y algún grumo encendido: lo que deja ver que gira
float grain(float r,float a){vec2 d=vec2(cos(a),sin(a));
  float fine=noise(vec3(r*7.5,d*1.7))*.6+noise(vec3(r*19.,d*2.6+4.))*.4,wisp=noise(vec3(r*1.5+2.,d*2.9+9.)),clump=noise(vec3(r*2.3,d*5.5+2.));
  return fine*smoothstep(.18,.72,wisp)*1.5+.9*pow(clump,5.);}
const float TURN=3.1; // lo que gira el gas, en radianes por segundo, a un radio de la sombra
vec4 disc(vec3 p,vec3 n){ // luz que da y cuánto tapa
  float r=length(p);if(r<2.6||r>10.5)return vec4(0);
  vec3 x=normalize(cross(n,vec3(0.,0.,1.))),z=cross(n,x);float a=atan(dot(p,z),dot(p,x)),w=TURN*pow(r,-1.5)*1.9,T=11.;
  // el gas de dentro gira más deprisa: dos copias que se relevan, para que las vetas no se enrosquen sin fin
  float t1=mod(uTime,T),t2=mod(uTime+T*.5,T),k=abs(t1/T*2.-1.);k=k*k*(3.-2.*k);
  float g=mix(grain(r,a-w*(t1-T*.5)),grain(r+31.,a-w*(t2-T*.5)),k);
  float body=smoothstep(2.6,3.1,r)*smoothstep(10.5,4.6,r),heat=pow(3./r,1.35);
  float toward=1.+.50*dot(p,x)/r;                                        // el lado que viene hacia aquí brilla más
  vec3 tone=mix(vec3(1.,.36,.10),vec3(1.,.88,.70),clamp(heat*1.05,0.,1.));
  return vec4(tone*heat*(.16+2.5*g*g)*body*toward*2.1,body*clamp(.25+1.1*g,0.,.96));
}
vec3 sky(vec2 p){vec3 c=vec3(0);for(int k=0;k<2;k++){float s=k==0?.62:1.5;vec2 g=p/s,i=floor(g);float h=hash(vec3(i,float(k)+5.));
  vec2 o=.2+.6*vec2(hash(vec3(i,1.)),hash(vec3(i,2.)));float m=max(0.,(h-.55)/.45);c+=vec3(.85,.9,1.)*smoothstep(.07+.06*m,.0,length(g-i-o)*s)*m;}return c;}
// luz (en lineal) y cuánto tapa, para un punto de la imagen
vec4 ray(vec2 s,float fade,float cover){
  vec3 n=normalize(vec3(0.,1.,uTilt)),p=vec3(s,14.),v=vec3(0.,0.,-1.),lin=vec3(0);float h2=dot(cross(p,v),cross(p,v)),see=1.,side=dot(p,n);bool gone=false;float dim=1.;
  for(int i=0;i<110;i++){
    float r=length(p);if(r<1.){gone=true;break;}if(p.z<-13.&&r>12.)break;
    float dt=clamp(.11*r,.05,1.1);v+=-1.5*h2*p/pow(r,5.)*dt;vec3 b=p+v*dt;float now=dot(b,n);
    if(now*side<0.){vec4 d=disc(mix(p,b,side/(side-now)),n);lin+=d.rgb*see*dim;see*=1.-d.a;dim*=.62;} // las vueltas de más, cada vez más tenues
    p=b;side=now;
  }
  float dark=gone?1.:cover;if(!gone)lin+=sky(p.xy+v.xy/max(.2,-v.z)*9.)*see*.20*dark;
  return vec4(lin,max(dark,1.-see));
}
void main(){
  float roll=uHole.w;mat2 R=mat2(cos(roll),-sin(roll),sin(roll),cos(roll));vec2 s=R*q;float far=length(q/vec2(14.5,8.5)),fade=smoothstep(1.,.55,far),cover=smoothstep(.85,.3,far),rim=length(s);
  // junto a la sombra la luz da varias vueltas y el anillo es finísimo: ahí, cuatro rayos por punto
  // (en un bucle, para que el compilador no copie el trazado cinco veces)
  vec4 c=vec4(0);int n=rim>2.2&&rim<3.1?4:1;vec2 e=vec2(.25,.1)/uHole.z;
  for(int k=0;k<n;k++){vec2 o=n==1?vec2(0.):k==0?e:k==1?-e:k==2?vec2(-e.y,e.x):vec2(e.y,-e.x);c+=ray(s+o,fade,cover)/float(n);}
  c.rgb+=vec3(1.,.55,.25)*.030*exp(-length(s*vec2(.55,1.))*.32);        // el resplandor alrededor
  color=vec4(pow(1.-exp(-c.rgb*.95),vec3(1./1.9))*.88,c.a)*fade;
}`;

export async function createHole(gl: WebGL2RenderingContext) {
  const s = program(gl, HOLE_VERT, HOLE_FRAG), none = gl.createVertexArray();
  await linked(gl, [s]);
  return {
    /** Centro en píxeles del lienzo desde abajo; `unit`, su radio; `tilt`, desde qué altura se mira el disco */
    draw({ size, time }: Stage, x: number, y: number, unit: number, roll: number, tilt: number) {
      gl.useProgram(s.p); gl.uniform2f(s.u('uSize'), ...size); gl.uniform4f(s.u('uHole'), x, y, unit, roll); gl.uniform1f(s.u('uTime'), time); gl.uniform1f(s.u('uTilt'), tilt);
      gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    free() { gl.deleteProgram(s.p); gl.deleteVertexArray(none); },
  };
}
