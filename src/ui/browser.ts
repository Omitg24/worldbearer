/** Desde qué se abre la app. Solo para dar las instrucciones que tocan: nada se guarda ni se envía */
const ua = navigator.userAgent;
/** Un iPad dice que es un Mac, pero con pantalla táctil */
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const android = /Android/.test(ua);
export const phone = ios || android;

const APPS: [RegExp, string][] = [[/Instagram/, 'Instagram'], [/Barcelona/, 'Threads'], [/FBAN|FBAV|FB_IAB/, 'Facebook'], [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'], [/Snapchat/, 'Snapchat'], [/Twitter/, 'X'], [/LinkedInApp/, 'LinkedIn']];
/** La app que ha abierto la web en su propio navegador, que guarda los datos aparte y a veces no deja elegir archivos */
export const insideApp = APPS.find(([re]) => re.test(ua))?.[1];
/** En Android, un enlace que abre esta misma página en el navegador del móvil */
export const outside = () => `intent://${location.host}${location.pathname}#Intent;scheme=${location.protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
/** Safari, y cualquier navegador en iPhone: borra lo guardado por una web que no se abre en 7 días de uso */
export const forgets = navigator.vendor.startsWith('Apple');
