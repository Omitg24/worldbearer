# El prototipo (`legacy/`)

`legacy/artifact/index.html` es el atlas original: un único HTML que corría como artifact de Claude (con su base de datos y su identidad de usuario, `window.claude`). **No funciona fuera de ese entorno** tal cual; está aquí como referencia para portar funciones. Los datos que usaba (países, provincias, ciudades, municipios, costa, teselas de detalle) no están en el repo: venían de Natural Earth (dominio público), GeoNames (CC BY 4.0) y fuentes oficiales españolas.

`legacy/pipeline/` son los scripts de Python que preparaban datos fuera del artifact (porque el artifact no podía pedir nada a internet):

| script | qué hace |
|---|---|
| `compact.py` | cronología de Google → documentos mensuales compactos (`docs/DATOS.md`) |
| `cells.py` | celdas de 0,02° con recorridos (zonas vividas + corredores) |
| `fetch.py` | descarga de calles por celdas desde Overpass, con caché |
| `pbf_extract.py` | alternativa: sacar las vías de un extracto `.osm.pbf` (para un país entero) |
| `build_tiles.py` | teselas de calles propias (ya no hacen falta: OpenFreeMap) |
| `pack_st.py` | empaquetado de esas teselas (ya no hace falta) |
| `match.py` | **reconstrucción de recorridos sobre las calles**: el algoritmo a portar |
| `merge.py` | junta los recorridos reconstruidos por mes |

## Mapa del archivo (`legacy/artifact/index.html`)

Las líneas son aproximadas; busca por el nombre de la función.

| sección | funciones clave |
|---|---|
| carga de datos y geometría | `getText`, `prep`, `inRing`, `inFeat` |
| agregación e intensidad | `stat`, `score`, `aggregate`, `heat` (color de países y provincias según visitas) |
| globo (globe.gl / three.js) | `initGlobe`, `zoomed`, `renderGlobe`, `drawFloor`, `placePed` (pedestal), `setDim` |
| textura del globo | `drawBase`, `drawVisited`, `paintTex`, `refreshTex`, `baseTexture` |
| caché de la capa de mapa | `ovlFrame`, `lcMapG`, `lcBlit`… (la optimización que ya no hace falta con MapLibre) |
| mapa vectorial de detalle | `needDetail`, `drawVec`, `visitedVec`, `labels`, `drawStreets`, `muniAt` |
| mapamundi plano y animación globo ↔ plano | `paintFlat`, `flyFlat`, `zoomFlatAt`, `runMorph`, `setView` |
| selección y panel lateral | `select`, `renderSide`, `tripList`, `entryRows`, `tlTrip` |
| cabecera, ajustes | `renderHud`, `applyPrefs`, `savePrefs` |
| guardado | `put`, `remove` |
| formulario de viajes y buscador | `openForm`, `search`, `scoreName`, `choose`, `save`, `homeMode` |
| cronología | `tlInit`, `tlShow`, `mkSeg`, `tlCam`, `tlLoop`, `tlPlay`, `tlUI`, `tlDraw`, `drawFlight`, `traceSeg`, `renderProps` |

## Cosas del prototipo que conviene conservar
- Colores cálidos para la cronología sobre el holograma (si no, no se ve nada).
- La reproducción que comprime el tiempo quieto (`tlWarp`) y la cámara que aleja rápido y acerca despacio.
- El panel lateral que desplaza el mapa (no lo tapa) y deja el globo centrado en el hueco libre.
- Las casas ("dónde he vivido") como periodos, no como viajes.
- "Ver cronología" desde cada viaje, con las fechas exactas si el viaje salió de la cronología.
