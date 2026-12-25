# Arquitectura

## En una frase

Una web estática (Vite + TypeScript) que dibuja el mapa con **MapLibre GL** en la GPU, guarda todo en **IndexedDB** del propio equipo y, opcionalmente, se empaqueta como app de escritorio con **Tauri**.

## Por qué así

El prototipo (`legacy/`) dibujaba el mapa a mano en un canvas 2D: países, calles y recorridos se recalculaban en el procesador en cada fotograma. Con mucho detalle el zoom iba a tirones, y la única defensa era cachear imágenes. Además, al vivir dentro de un artifact, no podía pedir nada a internet: las calles de un sitio nuevo había que descargarlas fuera y subirlas a mano.

Con MapLibre:
- el mapa son **teselas vectoriales** que la GPU dibuja a cualquier zoom sin coste extra;
- las calles de todo el mundo vienen en esas teselas (OpenFreeMap), sin descargar nada a mano;
- la cronología son **capas GeoJSON** en la GPU: al reproducir, cada tramo se enciende al acabar con `feature-state`, que solo retoca ese tramo. Con un filtro, MapLibre rehace las teselas del periodo entero en cada cambio.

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
- `voyage.ts`: el viaje al cambiar de tema. Mueve una *pose* (tamaño y sitio del globo en pantalla) que siguen el lienzo del mapa, el escenario y la figura, sin que MapLibre vuelva a dibujar. `sky.ts` (estrellas y proyector) y `hall.ts` (la sala de Titán) solo existen mientras dura; la sala, además, es el fondo de Titán.
- `backdrop.ts`: el fondo de cada tema, en su propio lienzo; los paisajes están en `scenes.ts`; lo que no se mueve se calcula una vez y se guarda (`bake.ts`). Encima, en otro lienzo, los modelos 3D (`props.ts`, con las mallas y texturas que lee `mesh.ts`, y el agujero negro de `hole.ts`). El de un tema nuevo se prepara antes de ponerlo. `decor.ts`: adornos del globo visto de lejos. `gl.ts`: lo común de los WebGL propios.
- `morph.ts`: desenrolla el globo en mapamundi. Conduce la mezcla de proyecciones que MapLibre ya hace en la GPU; usa una parte interna de la librería (si cambia, el paso es instantáneo).
- `scenery.ts`: el escenario va **detrás** del mapa, salvo el Atlas en 3D (`statue.ts`), que se dibuja delante con la misma cámara y se recorta contra el globo (el cielo del estilo es transparente) y se coloca según el radio del globo en pantalla (`globeRadius`). Se desvanece al acercarse.

Cambiar de tema = `map.setStyle(...)`. Al recargarse el estilo, `style.load` vuelve a añadir las capas de la cronología con lo que hubiera dibujado (ver `main.ts` y `layers.ts`).

### Cronología (`src/timeline/`)
- `parse.ts` convierte el archivo en documentos mensuales compactos (formato en `DATOS.md`); `import.worker.ts` lo ejecuta en un Web Worker.
- `data.ts` guarda y lee los meses. Importar otra vez fusiona: los meses nuevos sustituyen a los viejos, salvo que solo traigan puntos GPS (`Records.json`), que no borran visitas ni actividades.
- `segments.ts` (lógica pura) convierte los meses de un periodo en **tramos** (polilíneas con modo y la hora de cada vértice, ordenadas y sin solaparse) y **visitas**, y calcula el tiempo de reproducción.
- `layers.ts` define las capas (`tl-glow`, `tl-line`, `tl-vis`, y `tl-cur` y `tl-head`, que comparten la fuente `tl-now`).
- `pace.ts` (lógica pura): el ritmo automático. Clasifica cada día por lo lejos que se llega de casa (en casa, hasta 1,5 km; día a día, hasta 40 km o ir y volver a menudo al mismo sitio; si no, viaje) y decide cuánto dura en pantalla. La casa sale de las visitas que Google marca como casa, de las casas apuntadas o del sitio donde más horas se ha parado.
- `cronos.ts`: reproductor. El tiempo de reproducción comprime los ratos quieto (`IDLE`), el punto avanza a velocidad constante, y la cámara sigue con un zoom por modo de transporte (aleja rápido, acerca despacio, para no marear).

### Viajes (`src/trips/`)
Modelo igual al del prototipo (entradas que comparten `trip`). `model.ts` agrupa, guarda y exporta; `homes.ts` sabe qué casa tocaba en cada fecha; `form.ts` es el formulario; `places.ts` busca en `public/ciudades.tsv` (GeoNames) sin salir a internet.

**Viajes encontrados** (`detect.ts`, en un worker): se mira dónde estabas a las 3 de la madrugada de cada noche. Si fue a más de 40 km de casa (la que marca Google más cercana en el tiempo, la que hayas apuntado o, sin ninguna, donde más dormiste ese año), empieza un viaje que dura hasta la vuelta. Se perdonan dos noches sin datos; más de 60 noches seguidas es una mudanza, y cinco escapadas al mismo sitio en un año, costumbre. Los ratos de tres horas o más en otra ciudad entran como excursiones. Una ida y vuelta en el día no cuenta. `propose` lo compara con lo apuntado: si coinciden el mes y algún lugar, ofrece solo lo que falta. Nada se guarda sin que lo aceptes.

**Países y provincias** (`visited.ts`): contornos en `public/paises.json` e intensidad por `feature-state`. De cerca van bajo el agua del mapa, que recorta la costa; de lejos, sobre el globo de satélite o de piedra. Cronos los apaga mientras enseña un periodo.

**Resumen del año** (`ui/year.ts`): cuentas de los viajes y de la cronología, e imagen de 1080 × 1350 dibujada una vez en un lienzo 2D. No lleva dónde vives ni recorridos. `lifeStats` cuenta todos los años juntos.

### Calles para la reconstrucción (`src/osm/`)
`overpass.ts` pide a Overpass las vías de celdas de 0,02° y las guarda en IndexedDB. Cola de una petición a la vez, reintentos y varios servidores. `match.ts` coloca los recorridos sobre ellas y `streets.worker.ts` lo ejecuta por meses, a petición de `timeline/streets.ts` (`MAPA.md`). `data.ts` cambia los tramos al leerlos: mismos tramos y horas, así que el ritmo y los rótulos no se enteran.

### Almacenamiento (`src/store/db.ts`)
IndexedDB con almacenes `months`, `meta`, `trips`, `osm`, `routes`. Copia de seguridad = JSON con todo menos los dos últimos, que se vuelven a sacar.

## Escritorio (`src-tauri/`)
Tauri 2 abre `dist/` en una ventana nativa. La CSP de `tauri.conf.json` solo deja salir a OpenFreeMap y a los servidores de Overpass. Los enlaces se abren en el navegador del sistema (`tauri-plugin-opener`). `npm run tauri build` deja los instaladores en `src-tauri/target/release/bundle/`; en Windows, `.exe` (NSIS, español e inglés) y `.msi`. No están firmados, así que Windows avisa al abrirlos.

`.github/workflows/release.yml` los compila para Windows, macOS y Linux al subir una etiqueta `v*` y los deja en un borrador de release. La versión se cambia en `package.json`, `src-tauri/Cargo.toml` y `tauri.conf.json`.

## Web e instalación
- **Publicar**: `.github/workflows/pages.yml` sube `dist/` a GitHub Pages en cada push a `main`, solo si el repo es público. Las rutas son relativas: la web funciona en una subcarpeta o en cualquier otro alojamiento de archivos estáticos.
- **Instalar**: `public/manifest.webmanifest` y el botón de Ajustes (`ui/install.ts`). El navegador solo lo ofrece en https o en localhost.
- **Sin conexión**: `vite.config.ts` genera `dist/sw.js` desde la plantilla `scripts/sw.js`, con la lista de archivos y una versión según su contenido. Guarda la app y el tema Titán al instalarse, y los demás temas al usarlos. El mapa de calles necesita red. Una versión nueva entra al cerrar las ventanas abiertas. No se activa en desarrollo ni en Tauri.

## Pruebas (`tests/`)
- `unit/` (Vitest): parser, tramos, reproducción, viajes, copia de seguridad, Overpass y recorridos sobre las calles. IndexedDB simulada con `fake-indexeddb`.
- `e2e/` (Playwright): la app entera en Chromium, sin red. Cualquier excepción en la página hace fallar la prueba. Las marcadas `@gpu` miden animaciones y paisajes: GitHub no tiene gráfica y se las salta, así que hay que pasarlas en local (`npm run test:e2e`) antes de publicar una versión.

## Rendimiento: reglas
1. Nada de canvas 2D fotograma a fotograma para el mapa. Si algo no cabe en una capa de MapLibre, va en una capa personalizada con WebGL (o three.js dentro de MapLibre: `CustomLayerInterface`).
2. Durante animaciones: `setPaintProperty`, una fuente pequeña (`tl-now`) o `feature-state`. `setFilter` rehace las teselas: nunca al reproducir. Nunca `setData` de miles de tramos por fotograma.
3. Importaciones y cálculos largos en workers. Los resultados se guardan para no repetirlos.
4. Siempre que se pueda, trabajo a la GPU del equipo. MapLibre ya pide la de alto rendimiento por defecto; los contextos WebGL propios (`statue.ts`, `backdrop.ts`) la piden con `powerPreference: 'high-performance'`. Es una preferencia: la última palabra la tienen el navegador y el sistema, así que la app debe ir bien también con una gráfica integrada.
5. Medir antes y después (Rendimiento de Chrome; MapLibre tiene `map.showTileBoundaries` y `map.repaint` para depurar).
