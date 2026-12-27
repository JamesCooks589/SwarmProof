import { describe, expect, it } from 'vitest';
import {
  gameCode, readGameCode, limitsIn, PRACTICE_LEVELS, ROUND,
  addPiece, beginWarmUp, CATALOGUE, compileLevel, endTraining, GAME, KeyGenerationPicker, levelOf, looksBeatable, makePiece, newGame, offerPieces,
  Outcome, placementProblem, proveLevel, STARTER_LEVEL, takeBackPiece, templateById, tierFor, totalGenerations, trainingRound, turnsOf,
  createSwarm, type AttemptResult, type GameState, type GenerationReport, type Piece,
} from '../src/index.ts';

const block: Piece = { type: 'block', x: 20, y: 18, w: 1, h: 2 };
const cracked = (generations: number) => ({ cracked: true, generations });
const gaveUp = (generations: number) => ({ cracked: false, generations });
const problem = (piece: Piece, pieces: Piece[] = []) => {
  const level = { ...STARTER_LEVEL, pieces };
  return placementProblem(level, compileLevel(level), piece);
};

describe('game', () => {
  const afterWarmUp = () => endTraining(beginWarmUp(newGame(1)), cracked(12));

  it('is survived by a swarm that beats every round', () => {
    let state: GameState = afterWarmUp();
    for (let round = 1; round <= GAME.rounds; round++) {
      expect(state).toMatchObject({ phase: 'building', round });
      state = endTraining(addPiece(state, block, 'Block'), cracked(round));
    }
    expect(state.phase).toBe('survived');
    expect(totalGenerations(state)).toBe(55); // the warm-up is left out
  });

  it('is won by a visitor who beats a level the swarm cannot', () => {
    const state = endTraining(addPiece(afterWarmUp(), block, 'Block'), gaveUp(30));
    expect(state).toMatchObject({ phase: 'proving', round: 1 });
    expect(proveLevel(state)).toMatchObject({ phase: 'won', round: 1 });
  });

  it('takes the last piece back without counting the round', () => {
    const first = endTraining(addPiece(afterWarmUp(), block, 'Block'), cracked(5));
    const failed = endTraining(addPiece(first, { ...block, x: 25 }, 'Block'), gaveUp(40));
    const back = takeBackPiece(failed);
    expect(back).toEqual({ ...first, retry: 1 });
    expect(totalGenerations(back)).toBe(5);
    expect(trainingRound(back)).not.toBe(trainingRound(failed)); // fresh luck for the next try
  });

  it('is more patient in the first rounds', () => {
    expect(limitsIn(GAME.earlyRounds).giveUpAfter).toBe(GAME.earlyPatience);
    expect(limitsIn(GAME.earlyRounds + 1).giveUpAfter).toBe(ROUND.giveUpAfter);
  });

  it('only practises on courses that can be beaten', () => {
    for (const level of PRACTICE_LEVELS) expect(looksBeatable(level), level.name).toBe(true);
  });

  it('can be shared as a code', () => {
    const state = endTraining(addPiece(afterWarmUp(), block, 'Block'), gaveUp(30));
    expect(readGameCode(` ${gameCode(state)}\n`)).toEqual(state);
    expect(() => readGameCode('hello')).toThrow();
  });

  it('refuses moves out of turn', () => {
    expect(() => addPiece(newGame(1), block, 'Block')).toThrow();
    expect(() => proveLevel(afterWarmUp())).toThrow();
  });
});

describe('pieces on offer', () => {
  it('are three different types from the right tier, and always the same for a seed', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (let round = 1; round <= GAME.rounds; round++) {
        const offer = offerPieces(seed, round, 0);
        expect(offer).toEqual(offerPieces(seed, round, 0));
        expect(new Set(offer.map((template) => template.shape.type)).size).toBe(3);
        expect(offer.every((template) => template.tier === tierFor(round))).toBe(true);
      }
    }
  });

  it('can each be placed somewhere on the starter level', () => {
    for (const template of CATALOGUE) {
      let fits = false;
      for (let y = 0; y < 22 && !fits; y++) {
        for (let x = 0; x < 40 && !fits; x++) {
          for (let turn = 0; turn < turnsOf(template); turn++) fits ||= !problem(makePiece(template, x, y, turn));
        }
      }
      expect(fits, template.id).toBe(true);
    }
  });
});

describe('placement', () => {
  it('protects the start and exit', () => {
    expect(problem({ type: 'spikes', x: 3, y: 19, w: 1, h: 1, points: 'up' })).toMatch(/start/);
    expect(problem({ type: 'ice', x: 3, y: 14, w: 4 })).toMatch(/exit/);
    expect(problem({ type: 'saw', x1: 4.5, y1: 19.5, x2: 8.5, y2: 19.5, radius: 0.7, speed: 5 })).toMatch(/start/);
    expect(problem({ type: 'spikes', x: 8, y: 19, w: 1, h: 1, points: 'up' })).toBeUndefined();
  });

  it('rejects a sealed level but only warns about one that looks too hard', () => {
    expect(problem({ type: 'block', x: 20, y: 15, w: 1, h: 5 })).toMatch(/seal/);
    // A long spike bed under a low ceiling: there is a gap, but no way to jump it.
    const pieces: Piece[] = [{ type: 'block', x: 12, y: 16, w: 14, h: 2 }];
    const bed: Piece = { type: 'spikes', x: 13, y: 19, w: 12, h: 1, points: 'up' };
    expect(problem(bed, pieces)).toBeUndefined();
    expect(looksBeatable({ ...STARTER_LEVEL, pieces: [...pieces, bed] })).toBe(false);
  });

  it('rejects overlaps, floating spikes and anything outside', () => {
    expect(problem(block, [block])).toMatch(/already/);
    expect(problem({ type: 'spikes', x: 20, y: 17, w: 1, h: 1, points: 'up' })).toMatch(/solid/);
    expect(problem(makePiece(templateById('saw-fast'), 38, 5))).toMatch(/outside/);
    expect(problem({ type: 'ice', x: 20, y: 21, w: 2 })).toMatch(/open space/);
    expect(problem(block, [{ type: 'saw', x1: 18.5, y1: 19.5, x2: 22.5, y2: 19.5, radius: 0.7, speed: 5 }])).toMatch(/saw/);
  });
});

describe('key generations', () => {
  const swarm = createSwarm(1, 40); // 2 finishers crack a level
  const report = (generation: number, progress: number, finished = 0): GenerationReport => {
    const result = (i: number): AttemptResult => ({ outcome: i < finished ? Outcome.Finished : Outcome.Died, ticks: 9, progress, progressTick: 1, endX: 0, endY: 0, fingerprint: 0 });
    return { generation, swarm, results: swarm.agents.map((_, i) => result(i)), best: 0, finished, stalledFor: 0, givesUpIn: 25, secondWind: false, phase: 'training' };
  };
  const pick = (...reports: GenerationReport[]) => {
    const picker = new KeyGenerationPicker();
    for (const entry of reports) picker.add(entry);
    return picker.pick().map((key) => [key.generation, key.moment]);
  };

  it('tells the story of a cracked level in order', () => {
    expect(pick(report(1, 5), report(2, 5.1), report(3, 20), report(4, 21), report(5, 40, 1), report(6, 40, 1), report(7, 40, 3))).toEqual([
      [1, 'first try'], [3, 'breakthrough'], [4, 'breakthrough'], [5, 'first through'], [7, 'cracked'],
    ]);
  });

  it('ends on the best try when the swarm gives up', () => {
    expect(pick(report(1, 5), report(2, 9), report(3, 8))).toEqual([[1, 'first try'], [2, 'best try']]);
  });

  it('keeps one generation if the trap was cracked at once, and never more than the limit', () => {
    expect(pick(report(1, 40, 5))).toEqual([[1, 'cracked']]);
    expect(pick(...Array.from({ length: 30 }, (_, i) => report(i + 1, i * 2)))).toHaveLength(GAME.keyGenerations);
  });
});

it('levels never share changes with the starter level', () => {
  const state = addPiece(endTraining(beginWarmUp(newGame(1)), cracked(1)), block, 'Block');
  expect(levelOf(state).pieces).toHaveLength(1);
  expect(STARTER_LEVEL.pieces).toHaveLength(0);
});
