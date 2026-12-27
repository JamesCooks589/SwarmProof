import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { agentSeed, BrainRunner, compileLevel, FIRST_LEVEL, FIRST_LEVEL_RUN, INPUTS, randomBrain, runBatch, selfCheck, World } from '../src/index.ts';
import { createNodePool } from '../../../tools/node-pool.ts';

it('gives the same results with 1 worker and with several', async () => {
  const codes = await Promise.all(
    [1, 3, 5].map(async (workers) => {
      const pool = createNodePool(workers);
      try {
        return await selfCheck(pool, FIRST_LEVEL, FIRST_LEVEL_RUN);
      } finally {
        pool.close();
      }
    }),
  );
  expect(new Set(codes).size).toBe(1);
}, 60_000);

it('does not depend on how a generation is split up', () => {
  const level = compileLevel(FIRST_LEVEL);
  const spec = { gameSeed: 9, round: 2, generation: 3, size: 20, fingerprint: true };
  expect([...runBatch(level, spec, 0, 7), ...runBatch(level, spec, 7, 20)]).toEqual(runBatch(level, spec, 0, 20));
});

it('gives every agent its own seed', () => {
  const seeds = new Set<number>();
  for (let generation = 0; generation < 50; generation++) {
    for (let index = 0; index < 200; index++) seeds.add(agentSeed(1, 0, generation, index));
  }
  expect(seeds.size).toBeGreaterThan(9995); // a 32-bit seed may very rarely repeat
});

it('fills every brain input with a sensible number', () => {
  const runner = new BrainRunner();
  const world = new World(compileLevel(FIRST_LEVEL));
  const brain = randomBrain(4);
  for (let i = 0; i < 200; i++) {
    world.step(runner.decide(brain, world));
    expect(runner.inputs.length).toBe(INPUTS);
    for (const input of runner.inputs) expect(Math.abs(input)).toBeLessThan(4);
  }
});

it('uses nothing that can vary between browsers', () => {
  const folder = new URL('../src/', import.meta.url);
  for (const file of readdirSync(folder)) {
    const code = readFileSync(new URL(file, folder), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    const used = [...code.matchAll(/Math\.(\w+)/g)].map((match) => match[1]);
    for (const name of used) expect(['floor', 'ceil', 'round', 'min', 'max', 'imul', 'sqrt', 'abs']).toContain(name);
    expect(code).not.toMatch(/Date\.|performance\./);
  }
});
