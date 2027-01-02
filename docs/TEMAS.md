# Temas

Se cambian con el botón **Tema** de la columna (o la tecla T), que abre un panel con una tarjeta por tema: una captura fija (`src/assets/themes/`, se rehacen con `node scripts/previews.mjs` y la web en marcha) su nombre y de qué va. Nombre y descripción salen también en el globo, bajo el título Atlas. Cada tema es una entrada en `src/map/themes.ts` (colores del mapa, atmósfera, colores de la cronología y escenario), más sus variables CSS en `src/styles.css` (`[data-theme="…"]`).

## Interfaz (común a todos)
- **Espacio y tiempo**: `--hot` (el color del tema) es para el mapa y la navegación; `--time` (siempre cálido) para Cronos y su acción principal.
- **Cronos es el instrumento**: la cinta del reproductor son tus trayectos en orden, cada uno del color de su medio de transporte; el calendario enciende cada mes según los datos que tiene.
- **Cada cosa en su sitio**: la columna es solo para secciones (Viajes, Cronos, Resumen, Buscar y Añadir arriba; Apoyar, Contemplar, Tema y Ajustes abajo; en el móvil no están Apoyar, que queda en Ajustes, ni Contemplar). Al elegir tema se cierra el panel, para ver el cambio entero. Ajustes es para cómo se usa la app: accesibilidad, globo, Cronos, teclado y datos. Los controles del mapa van abajo a la izquierda, lejos de la columna para que no parezcan más secciones, en dos grupos: zoom y dónde mirar. Con el reproductor abierto se ponen a su lado o, si no caben, encima; en el móvil quedan al alcance del pulgar. Añadir reúne apuntar viajes y casas, importar y las copias.
- **Resumen** (R): el año con su imagen y, debajo, todos los años juntos. **Buscar** (B): tus lugares, países y viajes. **Contemplar** (F): solo el globo, sin nada encima; se sale con Esc o con la cruz.
- **El panel empuja, no tapa**: `map/camera.ts` centra el mapa en el hueco libre. Sus medidas van a juego con `--rail` y `--drawer`. Por debajo de 760 px la columna pasa abajo y el panel sube desde ahí.
- **Letra**: Cinzel (capitales romanas, por la sala de Titán) solo en títulos; Exo 2 en lo demás. Van dentro de la app, sin pedir nada a internet.
- **Forma**: cada tema tiene su esquina (`--r`): por ejemplo, 3 px holograma, 0 titán, 10 px espacio.
- Sin `backdrop-filter`: desenfocar un lienzo WebGL animado cuesta mucho.
- **Accesibilidad** (`ui/prefs.ts`, en Ajustes). Animaciones y contraste siguen al sistema hasta que se tocan:
  - *Tamaño del texto*: normal, grande (×1,15) o muy grande (×1,3). Agranda las cajas enteras (`zoom` con `--ts`) y los nombres del mapa; `camera.ts` lo cuenta en el encuadre.
  - *Reducir las animaciones*: ni giro, ni viaje entre temas, ni vuelos de cámara. Una animación nueva tiene que mirar `reducedMotion()`; las de CSS se apagan solas (`html.calm`).
  - *Más contraste*: textos y bordes más marcados, y nombres del mapa en blanco con borde negro.
  - *Colores para daltonismo*: los medios de transporte, con la paleta de Okabe e Ito.
- Los colores `--tr-*` del CSS van a juego con `trace` en `themes.ts`.

## El globo entero
Mide lo mismo y está en el mismo sitio en todos los temas (`wholeFrame` en `camera.ts`): entre ellos solo cambia lo que hay debajo. El encuadre deja ver a Atlas hasta la cintura. En el móvil manda el globo: ocupa casi todo el ancho, aunque a Atlas se le corten los codos.

De lejos, cada tema puede poner una imagen del mundo en teselas dentro de la app (`globe` en `themes.ts`), que se funde con el mapa entre los zooms 3,5 y 5,5:
- `stone` (Titán): el mundo tallado en piedra, con los continentes en relieve y las mismas manchas y vetas que la figura. Datos de Natural Earth, `scripts/stone.py`, 1,8 MB. La luz va incluida, desde arriba a la izquierda como la de la figura.
- `earth` (Espacio): la Blue Marble de la NASA, `scripts/earth.py`, 1,3 MB.

Gira solo (`spin.ts`) hasta que lo coges y vuelve a arrancar a los 5 segundos de soltarlo. Los paneles no lo paran.

## El fondo
Lo que se ve a lo lejos (`backdrop.ts`), en un lienzo WebGL propio detrás de todo. **Manda el globo**: el fondo va siempre más oscuro, y se apaga al acercarse.
- **Titán**: la sala por la que se llega (`hall.ts`), a oscuras y desenfocada, con los estandartes ondeando. La omega que llevan bordada está dibujada en el propio sombreador (`omega` en `hall.ts`): es la letra griega, no el logotipo de ningún juego. Usa la misma cámara que la figura, así que el viaje acaba fundiéndose con ella.
- **Holograma**: aros de medida que giran, motas que suben y paneles de datos.
- **Espacio**: estrellas, la Vía Láctea, la Luna y una galaxia.
- **Los demás**: un paisaje cada uno (`scenes.ts`), en dos partes:
  - *Lo quieto* (`still`): montañas, dunas, la cueva, el camarote. Es relieve de verdad: cada punto lanza un rayo hasta dar con el terreno y ahí se calculan la pendiente, la sombra y el material (nieve donde no es vertical, juntas y grano en el basalto, ondas en la arena, vetas y clavos en la madera). Se pinta **una sola vez**, a la resolución de la pantalla, y se guarda en una textura (`bake.ts`).
  - *Lo que se mueve* (`live`): auroras, lava, polvo, el mar, las llamas. En cada fotograma, encima de lo otro. Ukiyo-e es todo `live`: son líneas, que salen nítidas a cualquier tamaño.

Lo quieto se pinta por franjas de unos milisegundos, para no parar lo que se esté viendo, y con menos puntos si la gráfica es lenta. Es más ancho que la ventana: al abrir un panel se corre a un lado sin repetirlo. Al cambiar el tamaño de la ventana se rehace.

**Que compile rápido.** El compilador de Windows copia cada función en cada sitio donde se llama: el camarote llegó a tardar 7 segundos la primera vez, y ahora medio. Por eso el relieve se pide siempre desde bucles (un solo sitio en el código) y los números al azar se leen de una tabla (`dice`) en vez de calcularse.

El cielo del espacio se pinta una sola vez. Los demás van a 30 fotogramas por segundo. Con las animaciones reducidas se quedan quietos, y con más contraste, más tenues.

## Los modelos 3D
Delante del paisaje y detrás del globo, en un segundo lienzo (`props.ts`) que comparte reloj con el primero: así el barco va con las olas.

| Tema | Qué | De dónde |
|---|---|---|
| Titán | Atlas de bronce, de rodillas | Sketchfab; se dibuja aparte (`statue.ts`) |
| Navegante | El globo, en un soporte antiguo de madera y latón con los grados marcados; candelabros, brújula y un barco sobre la mesa | Sketchfab y Poly Haven |
| Forja | El globo descansa en un yunque sobre su tocón, con un martillo al lado | Sketchfab |
| Ukiyo-e | Un torii y el barco de Navegante, en tintas planas con trazo | Sketchfab y Poly Haven |
| Dunas | En la versión pública, ninguno: solo el desierto | Hay dos privados (ver abajo) |
| Espacio | Un agujero negro que gira | Propio (`hole.ts`) |

- Holograma y Aurora no llevan: no les hacen falta.
- **Qué modelo elegir**: hecho por alguien que sepa, con texturas de color, relieve y rugosidad, y realista de cerca. Nada de piezas de pocos polígonos ni hechas a mano en código: se probaron y quedaban pobres.
- **Licencias**, en `CREDITOS.md`: CC0, dominio público o CC BY (permite cobrar, pero hay que nombrar al autor, también en la app: `src/ui/credits.ts`). Nada de NC ni ND. Tampoco piezas basadas en películas, juegos o marcas: su autor no puede dar permiso sobre el diseño original.
- **Cómo se dibujan** (`props.ts`): materiales físicos con color, relieve, rugosidad y metal; un entorno calculado que se refleja en el metal, distinto en cada tema; sombra propia (un mapa por pieza, que solo se rehace si gira) y la luz ambiente guardada en la malla. En Navegante y Forja, el globo tapa la luz y se refleja en lo que tiene al lado.
- **De dónde salen**: `node scripts/props.mjs <carpeta>` simplifica y deja un `.bin` (malla) y un `.webp` (todas sus texturas juntas) por modelo. Son unos 8 MB en total, pero cada tema solo descarga los suyos. La imagen se sube por franjas, para no parar la animación.
- **El agujero negro** (`hole.ts`) sigue de verdad la luz que se curva junto a él; por eso el disco se ve también por encima y por debajo. El gas gira más deprisa cuanto más cerca, el lado que viene hacia aquí brilla más y el punto de vista sube y baja despacio.
- **Modelos privados**: los dos de Dunas parten del diseño de una película y no se publican. Si `worm.bin`, `worm.webp` y `flyer.bin` están en `private/props/` al compilar, salen; si no, el tema es solo el desierto. GitHub no los tiene, así que ni la web ni los instaladores publicados los llevan. **Un `npm run build` o `npm run tauri build` en un equipo que los tenga sí los incluye: eso no se reparte.**
- **El gusano** (privado) se mece, se queda un minuto y se hunde en la arena; vuelve a salir al rato. Sale de un cráter que forma parte del terreno (`nest` en `scenes.ts`): si se mueve uno, hay que mover el otro.
- **El soporte de Navegante** se mide por el globo (radio 1, centro en el origen), así que crece con él al acercarse. Va detrás del mapa: el arco rodea el globo por fuera y no hace falta dibujar nada delante.

## Holograma (`hologram`)
El del prototipo: globo cian con costas brillantes, meridianos y un halo ancho, sobre un suelo de rejilla en perspectiva con anillos de luz. La cronología va en **colores cálidos** (amarillo, naranja, rojo, magenta) porque sobre un holograma monocolor todo lo cian se pierde.

Estado: fiel al prototipo. El suelo es un lienzo que se pinta una sola vez (`drawFloor` en `scenery.ts`); la cuadrícula del globo y el resplandor de las costas son capas de MapLibre (`grid` y `glow` en `themes.ts`). Pendiente: iluminar los países y provincias visitados (hoja de ruta, 2).

## Titán (`titan`), el tema por defecto
Un **Atlas de bronce** en 3D, de rodillas y con tu globo sobre los hombros. Antes era un escaneo del Atlas Farnesio; se cambió por su licencia (`CREDITOS.md`). Alejado del todo se le ve hasta la cintura, que se pierde en la sombra; al acercarte se desvanece y queda el mapa. No copiar diseños de videojuegos.

- **La figura** (`src/map/statue.ts`) es una malla dibujada con WebGL propio, sin biblioteca 3D, en un lienzo por delante del mapa y con la misma cámara que MapLibre. El globo entra como esfera invisible: tapa la espalda y deja delante la cabeza y los dedos. Esa esfera también pone luz y sombra sobre el mapa.
- Solo se redibuja si cambia la cámara. Girar el globo no la cambia, y de cerca no se dibuja nada. El mapa de sombras se calcula una vez.
- **La malla** (`src/assets/props/atlas`, 1,4 MB con sus texturas) sale de `node scripts/props.mjs <carpeta> atlas`, como los demás modelos. La original tiene 11.800 triángulos: `round` parte cada uno en 16 y los curva según sus normales, para que no se noten los cantos. Se mide por la esfera que traía, y así las manos caen justo sobre el globo.
- **El bronce** usa las texturas del autor (color, relieve, rugosidad y metal) y refleja la sala y el globo; los poros los añade el sombreador.
- Luces, bronce y cintura se ajustan en los sombreadores de `statue.ts`.

## Espacio (`clean`)
La Tierra real vista desde un satélite, con su atmósfera y el lado de noche, entre estrellas. De cerca, un mapa oscuro y neutro. Antes se llamaba Limpio: el identificador sigue siendo `clean` para no perder los ajustes guardados.

## Los paisajes
Todo se dibuja con código: ni fotos ni imágenes de otros. El globo usa los colores del tema y, de lejos, el relieve de `public/stone/` en gris por encima (`relief` en `themes.ts`), así que un tema nuevo no añade teselas.

| Tema | Globo | Fondo |
|---|---|---|
| Navegante (`navigator`) | Pergamino, con rosa de los vientos, barcos y monstruos marinos | Camarote de noche: cartas en la mesa y la luna sobre el mar |
| Forja (`forge`) | Roca volcánica con fronteras de lava | Cueva de columnas de basalto, coladas, lago de lava y ascuas |
| Ukiyo-e (`ukiyo`) | Papel y tinta azul | Estampa japonesa: olas, montaña nevada y sol rojo. Es el único tema claro |
| Aurora (`aurora`) | Hielo sobre un mar oscuro | Auroras, una cordillera de roca y nieve, un lago helado que las refleja y copos |
| Dunas (`dunes`) | Arena, con los mares secos | Dunas con ondas, riscos en la calima, un sol enorme, dos lunas y una caravana diminuta |

Hubo un tema Neón (ciudad futurista): Omar lo descartó porque no le convencía, y para ese aire ya está Holograma. También quitó del Espacio la estación y el telescopio.

Dunas es un homenaje a la ciencia ficción del desierto. El gusano y los ornitópteros son modelos de la comunidad que solo se ven en el equipo de Omar; en la interfaz, ni nombres ni logotipos de ninguna saga. Los adornos del globo están en `decor.ts` y solo se ven de lejos.

## Icono
El Atlas de bronce de la app, con un globo oscuro en las manos (autor y licencia, en `public/icon/LICENCIA.md`). En `public/icon/`, una pareja por tema (`holo` y `titan`): la normal y la `-small`, más de cerca, para 64 px o menos. La pestaña usa la pequeña: `titan` en los temas cálidos y `holo` en los demás (`setIcon` en `app/look.ts`). La web instalada y la app de escritorio llevan la de Titán: `npx tauri icon <PNG de 1024 px> -o src-tauri/icons` con la normal, y luego la pequeña en `32x32.png`, `64x64.png` y los tamaños pequeños de `icon.ico`.

## Cambio de tema

Es un viaje a otro mundo (`voyage.ts`). El de ahora se aleja entre estrellas hasta ser un punto, ahí se cambia el tema sin que se vea, y se llega al nuevo a su manera:
- **Espacio y los paisajes** (unos 2,4 s en total): aparece un punto del color del tema y el globo crece hasta su sitio, con el paisaje asomando detrás.
- **Holograma** (unos 2,8 s): se enciende el proyector y el globo se forma de abajo arriba, primero las líneas y luego el mapa.
- **Titán** (unos 5 s): una sala griega con columnas, estandartes rojos y puertas de bronce (`hall.ts`), Atlas entero en su pedestal, y la cámara avanza hasta el encuadre de siempre.

**Que no se pare.** Tres cosas lo congelaban la primera vez que se iba a un tema (hasta medio segundo), y no deben volver:
- *Compilar a la vez que se repinta la interfaz*: el navegador hace cola detrás de nuestros sombreadores. Por eso `prepareScenery` los pide al pulsar, mientras el globo se aleja, y el tema no se pone hasta que están.
- *Degradados de CSS con muchas paradas*: el navegador compila uno a medida la primera vez que asoma. El halo y la luz del globo se pintan en una imagen (`light` en `scenery.ts`), y el resplandor de Holograma, en el sombreador de su fondo.
- *Tramos sin nada que ver*: las estrellas no se paran nunca, y el globo nuevo crece desde el primer momento.

**Se adelanta trabajo.** Al abrir el panel Tema se compila el cielo del viaje (`warmSky`), y al apuntar a una tarjeta se prepara ese tema (`app/look.ts`): al pulsarla, casi siempre está listo.

Se mide con las cachés frías, que es como lo ve quien llega: con todo ya compilado no se nota nada.

La señal de «Dónde estoy» se quita al cambiar de tema (también con su mismo botón). Si se miraba algo de cerca, primero se sube y al final se vuelve al mismo sitio. Tocar el mapa o elegir otro tema lo termina en el acto; abrir y cerrar paneles, no. En el mapa plano solo hay un fundido, y con las animaciones reducidas en el sistema el cambio es instantáneo.

La sala es diseño propio: no copiar la de ningún videojuego. El pedestal (`PLINTH` en `hall.ts`) llega justo a los pies de la figura: si cambia una, hay que mover el otro. Si la figura no llega a tiempo, se llega entre estrellas.

## Añadir un tema

Añade también su forma de llegar en `voyage.ts` (sin hacer nada, llega entre estrellas: `toStars`).
1. Entrada en `THEMES` (`themes.ts`), y su nombre y de qué va, en una frase corta, en `themes` de cada idioma (`src/ui/locales/`).
2. Variables CSS en `styles.css`.
3. Si lleva escenario propio, añádelo en `scenery.ts` (`setScenery`).
4. Su fondo: un paisaje en `scenes.ts`, o algo más complejo en `backdrop.ts`; se apunta en `PAINTERS`. Sus modelos, si le hacen falta, en `SCENES` de `props.ts`.
5. Su captura: añádelo a `scripts/previews.mjs` y ejecútalo.
