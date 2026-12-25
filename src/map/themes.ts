/**
 * Temas visuales. Un tema decide los colores del mapa (estilo de MapLibre), la atmósfera del globo,
 * los colores de la cronología y el "escenario" que rodea al globo (ver scenery.ts).
 *
 * Para añadir un tema: añade una entrada aquí, su CSS en styles.css ([data-theme="…"]) y, si lleva
 * escenario propio, su función en scenery.ts.
 */
export type ThemeId = 'hologram' | 'titan' | 'clean';

export interface Theme {
  id: ThemeId;
  name: string;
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
  };
  /** Colores de la cronología por tipo de movimiento */
  trace: { walk: string; car: string; train: string; flight: string; other: string; visit: string };
  scenery: 'hologram' | 'titan' | 'none';
}

export const THEMES: Record<ThemeId, Theme> = {
  hologram: {
    id: 'hologram',
    name: 'Holograma',
    map: {
      space: '#01080c',
      water: '#03141c',
      land: '#06303d',
      landcover: '#073845',
      border: 'rgba(120,240,255,0.85)',
      borderSub: 'rgba(120,240,255,0.30)',
      road: 'rgba(150,240,255,0.55)',
      roadMinor: 'rgba(150,240,255,0.22)',
      label: '#bff6ff',
      labelHalo: 'rgba(0,10,16,0.9)',
      atmosphere: 'rgba(41,231,255,0.55)',
    },
    // Colores cálidos sobre el cian: la cronología tiene que destacar sobre el holograma
    trace: { walk: '#ffe45c', car: '#ff9d1f', train: '#ff4f6d', flight: '#ff6bf0', other: '#ffcf8a', visit: '#fff4c2' },
    scenery: 'hologram',
  },
  titan: {
    id: 'titan',
    name: 'Titán',
    map: {
      space: '#0b0806',
      water: '#1b2328',
      land: '#5d4f3e',
      landcover: '#665643',
      border: 'rgba(236,214,170,0.75)',
      borderSub: 'rgba(236,214,170,0.25)',
      road: 'rgba(245,226,190,0.5)',
      roadMinor: 'rgba(245,226,190,0.2)',
      label: '#f4e6c8',
      labelHalo: 'rgba(20,14,8,0.9)',
      atmosphere: 'rgba(255,170,80,0.35)',
    },
    trace: { walk: '#ffd27a', car: '#ff8a3d', train: '#e8483a', flight: '#ffb3e6', other: '#f0c896', visit: '#fff0d0' },
    scenery: 'titan',
  },
  clean: {
    id: 'clean',
    name: 'Limpio',
    map: {
      space: '#0e1116',
      water: '#16202b',
      land: '#232c36',
      landcover: '#27313c',
      border: 'rgba(255,255,255,0.55)',
      borderSub: 'rgba(255,255,255,0.18)',
      road: 'rgba(255,255,255,0.35)',
      roadMinor: 'rgba(255,255,255,0.14)',
      label: '#e6ebf0',
      labelHalo: 'rgba(14,17,22,0.9)',
      atmosphere: 'rgba(160,190,220,0.25)',
    },
    trace: { walk: '#ffd84d', car: '#ff8c2b', train: '#ff4d6a', flight: '#d77bff', other: '#ffc98a', visit: '#ffffff' },
    scenery: 'none',
  },
};
