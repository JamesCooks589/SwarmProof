/**
 * Replays a shared game exactly and says how each round ended.
 *   node tools/replay-game.ts path/to/code.txt
 */
import { readFileSync } from 'node:fs';
import {
  limitsIn, trainWarmUp, type Level,
  Attempt, compileLevel, createSwarm, levelInRound, Outcome, readGameCode, SIM_VERSION, trainingRound, trainRound, type RoundResult, type Swarm,
} from '@swarmproof/sim';
import { createNodePool } from './node-pool.ts';

const state = readGameCode(readFileSync(process.argv[2], 'utf8'));
if (state.simVersion !== SIM_VERSION) throw new Error(`This game is from version ${state.simVersion}, but this is version ${SIM_VERSION}`);

const ENDINGS = ['', 'died', 'finished', 'stopped making progress', 'ran out of time'];
const pool = createNodePool(8);
let swarm: Swarm = createSwarm(state.seed);
let current: Level | undefined;
try {
  for (const record of state.history) {
    const level = levelInRound(state, record.round);
    const evaluateOn = (source: Level) => (brains: Float32Array[], round: number, generation: number) => {
      if (source !== current) pool.setLevel((current = source));
      return pool.run({ gameSeed: state.seed, round, generation, size: brains.length }, brains);
    };
    const train = (retry: number): Promise<RoundResult> =>
      record.round === 0
        ? trainWarmUp({ swarm, evaluateOn })
        : trainRound({
        swarm,
        limits: limitsIn(record.round),
        round: trainingRound({ ...state, round: record.round, retry }),
        evaluate: evaluateOn(level),
      });
    // Games saved before retries were recorded may need a few guesses.
    const guesses = record.retry === undefined ? [0, 1, 2, 3, 4] : [record.retry];
    let result: RoundResult | undefined;
    for (const retry of guesses) {
      const tried = await train(retry);
      if (tried.generations === record.generations && tried.cracked === record.cracked) {
        result = tried;
        break;
      }
    }
    if (!result) throw new Error(`Round ${record.round} did not replay the same way`);

    const run = new Attempt(compileLevel(level), result.champion);
    while (run.outcome === Outcome.Running) run.step();
    const length = run.progress + run.bestDistance;
    console.log(
      `Round ${String(record.round).padStart(2)} ${(record.pieceName ?? 'Warm-up').padEnd(16)} ${record.cracked ? 'cracked ' : 'GAVE UP '} ` +
        `after ${String(record.generations).padStart(3)}. Best agent ${ENDINGS[run.outcome]} at ${(run.world.tick / 60).toFixed(1)} s, ` +
        `${Math.round((100 * run.progress) / length)}% of the way, at ${run.world.x.toFixed(1)}, ${run.world.y.toFixed(1)}`,
    );
    if (record.cracked) swarm = result.swarm;
  }
} finally {
  pool.close();
}
