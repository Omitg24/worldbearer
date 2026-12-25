# Prepara los documentos de la colección tlr (recorridos reconstruidos) a partir de MATCHED/.
# Cada mes: <AAAA-MM>.json con {rs, n, r} y, si no cabe en un documento, <AAAA-MM>_1.json, _2... con {r}.
# r = trozos [tA,tB,n,lat0,lng0,dlat,dlng,...] (1e-5 grados); rs = tramos [t0,t1,...] ya ajustados.
# Uso: python3 merge.py MATCHED/ SALIDA/
import json,glob,os,sys
MA,OUT=sys.argv[1:3];os.makedirs(OUT,exist_ok=True);LIM=190000;docs=0
for f in sorted(glob.glob(f'{MA}/????-??.json')):
    k=os.path.basename(f)[:7];m=json.load(open(f));R=m['r'];chunks=[[]];size=0;i=0
    while i<len(R):
        n=R[i+2];j=i+5+2*(n-1);piece=R[i:j];ps=len(json.dumps(piece,separators=(',',':')))
        if size+ps>LIM and chunks[-1]: chunks.append([]);size=0
        chunks[-1]+=piece;size+=ps;i=j
    json.dump({'rs':m['rs'],'n':len(chunks),'r':chunks[0]},open(f'{OUT}/{k}.json','w'),separators=(',',':'));docs+=1
    for c in range(1,len(chunks)):
        json.dump({'r':chunks[c]},open(f'{OUT}/{k}_{c}.json','w'),separators=(',',':'));docs+=1
print(docs,'documentos en',OUT)
