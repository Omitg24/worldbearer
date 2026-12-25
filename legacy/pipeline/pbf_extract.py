# Uso: python3 pbf_extract.py region.osm.pbf CELLS.json RAW/region.json  (para zonas muy grandes: extractos de download.openstreetmap.fr)
# Saca de un extracto .osm.pbf las calles que caen en las celdas con recorridos (mismo formato que fetch.py).
import osmium, json, sys, math, time
PBF=sys.argv[1];CELLS=sys.argv[2];OUT=sys.argv[3]
C=0.02
D=json.load(open(CELLS));A=set(map(tuple,D['A']));B=set(map(tuple,D['B']))
FULL={'motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','road','pedestrian','motorway_link','trunk_link','primary_link','secondary_link','tertiary_link','service','track','footway','path','steps','cycleway','bridleway'}
MAJOR={'motorway','trunk','primary','secondary','tertiary','motorway_link','trunk_link','primary_link','secondary_link','tertiary_link'}
RAIL={'rail','subway','light_rail','tram','narrow_gauge'}
out=[];t0=time.time()
class H(osmium.SimpleHandler):
    def way(self,w):
        t=w.tags;h=t.get('highway','');r=t.get('railway','')
        full=(h in FULL and t.get('footway','') not in('sidewalk','crossing') and t.get('service','') not in('parking_aisle','driveway','drive-through') and t.get('access','') not in('private','no')) or r in RAIL
        major=h in MAJOR
        if not(full or major): return
        try: co=[(n.lon,n.lat) for n in w.nodes]
        except Exception: return
        keep=False
        for lo,la in co:
            c=(math.floor(lo/C),math.floor(la/C))
            if (full and c in A) or (major and (c in B or c in A)): keep=True;break
        if not keep: return
        out.append({'type':'w','id':w.id,'geometry':{'type':'LineString','coordinates':[[round(lo,7),round(la,7)] for lo,la in co]},
                    'tags':{'h':h,'r':r,'o':t.get('oneway',''),'j':t.get('junction',''),'n':t.get('name','')}})
H().apply_file(PBF,locations=True,idx='sparse_file_array,'+OUT+'.nodes')
json.dump({'elements':out},open(OUT,'w'),separators=(',',':'))
print('ways',len(out),'%.0fs'%(time.time()-t0))
