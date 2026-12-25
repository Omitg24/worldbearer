/**
 * Temas visuales. Un tema decide los colores del mapa (estilo de MapLibre), la atmósfera del globo,
 * los colores de la cronología y el "escenario" que rodea al globo (ver scenery.ts).
 *
 * Para añadir un tema: añade una entrada aquí, su CSS en styles.css ([data-theme="…"]) y, si lleva
 * escenario propio, su función en scenery.ts. El fondo de detrás va en backdrop.ts.
 */
export type ThemeId = 'titan' | 'hologram' | 'clean' | 'navigator' | 'forge' | 'ukiyo' | 'aurora' | 'dunes';

export interface Theme {
  id: ThemeId;
  name: string;
  /** De qué va, en una línea: sale bajo el título y en su tarjeta */
  about: string;
  /** Colores del mapa base */
  map: {
    space: string;      // fondo fuera del globo (se pinta en CSS, el lienzo del mapa es transparente)
    water: string;
    land: string;
    landcover: string;
    border: string;
    borderSub: string;
    road: string;
    roadMinor: string;
    label: string;
    labelHalo: string;
    atmosphere: string; // halo del globo
    glow?: string;      // resplandor de costas y fronteras
    coast?: string;     // línea de costa, si no es del color de las fronteras
    grid?: string;      // meridianos y paralelos
  };
  /** Colores de la cronología por tipo de movimiento */
  trace: { walk: string; car: string; train: string; flight: string; other: string; visit: string };
  /** Lugares visitados sobre el globo */
  place: string;
  /** Con cuánta fuerza se colorean los países visitados: de cerca, sobre el mapa, y de lejos, sobre el globo */
  visited: [near: number, far: number];
  /** El escenario (scenery.ts) y el fondo de detrás (backdrop.ts) */
  scenery: 'hologram' | 'titan' | 'space' | 'navigator' | 'forge' | 'ukiyo' | 'aurora' | 'dunes';
  /** Cómo se ve el mundo de lejos: de satélite o tallado en piedra (public/<nombre>/). De cerca, el mapa */
  globe?: 'earth' | 'stone';
  /** Con esto, la imagen del mundo no se ve tal cual: solo da relieve, en gris, a los colores del mapa */
  relief?: { opacity: number; contrast: number; light: [min: number, max: number] };
  /** Adornos sobre el globo (decor.ts) */
  decor?: 'sea';
  /** Tema claro: el texto es oscuro */
  light?: boolean;
  /** Escala de los nombres del mapa (ajuste de tamaño del texto) */
  text?: number;
}

export const DEFAULT_THEME: ThemeId = 'titan';

export const THEMES: Record<ThemeId, Theme> = {
  titan: {
    id: 'titan',
    name: 'Titán',
    about: 'Un coloso de bronce carga con tu mundo',
    map: {
      space: '#0b0806',
      water: '#523f28',
      land: '#96794f',
      landcover: '#876c46',
      border: 'rgba(58,36,20,0.7)',
      borderSub: 'rgba(58,36,20,0.35)',
      road: 'rgba(240,222,188,0.6)',
      roadMinor: 'rgba(240,222,188,0.3)',
      label: '#fff3d8',
      labelHalo: 'rgba(44,26,12,0.7)',
      atmosphere: 'rgba(255,170,80,0.35)',
      grid: 'rgba(48,28,14,0.22)', // incisiones en la piedra
    },
    trace: { walk: '#ffd27a', car: '#ff8a3d', train: '#e8483a', flight: '#ffb3e6', other: '#f0c896', visit: '#fff0d0' },
    place: '#ff8a3d',
    visited: [0.32, 0.5],
    scenery: 'titan',
    globe: 'stone',
  },
  hologram: {
    id: 'hologram',
    name: 'Holograma',
    about: 'El mundo, proyectado en luz',
    map: {
      space: '#01080c',
      water: '#02131b',
      land: '#062c37',
      landcover: '#083340',
      border: 'rgba(140,242,255,0.85)',
      borderSub: 'rgba(120,240,255,0.30)',
      road: 'rgba(150,240,255,0.55)',
      roadMinor: 'rgba(150,240,255,0.22)',
      label: '#bff6ff',
      labelHalo: 'rgba(0,10,16,0.9)',
      atmosphere: 'rgba(41,231,255,0.55)',
      glow: 'rgba(41,231,255,0.22)',
      grid: 'rgba(41,231,255,0.14)',
    },
    // Colores cálidos sobre el cian: la cronología tiene que destacar sobre el holograma
    trace: { walk: '#ffe45c', car: '#ff9d1f', train: '#ff4f6d', flight: '#ff6bf0', other: '#ffcf8a', visit: '#fff4c2' },
    place: '#ffd9a0',
    visited: [0.34, 0.34],
    scenery: 'hologram',
  },
  clean: {
    id: 'clean',
    name: 'Espacio',
    about: 'La Tierra real, vista desde un satélite',
    map: {
      space: '#03050a',
      water: '#121a24',
      land: '#33404e',
      landcover: '#384655',
      border: 'rgba(255,255,255,0.55)',
      borderSub: 'rgba(255,255,255,0.18)',
      road: 'rgba(255,255,255,0.35)',
      roadMinor: 'rgba(255,255,255,0.14)',
      label: '#e6ebf0',
      labelHalo: 'rgba(14,17,22,0.9)',
      atmosphere: 'rgba(160,190,220,0.25)',
    },
    trace: { walk: '#ffd84d', car: '#ff8c2b', train: '#ff4d6a', flight: '#d77bff', other: '#ffc98a', visit: '#ffffff' },
    place: '#ffc65c',
    visited: [0.34, 0.42],
    scenery: 'space',
    globe: 'earth',
  },
  navigator: {
    id: 'navigator',
    name: 'Navegante',
    about: 'Un globo antiguo en el camarote de un barco',
    map: {
      space: '#0d0906',
      water: '#c59a50',
      land: '#f0d391',
      landcover: '#d8c088',
      border: 'rgba(92,48,20,0.8)',
      borderSub: 'rgba(92,48,20,0.4)',
      road: 'rgba(120,60,28,0.6)',
      roadMinor: 'rgba(120,60,28,0.3)',
      label: '#3b2110',
      labelHalo: 'rgba(240,222,176,0.85)',
      atmosphere: 'rgba(255,196,110,0.35)',
      coast: 'rgba(74,38,16,0.95)',
      glow: 'rgba(110,62,26,0.3)',
      grid: 'rgba(92,52,24,0.28)',
    },
    trace: { walk: '#1f5f8b', car: '#a8321f', train: '#5b2a6e', flight: '#0f6b52', other: '#7a5230', visit: '#5a1a10' },
    place: '#a8321f',
    visited: [0.34, 0.42],
    scenery: 'navigator',
    globe: 'stone',
    relief: { opacity: 0.2, contrast: 0.35, light: [0.1, 1] },
    decor: 'sea',
  },
  forge: {
    id: 'forge',
    name: 'Forja',
    about: 'El mundo al rojo vivo sobre un yunque',
    map: {
      space: '#080303',
      water: '#5a1204',
      land: '#262120',
      landcover: '#2e2725',
      border: 'rgba(255,128,38,0.8)',
      borderSub: 'rgba(255,128,38,0.32)',
      road: 'rgba(255,170,90,0.5)',
      roadMinor: 'rgba(255,170,90,0.22)',
      label: '#ffe3c4',
      labelHalo: 'rgba(18,6,3,0.9)',
      atmosphere: 'rgba(255,96,24,0.5)',
      coast: 'rgba(255,164,60,0.95)',
      glow: 'rgba(255,84,16,0.4)',
    },
    trace: { walk: '#ffe66d', car: '#7fdbff', train: '#ff6b9a', flight: '#d9b3ff', other: '#f0d9c0', visit: '#ffffff' },
    place: '#ffc53d',
    visited: [0.3, 0.3],
    scenery: 'forge',
    globe: 'stone',
    relief: { opacity: 0.24, contrast: 0.6, light: [0, 0.62] },
  },
  ukiyo: {
    id: 'ukiyo',
    name: 'Ukiyo-e',
    about: 'Una estampa japonesa entre las olas',
    map: {
      space: '#e6d7b6',
      water: '#3d6a8f',
      land: '#f0e4c8',
      landcover: '#e2dcb4',
      border: 'rgba(28,42,72,0.75)',
      borderSub: 'rgba(28,42,72,0.35)',
      road: 'rgba(178,74,50,0.6)',
      roadMinor: 'rgba(90,84,90,0.35)',
      label: '#1a2744',
      labelHalo: 'rgba(248,240,220,0.9)',
      atmosphere: 'rgba(255,240,205,0.5)',
      coast: 'rgba(22,34,62,0.95)',
      glow: 'rgba(238,240,226,0.42)',
      grid: 'rgba(240,232,208,0.16)',
    },
    trace: { walk: '#d4540f', car: '#b3202a', train: '#6a2c91', flight: '#14213d', other: '#7a5a2a', visit: '#14213d' },
    place: '#c8402c',
    visited: [0.36, 0.42],
    scenery: 'ukiyo',
    globe: 'stone',
    relief: { opacity: 0.16, contrast: 0.2, light: [0.15, 1] },
    light: true,
  },
  aurora: {
    id: 'aurora',
    name: 'Aurora',
    about: 'Noche polar bajo las auroras',
    map: {
      space: '#03080f',
      water: '#0d3550',
      land: '#cfe4ec',
      landcover: '#bcd8e2',
      border: 'rgba(26,78,108,0.75)',
      borderSub: 'rgba(26,78,108,0.35)',
      road: 'rgba(30,96,130,0.55)',
      roadMinor: 'rgba(30,96,130,0.28)',
      label: '#0d2c40',
      labelHalo: 'rgba(232,246,250,0.85)',
      atmosphere: 'rgba(90,240,180,0.4)',
      coast: 'rgba(240,252,255,0.95)',
      glow: 'rgba(150,235,240,0.3)',
      grid: 'rgba(150,220,235,0.13)',
    },
    trace: { walk: '#c2410c', car: '#b3123f', train: '#6d28d9', flight: '#0f766e', other: '#6b4a2b', visit: '#7a1030' },
    place: '#e0457b',
    visited: [0.34, 0.4],
    scenery: 'aurora',
    globe: 'stone',
    relief: { opacity: 0.36, contrast: 0.45, light: [0.05, 0.95] },
  },
  dunes: {
    id: 'dunes',
    name: 'Dunas',
    about: 'Un planeta de arena con dos lunas',
    map: {
      space: '#120905',
      water: '#6b3215',
      land: '#d59a55',
      landcover: '#c98c48',
      border: 'rgba(72,30,12,0.75)',
      borderSub: 'rgba(72,30,12,0.35)',
      road: 'rgba(255,232,190,0.6)',
      roadMinor: 'rgba(255,232,190,0.3)',
      label: '#fff0d6',
      labelHalo: 'rgba(60,24,8,0.8)',
      atmosphere: 'rgba(255,160,80,0.4)',
      coast: 'rgba(250,205,140,0.6)',
      grid: 'rgba(60,24,8,0.14)',
    },
    trace: { walk: '#fff07a', car: '#4fd8ff', train: '#ff5470', flight: '#e0b0ff', other: '#ffe2bd', visit: '#ffffff' },
    place: '#2fb8e6',
    visited: [0.34, 0.4],
    scenery: 'dunes',
    globe: 'stone',
    relief: { opacity: 0.3, contrast: 0.5, light: [0.05, 0.85] },
  },
};
