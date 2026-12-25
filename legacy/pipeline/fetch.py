# Descarga de OpenStreetMap (Overpass) las calles de cada tesela a actualizar. Cachea por tesela.
# Uso: python3 fetch.py CELLS.json RAW/
import json,sys,os,time,urllib.request,urllib.parse,concurrent.futures as cf
EP=['https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter']
FULL='^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road|pedestrian|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|service|track|footway|path|steps|cycleway|bridleway)$'
MAJOR='^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$'
D=json.load(open(sys.argv[1]));RAW=sys.argv[2];C=D['C'];os.makedirs(RAW,exist_ok=True)
def q(cells,full):
    bb=[f'({y*C:.4f},{x*C:.4f},{(y+1)*C:.4f},{(x+1)*C:.4f})' for (x,y) in cells]
    if full: parts=''.join(f'way[highway~"{FULL}"][footway!~"^(sidewalk|crossing)$"][service!~"^(parking_aisle|driveway|drive-through)$"][access!~"^(private|no)$"]{b};way[railway~"^(rail|subway|light_rail|tram|narrow_gauge)$"]{b};' for b in bb)
    else: parts=''.join(f'way[highway~"{MAJOR}"]{b};' for b in bb)
    return f'[out:json][timeout:240][maxsize:536870912];({parts});convert w ::id=id(),::geom=geom(),h=t["highway"],r=t["railway"],o=t["oneway"],j=t["junction"],n=t["name"];out geom qt;'
def get(key,cells,full):
    fn=f'{RAW}/{key}.json'
    if os.path.exists(fn): return key,'cached'
    # las teselas grandes se piden en trozos de 25 celdas
    parts=[cells[i:i+25] for i in range(0,len(cells),25)];els=[]
    for part in parts:
        body=urllib.parse.urlencode({'data':q(part,full)}).encode();ok=False
        for att in range(8):
            try:
                r=urllib.request.urlopen(urllib.request.Request(EP[att%len(EP)],data=body,headers={'User-Agent':'atlas-personal/1.0'}),timeout=300)
                j=json.loads(r.read());els+=j['elements'];ok=True;break
            except Exception as e: time.sleep(8+8*att)
        if not ok: return key,'FAIL'
    json.dump({'elements':els},open(fn+'.tmp','w'),separators=(',',':'));os.replace(fn+'.tmp',fn);return key,'ok'
jobs=[('F'+k,[tuple(c) for c in v],True) for k,v in D['jobs']['F'].items()]+[('M'+k,[tuple(c) for c in v],False) for k,v in D['jobs']['M'].items()]
fails=[]
with cf.ThreadPoolExecutor(3) as ex:
    for k,st in ex.map(lambda j:get(*j),jobs):
        print(k,st,flush=True)
        if st=='FAIL': fails.append(k)
print('hecho;',len(jobs)-len(fails),'de',len(jobs),'teselas','| FALLAN: '+','.join(fails) if fails else '')
