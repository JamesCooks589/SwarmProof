/** Trains one swarm on the warm-up, then tries it on each of several nasty first traps. */
import { parentPort } from 'node:worker_threads';
import {
  compileLevel, createSwarm, runBatch, STARTER_LEVEL, trainRound, trainWarmUp, type Evaluate, type Level, type Piece, type RoundSettings,
} from '@swarmproof/sim';

export interface FirstTrapJob {
  seed: number;
  limits: RoundSettings;
}
export interface FirstTrapResult {
  warmUp: number;
  traps: { cracked: boolean; generations: number; longestStall: number }[];
}

/** Mild pieces, placed where they hurt. `solve` can beat all of them. The first is from a real game that was won in round 1. */
export const FIRST_TRAPS: Piece[] = [
  { type: 'spikes', x: 32, y: 17, w: 2, h: 1, points: 'up' },
  { type: 'spikes', x: 31, y: 13, w: 2, h: 1, points: 'up' },
  { type: 'saw', x1: 34.5, y1: 13.5, x2: 34.5, y2: 16.5, radius: 0.6, speed: 3 },
  { type: 'block', x: 30, y: 12, w: 2, h: 2 },
];

parentPort?.on('message', async ({ seed, limits }: FirstTrapJob) => {
  const evaluateOn = (source: Level): Evaluate => {
    const level = compileLevel(source);
    return (brains, round, generation) =>
      runBatch(level, { gameSeed: seed, round, generation, size: brains.length }, 0, brains.length, brains);
  };
  let warmUp = 0;
  const { swarm } = await trainWarmUp({ swarm: createSwarm(seed), evaluateOn, limits, onGeneration: () => void warmUp++ });
  const patient = { ...limits, giveUpAfter: 100, secondWind: 0 };
  const traps: FirstTrapResult['traps'] = [];
  for (const piece of FIRST_TRAPS) {
    const result = await trainRound({ limits: patient, swarm, round: 1, evaluate: evaluateOn({ ...STARTER_LEVEL, pieces: [piece] }) });
    traps.push({ cracked: result.cracked, generations: result.generations, longestStall: result.longestStall });
  }
  parentPort!.postMessage({ warmUp, traps } satisfies FirstTrapResult);
});
