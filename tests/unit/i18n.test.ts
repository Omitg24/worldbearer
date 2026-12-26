import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS, type Messages } from '../../src/ui/i18n';
import es from '../../src/ui/locales/es';

// Que no falte ninguna frase lo mira TypeScript (`satisfies Messages`); aquí, que las que hay digan todo lo que tienen que decir
const all = Object.fromEntries(await Promise.all(Object.keys(LANGS).map(async l => [l, (await import(`../../src/ui/locales/${l}.ts`)).default as Messages])));
/** Cada texto con su camino; las frases con huecos, rellenas con 71, 72… */
function flat(o: unknown, at = ''): [string, string][] {
  if (typeof o === 'string') return [[at, o]];
  if (typeof o === 'function') return [[at, ['.install.also', '.support.note'].includes(at) ? o((s: string) => `<a>${s}</a>`) : o(71, 72, 73, 74)]];
  return Object.entries(o as object).flatMap(([k, v]) => flat(v, `${at}.${k}`));
}
const holes = (s: string) => (s.match(/7[1-4]|<\/?\w+>/g) ?? []).sort();

describe('idiomas', () => {
  it('hay un archivo por idioma', () => expect(readdirSync('src/ui/locales').sort()).toEqual(Object.keys(LANGS).map(l => `${l}.ts`).sort()));

  const base = new Map(flat(es));
  it.each(Object.keys(LANGS))('%s: están todas las frases, con sus huecos y su formato', l => {
    const mine = flat(all[l]);
    expect(mine.map(([k]) => k).sort()).toEqual([...base.keys()].sort());
    for (const [k, s] of mine) { expect(s.trim(), k).not.toBe(''); expect(holes(s), k).toEqual(holes(base.get(k)!)); }
  });

  it('los textos de index.html existen y no queda ninguno escrito a mano', () => {
    const html = readFileSync('index.html', 'utf8').replace(/<!--.*?-->/gs, ''), body = html.slice(html.indexOf('<body'));
    const used = [...body.matchAll(/data-(?:t|tip|label)="(\w+)"/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter(k => !(k in es.page))).toEqual([]);
    expect(body.match(/\s(title|aria-label|label|placeholder)="/g)).toBeNull();
    expect([...body.matchAll(/>([^<>]*\p{L}{3,}[^<>]*)</gu)].map(m => m[1].trim())).toEqual(['Atlas']);
  });
});
