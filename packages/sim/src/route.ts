/**
 * Finds the way to the exit using what the character can really do.
 *
 * From every place the character can stand, cling to a wall or be thrown by a
 * bounce pad, it tries a few dozen simple moves in the real physics and notes
 * where each one leads. That gives a map of possible moves, and the quickest
 * path through the map is the route. Saws are ignored because they move.
 */
import { isSolid, Tile, type CompiledLevel } from './level.ts';
import { PIECES, PLAYER, ROUTE, TICKS_PER_SECOND } from './settings.ts';
import { Button, Status, World } from './world.ts';

export interface Route {
  /** False if no way through was found. The distances are then a plain flood fill. */
  found: boolean;
  /** How far each tile is from the exit, in tiles of running time. -1 means no known way. */
  distance: Float64Array;
  /** Direction from each tile towards a point a little further along the route. */
  directionX: Float64Array;
  directionY: Float64Array;
}

const TILES_PER_TICK = PLAYER.runSpeed / TICKS_PER_SECOND;

const Kind = { Stand: 0, WallLeft: 1, WallRight: 2, Bounce: 3 } as const;
const KINDS = 4;

/** One simple way of moving: a direction, perhaps changed once, with jump held at the start. */
interface Move {
  jumpTicks: number;
  first: number;
  switchAt: number;
  second: number;
}

function makeMoves(jumpHolds: readonly number[], switchTimes: readonly number[]): Move[] {
  const moves: Move[] = [];
  for (const jumpTicks of jumpHolds) {
    for (const first of [-1, 0, 1]) {
      moves.push({ jumpTicks, first, switchAt: Infinity, second: 0 });
      for (const switchAt of switchTimes) {
        for (const second of [-1, 0, 1]) if (second !== first) moves.push({ jumpTicks, first, switchAt, second });
      }
    }
  }
  return moves;
}

const MOVES = {
  stand: [...makeMoves(ROUTE.jumpHolds, ROUTE.standSwitches), ...makeMoves([0], ROUTE.walkSwitches).filter((m) => m.first)],
  wall: [...makeMoves(ROUTE.jumpHolds, ROUTE.wallSwitches), ...makeMoves([0], [])],
  bounce: makeMoves([0], ROUTE.bounceSwitches),
};

/** What happened during one move: tiles passed through and places reached, with the tick of each. */
interface Trace {
  from: number;
  cells: [cell: number, tick: number][];
  reached: [place: number, tick: number][];
}

const routes = new WeakMap<CompiledLevel, Route>();

/** The route for a level. Worked out once, the first time it is needed. */
export function getRoute(level: CompiledLevel): Route {
  let route = routes.get(level);
  if (!route) routes.set(level, (route = findRoute(level) ?? floodRoute(level)));
  return route;
}

function findRoute(level: CompiledLevel): Route | undefined {
  const { width, height } = level;
  const cellCount = width * height;
  const exitPlace = cellCount * KINDS;
  const { exit } = level.source;
  const still: CompiledLevel = { ...level, saws: [] };

  // The start may hang in the air, so drop to the floor first.
  const drop = new World(still);
  while (!drop.grounded && drop.status === Status.Alive && drop.vy >= 0 && drop.tick < 200) drop.step(0);
  if (drop.status !== Status.Alive) return undefined;
  const startPlace = groundPlace(drop, drop.vy < 0 ? Kind.Bounce : Kind.Stand);

  // Explore every place that can be reached from the start.
  const traces: Trace[] = [];
  const known = new Set([startPlace]);
  const waiting = [startPlace];
  while (waiting.length) {
    const place = waiting.pop()!;
    const kind = place % KINDS;
    const moves = kind === Kind.Stand ? MOVES.stand : kind === Kind.Bounce ? MOVES.bounce : MOVES.wall;
    for (const move of moves) {
      const trace = tryMove(still, place, move, exitPlace);
      if (!trace) continue;
      traces.push(trace);
      for (const [next] of trace.reached) {
        if (next === exitPlace || known.has(next)) continue;
        known.add(next);
        waiting.push(next);
      }
    }
  }

  // Work backwards from the exit to find the quickest way from each place (Dijkstra's algorithm).
  const arriving = new Map<number, [from: number, ticks: number][]>();
  for (const { from, reached } of traces) {
    for (const [to, ticks] of reached) {
      if (!arriving.has(to)) arriving.set(to, []);
      arriving.get(to)!.push([from, ticks]);
    }
  }
  const ticksToExit = new Map<number, number>([[exitPlace, 0]]);
  const nextPlace = new Map<number, number>();
  const buckets: number[][] = [[exitPlace]];
  for (let ticks = 0; ticks < buckets.length; ticks++) {
    for (const place of buckets[ticks] ?? []) {
      if (ticksToExit.get(place) !== ticks) continue;
      for (const [from, cost] of arriving.get(place) ?? []) {
        const total = ticks + cost;
        if (total >= (ticksToExit.get(from) ?? Infinity)) continue;
        ticksToExit.set(from, total);
        nextPlace.set(from, place);
        (buckets[total] ??= []).push(from);
      }
    }
  }
  if (!ticksToExit.has(startPlace)) return undefined;

  // Give every tile a distance and the place it leads to.
  const best = new Float64Array(cellCount).fill(Infinity);
  const leadsTo = new Int32Array(cellCount).fill(-1);
  const offer = (cell: number, ticks: number, place: number): void => {
    if (ticks >= best[cell]) return;
    best[cell] = ticks;
    leadsTo[cell] = place;
  };
  for (const { cells, reached } of traces) {
    let event = reached.length - 1;
    let cheapest = Infinity; // time of arrival plus the time from there to the exit
    let target = -1;
    for (let i = cells.length - 1; i >= 0; i--) {
      const [cell, tick] = cells[i];
      for (; event >= 0 && reached[event][1] >= tick; event--) {
        const total = reached[event][1] + (ticksToExit.get(reached[event][0]) ?? Infinity);
        if (total < cheapest) {
          cheapest = total;
          target = reached[event][0];
        }
      }
      if (target >= 0) offer(cell, cheapest - tick, target);
    }
  }
  // Where the character can stand, being able to act matters more than flying past.
  for (const [place, ticks] of ticksToExit) {
    if (place === exitPlace || place % KINDS !== Kind.Stand) continue;
    const cell = (place - Kind.Stand) / KINDS;
    best[cell] = ticks;
    leadsTo[cell] = nextPlace.get(place)!;
  }
  for (const y of [exit.y, exit.y + 1]) best[y * width + exit.x] = 0;

  const distance = new Float64Array(cellCount).fill(-1);
  const directionX = new Float64Array(cellCount);
  const directionY = new Float64Array(cellCount);
  for (let cell = 0; cell < cellCount; cell++) {
    if (best[cell] === Infinity) continue;
    distance[cell] = best[cell] * TILES_PER_TICK;
    if (leadsTo[cell] < 0) continue;
    const x = cell % width;
    const y = (cell - x) / width;
    // Look along the route to a point a few tiles away, so the direction is steady.
    let place = leadsTo[cell];
    let dx = 0;
    let dy = 0;
    for (;;) {
      const target = place === exitPlace ? (exit.y + 1) * width + exit.x : Math.floor(place / KINDS);
      dx = (target % width) - x;
      dy = Math.floor(target / width) - y;
      if (place === exitPlace || dx * dx + dy * dy >= ROUTE.lookAhead * ROUTE.lookAhead) break;
      place = nextPlace.get(place)!;
    }
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length > 0) {
      directionX[cell] = dx / length;
      directionY[cell] = dy / length;
    }
  }
  return { found: true, distance, directionX, directionY };
}

/** Plays one move from one place. Returns nothing if it leads nowhere. */
function tryMove(level: CompiledLevel, place: number, move: Move, exitPlace: number): Trace | undefined {
  const kind = place % KINDS;
  const cell = (place - kind) / KINDS;
  const column = cell % level.width;
  const row = (cell - column) / level.width;

  const world = new World(level);
  if (kind === Kind.WallLeft || kind === Kind.WallRight) {
    const x = kind === Kind.WallLeft ? column : column + 1 - PLAYER.width;
    world.placeAt(x, row + (1 - PLAYER.height) / 2, 0, 0, false);
    if (!(kind === Kind.WallLeft ? world.wallLeft : world.wallRight)) return undefined;
  } else {
    const onIce = level.tiles[cell + level.width] === Tile.Ice;
    const speed = move.first * PLAYER.runSpeed * (onIce ? ROUTE.iceRunUp : 1);
    const bouncing = kind === Kind.Bounce;
    world.placeAt(column + (1 - PLAYER.width) / 2, row + 1 - PLAYER.height, speed, bouncing ? -PIECES.bounceSpeed : 0, !bouncing);
  }
  if (world.status !== Status.Alive) return undefined;

  const trace: Trace = { from: place, cells: [[cell, 0]], reached: [] };
  let lastCell = cell;
  for (let tick = 0; tick < ROUTE.maxMoveTicks; tick++) {
    const direction = tick < move.switchAt ? move.first : move.second;
    world.step(
      (direction < 0 ? Button.Left : direction > 0 ? Button.Right : 0) | (tick < move.jumpTicks ? Button.Jump : 0),
    );
    const now = tick + 1;
    const status: number = world.status;
    if (status === Status.Dead) break;
    const here = cellOf(world);
    if (here !== lastCell && here >= 0) {
      trace.cells.push([here, now]);
      lastCell = here;
    }
    if (status === Status.Finished) {
      trace.reached.push([exitPlace, now]);
      break;
    }
    if (world.vy === -PIECES.bounceSpeed) {
      trace.reached.push([groundPlace(world, Kind.Bounce), now]);
      break;
    }
    if (world.grounded) {
      const landed = groundPlace(world, Kind.Stand);
      if (landed !== place) {
        trace.reached.push([landed, now]);
        break;
      }
      if (move.jumpTicks > 0 || kind !== Kind.Stand || world.vx === 0) break;
    } else if (here >= 0) {
      if (world.wallLeft) noteWall(trace, here * KINDS + Kind.WallLeft, now);
      if (world.wallRight) noteWall(trace, here * KINDS + Kind.WallRight, now);
    }
  }
  return trace.reached.length ? trace : undefined;
}

function noteWall(trace: Trace, place: number, tick: number): void {
  if (place !== trace.from && !trace.reached.some(([seen]) => seen === place)) trace.reached.push([place, tick]);
}

function cellOf(world: World): number {
  const x = Math.floor(world.x + PLAYER.width / 2);
  const y = Math.floor(world.y + PLAYER.height / 2);
  const { width, height } = world.level;
  return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
}

/** The place under a character on the ground, even if only one foot is on the edge. */
function groundPlace(world: World, kind: number): number {
  const row = Math.floor(world.y + PLAYER.height - 0.5);
  const middle = Math.floor(world.x + PLAYER.width / 2);
  const candidates = [middle, Math.floor(world.x), Math.floor(world.x + PLAYER.width)];
  const column = candidates.find((x) => isSolid(world.tileAt(x, row + 1))) ?? middle;
  return (row * world.level.width + column) * KINDS + kind;
}

/** Steps to the exit through open tiles, ignoring jump height. Only used when no real route is found. */
function floodRoute(level: CompiledLevel): Route {
  const { width, height, tiles } = level;
  const { exit } = level.source;
  const distance = new Float64Array(tiles.length).fill(-1);
  const directionX = new Float64Array(tiles.length);
  const directionY = new Float64Array(tiles.length);
  const queue = [(exit.y + 1) * width + exit.x, exit.y * width + exit.x];
  for (const cell of queue) distance[cell] = 0;
  for (let head = 0; head < queue.length; head++) {
    const from = queue[head];
    const fromX = from % width;
    const fromY = (from - fromX) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = fromX + dx;
      const y = fromY + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const to = y * width + x;
      if (distance[to] !== -1 || isSolid(tiles[to])) continue;
      distance[to] = distance[from] + 1;
      directionX[to] = -dx;
      directionY[to] = -dy;
      queue.push(to);
    }
  }
  return { found: false, distance, directionX, directionY };
}
