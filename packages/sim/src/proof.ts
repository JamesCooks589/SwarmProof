/**
 * Where the visitor starts when they must prove a level can be beaten.
 *
 * The swarm has already shown that the first part is possible, sometimes with
 * jumps no person could time. So the visitor starts from safe ground the best
 * agent stood on, just before the newest trap, or before the place it got stuck
 * if it never reached that trap.
 */
import { Attempt, Outcome } from './attempt.ts';
import { compileLevel, isSolid, Tile, type CompiledLevel, type Level, type Piece } from './level.ts';
import { getRoute } from './route.ts';
import { PLAYER, PROOF } from './settings.ts';
import { Status, World } from './world.ts';

export interface ProofStart {
  /** Tile the visitor starts in. */
  x: number;
  y: number;
  /** When the best agent stood there. Saws start from this moment, so its ghost can run alongside. */
  tick: number;
}

export function proofStart(level: Level, champion: Float32Array): ProofStart {
  const compiled = compileLevel(level);
  const { distance } = getRoute(compiled);
  const newest = level.pieces.at(-1);
  const run = new Attempt(compiled, champion);
  const checked = new Map<number, boolean>();

  const levelStart: ProofStart = { ...level.start, tick: 0 };
  /** The latest safe ground so far. */
  let ground = levelStart;
  /** The latest safe ground when the agent last came near the newest trap. */
  let beforeTrap: ProofStart | undefined;
  /** Both of those as they were when the agent got furthest. What it did afterwards does not matter. */
  let atFurthest = { ground, beforeTrap };
  let wasNear = false;
  while (run.outcome === Outcome.Running) {
    run.step();
    const { world } = run;
    const near = newest !== undefined && isNear(compiled, newest, world);
    if (near && !wasNear) beforeTrap = ground;
    wasNear = near;
    if (!near && world.grounded && world.status === Status.Alive) {
      const y = Math.floor(world.y + PLAYER.height / 2);
      // Under its middle, or under either foot if it is on the edge of something.
      for (const under of [world.x + PLAYER.width / 2, world.x, world.x + PLAYER.width]) {
        const x = Math.floor(under);
        const cell = y * compiled.width + x;
        if (!checked.has(cell)) checked.set(cell, distance[cell] >= PROOF.exitMargin && isSafe(compiled, x, y));
        if (!checked.get(cell)) continue;
        ground = { x, y, tick: world.tick };
        break;
      }
    }
    if (run.progressTick === world.tick) atFurthest = { ground, beforeTrap };
  }
  return atFurthest.beforeTrap ?? atFurthest.ground;
}

/** The same level, starting from somewhere else. */
export const levelFrom = (level: Level, { x, y }: ProofStart): Level => ({ ...level, start: { x, y } });

/** Whether a character can stand here for as long as it likes, wherever the saws are. */
function isSafe(level: CompiledLevel, x: number, y: number): boolean {
  const below = y + 1 < level.height ? level.tiles[(y + 1) * level.width + x] : Tile.Empty;
  if (!isSolid(below) || below === Tile.Bounce || level.tiles[y * level.width + x] !== Tile.Empty) return false;
  const world = new World(level);
  world.placeAt(x + (1 - PLAYER.width) / 2, y + 1 - PLAYER.height, 0, 0, true);
  // Every saw has been everywhere it goes after one trip there and back.
  const longest = Math.max(0, ...level.saws.map((saw) => saw.legTicks * 2));
  for (let tick = 0; tick <= longest && world.status === Status.Alive; tick++) world.step(0);
  return world.status === Status.Alive;
}

/** Whether a character is close to a piece, with nothing solid in between, such as the floor above. */
function isNear(level: CompiledLevel, piece: Piece, { x, y }: World): boolean {
  const { left, top, right, bottom } = areaOf(piece);
  if (Math.max(left - (x + PLAYER.width), x - right, top - (y + PLAYER.height), y - bottom) >= PROOF.trapMargin) return false;
  const fromX = x + PLAYER.width / 2;
  const fromY = y + PLAYER.height / 2;
  const toX = Math.max(left, Math.min(right, fromX));
  const toY = Math.max(top, Math.min(bottom, fromY));
  // Stop just short of the piece, which may be solid itself.
  const samples = 16;
  for (let i = 0; i < samples; i++) {
    const tileX = Math.floor(fromX + ((toX - fromX) * i) / samples);
    const tileY = Math.floor(fromY + ((toY - fromY) * i) / samples);
    if (tileY >= 0 && tileY < level.height && isSolid(level.tiles[tileY * level.width + tileX])) return false;
  }
  return true;
}

function areaOf(piece: Piece): { left: number; top: number; right: number; bottom: number } {
  if (piece.type === 'saw') {
    const { x1, y1, x2, y2, radius } = piece;
    return { left: Math.min(x1, x2) - radius, top: Math.min(y1, y2) - radius, right: Math.max(x1, x2) + radius, bottom: Math.max(y1, y2) + radius };
  }
  // Ice and bounce pads are part of the ground, and only their top matters.
  const height = 'h' in piece ? piece.h : 0;
  return { left: piece.x, top: piece.y, right: piece.x + piece.w, bottom: piece.y + height };
}
