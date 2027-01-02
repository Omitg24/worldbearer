"""Las fronteras con detalle, para colorear de cerca lo visitado -> public/fronteras/<país>.json

    python scripts/borders.py <countries-maritime-100m.geo.json> <countries.json> <provincias.json>

Son las de OpenStreetMap, como el mapa: con otras, el color se sale de la línea. Llegan hasta las aguas territoriales,
y es el agua del mapa, que va encima, la que recorta la costa. Un archivo por país: solo se cargan los visitados.
 - países: https://github.com/simonepri/geo-maps (v0.6.0)
 - códigos de país de tres letras a dos: https://github.com/mledoze/countries
 - provincias: las 52 relaciones con `ine:provincia`, de https://nominatim.openstreetmap.org/lookup con
   `format=geojson&polygon_geojson=1&extratags=1` (admite 50 por petición). Estas acaban en la costa
"""
import json
import os
import sys
from countries import polygons, simple

OUT = 'public/fronteras'


def size(ring):
    return max(max(v) - min(v) for v in zip(*ring))


if __name__ == '__main__':
    maritime, codes, provinces = (json.load(open(p, encoding='utf8')) for p in sys.argv[1:4])
    two = {c['cca3']: c['cca2'] for c in codes} | {'XKX': 'XK'}
    C = [(two[f['properties']['A3']], poly) for f in maritime['features'] for poly in polygons(f)]
    P = [(f'ES-{f["properties"]["extratags"]["ine:provincia"]}', poly) for f in provinces['features'] for poly in polygons(f) if size(poly[0]) > 0.02]  # los islotes ya los colorea el país
    zones = {k: [(k, v, 0)] for k, v in simple(C, 0.001, outer=0.02, digits=4).items()}
    zones['ES'] += [(k, v, 1) for k, v in sorted(simple(P, 0.001, digits=4).items())]
    os.makedirs(OUT, exist_ok=True)
    for cc, L in zones.items():
        json.dump({'type': 'FeatureCollection', 'features': [
            {'type': 'Feature', 'properties': {'id': k, 'prov': p}, 'geometry': {'type': 'MultiPolygon', 'coordinates': v}} for k, v, p in L]},
            open(f'{OUT}/{cc}.json', 'w', newline='\n'), separators=(',', ':'))
    print(len(zones), 'países y', len(zones['ES']) - 1, 'provincias')
