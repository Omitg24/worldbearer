# Arquitectura

## En una frase

Una web estática (Vite + TypeScript) que dibuja el mapa con **MapLibre GL** en la GPU, guarda todo en **IndexedDB** del propio equipo y, opcionalmente, se empaqueta como app de escritorio con **Tauri**.

## Por qué así

El prototipo (`legacy/`) dibujaba el mapa a mano en un canvas 2D: países, calles y recorridos se recalculaban en el procesador en cada fotograma. Con mucho detalle el zoom iba a tirones, y la única defensa era cachear imágenes. Además, al vivir dentro de un artifact, no podía pedir nada a internet: las calles de un sitio nuevo había que descargarlas fuera y subirlas a mano.

Con MapLibre:
- el mapa son **teselas vectoriales** que la GPU dibuja a cualquier zoom sin coste extra;
- las calles de todo el mundo vienen en esas teselas (OpenFreeMap), sin descargar nada a mano;
- la cronología son **capas GeoJSON** en la GPU: filtrar por tiempo durante la reproducción es un cambio de filtro, y solo cuando acaba un tramo (cada cambio obliga a MapLibre a rehacer las teselas de esa fuente).

## Piezas

```
                 ┌──────────────── navegador / ventana de Tauri ─────────────────┐
 Timeline.json ─►│ import.worker.ts ──► IndexedDB "months" (un doc por mes)       │
                 │                           │                                    │
                 │        Cronos ◄── data.ts (tramos + visitas de un periodo)     │
                 │          │                                                     │
                 │          ▼                                                     │
                 │   MapLibre GL ◄── style.ts (tema) ◄── OpenFreeMap (teselas)    │
                 │   capas tl-* (layers.ts)                                       │
                 │          ▲                                                     │
                 │   scenery.ts (pedestal / titán, detrás del mapa)               │
                 │                                                                │
                 │   osm/overpass.ts ◄── Overpass (calles por celdas, en caché)   │
                 │        └─► [pendiente] match.worker.ts ─► IndexedDB "routes"   │
                 └────────────────────────────────────────────────────────────────┘
```

### Mapa (`src/map/`)
- `style.ts` genera un estilo MapLibre completo a partir de un tema: capas de agua, fronteras, carreteras, etiquetas… sobre el esquema de OpenMapTiles. Proyección `globe` (MapLibre 5): el mismo mapa es globo de lejos y se aplana solo al acercarte.
- `themes.ts`: colores por tema (mapa, atmósfera, cronología) y qué escenario lleva.
- `scenery.ts`: el escenario va **detrás** del mapa (el cielo del estilo es transparente) y se coloca según el radio del globo en pantalla (`globeRadius`). Se desvanece al acercarse.

Cambiar de tema = `map.setStyle(...)`. Al recargarse el estilo, `style.load` vuelve a añadir las capas de la cronología con lo que hubiera dibujado (ver `main.ts` y `layers.ts`).

### Cronología (`src/timeline/`)
- `parse.ts` convierte el archivo en documentos mensuales compactos (formato en `DATOS.md`); `import.worker.ts` lo ejecuta en un Web Worker.
- `data.ts` guarda y lee los meses. Importar otra vez fusiona: los meses nuevos sustituyen a los viejos, salvo que solo traigan puntos GPS (`Records.json`), que no borran visitas ni actividades.
- `segments.ts` (lógica pura) convierte los meses de un periodo en **tramos** (polilíneas con modo y la hora de cada vértice, ordenadas y sin solaparse) y **visitas**, y calcula el tiempo de reproducción.
- `layers.ts` define las capas (`tl-glow`, `tl-line`, `tl-cur`, `tl-vis`, `tl-head`).
- `cronos.ts`: reproductor. El tiempo de reproducción comprime los ratos quieto (`IDLE`), el punto avanza a velocidad constante, y la cámara sigue con un zoom por modo de transporte (aleja rápido, acerca despacio, para no marear).

### Viajes (`src/trips/`)
Modelo igual al del prototipo (entradas que comparten `trip`). Falta portar casi toda la interfaz: ver `HOJA-DE-RUTA.md`.

### Calles para la reconstrucción (`src/osm/`)
`overpass.ts` pide a Overpass las vías de celdas de 0,02° y las guarda en IndexedDB. Cola de una petición a la vez, reintentos y varios servidores. El algoritmo de reconstrucción está por portar (`MAPA.md`).

### Almacenamiento (`src/store/db.ts`)
IndexedDB con almacenes `months`, `meta`, `trips`, `osm`. Copia de seguridad = JSON con todo menos la caché de calles.

## Escritorio (`src-tauri/`)
Tauri 2 abre `dist/` en una ventana nativa. La CSP de `tauri.conf.json` solo deja salir a OpenFreeMap y a los servidores de Overpass. Probado en Windows con `tauri build --debug --no-bundle` (mapa, importación y Cronos); faltan los instaladores y la firma.

## Pruebas (`tests/`)
- `unit/` (Vitest): parser, tramos, reproducción, viajes, copia de seguridad y Overpass. IndexedDB simulada con `fake-indexeddb`.
- `e2e/` (Playwright): la app entera en Chromium, sin red. Cualquier excepción en la página hace fallar la prueba.

## Rendimiento: reglas
1. Nada de canvas 2D fotograma a fotograma para el mapa. Si algo no cabe en una capa de MapLibre, va en una capa personalizada con WebGL (o three.js dentro de MapLibre: `CustomLayerInterface`).
2. Durante animaciones: `setPaintProperty`, fuentes pequeñas o `setFilter` solo cuando de verdad cambia (`tl-cur`, `tl-head`). Nunca `setData` de miles de tramos por fotograma.
3. Importaciones y cálculos largos en workers. Los resultados se guardan para no repetirlos.
4. Medir antes y después (Rendimiento de Chrome; MapLibre tiene `map.showTileBoundaries` y `map.repaint` para depurar).
