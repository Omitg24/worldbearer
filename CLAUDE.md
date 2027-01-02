# Worldbearer — guía para Claude Code

App para ver tus viajes y tu cronología de Google Maps en un globo. Dentro de la app: **Atlas** es el título y **Cronos** el apartado de la cronología. Viene de un prototipo de un solo archivo (un artifact de Claude, en `legacy/`) que se quedó pequeño.

## Reglas que no se negocian

1. **Privacidad.** Nunca se suben al repo datos personales: ni cronologías (`Cronología.json`, `Timeline.json`, `Records.json`), ni copias (`worldbearer-copia*.json`, `atlas-viajes*.json`), ni coordenadas reales de nadie en tests o ejemplos. Para pruebas, datos inventados (ver `docs/DATOS.md`). El `.gitignore` ya cubre los nombres típicos; si aparece otro, añádelo.
2. **Todo en el equipo del usuario.** Sin servidor propio, sin cuentas. Lo único que sale a internet: teselas del mapa (OpenFreeMap) y calles para la reconstrucción (Overpass), ambas sin datos del usuario más allá de la zona pedida, y, solo en la web, el contador de uso (`src/ui/usage.ts`): cinco nombres de evento, sin cookies, identificadores, lugares, fechas ni archivos, y desactivable. Añadirle un evento o un dato más se decide con Omar. La ubicación se pide solo al pulsar su botón y la da el navegador o el sistema.
3. **Rendimiento ante todo.** Fue el motivo de salir del prototipo (el zoom iba a tirones):
   - **Siempre que se pueda, la GPU** del equipo donde corre la app (el de Omar o el de quien la use): dibujo, animaciones y efectos. En CSS, animar solo `transform` y `opacity`. Todo contexto WebGL nuevo se pide con `powerPreference: 'high-performance'`. Lo que no encaje en la GPU, a un worker; el hilo principal, lo último.
   - Lo que se dibuja en el mapa va a la GPU como capas de MapLibre. Nada de canvas 2D fotograma a fotograma para cosas grandes.
   - Durante una animación no se rehacen datos: se actualiza una fuente pequeña, y lo que se enciende o apaga va con `feature-state`. `setFilter` rehace las teselas: nunca al reproducir.
   - Trabajo pesado (importar, reconstruir recorridos) en Web Workers.
   - Nada de tocar el DOM en cada fotograma salvo lo imprescindible (reproductor).
4. **Cada cosa en su capa.** Las carpetas de `src/` solo usan las de su altura o más abajo, sin círculos (`docs/ARQUITECTURA.md`, apartado Capas; lo vigila `architecture.test.ts`). Una sección nueva es un archivo en `src/panels/`; `main.ts` solo conecta, y lo que una pieza necesita se le pasa al crearla.
5. **Idiomas.** Ningún texto de la interfaz se escribe en el código: va en `src/ui/locales/es.ts` y en los demás idiomas (sin eso no compila), y se usa con `T`. Fechas, números y países, con `ui/text.ts`. Comentarios y documentación, en **español**; nombres de código, en inglés.

## Comandos

```bash
npm run dev          # web en http://localhost:1420
npm run check        # datos personales, tipos y lógica: antes de cada commit
npm run typecheck    # tipos de la app y de las pruebas
npm test             # Vitest: lógica (tests/unit)
npm run test:e2e     # Playwright: interfaz (tests/e2e); la primera vez, npx playwright install chromium
npm run build        # comprueba tipos y genera dist/
npm run tauri dev    # app de escritorio (requiere Rust y los requisitos de Tauri)
npm run tauri build  # instaladores, en src-tauri/target/release/bundle/
```

Las pruebas de interfaz arrancan solas el servidor y no usan la red (teselas simuladas). GitHub Actions lo pasa todo en cada push (`.github/workflows/ci.yml`).

## Dónde está cada cosa

- `src/main.ts`: arranque. Solo crea las piezas y las conecta; la lógica no va aquí.
- `src/app/`: lo que rodea a las secciones: `shell.ts` (panel, columna y el contrato `Panel`), `map.ts` (crea el mapa), `look.ts` (tema), `controls.ts` (botones del mapa), `importer.ts` (importar y soltar archivos), `shortcuts.ts`, `zen.ts` (Contemplar), `hud.ts` (cabecera), `travel.ts` (ir a un sitio), `demo.ts` (el ejemplo inventado, en memoria), `back.ts` (el botón atrás del móvil).
- `src/panels/`: una sección por archivo, con su HTML y lo que hacen sus botones: `trips.ts`, `found.ts`, `edit.ts`, `cronos.ts`, `year.ts` (y su imagen, `year-image.ts`), `find.ts`, `import.ts`, `theme.ts`, `settings.ts`, `language.ts`.
- `src/ui/`: lo básico: `i18n.ts` (idiomas) y `locales/` (los textos), `errors.ts` (fallos por código), `dom.ts` (`$`, avisos, descargas), `prefs.ts` (ajustes y accesibilidad; toda animación nueva mira `reducedMotion()`), `text.ts`, `install.ts` (instalar como app), `browser.ts` (qué navegador es y qué avisar), `icons.ts`, `credits.ts`, `support.ts` (enlace para donar), `usage.ts` (contador de uso de la web).
- `src/lib/`: lo que no es de nadie: `geo.ts` (distancias) y `worker.ts` (encargos a un worker: `progress`, `done` o `error`).
- `src/map/`: `style.ts` (estilo MapLibre por tema), `themes.ts` (colores), `scenery.ts` (lo que rodea al globo), `backdrop.ts` (el fondo de cada tema), `scenes.ts` (los que son un paisaje) y `bake.ts` (guarda su parte quieta), `props.ts` (los modelos 3D de cada tema, con `mesh.ts` y `hole.ts`; se preparan con `scripts/props.mjs` y sus autores van en `src/ui/credits.ts`), `decor.ts` (adornos del globo), `statue.ts` (el Atlas en 3D del tema Titán), `spin.ts` (giro del globo), `locate.ts` (dónde estoy), `ground.ts` (mar de base bajo las teselas que faltan), `retry.ts` (vuelve a pedir las que fallan), `framing.ts` (encuadre en el hueco libre y radio del globo), `camera.ts` (movimientos de la cámara).
- `src/timeline/`: `parse.ts` (parser de los formatos de Google) e `import.worker.ts` (lo ejecuta en un worker), `data.ts` (guardar y leer meses), `segments.ts` (tramos, posición y tiempo de reproducción), `pace.ts` (ritmo automático: casa, rutina o viaje), `layers.ts` (capas GPU), `cronos.ts` (reproductor y cámara), `streets-box.ts` (el diálogo de «Por las calles»), `caption.ts` (rótulo de ciudad y día).
- `src/trips/model.ts`: viajes (agrupación por `trip`, importación desde el prototipo); `layer.ts`: lugares y casas sobre el globo; `homes.ts`: dónde has vivido; `form.ts`: añadir y editar; `places.ts`: buscador sin conexión; `visited.ts`: países y provincias coloreados; `year.ts`: las cuentas de cada año; `detect.ts`: encuentra viajes en la cronología (en `detect.worker.ts`) y `found.ts` los propone.
- `src/map/morph.ts`: animación globo ⇄ mapamundi; `voyage.ts`: el viaje al cambiar de tema, con `sky.ts` (estrellas y proyector) y `hall.ts` (la sala de Titán); `gl.ts`: lo común de los WebGL propios. `src/store/autoload.ts`: en desarrollo, carga sola `private/`.
- `src/osm/`: `overpass.ts` (calles por celdas con caché), `match.ts` (coloca los recorridos sobre las calles) y `streets.worker.ts` (lo ejecuta por meses). El interruptor «Por las calles» y el permiso, en `src/timeline/streets.ts`.
- `src/store/db.ts`: IndexedDB y copia de seguridad.
- `scripts/sw.js`: plantilla del service worker (sin conexión), que `vite.config.ts` completa al compilar. `scripts/privacy.mjs`: busca datos personales. `scripts/demo.mjs`: genera `public/demo.json`. `.github/`: `ci.yml` (pruebas), `privacy.yml`, `pages.yml` (web), `release.yml` (instaladores, al subir una etiqueta `v*`) y `dependabot.yml`.
- `legacy/artifact/index.html`: el prototipo completo. **Referencia para portar funciones**: está todo ahí (mira `docs/LEGADO.md` para el mapa del archivo).
- `legacy/pipeline/`: scripts de Python del prototipo (compactar cronología, descargar calles, reconstruir recorridos).

## Documentación

- `docs/ARQUITECTURA.md`: piezas y flujo de datos.
- `docs/DATOS.md`: formatos (exportaciones de Google, formato compacto, viajes, copia de seguridad).
- `docs/MAPA.md`: teselas, Overpass y reconstrucción de recorridos.
- `docs/TEMAS.md`: temas, interfaz e icono.
- `docs/HOJA-DE-RUTA.md`: qué está hecho, qué falta y en qué orden.
- `docs/LEGADO.md`: qué tiene el prototipo y dónde.

## Pendiente de decidir con Omar

- Visto bueno al rediseño de la interfaz (`docs/TEMAS.md`, apartado Interfaz).
