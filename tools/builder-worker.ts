/** Plays whole games with a scripted visitor, to balance the pieces and limits. */
import { parentPort } from 'node:worker_threads';
import {
  addPiece, Attempt, beginWarmUp, compileLevel, createRandom, createSwarm, endTraining, levelFrom, levelOf, looksBeatable, makePiece, newGame,
  offerPieces, Outcome, placementProblem, proofStart, proveLevel, runBatch, takeBackPiece, trainingRound, trainRound, trainWarmUp, turnsOf, limitsIn,
  type Evaluate, type EvolutionSettings, type Level, type Piece, type RoundSettings,
} from '@swarmproof/sim';
import { solve } from './solver.ts';

export type Style =
  /** Puts pieces anywhere allowed. */
  | 'anywhere'
  /** Puts pieces in the way of the swarm's best run. */
  | 'in the way'
  /** Tries several spots in the way and keeps the one that stops most of the swarm. */
  | 'ruthless';

export interface BuilderJob {
  style: Style;
  seed: number;
  evolution: EvolutionSettings;
  limits: RoundSettings;
}

export interface BuilderResult {
  won: boolean;
  round: number;
  takenBack: number;
  warmUp: number;
  generations: number[];
  pieces: string[];
  secondWinds: { round: number; cracked: boolean }[];
}

parentPort!.on('message', async (job: BuilderJob) => parentPort!.postMessage(await play(job)));

async function play({ style, seed, evolution, limits }: BuilderJob): Promise<BuilderResult> {
  const random = createRandom(seed * 7919);
  let state = beginWarmUp(newGame(seed));
  let swarm = createSwarm(seed);
  let champion = swarm.agents[0].brain;
  let rival = champion;
  let takenBack = 0;
  const secondWinds: BuilderResult['secondWinds'] = [];

  const choosePiece = (): { piece: Piece; name: string } => {
    const level = levelOf(state);
    const compiled = compileLevel(level);
    const path: [number, number][] = [];
    const run = new Attempt(compiled, champion);
    while (run.outcome === Outcome.Running) {
      run.step();
      path.push([Math.floor(run.world.x + 0.35), Math.floor(run.world.y + 0.45)]);
    }
    const offer = offerPieces(seed, state.round, state.retry);
    const candidates: { piece: Piece; name: string; finishing: number }[] = [];
    const wanted = style === 'ruthless' ? 15 : 1;
    for (let tries = 0; candidates.length < wanted && tries < 4000; tries++) {
      const template = offer[Math.floor(random() * offer.length)];
      let [x, y] = path[Math.floor(random() * path.length)];
      if (style === 'anywhere') [x, y] = [Math.floor(random() * compiled.width), Math.floor(random() * compiled.height)];
      else if (template.shape.type === 'ice' || template.shape.type === 'bounce') while (y < 21 && compiled.tiles[y * 40 + x] === 0) y++;
      const piece = makePiece(template, x, y, Math.floor(random() * turnsOf(template)));
      if (placementProblem(level, compiled, piece)) continue;
      const next = { ...level, pieces: [...level.pieces, piece] };
      if (style !== 'anywhere' && !looksBeatable(next)) continue;
      const brains = swarm.agents.map((agent) => agent.brain);
      const finishing =
        wanted === 1
          ? 0
          : runBatch(compileLevel(next), { gameSeed: seed, round: 0, generation: 0, size: 200 }, 0, 200, brains).filter(
              (result) => result.outcome === Outcome.Finished,
            ).length;
      candidates.push({ piece, name: template.name, finishing });
    }
    if (!candidates.length) throw new Error('No piece on offer fits anywhere');
    candidates.sort((a, b) => a.finishing - b.finishing);
    // A sensible visitor picks something they can beat themselves.
    const fair = style === 'ruthless' ? candidates.find(({ piece }) => solve({ ...level, pieces: [...level.pieces, piece] }, 60_000).recording) : undefined;
    return fair ?? candidates[0];
  };

  for (;;) {
    if (state.phase === 'training') {
      const evaluateOn = (level: Level): Evaluate => {
        const compiled = compileLevel(level);
        return (brains, round, generation) =>
          runBatch(compiled, { gameSeed: seed, round, generation, size: brains.length }, 0, brains.length, brains);
      };
      const result =
        state.round === 0
          ? await trainWarmUp({ swarm, evolution, limits, evaluateOn })
          : await trainRound({
              swarm, evolution,
              limits: limitsIn(state.round, limits),
              round: trainingRound(state),
              evaluate: evaluateOn(levelOf(state)),
            });
      state = endTraining(state, result);
      if (result.secondWind) secondWinds.push({ round: state.round, cracked: result.cracked });
      // When the swarm gives up, it stays as it was before the piece.
      if (state.phase === 'proving') rival = result.champion;
      else ({ swarm, champion } = result);
    } else if (state.phase === 'building') {
      const { piece, name } = choosePiece();
      state = addPiece(state, piece, name);
    } else if (state.phase === 'proving') {
      if (solve(levelFrom(levelOf(state), proofStart(levelOf(state), rival)), 300_000).recording) state = proveLevel(state);
      else {
        state = takeBackPiece(state);
        takenBack++;
      }
    } else {
      return {
        won: state.phase === 'won',
        round: state.round,
        takenBack,
        warmUp: state.history[0].generations,
        generations: state.history.slice(1).map((record) => record.generations),
        pieces: state.pieceNames,
        secondWinds,
      };
    }
  }
}
