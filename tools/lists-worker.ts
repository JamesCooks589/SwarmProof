/** Plays a fixed list of traps against one swarm until it gives up, and says how it ended. */
import { parentPort } from 'node:worker_threads';
import {
  Attempt, BRAIN, compileLevel, createSwarm, limitsIn, Outcome, ROUND, runBatch, STARTER_LEVEL, trainRound, trainWarmUp,
  type Evaluate, type Level, type Piece,
} from '@swarmproof/sim';

export interface ListJob {
  traps: Piece[];
  seed: number;
  sawRange: number;
  wanderTicks: number;
}

export interface ListResult {
  /** Rounds cracked before giving up. */
  cracked: number;
  survived: boolean;
  generations: number;
  secondWinds: number;
  secondWindsThatWorked: number;
  /** The swarm gave up although its best agent had got past the traps. */
  hollow: boolean;
}

parentPort!.on('message', async (job: ListJob) => parentPort!.postMessage(await play(job)));

async function play({ traps, seed, sawRange, wanderTicks }: ListJob): Promise<ListResult> {
  (BRAIN as { sawRange: number }).sawRange = sawRange;
  const limits = { ...ROUND, wanderTicks };
  const evaluateOn = (level: Level): Evaluate => {
    const compiled = compileLevel(level);
    return (brains, round, generation) => runBatch(compiled, { gameSeed: seed, round, generation, size: brains.length }, 0, brains.length, brains);
  };
  let { swarm } = await trainWarmUp({ swarm: createSwarm(seed), evaluateOn, limits });
  const result: ListResult = { cracked: 0, survived: true, generations: 0, secondWinds: 0, secondWindsThatWorked: 0, hollow: false };
  for (let round = 1; round <= traps.length; round++) {
    const level = { ...STARTER_LEVEL, pieces: traps.slice(0, round) };
    const trained = await trainRound({ swarm, round, evaluate: evaluateOn(level), limits: limitsIn(round, limits) });
    result.generations += trained.generations;
    if (trained.secondWind) result.secondWinds++;
    if (trained.cracked) {
      result.cracked++;
      if (trained.secondWind) result.secondWindsThatWorked++;
      swarm = trained.swarm;
      continue;
    }
    const run = new Attempt(compileLevel(level), trained.champion);
    while (run.outcome === Outcome.Running) run.step();
    result.hollow = run.outcome !== Outcome.Died || run.world.tick - run.progressTick >= ROUND.wanderTicks;
    result.survived = false;
    break;
  }
  return result;
}
