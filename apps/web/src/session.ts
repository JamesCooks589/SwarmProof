/** Runs one visitor's game: connects the rules, the training workers, the scene and saving. */
import {
  addPiece, beginWarmUp, compileLevel, createSwarm, endTraining, gameCode, KeyGenerationPicker, levelInRound, levelOf, limitsIn, looksBeatable, makePiece,
  newGame, offerPieces, Outcome, placementProblem, proofStart, proveLevel, SIM_VERSION, Tile, takeBackPiece, trainingRound, trainRound, trainWarmUp, turnsOf,
  Attempt, DT, type Agent, type GameState, type GenerationReport, type KeyGeneration, type Level, type Piece, type RoundRecord, type Template,
  type WorkerPool,
} from '@swarmproof/sim';
import { createBrowserPool, defaultWorkerCount } from './browser-pool.ts';
import { COLOURS, FAMILY_COLOURS } from './colours.ts';
import { Scene, type Clip, type SceneStatus } from './scene.ts';
import { Storage, type SavedGame, type SavedReplay } from './storage.ts';

export type View = 'loading' | 'home' | 'first try' | 'training' | 'replay' | 'result' | 'building' | 'playing' | 'end';

export interface Placing {
  template: Template;
  turn: number;
  x: number;
  y: number;
  /** Set once the visitor has clicked a spot, so moving the mouse no longer moves the piece. */
  fixed: boolean;
  piece: Piece;
  problem: string | undefined;
  /** Allowed, but the route finder sees no way through. */
  warning: boolean;
}

export interface Snapshot {
  view: View;
  game: GameState | undefined;
  /** The round just trained, for the result screen. */
  record: RoundRecord | undefined;
  offer: Template[];
  placing: Placing | undefined;
  live: { generation: number; deaths: number; finished: number; stalledFor: number; givesUpIn: number; secondWind: boolean; lesson: number };
  replay: { round: number; keys: KeyGeneration[]; index: number; speed: number } | undefined;
  play: { proving: boolean; /** They start part of the way along. */ partWay: boolean; finishedIn: number | undefined; ghostTime: number | undefined } | undefined;
  /** Something worth knowing that does not stop the game. */
  notice: string | undefined;
  error: string | undefined;
}

const START: Snapshot = {
  view: 'loading',
  game: undefined,
  record: undefined,
  offer: [],
  placing: undefined,
  live: { generation: 0, deaths: 0, finished: 0, stalledFor: 0, givesUpIn: 0, secondWind: false, lesson: 0 },
  replay: undefined,
  play: undefined,
  notice: undefined,
  error: undefined,
};

const brainsOf = (agents: Agent[]): Float32Array[] => agents.map((agent) => agent.brain);

export class Session {
  private snapshot = START;
  private status: SceneStatus | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly statusListeners = new Set<() => void>();

  private scene: Scene | undefined;
  private storage: Storage | undefined;
  private pool: WorkerPool | undefined;
  private destroyed = false;

  /** The saved state, which can be ahead of what is on screen while the visitor watches a replay. */
  private saved: SavedGame | undefined;
  private replays = new Map<number, SavedReplay>();
  private trained = false;
  private latest: { agents: Agent[]; best: number; level: Level } | undefined;
  /** Changes when training must be abandoned, such as for a new game. */
  private trainingToken = 0;
  private chosenSpeed: number | undefined;

  // --- For React ---

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): Snapshot => this.snapshot;
  subscribeStatus = (listener: () => void): (() => void) => {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  };
  getStatus = (): SceneStatus | undefined => this.status;

  private update(change: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }

  // --- Starting and stopping ---

  async start(host: HTMLElement): Promise<void> {
    try {
      const scene = await Scene.create(host, (status) => {
        this.status = status;
        for (const listener of this.statusListeners) listener();
      });
      if (this.destroyed) return scene.destroy();
      this.scene = scene;
      const { canvas } = scene.renderer;
      canvas.addEventListener('pointermove', (event) => this.pointAt(event, false));
      canvas.addEventListener('pointerdown', (event) => this.pointAt(event, true));
    } catch (error) {
      return this.fail('The game could not draw anything in this browser', error);
    }

    let saved: SavedGame | undefined;
    let notice: string | undefined;
    try {
      this.storage = await Storage.open();
      saved = await this.storage.loadGame();
      if (saved && saved.state.simVersion !== SIM_VERSION) {
        saved = undefined;
        notice = 'The game has been updated since you last played, so your old game could not be continued.';
      }
    } catch {
      notice = 'This browser is not letting the game save, so closing the page will lose your progress.';
    }
    if (this.destroyed) return this.storage?.close();
    this.update({ notice });
    if (!saved) return this.goHome();

    this.saved = saved;
    const { state } = saved;
    this.update({ game: state, record: state.history.at(-1) });
    if (state.phase === 'training') this.train();
    else if (state.phase === 'building') this.build();
    else if (state.phase === 'proving') await this.showResult();
    else this.showEnd();
  }

  destroy(): void {
    this.destroyed = true;
    this.trainingToken++;
    this.pool?.close();
    this.scene?.destroy();
    this.storage?.close();
  }

  private goHome(): void {
    this.saved = undefined;
    this.scene?.renderer.setHeat(undefined);
    this.scene?.idle(levelOf(newGame(0)));
    this.update({ ...START, view: 'home', notice: this.snapshot.notice });
  }

  startGame(seed: number): void {
    this.stopTraining();
    this.replays.clear();
    this.saved = { state: beginWarmUp(newGame(seed)), swarm: createSwarm(seed), champion: undefined, rival: undefined };
    this.update({ ...START, notice: undefined });
    void this.keep(this.storage?.clear());
    this.train();
  }

  leaveGame(): void {
    this.stopTraining();
    this.replays.clear();
    void this.keep(this.storage?.clear());
    this.goHome();
  }

  /** Waits for a save and says so if it fails, for example when the disk is full. */
  private async keep(saving: Promise<void> | undefined): Promise<void> {
    try {
      await saving;
    } catch {
      this.update({ notice: 'Your progress could not be saved. You can keep playing, but do not close the page.' });
    }
  }

  private fail(what: string, error: unknown): void {
    this.update({ error: `${what}: ${error instanceof Error ? error.message : error}` });
  }

  // --- Training ---

  private stopTraining(): void {
    this.trainingToken++;
    if (!this.trained) {
      this.pool?.close(); // the workers are busy, so start afresh next time
      this.pool = undefined;
    }
  }

  /** Trains in the background while the visitor watches the first attempt in real time. */
  private train(): void {
    const saved = this.saved!;
    const { state, swarm } = saved;
    const token = ++this.trainingToken;
    this.trained = false;
    this.latest = undefined;
    void this.keep(this.storage?.save(saved));

    const level = levelOf(state);
    this.update({ notice: undefined, game: state, record: undefined, placing: undefined, play: undefined, replay: undefined, error: undefined, live: START.live, view: 'first try' });
    this.scene!.renderer.setPreview(undefined, true);
    this.scene!.renderer.setHeat(undefined);
    this.scene!.speed = 1;
    this.scene!.watch(level, { brains: brainsOf(swarm.agents), colours: swarm.agents.map(() => COLOURS.ghost) }, () => this.endFirstTry());
    void this.runTraining(level, token);
  }

  private async runTraining(level: Level, token: number): Promise<void> {
    const { state, swarm, champion } = this.saved!;
    const { width, height } = compileLevel(level);
    const deaths = new Float32Array(width * height);
    const picker = new KeyGenerationPicker();
    let totalDeaths = 0;
    let lastShown = 0;
    try {
      this.pool ??= createBrowserPool(defaultWorkerCount());
      const pool = this.pool;
      const evaluateOn = (on: Level) => {
        pool.setLevel(on);
        return (brains: Float32Array[], round: number, generation: number) =>
          pool.run({ gameSeed: state.seed, round, generation, size: brains.length }, brains);
      };
      let total = 0;
      // `lesson` is above 0 on the practice courses, which are left out of the replay and the death map.
      const onGeneration = (report: GenerationReport, lesson: number, on: Level): void => {
        if (token !== this.trainingToken) return;
        total++;
        if (lesson === 0) picker.add(report);
        for (const { outcome, endX, endY } of report.results) {
          if (outcome !== Outcome.Died) continue;
          totalDeaths++;
          if (lesson > 0) continue;
          // Agents that fall out of the level are shown on the bottom row.
          deaths[Math.min(height - 1, Math.max(0, Math.floor(endY))) * width + Math.min(width - 1, Math.max(0, Math.floor(endX)))]++;
        }
        this.latest = { agents: report.swarm.agents, best: report.best, level: on };
        const now = performance.now();
        if (now - lastShown < 120) return;
        lastShown = now;
        const { finished, stalledFor, givesUpIn, secondWind } = report;
        this.update({ live: { generation: total, deaths: totalDeaths, finished, stalledFor, givesUpIn, secondWind, lesson } });
        if (this.snapshot.view === 'training') this.scene!.renderer.setHeat(lesson === 0 ? deaths : undefined);
      };
      const result =
        state.round === 0
          ? await trainWarmUp({ swarm, evaluateOn, onGeneration })
          : await trainRound({
              swarm,
              round: trainingRound(state),
              limits: limitsIn(state.round),
              evaluate: evaluateOn(level),
              onGeneration: (report) => onGeneration(report, 0, level),
            });
      if (token !== this.trainingToken) return;

      const next = endTraining(state, result);
      const gaveUp = next.phase === 'proving';
      this.saved = gaveUp
        ? { state: next, swarm, champion, rival: result.champion }
        : { state: next, swarm: result.swarm, champion: result.champion, rival: undefined };
      const replay: SavedReplay = { round: state.round, keys: picker.pick(), deaths };
      this.replays.set(state.round, replay);
      this.trained = true;
      void this.keep(this.storage?.save(this.saved, replay));
      if (this.snapshot.view === 'training') void this.showRound();
    } catch (error) {
      if (token !== this.trainingToken) return;
      this.pool?.close();
      this.pool = undefined;
      this.fail('Training stopped', error);
    }
  }

  retryTraining(): void {
    this.train();
  }

  /** Called when the first attempt has been watched or skipped. */
  endFirstTry(): void {
    if (this.snapshot.view !== 'first try') return;
    if (this.trained) return void this.showRound();
    this.update({ view: 'training' });
    this.scene!.speed = 3;
    this.watchLatest();
  }

  /** Keeps showing the newest generation while training runs ahead. */
  private watchLatest = (): void => {
    if (this.snapshot.view !== 'training') return;
    const agents = this.latest?.agents ?? this.saved!.swarm.agents;
    this.scene!.watch(
      this.latest?.level ?? levelOf(this.snapshot.game!),
      { brains: brainsOf(agents), colours: familyColours(agents, agents), best: this.latest?.best, endWithBest: true, maxSeconds: 12 },
      this.watchLatest,
    );
  };

  private async showRound(): Promise<void> {
    const round = this.saved!.state.history.at(-1)!.round;
    const keys = this.replays.get(round)!.keys;
    // If the first try was enough, the visitor has just watched it.
    if (keys.length === 1) return this.showResult();
    await this.watchRound(round);
  }

  // --- Replays ---

  async watchRound(round: number): Promise<void> {
    const replay = await this.loadReplay(round);
    if (!replay) return this.update({ notice: 'That replay could not be loaded.' });
    this.chosenSpeed = undefined;
    this.scene!.renderer.setHeat(undefined);
    this.update({ game: this.saved!.state, view: 'replay', replay: { round, keys: replay.keys, index: 0, speed: 1 } });
    this.showKey(0);
  }

  private async loadReplay(round: number): Promise<SavedReplay | undefined> {
    let replay = this.replays.get(round);
    if (!replay) {
      replay = await this.storage?.loadReplay(round).catch(() => undefined);
      if (replay) this.replays.set(round, replay);
    }
    return replay;
  }

  showKey(index: number): void {
    const { replay } = this.snapshot;
    if (!replay || this.snapshot.view !== 'replay') return;
    if (index >= replay.keys.length) return void this.endReplay();
    const { agents, best } = replay.keys[index];
    // The last one plays in real time. Earlier ones are quicker unless the visitor chooses a speed.
    const speed = this.chosenSpeed ?? (index === replay.keys.length - 1 ? 1 : 2);
    this.scene!.speed = speed;
    this.update({ replay: { ...replay, index, speed } });
    const clip: Clip = {
      brains: brainsOf(agents),
      colours: familyColours(agents, replay.keys[replay.keys.length - 1].agents),
      best,
      endWithBest: true,
    };
    this.scene!.watch(levelInRound(this.saved!.state, replay.round), clip, () => this.showKey(index + 1));
  }

  setSpeed(speed: number): void {
    const { replay } = this.snapshot;
    if (!replay) return;
    this.chosenSpeed = speed;
    this.scene!.speed = speed;
    this.update({ replay: { ...replay, speed } });
  }

  async endReplay(): Promise<void> {
    const { phase } = this.saved!.state;
    if (phase === 'won') this.showEnd();
    else await this.showResult();
  }

  // --- Sharing ---

  async copyCode(): Promise<void> {
    const code = gameCode(this.saved!.state);
    try {
      await navigator.clipboard.writeText(code);
      this.update({ notice: 'Game code copied. Paste it anywhere to share this exact game.' });
    } catch {
      this.update({ notice: `Copy this code to share the game: ${code}` });
    }
  }

  // --- Between rounds ---

  private async showResult(): Promise<void> {
    const { state } = this.saved!;
    if (state.phase === 'survived') return this.showEnd();
    const record = state.history.at(-1)!;
    this.scene!.idle(levelInRound(state, record.round));
    this.scene!.renderer.setHeat((await this.loadReplay(record.round))?.deaths);
    this.update({ game: state, record, view: 'result', replay: undefined, play: undefined });
  }

  private showEnd(): void {
    const { state } = this.saved!;
    this.scene!.renderer.setHeat(undefined);
    this.scene!.idle(levelOf(state));
    this.update({ game: state, view: 'end', replay: undefined, play: undefined });
  }

  // --- Building ---

  build(): void {
    const { state } = this.saved!;
    this.scene!.renderer.setHeat(undefined);
    this.scene!.idle(levelOf(state));
    const offer = offerPieces(state.seed, state.round, state.retry);
    this.update({ game: state, view: 'building', offer, play: undefined, record: undefined });
    const { placing } = this.snapshot;
    // Coming back from playing, the piece follows the pointer again.
    if (placing) this.moveTo(placing.x, placing.y, false);
  }

  choose(template: Template): void {
    const before = this.snapshot.placing;
    this.update({ placing: { template, turn: 0, x: before?.x ?? 20, y: before?.y ?? 19, fixed: false, piece: makePiece(template, 20, 19), problem: undefined, warning: false } });
    this.moveTo(before?.x ?? 20, before?.y ?? 19, false);
  }

  turn(): void {
    const { placing } = this.snapshot;
    if (!placing) return;
    this.update({ placing: { ...placing, turn: (placing.turn + 1) % turnsOf(placing.template) } });
    this.moveTo(placing.x, placing.y, placing.fixed);
  }

  nudge(dx: number, dy: number): void {
    const { placing } = this.snapshot;
    if (placing) this.moveTo(placing.x + dx, placing.y + dy, true);
  }

  private pointAt(event: PointerEvent, click: boolean): void {
    const { placing, view } = this.snapshot;
    if (view !== 'building' || !placing || (placing.fixed && !click)) return;
    const { x, y } = this.scene!.renderer.tileAt(event.clientX, event.clientY);
    if (click || x !== placing.x || y !== placing.y) this.moveTo(x, y, click);
  }

  private moveTo(x: number, y: number, fixed: boolean): void {
    const { placing, game } = this.snapshot;
    if (!placing || !game) return;
    const level = levelOf(game);
    const compiled = compileLevel(level);
    x = Math.max(0, Math.min(compiled.width - 1, x));
    y = Math.max(0, Math.min(compiled.height - 1, y));
    const { template } = placing;

    const tryAt = (row: number, turn: number) => {
      const piece = makePiece(template, x, row, turn);
      return { piece, turn, problem: placementProblem(level, compiled, piece) };
    };
    let result = tryAt(y, placing.turn);
    if (result.problem) {
      const { type } = template.shape;
      if ((type === 'ice' || type === 'bounce') && y + 1 < compiled.height && compiled.tiles[y * compiled.width + x] === Tile.Empty) {
        // Pointing just above the ground is close enough.
        const below = tryAt(y + 1, placing.turn);
        if (!below.problem) result = below;
      } else if (type === 'spikes') {
        // Turn the spikes to fit whatever they are next to.
        for (let extra = 1; extra < 4 && result.problem; extra++) {
          const turned = tryAt(y, (placing.turn + extra) % 4);
          if (!turned.problem) result = turned;
        }
      }
    }
    const { piece, problem, turn } = result;
    const warning = fixed && !problem && !looksBeatable({ ...level, pieces: [...level.pieces, piece] });
    this.update({ placing: { ...placing, x, y, fixed, piece, problem, turn, warning } });
    this.scene!.renderer.setPreview(piece, !problem);
  }

  place(): void {
    const { placing, view } = this.snapshot;
    if (view !== 'building' || !placing?.fixed || placing.problem) return;
    this.placePiece(placing.piece, placing.template.name);
  }

  /** Adds a piece that has already been checked, and sends the swarm in. */
  placePiece(piece: Piece, name: string): void {
    this.saved = { ...this.saved!, state: addPiece(this.saved!.state, piece, name) };
    this.train();
  }

  // --- Playing ---

  play(): void {
    const { state, champion, rival } = this.saved!;
    const proving = state.phase === 'proving';
    const level = levelOf(state);
    const ghost = proving ? rival : champion;
    this.scene!.renderer.setHeat(undefined);
    this.scene!.renderer.setPreview(undefined, true);
    const ghostTime = ghost && timeOf(level, ghost);
    // The swarm has shown the first part is possible, so the visitor only proves the part from their newest trap on.
    const from = proving && rival ? proofStart(level, rival) : undefined;
    this.update({ game: state, view: 'playing', play: { proving, partWay: from !== undefined && from.tick > 0, ghostTime, finishedIn: undefined } });
    this.scene!.play(level, ghost, (seconds) => this.finishPlay(seconds), from);
  }

  /** Called when the visitor reaches the exit. */
  private finishPlay(seconds: number): void {
    const { play } = this.snapshot;
    if (!play) return;
    if (play.proving) {
      this.saved = { ...this.saved!, state: proveLevel(this.saved!.state) };
      void this.keep(this.storage?.save(this.saved));
      this.update({ game: this.saved.state });
    }
    this.update({ play: { ...play, finishedIn: seconds } });
  }

  restartPlay(): void {
    const { play } = this.snapshot;
    if (play && !play.proving) this.update({ play: { ...play, finishedIn: undefined } });
    this.scene!.restartPlay();
  }

  stopPlaying(): void {
    const { phase } = this.saved!.state;
    if (phase === 'building') this.build();
    else if (phase === 'proving') void this.showResult();
    else this.showEnd();
  }

  takeBack(): void {
    this.saved = { ...this.saved!, state: takeBackPiece(this.saved!.state), rival: undefined };
    this.replays.delete(this.saved.state.round);
    void this.keep(this.storage?.save(this.saved));
    this.update({ placing: undefined });
    this.build();
  }
}

/** Seconds a brain takes to finish a level, or nothing if it does not. */
function timeOf(level: Level, brain: Float32Array): number | undefined {
  const attempt = new Attempt(compileLevel(level), brain);
  while (attempt.outcome === Outcome.Running) attempt.step();
  return attempt.outcome === Outcome.Finished ? attempt.world.tick * DT : undefined;
}

/** Colours each agent by family, using the families that were biggest in `final`. */
function familyColours(agents: Agent[], final: Agent[]): number[] {
  const sizes = new Map<number, number>();
  for (const { family } of final) sizes.set(family, (sizes.get(family) ?? 0) + 1);
  const biggest = [...sizes].filter(([, size]) => size > 1).sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([family]) => family);
  return agents.map(({ family }) => FAMILY_COLOURS[biggest.indexOf(family)] ?? COLOURS.agent);
}
