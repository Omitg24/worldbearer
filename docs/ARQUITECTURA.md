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

### Capas
Cada carpeta usa solo las de su altura o las de más abajo, y lo comprueba `tests/unit/architecture.test.ts` (también que no haya dependencias en círculo):

| Capa | Qué hace |
|---|---|
| `main.ts` | Arranca: crea cada pieza y le da lo que necesita de las demás. Nada más |
| `panels/` | Una sección del panel por archivo: su HTML y lo que hacen sus botones. No se conocen entre sí |
| `app/` | Lo que rodea a las secciones: panel y columna (`shell.ts`), mapa (`map.ts`), aspecto (`look.ts`), botones del mapa (`controls.ts`), importar (`importer.ts`), atajos (`shortcuts.ts`), contemplar (`zen.ts`), cabecera (`hud.ts`) |
| `trips/`, `timeline/`, `osm/` | Los datos y su lógica: viajes, cronología y calles |
| `map/` | Dibujar: estilos, cámara, temas y escenarios |
| `ui/`, `store/`, `lib/` | Lo básico: textos, iconos, ajustes, avisos; IndexedDB; distancias (`geo.ts`) y encargos a un worker (`worker.ts`) |

**Añadir una sección**: un archivo en `panels/` que devuelva un `Panel` (contrato en `app/shell.ts`: título, `render`, lo que hace cada botón y, si deja algo a medias, `left` para soltarlo al irse), registrarlo en `main.ts`, añadir su nombre a `PanelId` y ponerle un botón en `index.html`. Las demás no se tocan. Si lo que hace un botón se ve en el mapa, termina con `shell.reveal('mi-seccion')`, que en el móvil cierra el panel para que no lo tape. Los botones se atienden por su atributo `data-…`, así que cualquiera puede llevar a otra sección (`data-open="cronos"`, `data-recap="2025"`).

**Lo que una pieza necesita se le pasa** al crearla, en vez de buscarlo: `createLook(map, isFlat, leaving)`, `createStreetsBox(host)`. Así `streets-box.ts` no sabe nada del reproductor, ni el importador de la cabecera.

### Mapa (`src/map/`)
- `framing.ts` calcula dónde y a qué tamaño cabe el mundo; `camera.ts` mueve la cámara hasta ahí.
- `style.ts` genera un estilo MapLibre completo a partir de un tema: capas de agua, fronteras, carreteras, etiquetas… sobre el esquema de OpenMapTiles. Proyección `globe` (MapLibre 5): el mismo mapa es globo de lejos y se aplana solo al acercarte.
- `themes.ts`: colores por tema (mapa, atmósfera, cronología) y qué escenario lleva.
- `voyage.ts`: el viaje al cambiar de tema. Mueve una *pose* (tamaño y sitio del globo en pantalla) que siguen el lienzo del mapa, el escenario y la figura, sin que MapLibre vuelva a dibujar. `sky.ts` (estrellas y proyector) y `hall.ts` (la sala de Titán) solo existen mientras dura; la sala, además, es el fondo de Titán.
- `backdrop.ts`: el fondo de cada tema, en su propio lienzo; los paisajes están en `scenes.ts`; lo que no se mueve se calcula una vez y se guarda (`bake.ts`). Encima, en otro lienzo, los modelos 3D (`props.ts`, con las mallas y texturas que lee `mesh.ts`, y el agujero negro de `hole.ts`). El de un tema nuevo se prepara antes de ponerlo. `decor.ts`: adornos del globo visto de lejos. `gl.ts`: lo común de los WebGL propios.
- `morph.ts`: desenrolla el globo en mapamundi. Conduce la mezcla de proyecciones que MapLibre ya hace en la GPU; usa una parte interna de la librería (si cambia, el paso es instantáneo).
- `scenery.ts`: el escenario va **detrás** del mapa, salvo el Atlas en 3D (`statue.ts`), que se dibuja delante con la misma cámara y se recorta contra el globo (el cielo del estilo es transparente) y se coloca según el radio del globo en pantalla (`globeRadius`). Se desvanece al acercarse.

Cambiar de tema = `map.setStyle(...)`. Al recargarse el estilo, `style.load` vuelve a añadir las capas de la cronología con lo que hubiera dibujado (ver `app/map.ts` y `layers.ts`).

### Cronología (`src/timeline/`)
- `parse.ts` convierte el archivo en documentos mensuales compactos (formato en `DATOS.md`); `import.worker.ts` lo ejecuta en un Web Worker.
- `data.ts` guarda y lee los meses. Importar otra vez fusiona: los meses nuevos sustituyen a los viejos, salvo que solo traigan puntos GPS (`Records.json`), que no borran visitas ni actividades.
- `segments.ts` (lógica pura) convierte los meses de un periodo en **tramos** (polilíneas con modo y la hora de cada vértice, ordenadas y sin solaparse) y **visitas**, y calcula el tiempo de reproducción.
- `layers.ts` define las capas (`tl-glow`, `tl-line`, `tl-vis`, y `tl-cur` y `tl-head`, que comparten la fuente `tl-now`).
- `pace.ts` (lógica pura): el ritmo automático. Clasifica cada día por lo lejos que se llega de casa (en casa, hasta 1,5 km; día a día, hasta 40 km o ir y volver a menudo al mismo sitio; si no, viaje) y decide cuánto dura en pantalla. En los viajes, los paseos duran según los kilómetros (a 0,25 km por segundo: por horas, una mañana en un museo dejaba el punto clavado) y los traslados, entre uno y cuatro segundos; lo que aún se hace cerca de casa va deprisa. La casa sale de las visitas que Google marca como casa, de las casas apuntadas o del sitio donde más horas se ha parado. Si en el periodo no hay ninguna marcada, se miran los meses de alrededor (`visitsAround` en `data.ts`): viendo solo un viaje, el hotel pasaría por tu casa.
- `cronos.ts`: reproductor. El tiempo de reproducción comprime los ratos quieto (`IDLE`), el punto avanza a velocidad constante, y la cámara sigue con un zoom por modo de transporte y, en los traslados, según lo largos que sean (aleja rápido, acerca despacio, para no marear).

### Viajes (`src/trips/`)
Modelo igual al del prototipo (entradas que comparten `trip`). `model.ts` agrupa, guarda y exporta; `homes.ts` sabe qué casa tocaba en cada fecha; `form.ts` es el formulario; `places.ts` busca en `public/ciudades.tsv` (GeoNames) sin salir a internet.

**Viajes encontrados** (`detect.ts`, en un worker): se mira dónde estabas a las 3 de la madrugada de cada noche. Si fue a más de 40 km de casa (la que marca Google más cercana en el tiempo, la que hayas apuntado o, sin ninguna, donde más dormiste ese año), empieza un viaje que dura hasta la vuelta. Se perdonan dos noches sin datos; más de 60 noches seguidas es una mudanza, y cinco escapadas al mismo sitio en un año, costumbre. Los ratos de tres horas o más en otra ciudad entran como excursiones. Una ida y vuelta en el día no cuenta. `propose` lo compara con lo apuntado: si coinciden el mes y algún lugar, ofrece solo lo que falta. Nada se guarda sin que lo aceptes.

**Países y provincias** (`visited.ts`): contornos en `public/paises.json` e intensidad por `feature-state`. De cerca van bajo el agua del mapa, que recorta la costa; de lejos, sobre el globo de satélite o de piedra. Cronos los apaga mientras enseña un periodo.

**Resumen del año**: las cuentas en `trips/year.ts`, la sección en `panels/year.ts` y la imagen de 1080 × 1350, dibujada una vez en un lienzo 2D, en `panels/year-image.ts`. No lleva dónde vives ni recorridos. `lifeStats` cuenta todos los años juntos.

### Calles para la reconstrucción (`src/osm/`)
`overpass.ts` pide a Overpass las vías de celdas de 0,02° y las guarda en IndexedDB. Cola de una petición a la vez, reintentos y varios servidores. `match.ts` coloca los recorridos sobre ellas y `streets.worker.ts` lo ejecuta por meses, a petición de `timeline/streets.ts` (`MAPA.md`). `data.ts` cambia los tramos al leerlos: mismos tramos y horas, así que el ritmo y los rótulos no se enteran.

### Almacenamiento (`src/store/db.ts`)
IndexedDB con almacenes `months`, `meta`, `trips`, `osm`, `routes`. Copia de seguridad = JSON con todo menos los dos últimos, que se vuelven a sacar. Cada escritura es una transacción, o todo o nada, y no se da por hecha hasta que está guardada; al importar, los meses y su índice van en la misma (`save`).

**El ejemplo** (`src/app/demo.ts`): `useMemory()` cambia IndexedDB por una copia en memoria con `public/demo.json`, así que nada de lo que se haga en él llega a los datos de verdad, y al salir o recargar desaparece. Los workers abren la base de datos por su cuenta y no lo ven: por eso en el ejemplo no se buscan viajes ni se usa «Por las calles». Importar o restaurar una copia sale antes de él. El archivo lo genera `scripts/demo.mjs`.

### Primera visita
- `app/back.ts`: en pantallas táctiles, el botón atrás cierra el panel, luego el reproductor, y solo después sale de la web.
- `ui/browser.ts`: qué navegador es. Los de dentro de otra app (Instagram y demás) guardan los datos aparte y pueden no dejar elegir archivos; Safari borra los de una web sin visitar en 7 días, salvo si está instalada. La sección Añadir avisa de las dos cosas.

### Idiomas (`src/ui/i18n.ts` y `src/ui/locales/`)

- `T` son los textos del idioma puesto. `es.ts` es el de partida y va siempre con la app; los demás se cargan solo si se usan. Todos cumplen el mismo tipo, así que si falta una frase no compila.
- Cambiar de idioma recarga la página y vuelve al panel. Así nadie tiene que saber rehacerse, y los datos no se tocan.
- La primera vez se usa el del navegador, si está; si no, español. Quien ya usaba la app antes de haber idiomas sigue en español.
- Fechas, números, meses, listas y países los escribe el navegador (`ui/text.ts`). Los nombres del mapa vienen de las teselas (`name:xx`).
- Un fallo que se enseña viaja como código (`fail('json')`), también desde un worker, y se traduce al mostrarlo (`errorText`).
- Las ciudades salen en español o con su nombre internacional, y se encuentran por cualquiera de los dos. Lo que apuntas se guarda con el nombre que tenía y no cambia; para saber si dos ciudades son la misma se comparan sus coordenadas.
- Para añadir uno: su archivo en `locales/` y una línea en `LANGS`, `MORE` y `REGION`.

## Escritorio (`src-tauri/`)
Tauri 2 abre `dist/` en una ventana nativa. La CSP de `tauri.conf.json` solo deja salir a OpenFreeMap y a los servidores de Overpass. Los enlaces se abren en el navegador del sistema (`tauri-plugin-opener`). `npm run tauri build` deja los instaladores en `src-tauri/target/release/bundle/`; en Windows, `.exe` (NSIS, español e inglés) y `.msi`. No están firmados, así que Windows avisa al abrirlos.

`.github/workflows/release.yml` los compila para Windows, macOS y Linux al subir una etiqueta `v*` y los deja en un borrador de release con la lista de cambios. La versión se cambia solo en `package.json` (Tauri la lee de ahí): `npm version minor && git push --follow-tags` pasa las comprobaciones, la sube, etiqueta y lanza los instaladores.

## Web e instalación
- **Publicar**: `.github/workflows/pages.yml` sube `dist/` a GitHub Pages cuando CI aprueba `main`, solo si el repo es público. Las rutas son relativas: la web funciona en una subcarpeta o en cualquier otro alojamiento de archivos estáticos.
- **Instalar**: `public/manifest.webmanifest` y el botón de Ajustes (`ui/install.ts`). El navegador solo lo ofrece en https o en localhost.
- **Sin conexión**: `vite.config.ts` genera `dist/sw.js` desde la plantilla `scripts/sw.js`, con la lista de archivos y una versión según su contenido. Guarda la app y el tema Titán al instalarse, y los demás temas al usarlos. El mapa de calles necesita red. Una versión nueva entra al cerrar las ventanas abiertas. No se activa en desarrollo ni en Tauri.
- **Contador de uso** (`src/ui/usage.ts`): para saber si la app interesa. Cinco eventos (`open`, `demo`, `import`, `play`, `recap`), cada uno una vez por visita, a GoatCounter. Se llama a su dirección `/count` directamente, sin cargar código ajeno y sin decir de dónde se viene. Se quita en Ajustes, y empieza quitado si el navegador pide no seguir (DNT o GPC). Lo hecho dentro del ejemplo no cuenta.
  - Solo se activa si al compilar existe `VITE_USAGE_URL`, que `pages.yml` saca de la variable `USAGE_URL` del repo (`https://CÓDIGO.goatcounter.com/count`). Desarrollo, escritorio y copias del repo no miden. Borrar la variable y volver a publicar lo apaga del todo.
  - En GoatCounter, *Settings > Data collection*: dejar solo las sesiones y quitar ubicación, idioma, pantalla y navegador.

## Automatización (`.github/`)
- `ci.yml`: en cada cambio de código, `npm run check` (datos personales, tipos y lógica), compilación y pruebas de interfaz. Si fallan, deja las trazas para descargarlas.
- `privacy.yml`: en todos los cambios, `scripts/privacy.mjs` falla si algo parece una cronología, un archivo de viajes, una clave o lleva un correo personal. Avisa cuando ya se ha subido, así que conviene pasarlo antes: `npm run privacy`.
- `pages.yml` y `release.yml`: la web y los instaladores (arriba).
- Las dependencias se ponen al día a mano, antes de sacar versión: `npm outdated` y `npm audit`.

## Pruebas (`tests/`)
- `unit/` (Vitest): parser, tramos, reproducción, viajes, copia de seguridad, Overpass, recorridos sobre las calles y las capas del código. IndexedDB simulada con `fake-indexeddb`.
- `e2e/` (Playwright): la app entera en Chromium, sin red. Cualquier excepción en la página hace fallar la prueba. Las marcadas `@gpu` miden animaciones y paisajes: GitHub no tiene gráfica y se las salta, así que hay que pasarlas en local (`npm run test:e2e`) antes de publicar una versión.

## Rendimiento: reglas
1. Nada de canvas 2D fotograma a fotograma para el mapa. Si algo no cabe en una capa de MapLibre, va en una capa personalizada con WebGL (o three.js dentro de MapLibre: `CustomLayerInterface`).
2. Durante animaciones: `setPaintProperty`, una fuente pequeña (`tl-now`) o `feature-state`. `setFilter` rehace las teselas: nunca al reproducir. Nunca `setData` de miles de tramos por fotograma.
3. Importaciones y cálculos largos en workers. Los resultados se guardan para no repetirlos.
4. Siempre que se pueda, trabajo a la GPU del equipo. MapLibre ya pide la de alto rendimiento por defecto; los contextos WebGL propios (`statue.ts`, `backdrop.ts`) la piden con `powerPreference: 'high-performance'`. Es una preferencia: la última palabra la tienen el navegador y el sistema, así que la app debe ir bien también con una gráfica integrada.
5. Medir antes y después (Rendimiento de Chrome; MapLibre tiene `map.showTileBoundaries` y `map.repaint` para depurar).
