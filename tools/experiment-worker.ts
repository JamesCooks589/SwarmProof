import { parentPort } from 'node:worker_threads';
import {
  compileLevel, createSwarm, levelWithTraps, Outcome, runBatch, STARTER_LEVEL, SWARM, TEST_LEVELS, TRAP_LISTS, trainRound,
  type Evaluate, type EvolutionSettings, type Level, type RoundSettings,
} from '@swarmproof/sim';

export interface Job {
  /** 'scratch' trains a new swarm straight on a finished ten-trap level. */
  kind: 'level' | 'game' | 'scratch';
  /** Index into TEST_LEVELS or TRAP_LISTS. */
  index: number;
  seed: number;
  evolution: EvolutionSettings;
  limits: RoundSettings;
}

export interface RoundSummary {
  name: string;
  cracked: boolean;
  generations: number;
  firstFinish: number;
  longestStall: number;
  progress: number;
  seconds: number;
}

export interface JobResult {
  rounds: RoundSummary[];
  /** Finishes by the swarm and by random brains, given the same number of attempts. Levels only. */
  swarmFinishes: number;
  randomFinishes: number;
  attempts: number;
  /** Share of agents finishing when saws start as trained, and when they start elsewhere. */
  saws?: { trained: number; moved: number; championMoved: number };
}

parentPort!.on('message', async (job: Job) => parentPort!.postMessage(await run(job)));

async function run({ kind, index, seed, evolution, limits }: Job): Promise<JobResult> {
  const result: JobResult = { rounds: [], swarmFinishes: 0, randomFinishes: 0, attempts: 0 };
  let swarm = createSwarm(seed);
  let champion: Float32Array | undefined;

  const train = async (source: Level, round: number, warmUp: boolean): Promise<boolean> => {
    const level = compileLevel(source);
    const evaluate: Evaluate = (brains, r, generation) =>
      runBatch(level, { gameSeed: seed, round: r, generation, size: brains.length }, 0, brains.length, brains);
    const started = performance.now();
    const outcome = await trainRound({
      swarm, round, evaluate, warmUp, evolution, limits,
      onGeneration: ({ finished }) => {
        result.swarmFinishes += finished;
        result.attempts += SWARM.size;
      },
    });
    swarm = outcome.swarm;
    champion = outcome.champion;
    const { cracked, generations, firstFinish, longestStall, progress } = outcome;
    result.rounds.push({ name: source.name, cracked, generations, firstFinish, longestStall, progress, seconds: (performance.now() - started) / 1000 });
    return cracked;
  };

  /** Replays the final swarm with the saws starting at 20 other points in their cycle. */
  const testSaws = (source: Level): void => {
    const level = compileLevel(source);
    const brains = swarm.agents.map((agent) => agent.brain);
    const share = (sawOffset: number, group: Float32Array[]): number =>
      runBatch(level, { gameSeed: seed, round: 0, generation: 0, size: group.length, sawOffset }, 0, group.length, group).filter(
        (attempt) => attempt.outcome === Outcome.Finished,
      ).length / group.length;
    const offsets = Array.from({ length: 20 }, (_, i) => 7 + i * 17);
    const average = (group: Float32Array[]) => offsets.reduce((sum, offset) => sum + share(offset, group), 0) / offsets.length;
    result.saws = { trained: share(0, brains), moved: average(brains), championMoved: champion ? average([champion]) : 0 };
  };

  if (kind === 'scratch') {
    const list = TRAP_LISTS[index];
    await train(levelWithTraps(list, list.traps.length), 0, false);
  } else if (kind === 'level') {
    await train(TEST_LEVELS[index], 0, false);
    if (result.rounds[0].cracked && TEST_LEVELS[index].name === 'Saws') testSaws(TEST_LEVELS[index]);
    const spec = { gameSeed: seed + 5000, round: 0, generation: 0, size: result.attempts };
    result.randomFinishes = runBatch(compileLevel(TEST_LEVELS[index]), spec, 0, result.attempts).filter(
      (attempt) => attempt.outcome === Outcome.Finished,
    ).length;
  } else {
    const list = TRAP_LISTS[index];
    let going = await train(STARTER_LEVEL, 0, true);
    for (let round = 1; going && round <= list.traps.length; round++) going = await train(levelWithTraps(list, round), round, false);
    if (going) testSaws(levelWithTraps(list, list.traps.length));
  }
  return result;
}
