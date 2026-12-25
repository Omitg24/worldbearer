# Worldbearer — guía para Claude Code

App para ver tus viajes y tu cronología de Google Maps en un globo. Dentro de la app: **Atlas** es el título y **Cronos** el apartado de la cronología. Viene de un prototipo de un solo archivo (un artifact de Claude, en `legacy/`) que se quedó pequeño.

## Reglas que no se negocian

1. **Privacidad.** Nunca se suben al repo datos personales: ni cronologías (`Cronología.json`, `Timeline.json`, `Records.json`), ni copias (`worldbearer-copia*.json`, `atlas-viajes*.json`), ni coordenadas reales de nadie en tests o ejemplos. Para pruebas, datos inventados (ver `docs/DATOS.md`). El `.gitignore` ya cubre los nombres típicos; si aparece otro, añádelo.
2. **Todo en el equipo del usuario.** Sin servidor, sin cuentas. Lo único que sale a internet: teselas del mapa (OpenFreeMap) y calles para la reconstrucción (Overpass), ambas sin datos del usuario más allá de la zona pedida.
3. **Rendimiento ante todo.** Fue el motivo de salir del prototipo (el zoom iba a tirones):
   - Lo que se dibuja en el mapa va a la GPU como capas de MapLibre. Nada de canvas 2D fotograma a fotograma para cosas grandes.
   - Durante una animación no se rehacen datos: se filtra en la GPU (`setFilter`) o se actualiza una fuente pequeña.
   - Trabajo pesado (importar, reconstruir recorridos) en Web Workers.
   - Nada de tocar el DOM en cada fotograma salvo lo imprescindible (reproductor).
4. **Español** en la interfaz, los comentarios y la documentación. Nombres de código en inglés.

## Comandos

```bash
npm run dev          # web en http://localhost:1420
npm run typecheck    # tsc --noEmit
npm run build        # comprueba tipos y genera dist/
npm run tauri dev    # app de escritorio (requiere Rust y los requisitos de Tauri)
```

No hay tests todavía; al añadirlos, Vitest para la lógica (parser, agrupación de viajes, reconstrucción) y Playwright para la interfaz.

## Dónde está cada cosa

- `src/main.ts`: arranque, paneles (Viajes, Cronos, Importar, Ajustes), arrastrar y soltar, cabecera.
- `src/map/`: `style.ts` (estilo MapLibre por tema), `themes.ts` (colores), `scenery.ts` (lo que rodea al globo).
- `src/timeline/`: `import.worker.ts` (parser de los formatos de Google), `data.ts` (tramos y visitas de un periodo), `layers.ts` (capas GPU), `cronos.ts` (reproductor y cámara).
- `src/trips/model.ts`: viajes (agrupación por `trip`, importación desde el prototipo).
- `src/osm/overpass.ts`: calles por celdas con caché, para la reconstrucción (pendiente el algoritmo, ver `docs/MAPA.md`).
- `src/store/db.ts`: IndexedDB y copia de seguridad.
- `legacy/artifact/index.html`: el prototipo completo. **Referencia para portar funciones**: está todo ahí (mira `docs/LEGADO.md` para el mapa del archivo).
- `legacy/pipeline/`: scripts de Python del prototipo (compactar cronología, descargar calles, reconstruir recorridos). El algoritmo de `match.py` es el que hay que portar a TypeScript.

## Documentación

- `docs/ARQUITECTURA.md`: piezas y flujo de datos.
- `docs/DATOS.md`: formatos (exportaciones de Google, formato compacto, viajes, copia de seguridad).
- `docs/MAPA.md`: teselas, Overpass y reconstrucción de recorridos.
- `docs/TEMAS.md`: temas y el plan del titán.
- `docs/HOJA-DE-RUTA.md`: qué está hecho, qué falta y en qué orden.
- `docs/LEGADO.md`: qué tiene el prototipo y dónde.

## Pendiente de decidir con Omar

- Disposición final de iconos y paneles (la quiere revisar él).
- Diseño del titán (modelo 3D) y del icono definitivo.
