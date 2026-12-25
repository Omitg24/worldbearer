# Titán realista: Atlas en 3D y la Tierra de satélite

Aprobado por Omar el 25-12-2026.

**Para qué:** que al abrir la app parezca que una estatua de verdad sostiene tu mundo.

**Qué se ve**
- Tema Titán por defecto (quien ya tenga otro guardado lo conserva). Holograma y Limpio no cambian.
- El modelo 3D del Atlas Farnesio sustituye a la foto, sin su esfera tallada: en su sitio va el globo del mapa.
- Alejado del todo se ve a Atlas hasta la cintura, que se pierde en la sombra. Nunca entero.
- Mármol, luz cálida lateral, fondo casi negro. Dedos y cabeza tapan el globo donde toca, y dan sombra sobre él.
- Al arrastrar gira el mundo y Atlas se queda quieto. Al inclinar la vista, la figura acompaña un poco.
- De lejos la Tierra es una imagen de satélite; al acercarse se funde con el mapa de siempre.
- Al acercarse, Atlas se desvanece y deja de dibujarse.

**Límites:** nada nuevo sale a internet; no se redibuja la figura si la cámara no cambia; sin WebGL la app sigue funcionando sin figura.

**Enfoques:** (1) 3D en vivo con WebGL propio, **elegido**: tapa y sombrea bien con cualquier encuadre y no añade dependencias a la app; (2) three.js: lo mismo con medio mega más para una sola malla; (3) imágenes prerenderizadas: más barato, pero es otra foto y no acompaña al inclinar.

**Cambios pedidos después (25-12-2026):** la Tierra de satélite pasa al tema Limpio; en Titán el mundo es de la misma piedra que la figura; el globo mide lo mismo y está en el mismo sitio en todos los temas; gira solo hasta que se coge y sigue a los 5 segundos; botón de ubicación. El modelo es de Scan the World, CC BY-NC-SA.
