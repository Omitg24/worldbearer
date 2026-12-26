import { T } from './i18n';

/** Donaciones voluntarias, sin nada a cambio. Solo un enlace: dentro de la app no se carga nada de fuera */
const SPONSORS = 'https://github.com/sponsors/Omitg24';

export const supportHtml = () => `<h3>${T.support.title}</h3>
  <p>${T.support.note(text => `<a href="${SPONSORS}" target="_blank" rel="noopener noreferrer">${text}</a>`)}</p>`;
