"""Países del mundo y provincias españolas, para colorear lo visitado -> public/paises.json

    python scripts/countries.py <ne_50m_admin_0_countries.geojson> <ne_10m_admin_1_states_provinces.geojson>

Datos de Natural Earth (dominio público). Cada frontera se simplifica una sola vez y la comparten los dos vecinos:
así no quedan rendijas. `id` es el país (ISO alfa-2) o, en las provincias, "ES-" y su código INE.
"""
import json
import sys
from collections import Counter
from ocean import simplify
import numpy as np

INE = dict(zip('VI AB A AL AV BA PM B BU CC CA CS CR CO C CU GI GR GU SS H HU J LE L LO LU M MA MU NA OR O P GC PO SA TF S SG SE SO T TE TO V VA BI ZA Z CE ML'.split(), range(1, 53)))
# Natural Earth junta con Francia sus territorios de ultramar, y aquí son sitios distintos: [oeste, sur, este, norte]
OVERSEAS = {'GF': (-55, 2, -51, 6), 'GP': (-62, 15.8, -60.9, 16.6), 'MQ': (-61.3, 14.3, -60.7, 15), 'RE': (55, -21.5, 56, -20.7), 'YT': (44.9, -13.1, 45.4, -12.5)}


def polygons(f):
    g = f['geometry']
    return [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']


def simple(polys, tolerance, outer=None, digits=None):
    """polys: [(id, polígono)]. Corta los contornos donde se juntan varias fronteras y simplifica cada trozo por separado.

    `outer`: otra tolerancia para lo que no linda con nadie. `digits`: decimales de las coordenadas."""
    digits = digits or (2 if tolerance > 0.02 else 3)
    near = {}
    rings = [[[tuple(np.round(p, 5)) for p in r[:-1]] for r in poly] for _, poly in polys]
    for poly in rings:
        for r in poly:
            for i, p in enumerate(r):
                near.setdefault(p, set()).update((r[i - 1], r[(i + 1) % len(r)]))
    used = Counter(frozenset((r[i - 1], p)) for poly in rings for r in poly for i, p in enumerate(r)) if outer else {}
    done, out = {}, {}

    def arc(a):
        flip = a[0] > a[-1] or (a[0] == a[-1] and a[1] > a[-2])
        k = tuple(a[::-1] if flip else a)
        if k not in done:
            alone = outer and used[frozenset(k[:2])] == 1
            done[k] = [tuple(p) for p in simplify(np.array(k), outer if alone else tolerance).tolist()]
        return done[k][::-1] if flip else done[k]

    for (id_, _), poly in zip(polys, rings):
        new = []
        for r in poly:
            nodes = [i for i, p in enumerate(r) if len(near[p]) > 2] or [r.index(min(r))]
            line = []
            for a, b in zip(nodes, nodes[1:] + [nodes[0] + len(r)]):
                line += arc([r[i % len(r)] for i in range(a, b + 1)])[:-1]
            line = [list(map(lambda v: round(v, digits), p)) for p in line]
            if len(line) > 2:
                new.append(line + [line[0]])
            elif not new:
                break  # una isla que se queda en nada
        if new:
            out.setdefault(id_, []).append(new)
    return out


if __name__ == '__main__':
    countries, provinces = (json.load(open(p, encoding='utf8'))['features'] for p in sys.argv[1:3])
    C = []
    for f in countries:
        cc = f['properties']['ISO_A2_EH']
        if cc == '-99':
            continue  # territorios en disputa sin código: no hay viaje que los pueda señalar
        for poly in polygons(f):
            x, y = poly[0][0]
            C.append((next((k for k, (w, s, e, n) in OVERSEAS.items() if cc == 'FR' and w <= x <= e and s <= y <= n), cc), poly))
    P = [(f'ES-{INE[f["properties"]["iso_3166_2"][3:]]:02}', poly) for f in provinces if f['properties']['iso_a2'] == 'ES' for poly in polygons(f)]
    out = [(k, v, 0) for k, v in simple(C, 0.04).items()] + [(k, v, 1) for k, v in simple(P, 0.012).items()]
    json.dump({'type': 'FeatureCollection', 'features': [
        {'type': 'Feature', 'properties': {'id': k, 'prov': p}, 'geometry': {'type': 'MultiPolygon', 'coordinates': v}} for k, v, p in out]},
        open('public/paises.json', 'w'), separators=(',', ':'))
    print(len(out), 'zonas')
