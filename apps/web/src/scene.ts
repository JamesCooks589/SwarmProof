/**
 * What happens on the level: nothing, a swarm being replayed, or a person playing.
 * It steps the simulation at exactly 60 ticks a second, whatever the screen's refresh rate.
 */
import { Attempt, compileLevel, DT, levelFrom, Outcome, Status, World, type CompiledLevel, type Level, type ProofStart } from '@swarmproof/sim';
import { COLOURS } from './colours.ts';
import { Keyboard } from './keyboard.ts';
import { Renderer, type Body } from './renderer.ts';

export interface Clip {
  brains: Float32Array[];
  /** One colour for each agent. */
  colours: number[];
  /** Agent to outline, if any. */
  best?: number;
  /** Stop soon after the outlined agent is done, instead of waiting for everyone. */
  endWithBest?: boolean;
  /** Stop after this many simulated seconds at most. */
  maxSeconds?: number;
}

export interface SceneStatus {
  seconds: number;
  alive: number;
  finished: number;
  deaths: number;
  playing: 'ready' | 'running' | 'dead' | 'finished' | undefined;
}

interface Activity {
  tick(): number;
  positions(): { x: number; y: number }[];
  step(): void;
  /** Looks for each position, drawn first to last. */
  looks(): Omit<Body, 'x' | 'y'>[];
  status(): SceneStatus;
}

const NO_STATUS: SceneStatus = { seconds: 0, alive: 0, finished: 0, deaths: 0, playing: undefined };
const PAUSE_AT_END = 50; // ticks to hold the last moment of a clip
const RESPAWN_TICKS = 27;

class Idle implements Activity {
  private ticks = 0;
  tick = () => this.ticks;
  positions = () => [];
  looks = () => [];
  status = () => NO_STATUS;
  step(): void {
    this.ticks++; // keeps the saws turning
  }
}

class Watching implements Activity {
  private readonly attempts: Attempt[];
  private readonly clip: Clip;
  private readonly onEnd: () => void;
  /** Draw order, with the outlined agent on top. */
  private readonly order: number[];
  private ticks = 0;
  private holding = 0;

  constructor(level: CompiledLevel, clip: Clip, onEnd: () => void) {
    this.clip = clip;
    this.onEnd = onEnd;
    this.attempts = clip.brains.map((brain) => new Attempt(level, brain));
    this.order = this.attempts.map((_, i) => i).filter((i) => i !== clip.best);
    if (clip.best !== undefined) this.order.push(clip.best);
  }

  tick = () => this.ticks;
  positions = () => this.order.map((i) => ({ x: this.attempts[i].world.x, y: this.attempts[i].world.y }));

  step(): void {
    if (this.holding > 0) {
      if (++this.holding === PAUSE_AT_END) this.onEnd();
      return;
    }
    this.ticks++;
    for (const attempt of this.attempts) attempt.step();
    const { best, endWithBest, maxSeconds = Infinity } = this.clip;
    const bestDone = endWithBest && best !== undefined && this.attempts[best].outcome !== Outcome.Running;
    const allDone = this.attempts.every((attempt) => attempt.outcome !== Outcome.Running);
    if (bestDone || allDone || this.ticks * DT >= maxSeconds) this.holding = 1;
  }

  looks = () =>
    this.order.map((i) => {
      const { outcome } = this.attempts[i];
      const best = i === this.clip.best;
      const gone = outcome !== Outcome.Running && outcome !== Outcome.Finished;
      return {
        colour: outcome === Outcome.Finished ? COLOURS.exit : outcome === Outcome.Died ? COLOURS.hazard : this.clip.colours[i],
        alpha: best ? 1 : gone ? 0.22 : 0.75,
        outlined: best,
      };
    });

  status(): SceneStatus {
    const count = (outcome: number) => this.attempts.filter((attempt) => attempt.outcome === outcome).length;
    return { ...NO_STATUS, seconds: this.ticks * DT, alive: count(Outcome.Running), finished: count(Outcome.Finished), deaths: count(Outcome.Died) };
  }
}

class Playing implements Activity {
  private readonly level: CompiledLevel;
  /** The same level, but starting where the visitor starts. */
  private readonly ownLevel: CompiledLevel;
  private readonly keyboard: Keyboard;
  private readonly ghostBrain: Float32Array | undefined;
  /** Ticks of the ghost's run that have already happened when the visitor starts. */
  private readonly headStart: number;
  private readonly onFinish: (seconds: number) => void;
  private world: World;
  private ghost: Attempt | undefined;
  private phase: NonNullable<SceneStatus['playing']> = 'ready';
  private deaths = 0;
  private wait = 0;

  constructor(level: CompiledLevel, keyboard: Keyboard, ghostBrain: Float32Array | undefined, onFinish: (seconds: number) => void, from?: ProofStart) {
    this.level = level;
    this.ownLevel = from ? compileLevel(levelFrom(level.source, from)) : level;
    this.headStart = from?.tick ?? 0;
    this.keyboard = keyboard;
    this.ghostBrain = ghostBrain;
    this.onFinish = onFinish;
    this.world = new World(this.ownLevel, this.headStart);
    this.restart();
  }

  restart(): void {
    this.world = new World(this.ownLevel, this.headStart);
    this.ghost = this.ghostBrain && new Attempt(this.level, this.ghostBrain);
    for (let i = 0; i < this.headStart; i++) this.ghost?.step();
    this.phase = 'ready';
    this.wait = 0;
  }

  tick = () => this.headStart + this.world.tick;
  positions = () => (this.ghost ? [this.ghost.world, this.world] : [this.world]).map(({ x, y }) => ({ x, y }));

  step(): void {
    const buttons = this.keyboard.read();
    // The clock, saws and ghost start with the first key press, so every attempt begins the same way.
    if (this.phase === 'ready' && buttons) this.phase = 'running';
    if (this.phase === 'running') {
      this.world.step(buttons);
      this.ghost?.step();
      if (this.world.status === Status.Dead) {
        this.phase = 'dead';
        this.deaths++;
      } else if (this.world.status === Status.Finished) {
        this.phase = 'finished';
        this.onFinish(this.world.tick * DT);
      }
    } else if (this.phase === 'dead' && ++this.wait >= RESPAWN_TICKS) this.restart();
  }

  looks(): Omit<Body, 'x' | 'y'>[] {
    const player = {
      colour: this.phase === 'dead' ? COLOURS.hazard : this.phase === 'finished' ? COLOURS.exit : COLOURS.player,
      alpha: 1,
      outlined: false,
    };
    return this.ghost ? [{ colour: COLOURS.ghost, alpha: 0.4, outlined: false }, player] : [player];
  }

  status(): SceneStatus {
    return { ...NO_STATUS, seconds: this.world.tick * DT, deaths: this.deaths, playing: this.phase };
  }
}

export class Scene {
  readonly renderer: Renderer;
  /** Simulated seconds per real second. Does not affect people playing. */
  speed = 1;
  private readonly keyboard: Keyboard;
  private readonly onStatus: (status: SceneStatus) => void;
  private activity: Activity = new Idle();
  private previous: { x: number; y: number }[] = [];
  private previousTick = 0;
  private frame = 0;
  private lastTime: number | undefined;
  private leftover = 0;
  private lastReport = '';

  static async create(host: HTMLElement, onStatus: (status: SceneStatus) => void): Promise<Scene> {
    return new Scene(await Renderer.create(host), onStatus);
  }

  private constructor(renderer: Renderer, onStatus: (status: SceneStatus) => void) {
    this.renderer = renderer;
    this.onStatus = onStatus;
    this.keyboard = new Keyboard(() => this.restartPlay());
    this.frame = requestAnimationFrame(this.loop);
  }

  idle(level: Level): void {
    this.renderer.setLevel(compileLevel(level));
    this.begin(new Idle());
  }

  watch(level: Level, clip: Clip, onEnd: () => void): void {
    const compiled = compileLevel(level);
    this.renderer.setLevel(compiled);
    this.begin(new Watching(compiled, clip, onEnd));
  }

  /** `from` starts the visitor part of the way along, level with the ghost. */
  play(level: Level, ghost: Float32Array | undefined, onFinish: (seconds: number) => void, from?: ProofStart): void {
    const compiled = compileLevel(level);
    this.renderer.setLevel(compiled);
    this.begin(new Playing(compiled, this.keyboard, ghost, onFinish, from));
  }

  restartPlay(): void {
    if (!(this.activity instanceof Playing)) return;
    this.activity.restart();
    this.remember();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.keyboard.destroy();
    this.renderer.destroy();
  }

  private begin(activity: Activity): void {
    this.activity = activity;
    this.keyboard.enabled = activity instanceof Playing;
    this.leftover = 0;
    this.lastReport = '';
    this.remember();
  }

  private loop = (time: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    // After a long pause, such as a hidden tab, carry on rather than trying to catch up.
    const elapsed = Math.min((time - (this.lastTime ?? time)) / 1000, 0.1);
    this.lastTime = time;
    this.leftover += elapsed * (this.activity instanceof Watching ? this.speed : 1);
    while (this.leftover >= DT) {
      this.leftover -= DT;
      this.remember();
      this.activity.step(); // may start a new activity, which resets leftover
    }
    this.draw(this.leftover / DT);
    this.report();
  };

  private remember(): void {
    this.previousTick = this.activity.tick();
    this.previous = this.activity.positions();
  }

  /** Draws part-way between the last two steps, so movement is smooth on any screen. */
  private draw(blend: number): void {
    const looks = this.activity.looks();
    const bodies = this.activity.positions().map(({ x, y }, i): Body => {
      const from = this.previous[i];
      return { x: from.x + (x - from.x) * blend, y: from.y + (y - from.y) * blend, ...looks[i] };
    });
    this.renderer.draw(this.previousTick + (this.activity.tick() - this.previousTick) * blend, bodies);
  }

  /** Reports only when something shown on screen has changed. */
  private report(): void {
    const status = this.activity.status();
    const key = [status.seconds.toFixed(1), status.alive, status.finished, status.deaths, status.playing].join();
    if (key === this.lastReport) return;
    this.lastReport = key;
    this.onStatus(status);
  }
}
