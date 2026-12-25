# Formatos de datos

> Nada de esto se sube al repo con datos reales. Para pruebas, datos inventados (al final de este documento hay un ejemplo).

## 1. Exportaciones de Google Maps Timeline

Desde 2024 la cronología vive en el móvil y se exporta desde Google Maps → tu perfil → Cronología → ⋮ → Ajustes de ubicación y privacidad → Exportar datos de Cronología.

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
- `prov`: provincia (código INE en España). Lo usa la vista por provincias (pendiente de portar).

**Importar los viajes del prototipo**: el panel Importar → "Viajes del atlas antiguo" acepta un array de entradas o el volcado de la colección `trips` del artifact (`{id, data}` por línea).

## 4. Recorridos reconstruidos (pendiente)

En el prototipo se guardaban por mes como tramos ya pegados a las calles:
- `rs`: lista ordenada de intervalos `[t0, t1, …]` cubiertos por la reconstrucción;
- `r`: tramos `[tA, tB, n, lat0, lng0, dlat, dlng, …]` en 1e-5° con deltas; los tiempos de cada vértice se reparten por distancia.

En Worldbearer irán en un almacén `routes` con el mismo formato (lo genera el worker de reconstrucción).

## 5. Copia de seguridad

`{ "app": "worldbearer", "version": 1, "exported": "…", "data": { "months": [[clave, valor]…], "meta": […], "trips": […] } }`. La caché de calles no va (se descarga sola).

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
