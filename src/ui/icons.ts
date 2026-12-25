/** Iconos de trazo (24×24). Heredan el color del texto. */
const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  trips: svg('<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  cronos: svg('<path d="M6 3h12M6 21h12M7.5 3c0 5 9 6 9 9s-9 4-9 9M16.5 3c0 5-9 6-9 9s9 4 9 9"/>'),
  import: svg('<path d="M12 3v11M7.5 9.5 12 14l4.5-4.500M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>'),
  settings: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  theme: svg('<path d="M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.600-2.200-.6-1.800.4-3.300 2.400-3.300H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="7.500" cy="12" r=".8" fill="currentColor"/><circle cx="10" cy="7.500" r=".8" fill="currentColor"/><circle cx="15" cy="7.500" r=".8" fill="currentColor"/>'),
  add: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.5 3.5 3.5 14.5 0 18M12 3c-3.5 3.5-3.5 14.5 0 18"/>'),
  me: svg('<path d="M20 4 11.500 20.500l-1.800-7.200L2.500 11.500z"/>'),
  flat: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'),
  edit: svg('<path d="M4 20l1-4.5L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  play: svg('<path d="M8 5l11 7-11 7z" fill="currentColor"/>'),
  pause: svg('<path d="M8 5v14M16 5v14" stroke-width="4" stroke-linecap="butt"/>'),
  streets: svg('<path d="M5 21c0-6 3-6 6-8s4-4 4-10M3 13h5M13 13h8M11 21h8"/><circle cx="5" cy="21" r="1.5"/><circle cx="15" cy="3" r="1.5"/>'),
  year: svg('<path d="M4 20h16M7 20v-6M12 20V9M17 20V4"/>'),
  find: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.500 15.500 5 5"/>'),
  zen: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  follow: svg('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
};
