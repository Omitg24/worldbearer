// Lanza Vitest. VS Code abre la carpeta con la unidad en minúscula (p:\) y así Vitest se carga dos veces, una por cada
// forma de escribirla, y no arranca: aquí se le da siempre en mayúscula.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/^[a-z]:/, d => d.toUpperCase());
process.exit(spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' }).status ?? 1);
