# Cronología.json (export de Google Maps del móvil) -> un documento compacto por mes + index.json
# Uso: python3 compact.py Cronología.json SALIDA/
import json,datetime as dt,collections,os,sys
src,out=sys.argv[1],sys.argv[2]
d=json.load(open(src))
def ll(s): a,b=s.replace('°','').split(','); return round(float(a)*1e5),round(float(b)*1e5)
def em(iso): return int(dt.datetime.fromisoformat(iso).timestamp()//60)
SEM={'UNKNOWN':0,'INFERRED_HOME':1,'HOME':1,'INFERRED_WORK':2,'WORK':2,'SEARCHED_ADDRESS':3,'ALIASED_LOCATION':4}
ACT=['UNKNOWN_ACTIVITY_TYPE','WALKING','IN_PASSENGER_VEHICLE','IN_BUS','IN_VEHICLE','IN_TRAIN','IN_SUBWAY','CYCLING','FLYING','IN_TRAM','IN_FERRY','MOTORCYCLING','SAILING','RUNNING','IN_CABLECAR']
M=collections.defaultdict(lambda:{'p':[],'v':[],'pid':[],'a':[]})
for s in d.get('semanticSegments',[]):
    k=s['startTime'][:7]
    if 'visit' in s:
        tc=s['visit']['topCandidate'];la,ln=ll(tc['placeLocation']['latLng'])
        M[k]['v']+=[em(s['startTime']),em(s['endTime']),la,ln,SEM.get(tc.get('semanticType'),0)];M[k]['pid'].append(tc.get('placeId',''))
    elif 'activity' in s:
        a=s['activity'];t=a.get('topCandidate',{}).get('type','UNKNOWN_ACTIVITY_TYPE')
        if 'start' not in a or 'end' not in a: continue
        la0,ln0=ll(a['start']['latLng']);la1,ln1=ll(a['end']['latLng'])
        M[k]['a']+=[em(s['startTime']),em(s['endTime']),la0,ln0,la1,ln1,ACT.index(t) if t in ACT else 0,round(a.get('distanceMeters',0))]
    elif 'timelinePath' in s:
        for q in s['timelinePath']:
            la,ln=ll(q['point']);M[q['time'][:7]]['p']+=[em(q['time']),la,ln]
os.makedirs(out,exist_ok=True);idx={}
for k,v in sorted(M.items()):
    json.dump({'m':k,'v':v['v'],'pid':v['pid'],'a':v['a'],'p':v['p']},open(f'{out}/{k}.json','w'),separators=(',',':'))
    idx[k]=[len(v['v'])//5,len(v['a'])//8,len(v['p'])//3]
json.dump({'acts':ACT,'months':idx,'from':'Google Maps Timeline (export del móvil)','imported':dt.date.today().isoformat()},open(f'{out}/index.json','w'),separators=(',',':'))
print(len(M),'meses:',min(M) if M else '-','a',max(M) if M else '-')
