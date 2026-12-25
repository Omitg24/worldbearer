# Cambio de tema: plan

**Diseño:** `docs/superpowers/specs/2026-12-25-cambio-de-tema-design.md`

**Arquitectura:** una línea de tiempo (`voyage.ts`) mueve una *pose* (tamaño y sitio del globo en pantalla). La siguen a la vez el lienzo del mapa (transform de CSS), el escenario y la figura. MapLibre no vuelve a dibujar durante el viaje. El tema se cambia cuando el globo viejo ya es un punto.

1. **Malla** (`scripts/atlas.mjs`): además de `atlas.bin`, `atlas-legs.bin` con lo que queda bajo el corte; la luz ambiente se calcula con las dos. Solo se descarga al viajar a Titán.
2. **Pose** (`scenery.ts`): `setPose(p: Pose | null)`. Con `null`, todo queda como en reposo.
3. **Cielo y proyector** (`src/map/sky.ts`): un lienzo WebGL detrás de todo con las estrellas y la esfera de líneas del holograma. Se crea al empezar y se libera al acabar.
4. **Sala** (`src/map/hall.ts`): columnas, estandartes, puertas, suelo y rayo de luz, en el mismo contexto WebGL y con la misma cámara que la figura. Se libera al acabar.
5. **Viaje** (`src/map/voyage.ts`, sustituye a `reveal.ts`): `voyage(map, to, change)`, `finishVoyage()`, `voyaging()`.
6. **Pruebas y documentación:** `tests/e2e/app.spec.ts`, `docs/TEMAS.md`, `docs/ARQUITECTURA.md`, `CLAUDE.md`.

**A vigilar (con prueba):** otro tema a mitad de camino; tocar el mapa a mitad; cambiar estando cerca del suelo (sube, viaja y vuelve al sitio); mapa plano; animaciones reducidas; que al acabar no quede nada puesto.
