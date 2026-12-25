/** Lo común para tocar la página */
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

/** Un aviso corto que se va solo */
let timer = 0;
export function toast(msg: string) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(timer); timer = window.setTimeout(() => t.classList.remove('on'), 3500);
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
