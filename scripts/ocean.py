"""El mar de base, para los huecos del mapa mientras llegan las teselas -> public/ocean.json

    python scripts/ocean.py <ne_50m_ocean.geojson>

Datos de Natural Earth (dominio público), con la costa simplificada a unos 3 km (Douglas-Peucker).
"""
import json
import sys
import numpy as np

TOLERANCE = 0.03  # grados


def simplify(p, tolerance=TOLERANCE):
    keep = np.zeros(len(p), bool)
    keep[[0, -1]] = True
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d, q = p[b] - p[a], p[a + 1:b] - p[a]
        n = np.hypot(*d)
        far = np.hypot(q[:, 0], q[:, 1]) if n == 0 else np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / n
        i = int(far.argmax())
        if far[i] > tolerance:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


if __name__ == '__main__':
    out = []
    for f in json.load(open(sys.argv[1], encoding='utf8'))['features']:
        g = f['geometry']
        for poly in [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']:
            r = [np.round(simplify(np.array(p)), 2).tolist() for p in poly]
            for p in r:  # más al sur ya no hay teselas que lo tapen y el polo saldría a medias
                for v in p:
                    v[1] = max(v[1], -84.5)
            if len(r[0]) > 3:
                out.append([r[0]] + [p for p in r[1:] if len(p) > 3])
    json.dump({'type': 'Feature', 'properties': {}, 'geometry': {'type': 'MultiPolygon', 'coordinates': out}},
              open('public/ocean.json', 'w'), separators=(',', ':'))
