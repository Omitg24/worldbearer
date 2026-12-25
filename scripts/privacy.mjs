// Que no se cuele ningún dato personal en el repo: mira los archivos que git sigue (o los que se le pasen) y falla si
// alguno parece una cronología, un archivo de viajes, una copia, una clave o lleva un correo personal.
//   npm run privacy
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

const NAMES = /^(cronolog|timeline.*\.json|records.*\.json|location-history|worldbearer-copia|atlas-viajes)|^\.env(?!\.example)|\.(pem|key|jks|keystore|kml|gpx)$/i;
const CONTENT = [
  // los nombres de los campos salen en el código que los lee; en un JSON son los datos
  [/"(semanticSegments|timelineObjects|timelinePath|latitudeE7|placeVisit)"\s*:/, 'parece una cronología de Google', /\.json$/i],
  [/"k"\s*:\s*"(city|region|home)"/, 'parece un archivo de viajes', /\.json$/i],
  [/\bChIJ[\w-]{23}\b/, 'lleva identificadores de sitios de Google', /./],
  [/[\w.+-]+@(gmail|hotmail|outlook|yahoo|icloud|live)\.\w+/i, 'lleva un correo personal', /./],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_\w{36}\b/, 'lleva una clave', /./],
];
const given = process.argv.slice(2);
const files = given.length ? given : execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const bad = [];
for (const f of files) {
  if (/(^|\/)private\//.test(f)) bad.push(`${f}: está en private/`);
  if (NAMES.test(basename(f)) && !/\.(ts|md)$/.test(f)) bad.push(`${f}: por el nombre, es un dato personal o una clave`);
  if (!statSync(f, { throwIfNoEntry: false })?.isFile()) continue;
  const b = readFileSync(f); if (b.subarray(0, 4000).includes(0)) continue; // binario
  const text = b.toString('utf8');
  for (const [re, why, where] of CONTENT) if (where.test(f) && re.test(text)) bad.push(`${f}: ${why}`);
}
if (bad.length) { console.error(`No subas esto:\n  ${bad.join('\n  ')}`); process.exit(1); }
console.log(`${files.length} archivos revisados: ningún dato personal.`);
