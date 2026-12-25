# Hoja de ruta

Estado a 25 de diciembre de 2026 (primera versión del repo).

## Hecho
- [x] Proyecto Vite + TypeScript + MapLibre 5, compila y arranca.
- [x] Globo con proyección `globe` y estilo propio sobre OpenFreeMap (calles de todo el mundo al hacer zoom).
- [x] Tres temas intercambiables en Ajustes (Holograma, Titán provisional, Limpio).
- [x] Importar la cronología (Android, iOS, Takeout antiguo) en un worker; guardado por meses en IndexedDB; reimportar fusiona.
- [x] Cronos: elegir mes o año, ver tramos y visitas, reproducir con cámara que sigue y zoom por modo de transporte.
- [x] Lista de viajes agrupada por año, con "Ver en el mapa" y "Ver cronología".
- [x] Importar los viajes del prototipo; copia de seguridad (exportar y restaurar); borrar datos.
- [x] Descarga de calles por celdas desde Overpass, con caché (falta usarla: ver reconstrucción).
- [x] App de escritorio con Tauri 2: compila y funciona en Windows (sin instalador todavía).
- [x] Pruebas: Vitest (lógica) y Playwright (interfaz), con integración continua en GitHub Actions.

## Siguiente (por orden)

1. **Revisar interfaz**: disposición de iconos y paneles (Omar). El prototipo tenía el panel lateral desplazando el mapa en vez de taparlo, atajos de teclado y botones de zoom y vista.
2. **Viajes completos**: añadir, editar y borrar (formulario con buscador de lugares); vista por países y provincias; "dónde he vivido"; intensidad por visitas en el mapa (países y provincias coloreados). En el prototipo: `aggregate`, `heat`, `renderSide`, `openForm`, `search`.
3. **Detección de viajes desde la cronología**: noches fuera de casa y distancia; si coincide con un viaje apuntado en esas fechas se amplía con los lugares que falten, si no se crea uno nuevo (es lo que se hizo a mano en el prototipo). En el prototipo la detección se hizo fuera (pipeline) y la interfaz está en `renderProps`.
4. **Reconstrucción por calles** (`docs/MAPA.md`): worker de map matching, almacén `routes`, interruptor en Cronos.
5. **Cronos fino**: cámara del prototipo (vuelos con arco, alejar rápido y acercar despacio, mantener el punto en pantalla con el panel abierto), velocidades, filtros por modo, tooltip de visitas, vuelos como arcos geodésicos (`drawFlight`, `tlCam`).
6. **Tema Holograma fiel** al prototipo y **Titán 3D** (`docs/TEMAS.md`).
7. **Tauri**: generar los instaladores (`tauri build`); icono definitivo; firma.
8. **Publicar**: GitHub Pages para la versión web (`npm run build` → `dist/`) y releases con los instaladores.

## Ideas sueltas
- Mapa plano además del globo (MapLibre cambia de proyección con `map.setProjection`), con la animación de desplegar el globo del prototipo.
- Estadísticas: kilómetros por año y por modo, países por año, mapa de calor.
- Modo sin conexión con `.pmtiles`.
- Compartir una imagen o un vídeo de un viaje reproducido.
