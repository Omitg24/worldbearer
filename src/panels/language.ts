import type { Panel } from '../app/shell';
import { LANG, LANGS, setLang, T, type Lang } from '../ui/i18n';

/** El idioma. Se llega desde Ajustes, y cada uno se llama como se dice en él: quien no entienda el que hay puesto encuentra el suyo */
export const languagePanel = (): Panel => ({
  title: T.settings.language, dock: 'settings',
  render: () => `<div id="langs" role="group" aria-label="${T.settings.language}">${Object.entries(LANGS).map(([id, name]) => `<button lang="${id}" data-lang="${id}" aria-pressed="${id === LANG}">${name}</button>`).join('')}</div>`,
  actions: { lang: id => setLang(id as Lang) },
});
