/** Picks the few generations worth replaying, so a visitor can see how the swarm learned. */
import { Outcome, type AttemptResult } from './attempt.ts';
import type { Agent } from './evolution.ts';
import { GAME, ROUND } from './settings.ts';
import type { GenerationReport } from './training.ts';

export type Moment = 'first try' | 'breakthrough' | 'first through' | 'cracked' | 'best try';

export interface KeyGeneration {
  generation: number;
  /** Why it was kept. The most important reason. */
  moment: Moment;
  agents: Agent[];
  /** Index of the best agent. */
  best: number;
  finished: number;
  died: number;
  /** Tiles gained by the best agent. */
  progress: number;
}

type Candidate = Omit<KeyGeneration, 'moment'> & { gain: number };

const count = (results: AttemptResult[], outcome: number): number => results.filter((r) => r.outcome === outcome).length;

/** Give it every generation as training runs. It only holds on to the ones that might matter. */
export class KeyGenerationPicker {
  private first: Candidate | undefined;
  private furthest: Candidate | undefined;
  private firstThrough: Candidate | undefined;
  private cracked: Candidate | undefined;
  private jumps: Candidate[] = [];
  private readonly crackShare: number;

  constructor(crackShare: number = ROUND.crackShare) {
    this.crackShare = crackShare;
  }

  add({ generation, swarm, results, best, finished, phase }: GenerationReport): void {
    if (phase !== 'training') return;
    const progress = Math.max(...results.map((result) => result.progress));
    const gain = progress - (this.furthest?.progress ?? progress);
    const candidate: Candidate = { generation, agents: swarm.agents, best, finished, died: count(results, Outcome.Died), progress, gain };
    this.first ??= candidate;
    if (!this.furthest || gain > 0) this.furthest = candidate;
    if (finished && !this.firstThrough) this.firstThrough = candidate;
    if (finished >= swarm.agents.length * this.crackShare) this.cracked ??= candidate;
    if (gain >= ROUND.meaningfulProgress) {
      this.jumps.push(candidate);
      this.jumps.sort((a, b) => b.gain - a.gain);
      this.jumps.length = Math.min(this.jumps.length, GAME.keyGenerations);
    }
  }

  /** The chosen generations, in order. */
  pick(): KeyGeneration[] {
    const chosen = new Map<number, KeyGeneration>();
    const keep = (candidate: Candidate | undefined, moment: Moment): void => {
      if (!candidate || chosen.has(candidate.generation) || chosen.size >= GAME.keyGenerations) return;
      const { gain: _, ...rest } = candidate;
      chosen.set(candidate.generation, { ...rest, moment });
    };
    keep(this.cracked, 'cracked');
    keep(this.first, 'first try');
    if (!this.cracked && !this.firstThrough) keep(this.furthest, 'best try');
    keep(this.firstThrough, 'first through');
    for (const jump of this.jumps) keep(jump, 'breakthrough');
    return [...chosen.values()].sort((a, b) => a.generation - b.generation);
  }
}
