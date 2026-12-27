/** One agent's try at a level, from the start until it dies, finishes, stalls or runs out of time. */
import { BrainRunner } from './brain.ts';
import type { CompiledLevel } from './level.ts';
import { getRoute, type Route } from './route.ts';
import { ATTEMPT, PLAYER } from './settings.ts';
import { Status, World } from './world.ts';

export const Outcome = { Running: 0, Died: 1, Finished: 2, Stalled: 3, TimedOut: 4 } as const;

export interface AttemptLimits {
  maxTicks: number;
  stallTicks: number;
}

export interface AttemptResult {
  outcome: number;
  ticks: number;
  /** Tiles gained along the route, and when the furthest point was reached. */
  progress: number;
  progressTick: number;
  /** Middle of the body when the attempt ended. */
  endX: number;
  endY: number;
  fingerprint: number;
}

const runner = new BrainRunner();

export class Attempt {
  readonly world: World;
  readonly weights: Float32Array;
  outcome: number = Outcome.Running;
  /** Closest the agent got to the exit, in tiles along the route. */
  bestDistance: number;
  private readonly limits: AttemptLimits;
  /** Tick at which it got that close. */
  progressTick = 0;
  private readonly route: Route;
  private readonly startDistance: number;

  constructor(level: CompiledLevel, weights: Float32Array, limits: AttemptLimits = ATTEMPT, sawOffset = 0) {
    this.world = new World(level, sawOffset);
    this.route = getRoute(level);
    this.weights = weights;
    this.limits = limits;
    this.startDistance = this.distance() ?? 0;
    this.bestDistance = this.startDistance;
  }

  get progress(): number {
    return this.startDistance - this.bestDistance;
  }

  step(): void {
    if (this.outcome !== Outcome.Running) return;
    const { world, limits } = this;
    world.step(runner.decide(this.weights, world));

    if (world.status === Status.Dead) this.outcome = Outcome.Died;
    else if (world.status === Status.Finished) {
      this.outcome = Outcome.Finished;
      this.bestDistance = 0;
      this.progressTick = world.tick;
    } else {
      const distance = this.distance();
      if (distance !== undefined && distance < this.bestDistance) {
        this.bestDistance = distance;
        this.progressTick = world.tick;
      }
      if (world.tick >= limits.maxTicks) this.outcome = Outcome.TimedOut;
      else if (world.tick - this.progressTick >= limits.stallTicks) this.outcome = Outcome.Stalled;
    }
  }

  private distance(): number | undefined {
    const { level } = this.world;
    const x = Math.floor(this.world.x + PLAYER.width / 2);
    const y = Math.floor(this.world.y + PLAYER.height / 2);
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) return undefined;
    const distance = this.route.distance[y * level.width + x];
    return distance < 0 ? undefined : distance;
  }
}
