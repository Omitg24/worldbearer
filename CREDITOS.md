# Créditos

Worldbearer es MIT, pero estos materiales tienen su propia licencia:

| Qué | De quién | Licencia |
|---|---|---|
| `src/assets/props/atlas`: Atlas (tema Titán) | [Atlas holding the Earth](https://sketchfab.com/3d-models/atlas-holding-the-earth-32002a1de62b4b3face6dd55043b6cf6), de Wabbaboy. Sin la esfera, con la malla redondeada y otra iluminación | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/icon/` y `src-tauri/icons/`: icono | La misma figura de Wabbaboy, simplificada, con otra iluminación y un globo propio | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/assets/props/ship`, `candelabra`, `candles` y `compass` (barco, candelabros y brújula) | [Poly Haven](https://polyhaven.com/): [Dutch Ship Large 01](https://polyhaven.com/a/dutch_ship_large_01), [Brass Candleholders](https://polyhaven.com/a/brass_candleholders) y [Seadogs Compass](https://polyhaven.com/a/seadogs_compass). Simplificados con `scripts/props.mjs` | [CC0](https://polyhaven.com/license): también uso comercial, sin obligación de citar |
| `src/assets/props/stand`: Soporte del globo (tema Navegante) | [Antique Globe](https://sketchfab.com/3d-models/antique-globe-78b47132c6be42bcb664545a69b380d9), de Matthew Collings. Sin el globo; solo el soporte | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/assets/props/anvil`: Yunque (Forja) | [Asset02 Medieval Anvil](https://sketchfab.com/3d-models/asset02-medieval-anvil-f6123f83e46345ccac727e35d91392ee), de Margot D.. Texturas reducidas | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/assets/props/hammer`: Martillo (Forja) | [Old blacksmith hammers](https://sketchfab.com/3d-models/old-blacksmith-hammers-8d2655738b2641d7b138b10d067ed7a7), de CgRam. Solo uno de los dos | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/assets/props/torii`: Torii (Ukiyo-e) | [Japanese Torii gate Game Asset](https://sketchfab.com/3d-models/japanese-torii-gate-game-asset-e12d2fa1b2b94928b8b87cb7787e2462), de Bazylonator. Dibujado en tintas planas | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/assets/props/worm`: Gusano (Dunas) | [Dune Sandworm](https://sketchfab.com/3d-models/dune-sandworm-8d4fe90ed22f4e4293b8cdfeb4968c0f), de Wavebe. Sin la duna ni la figura, del revés y simplificado | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/assets/props/flyer`: Ornitóptero (Dunas) | [Denis Villeneuve DUNE ornithopter + UV + rigged](https://sketchfab.com/3d-models/denis-villeneuve-dune-ornithopter-uv-rigged-2167c358e08143aa83f44c626e54c881), de razzie_mbessai. Con materiales nuevos | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/earth/` (la Tierra, tema Espacio) | NASA Earth Observatory, [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/), agosto de 2004 | Dominio público |
| `public/stone/` (el mundo de piedra, tema Titán) | [Natural Earth](https://www.naturalearthdata.com/): tierra, lagos y relieve sombreado 1:50m | Dominio público |
| `public/ocean.json` (el mar de base, bajo las teselas que aún no han llegado) | [Natural Earth](https://www.naturalearthdata.com/): océano 1:50m, simplificado con `scripts/ocean.py` | Dominio público |
| `public/paises.json` (países y provincias españolas) | [Natural Earth](https://www.naturalearthdata.com/): países 1:50m y provincias 1:10m, simplificados con `scripts/countries.py` | Dominio público |
| Nombres en español de `public/ciudades.tsv` | [Natural Earth](https://www.naturalearthdata.com/): lugares poblados 1:10m (`scripts/names.py`) | Dominio público |
| `public/ciudades.tsv` (buscador de lugares) | [GeoNames](https://www.geonames.org/), `cities5000`, reducido a nombre, país, coordenadas, provincia y otros nombres | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Mapa | [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/) y [colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL |
| Agujero negro (`src/map/hole.ts`) | Hecho para Worldbearer | MIT |
| Letras Cinzel y Exo 2 | Vía [Fontsource](https://fontsource.org/) | SIL OFL 1.1 |

## Sobre el Atlas

Hasta diciembre de 2026 la figura era un escaneo del *Atlas Farnesio* de [Scan the World](https://www.myminifactory.com/object/3d-print-the-farnese-atlas-85989), que figura como CC BY-NC-SA: sin uso comercial, y dudoso con donaciones. Se cambió por la de Wabbaboy, CC BY, para que cualquiera pueda usar, clonar y redistribuir la app, también con donaciones, sin más que citar al autor. Ninguna versión del repo lleva el escaneo.

## Sobre los modelos CC BY

- Se pueden usar, también en una app de pago o con donaciones, **a condición de nombrar al autor**, enlazar la licencia y decir qué se ha cambiado. Por eso salen también dentro de la app, al final del panel Tema (`src/ui/credits.ts`). Al añadir o quitar un modelo, cambia los dos sitios.
- El autor de un modelo solo puede dar permiso sobre lo suyo. El gusano y el ornitóptero de Dunas están hechos por aficionados a partir de una película, y el diseño original es de sus dueños: para un proyecto personal no suele dar problemas, pero **antes de vender la app o pedir dinero con ella, cámbialos o pide permiso**.
- Los de Sketchfab se bajaron de la copia pública de [Objaverse](https://huggingface.co/datasets/allenai/objaverse); la licencia se comprobó en la página de cada uno en diciembre de 2026.
