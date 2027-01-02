# Formatos de datos

> Nada de esto se sube al repo con datos reales. Para pruebas, datos inventados (al final de este documento hay un ejemplo).

## 1. Exportaciones de Google Maps Timeline

Desde 2024 la cronología vive en el móvil y se exporta desde él ([ayuda de Google](https://support.google.com/maps/answer/6258979)):

- **Android**: Ajustes del móvil (no Google Maps) → Ubicación → Servicios de ubicación → Cronología → Exportar datos de la cronología.
- **iPhone**: Google Maps → tu foto → Ajustes → Contenido personal → Exportar datos de la cronología.

En Latinoamérica, la Cronología se llama «Rutas». Si Google cambia los pasos, hay que tocar también `import.android` e `import.ios` en los seis idiomas y el `README.md`.

### Android (`Timeline.json`, en español `Cronología.json`)
```json
{ "semanticSegments": [
  { "startTime": "2026-11-06T09:12:00.000+01:00", "endTime": "…",
    "visit": { "topCandidate": { "placeId": "ChIJ…", "semanticType": "INFERRED_HOME",
               "placeLocation": { "latLng": "40.41680°, -3.70380°" } } } },
  { "startTime": "…", "endTime": "…",
    "activity": { "start": { "latLng": "…" }, "end": { "latLng": "…" }, "distanceMeters": 1234,
                  "topCandidate": { "type": "WALKING" } } },
  { "startTime": "…", "endTime": "…",
    "timelinePath": [ { "point": "40.41680°, -3.70380°", "time": "2026-11-06T09:15:00.000+01:00" } ] }
], "rawSignals": [ … ], "userLocationProfile": { … } }
```

### iOS
Un array de segmentos con la misma idea, pero las coordenadas son `"geo:40.4168,-3.7038"`, `placeLocation` es directamente el texto, y los puntos de `timelinePath` llevan `durationMinutesOffsetFromStartTime` en vez de `time`.

### Google Takeout antiguo (`Records.json`)
`{ "locations": [ { "latitudeE7": 404168000, "longitudeE7": -37038000, "timestamp": "…" } ] }`. Solo puntos GPS.

El parser (`src/timeline/import.worker.ts`) admite los tres.

## 2. Formato compacto por mes (IndexedDB `months`)

Clave `"AAAA-MM"`. Tiempos en **minutos desde 1970 (UTC)**, coordenadas en **enteros de 1e-5°** (~1 m). Arrays planos por rendimiento.

| campo | contenido |
|---|---|
| `v` | visitas: `[t0, t1, lat, lng, tipo] × n` (tipo 0 sin tipo, 1 casa, 2 trabajo, 3 buscado, 4 alias) |
| `pid` | `placeId` de cada visita |
| `a` | actividades: `[t0, t1, lat0, lng0, lat1, lng1, tipoActividad, metros] × n` |
| `p` | puntos GPS: `[t, lat, lng] × n`, ordenados por tiempo |

`tipoActividad` es el índice en `ACTS` (`src/timeline/types.ts`). Índice en `meta/timeline`: meses con recuentos, origen y fecha de importación.

Es el mismo formato que usaba el prototipo (`legacy/pipeline/compact.py`).

## 3. Viajes (IndexedDB `trips`)

Clave: id. Valor: una **entrada** (un lugar de un viaje):

```json
{ "k": "city", "name": "París", "cc": "FR", "lat": 48.853, "lng": 2.349, "y": 2026, "m": 12, "d": 4,
  "trip": "g20261208", "note": "De la cronología" }
```

- `k`: `city` | `country` | `region` | `home`.
- Varias entradas con el mismo `trip` forman un viaje. Si no tienen `trip`, cada una es un viaje.
- `home` (dónde vives o has vivido) usa `from`/`fm` (año/mes de inicio) y `to`/`tm` (fin; vacío = hoy).
- `d`: días que duró, no el día del mes.
- En `home`, `lvl` dice qué es: `city`, `region` o `country`. Una provincia puede ir sin coordenadas: se pinta en su centro (`trips/provinces.ts`). Se puede volver a una casa: cada etapa es una entrada.
- Los lugares que salen de la cronología llevan `t0` y `t1`: la salida y la vuelta del viaje, en minutos UTC. Con ellos «Ver cronología» enseña los días exactos; si se cambia la fecha a mano, se quitan. Los viajes descartados se recuerdan en `meta`, clave `dismissed`.
- La ciudad donde vivías en esa fecha no cuenta como destino (`isDailyLife` en `trips/homes.ts`), pero la entrada no se borra.
- `prov`: provincia (código INE en España).

**Importar los viajes del prototipo**: el panel Añadir → "Importar viajes" acepta un array de entradas (el mismo que genera **Exportar viajes**) o el volcado de la colección `trips` del artifact (`{id, data}` por línea).

**Carga automática**: con `npm run dev`, si el navegador no tiene viajes o cronología, se leen `private/atlas-viajes.json` y `private/Cronología.json` (`store/autoload.ts`). `private/` está en `.gitignore`, y las pruebas lo bloquean. Al borrar los datos en Ajustes se desactiva en ese navegador.

## 4. Recorridos sobre las calles

Almacén `routes`, clave `"AAAA-MM"`: `{ sig, r, ok, pairs }`.
- `r`: trozos `[t0, t1, n, lat0, lng0, dlat, dlng, …]` en 1e-5° con deltas; los tiempos de cada vértice se reparten por distancia;
- `sig`: huella de los datos del mes. Si se reimporta y cambian, deja de coincidir y el mes se rehace;
- `ok` y `pairs`: cuántos trozos se han podido colocar y de cuántos.

Las calles descargadas están en `osm`, por celdas: `"y_x"` con todas las vías o `"y_x|m"` solo con carreteras y trenes.

## 5. Copia de seguridad

`{ "app": "worldbearer", "version": 1, "exported": "…", "data": { "months": [[clave, valor]…], "meta": […], "trips": […] } }`. Las calles y los recorridos sobre ellas no van: se vuelven a sacar.

## Datos de prueba

```json
{ "semanticSegments": [
  { "startTime": "2025-05-01T10:00:00.000Z", "endTime": "2025-05-01T10:30:00.000Z",
    "timelinePath": [
      { "point": "48.85800°, 2.29450°", "time": "2025-05-01T10:00:00.000Z" },
      { "point": "48.86060°, 2.33760°", "time": "2025-05-01T10:15:00.000Z" },
      { "point": "48.85300°, 2.34990°", "time": "2025-05-01T10:30:00.000Z" } ] },
  { "startTime": "2025-05-01T10:00:00.000Z", "endTime": "2025-05-01T10:30:00.000Z",
    "activity": { "start": { "latLng": "48.85800°, 2.29450°" }, "end": { "latLng": "48.85300°, 2.34990°" },
                  "distanceMeters": 4200, "topCandidate": { "type": "WALKING" } } }
] }
```
