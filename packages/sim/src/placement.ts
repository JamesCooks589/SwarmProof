/** Decides whether a piece may go somewhere. The same rules apply to visitors and to test builders. */
import { compileLevel, isSolid, isSpikes, Tile, type CompiledLevel, type Level, type Piece } from './level.ts';
import { getRoute } from './route.ts';
import { GAME } from './settings.ts';

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The area a piece can ever touch, including the whole path of a saw. */
function areaOf(piece: Piece): Box {
  if (piece.type === 'saw') {
    const { x1, y1, x2, y2, radius: r } = piece;
    return { x1: Math.min(x1, x2) - r, y1: Math.min(y1, y2) - r, x2: Math.max(x1, x2) + r, y2: Math.max(y1, y2) + r };
  }
  const h = 'h' in piece ? piece.h : 1;
  return { x1: piece.x, y1: piece.y, x2: piece.x + piece.w, y2: piece.y + h };
}

const overlaps = (a: Box, b: Box): boolean => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

/** Returns why a piece cannot go here, in words a visitor can act on, or nothing if it can. */
export function placementProblem(level: Level, compiled: CompiledLevel, piece: Piece): string | undefined {
  const { width, height, tiles } = compiled;
  const tileAt = (x: number, y: number): number => tiles[y * width + x];
  const area = areaOf(piece);

  // The middle of a saw must stay in open space, but its blade may dip into the floor.
  const body: Box =
    piece.type === 'saw'
      ? { x1: piece.x1 - 0.5, y1: piece.y1 - 0.5, x2: piece.x2 + 0.5, y2: piece.y2 + 0.5 }
      : area;
  if (body.x1 < 0 || body.y1 < 0 || body.x2 > width || body.y2 > height) return 'That goes outside the level.';

  const { start, exit } = level;
  const margin = GAME.clearance;
  const around = (x: number, y: number, h: number): Box => ({ x1: x - margin, y1: y - margin, x2: x + 1 + margin, y2: y + h + margin });
  if (overlaps(area, around(start.x, start.y, 1))) return 'That is too close to the start.';
  if (overlaps(area, around(exit.x, exit.y, 2))) return 'That is too close to the exit.';

  for (let y = body.y1; y < body.y2; y++) {
    for (let x = body.x1; x < body.x2; x++) {
      const tile = tileAt(x, y);
      if (piece.type === 'ice' || piece.type === 'bounce') {
        if (tile !== Tile.Solid) return 'That needs to replace plain ground.';
        if (y === 0 || tileAt(x, y - 1) !== Tile.Empty) return 'That needs open space above it.';
      } else if (tile !== Tile.Empty) return 'Something is already there.';
      if (piece.type === 'spikes') {
        const backX = x + (piece.points === 'left' ? 1 : piece.points === 'right' ? -1 : 0);
        const backY = y + (piece.points === 'up' ? 1 : piece.points === 'down' ? -1 : 0);
        const outside = backX < 0 || backX >= width || backY < 0;
        const backed = outside || (backY < height && isSolid(tileAt(backX, backY)));
        if (!backed) return 'Spikes must be fixed to something solid. Try turning them.';
      }
    }
  }
  if (piece.type === 'block' && level.pieces.some((other) => other.type === 'saw' && overlaps(area, areaOf(other)))) {
    return 'A saw needs that space.';
  }

  const next = compileLevel({ ...level, pieces: [...level.pieces, piece] });
  return hasOpenPath(next) ? undefined : 'That would seal off the exit completely.';
}

/** Whether open space connects the start to the exit. It says nothing about whether the jumps are possible. */
function hasOpenPath({ source, tiles, width, height }: CompiledLevel): boolean {
  const seen = new Uint8Array(tiles.length);
  const goal = source.exit.y * width + source.exit.x;
  const queue = [source.start.y * width + source.start.x];
  seen[queue[0]] = 1;
  while (queue.length) {
    const cell = queue.pop()!;
    if (cell === goal) return true;
    const x = cell % width;
    const y = (cell - x) / width;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const next = ny * width + nx;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[next]) continue;
      if (isSolid(tiles[next]) || isSpikes(tiles[next])) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return false;
}

/** False if the route finder sees no way to jump to the exit. It can be wrong, so this is only a warning. */
export function looksBeatable(level: Level): boolean {
  return getRoute(compileLevel(level)).found;
}
