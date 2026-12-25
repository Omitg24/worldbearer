# Reconstruye los recorridos sobre las calles de OpenStreetMap (map matching sencillo y rápido):
# cada par de puntos seguidos de un trayecto se une por la ruta más corta por calles, si esa ruta es creíble.
import json, glob, math, heapq, sys, os, time
from shapely.geometry import LineString
# Uso: python3 match.py RAW/ TLDOCS/ MATCHED/ [meses separados por comas]
RAW,TLD,OUT=sys.argv[1:4]
ONLY=set(sys.argv[4].split(',')) if len(sys.argv)>4 and sys.argv[4] else None   # meses concretos (para cronologías nuevas)
CAR={'motorway','trunk','primary','secondary','tertiary','unclassified','road','residential','living_street','service',
     'motorway_link','trunk_link','primary_link','secondary_link','tertiary_link'}
NOWALK={'motorway','motorway_link','trunk','trunk_link'}
RAIL={'rail','narrow_gauge','subway','light_rail','tram'}
MODE={'WALKING':'w','RUNNING':'w','CYCLING':'w','IN_PASSENGER_VEHICLE':'c','IN_VEHICLE':'c','MOTORCYCLING':'c','IN_BUS':'c','IN_TRAIN':'r','IN_SUBWAY':'r','IN_TRAM':'r'}
R_SNAP={'w':55,'c':75,'r':160}
D2R=math.pi/180
def hav(la1,lo1,la2,lo2):
    dp=(la2-la1)*D2R;dl=(lo2-lo1)*D2R
    a=math.sin(dp/2)**2+math.cos(la1*D2R)*math.cos(la2*D2R)*math.sin(dl/2)**2
    return 12742000*math.asin(min(1,math.sqrt(a)))
t0=time.time()
# ---------- grafo ----------
nid={};LA=[];LO=[]
def node(lo,la):
    k=(round(lo*1e7),round(la*1e7));i=nid.get(k)
    if i is None: i=len(LA);nid[k]=i;LA.append(la);LO.append(lo)
    return i
E=[]   # (u,v,len,mode flags, fwd, bwd)
seen=set()
for fn in sorted(glob.glob(RAW+'/*.json')):
    for e in json.load(open(fn))['elements']:
        if e['id'] in seen: continue
        seen.add(e['id']);g=e.get('geometry') or {};t=e.get('tags',{})
        if g.get('type')!='LineString': continue
        h=t.get('h') or '';r=t.get('r') or '';o=t.get('o') or '';j=t.get('j') or ''
        car=h in CAR;walk=bool(h) and h not in NOWALK;rail=r in RAIL
        if not(car or walk or rail): continue
        ow=1 if (o in('yes','true','1') or j in('roundabout','circular') or h in('motorway','motorway_link')) else -1 if o=='-1' else 0
        co=g['coordinates'];prev=node(co[0][0],co[0][1])
        for lo,la in co[1:]:
            cur=node(lo,la)
            if cur!=prev:
                E.append((prev,cur,hav(LA[prev],LO[prev],la,lo),car,walk,rail,ow))
            prev=cur
N=len(LA);print('nodes',N,'edges',len(E),'%.0fs'%(time.time()-t0),flush=True)
ADJ={'w':{},'c':{},'r':{}}
for ei,(u,v,L,car,walk,rail,ow) in enumerate(E):
    if walk: ADJ['w'].setdefault(u,[]).append((v,L));ADJ['w'].setdefault(v,[]).append((u,L))
    if rail: ADJ['r'].setdefault(u,[]).append((v,L));ADJ['r'].setdefault(v,[]).append((u,L))
    if car:
        if ow>=0: ADJ['c'].setdefault(u,[]).append((v,L))
        if ow<=0: ADJ['c'].setdefault(v,[]).append((u,L))
# índice espacial de aristas
G=0.002;GRID={}
for ei,(u,v,L,car,walk,rail,ow) in enumerate(E):
    x0=math.floor(min(LO[u],LO[v])/G);x1=math.floor(max(LO[u],LO[v])/G);y0=math.floor(min(LA[u],LA[v])/G);y1=math.floor(max(LA[u],LA[v])/G)
    for x in range(x0,x1+1):
        for y in range(y0,y1+1): GRID.setdefault((x,y),[]).append(ei)
print('index ok %.0fs'%(time.time()-t0),flush=True)
def snap(la,lo,m):
    R=R_SNAP[m];best=None;bd=R;cl=math.cos(la*D2R);ry=R/111320/G+1
    cx=math.floor(lo/G);cy=math.floor(la/G);rr=int(math.ceil(ry))
    for x in range(cx-rr,cx+rr+1):
        for y in range(cy-rr,cy+rr+1):
            for ei in GRID.get((x,y),()):
                u,v,L,car,walk,rail,ow=E[ei]
                if (m=='w' and not walk) or (m=='c' and not car) or (m=='r' and not rail): continue
                ax=(LO[u]-lo)*cl*111320;ay=(LA[u]-la)*111320;bx=(LO[v]-lo)*cl*111320;by=(LA[v]-la)*111320
                dx=bx-ax;dy=by-ay;l2=dx*dx+dy*dy;f=0 if l2==0 else max(0,min(1,-(ax*dx+ay*dy)/l2))
                px=ax+f*dx;py=ay+f*dy;d=math.hypot(px,py)
                if d<bd: bd=d;best=(ei,f)
    return best
def route(sa,sb,m,maxc):
    (ea,fa),(eb,fb)=sa,sb;ua,va,La=E[ea][0],E[ea][1],E[ea][2];ub,vb,Lb=E[eb][0],E[eb][1],E[eb][2]
    owa=E[ea][6] if m=='c' else 0;owb=E[eb][6] if m=='c' else 0
    if ea==eb and ((fb>=fa and owa>=0) or (fb<=fa and owa<=0)): return abs(fb-fa)*La,[]
    adj=ADJ[m];tla,tlo=LA[ub]+(LA[vb]-LA[ub])*fb,LO[ub]+(LO[vb]-LO[ub])*fb
    goal={}
    if owb>=0: goal[ub]=fb*Lb          # llegar a u y recorrer la arista hasta el punto
    if owb<=0: goal[vb]=(1-fb)*Lb
    dist={};prev={};pq=[]
    def push(n,c,p):
        if c<dist.get(n,1e18):
            dist[n]=c;prev[n]=p;heapq.heappush(pq,(c+hav(LA[n],LO[n],tla,tlo)*.98,c,n))
    if owa>=0: push(va,(1-fa)*La,-1)
    if owa<=0: push(ua,fa*La,-1)
    best=1e18;bn=None;done=set()
    while pq:
        f,c,n=heapq.heappop(pq)
        if n in done or c>dist.get(n,1e18): continue
        if f>=best or c>maxc: break
        done.add(n)
        if n in goal and c+goal[n]<best: best=c+goal[n];bn=n
        for (w,L) in adj.get(n,()):
            push(w,c+L,n)
    if bn is None: return None
    path=[];n=bn
    while n!=-1: path.append(n);n=prev[n]
    return best,path[::-1]
def at(s):
    ei,f=s;u,v=E[ei][0],E[ei][1];return LA[u]+(LA[v]-LA[u])*f,LO[u]+(LO[v]-LO[u])*f
idx=json.load(open(TLD+'/index.json'));ACTS=idx['acts']
os.makedirs(OUT,exist_ok=True);stats={'pairs':0,'ok':0,'straight':0,'acts':0}
for fn in sorted(glob.glob(TLD+'/????-??.json')):
    mk=os.path.basename(fn)[:7]
    if ONLY and mk not in ONLY: continue
    D=json.load(open(fn));p=D['p'];pts=sorted((p[i],p[i+1]/1e5,p[i+2]/1e5) for i in range(0,len(p),3))
    a=D['a'];R=[];RS=[]
    import bisect
    ts=[q[0] for q in pts]
    for i in range(0,len(a),8):
        m=MODE.get(ACTS[a[i+6]])
        if not m: continue
        T0,T1=a[i],a[i+1]
        seq=[(T0,a[i+2]/1e5,a[i+3]/1e5)]+[q for q in pts[bisect.bisect_right(ts,T0):bisect.bisect_left(ts,T1)]]+[(T1,a[i+4]/1e5,a[i+5]/1e5)]
        S=[seq[0]]
        for q in seq[1:]:
            if hav(S[-1][1],S[-1][2],q[1],q[2])>=20: S.append(q)
            elif q is seq[-1]: S[-1]=(S[-1][0],q[1],q[2]) if len(S)>1 else S[-1]
        if len(S)<2: continue
        snaps=[snap(q[1],q[2],m) for q in S]
        if sum(1 for s in snaps if s)<2: continue
        out=[];any_ok=False;stats['acts']+=1   # trozos: [tA,tB,n,la0,lo0,dla,dlo,...] en 1e-5 grados
        for k in range(len(S)-1):
            A,B=S[k],S[k+1];sa,sb=snaps[k],snaps[k+1];gc=hav(A[1],A[2],B[1],B[2]);stats['pairs']+=1
            pa=at(sa) if sa else (A[1],A[2]);pb=at(sb) if sb else (B[1],B[2])
            res=None
            if sa and sb:
                lim={'w':1.6*gc+250,'c':1.7*gc+600,'r':1.5*gc+900}[m]
                res=route(sa,sb,m,lim)
                if res:
                    L,path=res;dt=max(.5,B[0]-A[0]);vmax={'w':4.5,'c':50,'r':60}[m]
                    if L>lim or L/(dt*60)>vmax: res=None
            if res:
                L,path=res;any_ok=True;stats['ok']+=1
                verts=[pa]+[(LA[n],LO[n]) for n in path]+[pb]
                if len(verts)>2: verts=[(y,x) for x,y in LineString([(lo,la) for la,lo in verts]).simplify(2.2e-5).coords]
            else:
                stats['straight']+=1;verts=[pa,pb]
            q=[(round(la*1e5),round(lo*1e5)) for la,lo in verts];piece=[int(A[0]),int(B[0]),len(q),q[0][0],q[0][1]]
            for i in range(1,len(q)): piece+=[q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]]
            out.append(piece)
        if any_ok:
            RS+=[T0,T1]
            for piece in out: R+=piece
    sp=sorted(zip(RS[0::2],RS[1::2]));RS=[v for pr in sp for v in pr]
    json.dump({'r':R,'rs':RS},open(f'{OUT}/{mk}.json','w'),separators=(',',':'))
    print(mk,'acts',stats['acts'],'pairs',stats['pairs'],'ok',stats['ok'],'straight',stats['straight'],'%.0fs'%(time.time()-t0),flush=True)
print('DONE',stats)
