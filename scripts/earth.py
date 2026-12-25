"""Tierra de satélite del tema Espacio: imagen de la NASA (Blue Marble, 5400x2700) -> public/earth/{z}/{x}/{y}.webp

    python scripts/earth.py world.topo.bathy.200408.3x5400x2700.jpg

Pasa de la proyección de la foto (latitud lineal) a Mercator, la de las teselas del mapa. Zoom 0 a 3, de 512 px.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

N = 4096
OUT = Path(__file__).parent.parent / 'public'


def mercator(src):
    """De latitud lineal a Mercator, N x N. `src`: (alto, N, canales)"""
    y = (np.arange(N) + 0.5) / N
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * y))))
    row = np.clip((90 - lat) / 180 * src.shape[0] - 0.5, 0, src.shape[0] - 1)
    a = row.astype(int)
    b = np.minimum(a + 1, src.shape[0] - 1)
    f = (row - a)[:, None, None]
    return src[a] * (1 - f) + src[b] * f


def tiles(world, name, quality=82):
    total = 0
    for z in range(4):
        n = 2 ** z
        level = world.resize((512 * n, 512 * n), Image.LANCZOS)
        for x in range(n):
            folder = OUT / name / str(z) / str(x)
            folder.mkdir(parents=True, exist_ok=True)
            for v in range(n):
                p = folder / f'{v}.webp'
                level.crop((x * 512, v * 512, x * 512 + 512, v * 512 + 512)).save(p, quality=quality, method=6)
                total += p.stat().st_size
    print(f'{name}: {total / 1e6:.1f} MB')


if __name__ == '__main__':
    img = Image.open(sys.argv[1]).convert('RGB').resize((N, 2700), Image.LANCZOS)
    tiles(Image.fromarray((mercator(np.asarray(img, dtype=np.float32)) + 0.5).astype(np.uint8)), 'earth')
