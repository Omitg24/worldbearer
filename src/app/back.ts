/**
 * El botón «atrás» del móvil cierra lo que haya abierto en vez de salir de la web. Al abrir algo se deja una marca en el
 * historial, y «atrás» se la gasta. La marca no se retira al cerrar con la cruz (retirarla es asíncrono y se pisaría con
 * lo siguiente que se abra): si entonces se pulsa «atrás», se sale de verdad, sin tener que pulsar dos veces.
 */
const MARK = 'worldbearer-open';
export interface Layer { open(): boolean; close(): void }

/** De lo que se cierra primero a lo último. `watch`: los elementos que aparecen al abrirse */
export function bindBack(layers: Layer[], watch: HTMLElement[]) {
  if (!matchMedia('(pointer:coarse)').matches) return; // con ratón, «atrás» es salir de la página
  const top = () => layers.find(l => l.open()), mark = () => { if (top() && !history.state?.[MARK]) history.pushState({ [MARK]: true }, ''); };
  const seen = new MutationObserver(mark);
  for (const el of watch) seen.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('popstate', () => {
    if (history.state?.[MARK]) return; // se ha ido hacia delante
    const l = top(); if (!l) return history.back();
    l.close(); mark();
  });
}
