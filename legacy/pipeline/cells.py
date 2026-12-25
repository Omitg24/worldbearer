# Celdas de 0,02° con recorridos (A: a pie y estancias, todas las calles; B: coche/bus, vías principales)
# y trabajos de descarga por tesela (F 0,25°, M 0,5°) que tocan los meses indicados, con todas sus celdas (viejas y nuevas).
# Uso: python3 cells.py TLDOCS/ SALIDA.json [--coverage s/cells.json] [--months 2027-01,2027-02]
import json,glob,math,collections,sys,os
TL=sys.argv[1];OUT=sys.argv[2];args=sys.argv[3:]
cov=args[args.index('--coverage')+1] if '--coverage' in args else None
months=set(args[args.index('--months')+1].split(',')) if '--months' in args else None
idx=json.load(open(f'{TL}/index.json'));ACTS=idx['acts']
MOD={'WALKING':0,'RUNNING':0,'CYCLING':0,'IN_PASSENGER_VEHICLE':1,'IN_VEHICLE':1,'MOTORCYCLING':1,'IN_BUS':2,'FLYING':3}
C=0.02;cell=lambda la,lo:(math.floor(lo/C),math.floor(la/C))
A=collections.Counter();B=collections.Counter()
for f in sorted(glob.glob(f'{TL}/????-??.json')):
    if months and os.path.basename(f)[:7] not in months: continue
    D=json.load(open(f));a=D['a'];acts=sorted((a[i],a[i+1],MOD.get(ACTS[a[i+6]],4),(a[i+2]/1e5,a[i+3]/1e5),(a[i+4]/1e5,a[i+5]/1e5)) for i in range(0,len(a),8))
    v=D['v']
    for i in range(0,len(v),5):
        if v[i+1]-v[i]>=15: A[cell(v[i+2]/1e5,v[i+3]/1e5)]+=3
    p=D['p'];j=0
    for i in range(0,len(p),3):
        t=p[i];m=4
        for k in range(max(0,j-3),len(acts)):
            if acts[k][0]>t: break
            if acts[k][1]>=t: m=acts[k][2];j=k;break
        if m==0: A[cell(p[i+1]/1e5,p[i+2]/1e5)]+=1
        elif m in (1,2,4): B[cell(p[i+1]/1e5,p[i+2]/1e5)]+=1
    for (t0,t1,m,s,e) in acts:
        if m==0: A[cell(*s)]+=1;A[cell(*e)]+=1
        elif m in (1,2): B[cell(*s)]+=1;B[cell(*e)]+=1
core={k:n for k,n in A.items() if n>=2}
dense={k for k,n in core.items() if n>=30}
SA=set(core)|{(x+dx,y+dy) for (x,y) in dense for dx in (-1,0,1) for dy in (-1,0,1)}
SB=set(B)-SA
old={'A':set(),'B':set()}
if cov and os.path.exists(cov):
    o=json.load(open(cov));old={'A':set(map(tuple,o.get('A',[]))),'B':set(map(tuple,o.get('B',[])))}
allA=old['A']|SA;allB=(old['B']|SB)-allA
ZF,ZM=0.25,0.5
tk=lambda c,z:f'{math.floor(c[0]*C/z+1e-9)}_{math.floor(c[1]*C/z+1e-9)}'
F=collections.defaultdict(list);Mj=collections.defaultdict(list)
fk={tk(c,ZF) for c in SA};mk={tk(c,ZM) for c in SA|SB}
for c in allA:
    if tk(c,ZF) in fk: F[tk(c,ZF)].append(c)
for c in allA|allB:
    if tk(c,ZM) in mk: Mj[tk(c,ZM)].append(c)
json.dump({'C':C,'A':sorted(allA),'B':sorted(allB),'jobs':{'F':F,'M':Mj}},open(OUT,'w'))
print('celdas nuevas A',len(SA-old['A']),'B',len(SB-old['B']),'| teselas a descargar F',len(F),'M',len(Mj))
