/**
 * Levels are plain data: a tile map plus a list of placed pieces.
 * compileLevel turns that into fast lookup arrays for the simulation.
 */

export const LEVEL_FORMAT = 1;

export type SpikeDirection = 'up' | 'down' | 'left' | 'right';

export type Piece =
  | { type: 'block'; x: number; y: number; w: number; h: number }
  | { type: 'spikes'; x: number; y: number; w: number; h: number; points: SpikeDirection }
  /** The saw's centre travels from (x1, y1) to (x2, y2) and back. */
  | { type: 'saw'; x1: number; y1: number; x2: number; y2: number; radius: number; speed: number }
  | { type: 'bounce'; x: number; y: number; w: number }
  | { type: 'ice'; x: number; y: number; w: number };

export interface Level {
  format: number;
  name: string;
  /** One string per row, top first. '#' is solid and '.' is empty. */
  tiles: string[];
  /** The tile the character starts in. */
  start: { x: number; y: number };
  /** The top tile of the exit, which is two tiles tall. */
  exit: { x: number; y: number };
  pieces: Piece[];
}

export const Tile = {
  Empty: 0,
  Solid: 1,
  Ice: 2,
  Bounce: 3,
  SpikesUp: 4,
  SpikesDown: 5,
  SpikesLeft: 6,
  SpikesRight: 7,
} as const;

export const isSolid = (tile: number): boolean => tile >= Tile.Solid && tile <= Tile.Bounce;
export const isSpikes = (tile: number): boolean => tile >= Tile.SpikesUp;

export interface Saw {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  radius: number;
  /** Ticks to travel one way. Zero means the saw stays still. */
  legTicks: number;
}

export interface CompiledLevel {
  source: Level;
  width: number;
  height: number;
  tiles: Uint8Array;
  saws: Saw[];
}

const SPIKE_TILES = {
  up: Tile.SpikesUp,
  down: Tile.SpikesDown,
  left: Tile.SpikesLeft,
  right: Tile.SpikesRight,
} as const;

export function compileLevel(level: Level): CompiledLevel {
  if (level.format !== LEVEL_FORMAT) throw new Error(`Unknown level format: ${level.format}`);
  const height = level.tiles.length;
  const width = level.tiles[0]?.length ?? 0;
  if (width === 0 || level.tiles.some((row) => row.length !== width)) {
    throw new Error('Every row of a level must be the same length');
  }

  const tiles = new Uint8Array(width * height);
  level.tiles.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const char = row[x];
      if (char !== '#' && char !== '.') throw new Error(`Unknown tile "${char}" at ${x},${y}`);
      tiles[y * width + x] = char === '#' ? Tile.Solid : Tile.Empty;
    }
  });

  const fill = (x: number, y: number, w: number, h: number, tile: number): void => {
    if (![x, y, w, h].every(Number.isInteger) || w < 1 || h < 1 || x < 0 || y < 0 || x + w > width || y + h > height) {
      throw new Error(`Piece does not fit on the grid: ${x},${y} ${w}x${h}`);
    }
    for (let row = y; row < y + h; row++) tiles.fill(tile, row * width + x, row * width + x + w);
  };

  const saws: Saw[] = [];
  for (const piece of level.pieces) {
    switch (piece.type) {
      case 'block':
        fill(piece.x, piece.y, piece.w, piece.h, Tile.Solid);
        break;
      case 'spikes':
        fill(piece.x, piece.y, piece.w, piece.h, SPIKE_TILES[piece.points]);
        break;
      case 'bounce':
        fill(piece.x, piece.y, piece.w, 1, Tile.Bounce);
        break;
      case 'ice':
        fill(piece.x, piece.y, piece.w, 1, Tile.Ice);
        break;
      case 'saw': {
        const { x1, y1, x2, y2, radius, speed } = piece;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (!(radius > 0) || !(speed > 0) || !Number.isFinite(length)) throw new Error('Invalid saw');
        // A whole number of ticks per leg, so the position never drifts.
        saws.push({ x1, y1, x2, y2, radius, legTicks: Math.ceil((length / speed) * 60) });
        break;
      }
    }
  }

  const openAt = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && tiles[y * width + x] === Tile.Empty;
  if (!openAt(level.start.x, level.start.y)) throw new Error('The start is blocked');
  if (!openAt(level.exit.x, level.exit.y) || !openAt(level.exit.x, level.exit.y + 1)) {
    throw new Error('The exit is blocked');
  }

  return { source: level, width, height, tiles, saws };
}

/** Saw position is a pure function of the tick, so it can never drift between machines. */
export function sawFraction(saw: Saw, tick: number): number {
  if (saw.legTicks === 0) return 0;
  const phase = tick % (saw.legTicks * 2);
  return (phase <= saw.legTicks ? phase : saw.legTicks * 2 - phase) / saw.legTicks;
}

/** 1 while travelling out, -1 on the way back, 0 if still. */
export function sawDirection(saw: Saw, tick: number): number {
  if (saw.legTicks === 0) return 0;
  return tick % (saw.legTicks * 2) < saw.legTicks ? 1 : -1;
}
