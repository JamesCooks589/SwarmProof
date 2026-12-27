/** Trains a swarm on one level until it cracks it and catches up, or gives up. */
import { Outcome, type AttemptResult } from './attempt.ts';
import { breed, scoreAttempt, startFamilies, type EvolutionSettings, type Swarm } from './evolution.ts';
import type { Level } from './level.ts';
import { PRACTICE_LEVELS, STARTER_LEVEL } from './levels.ts';
import { EVOLUTION, ROUND } from './settings.ts';

/** Plays every brain through the level, in order. Worker pools and plain loops both fit this. */
export type Evaluate = (brains: Float32Array[], round: number, generation: number) => Promise<AttemptResult[]> | AttemptResult[];

export interface GenerationReport {
  generation: number;
  swarm: Swarm;
  results: AttemptResult[];
  /** Index of the best agent. */
  best: number;
  finished: number;
  stalledFor: number;
  /** Generations left before the swarm gives up, if nothing improves. */
  givesUpIn: number;
  /** True once the swarm has been given extra time this round. */
  secondWind: boolean;
  phase: 'training' | 'catching up';
}

export type RoundSettings = { -readonly [K in keyof typeof ROUND]: number };

export interface RoundOptions {
  swarm: Swarm;
  round: number;
  evaluate: Evaluate;
  /** The warm-up is not allowed to give up, but still stops at `warmUpCap` so it cannot run forever. */
  warmUp?: boolean;
  evolution?: EvolutionSettings;
  limits?: RoundSettings;
  onGeneration?: (report: GenerationReport) => void | Promise<void>;
}

export interface RoundResult {
  cracked: boolean;
  /** Generations until enough agents finished, or until giving up. This is what the score counts. */
  generations: number;
  /** Generation in which the first agent finished, or 0 if none did. */
  firstFinish: number;
  catchUpGenerations: number;
  /** Whether the swarm needed extra time because its best agent got past the traps but got stuck. */
  secondWind: boolean;
  /** Longest run of generations without progress before cracking or giving up. */
  longestStall: number;
  progress: number;
  /** The swarm as it last played, ready for the next round. */
  swarm: Swarm;
  champion: Float32Array;
}

export async function trainRound(options: RoundOptions): Promise<RoundResult> {
  const { round, evaluate, warmUp = false, evolution = EVOLUTION, limits = ROUND, onGeneration } = options;
  const catchUpShare = warmUp ? limits.warmUpCatchUpShare : limits.catchUpShare;
  const catchUpGenerations = warmUp ? limits.warmUpCatchUpGenerations : limits.catchUpGenerations;
  let swarm = startFamilies(options.swarm);
  let furthest = -Infinity;
  let stalledFor = 0;
  let longestStall = 0;
  let crackedAt = 0;
  let firstFinish = 0;
  let mostFinished = 0;
  let secondWind = false;
  /** Generations without progress allowed right now. */
  let patience = limits.giveUpAfter;

  for (let generation = 1; ; generation++) {
    const results = await evaluate(swarm.agents.map((agent) => agent.brain), round, generation);
    const scores = results.map(scoreAttempt);
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
    const finished = results.filter((result) => result.outcome === Outcome.Finished).length;

    if (!crackedAt) {
      const reached = Math.max(...results.map((result) => result.progress));
      // Getting further counts as progress, and so does getting more agents through than ever before.
      const further = reached >= furthest + limits.meaningfulProgress;
      if (further) furthest = reached;
      if (further || finished > mostFinished) {
        stalledFor = 0;
        patience = limits.giveUpAfter;
      } else stalledFor++;
      const { outcome, ticks, progressTick } = results[best];
      const pastTheTraps = outcome !== Outcome.Died || ticks - progressTick >= limits.wanderTicks;
      if (stalledFor >= patience && !secondWind && !warmUp && limits.secondWind > 0 && pastTheTraps) {
        secondWind = true;
        patience += limits.secondWind;
      }
      mostFinished = Math.max(mostFinished, finished);
      longestStall = Math.max(longestStall, stalledFor);
    } else stalledFor = 0;

    const phase = crackedAt ? 'catching up' : 'training';
    await onGeneration?.({ generation, swarm, results, best, finished, stalledFor, givesUpIn: patience - stalledFor, secondWind, phase });

    if (finished && !firstFinish) firstFinish = generation;
    if (!crackedAt && finished >= swarm.agents.length * limits.crackShare) crackedAt = generation;
    const done = crackedAt
      ? finished >= swarm.agents.length * catchUpShare || generation - crackedAt >= catchUpGenerations
      : warmUp
        ? generation >= limits.warmUpCap
        : stalledFor >= patience || generation >= limits.generationCap;
    if (done) {
      return {
        cracked: crackedAt > 0,
        generations: crackedAt || generation,
        firstFinish,
        catchUpGenerations: crackedAt ? generation - crackedAt : 0,
        secondWind,
        longestStall,
        progress: furthest,
        swarm,
        champion: swarm.agents[best].brain,
      };
    }
    swarm = breed(swarm, scores, round, generation, stalledFor, evolution);
  }
}

export interface WarmUpOptions {
  swarm: Swarm;
  /** Gives the function that plays brains through a level. */
  evaluateOn: (level: Level) => Evaluate;
  evolution?: EvolutionSettings;
  limits?: RoundSettings;
  /** `lesson` is 0 on the starter level, then 1 and up for the practice courses. */
  onGeneration?: (report: GenerationReport, lesson: number, level: Level) => void;
}

/**
 * Everything that happens before round 1: learn the starter level from nothing,
 * then practise on courses with obstacles, then a quick return to the starter level.
 * The result describes learning the starter level, with the swarm as it is at the end.
 */
export async function trainWarmUp(options: WarmUpOptions): Promise<RoundResult> {
  const { evaluateOn, evolution = EVOLUTION, limits = ROUND, onGeneration } = options;
  const lastLesson = PRACTICE_LEVELS.length + 1;
  // The starter level must be learned, both at first and at the end. Practice courses may be failed.
  const mustPass = (lesson: number): boolean => lesson === 0 || lesson === lastLesson;
  const lessonOn = (swarm: Swarm, level: Level, lesson: number): Promise<RoundResult> =>
    trainRound({
      swarm,
      round: -lesson,
      warmUp: mustPass(lesson),
      evaluate: evaluateOn(level),
      evolution,
      limits: mustPass(lesson) ? limits : { ...limits, giveUpAfter: ROUND.giveUpAfter, secondWind: 0 },
      onGeneration: (report) => onGeneration?.(report, lesson, level),
    });

  const first = await lessonOn(options.swarm, STARTER_LEVEL, 0);
  let { swarm } = first;
  for (const [i, level] of PRACTICE_LEVELS.entries()) {
    const lesson = await lessonOn(swarm, level, i + 1);
    // A failed course is thrown away. Keeping it can make the swarm forget what it already knew.
    if (lesson.cracked) swarm = lesson.swarm;
  }
  const last = await lessonOn(swarm, STARTER_LEVEL, lastLesson);
  return { ...first, swarm: last.swarm, champion: last.champion };
}
