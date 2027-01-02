# Mapa, calles y reconstrucción de recorridos

## Mapa base

- **Teselas**: OpenFreeMap (`https://tiles.openfreemap.org/planet`), esquema OpenMapTiles, planeta entero, gratis, sin clave ni límites declarados. Fuentes: `https://tiles.openfreemap.org/fonts/…`.
- **Atribución obligatoria**: © OpenFreeMap · © OpenMapTiles · © colaboradores de OpenStreetMap (ya va en el control de atribución).
- **Mientras llegan las teselas** (`src/map/ground.ts`): en OpenMapTiles la tierra es «lo que no es agua», así que el fondo es de color tierra y un hueco en el mar salía como un rectángulo de tierra. Debajo hay un mar de base que viene con la app (`public/ocean.json`, 420 KB, 130 comprimido; se rehace con `scripts/ocean.py`), y a cada tesela se le pega al descargarla una capa `ground`, un cuadrado de tierra que tapa ese mar. Así la costa simplificada solo se ve en los huecos.
- **Teselas que fallan** (`src/map/retry.ts`): MapLibre no las vuelve a pedir. La app sí: al segundo, a los 3, 8, 20 y 60 s, y en cuanto vuelve la conexión.
- **Plan B** si OpenFreeMap fallara o se quisiera funcionar sin conexión: un archivo `.pmtiles` (Protomaps) servido localmente o desde la propia app de Tauri, con el protocolo `pmtiles://` de MapLibre. Solo cambia `TILES`/`GLYPHS` en `src/map/style.ts` (y los nombres de capas si el esquema es el de Protomaps).
- Capas del esquema que usamos: `water`, `landcover`, `boundary` (`admin_level` 2 y 4), `transportation` (`class`), `place`.

## ¿Por qué hace falta Overpass si las teselas ya tienen calles?

Las teselas sirven para **dibujar**: están simplificadas y cortadas en cuadrados, y no dicen qué calle conecta con cuál. Para **pegar un recorrido GPS a las calles** (map matching) hace falta el grafo: nodos compartidos, sentidos únicos, tipo de vía. Eso sale de Overpass.

`src/osm/overpass.ts`:
- celdas de 0,02° (~2 km); solo las que tocan algún recorrido (más una de margen);
- consulta: `way["highway"]` y `way["railway"~"rail|subway|light_rail|tram"]` con `out geom`;
- caché en IndexedDB (`osm`), así que cada celda se pide una vez en la vida;
- cola de una petición a la vez y dos servidores de la [lista pública](https://wiki.openstreetmap.org/wiki/Overpass_API) (`overpass.private.coffee` y `maps.vk.com`). Se empieza por el último que contestó; si ninguno puede, se espera cada vez más (algo más de un minuto en total) antes de avisar. Una zona sin ninguna vía se pregunta dos veces antes de guardarla;
- el servidor principal, `overpass-api.de`, no se usa: es solo para la comunidad de OpenStreetMap, [pide que no dependan de él otras apps](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html) y en enero de 2027 cortaba la conexión. Si la app crece, tocará un servidor con clave o propio. Al cambiar la lista, cambia también la CSP de `src-tauri/tauri.conf.json` y el `README.md`.

Así se cumple lo de "voy a Zúrich y ale": importas la cronología nueva, el worker ve que hay recorridos en celdas sin caché y las pide.

## Reconstrucción: «Por las calles»

El botón del reproductor de Cronos coloca sobre las calles los recorridos del periodo que se ve. Nunca se hace al importar: serían miles de peticiones a un servidor compartido y saldrían de golpe todas las zonas.

**Permiso.** La primera vez se explica qué sale del equipo: los recuadros del mapa (celdas de 0,02°), sin puntos ni fechas. Aceptado, cada periodo que se abre se reconstruye solo; si le faltan más de 3 meses, se pregunta antes. Se recuerda en `localStorage` (`worldbearer-streets`).

**Reparto.** `src/timeline/streets.ts` lleva el interruptor y el worker; `src/osm/streets.worker.ts` va mes a mes (celdas, grafo, ajuste, guardar) y `src/osm/match.ts` tiene el algoritmo. Se puede parar: los meses acabados y las celdas descargadas se quedan.

**Algoritmo** (parte de `legacy/pipeline/match.py`, que proyectaba cada punto a la vía más cercana; esto compara varias):
1. **Grafo** con los nodos de OSM y arrays tipados. Coche: vías con tráfico, respetando sentidos únicos, rotondas y `oneway=-1`. A pie o en bici: cualquier `highway` salvo autopistas y autovías. Tren: `rail, narrow_gauge, subway, light_rail, tram`. Vuelos y desconocidos no se tocan.
2. **Candidatas**: hasta 4 sitios por punto, en un radio de 55 m a pie, 75 m en coche y 160 m en tren.
3. **Rutas** entre las candidatas de puntos seguidos (Dijkstra acotado): como mucho 1,6·d + 250 m a pie, 1,7·d + 600 m en coche y 1,5·d + 900 m en tren, y a una velocidad posible (7, 50 y 85 m/s). Más de 80 km entre dos puntos no se intenta.
4. **Elección** (Viterbi): el recorrido que en conjunto menos se aleja de los puntos y menos rodeos da. Por eso un punto que cae en la calzada contraria no lo estropea.
5. **Simplificación** (Douglas-Peucker, ~2 m) y guardado (`DATOS.md`, apartado 4). Donde no hay ruta creíble, el tramo queda recto.

Se descargan todas las vías junto a los puntos y solo carreteras y trenes en lo que hay entre medias.
