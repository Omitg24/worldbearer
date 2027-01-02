/**
 * Español: el idioma de partida. Los demás archivos de esta carpeta tienen que llevar lo mismo, y si falta algo no compila.
 * Fechas, números y países no van aquí: los pone el navegador (ui/text.ts).
 */
export default {
  /** Lo que siempre está en la página (index.html) */
  page: {
    trips: 'Viajes', cronos: 'Cronos', year: 'Resumen', find: 'Buscar', add: 'Añadir', zen: 'Contemplar', theme: 'Tema', settings: 'Ajustes', support: 'Apoyar', supportTip: 'Apoyar el proyecto con una donación',
    sections: 'Secciones', findTip: 'Buscar un lugar', zenTip: 'Solo el globo, a pantalla completa', close: 'Cerrar', back: 'Volver',
    controls: 'Controles del mapa', out: 'Alejar', in: 'Acercar', me: 'Dónde estoy', meOff: 'Quitar mi posición', home: 'Ver el globo entero', flat: 'Mapa plano',
    player: 'Reproductor de Cronos', play: 'Reproducir', pause: 'Pausar', seek: 'Posición', speed: 'Velocidad',
    speedTip: 'Automático: los días en casa pasan volando; en los viajes, los traslados van rápido y los paseos, con calma',
    auto: 'Automático', autoSlow: 'Auto, lento', autoMid: 'Auto', autoFast: 'Auto, rápido', constant: 'Constante',
    streets: 'Por las calles', follow: 'Seguir el recorrido', remove: 'Quitar del mapa', drop: 'Suelta aquí tu cronología o tus viajes',
  },
  /** Cantidades: en singular y en plural */
  count: {
    trip: ['viaje', 'viajes'], country: ['país', 'países'], place: ['lugar', 'lugares'], day: ['día', 'días'], month: ['mes', 'meses'], night: ['noche', 'noches'],
    time: ['vez', 'veces'], away: ['día fuera', 'días fuera'], moving: ['día con recorridos', 'días con recorridos'],
    entry: ['entrada importada', 'entradas importadas'], found: ['viaje encontrado', 'viajes encontrados'], added: ['viaje añadido', 'viajes añadidos'],
  },
  modes: { walk: 'A pie o en bici', car: 'Coche o bus', train: 'Tren o metro', flight: 'Avión', other: 'Sin identificar' },
  themes: {
    titan: ['Titán', 'Un coloso de bronce carga con tu mundo'], hologram: ['Holograma', 'El mundo, proyectado en luz'],
    clean: ['Espacio', 'La Tierra real, vista desde un satélite'], navigator: ['Navegante', 'Un globo antiguo en el camarote de un barco'],
    forge: ['Forja', 'El mundo al rojo vivo sobre un yunque'], ukiyo: ['Ukiyo-e', 'Una estampa japonesa entre las olas'],
    aurora: ['Aurora', 'Noche polar bajo las auroras'], dunes: ['Dunas', 'Un planeta de arena con dos lunas'],
  },
  common: {
    more: (n: number) => ` y ${n} más`, range: (a: string | number, b: string | number) => `${a} a ${b}`,
    seeMap: 'Ver en el mapa', seeTimeline: 'Ver cronología', edit: 'Editar', editOf: (x: string) => `Editar ${x}`,
    sure: '¿Seguro? Pulsa otra vez', recapOf: (y: string | number) => `Resumen de ${y}`,
    addTrip: 'Añadir viaje', addHome: 'Añadir casa', importTimeline: 'Importar cronología',
  },
  hud: { months: (n: string) => `${n} de cronología`, intro: 'Tus viajes y tu cronología de Google Maps, sobre el mundo entero.' },
  trips: {
    places: 'Lugares', homes: 'Casas', show: 'Qué ver', noMatch: 'Nada coincide con la búsqueda.',
    none: 'Aún no hay viajes apuntados. Si tienes un archivo con ellos, impórtalo.', importTrips: 'Importar viajes',
    search: 'Buscar lugar, país o año', searchPlaces: 'Buscar lugar o país', noPlaces: 'Aquí verás cada sitio en el que has estado, agrupado por país.',
    homesNote: 'La ciudad en la que vivías en cada momento no cuenta como destino de tus viajes.',
    noHomes: 'Apunta dónde has vivido y desde cuándo. Se marca en el globo y en Cronos, y tu día a día deja de contar como viaje.',
    review: (n: string) => `Revisar ${n} en tu cronología`, noCoords: 'Ese viaje no tiene ningún lugar con coordenadas',
    noPoint: 'Esa casa no tiene un punto en el mapa: edítala y vuelve a elegir el sitio', noDates: 'Tu cronología no tiene datos de esas fechas',
  },
  homes: { since: (x: string) => `desde ${x}`, until: (x: string) => `hasta ${x}`, always: 'desde siempre', label: 'Casa: ', lived: 'has vivido aquí' },
  found: {
    title: 'Viajes encontrados', none: 'No queda ningún viaje por revisar.', back: 'Volver a mis viajes',
    habit: (L: string) => `No cuento las escapadas a ${L}: vas tan a menudo que parece parte de tu día a día. Si alguna fue un viaje, añádela a mano.`,
    intro: 'Son las veces que dormiste lejos de casa. Pulsa una para verla en Cronos, y añade solo las que quieras.',
    addAll: (n: number) => n > 1 ? `Añadir los ${n}` : 'Añadirlo', missing: (trip: string) => `${trip}: falta `,
    complete: 'Completar el viaje', add: 'Añadir a mis viajes', addOf: (x: string) => `Añadir ${x}`, dismiss: 'Descartar', dismissOf: (x: string) => `Descartar ${x}`,
    failed: (e: string) => `No se pudo buscar en tu cronología: ${e}`, noDates: 'No hay recorridos en esas fechas',
  },
  cronos: {
    empty: 'Importa tu cronología de Google Maps para volver a recorrer cualquier mes.', pick: 'Elige un mes, o pulsa un año para verlo entero.',
    seeYear: (y: number) => `Ver todo ${y}`, livedIn: (x: string) => `Vivías en ${x}`, none: 'No hay recorridos en ese periodo',
    home: 'En casa', daily: 'Día a día', stop: 'Parada', dayOf: (n: number, of: number) => `día ${n} de ${of}`,
  },
  year: {
    total: 'En total', away: 'Días fuera', topCountry: 'Tu país más repetido', topYear: 'Tu año más viajero',
    empty: 'Aquí verás cada año de un vistazo: viajes, países, kilómetros y una imagen para compartir.', importData: 'Importar mis datos',
    fresh: 'Por primera vez', far: 'Lo más lejos de casa', farAt: (x: string, km: string) => `${x}, a ${km} km`,
    moving: 'En movimiento', movingIn: (km: string, days: string) => `${km} km en ${days}`, prev: 'Año anterior', next: 'Año siguiente',
    save: 'Guardar imagen', share: 'Compartir', note: 'La imagen lleva los sitios a los que viajaste, pero no dónde vives ni tus recorridos.',
    noDraw: 'No se pudo dibujar el resumen', noShare: 'No se pudo compartir la imagen',
  },
  find: {
    hint: 'Ciudad, provincia o país', tip: 'Busca cualquier sitio del mundo. La búsqueda se hace en este equipo.', random: 'Llévame a un viaje al azar',
    been: (n: string) => `Has ido ${n}`, none: 'No encuentro ese sitio. Prueba con otro nombre.', noCountry: 'Ese país no está en el mapa',
    noTrips: 'Ningún viaje tiene lugares con coordenadas', failed: 'No se pudo cargar la lista de lugares.', country: 'País', region: 'Provincia',
  },
  import: {
    timeline: 'Cronología', pick: 'Elegir cronología', pickNote: 'El archivo .json que exporta Google Maps. También puedes soltarlo en la ventana.',
    how: 'Cómo conseguirla en el móvil',
    steps: ['Abre Google Maps, toca tu foto y entra en <b>Tu cronología</b>.', 'Abre el menú ⋮ y <b>Ajustes de ubicación y privacidad</b>.', 'Toca <b>Exportar datos de Cronología</b> y pasa el archivo a este equipo.'],
    local: 'Todo se procesa aquí. Tu cronología no se sube a ningún sitio.', file: 'Archivo de viajes y casas', exportTrips: 'Exportar viajes',
    fileNote: 'El archivo exportado tiene el mismo formato que el que importas, con todo lo que hayas añadido o corregido.',
    backup: 'Copia de seguridad', save: 'Guardar copia', restore: 'Restaurar copia',
    failed: (e: string) => `No se pudo importar: ${e}`, done: (n: string) => `Cronología importada: ${n}`, offer: (n: string) => `${n} en tu cronología. Está todo en Viajes`,
    stages: { read: 'Leyendo el archivo', sort: 'Ordenando por meses', timeline: 'Leyendo la cronología', points: 'Leyendo puntos GPS', save: 'Guardando en tu equipo' },
  },
  /** Lo que puede fallar, por su código (ui/errors.ts) */
  errors: {
    json: 'El archivo no es un JSON válido o está incompleto', unknown: 'No reconozco este archivo. Exporta la cronología desde Google Maps en el móvil',
    empty: 'El archivo no contiene ningún dato de cronología', trips: 'No es un archivo de viajes de Worldbearer', copy: 'No es una copia de Worldbearer', damaged: 'La copia está dañada',
    save: 'No se pudo guardar', worker: 'Algo ha fallado al procesar los datos', image: 'No se pudo crear la imagen',
  },
  form: {
    editTrip: 'Editar viaje', editHome: 'Editar casa', whereTrip: '¿Dónde estuviste?', whereHome: '¿Dónde vivías?', pick: 'Marcarlo en el mapa',
    year: 'Año', month: 'Mes', unknown: 'No lo sé', from: 'Desde el año', always: 'Siempre', to: 'Hasta el año', today: 'Hoy',
    cancel: 'Cancelar', save: 'Guardar', delTrip: 'Borrar este viaje', delHome: 'Borrar esta casa', name: 'Nombre del lugar', remove: (x: string) => `Quitar ${x}`,
    days: 'Días', daysIn: (x: string) => `Días en ${x}`, note: 'Nota', noteOf: (x: string) => `Nota de ${x}`,
    notListed: 'No aparece en la lista. Márcalo en el mapa y ponle nombre.', noList: 'No se ha podido cargar la lista de lugares. Márcalo en el mapa.',
    click: 'Haz clic en el mapa, en el sitio exacto', noCountry: 'No se ha podido saber en qué país está ese punto', deleted: 'Borrado', saved: 'Guardado',
    noPlace: 'Falta el lugar: búscalo arriba y elígelo de la lista.', noName: 'Hay un lugar sin nombre.', badYear: 'El año tiene que estar entre 1900 y 2100.',
    backwards: 'La fecha de salida es anterior a la de llegada.', noYear: 'Pon al menos el año.',
  },
  streets: {
    missing: (n: string) => `Faltan las calles de ${n} de este periodo. Descargarlas puede tardar bastante; mientras, puedes seguir usando la app.`,
    download: 'Descargar calles', later: 'Ahora no', stop: 'Parar', retry: 'Reintentar', leave: 'Dejarlo',
    downloading: 'Descargando las calles', placing: 'Colocando tus recorridos', monthOf: (n: number, of: number) => `. Mes ${n} de ${of}`,
    failed: 'No se han podido descargar las calles. El servidor de OpenStreetMap puede estar ocupado: lo ya descargado se queda guardado.',
    title: 'Tus recorridos, por las calles',
    ask: 'En vez de líneas rectas. Para eso se piden a los servidores de OpenStreetMap las calles de las zonas por las que pasaste: verán los recuadros del mapa, de unos 2 km, pero no tus recorridos ni las fechas.',
    each: 'Se hará con cada periodo que abras. Si es largo, se preguntará antes.',
  },
  locate: {
    here: 'Estás aquí', unsupported: 'Este equipo no permite saber la ubicación', denied: 'No tengo permiso para ver tu ubicación. Puedes darlo en los ajustes del navegador o del sistema',
    unknown: 'No se ha podido saber dónde estás. Comprueba que la ubicación está activada', slow: 'Tu ubicación está tardando demasiado. Prueba otra vez',
  },
  settings: {
    language: 'Idioma', access: 'Accesibilidad', size: 'Tamaño del texto', sizes: ['Normal', 'Grande', 'Muy grande'],
    calm: 'Reducir las animaciones', calmNote: 'El globo no gira solo y los cambios son directos.', contrast: 'Más contraste', contrastNote: 'Textos y bordes más marcados.',
    safe: 'Colores para daltonismo', safeNote: 'Los medios de transporte se distinguen mejor.', globe: 'Globo', rotate: 'Girar el globo cuando no lo toco',
    visited: 'Colorear los países y provincias visitados', streets: 'Recorridos por las calles',
    streetsNote: 'Descarga de OpenStreetMap las calles de las zonas por las que pasaste. Sus servidores ven esas zonas, de unos 2 km, pero no tus recorridos ni las fechas.',
    keyboard: 'Teclado',
    keys: [['V C N A', 'Viajes, Cronos, Añadir, Ajustes'], ['R B', 'Resumen, Buscar'], ['F', 'Contemplar el globo a pantalla completa'], ['Espacio', 'Reproducir o pausar'], ['T', 'Cambiar de tema'],
      ['U', 'Ver dónde estoy'], ['G', 'Ver el globo entero'], ['M', 'Cambiar entre globo y mapa plano'], ['Esc', 'Cerrar el panel']],
    data: 'Datos', wipe: 'Borrar todos mis datos de este equipo', wiped: 'Datos borrados',
  },
  install: {
    title: 'Aplicación', button: 'Instalar en este equipo', note: 'Se abre en su propia ventana y arranca también sin conexión.',
    how: 'Para tenerla como una app: en Chrome o Edge, menú del navegador e «Instalar»; en Safari, «Añadir al Dock» o «Añadir a pantalla de inicio».',
    also: (link: (text: string) => string) => `También hay ${link('programa para Windows, macOS y Linux')}.`, done: 'Worldbearer ya está instalada',
  },
  support: {
    title: 'Apoyar el proyecto',
    note: (link: (text: string) => string) => `Worldbearer es gratis. Si te gusta, puedes ${link('apoyarlo en GitHub Sponsors')}.`,
  },
  credits: {
    title: 'Autores de los modelos 3D', what: { atlas: 'Atlas', stand: 'Soporte del globo', anvil: 'Yunque', hammer: 'Martillo', torii: 'Torii' },
    item: (what: string, theme: string, title: string, by: string) => `${what} de ${theme}: ${title}, de ${by}`,
    license: (cc: string, haven: string) => `Con licencia ${cc}, adaptados para la app. Barco, candelabros y brújula: ${haven} (CC0).`,
  },
};
