import type { Look } from '../app/look';
import type { Panel, Shell } from '../app/shell';
import { warmSky } from '../map/sky';
import { THEMES, type ThemeId } from '../map/themes';
import { credits } from '../ui/credits';
import { T } from '../ui/i18n';
import { prefs, reducedMotion } from '../ui/prefs';

/** Capturas de cada tema: scripts/previews.mjs */
const PREVIEW = import.meta.glob<string>('../assets/themes/*.webp', { eager: true, import: 'default' });
/** Cada tarjeta lleva `data-theme`, así que se pinta con los colores de su tema */
const themesHtml = (now: string) => `<div id="themes" role="group" aria-label="${T.page.theme}">${Object.values(THEMES).map(t =>
  `<button data-theme="${t.id}" aria-pressed="${t.id === now}"><img src="${PREVIEW[`../assets/themes/${t.id}.webp`]}" alt="" width="696" height="392"><span>${T.themes[t.id][0]}<small>${T.themes[t.id][1]}</small></span></button>`).join('')}</div>${credits()}`;

export const themePanel = (look: Look, shell: Shell): Panel => ({
  title: T.page.theme,
  render() { if (!reducedMotion()) warmSky(); return themesHtml(prefs.theme); },
  actions: { theme: id => { look.apply(id as ThemeId); return shell.show(null); } }, // cambiar es un viaje: que se vea entero,
});
