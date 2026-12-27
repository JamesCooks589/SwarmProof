import { expect, it } from 'vitest';
import { compileLevel, FIRST_LEVEL, getRoute, levelWithTraps, STARTER_LEVEL, TEST_LEVELS, TRAP_LISTS, type Level } from '../src/index.ts';

const at = (level: Level, x: number, y: number) => {
  const compiled = compileLevel(level);
  return { route: getRoute(compiled), cell: y * compiled.width + x };
};

it('finds a route through every built-in level', () => {
  for (const level of [FIRST_LEVEL, STARTER_LEVEL, ...TEST_LEVELS, ...TRAP_LISTS.map((list) => levelWithTraps(list, 10))]) {
    const { route, cell } = at(level, level.start.x, level.start.y);
    expect(route.found, level.name).toBe(true);
    expect(route.distance[cell], level.name).toBeGreaterThan(10);
  }
});

it('goes the long way round when the short way is too high', () => {
  const level = TEST_LEVELS.find((l) => l.name === 'Too high')!;
  const { route, cell } = at(level, level.start.x, level.start.y);
  expect(route.directionX[cell]).toBeGreaterThan(0.9); // right, although the exit is up and left
  expect(route.distance[cell]).toBeGreaterThan(25); // the exit is only 7 tiles away in a straight line
});

it('says so when there is no way to jump there, and still gives a direction', () => {
  // The exit is on a high ledge that sticks out, with nothing to climb.
  const tiles = Array.from({ length: 22 }, (_, y) => (y >= 20 ? '#'.repeat(40) : y === 5 ? `${'.'.repeat(15)}##########${'.'.repeat(15)}` : '.'.repeat(40)));
  const level: Level = { ...STARTER_LEVEL, tiles, exit: { x: 20, y: 3 }, pieces: [{ type: 'spikes', x: 0, y: 0, w: 1, h: 20, points: 'right' }, { type: 'spikes', x: 39, y: 0, w: 1, h: 20, points: 'left' }] };
  const { route, cell } = at(level, 2, 19);
  expect(route.found).toBe(false);
  expect(route.distance[cell]).toBeGreaterThan(0);
});
