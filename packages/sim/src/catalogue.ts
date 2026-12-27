/** The pieces a visitor can be offered, and how each becomes a piece in a level. */
import type { Piece, SpikeDirection } from './level.ts';
import { agentSeed, createRandom } from './random.ts';
import { GAME } from './settings.ts';

export type Tier = 'mild' | 'medium' | 'nasty';

type Shape =
  | { type: 'block'; w: number; h: number }
  | { type: 'spikes'; length: number }
  | { type: 'saw'; track: number; radius: number; speed: number }
  | { type: 'bounce'; w: number }
  | { type: 'ice'; w: number };

export interface Template {
  id: string;
  name: string;
  tier: Tier;
  shape: Shape;
}

export const CATALOGUE: Template[] = [
  { id: 'block-small', name: 'Block', tier: 'mild', shape: { type: 'block', w: 2, h: 2 } },
  { id: 'platform', name: 'Platform', tier: 'mild', shape: { type: 'block', w: 4, h: 1 } },
  { id: 'spikes-1', name: 'Spike', tier: 'mild', shape: { type: 'spikes', length: 1 } },
  { id: 'spikes-2', name: 'Spikes', tier: 'mild', shape: { type: 'spikes', length: 2 } },
  { id: 'ice-4', name: 'Ice', tier: 'mild', shape: { type: 'ice', w: 4 } },
  { id: 'bounce-1', name: 'Bounce pad', tier: 'mild', shape: { type: 'bounce', w: 1 } },
  { id: 'saw-slow', name: 'Slow saw', tier: 'mild', shape: { type: 'saw', track: 3, radius: 0.6, speed: 3 } },

  { id: 'wall', name: 'Wall', tier: 'medium', shape: { type: 'block', w: 1, h: 3 } },
  { id: 'spikes-3', name: 'Long spikes', tier: 'medium', shape: { type: 'spikes', length: 3 } },
  { id: 'ice-7', name: 'Long ice', tier: 'medium', shape: { type: 'ice', w: 7 } },
  { id: 'bounce-2', name: 'Wide bounce pad', tier: 'medium', shape: { type: 'bounce', w: 2 } },
  { id: 'saw', name: 'Saw', tier: 'medium', shape: { type: 'saw', track: 4, radius: 0.7, speed: 5 } },

  { id: 'wall-tall', name: 'Tall wall', tier: 'nasty', shape: { type: 'block', w: 1, h: 4 } },
  { id: 'spikes-4', name: 'Spike bed', tier: 'nasty', shape: { type: 'spikes', length: 4 } },
  { id: 'saw-big', name: 'Big saw', tier: 'nasty', shape: { type: 'saw', track: 4, radius: 1.1, speed: 5 } },
  { id: 'saw-fast', name: 'Fast saw', tier: 'nasty', shape: { type: 'saw', track: 7, radius: 0.7, speed: 9 } },
  { id: 'ice-10', name: 'Ice rink', tier: 'nasty', shape: { type: 'ice', w: 10 } },
];

export const templateById = (id: string): Template => {
  const template = CATALOGUE.find((entry) => entry.id === id);
  if (!template) throw new Error(`Unknown piece: ${id}`);
  return template;
};

export function tierFor(round: number): Tier {
  return round >= GAME.nastyFrom ? 'nasty' : round >= GAME.mediumFrom ? 'medium' : 'mild';
}

/** The pieces on offer. Never two of the same type. `retry` counts pieces removed so far in this round. */
export function offerPieces(gameSeed: number, round: number, retry: number): Template[] {
  const random = createRandom(agentSeed(gameSeed, round, -2, retry));
  const pool = CATALOGUE.filter((template) => template.tier === tierFor(round));
  const offer: Template[] = [];
  while (offer.length < GAME.piecesOffered && pool.length) {
    const [template] = pool.splice(Math.floor(random() * pool.length), 1);
    if (!offer.some((other) => other.shape.type === template.shape.type)) offer.push(template);
  }
  return offer;
}

const SPIKE_TURNS: SpikeDirection[] = ['up', 'right', 'down', 'left'];

/** How many ways a piece can be turned. */
export function turnsOf({ shape }: Template): number {
  if (shape.type === 'spikes') return 4;
  if (shape.type === 'saw') return 2;
  return shape.type === 'block' && shape.w !== shape.h ? 2 : 1;
}

/** Makes the piece with its middle on a tile. */
export function makePiece({ shape }: Template, x: number, y: number, turn = 0): Piece {
  const from = (centre: number, length: number): number => centre - Math.floor((length - 1) / 2);
  switch (shape.type) {
    case 'block': {
      const [w, h] = turn % 2 ? [shape.h, shape.w] : [shape.w, shape.h];
      return { type: 'block', x: from(x, w), y: from(y, h), w, h };
    }
    case 'spikes': {
      const points = SPIKE_TURNS[turn % 4];
      const flat = points === 'up' || points === 'down';
      const [w, h] = flat ? [shape.length, 1] : [1, shape.length];
      return { type: 'spikes', x: from(x, w), y: from(y, h), w, h, points };
    }
    case 'saw': {
      const { track, radius, speed } = shape;
      const flat = turn % 2 === 0;
      const x1 = from(x, flat ? track + 1 : 1) + 0.5;
      const y1 = from(y, flat ? 1 : track + 1) + 0.5;
      return { type: 'saw', x1, y1, x2: flat ? x1 + track : x1, y2: flat ? y1 : y1 + track, radius, speed };
    }
    case 'bounce':
    case 'ice':
      return { type: shape.type, x: from(x, shape.w), y, w: shape.w };
  }
}
