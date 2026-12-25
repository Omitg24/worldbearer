# Mapa, calles y reconstrucción de recorridos

## Mapa base

- **Teselas**: OpenFreeMap (`https://tiles.openfreemap.org/planet`), esquema OpenMapTiles, planeta entero, gratis, sin clave ni límites declarados. Fuentes: `https://tiles.openfreemap.org/fonts/…`.
- **Atribución obligatoria**: © OpenFreeMap · © OpenMapTiles · © colaboradores de OpenStreetMap (ya va en el control de atribución).
- **Plan B** si OpenFreeMap fallara o se quisiera funcionar sin conexión: un archivo `.pmtiles` (Protomaps) servido localmente o desde la propia app de Tauri, con el protocolo `pmtiles://` de MapLibre. Solo cambia `TILES`/`GLYPHS` en `src/map/style.ts` (y los nombres de capas si el esquema es el de Protomaps).
- Capas del esquema que usamos: `water`, `landcover`, `boundary` (`admin_level` 2 y 4), `transportation` (`class`), `place`.

## ¿Por qué hace falta Overpass si las teselas ya tienen calles?

Las teselas sirven para **dibujar**: están simplificadas y cortadas en cuadrados, y no dicen qué calle conecta con cuál. Para **pegar un recorrido GPS a las calles** (map matching) hace falta el grafo: nodos compartidos, sentidos únicos, tipo de vía. Eso sale de Overpass.

`src/osm/overpass.ts`:
- celdas de 0,02° (~2 km); solo las que tocan algún recorrido (más una de margen);
- consulta: `way["highway"]` y `way["railway"~"rail|subway|light_rail|tram"]` con `out geom`;
- caché en IndexedDB (`osm`), así que cada celda se pide una vez en la vida;
- cola de una petición a la vez, reintentos con espera creciente y varios servidores (`overpass-api.de`, `overpass.private.coffee`, `maps.mail.ru`). Respetar su [política de uso](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html).

Así se cumple lo de "voy a Zúrich y ale": importas la cronología nueva, el worker ve que hay recorridos en celdas sin caché y las pide.

## Reconstrucción (pendiente de portar)

El algoritmo del prototipo está en `legacy/pipeline/match.py`. Resultados con una cronología real de 13 años: ~68 % de los tramos pegados a calles; el resto se queda recto cuando no hay una ruta creíble (trenes o autobuses sin datos, saltos del GPS).

Funcionamiento:
1. **Grafo** a partir de las vías: nodos por coordenada (redondeo 1e-7°), aristas con longitud y banderas de modo.
   - coche: `motorway … residential, living_street, service` y enlaces; respeta sentido único (`oneway=yes`, rotondas, autopistas; `oneway=-1` al revés);
   - a pie/bici: cualquier `highway` salvo autopistas y autovías;
   - tren: `rail, narrow_gauge, subway, light_rail, tram`.
2. **Modo de cada tramo** según la actividad que lo cubre: `WALKING/RUNNING/CYCLING` → a pie; `IN_PASSENGER_VEHICLE/IN_VEHICLE/MOTORCYCLING/IN_BUS` → coche; `IN_TRAIN/IN_SUBWAY/IN_TRAM` → tren; vuelos y desconocidos no se tocan.
3. **Ajuste a la vía**: cada punto se proyecta sobre la arista más cercana dentro de un radio (a pie 55 m, coche 75 m, tren 160 m).
4. **Ruta entre puntos seguidos**: A* entre las dos proyecciones con límite de longitud (a pie 1,6·d + 250 m, coche 1,7·d + 600 m, tren 1,5·d + 900 m, siendo d la distancia en línea recta) y control de velocidad (a pie ≤ 4,5 m/s, coche ≤ 50 m/s, tren ≤ 60 m/s). Si no hay ruta creíble, el tramo se queda recto.
5. **Simplificación** del resultado (Douglas-Peucker, ~2 m) y codificación compacta (`DATOS.md`, apartado 4).

Para portarlo:
- un `match.worker.ts` que reciba los meses a procesar, pida las celdas con `overpass.ts`, construya el grafo (arrays tipados, no objetos), y devuelva los tramos;
- un almacén `routes` en IndexedDB y un interruptor en Cronos ("Por las calles" / "GPS tal cual"), como en el prototipo;
- procesar en segundo plano tras importar, con progreso, y solo los meses nuevos.
