"""Nombres en español de las ciudades del mundo -> última columna de public/ciudades.tsv

    python scripts/names.py <ne_10m_populated_places.geojson>

GeoNames trae el nombre internacional ("Florence") y los demás sin decir de qué idioma son. Natural Earth (dominio
público) sí dice cuál es el español. Las de España se quedan como están: ya vienen con su nombre.
"""
import json
import sys
import unicodedata

PATH = 'public/ciudades.tsv'
norm = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower().strip()
rows = [l.split('\t')[:6] for l in open(PATH, encoding='utf8').read().split('\n') if l]
grid = {}
for i, r in enumerate(rows):
    grid.setdefault((round(float(r[2])), round(float(r[3]))), []).append(i)

n = 0
for f in json.load(open(sys.argv[1], encoding='utf8'))['features']:
    p, (x, y) = f['properties'], f['geometry']['coordinates'][:2]
    es = (p.get('NAME_ES') or '').strip()
    if not es or any(c in es for c in '(,\t'):
        continue
    names = {norm(p[k]) for k in ('NAME', 'NAMEASCII', 'NAME_EN') if p.get(k)}
    near = sorted(i for a in (-1, 0, 1) for b in (-1, 0, 1) for i in grid.get((round(y) + a, round(x) + b), []))
    for i in near:  # de más a menos habitantes
        r = rows[i]
        if abs(float(r[2]) - y) < 0.3 and abs(float(r[3]) - x) < 0.4 and r[1] != 'ES' and len(r) == 6 and (norm(r[0]) in names or names & {norm(a) for a in r[5].split(',')}):
            if es != r[0]:
                r.append(es)
                n += 1
            break
open(PATH, 'w', encoding='utf8', newline='\n').write('\n'.join('\t'.join(r) for r in rows) + '\n')
print(n, 'nombres')
