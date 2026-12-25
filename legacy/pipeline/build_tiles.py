# Convierte lo descargado de OpenStreetMap en teselas ligeras para el atlas.
# F: teselas de 0,1° con todas las calles; M: teselas de 0,5° solo con vías principales.
import json, glob, math, os, sys
from shapely.geometry import LineString
# Uso: python3 build_tiles.py RAW/ SALIDA/ [CELLS.json] [index_actual.json]
#  con CELLS.json solo se escriben las teselas de sus trabajos y se fusionan index.json y cells.json con lo que ya había
RAW=sys.argv[1];OUT=sys.argv[2]
JOBS=json.load(open(sys.argv[3])) if len(sys.argv)>3 else None
OLDIDX=json.load(open(sys.argv[4])) if len(sys.argv)>4 and os.path.exists(sys.argv[4]) else {}
CLS={'motorway':0,'trunk':0,'motorway_link':0,'trunk_link':0,'primary':1,'secondary':1,'primary_link':1,'secondary_link':1,
     'tertiary':2,'tertiary_link':2,'unclassified':2,'road':2,'residential':3,'living_street':3,
     'pedestrian':4,'footway':4,'path':4,'steps':4,'cycleway':4,'bridleway':4,'service':5,'track':5}
RCLS={'rail':6,'narrow_gauge':6,'subway':7,'light_rail':7,'tram':7}
def cls_of(t):
    h=t.get('h') or '';r=t.get('r') or ''
    if h in CLS: return CLS[h]
    if r in RCLS: return RCLS[r]
    return None
LOD={'F':(0.25,1.5e-5,set(range(8))),'M':(0.5,8e-5,{0,1,2,6})}
def main():
    seen=set();lines=[]
    for fn in sorted(glob.glob(RAW+'/*.json')):
        for e in json.load(open(fn))['elements']:
            if e['id'] in seen: continue
            seen.add(e['id']);g=e.get('geometry') or {}
            if g.get('type')!='LineString' or len(g['coordinates'])<2: continue
            c=cls_of(e.get('tags',{}))
            if c is None: continue
            lines.append((c,g['coordinates']))
    print('ways',len(lines))
    os.makedirs(OUT,exist_ok=True);index={}
    for lod,(sz,tol,keep) in LOD.items():
        tiles={}
        for c,co in lines:
            if c not in keep: continue
            ls=LineString(co).simplify(tol,preserve_topology=False);pts=list(ls.coords)
            # trozos que no pasan de una tesela, asignados a la tesela de su primer punto
            cur=[pts[0]];key=(math.floor(pts[0][0]/sz),math.floor(pts[0][1]/sz))
            for p in pts[1:]:
                cur.append(p)
                k2=(math.floor(p[0]/sz),math.floor(p[1]/sz))
                if k2!=key and len(cur)>1:
                    tiles.setdefault(key,[]).append((c,cur));cur=[p];key=k2
            if len(cur)>1: tiles.setdefault(key,[]).append((c,cur))
        keys=[];want=set(JOBS['jobs'][lod]) if JOBS else None
        for (ix,iy),L in tiles.items():
            if want is not None and f'{ix}_{iy}' not in want: continue
            x0=ix*sz;y0=iy*sz;k=[];g=[]
            for c,pts in sorted(L,key=lambda q:q[0]):
                X=[round((p[0]-x0)*1e5) for p in pts];Y=[round((p[1]-y0)*1e5) for p in pts]
                arr=[X[0],Y[0]]
                for i in range(1,len(X)):
                    dx=X[i]-X[i-1];dy=Y[i]-Y[i-1]
                    if dx or dy: arr+= [dx,dy]
                if len(arr)<4: continue
                k.append(c);g.append(arr)
            if not k: continue
            name=f'{lod}{ix}_{iy}'
            json.dump({'o':[round(x0,6),round(y0,6)],'z':sz,'k':k,'g':g},open(f'{OUT}/{name}.json','w'),separators=(',',':'))
            keys.append(f'{ix}_{iy}')
        index[lod]=sorted(set(keys)|set(OLDIDX.get(lod,[])))
        tot=sum(os.path.getsize(f'{OUT}/{lod}{k}.json') for k in keys)
        print(lod,'teselas escritas',len(keys),'MB %.1f'%(tot/1e6))
    index['zf']=LOD['F'][0];index['zm']=LOD['M'][0]
    json.dump(index,open(f'{OUT}/index.json','w'),separators=(',',':'))
    if JOBS: json.dump({'A':JOBS['A'],'B':JOBS['B']},open(f'{OUT}/cells.json','w'),separators=(',',':'))
main()
