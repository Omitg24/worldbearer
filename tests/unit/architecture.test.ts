import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';

// Las reglas de docs/ARQUITECTURA.md («Capas»): cada carpeta solo usa las de su altura o más abajo
const HEIGHT: Record<string, number> = { lib: 0, ui: 0, store: 0, map: 1, osm: 2, timeline: 2, trips: 2, app: 3, panels: 4, 'main.ts': 5 };
const files = readdirSync('src', { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => f.endsWith('.ts'));
const layer = (f: string) => f.split('/')[0];
/** Lo que importa cada archivo de los nuestros; sin contar lo que solo son tipos, que no existe al ejecutar */
const imports = new Map(files.map(f => [f, [...readFileSync('src/' + f, 'utf8').matchAll(/^import\s+(?!type\b)(?:([^;]*?)\s+from\s+)?'(\.[^'?]+)'/gm)]
  .filter(m => !/^\{\s*(type\s+\w+\s*,?\s*)+\}$/.test(m[1] ?? ''))
  .map(m => posix.join(posix.dirname(f), m[2]) + '.ts').filter(x => files.includes(x))]));

describe('arquitectura', () => {
  it('nadie depende de una capa más alta', () => {
    // los ajustes guardan qué tema está puesto, así que necesitan la lista de temas (solo datos)
    const allowed = new Set(['ui/prefs.ts > map/themes.ts']);
    const up = [...imports].flatMap(([f, L]) => L.filter(x => HEIGHT[layer(x)] > HEIGHT[layer(f)]).map(x => `${f} > ${x}`)).filter(x => !allowed.has(x));
    expect(up).toEqual([]);
    expect(files.filter(f => !(layer(f) in HEIGHT) && !f.endsWith('.d.ts'))).toEqual([]); // una carpeta nueva tiene que tener su sitio
  });

  it('no hay dependencias en círculo', () => {
    const done = new Set<string>(), loops: string[] = [];
    const walk = (f: string, path: string[]) => {
      if (path.includes(f)) { loops.push([...path.slice(path.indexOf(f)), f].join(' > ')); return; }
      if (done.has(f)) return;
      for (const x of imports.get(f)!) walk(x, [...path, f]);
      done.add(f);
    };
    for (const f of files) walk(f, []);
    expect(loops).toEqual([]);
  });

  it('las secciones no se conocen entre sí', () => {
    const between = [...imports].filter(([f]) => layer(f) === 'panels').flatMap(([f, L]) => L.filter(x => layer(x) === 'panels').map(x => `${f} > ${x}`));
    expect(between).toEqual(['panels/year.ts > panels/year-image.ts']); // la imagen es parte del resumen
  });
});
