import { describe, expect, it } from 'vitest';
import { chooseShowcase } from './featured';

const park = (name: string, mid: [number, number]) => ({ name, mid });
// [lon, lat]. Algonquin and Killarney are within 500 km of Kitchener;
// Banff and Yosemite aren't.
const parks = [
  park('Algonquin', [-78.4, 45.6]),
  park('Banff', [-115.9, 51.5]),
  park('Killarney', [-81.4, 46.1]),
  park('Yosemite', [-119.5, 37.8]),
];
const kitchener: [number, number] = [-80.5, 43.45];
const pick = (at: [number, number] | null, day: number) => {
  const { park, near } = chooseShowcase(parks, at, day);
  return `${park.name}${near ? ' (near)' : ''}`;
};
const days = (at: [number, number] | null, n: number) => Array.from({ length: n }, (_, d) => pick(at, d));

describe('chooseShowcase', () => {
  it('rotates through every park when none is near', () => {
    expect(days(null, 5)).toEqual(['Algonquin', 'Banff', 'Killarney', 'Yosemite', 'Algonquin']);
  });

  it('alternates the nearby parks, nearest first, with the rotation', () => {
    expect(days(kitchener, 8)).toEqual([
      'Algonquin (near)', 'Algonquin (near)', // the rotation's Algonquin is near too
      'Killarney (near)', 'Banff',
      'Algonquin (near)', 'Killarney (near)',
      'Killarney (near)', 'Yosemite',
    ]);
  });

  it('handles days before the epoch', () => {
    expect(pick(kitchener, -1)).toBe('Yosemite');
    expect(pick(kitchener, -2)).toBe('Killarney (near)');
  });
});
