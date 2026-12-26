# Hoja de ruta

Estado a 25 de diciembre de 2026 (primera versión del repo).

## Hecho
- [x] Proyecto Vite + TypeScript + MapLibre 5, compila y arranca.
- [x] Globo con proyección `globe` y estilo propio sobre OpenFreeMap (calles de todo el mundo al hacer zoom).
- [x] Tres temas intercambiables desde la columna (Titán, Holograma, Espacio) y cinco más (Navegante, Forja, Ukiyo-e, Aurora y Dunas), con tarjetas de vista previa, un fondo propio cada uno y modelos 3D donde tienen sentido.
- [x] Importar la cronología (Android, iOS, Takeout antiguo) en un worker; guardado por meses en IndexedDB; reimportar fusiona.
- [x] Cronos: elegir mes o año, ver tramos y visitas, reproducir con cámara que sigue y zoom por modo de transporte.
- [x] Lista de viajes agrupada por año, con "Ver en el mapa" y "Ver cronología".
- [x] Importar los viajes del prototipo; copia de seguridad (exportar y restaurar); borrar datos.
- [x] Descarga de calles por celdas desde Overpass, con caché.
- [x] App de escritorio con Tauri 2: funciona en Windows, con instaladores (sin firmar).
- [x] Rediseño: columna de herramientas, panel que empuja el mapa, lugares visitados sobre el globo, calendario y cinta de Cronos, mapa plano, atajos y versión móvil.
- [x] Viajes completos: añadir, editar y borrar con buscador de lugares sin conexión; lugares por país; dónde he vivido (globo, calendario y vida diaria); exportar en el mismo formato que se importa.
- [x] El globo se desenrolla en mapamundi y vuelve.
- [x] Los datos siguen al reabrir; en desarrollo, los de `private/` se cargan solos.
- [x] Titán con Atlas en 3D, el mundo tallado en piedra e icono nuevo; es el tema por defecto. Espacio, con la Tierra de satélite. El cambio entre temas va animado.
- [x] Botón para ver dónde estás (pide permiso de ubicación; no se guarda ni se envía).
- [x] Cronos con ritmo automático: los días en casa y la rutina pasan deprisa y los viajes, con calma. También velocidad constante.
- [x] Sin rectángulos: mar de base bajo las teselas que faltan y reintento de las que fallan (`docs/MAPA.md`).
- [x] Países y provincias españolas coloreados según las visitas; al pulsar uno, sus lugares.
- [x] Viajes encontrados en la cronología, para añadirlos o completar los apuntados.
- [x] Cronos: vuelos en arco con la cámara a su medida, y rótulo con la ciudad y el día del viaje.
- [x] Resumen del año, con imagen para guardar o compartir.
- [x] «Por las calles»: los recorridos de Cronos siguen las calles en vez de ir en línea recta, a petición y con permiso (`docs/MAPA.md`).
- [x] Ajustes de accesibilidad: tamaño del texto, animaciones, contraste y colores para daltonismo.
- [x] Resumen, Buscar y Contemplar en la columna; el tema y de qué va, bajo el título.
- [x] La web se instala como app y arranca sin conexión (el mapa de calles sí necesita red).
- [x] Flujos de GitHub preparados para publicar la web y los instaladores (sin estrenar).
- [x] Pruebas: Vitest (lógica) y Playwright (interfaz), con integración continua en GitHub Actions.
- [x] En español, inglés, francés, alemán, italiano y portugués de Brasil (`docs/ARQUITECTURA.md`, apartado Idiomas).
- [x] Código por capas, con una sección por archivo y una prueba que lo vigila (`docs/ARQUITECTURA.md`).
- [x] Automatizado: búsqueda de datos personales en cada push, dependencias al día y la versión en un solo sitio.
- [x] Donaciones voluntarias con GitHub Sponsors, sin nada a cambio: botón del repo (`.github/FUNDING.yml`) corazón en la columna y enlace en Ajustes (`src/ui/support.ts`).

## Siguiente (por orden)

1. **Visto bueno de Omar al rediseño** (`docs/TEMAS.md`, apartado Interfaz).
2. **Cronos fino**: filtros por modo y tooltip de visitas.
3. **Instaladores**: probar los de macOS y Linux, y decidir si se firman (el certificado cuesta dinero; sin él, el sistema avisa al instalar).
4. **GPU**: en el equipo de Omar, la app de escritorio usa la dedicada. Falta probar en un portátil con dos gráficas y avisar en la interfaz si el navegador dibuja por software (aceleración desactivada).
5. **Publicar**, sin dominio propio ni coste:
   1. Hacer público el repo (GitHub Pages gratis lo exige) y elegir «GitHub Actions» en Settings > Pages > Source.
   2. Subir `main`: cuando pasa CI, la web queda en `https://omitg24.github.io/worldbearer/`.
   3. Subir la etiqueta `v0.1.0` (las siguientes, con `npm version minor && git push --follow-tags`) y publicar el borrador de release con los instaladores.
   - Con el repo privado, la alternativa es Cloudflare Pages o Netlify, con `npm run build` y la carpeta `dist`.

## Ideas sueltas
- Ciudades con su nombre en francés, alemán, italiano y portugués: ahora salen con el internacional (`public/ciudades.tsv` solo trae además el español).
- Que alguien nativo repase las traducciones.
- Polo sur: en Titán se ve un disco oscuro y en Holograma una cuña (solo mirando desde abajo).
- Más botones: comparar dos años, mapa de calor de dónde pasas el tiempo, foto del globo para compartir, «un día como hoy», lista de sitios pendientes.
- Modo sin conexión con `.pmtiles`.
- Vídeo de un viaje reproducido.
