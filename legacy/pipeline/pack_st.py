# Empaqueta las teselas de calles (salida de build_tiles.py) como documentos de la base de datos
# privada del usuario: data/users/<uid>/lists/st/<clave>[_i], más st/index y st/cells.
# Formato de cada documento: {"o":[lng,lat],"z":tam,"n":trozos,"g":base64} (los trozos _i solo llevan "g").
# "g" es un flujo de varints: por vía -> clase, nº de puntos, x0, y0 y luego deltas (zigzag, unidades 1e-5°).
# Uso: python3 pack_st.py TESELAS SALIDA UID [solo_estas_claves.txt]
import json, os, sys, base64, glob

SRC, OUT, UID = sys.argv[1], sys.argv[2], sys.argv[3]
ONLY = set(open(sys.argv[4]).read().split()) if len(sys.argv) > 4 else None
MAXB = 175_000          # bytes por trozo antes de base64 (~233 KB de texto, por debajo de los 256 KiB por documento)
CALL = 940 * 1024       # bytes por llamada a db_write_files (límite 960 KiB)
os.makedirs(OUT, exist_ok=True)

def vint(v, out):
    while v >= 0x80:
        out.append((v & 0x7f) | 0x80); v >>= 7
    out.append(v)

def zz(v):
    return v << 1 if v >= 0 else ((-v) << 1) - 1

docs = []  # (nombre, ruta_fichero, bytes)
def put(name, obj):
    p = os.path.join(OUT, name + '.json')
    s = json.dumps(obj, separators=(',', ':'))
    with open(p, 'w') as f: f.write(s)
    docs.append((name, p, len(s)))

for fp in sorted(glob.glob(os.path.join(SRC, '[FM]*.json'))):
    key = os.path.basename(fp)[:-5]
    if ONLY is not None and key not in ONLY: continue
    d = json.load(open(fp))
    chunks, cur = [], bytearray()
    for c, g in zip(d['k'], d['g']):
        w = bytearray(); vint(c, w); vint(len(g) // 2, w)
        for v in g: vint(zz(v), w)
        if cur and len(cur) + len(w) > MAXB:
            chunks.append(cur); cur = bytearray()
        cur += w
    chunks.append(cur)
    b64 = [base64.b64encode(bytes(x)).decode() for x in chunks]
    put(key, {'o': d['o'], 'z': d['z'], 'n': len(b64), 'g': b64[0]})
    for i in range(1, len(b64)): put(f'{key}_{i}', {'g': b64[i]})

for extra in ('index', 'cells'):
    p = os.path.join(SRC, extra + '.json')
    if os.path.exists(p): put(extra, json.load(open(p)))

# lotes para db_write_files: ≤50 documentos y ≤~940 KiB por llamada; index y cells van en el último
docs.sort(key=lambda t: t[0] in ('index', 'cells'))
batches, cur, size = [], [], 0
for name, p, n in docs:
    if cur and (len(cur) >= 50 or size + n > CALL):
        batches.append(cur); cur, size = [], 0
    cur.append({'op': 'set', 'path': f'data/users/{UID}/lists/st/{name}', 'file_path': os.path.abspath(p)}); size += n
if cur: batches.append(cur)
for i, b in enumerate(batches):
    json.dump(b, open(os.path.join(OUT, f'_batch{i}.json'), 'w'))
tot = sum(n for _, _, n in docs)
print(f'{len(docs)} documentos, {tot/1e6:.1f} MB, {len(batches)} lotes; mayor {max(n for *_, n in docs)/1024:.0f} KiB')
