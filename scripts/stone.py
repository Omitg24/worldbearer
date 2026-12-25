"""El mundo tallado en piedra del tema Titán -> public/stone/{z}/{x}/{y}.webp

    python scripts/stone.py <carpeta con ne_50m_land.shp y ne_50m_lakes.shp> <SR_50M.tif>

Datos de Natural Earth (dominio público). Los continentes sobresalen del mar, con las montañas del relieve sombreado.
La luz va incluida, desde arriba a la izquierda como la de la figura (LIGHT en statue.ts): el globo gira sobre su eje,
así que esa dirección siempre es la buena. La piedra tiene las mismas manchas y vetas que la figura.
"""
import struct
import sys
import numpy as np
from PIL import Image, ImageDraw
from earth import N, mercator, tiles

Image.MAX_IMAGE_PIXELS = None


def rings(path):
    b = open(path, 'rb').read()
    o = 100
    while o < len(b):
        size = struct.unpack('>i', b[o + 4:o + 8])[0] * 2
        r = b[o + 8:o + 8 + size]
        o += 8 + size
        if struct.unpack('<i', r[:4])[0] not in (5, 15):
            continue
        parts, points = struct.unpack('<ii', r[36:44])
        cut = [*struct.unpack(f'<{parts}i', r[44:44 + 4 * parts]), points]
        p = np.frombuffer(r, '<f8', points * 2, 44 + 4 * parts).reshape(-1, 2)
        for a, c in zip(cut, cut[1:]):
            yield p[a:c]


def paint(d, path, inside):
    # en un shapefile, los contornos van en el sentido del reloj y los huecos al revés
    for p in rings(path):
        x, y = p[:, 0], p[:, 1]
        area = np.sum(x[:-1] * y[1:] - x[1:] * y[:-1])
        lat = np.radians(np.clip(y, -85.06, 85.06))
        q = np.stack([(x + 180) / 360, 0.5 - np.arcsinh(np.tan(lat)) / (2 * np.pi)], 1) * 2 * N
        d.polygon([tuple(v) for v in q], fill=inside if area < 0 else 255 - inside)


def blur(a, r):
    """Tres medias móviles seguidas, casi un desenfoque gaussiano. A lo ancho el mundo da la vuelta."""
    n = 2 * r + 1
    for _ in range(3):
        for axis, mode in ((0, 'edge'), (1, 'wrap')):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(a, pad, mode=mode), axis=axis, dtype=np.float64)
            a = ((c[n:] - c[:-n]) if axis == 0 else (c[:, n:] - c[:, :-n])).astype(np.float32) / n
    return a


def noise(p):
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    total = 0
    for k in range(8):
        c = [k & 1, k >> 1 & 1, k >> 2 & 1]
        h = (i[..., 0] + c[0]) * 374761393 + (i[..., 1] + c[1]) * 668265263 + (i[..., 2] + c[2]) * 2147483647
        h = (h ^ h >> 13) * 1274126177
        w = 1
        for a in range(3):
            w = w * (f[..., a] if c[a] else 1 - f[..., a])
        total = total + ((h ^ h >> 16) & 0xffff) / 65535 * w
    return total


def fbm(p, octaves=5):
    return sum(noise(p * 2.03 ** o + 7.1 * o) * 0.5 ** (o + 1) for o in range(octaves))


def big(a):
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((N, N), Image.BICUBIC))


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: np.array(a, np.float32) * (1 - t[..., None]) + np.array(b, np.float32) * t[..., None]

img = Image.new('L', (2 * N, 2 * N), 0)
draw = ImageDraw.Draw(img)
paint(draw, sys.argv[1] + '/ne_50m_land.shp', 255)
paint(draw, sys.argv[1] + '/ne_50m_lakes.shp', 0)
land = np.asarray(img.resize((N, N), Image.LANCZOS), np.float32) / 255

sr = Image.open(sys.argv[2]).convert('L').resize((N, 2700), Image.LANCZOS)
relief = mercator(np.asarray(sr, np.float32)[..., None])[..., 0] / 255
flat = float(np.median(relief[land > 0.9]))
relief = (relief - flat) * step(0.5, 1, land)

# canto tallado: una cara mira a la luz y la otra no
h = blur(land, 2)
bevel = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.75 + (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.66
sea_shade = (blur(land, 9) - land).clip(0) * (1 - land)  # el mar se oscurece al pie de la costa

M = 1024  # las manchas son suaves: basta con menos detalle
lon = (np.arange(M) + 0.5) / M * 2 * np.pi
lat = np.arctan(np.sinh(np.pi * (1 - 2 * (np.arange(M) + 0.5) / M)))[:, None]
p = np.stack(np.broadcast_arrays(np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)), -1)
broad = fbm(p * 2.3 + 20)
veins = big(fbm(p * [5, 2.6, 5] + broad[..., None] * 3 + 20))
broad = big(broad)
rng = np.random.default_rng(7)
grain = blur(rng.random((N, N)), 1)
grain = (grain - grain.mean()) / grain.std() * 0.018 + (big(rng.random((M, M))) - 0.5) * 0.05

stone = mix((.78, .70, .58), (.62, .52, .39), step(.38, .68, broad))
stone = stone * (1 - step(.52, .72, veins)[..., None] * .4) + np.array((.47, .36, .26), np.float32) * step(.52, .72, veins)[..., None] * .4
c = stone * (0.66 + 0.34 * land)[..., None] * (1 - 0.9 * sea_shade)[..., None]
c = c * mix((1, .92, .82), (1, 1, 1), land)
c = c * np.array((1.1, .98, .82), np.float32)  # la luz cálida que recibe la figura
c = c * (1 + 1.5 * relief + 1.7 * bevel + grain * (1.5 - land * 0.5))[..., None]
tiles(Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)), 'stone')
