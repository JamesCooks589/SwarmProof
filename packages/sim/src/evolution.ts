/**
 * The evolution itself: a plain genetic algorithm.
 *
 * Each generation, every agent tries the level and gets a score. The best few
 * are kept unchanged. The rest are replaced by slightly altered copies of
 * parents chosen in small contests. Nothing tells an agent what it did wrong.
 */
import type { AttemptResult } from './attempt.ts';
import { INPUTS, randomBrain } from './brain.ts';
import { Outcome } from './attempt.ts';
import { agentSeed, createRandom } from './random.ts';
import { ATTEMPT, BRAIN, EVOLUTION, SWARM } from './settings.ts';

export type EvolutionSettings = { -readonly [K in keyof typeof EVOLUTION]: number };

export interface Agent {
  /** Never reused within a game. */
  id: number;
  /** Ids of the agents it was copied from. Empty for newcomers. */
  parents: number[];
  /** The agent this line started from at the beginning of the round. */
  family: number;
  brain: Float32Array;
}

export interface Swarm {
  gameSeed: number;
  nextId: number;
  agents: Agent[];
}

export function createSwarm(gameSeed: number, size: number = SWARM.size): Swarm {
  const agents = Array.from({ length: size }, (_, id): Agent => {
    return { id, parents: [], family: id, brain: randomBrain(agentSeed(gameSeed, -1, 0, id)) };
  });
  return { gameSeed, nextId: size, agents };
}

/** At the start of a round every agent founds its own family, so the screen can show who takes over. */
export function startFamilies(swarm: Swarm): Swarm {
  return { ...swarm, agents: swarm.agents.map((agent) => ({ ...agent, family: agent.id })) };
}

/** Finishing always beats not finishing. Faster finishes are better, and so is getting further. */
export function scoreAttempt(result: AttemptResult): number {
  if (result.outcome === Outcome.Finished) return 1000 + (ATTEMPT.maxTicks - result.ticks) / 60;
  // The time part is worth less than a tile. It only separates agents that got equally far.
  return result.progress + 0.5 * (1 - result.progressTick / ATTEMPT.maxTicks);
}

/** Builds the next generation. `stalledFor` is how many generations have passed without progress. */
export function breed(
  swarm: Swarm,
  scores: readonly number[],
  round: number,
  generation: number,
  stalledFor: number,
  settings: EvolutionSettings,
): Swarm {
  const { agents, gameSeed } = swarm;
  const size = agents.length;
  const stalled = stalledFor >= settings.stallAfter;
  const mutationRate = settings.mutationRate * (stalled ? settings.stalledMutationBoost : 1);
  const newcomers = stalled ? settings.stalledNewcomers : settings.newcomers;

  const ranked = agents.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const next: Agent[] = ranked.slice(0, settings.elites).map((i) => agents[i]);

  const familyLimit = Math.ceil((size - next.length) * settings.maxFamilyShare);
  const parentsUsed = new Map<number, number>();

  let nextId = swarm.nextId;
  for (let slot = next.length; slot < size; slot++) {
    // Each child has its own random numbers, so results never depend on the order of work.
    const seed = agentSeed(gameSeed, round, generation, slot);
    const id = nextId++;
    if (slot >= size - newcomers) {
      next.push({ id, parents: [], family: id, brain: randomBrain(seed) });
      continue;
    }

    const random = createRandom(seed);
    const pick = (): Agent => {
      let winner = -1;
      for (let i = 0; i < settings.tournament; i++) {
        const rival = Math.floor(random() * size);
        const full = (parentsUsed.get(agents[rival].family) ?? 0) >= familyLimit;
        if (!full && (winner < 0 || scores[rival] > scores[winner])) winner = rival;
      }
      return agents[winner < 0 ? Math.floor(random() * size) : winner];
    };
    const parent = pick();
    parentsUsed.set(parent.family, (parentsUsed.get(parent.family) ?? 0) + 1);
    const brain = parent.brain.slice();
    const parents = [parent.id];
    if (settings.crossoverRate > 0 && random() < settings.crossoverRate) {
      const other = pick();
      if (other !== parent) {
        crossOver(brain, other.brain, random);
        parents.push(other.id);
      }
    }
    mutate(brain, random, mutationRate, settings.mutationSize);
    next.push({ id, parents, family: parent.family, brain });
  }
  return { gameSeed, nextId, agents: next };
}

/** Nudges a random few weights. Some children get tiny nudges and others large ones. */
function mutate(brain: Float32Array, random: () => number, rate: number, size: number): void {
  const scale = random();
  const childSize = size * 3 * scale * scale; // averages out at `size`
  for (let i = 0; i < brain.length; i++) {
    if (random() < rate) brain[i] += (random() + random() + random() - 1.5) * 2 * childSize;
  }
}

/** Takes whole hidden units from the other parent, since a unit only makes sense with all its weights. */
function crossOver(brain: Float32Array, other: Float32Array, random: () => number): void {
  const unit = INPUTS + 1;
  for (let h = 0; h < BRAIN.hidden; h++) {
    if (random() < 0.5) brain.set(other.subarray(h * unit, (h + 1) * unit), h * unit);
  }
}
