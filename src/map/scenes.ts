import { HEAD } from './gl';

/**
 * Los fondos que son un paisaje pintado en un solo sombreador (los usa backdrop.ts). Todos comparten el punto `p`: a lo
 * ancho, 0 es el centro del globo; a lo alto, 0 es el borde de abajo de la ventana y 1 el de arriba. Así el horizonte no
 * se mueve al abrir un panel ni al acercarse. `ball` es la distancia al globo, en radios.
 */
/** Lo que tapa a los modelos de props.ts: la altura de la ola `f` en ese punto, y la de la arena donde sale el gusano */
export const SAND = `
float sand(float px,float foot){return foot+.012*(noise(vec3(px*17.,1.,1.))-.5)+.006*(noise(vec3(px*71.,3.,1.))-.5);}`;
export const WAVE = `
float wave(float px,float f,float t,out float x,out float hump){
  x=px*(3.4-.42*f)+f*1.7+(mod(f,2.)*2.-1.)*t*(.035+.012*f);hump=1.-pow(abs(sin(x*1.57)),.62);
  return .255-.05*f+.006*sin(t*.5+f*1.9)+(.038+.012*f)*hump*(.6+.7*fract(sin(floor(x/2.+.5)*12.9898+f*78.233)*43758.5453))+.05*smoothstep(.45,1.1,abs(px));
}`;
/** Números al azar (la tabla de bake.ts): en cada punto, el suyo y los de sus vecinos. Leerlos es más rápido que calcularlos, y se compila en mucho menos */
const DICE = `uniform sampler2D uDice;vec4 dice(ivec2 p){return texelFetch(uDice,p&255,0);}
`;
const TOP = HEAD + `${DICE}
float hash(vec3 p){return dice(ivec2(floor(p.xy))+int(floor(p.z*8.))*ivec2(37,101)).x;}
float noise(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);ivec2 a=ivec2(i.xy)+int(i.z)*ivec2(37,101);vec4 c=mix(dice(a),dice(a+ivec2(37,101)),f.z);vec2 r=mix(c.xz,c.yw,f.x);return mix(r.x,r.y,f.y);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}${WAVE}
uniform vec3 uGlobe;uniform vec2 uSize;uniform float uTime,uArea;uniform sampler2D uStill;out vec4 color;
vec4 still(vec2 p){vec4 t=texture(uStill,vec2(p.x/uArea*.5+.5,p.y));return vec4(t.rgb*t.rgb,t.a);}
float rift(vec2 q){vec2 i=floor(q),f=q-i,near;float d=9.,e=9.;for(int k=0;k<9;k++){vec2 g=vec2(k%3-1,k/3-1),r=g+vec2(hash(vec3(i+g,3.)),hash(vec3(i+g,7.)))*.8+.1-f;float l=dot(r,r);if(l<d){e=d;d=l;}else e=min(e,l);}return sqrt(e)-sqrt(d);}
float soft(vec3 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
float ridge(float x,float seed){return noise(vec3(x,seed,1.))*.6+noise(vec3(x*2.3,seed,5.))*.28+noise(vec3(x*6.1,seed,9.))*.12;}
float peaks(float x,float seed){float s=0.,a=.55;for(int i=0;i<4;i++){s+=a*(1.-abs(2.*noise(vec3(x,seed,float(i)*3.))-1.));x=x*2.17+3.1;a*=.45;}return s;}
float over(float d){return smoothstep(-.0012,.0012,d);} // borde suave: 1 si d es positivo
float star(vec2 p,float cell,float few){
  vec2 q=p/cell,i=floor(q);float c=hash(vec3(i,3.));if(c<few)return 0.;
  float m=(c-few)/(1.-few),d=length(q-i-vec2(.2+.6*hash(vec3(i,1.)),.2+.6*hash(vec3(i,2.))))*cell;
  return smoothstep(.0012+.0012*m*m,.0002,d)*(.35+.65*m*m)*(.8+.2*sin(uTime*(.5+m)+m*40.));
}
vec2 turn(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(p.x*c-p.y*s,p.x*s+p.y*c);}
void main(){
  vec2 p=vec2(gl_FragCoord.x-uGlobe.x,gl_FragCoord.y)/uSize.y;float ball=length((gl_FragCoord.xy-uGlobe.xy)/uGlobe.z),half_=.5*uSize.x/uSize.y;
  vec3 c=vec3(0);
`;
const END = `
  color=vec4(max(c,0.)+(hash(vec3(gl_FragCoord.xy,1.))-.5)/255.,1.);
}`;

/**
 * Los terrenos se dibujan como lo haría una cámara: cada punto lanza un rayo hasta dar con el relieve, y ahí se calculan la
 * pendiente, la sombra y el material. Es caro, así que va en la parte quieta (bake.ts). Cada uno es una función `look`: el
 * color (se guarda en raíz, para que no salgan bandas en lo oscuro) y, en alfa, lo que el paisaje necesite saber después.
 *
 * El compilador de Windows copia cada función en cada sitio donde se llama, y así tardaba segundos. Por eso el relieve se
 * pide siempre desde bucles: un solo sitio para la pendiente, y otro para acercarse y afinar.
 */
const STILL = HEAD + `
uniform vec2 uSize,uArea,uShot;uniform float uPart;out vec4 color; // uArea: medio ancho de la imagen y de la ventana
#define uPx (1./uSize.y)
vec2 point(vec2 off){vec2 q=gl_FragCoord.xy+off;return vec2((q.x/uSize.x*2.-1.)*uArea.x,q.y/uSize.y);}
${DICE}float at(ivec2 p){return dice(p).x;}
float hash2(vec2 p){return at(ivec2(floor(p*64.)));}
vec4 look(vec2 p);
void main(){vec4 s=look(point(uShot));color=vec4(sqrt(max(s.rgb,0.)),s.a)*uPart+(at(ivec2(gl_FragCoord.xy+uShot*977.))-.5)/255.;} // varias pasadas que se suman, cada una un poco corrida: bordes sin dientes
const vec2 AROUND[4]=vec2[4](vec2(1.,0.),vec2(-1.,0.),vec2(0.,1.),vec2(0.,-1.));
`;
const LAND = `
vec3 slope(vec2 x){ // ruido y su pendiente
  vec2 f=fract(x),u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);vec4 n=dice(ivec2(floor(x)));float a=n.x,b=n.y,c=n.z,d=n.w,k=a-b-c+d;
  return vec3(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y,du*(vec2(b-a,c-a)+k*u.yx));}
float noise2(vec2 x){return slope(x).x;}
const mat2 SPIN=mat2(1.6,1.2,-1.2,1.6);
float fbm2(vec2 x,int oct){float s=0.,a=.5;for(int i=0;i<oct;i++){s+=a*noise2(x);x=SPIN*x+3.7;a*=.5;}return s;}
/** Montaña: aristas afiladas, y menos detalle donde ya hay mucha pendiente, como hace el agua al bajar */
float crags(vec2 x,int oct){float s=0.,a=.5;vec2 d=vec2(0.);for(int i=0;i<oct;i++){vec3 n=slope(x);float w=2.*n.x-1.,m=sqrt(w*w+.02),r=1.06-m;d-=n.yz*a*2.*w/m;s+=a*r*r/(1.+.30*dot(d,d));a*=.5;x=SPIN*x+1.3;}return s;}
float noise3(vec3 p){float i=floor(p.y),f=p.y-i;f=f*f*(3.-2.*f);return mix(noise2(p.xz+i*vec2(37.,17.)),noise2(p.xz+(i+1.)*vec2(37.,17.)),f);}
float skin(vec3 p){float s=0.,a=.5;p*=2.1;for(int i=0;i<7;i++){s+=a*(i<2?abs(2.*noise3(p)-1.):noise3(p));p=p*2.07+vec3(1.7,9.2,3.1);a*=.52;}return s;}
float rift(vec2 q){ivec2 i=ivec2(floor(q));vec2 f=fract(q);float d=9.,e=9.;for(int k=0;k<9;k++){ivec2 g=ivec2(k%3-1,k/3-1);vec2 r=vec2(g)+dice(i+g).xw*.8+.1-f;float l=dot(r,r);if(l<d){e=d;d=l;}else e=min(e,l);}return sqrt(e)-sqrt(d);}
vec3 film(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
`;
/** `still`: lo que no se mueve, una vez y a toda resolución. `live`: lo demás, en cada fotograma */
export interface Scene { still?: string; live: string }

/** Noche polar: auroras sobre montañas nevadas, un lago helado que las refleja y nieve */
const AURORA: Scene = {
  // cordillera de roca y nieve a la luz de la luna. Alfa: arriba, cuánto cielo se ve; en el lago, cuánto refleja el hielo
  still: STILL + LAND + `
const float SHORE=.17,F=1.1,CAM=.16;
float shape(vec2 q){float far=smoothstep(7.5,15.,q.y),side=abs(q.x)/q.y;return far*mix(.62,1.25,smoothstep(.12,.75,side))*mix(1.,1.35,smoothstep(20.,42.,q.y));}
float land(vec2 q,int oct){float k=shape(q);return k<=0.?-.05:k*(5.4*crags(q*.15+vec2(9.7,4.9),oct)-.55)-.10+.04*(1.-k);}
vec4 look(vec2 p){
  if(p.y<SHORE){ // el hielo: grietas, burbujas y nieve que ha dejado el viento
    float z=CAM*F/(SHORE-p.y+.004);vec2 q=vec2(p.x*z/F,z);float px=z*z/(CAM*F)*uPx;
    float drift=fbm2(q*vec2(1.1,.55)+3.,8),snow=smoothstep(.50,.62,drift+.10*smoothstep(5.,9.,z)),cr=0.;
    for(int i=0;i<3;i++){float s=1.1*pow(2.3,float(i));vec2 w=q*s+.5*vec2(fbm2(q*s*1.3,4),fbm2(q*s*1.3+9.,4));cr+=smoothstep(.022+px*s,.0,rift(w))*(.55-.15*float(i))*smoothstep(.5,.0,px*s);}
    vec3 ice=vec3(.010,.032,.045)+vec3(.10,.20,.23)*cr*.55+vec3(.02,.05,.06)*fbm2(q*2.2,6);
    float rise=0.;for(int i=0;i<2;i++)rise-=AROUND[i].x*fbm2(q*vec2(1.1,.55)+3.+AROUND[i]*.03,8);vec3 n=normalize(vec3(rise,.042,0.));
    vec3 sn=vec3(.09,.17,.20)*(.55+.9*max(0.,dot(n,normalize(vec3(-.6,.6,0.)))))*(.85+.3*fbm2(q*22.,3)*smoothstep(.1,.0,px));
    return vec4(mix(ice,sn,snow)*mix(1.,.55,smoothstep(.05,.0,p.y)),(1.-snow*.92)*mix(.45,.85,smoothstep(.0,SHORE,p.y))*(1.-.5*min(1.,cr)));
  }
  vec3 ro=vec3(0.,CAM,0.),rd=normalize(vec3(p.x,p.y-SHORE,F)),L=normalize(vec3(-.72,.40,-.42));
  float t=6.,was=t,fine=0.;
  for(int i=0;i<570&&t<75.&&fine<9.;i++){vec3 a=ro+rd*t;float d=a.y-land(a.xz,8); // se acerca y, al tocar, afina partiendo por la mitad
    if(fine>0.){float h=(t-was)*.5;fine++;if(d<0.)t-=h;else{was=t;t+=h;}}else if(d<.0004*t){fine=1.;t=.5*(was+t);}else{was=t;t+=max(.0016*t,.20*d);}}
  if(fine==0.)return vec4(0.,0.,0.,1.);
  vec3 a=ro+rd*t;float e=.0011*t;const float E=.16;vec3 n=vec3(0.,2.*e,0.),wide=vec3(0.,2.*E,0.);
  for(int i=0;i<8;i++){vec2 o=AROUND[i&3];float h=land(a.xz+o*(i<4?e:E),i<4?14:6);if(i<4)n.xz-=o*h;else wide.xz-=o*h;}
  n=normalize(n);wide=normalize(wide);
  float sh=1.;for(float s=.05,i=0.;i<56.;i++){vec3 b=a+L*s;float d=b.y-land(b.xz,7);sh=min(sh,.5+9.*d/s);if(sh<0.||b.y>6.5)break;s+=clamp(d*.55,.03,.6);}
  sh=smoothstep(0.,1.,sh);
  // la nieve se agarra a lo que no es vertical; en la roca, estratos y vetas
  float grit=fbm2(a.xz*9.+a.y*7.,7),keep=n.y*.62+wide.y*.38+(grit-.5)*.55+.035*a.y;
  float snow=smoothstep(.62,.71,keep);
  float layer=fbm2(vec2(a.y*13.+2.*fbm2(a.xz*1.7,4),dot(a.xz,vec2(.7,.4))*1.3),6);
  vec3 rock=mix(vec3(.030,.034,.040),vec3(.125,.120,.118),layer)*(.55+.9*grit),alb=mix(rock,vec3(.72,.80,.88)*(.82+.36*fbm2(a.xz*3.+a.y*4.,6)),snow);
  float key=max(0.,dot(n,L))*sh,sky=.5+.5*n.y,occ=clamp(.35+.65*(.5+.5*dot(n,wide))+.25*(n.y-wide.y),0.,1.);
  vec3 lin=alb*(vec3(.50,.66,.86)*.58*key+vec3(.008,.060,.043)*sky*occ+vec3(.010,.018,.032)*occ);
  lin+=snow*vec3(.5,.7,.9)*.10*pow(max(0.,dot(reflect(rd,n),L)),12.)*sh;
  float mist=1.-exp(-max(0.,t-9.)*.022),low=exp(-max(0.,a.y)*2.3)*smoothstep(8.,22.,t);
  lin=mix(lin,vec3(.004,.021,.024),clamp(mist+.45*low,0.,.93));
  return vec4(pow(lin,vec3(1./2.2))*.80,0.);
}`,
  live: TOP + `
  float shore=.17;bool lake=p.y<shore;vec2 s=p;
  if(lake){float z=.18/(shore-p.y+.004);s.y=2.*shore-p.y;s+=vec2(.006,.016)*(vec2(noise(vec3(p.x*z*3.,z*4.,1.)),noise(vec3(p.x*z*3.,z*4.,8.)))-.5)*min(1.,z*.2);}
  vec4 land=still(p),far=lake?still(s):land;vec3 sky=vec3(0);float open=lake?land.a*far.a:land.a;
  if(open>.004){
    sky=mix(vec3(.012,.05,.085),vec3(.004,.01,.03),smoothstep(.15,.9,s.y));
    if(!lake)sky+=vec3(.75,.88,1.)*(star(p,.022,.86)*.6+star(p+3.,.06,.7));
    // cortinas: borde de abajo nítido, rayos hacia arriba y el color que pasa de verde a violeta
    for(int k=0;k<3;k++){float f=float(k),x=s.x*(1.+.25*f);
      float base=.42+.1*f+.09*sin(x*1.9+f*2.1+uTime*.07)+.1*(noise(vec3(x*2.2,f*7.,uTime*.05))-.5)-.05*x*(f-1.)+.012*noise(vec3(x*11.,f,uTime*.2));
      float up=s.y-base;if(up<-.03||up>1.)continue;
      float ray=.40+.80*noise(vec3(x*17.+3.*noise(vec3(x*3.,f,uTime*.1)),f*3.,uTime*.22))*noise(vec3(x*5.,f,uTime*.12+9.))+.28*(noise(vec3(x*74.,f*5.,uTime*.5))-.5)*exp(-max(up,0.)*4.);
      float veil=smoothstep(-.018,.022,up)*exp(-max(up,0.)*(5.2+f))*ray*(.4+.9*noise(vec3(x*1.1,f*5.,uTime*.06)));
      sky+=mix(vec3(.07,.62,.36),vec3(.26,.12,.5),smoothstep(.03,.34,up))*veil*(.85-.18*f);}
  }
  c=lake?land.rgb+(far.rgb+sky*far.a)*land.a*.72:land.rgb+sky*land.a;
  for(int k=0;k<3;k++){float f=float(k),z=.045+.035*f;vec2 q=vec2(p.x+uTime*(.006+.004*f)+.012*sin(uTime*.4+p.y*7.+f),p.y+uTime*(.018+.013*f))/z,i=floor(q);
    float b=hash(vec3(i,f+2.));vec2 o=.2+.6*vec2(hash(vec3(i,f+5.)),hash(vec3(i,f+8.)));
    c+=vec3(.6,.75,.85)*step(.5,b)*smoothstep(.0016+.0011*f,.0,length(q-i-o)*z)*(.25+.3*b);}
  c*=mix(.8,1.,smoothstep(.9,2.,ball));` + END,
};

/** La fragua: una cueva de columnas de basalto con un lago de lava, coladas, humo y ascuas */
const FORGE: Scene = {
  // Alfa: 1, el lago de lava; ½, una colada; 0, roca
  still: STILL + LAND + `
const float HZ=.20,F=1.1,CAM=.80,W=.46; // horizonte, foco, altura del ojo sobre la lava y ancho de las columnas
vec2 cell(vec2 q,out vec2 r){ // panal: centro de la columna y dónde se está dentro de ella
  vec2 s=vec2(1.,1.7320508)*W,a=(fract(q/s)-.5)*s,b=(fract(q/s-.5)-.5)*s;r=dot(a,a)<dot(b,b)?a:b;return q-r;}
float rim(vec2 r,out vec2 n){r+=1e-6;vec2 s=sign(r),a=abs(r);float d1=a.x,d2=dot(a,vec2(.5,.8660254));n=d1>d2?vec2(s.x,0.):s*vec2(.5,.8660254);return .5*W-max(d1,d2);}
float low(vec2 id){ // altura de la columna sobre la lava
  float h1=hash2(id*7.3+2.),big=fbm2(id*.42+5.,3),side=abs(id.x)-(1.5+.30*id.y),back=smoothstep(12.,14.5,id.y);
  float up=max(side*1.15,0.)*(.45+1.1*big)+back*(1.3+2.6*big*big*2.);
  up=up>.0?up+.75*(h1-.35)*min(1.,up*1.6+.25):-1.;
  if(up<.1&&big>.605&&id.y>6.)up=.10+.5*h1; // islotes
  float shelf=2.55+.35*sin(id.x*1.3+1.)+.25*h1-.10*id.x*id.x;return id.y<shelf?.5+.055*(h1-.5):up;}
float high(vec2 id){float h2=hash2(id*5.1+8.),side=abs(id.x)-(2.6+.34*id.y);return 6.6-max(side*1.25,0.)*(.6+.8*fbm2(id*.35+9.,3))-1.5*h2*h2-1.1*fbm2(id*.6,2);}
float lip(vec2 q,float d){return .05*smoothstep(.035,.0,d)+.012*fbm2(q*7.,4);}
vec4 look(vec2 p){
  vec3 ro=vec3(0.,CAM,0.),rd=normalize(vec3(p.x,p.y-HZ,F));
  float t=.6,was=t,fine=0.,in_=30.;int on=0;vec2 r,n2;
  for(int i=0;i<640&&t<30.&&fine<13.;i++){vec3 a=ro+rd*t;if(a.y<0.&&fine==0.){on=2;break;}
    vec2 id=cell(a.xz,r);float b=lip(a.xz,rim(r,n2));bool lo=a.y<low(id)-b,hi=a.y>high(id)+b;if(lo||hi)in_=t; // el último punto de dentro: fuera ya es de otra columna
    if(fine>0.){float h=(t-was)*.5;fine++;if(lo||hi)t-=h;else{was=t;t+=h;}}else if(lo||hi){on=lo?1:3;fine=1.;t=.5*(was+t);}else{was=t;t+=.0055*t;}}
  if(on!=2)t=in_;
  if(on==2)t=-ro.y/rd.y;
  // las dos coladas del fondo
  float fall=0.;for(int k=0;k<2;k++){float z=11.2+.8*float(k),T=z/rd.z,x=ro.x+rd.x*T,y=ro.y+rd.y*T,at=k==0?-6.6:7.3;float w=.11+.05*sin(y*1.7+float(k)*2.)+.16*fbm2(vec2(y*2.6,float(k)+.5),5)+.22*exp(-y*1.4);
    if(T<t&&y>0.&&abs(x-at-.10*sin(y*.9+float(k))-.10*fbm2(vec2(y*3.1,7.),4))<w){t=T;on=4;fall=1.;}}
  vec3 a=ro+rd*t,glowC=vec3(1.,.27,.045),smoke=vec3(.022,.0055,.003)+glowC*.085*exp(-max(a.y,0.)*.42);
  if(on==2)return vec4(vec3(0.),1.);
  if(on==4)return vec4(vec3(0.),.5);
  vec2 id=cell(a.xz,r);float d=rim(r,n2),seed=hash2(id*3.1);float up=on==1?low(id):high(id);bool top=on==1?a.y>up-.075:a.y<up+.075;
  vec3 n=top?normalize(vec3(n2.x*smoothstep(.05,.0,d)*1.1,on==1?1.:-1.,n2.y*smoothstep(.05,.0,d)*1.1)):vec3(n2.x,0.,n2.y);
  if(!top){if(dot(n,rd)>0.)n=-n;vec2 side=vec2(-n.z,n.x);float u=dot(r,side)/(W*.2887);n=normalize(n+vec3(side.x,0.,side.y)*u*abs(u)*.42);}
  // la piel del basalto: grano, desconchones y las juntas que cortan la columna a lo ancho
  vec3 q=a*vec3(1.6,1.1,1.6)+seed*9.;float e=.0012*t+.0015,h=0.;vec3 g=vec3(0.);
  for(int i=0;i<4;i++){vec3 o=vec3(i==1,i==2,i==3);float k=skin(q+o*e);if(i==0)h=k;else g+=o*(k-h);}
  n=normalize(n-g/e*.105);
  float joint=1.;if(!top){float y=a.y*1.35+seed*5.+.10*dot(r,vec2(1.,.6))/W;float f=abs(fract(y+.25*noise2(vec2(floor(y),seed*40.)))-.5);joint=smoothstep(.0,.035+.01*t*.1,f);n.y+=(1.-joint)*.5;n=normalize(n);}
  float gap=smoothstep(.0,.05,d+(top?0.:.05)),occ=1.;
  for(int i=0;i<6;i++){float ang=float(i)*1.0472+.3;vec2 c2=id+W*vec2(cos(ang),sin(ang));float lift;if(on==1)lift=low(c2)-a.y;else lift=a.y-high(c2);occ-=.13*smoothstep(-.1,.9,lift);}
  vec3 alb=mix(vec3(.018,.016,.017),vec3(.165,.135,.120),smoothstep(.2,.85,h))*(.75+.5*seed)*mix(.25,1.,gap)*joint;
  // alumbra la lava: el lago desde abajo y las coladas desde el fondo
  float down=.5-.5*n.y;vec3 toMid=normalize(vec3(-a.x,-a.y-.3,1.2));float far=length(vec2(max(0.,abs(a.x)-1.3-.25*a.z),a.y));
  vec3 lin=alb*glowC*(1.9*down*exp(-a.y*.55)+3.4*max(0.,dot(n,toMid))/(1.+.55*far*far)+.10)*occ;
  for(int k=0;k<2;k++){vec3 to=vec3(k==0?-6.6:7.3,clamp(a.y,.5,6.),11.+.8*float(k))-a;float m=dot(to,to);lin+=alb*vec3(1.,.36,.09)*7.*max(0.,dot(n,to/sqrt(m)))/(1.+m)*occ;}
  lin+=alb*vec3(.10,.10,.13)*max(0.,dot(n,normalize(vec3(-.3,.8,-.6))))*(on==1?1.:.2)*exp(-t*.10)*1.5; // un hilo de luz fría de cerca, para que se lea la forma
  if(on==1&&!top)lin+=glowC*.5*exp(-a.y*9.)*(.4+h);
  lin=mix(smoke,lin,exp(-max(0.,t-3.)*.060));
  return vec4(pow(film(lin*1.25),vec3(1./2.2))*.84,0.);
}`,
  live: TOP + `
  vec4 S=still(p);float smoke=fbm(vec3(p.x*2.1,p.y*1.7-uTime*.045,uTime*.03)),lake=smoothstep(.70,.97,S.a),fall=smoothstep(.15,.45,S.a)*(1.-lake),breath=.93+.07*sin(uTime*.7)+.05*noise(vec3(uTime*1.7,1.,1.));
  c=S.rgb*breath;
  if(lake>0.){ // la costra se agrieta y deriva; entre las placas, lava viva
    float z=.88/max(.20-p.y,.012);vec2 q=vec2(p.x*z/1.1,z)*vec2(.95,.80)+vec2(uTime*.018,-uTime*.03);
    vec2 w=q+.55*vec2(noise(vec3(q*1.3,uTime*.05)),noise(vec3(q*1.3+9.,uTime*.05)));
    float plate=rift(w),fine=rift(w*2.7+4.),grain=fbm(vec3(q*6.,uTime*.04)),near=smoothstep(16.,3.,z);
    float hot=smoothstep(.17,.0,plate)*.95+smoothstep(.10,.0,fine)*.42*near+smoothstep(.55,.8,fbm(vec3(q*.7,uTime*.03+4.)))*.8;
    vec3 crust=vec3(.10,.040,.026)*(.35+1.1*grain)+vec3(.30,.055,.01)*smoothstep(.35,.0,plate);
    vec3 lava=mix(vec3(.62,.10,.012),vec3(1.,.62,.18),smoothstep(.35,1.1,hot*(.7+.6*grain)));
    c=mix(c,mix(mix(crust,lava,clamp(hot,0.,1.)),vec3(.52,.15,.03),smoothstep(5.,18.,z)*.6)*breath,lake);}
  if(fall>0.){float f=p.x*70.+.8*sin(p.y*9.)+1.5*noise(vec3(p.x*30.,p.y*8.+uTime*.3,1.)),flow=noise(vec3(f*.8,p.y*6.+uTime*.50,4.))*.45+noise(vec3(f*2.3,p.y*15.+uTime*.85,2.))*.33+noise(vec3(f*6.,p.y*38.+uTime*1.3,7.))*.22;
    c=mix(c,mix(mix(vec3(.16,.028,.008),vec3(.80,.19,.02),smoothstep(.28,.46,flow)),vec3(1.,.70,.27),smoothstep(.48,.72,flow))*breath,fall);}
  c+=vec3(.40,.10,.02)*exp(-max(p.y-.09,0.)*4.2)*(.10+.42*smoke*smoke)*smoothstep(.04,.14,p.y)+vec3(.10,.022,.008)*smoke*smoke*smoothstep(1.,.2,p.y);
  for(int k=0;k<2;k++){float d=abs(p.x-(k==0?-.648:.669));c+=vec3(.62,.15,.025)*exp(-d*11.)*.20*breath*smoothstep(.1,.2,p.y);}
  for(int k=0;k<3;k++){float f=float(k),z=.075+.05*f;vec2 q=vec2(p.x+.03*sin(uTime*.5+p.y*6.+f*2.),p.y-uTime*(.03+.022*f))/z,i=floor(q);float b=hash(vec3(i,f+2.));
    vec2 o=.2+.6*vec2(hash(vec3(i,f+5.)),hash(vec3(i,f+8.)));float d=length((q-i-o)*vec2(1.,.75))*z;
    c+=vec3(1.,.42,.09)*step(.55,b)*(smoothstep(.0022,.0004,d)+.22*exp(-d*260.))*(.5+.5*sin(uTime*(1.5+3.*b)+b*50.))*smoothstep(1.,.35,p.y);}
  c*=.84*mix(.6,1.,smoothstep(.95,2.,ball));` + END,
};

/** Estampa japonesa: papel, un sol rojo, una montaña nevada, nubes en bandas y olas con su cenefa */
const UKIYO: Scene = { live: TOP + `
  vec3 paper=vec3(.905,.845,.715),ink=vec3(.10,.17,.30),blue=vec3(.23,.42,.58);
  c=mix(paper,vec3(.90,.70,.56),smoothstep(.62,.28,p.y)*.55);
  c=mix(c,vec3(.33,.50,.62),smoothstep(.80,1.05,p.y)*.75);
  float lines=.0016;
  vec2 sun=p-vec2(min(half_-.14,.56),.76);c=mix(c,vec3(.80,.27,.19),over(.105-length(sun))*.88);
  // la montaña: faldas curvas, nieve en picos y un degradado hacia la niebla
  float mx=p.x+min(half_*.72,.6),slope=.56-.60*pow(abs(mx)+.0004,.62)+.004*noise(vec3(mx*50.,1.,1.));slope=min(slope,.505);
  float mount=over(slope-p.y),cap=.415+.05*abs(fract(mx*13.)-.5)*2.+.03*noise(vec3(mx*30.,3.,1.));
  vec3 body=mix(vec3(.80,.70,.60),vec3(.30,.43,.56),smoothstep(.2,.42,p.y));body=mix(body,vec3(.95,.92,.85),over(p.y-cap));
  c=mix(c,body,mount);c=mix(c,ink,mount*smoothstep(lines*2.4,lines,abs(slope-p.y))*.55);
  // nubes: bandas de puntas redondas
  for(int k=0;k<5;k++){float f=float(k),y=.34+.115*f+.03*sin(f*5.),x=mod(p.x+f*.77+uTime*(.0035+.0012*f),2.6)-1.3,len=.2+.13*hash(vec3(f,1.,1.));
    float d=length(vec2(max(abs(x)-len,0.),p.y-y))-.014;d=min(d,length(vec2(max(abs(x-.11)-len*.55,0.),p.y-y-.021))-.012);
    c=mix(c,vec3(.94,.895,.79),over(-d)*.92);c=mix(c,ink,smoothstep(lines,.0004,abs(d))*.28);}
  // olas: cada fila tapa a la de detrás; crestas en pico, espuma y rayas que siguen la forma
  for(int k=0;k<5;k++){float f=float(k),x,hump,crest=wave(p.x,f,uTime,x,hump);
    float d=crest-p.y,claw=.004*sin(x*41.)*hump;
    vec3 sea=mix(mix(vec3(.52,.66,.70),blue,f/4.),ink*1.35,smoothstep(.0,.16,d)*.5);
    float band=smoothstep(.0028,.0016,abs(fract((d-.02)/.0155)-.5)*.0155-.0005);
    sea=mix(sea,vec3(.86,.86,.78),band*smoothstep(.02,.03,d)*smoothstep(.12,.05,d)*.55);
    sea=mix(sea,vec3(.95,.925,.85),over(.0135+claw+.012*hump-d));
    float in_=over(d);c=mix(c,sea,in_);
    c=mix(c,ink,in_*(smoothstep(lines*1.6,lines*.6,d)+smoothstep(lines,lines*.3,abs(d-.0135-claw-.012*hump)))*.7);}
  // la fibra del papel y la veta de la madera
  float fibre=noise(vec3(p*vec2(420.,90.),1.))*.5+noise(vec3(p*vec2(9.,240.),4.))*.5;c*=.955+.075*fibre;
  c=mix(c,paper,.10+.22*smoothstep(1.7,1.,ball));` + END };

/** Desierto inmenso al anochecer: un sol enorme tras el polvo, dos lunas, dunas con el filo iluminado y una caravana */
const DUNES: Scene = {
  // Alfa: cuánto cielo se ve
  still: STILL + LAND + `
const float HZ=.315,F=1.1,CAM=1.15;
float dune(vec2 q,float seed){ // sube suave por donde sopla el viento y cae de golpe al otro lado, con la cresta serpenteando
  q.x+=.85*noise2(q*vec2(.30,.55)+seed)+.22*noise2(q*vec2(.9,1.7)+seed*2.);float id=floor(q.x),u=q.x-id,pk=.72,h=.62+.5*noise2(vec2(id*3.7+seed,q.y*.55));
  return h*(u<pk?sin(1.5708*pow(u/pk,1.35))*.93+.07*u/pk:pow(1.-(u-pk)/(1.-pk),1.18));}
float ripples(vec2 q,float px){float a=q.x*19.+q.y*5.+3.2*noise2(q*1.3)+1.1*noise2(q*4.1);return (.5+.5*sin(a))*smoothstep(.16,.03,px)*.0075+(.5+.5*sin(a*2.9+3.*noise2(q*5.)))*smoothstep(.06,.012,px)*.0036;}
float land(vec2 q,float px,vec2 nest){
  float near=smoothstep(1.5,5.,q.y);
  vec2 a=vec2(q.x*.93+q.y*.36,q.y*.93-q.x*.36);float h=-.35;for(int i=0;i<2;i++)h+=(i==0?.98*near:.20)*dune(i==0?a*.125+vec2(.42,2.):vec2(q.x*.95-q.y*.30,q.y*.9)*.36,i==0?3.:11.);
    vec2 d=q-nest;float r=length(d*vec2(1.,.8));h=mix(h,-.42,smoothstep(3.2,1.1,r))+.55*exp(-pow((r-1.55)*1.5,2.))*(.7+.6*noise2(d*2.3)); // el cráter por donde sale el gusano
  if(px>=0.)h+=ripples(q,px)+.02*exp(-pow((r-1.4)*1.1,2.))*fbm2(d*6.,5);
  if(q.y>55.){float m=fbm2(q*.022+vec2(4.3,1.),5),z=smoothstep(55.,64.,q.y);h+=z*(4.2*smoothstep(.50,.555,m)+2.2*smoothstep(.57,.60,m)+1.5*smoothstep(.42,.52,m)*m);}
  return h;}
vec4 look(vec2 p){
  float X=uArea.y<.5?-.17:-min(uArea.y*.88,.80),nz=F*(CAM+.4)/(HZ-(uArea.y<.5?.13:.175));vec2 nest=vec2(X*nz/F,nz);
  vec3 ro=vec3(0.,CAM,0.),rd=normalize(vec3(p.x,p.y-HZ,F)),L=normalize(vec3(-.83,.27,.30));
  vec2 sun=p-vec2(-min(uArea.y*.62,.5),.40);vec3 haze=mix(vec3(.40,.185,.078),vec3(.74,.40,.17),exp(-length(sun)*3.2));
  float t=1.,was=t,fine=0.;
  if(p.y<HZ+.17)for(int i=0;i<530&&t<150.&&fine<10.;i++){vec3 a=ro+rd*t;float d=a.y-land(a.xz,-1.,nest);
    if(fine>0.){float h=(t-was)*.5;fine++;if(d<0.)t-=h;else{was=t;t+=h;}}else if(d<.0004*t){fine=1.;t=.5*(was+t);}else{was=t;t+=max(.0028*t,(t>50.?.16:.34)*d);}}
  bool hit=fine>0.;
  // la caravana: unas figuras en fila sobre la arena, que dan la escala
  float walk=0.;for(int i=0;i<9;i++){float f=float(i);vec2 q=vec2(min(uArea.y*.55,.44)*21./F+(f-4.)*.30+.08*hash2(vec2(f,1.)),21.+.10*f);float y=land(q,-1.,nest),T=q.y/F,tall=.24+.06*hash2(vec2(f,2.))+(mod(f,3.)==1.?.07:0.);
    vec2 at=vec2(p.x*T-q.x,(p.y-HZ)*T+CAM-y+.02);float w=mix(.052,.026,smoothstep(.4,1.,at.y/tall));if(!hit||q.y<t*rd.z+.2)walk=max(walk,smoothstep(w,w-.03,abs(at.x))*step(0.,at.y)*smoothstep(tall,tall-.03,at.y));}
  if(!hit)return vec4(vec3(.05,.02,.012)*walk,1.-walk);
  vec3 a=ro+rd*t;float px=t*uPx/F,flat_=px/max(.06,abs(rd.y)),e=max(.004,px*1.2);
  vec3 n=vec3(0.,2.*e,0.);for(int i=0;i<4;i++)n.xz-=AROUND[i]*land(a.xz+AROUND[i]*e,flat_,nest);n=normalize(n);
  float sh=1.;for(float s=.04+.004*t,i=0.;i<64.;i++){vec3 b=a+L*s;float d=b.y-land(b.xz,-1.,nest);sh=min(sh,.4+16.*d/s);if(sh<0.||b.y>12.)break;s+=clamp(d*.6,.03+.002*t,1.5);}
  sh=smoothstep(0.,1.,sh);
  float grain=fbm2(a.xz*31.,4)*smoothstep(.05,.0,flat_)+.5*smoothstep(.0,.05,flat_),tone=fbm2(a.xz*.6,4),cliff=smoothstep(56.,62.,a.z)*smoothstep(.85,.5,n.y);
  vec3 alb=mix(vec3(.35,.165,.066),vec3(.48,.245,.105),tone)*(.80+.4*grain);
  alb=mix(alb,vec3(.30,.125,.065)*(.55+.9*fbm2(vec2(a.y*2.6+.6*noise2(a.xz*.3),a.x*.05),5)),cliff);
  float key=max(0.,dot(n,L)),back=pow(max(0.,dot(rd,L)),3.);
  vec3 lin=alb*(vec3(1.80,1.04,.53)*key*sh+vec3(.150,.095,.115)*(.45+.55*n.y)+vec3(.40,.20,.095)*max(0.,dot(n,normalize(vec3(.90,.17,-.25))))*.95);
  float glint=hash2(floor(a.xz*260.));lin+=vec3(1.,.7,.4)*step(.9965,glint)*key*sh*smoothstep(.012,.002,flat_)*.55; // granos que brillan
  lin=mix(lin,vec3(.02,.008,.005),walk);
  return vec4(mix(pow(film(lin*.95),vec3(1./2.2))*.90,haze,1.-exp(-pow(max(0.,t-4.)*.021,1.25))),0.);
}`,
  live: TOP + `
  vec4 S=still(p);
  c=mix(vec3(.50,.235,.095),vec3(.075,.04,.05),smoothstep(.2,1.02,p.y));
  vec2 sun=p-vec2(-min(half_*.62,.5),.40);float sd=length(sun),dust=fbm(vec3(p.x*1.6-uTime*.02,p.y*5.,uTime*.02));
  c+=vec3(.55,.26,.09)*exp(-sd*3.2)*.75;float band=noise(vec3(sun.x*3.,sun.y*46.,2.));c=mix(c,mix(vec3(.80,.42,.18),vec3(.96,.68,.38),smoothstep(-.12,.13,sun.y))*(.94+.12*band),smoothstep(.1345,.1325,sd)*.80);
  if(S.a>.01){
    for(int k=0;k<2;k++){vec2 m=p-(k==0?vec2(min(half_-.13,.62),.83):vec2(min(half_-.24,.49),.72));float R=k==0?.042:.019,r=length(m)/R;
      if(r<1.03){vec3 n=vec3(m/R,sqrt(max(0.,1.-r*r))),b=n+.55*(vec3(fbm(n*5.+4.),fbm(n*5.+9.),0.)-.5);float l=smoothstep(-.1,.8,dot(normalize(b),normalize(vec3(-.75,-.45,.35))));
        c=mix(c,vec3(.80,.60,.42)*l*(.55+.8*fbm(n*3.+2.))+c*.75,smoothstep(1.02,.97,r)*.9);}}
    c+=vec3(.9,.75,.6)*star(p,.045,.8)*smoothstep(.65,.95,p.y)*.6;}
  c+=vec3(.36,.17,.07)*dust*exp(-abs(p.y-.33)*6.)*.55;
  c=S.rgb+c*S.a;
  // arena que levanta el viento, a ras de las dunas
  float g=max(.315-p.y,0.),z=1./(g+.05);float blow=noise(vec3(p.x*z*1.1-uTime*.9,z*5.,uTime*.1))*noise(vec3(p.x*z*.35-uTime*.35,z*1.3,2.));
  c+=vec3(.50,.27,.125)*blow*blow*(1.-S.a)*.30*smoothstep(.0,.12,p.y);
  c+=vec3(.40,.20,.09)*smoothstep(.35,.75,dust)*exp(-abs(p.y-.29)*22.)*.30;
  c*=.74*mix(.62,1.,smoothstep(.95,2.1,ball));` + END,
};

/** El camarote de un velero, de noche: ventanas con la luna sobre el mar y cartas en la mesa. Los candelabros, la brújula y el barco, en props.ts */
const NAVIGATOR: Scene = {
  // Alfa: cuánto cristal se ve
  still: STILL + LAND + `
const float TABLE=.165,PLANK=.0915;
float veins(vec2 q,float seed){ // vetas: líneas a lo largo que rodean algún nudo
  vec2 w=q*vec2(1.6,1.)+seed*7.,k=vec2(floor(w.x)+.5,.0);float knot=hash2(vec2(k.x,seed)),d=length((w-vec2(k.x+.5*(knot-.5),seed*7.+.5+.25*(knot-.5)))*vec2(1.,3.2));
  float bend=knot>.62?.55*exp(-d*d*22.):0.;float y=q.y*13.+2.2*fbm2(vec2(q.x*1.3,q.y*2.6)+seed*3.,4)+bend*5.;
  return .55*(.5+.5*sin(y*6.283))*(.5+.5*noise2(vec2(q.x*2.,y)))+.45*fbm2(vec2(q.x*7.,q.y*150.)+seed,5)-bend*.8;}
float side_(){return min(max(uArea.y-.21,.3),.64);}
float pane(vec2 p,out vec2 w){w=vec2(abs(p.x)-side_(),p.y-.6);return max(abs(w.x)-.155,w.y<.08?-.21-w.y:length(vec2(w.x,w.y-.08))-.155);}
/** Relieve de la pared: tablas, juntas, clavos y las molduras de las ventanas. m: 0 tabla, 1 marco */
float wall(vec2 p,out float tint,out float m){
  float row=floor(p.y/PLANK),v=fract(p.y/PLANK),off=hash2(vec2(row,2.))*1.7,at=p.x/1.15+off,bd=floor(at),u=fract(at)*1.15,seed=hash2(vec2(row,bd));tint=seed;m=0.;
  float edge=min(min(v,1.-v)*PLANK,min(u,1.15-u)),grain=veins(vec2(p.x,v*.9)+seed*11.,seed);
  float h=smoothstep(.0,.0055,edge)*.0062+grain*.0011+.0016*seed+.0012*noise2(vec2(p.x*3.,row));
  vec2 nail=vec2(min(u,1.15-u)-.018,(abs(v-.5)-.27)*PLANK);h+=.0014*smoothstep(.0042,.0028,length(nail))-.0012*smoothstep(.0062,.0042,length(nail));
  vec2 w;float d=pane(p,w);
  if(d<.036){m=1.;float q=d/.036;h=.007+.0085*sin(3.1416*clamp(q,0.,1.))+.0030*sin(9.4248*clamp(q,0.,1.))+.0007*veins(vec2(abs(w.x)>abs(w.y)?p.y:p.x,q*.35),4.);
    if(d<0.){float b=min(min(abs(abs(w.x)-.0558),abs(w.y+.02)),min(abs(w.y+.12),abs(w.y-.08)));h=b<.0046?.004+.0040*sqrt(max(0.,1.-b*b/.0000212)):-.004;m=b<.0046?1.:2.;}}
  return h;}
vec3 glow(vec2 p,vec3 n,vec3 alb,float gloss,float up){ // velas a la izquierda, una lámpara arriba fuera de la vista y la luna por las ventanas
  vec3 q=vec3(p,0.),c=alb*vec3(.030,.024,.024),V=normalize(vec3(-p.x*.3,(.45-p.y)*.4,1.));
  for(int i=0;i<3;i++){vec3 l=i==0?vec3(-min(uArea.y*.62,.55),.42,.13):i==1?vec3(-min(uArea.y*.62,.55)+.20,.27,.17):vec3(min(uArea.y*.40,.36),1.06,.30);
    float k=i==0?.030:i==1?.011:.050;vec3 to=l-q;to.y*=up;float r=dot(to,to);to/=sqrt(r);float g=max(0.,dot(n,to));
    c+=vec3(1.,.53,.20)*k/(r+.010)*(alb*g+gloss*pow(max(0.,dot(n,normalize(to+V))),46.)*.35);}
  return c;}
vec4 look(vec2 p){
  vec2 w;float d=pane(p,w),tint,m,e=max(uPx*.9,.0006);
  if(p.y<TABLE){ // la mesa y las cartas
    float z=.2/(.2+TABLE-p.y);vec2 q=vec2(p.x*z*2.2,(1./z-1.)*3.4);float px=uPx*5.*max(1.,z*2.);
    float bd=floor(q.y/.42+.3),v=fract(q.y/.42+.3),seed=hash2(vec2(bd,5.)),gr=0.,gr2=0.,gr3=0.;
    for(int i=0;i<3;i++){float k=veins(vec2(q.x*.5+(i==1?.004:0.),v+(i==2?.006:0.))+seed*5.,seed);if(i==0)gr=k;else if(i==1)gr2=k;else gr3=k;}
    vec3 alb=mix(vec3(.050,.020,.009),vec3(.200,.090,.036),clamp(gr,0.,1.))*(.75+.5*seed)*smoothstep(.0,.03,min(v,1.-v)+.004),n=normalize(vec3((gr-gr2)*.5,1.,(gr3-gr)*.4));float gloss=.55,shade=1.;
    for(int k=0;k<3;k++){float f=float(k),a=.25-.3*f;vec2 c=q-vec2(-1.05+1.0*f,1.25+.35*sin(f*2.)),r=vec2(c.x*cos(a)-c.y*sin(a),c.x*sin(a)+c.y*cos(a)),b=abs(r)-vec2(.62,.7);
      float ed=max(b.x,b.y)+.030*fbm2(r*7.+f*9.,5);
      if(ed<0.){float land=fbm2(r*2.4+f*5.,9),wave=0.;vec2 tilt=vec2(0.);for(int i=0;i<3;i++){float k=fbm2(r*5.+f+vec2(i==1,i==2)*.03,5);if(i==0)wave=k;else if(i==1)tilt.x=wave-k;else tilt.y=wave-k;}
        vec3 sheet=mix(vec3(.40,.255,.110),vec3(.56,.40,.20),fbm2(r*3.+f*2.,6))*(.86+.28*noise2(r*95.));
        sheet=mix(sheet,sheet*vec3(.80,.62,.40),smoothstep(.45,.47,land)*.75);                                   // tierra
        float coast=abs(land-.45);sheet=mix(sheet,vec3(.055,.026,.012),smoothstep(.006+px*.25,.001,coast)*.9);
        for(int i=1;i<4;i++)sheet=mix(sheet,vec3(.09,.05,.025),smoothstep(.0025+px*.2,.0,abs(land-.45+.016*float(i)))*.34/float(i)); // líneas de costa
        vec2 g=abs(fract(r*3.2)-.5);sheet=mix(sheet,vec3(.16,.08,.035),smoothstep(.485,.497,max(g.x,g.y))*.40);
        vec2 o=r-vec2(-.2,.1);float ang=atan(o.y,o.x)*8./3.14159;sheet=mix(sheet,vec3(.22,.09,.035),smoothstep(.018/max(length(o),.12),.0,abs(fract(ang+.5)-.5))*.34*step(land,.45)); // rumbos
        sheet=mix(sheet,vec3(.10,.05,.022),smoothstep(-.085,-.012,ed)*.62);float fold=smoothstep(.02,.0,abs(r.x-.05*f))+smoothstep(.02,.0,abs(r.y+.06));
        n=normalize(vec3(tilt.x*1.3+fold*.12*sign(r.x-.05*f),1.,tilt.y*1.3));alb=sheet*(1.-.16*fold);gloss=.05;shade=1.-.35*smoothstep(-.03,.0,ed);}
      else shade*=1.-.55*exp(-ed*16.);}
    vec3 at=vec3(p.x,TABLE*.62,.18*(TABLE-p.y)/TABLE);vec3 c=alb*vec3(.022,.018,.018);
    for(int i=0;i<3;i++){vec3 l=i==0?vec3(-min(uArea.y*.62,.55),.42,.02):i==1?vec3(-min(uArea.y*.62,.55)+.20,.27,.05):vec3(min(uArea.y*.40,.36),1.06,.30);float k=i==0?.030:i==1?.011:.050;
      vec3 to=l-at;float r=dot(to,to);to/=sqrt(r);c+=vec3(1.,.53,.20)*k/(r+.012)*(alb*max(0.,dot(n,to))+gloss*.16*pow(max(0.,dot(n,normalize(to+vec3(0.,.45,1.)))),30.));}
    return vec4(pow(film(c*shade*1.9),vec3(1./2.2))*.86*smoothstep(-.002,.002,TABLE-p.y+.002),0.);
  }
  if(d<0.&&min(min(abs(abs(w.x)-.0558),abs(w.y+.02)),min(abs(w.y+.12),abs(w.y-.08)))>=.0046)return vec4(0.,0.,0.,1.);
  float h=0.;vec3 n=vec3(0.,0.,e*1.15);
  for(int i=0;i<3;i++){float a,b,k=wall(p+vec2(i==1,i==2)*e,a,b);if(i==0){h=k;tint=a;m=b;}else if(i==1)n.x=h-k;else n.y=h-k;}n=normalize(n);
  float v=fract(p.y/PLANK),row=floor(p.y/PLANK),grain=veins(vec2(p.x,v*.9)+tint*11.,tint);
  vec3 alb=m>.5?mix(vec3(.070,.028,.012),vec3(.230,.105,.042),noise2(p*vec2(9.,60.))):mix(vec3(.040,.017,.008),vec3(.185,.085,.036),clamp(grain,0.,1.))*(.62+.76*tint);
  if(m<.5){alb*=mix(.18,1.,smoothstep(.0,.0060,min(v,1.-v)*PLANK))*(.72+.5*fbm2(p*vec2(3.,5.),5));alb*=1.-.55*smoothstep(.030,.0,d-.036);}
  vec3 c=glow(p,n,alb,m>.5?.85:.32,1.);
  c+=alb*vec3(.10,.16,.24)*.35*exp(-max(d,0.)*16.)*step(0.,p.x);
  c*=mix(.35,1.,smoothstep(TABLE,TABLE+.05,p.y));
  return vec4(pow(film(c*1.9),vec3(1./2.2))*.86,0.);
}`,
  live: TOP + `
  vec4 S=still(p);float sway=.028*sin(uTime*.42),flick=.93+.10*noise(vec3(uTime*3.1,1.,1.));
  vec2 flame=vec2(-min(half_*.62,.55),.41);float d1=length(p-flame);
  c=S.rgb*mix(1.,flick,exp(-d1*1.6));
  if(S.a>.003){ // al otro lado del cristal, el mar se mece
    vec2 v=turn(vec2(p.x,p.y-.55),sway);
    vec3 night=mix(vec3(.05,.10,.17),vec3(.015,.03,.075),smoothstep(-.02,.3,v.y))+vec3(.7,.8,1.)*star(v+2.,.03,.8)*.8;
    vec2 mo=v-vec2(min(max(half_-.21,.3),.64)+.03,.125);float md=length(mo),R=.034;vec3 n=vec3(mo/R,sqrt(max(0.,1.-md*md/(R*R))));
    night+=vec3(.42,.5,.55)*exp(-md*15.)*.55;night=mix(night,vec3(.86,.88,.82)*(.55+.42*smoothstep(.35,.62,fbm(n*2.1+4.))+.16*fbm(n*9.)),smoothstep(.0345,.0335,md));
    float cloud=fbm(vec3(v.x*3.+uTime*.012,v.y*9.,3.));night=mix(night,vec3(.12,.17,.24)*(.7+1.1*cloud)+vec3(.35,.38,.38)*exp(-md*18.)*cloud,smoothstep(.42,.66,cloud)*.72*smoothstep(-.02,.1,v.y));
    if(v.y<0.){float z=.04/(.004-v.y),w=fbm(vec3(v.x*z*26.,z*20.+uTime*.35,uTime*.22)),fine=noise(vec3(v.x*z*95.,z*70.+uTime*.8,uTime*.5));
      night=vec3(.012,.035,.062)+vec3(.06,.11,.15)*smoothstep(.42,.72,w)+vec3(.62,.66,.58)*smoothstep(.50,.80,w*.75+fine*.32)*exp(-abs(mo.x)*(17.-7.*smoothstep(0.,-.2,v.y)))*.95;
      night=mix(night,vec3(.055,.105,.165),exp(v.y*60.)*.8);}
    vec2 g=vec2(abs(p.x),p.y);night+=vec3(.30,.17,.07)*flick*.10*smoothstep(.5,.75,noise(vec3(g*vec2(9.,5.)+p.x*4.,2.)))*exp(-d1*2.); // las velas, en el cristal
    c+=night*.85*S.a;}
  c+=vec3(1.,.60,.27)*(.10*exp(-d1*6.)*flick);
  c*=mix(.52,.95,smoothstep(.95,1.9,ball));` + END,
};

export const SCENES = { aurora: AURORA, forge: FORGE, ukiyo: UKIYO, dunes: DUNES, navigator: NAVIGATOR };
