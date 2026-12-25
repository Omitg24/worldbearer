import type { Messages } from './i18n';

/** Un fallo que se le puede contar a quien usa la app: viaja como código, también desde un worker, y se traduce al enseñarlo (`errorText`) */
export const fail = (code: keyof Messages['errors']) => new Error(code);
