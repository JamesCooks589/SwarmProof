/**
 * The rules of a whole game, as plain data and functions that return a new state.
 * The browser and the scripted test builders both play through this.
 */
import type { Level, Piece } from './level.ts';
import { STARTER_LEVEL } from './levels.ts';
import { GAME, ROUND, SIM_VERSION } from './settings.ts';
import type { RoundResult, RoundSettings } from './training.ts';

export type Phase =
  /** Before the warm-up. */
  | 'intro'
  /** The swarm is learning the current level. */
  | 'training'
  /** The visitor is choosing and placing a piece. */
  | 'building'
  /** The swarm gave up and the visitor must beat the level. */
  | 'proving'
  /** Finished: the visitor won, or the swarm survived every round. */
  | 'won'
  | 'survived';

export interface RoundRecord {
  round: number;
  /** The piece added this round. The warm-up has none. */
  pieceName: string | undefined;
  cracked: boolean;
  generations: number;
  /** Pieces taken back before this one. Missing in games saved before this was recorded. */
  retry?: number;
  /** Whether the swarm was about to give up and got extra time. */
  secondWind?: boolean;
}

export interface GameState {
  simVersion: number;
  seed: number;
  phase: Phase;
  /** 0 is the warm-up. */
  round: number;
  /** Pieces removed so far in this round, after failing to beat the level. */
  retry: number;
  pieces: Piece[];
  pieceNames: string[];
  history: RoundRecord[];
}

export function newGame(seed: number): GameState {
  return { simVersion: SIM_VERSION, seed, phase: 'intro', round: 0, retry: 0, pieces: [], pieceNames: [], history: [] };
}

export function levelOf(state: GameState): Level {
  return { ...STARTER_LEVEL, pieces: state.pieces };
}

/** The level as it was in a given round. */
export function levelInRound(state: GameState, round: number): Level {
  return { ...STARTER_LEVEL, pieces: state.pieces.slice(0, round) };
}

/** Gives every try at a round its own random numbers, even after a piece is taken back. */
export const trainingRound = (state: GameState): number => state.round + state.retry * 1000;

/** The swarm is more patient in the first few rounds. */
export function limitsIn(round: number, limits: RoundSettings = ROUND): RoundSettings {
  return round <= GAME.earlyRounds ? { ...limits, giveUpAfter: Math.max(limits.giveUpAfter, GAME.earlyPatience) } : limits;
}

function expect(state: GameState, phase: Phase): void {
  if (state.phase !== phase) throw new Error(`Expected the game to be ${phase}, but it is ${state.phase}`);
}

export function beginWarmUp(state: GameState): GameState {
  expect(state, 'intro');
  return { ...state, phase: 'training' };
}

export function addPiece(state: GameState, piece: Piece, name: string): GameState {
  expect(state, 'building');
  return { ...state, phase: 'training', pieces: [...state.pieces, piece], pieceNames: [...state.pieceNames, name] };
}

export function endTraining(state: GameState, result: Pick<RoundResult, 'cracked' | 'generations'> & { secondWind?: boolean }): GameState {
  expect(state, 'training');
  const { round } = state;
  const record: RoundRecord = {
    round,
    pieceName: state.pieceNames[round - 1],
    cracked: result.cracked,
    generations: result.generations,
    retry: state.retry,
    secondWind: result.secondWind ?? false,
  };
  const history = [...state.history, record];
  // The warm-up cannot be lost. If it ever reaches its cap, the game carries on.
  if (round > 0 && !result.cracked) return { ...state, history, phase: 'proving' };
  if (round === GAME.rounds) return { ...state, history, phase: 'survived' };
  return { ...state, history, phase: 'building', round: round + 1, retry: 0 };
}

/** The visitor beat the level the swarm could not. */
export function proveLevel(state: GameState): GameState {
  expect(state, 'proving');
  return { ...state, phase: 'won' };
}

/** The visitor could not beat it either, so the last piece goes and the round does not count. */
export function takeBackPiece(state: GameState): GameState {
  expect(state, 'proving');
  return {
    ...state,
    phase: 'building',
    retry: state.retry + 1,
    pieces: state.pieces.slice(0, -1),
    pieceNames: state.pieceNames.slice(0, -1),
    history: state.history.slice(0, -1),
  };
}

/** Generations the visitor's traps cost the swarm. The warm-up is not counted. */
export function totalGenerations(state: GameState): number {
  return state.history.reduce((total, record) => total + (record.round > 0 ? record.generations : 0), 0);
}

const CODE_START = 'SWARMPROOF:';

/**
 * A short text that is enough to replay a whole game exactly, because the seed
 * and the pieces decide everything else. It holds nothing about the player.
 */
export function gameCode(state: GameState): string {
  return CODE_START + JSON.stringify(state);
}

export function readGameCode(code: string): GameState {
  const text = code.trim();
  if (!text.startsWith(CODE_START)) throw new Error(`A game code starts with ${CODE_START}`);
  const state = JSON.parse(text.slice(CODE_START.length)) as GameState;
  if (!Number.isInteger(state.seed) || !Array.isArray(state.pieces) || !Array.isArray(state.history)) throw new Error('This game code is incomplete');
  return state;
}
