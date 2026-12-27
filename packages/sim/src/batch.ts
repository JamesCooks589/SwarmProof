/** Runs a slice of a generation. This is the work a single worker does. */
import { Attempt, type AttemptLimits, type AttemptResult } from './attempt.ts';
import { randomBrain } from './brain.ts';
import { addWorld, FINGERPRINT_START } from './fingerprint.ts';
import type { CompiledLevel } from './level.ts';
import { agentSeed } from './random.ts';
import { ATTEMPT, PLAYER } from './settings.ts';

export interface GenerationSpec {
  gameSeed: number;
  round: number;
  generation: number;
  size: number;
  /** Also record a fingerprint of every tick, to compare machines. Slightly slower. */
  fingerprint?: boolean;
  limits?: AttemptLimits;
  /** Shifts where saws start. Only for experiments. */
  sawOffset?: number;
}

/**
 * Plays agents `start` to `end` (not included). `brains` holds just that slice.
 * Without it, each agent gets a random brain made from its own seed.
 */
export function runBatch(
  level: CompiledLevel,
  spec: GenerationSpec,
  start: number,
  end: number,
  brains?: Float32Array[],
): AttemptResult[] {
  const results: AttemptResult[] = [];
  for (let index = start; index < end; index++) {
    const weights = brains?.[index - start] ?? randomBrain(agentSeed(spec.gameSeed, spec.round, spec.generation, index));
    const attempt = new Attempt(level, weights, spec.limits ?? ATTEMPT, spec.sawOffset);
    let fingerprint = FINGERPRINT_START;
    while (attempt.outcome === 0) {
      attempt.step();
      if (spec.fingerprint) fingerprint = addWorld(fingerprint, attempt.world);
    }
    results.push({
      outcome: attempt.outcome,
      ticks: attempt.world.tick,
      progress: attempt.progress,
      progressTick: attempt.progressTick,
      endX: attempt.world.x + PLAYER.width / 2,
      endY: attempt.world.y + PLAYER.height / 2,
      fingerprint,
    });
  }
  return results;
}
