import { expect, it } from 'vitest';
import { breed, compileLevel, createSwarm, EVOLUTION, Outcome, ROUND, runBatch, scoreAttempt, STARTER_LEVEL, SWARM, TEST_LEVELS, trainRound, trainWarmUp, type Level, type Piece, type AttemptResult, type Evaluate, type Swarm } from '../src/index.ts';
import { createNodePool } from '../../../tools/node-pool.ts';

const attempt = (over: Partial<AttemptResult>): AttemptResult => ({ outcome: Outcome.Died, ticks: 100, progress: 5, progressTick: 50, endX: 0, endY: 0, fingerprint: 0, ...over });
const bytes = (swarm: Swarm): Buffer => Buffer.concat(swarm.agents.map((a) => Buffer.from(a.brain.buffer, a.brain.byteOffset, a.brain.byteLength)));

it('scores finishing above everything, then speed, then distance', () => {
  const slowFinish = scoreAttempt(attempt({ outcome: Outcome.Finished, ticks: 1200, progress: 10 }));
  const fastFinish = scoreAttempt(attempt({ outcome: Outcome.Finished, ticks: 300, progress: 10 }));
  const far = scoreAttempt(attempt({ progress: 200, progressTick: 0 }));
  expect(fastFinish).toBeGreaterThan(slowFinish);
  expect(slowFinish).toBeGreaterThan(far);
  expect(far).toBeGreaterThan(scoreAttempt(attempt({ progress: 199, progressTick: 0 })));
});

it('keeps the best, adds newcomers, limits families and leaves the parents untouched', () => {
  const swarm = createSwarm(3);
  const before = bytes(swarm);
  const scores = swarm.agents.map((_, i) => (i === 7 ? 1000 : i % 50));
  const next = breed(swarm, scores, 1, 1, 0, EVOLUTION);
  expect(next.agents).toHaveLength(SWARM.size);
  expect(next.agents[0]).toBe(swarm.agents[7]);
  expect(next.agents.filter((agent) => agent.parents.length === 0 && agent.id >= SWARM.size)).toHaveLength(EVOLUTION.newcomers);
  expect(new Set(next.agents.map((agent) => agent.id)).size).toBe(SWARM.size);
  const family = next.agents.filter((agent) => agent.family === 7).length;
  expect(family).toBeLessThanOrEqual(SWARM.size * EVOLUTION.maxFamilyShare + EVOLUTION.elites);
  expect(bytes(swarm).equals(before)).toBe(true);
  expect(breed(swarm, scores, 1, 1, 99, EVOLUTION).agents.filter((a) => a.parents.length === 0 && a.id >= SWARM.size)).toHaveLength(EVOLUTION.stalledNewcomers);
});

it('trains to exactly the same swarm on a worker pool as in a plain loop', async () => {
  const source = TEST_LEVELS[0];
  const level = compileLevel(source);
  const spec = (round: number, generation: number) => ({ gameSeed: 5, round, generation, size: SWARM.size });
  const plain: Evaluate = (brains, r, g) => runBatch(level, spec(r, g), 0, brains.length, brains);
  const pool = createNodePool(4);
  pool.setLevel(source);
  try {
    const [a, b] = await Promise.all([
      trainRound({ swarm: createSwarm(5), round: 0, evaluate: plain }),
      trainRound({ swarm: createSwarm(5), round: 0, evaluate: (brains, r, g) => pool.run(spec(r, g), brains) }),
    ]);
    expect(a.cracked).toBe(true);
    expect(b.generations).toBe(a.generations);
    expect(bytes(b.swarm).equals(bytes(a.swarm))).toBe(true);
  } finally {
    pool.close();
  }
}, 30_000);

it('gives up when stuck, but not during the warm-up', async () => {
  const stuck: Evaluate = (brains) => brains.map(() => attempt({}));
  const tiny = () => createSwarm(1, 20);
  const evolution = { ...EVOLUTION, stalledNewcomers: 2, newcomers: 2 };
  const normal = await trainRound({ swarm: tiny(), round: 1, evaluate: stuck, evolution });
  expect(normal.cracked).toBe(false);
  expect(normal.generations).toBe(1 + ROUND.giveUpAfter);
  const warmUp = await trainRound({ swarm: tiny(), round: 0, evaluate: stuck, evolution, warmUp: true });
  expect(warmUp.generations).toBe(ROUND.warmUpCap);
});

it('gets a second wind only if its best agent got past the traps but got stuck, and only once', async () => {
  const evolution = { ...EVOLUTION, stalledNewcomers: 2, newcomers: 2 };
  const run = (evaluate: Evaluate) => trainRound({ swarm: createSwarm(1, 20), round: 1, evaluate, evolution });
  const died = await run((brains) => brains.map(() => attempt({ outcome: Outcome.Died })));
  expect(died).toMatchObject({ secondWind: false, generations: 1 + ROUND.giveUpAfter });
  // Dying long after its furthest point means it wandered off, so that is stuck too.
  const wandered = await run((brains) => brains.map(() => attempt({ outcome: Outcome.Died, ticks: 50 + ROUND.wanderTicks })));
  expect(wandered.secondWind).toBe(true);
  const stuck = await run((brains) => brains.map(() => attempt({ outcome: Outcome.Stalled })));
  expect(stuck).toMatchObject({ secondWind: true, generations: 1 + ROUND.giveUpAfter + ROUND.secondWind });
  // Progress during the second wind starts the normal count again, without another second wind.
  const moved = await run((brains, _round, generation) => brains.map(() => attempt({ outcome: Outcome.Stalled, progress: generation < 40 ? 5 : 9 })));
  expect(moved.generations).toBe(40 + ROUND.giveUpAfter);
});

it('keeps going while the swarm is still improving, up to the cap', async () => {
  const improving: Evaluate = (brains, _round, generation) => brains.map(() => attempt({ progress: generation }));
  const result = await trainRound({ swarm: createSwarm(1, 20), round: 1, evaluate: improving, evolution: { ...EVOLUTION, newcomers: 2 } });
  expect(result.generations).toBe(ROUND.generationCap);
});

it('learns the starter level', async () => {
  const level = compileLevel(STARTER_LEVEL);
  const evaluate: Evaluate = (brains, round, generation) => runBatch(level, { gameSeed: 3, round, generation, size: brains.length }, 0, brains.length, brains);
  expect((await trainRound({ swarm: createSwarm(3), round: 0, evaluate, warmUp: true })).cracked).toBe(true);
}, 30_000);

it('needs enough agents to finish, and counts a rising number of finishers as progress', async () => {
  // One more agent finishes every ten generations, from generation 1. The swarm has 100 agents, so 5 are needed.
  const evaluate: Evaluate = (brains, _round, generation) =>
    brains.map((_, i) => attempt(i < Math.ceil(generation / 10) ? { outcome: Outcome.Finished } : {}));
  const result = await trainRound({ swarm: createSwarm(1, 100), round: 1, evaluate });
  expect(result.firstFinish).toBe(1);
  expect(result.cracked).toBe(true);
  expect(result.generations).toBe(41);
});

it('leaves the warm-up able to finish the starter level, even with a distant saw', async () => {
  // This seed is from a real game. Its swarm fails practice courses, and once began round 1 unable to finish anything.
  const seed = 65662631;
  const pool = createNodePool(6);
  const evaluateOn = (level: Level): Evaluate => {
    pool.setLevel(level);
    return (brains, round, generation) => pool.run({ gameSeed: seed, round, generation, size: brains.length }, brains);
  };
  try {
    const { swarm } = await trainWarmUp({ swarm: createSwarm(seed), evaluateOn });
    const finishers = async (level: Level) =>
      (await evaluateOn(level)(swarm.agents.map((agent) => agent.brain), 0, 0)).filter((result) => result.outcome === Outcome.Finished).length;
    const normal = await finishers(STARTER_LEVEL);
    expect(normal).toBeGreaterThan(20);
    // A saw high above that touches nobody must not throw them off. It once stopped more than half.
    const saw: Piece = { type: 'saw', x1: 33, y1: 2, x2: 38, y2: 2, radius: 0.7, speed: 5 };
    expect(await finishers({ ...STARTER_LEVEL, pieces: [saw] })).toBeGreaterThan(normal * 0.75);
  } finally {
    pool.close();
  }
}, 60_000);
