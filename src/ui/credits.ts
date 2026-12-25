import type { ThemeId } from '../map/themes';
import { T, type Messages } from './i18n';

/** Autores de los modelos 3D con licencia CC BY: hay que nombrarlos allí donde se ven. A juego con CREDITOS.md: [qué es, tema, título, autor, enlace] */
const MODELS: [keyof Messages['credits']['what'], ThemeId, string, string, string][] = [
  ['atlas', 'titan', 'Atlas holding the Earth', 'Wabbaboy', 'https://sketchfab.com/3d-models/atlas-holding-the-earth-32002a1de62b4b3face6dd55043b6cf6'],
  ['stand', 'navigator', 'Antique Globe', 'Matthew Collings', 'https://sketchfab.com/3d-models/antique-globe-78b47132c6be42bcb664545a69b380d9'],
  ['anvil', 'forge', 'Asset02 Medieval Anvil', 'Margot D.', 'https://sketchfab.com/3d-models/asset02-medieval-anvil-f6123f83e46345ccac727e35d91392ee'],
  ['hammer', 'forge', 'Old blacksmith hammers', 'CgRam', 'https://sketchfab.com/3d-models/old-blacksmith-hammers-8d2655738b2641d7b138b10d067ed7a7'],
  ['torii', 'ukiyo', 'Japanese Torii gate Game Asset', 'Bazylonator', 'https://sketchfab.com/3d-models/japanese-torii-gate-game-asset-e12d2fa1b2b94928b8b87cb7787e2462'],
  ['worm', 'dunes', 'Dune Sandworm', 'Wavebe', 'https://sketchfab.com/3d-models/dune-sandworm-8d4fe90ed22f4e4293b8cdfeb4968c0f'],
  ['flyer', 'dunes', 'Denis Villeneuve DUNE ornithopter + UV + rigged', 'razzie_mbessai', 'https://sketchfab.com/3d-models/denis-villeneuve-dune-ornithopter-uv-rigged-2167c358e08143aa83f44c626e54c881'],
];
const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

export const credits = () => `<details class="credits"><summary>${T.credits.title}</summary>
  <ul>${MODELS.map(([what, theme, title, by, url]) => `<li>${T.credits.item(T.credits.what[what], T.themes[theme][0], link(url, title), by)}</li>`).join('')}</ul>
  <p>${T.credits.license(link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), link('https://polyhaven.com/', 'Poly Haven'))}</p></details>`;
