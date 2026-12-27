/** The same check runs in Node, Chrome and Firefox. All of them must produce the same code. */
import type { AttemptResult } from './attempt.ts';
import { breed, createSwarm, scoreAttempt } from './evolution.ts';
import { addNumber, addWorld, FINGERPRINT_START, formatFingerprint } from './fingerprint.ts';
import { compileLevel, type Level, type Piece } from './level.ts';
import type { WorkerPool } from './pool.ts';
import { EVOLUTION, SIM_VERSION, SWARM } from './settings.ts';
import { World } from './world.ts';

/** Inputs stored as [buttons, how many ticks they are held]. */
export type InputRecording = [buttons: number, ticks: number][];

export function playRecording(level: Level, recording: InputRecording): { world: World; fingerprint: number } {
  const world = new World(compileLevel(level));
  let fingerprint = FINGERPRINT_START;
  for (const [buttons, ticks] of recording) {
    for (let i = 0; i < ticks; i++) {
      world.step(buttons);
      fingerprint = addWorld(fingerprint, world);
    }
  }
  return { world, fingerprint };
}

function combine(fingerprint: number, results: AttemptResult[]): number {
  for (const result of results) {
    fingerprint = addNumber(fingerprint, result.fingerprint);
    fingerprint = addNumber(fingerprint, result.outcome);
    fingerprint = addNumber(fingerprint, result.ticks);
  }
  return fingerprint;
}

/** A recorded finishing run, plus five generations of evolution, reduced to one short code. */
export async function selfCheck(pool: WorkerPool, level: Level, recording: InputRecording): Promise<string> {
  pool.setLevel(level);
  let code = addNumber(playRecording(level, recording).fingerprint, SIM_VERSION);
  let swarm = createSwarm(1);
  for (let generation = 1; generation <= 5; generation++) {
    const results = await pool.run(
      { gameSeed: 1, round: 0, generation, size: SWARM.size, fingerprint: true },
      swarm.agents.map((agent) => agent.brain),
    );
    code = combine(code, results);
    swarm = breed(swarm, results.map(scoreAttempt), 0, generation, 0, EVOLUTION);
  }
  return formatFingerprint(code);
}

/** A level where nothing can die, used to time the slowest possible generation. */
export function endlessLevel(level: Level): Level {
  return {
    ...level,
    name: 'Endless',
    tiles: level.tiles.map((row, y) => (y >= level.tiles.length - 2 ? '#'.repeat(row.length) : row)),
    // Saws stay, out of reach, so agents still pay the cost of looking for them.
    pieces: level.pieces.flatMap((piece): Piece[] => {
      if (piece.type === 'spikes') return [];
      if (piece.type === 'saw') return [{ ...piece, y1: -20, y2: -20 }];
      return [piece];
    }),
  };
}

export interface SpeedResult {
  /** Seconds per generation of 200 random brains, which mostly die or stall early. */
  typical: number;
  /** Seconds per generation when all 200 agents last the full 20 seconds. */
  slowest: number;
}

/** `now` is passed in because the simulation itself must not know about clocks. */
export async function measureSpeed(pool: WorkerPool, level: Level, now: () => number): Promise<SpeedResult> {
  const time = async (testLevel: Level, generations: number, endless: boolean): Promise<number> => {
    pool.setLevel(testLevel);
    const spec = {
      gameSeed: 2,
      round: 0,
      size: SWARM.size,
      ...(endless ? { limits: { maxTicks: 1200, stallTicks: 1200 } } : {}),
    };
    for (let generation = 0; generation < 3; generation++) await pool.run({ ...spec, generation }); // warm up
    const started = now();
    for (let generation = 0; generation < generations; generation++) await pool.run({ ...spec, generation });
    return (now() - started) / 1000 / generations;
  };
  return { typical: await time(level, 20, false), slowest: await time(endlessLevel(level), 10, true) };
}
