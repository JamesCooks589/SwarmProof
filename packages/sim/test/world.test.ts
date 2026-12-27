import { describe, expect, it } from 'vitest';
import { Button, compileLevel, FIRST_LEVEL, FIRST_LEVEL_RUN, PLAYER, playRecording, Status, Tile, World, type Level, type Piece } from '../src/index.ts';

const { Left, Right, Jump } = Button;

/** A 20 by 12 room with a floor. The floor's top is at y = 10. */
function room(pieces: Piece[] = [], start = { x: 5, y: 9 }): Level {
  const tiles = Array.from({ length: 12 }, (_, y) => (y >= 10 ? '#' : '.').repeat(20));
  return { format: 1, name: 'Test', tiles, start, exit: { x: 18, y: 8 }, pieces };
}
const makeWorld = (pieces?: Piece[], start?: { x: number; y: number }): World => new World(compileLevel(room(pieces, start)));
const hold = (world: World, buttons: number, ticks: number): void => {
  for (let i = 0; i < ticks; i++) world.step(buttons);
};
function jumpHeight(holdTicks: number): number {
  const world = makeWorld();
  hold(world, 0, 5);
  const ground = world.y;
  let top = ground;
  for (let i = 0; i < 60; i++) {
    world.step(i < holdTicks ? Jump : 0);
    top = Math.min(top, world.y);
  }
  return ground - top;
}

describe('movement', () => {
  it('stands still on the floor', () => {
    const world = makeWorld();
    hold(world, 0, 60);
    expect(world.grounded).toBe(true);
    expect(world.y).toBe(10 - PLAYER.height);
  });

  it('jumps higher when jump is held longer', () => {
    expect(jumpHeight(60)).toBeGreaterThan(3);
    expect(jumpHeight(60)).toBeLessThan(3.5);
    expect(jumpHeight(2)).toBeLessThan(jumpHeight(60) / 2);
  });

  it('does not jump again until jump is released', () => {
    const world = makeWorld();
    hold(world, 0, 5);
    hold(world, Jump, 90);
    expect(world.grounded).toBe(true);
    hold(world, 0, 1);
    hold(world, Jump, 5);
    expect(world.grounded).toBe(false);
  });

  it('still jumps just after leaving a ledge, but not later', () => {
    for (const [wait, jumps] of [[2, true], [12, false]] as const) {
      const world = makeWorld([{ type: 'block', x: 4, y: 5, w: 3, h: 1 }], { x: 5, y: 4 });
      hold(world, 0, 5);
      while (world.grounded) world.step(Right);
      hold(world, Right, wait);
      world.step(Right | Jump);
      expect(world.vy < 0).toBe(jumps);
    }
  });

  it('jumps away from a wall', () => {
    const world = makeWorld([{ type: 'block', x: 7, y: 2, w: 1, h: 8 }]);
    hold(world, Right, 30);
    hold(world, Right | Jump, 15);
    world.step(Right);
    expect(world.wallRight).toBe(true);
    expect(world.grounded).toBe(false);
    world.step(Right | Jump);
    expect(world.vx).toBeLessThan(0);
    expect(world.vy).toBeLessThan(0);
  });

  it('never ends up inside a solid tile', () => {
    let seed = 1;
    const world = new World(compileLevel({ ...FIRST_LEVEL, pieces: FIRST_LEVEL.pieces.filter((p) => p.type !== 'spikes' && p.type !== 'saw') }));
    for (let i = 0; i < 20000 && world.status === Status.Alive; i++) {
      if (i % 7 === 0) seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      world.step((seed >>> 16) & 7);
      for (const x of [world.x, world.x + PLAYER.width - 1e-6]) {
        for (const y of [world.y, world.y + PLAYER.height - 1e-6]) {
          const tile = world.tileAt(Math.floor(x), Math.floor(y));
          expect(tile >= Tile.Solid && tile <= Tile.Bounce).toBe(false);
        }
      }
    }
  });
});

describe('pieces', () => {
  it('spikes kill', () => {
    const world = makeWorld([{ type: 'spikes', x: 8, y: 9, w: 1, h: 1, points: 'up' }]);
    hold(world, Right, 60);
    expect(world.status).toBe(Status.Dead);
  });

  it('a saw reaches a waiting player', () => {
    const world = makeWorld([{ type: 'saw', x1: 12, y1: 9.5, x2: 5, y2: 9.5, radius: 0.8, speed: 5 }]);
    hold(world, 0, 30);
    expect(world.status).toBe(Status.Alive);
    hold(world, 0, 90);
    expect(world.status).toBe(Status.Dead);
  });

  it('a bounce pad throws higher than a jump', () => {
    const world = makeWorld([{ type: 'bounce', x: 5, y: 10, w: 1 }], { x: 5, y: 8 });
    hold(world, 0, 15);
    let top = world.y;
    for (let i = 0; i < 40; i++) {
      world.step(0);
      top = Math.min(top, world.y);
    }
    expect(10 - PLAYER.height - top).toBeGreaterThan(jumpHeight(60) + 2);
  });

  it('ice makes stopping take longer', () => {
    const slide = (pieces: Piece[]): number => {
      const world = makeWorld(pieces, { x: 1, y: 9 });
      hold(world, Right, 50);
      const released = world.x;
      hold(world, 0, 20);
      return world.x - released;
    };
    expect(slide([{ type: 'ice', x: 0, y: 10, w: 20 }])).toBeGreaterThan(slide([]) * 2);
  });

  it('falling out of the level kills', () => {
    const level = room();
    level.tiles = level.tiles.map((row) => row.replaceAll('#', '.'));
    const world = new World(compileLevel(level));
    hold(world, Left, 120);
    expect(world.status).toBe(Status.Dead);
  });

  it('rejects pieces outside the grid', () => {
    expect(() => compileLevel(room([{ type: 'ice', x: 18, y: 10, w: 5 }]))).toThrow();
  });
});

it('the first level can be beaten, and the recording replays exactly', () => {
  const first = playRecording(FIRST_LEVEL, FIRST_LEVEL_RUN);
  expect(first.world.status).toBe(Status.Finished);
  expect(playRecording(FIRST_LEVEL, FIRST_LEVEL_RUN).fingerprint).toBe(first.fingerprint);
});
