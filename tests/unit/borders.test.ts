import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Zones = { features: { properties: { id: string; prov: 0 | 1 }; geometry: { coordinates: number[][][][] } }[] };
const read = (f: string): Zones => JSON.parse(readFileSync(`public/${f}.json`, 'utf8'));
const points = (cc: string) => read(`fronteras/${cc}`).features.find(f => f.properties.id === cc)!.geometry.coordinates.flat(2).map(String);

describe('fronteras de cerca', () => {
  it('están todos los países y provincias del mapa de lejos', () => {
    const ids = read('paises').features.map(f => f.properties.id), countries = ids.filter(id => !id.includes('-'));
    expect(countries.filter(cc => !existsSync(`public/fronteras/${cc}.json`))).toEqual([]);
    expect(read('fronteras/ES').features.map(f => f.properties.id).sort()).toEqual(ids.filter(id => id.startsWith('ES')).sort());
  });

  it('dos vecinos comparten la misma línea, sin rendijas', () => {
    const spain = new Set(points('ES'));
    for (const cc of ['PT', 'FR', 'AD']) expect(points(cc).filter(p => spain.has(p)).length, cc).toBeGreaterThan(50);
  });
});
