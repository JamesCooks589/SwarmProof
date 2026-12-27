import { beforeAll, describe, expect, it } from 'vitest';
import {
  Attempt, compileLevel, createSwarm, levelFrom, Outcome, PROOF, proofStart, STARTER_LEVEL, Status, trainRound, World, type Level, type Piece,
} from '../src/index.ts';
import { createNodePool } from '../../../tools/node-pool.ts';

describe('proof run', () => {
  let champion: Float32Array;
  beforeAll(async () => {
    const pool = createNodePool(6);
    pool.setLevel(STARTER_LEVEL);
    const evaluate = (brains: Float32Array[], round: number, generation: number) => pool.run({ gameSeed: 3, round, generation, size: brains.length }, brains);
    try {
      ({ champion } = await trainRound({ swarm: createSwarm(3), round: 0, evaluate, warmUp: true }));
    } finally {
      pool.close();
    }
  }, 30_000);

  const withPieces = (...pieces: Piece[]): Level => ({ ...STARTER_LEVEL, pieces });
  const harmless: Piece = { type: 'block', x: 20, y: 4, w: 2, h: 1 };

  /** What must be true wherever it starts: the agent stood there, and a person can wait there for ever. */
  const expectFair = (level: Level) => {
    const start = proofStart(level, champion);
    const run = new Attempt(compileLevel(level), champion);
    while (run.world.tick < start.tick) run.step();
    expect(run.outcome).toBe(Outcome.Running);
    expect(Math.abs(run.world.x - start.x)).toBeLessThan(1);
    const world = new World(compileLevel(levelFrom(level, start)), start.tick);
    for (let i = 0; i < 1200; i++) world.step(0);
    expect(world.status).toBe(Status.Alive);
    return start;
  };

  it('starts on the way to the newest trap, not at the very start', () => {
    const start = expectFair(withPieces({ type: 'spikes', x: 14, y: 13, w: 4, h: 1, points: 'up' }));
    expect(start.y).toBeLessThan(14); // on the upper floor
    expect(start.x).toBeGreaterThanOrEqual(18 + PROOF.trapMargin - 1);
  });

  it('starts at the beginning if the newest trap is the first thing in the way', () => {
    const start = expectFair(withPieces(harmless, { type: 'spikes', x: 7, y: 19, w: 2, h: 1, points: 'up' }));
    expect(start.x).toBeLessThan(6);
    expect(start.y).toBe(19);
  });

  it('is not put off by running underneath the newest trap', () => {
    for (const x of [8, 20, 26]) {
      const start = expectFair(withPieces(harmless, { type: 'block', x, y: 1, w: 1, h: 13 }));
      expect(start.x, `wall at ${x}`).toBeGreaterThan(x);
    }
  });

  it('never starts right beside the exit, even if the swarm passed the trap and gave up there', () => {
    const start = expectFair(withPieces(harmless));
    expect(start.x).toBeGreaterThan(STARTER_LEVEL.exit.x + PROOF.exitMargin - 2);
  });

  it('never starts in the path of a saw', () => {
    const start = expectFair(withPieces({ type: 'saw', x1: 18, y1: 13.3, x2: 30, y2: 13.3, radius: 0.7, speed: 5 }));
    expect(start.x < 17 || start.x > 30 || start.y > 14).toBe(true);
  });
});
