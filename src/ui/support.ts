import { $ } from './dom';
import { T } from './i18n';

/**
 * Donaciones voluntarias, sin nada a cambio. Solo un enlace: dentro de la app no se carga nada de fuera.
 * El mismo del corazón de la columna (index.html), que en el móvil no cabe.
 */
export const supportHtml = () => `<h3>${T.support.title}</h3>
  <p>${T.support.note(text => `<a href="${$<HTMLAnchorElement>('#b-support').href}" target="_blank" rel="noopener noreferrer">${text}</a>`)}</p>`;
