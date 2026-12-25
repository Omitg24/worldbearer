# Temas

Se cambian en **Ajustes**. Cada tema es una entrada en `src/map/themes.ts` (colores del mapa, atmósfera, colores de la cronología y escenario), más sus variables CSS en `src/styles.css` (`[data-theme="…"]`).

## Holograma (`hologram`)
El del prototipo: globo cian sobre fondo casi negro, con una base de anillos y un haz de luz bajo el globo. La cronología va en **colores cálidos** (amarillo, naranja, rojo, magenta) porque sobre un holograma monocolor todo lo cian se pierde.

Estado: la base y el haz son SVG/CSS provisionales. Pendiente acercarlo al prototipo: haz con partículas, anillos que giran, suelo con rejilla, parpadeo suave (ver `drawFloor` y el CSS de `#floor` en `legacy/artifact/index.html`).

## Titán (`titan`)
Idea: Atlas sosteniendo el mundo. El globo descansa sobre los hombros y los brazos de un coloso de piedra, con luz dramática desde abajo y polvo en el aire. Al acercarte, el titán se desvanece y queda el mapa.

Referencia visual: el **Atlas Farnesio** (escultura romana, Museo Arqueológico de Nápoles, dominio público). No copiar diseños de videojuegos (el God of War original es la inspiración de ambiente, no de diseño).

Estado: silueta SVG provisional y paleta de piedra y bronce. Plan:
1. Modelo 3D low-poly del torso y los brazos (Blender → glTF, < 2 MB), con normal map de piedra.
2. Renderizarlo con three.js **dentro de MapLibre** con una `CustomLayerInterface`, compartiendo contexto WebGL y cámara: así el titán se mueve y escala exactamente con el globo y no cuesta un segundo lienzo.
   - Alternativa más sencilla: un lienzo three.js detrás del mapa, sincronizado con `globeRadius()` (como el pedestal del holograma).
3. Luz: una puntual cálida desde abajo, una de relleno fría y bloom suave.
4. Detalles: polvo (partículas), una leve "respiración" del titán (escala 1 → 1,005) para que no parezca estático.

## Limpio (`clean`)
Sin escenario. Mapa oscuro y neutro para quien solo quiere el mapa.

## Icono
`public/icon.svg`: figura mínima con los brazos en V y una esfera de alambre encima, legible a 16 px. Provisional. Los iconos de Tauri se generan desde él:

```bash
# hace falta un PNG de 1024 px (con cairosvg, Inkscape o similar)
npx tauri icon public/icon.png -o src-tauri/icons
```

## Añadir un tema
1. Entrada en `THEMES` (`themes.ts`).
2. Variables CSS en `styles.css`.
3. Si lleva escenario propio, añádelo en `scenery.ts` (`setScenery`).
