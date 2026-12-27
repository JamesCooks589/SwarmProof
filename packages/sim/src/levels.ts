import { LEVEL_FORMAT, type Level, type Piece } from './level.ts';

/**
 * The stage 1 test level, using all five pieces once.
 * Route: right along the floor, up the bounce pad, left over the ice,
 * up the shaft by wall-jumping, then left to the exit.
 */
export const FIRST_LEVEL: Level = {
  format: LEVEL_FORMAT,
  name: 'First steps',
  tiles: [
    '........................................',
    '........................................',
    '........................................',
    '...............#........................',
    '...............#........................',
    '...............#........................',
    '...........#...#........................',
    '...........#...#........................',
    '############...#........................',
    '...........#...#........................',
    '...........#...#........................',
    '...........#...#........................',
    '...........#............................',
    '...........#............................',
    '...........#######################......',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '##################...###################',
    '##################...###################',
  ],
  start: { x: 2, y: 19 },
  exit: { x: 2, y: 6 },
  pieces: [
    { type: 'spikes', x: 7, y: 19, w: 2, h: 1, points: 'up' },
    { type: 'block', x: 13, y: 18, w: 2, h: 2 },
    { type: 'saw', x1: 24, y1: 19.2, x2: 31, y2: 19.2, radius: 0.8, speed: 5 },
    { type: 'bounce', x: 35, y: 20, w: 2 },
    { type: 'ice', x: 21, y: 14, w: 8 },
  ],
};

/** Builds a tile map from solid rectangles, which is easier to read and edit than 22 rows of text. */
function tilesFrom(...solids: [x: number, y: number, w: number, h: number][]): string[] {
  return Array.from({ length: 22 }, (_, row) =>
    Array.from({ length: 40 }, (_, column) =>
      solids.some(([x, y, w, h]) => column >= x && column < x + w && row >= y && row < y + h) ? '#' : '.',
    ).join(''),
  );
}

/**
 * Where every game begins: right along the floor, up two steps, then back left
 * along the upper floor to the exit. Long enough to hold ten traps.
 */
export const STARTER_LEVEL: Level = {
  format: LEVEL_FORMAT,
  name: 'Starter',
  tiles: tilesFrom([0, 20, 40, 2], [31, 18, 3, 2], [36, 16, 4, 4], [0, 14, 33, 1]),
  start: { x: 2, y: 19 },
  exit: { x: 4, y: 12 },
  pieces: [],
};

/**
 * Practice courses the swarm goes through after the starter level and before round 1.
 * Without them it meets the visitor's first trap never having seen an obstacle.
 */
export const PRACTICE_LEVELS: Level[] = (
  [
    [
      { type: 'spikes', x: 14, y: 19, w: 2, h: 1, points: 'up' },
      { type: 'block', x: 22, y: 18, w: 2, h: 2 },
      { type: 'spikes', x: 12, y: 13, w: 2, h: 1, points: 'up' },
    ],
    [
      { type: 'block', x: 10, y: 18, w: 1, h: 2 },
      { type: 'spikes', x: 24, y: 19, w: 2, h: 1, points: 'up' },
      { type: 'block', x: 20, y: 12, w: 2, h: 2 },
    ],
    [
      { type: 'spikes', x: 38, y: 15, w: 1, h: 1, points: 'up' },
      { type: 'block', x: 27, y: 12, w: 1, h: 2 },
      { type: 'saw', x1: 17.5, y1: 9.5, x2: 17.5, y2: 13.5, radius: 0.6, speed: 3 },
    ],
    // Two climbs that are too high to jump, so they need a wall-jump.
    [{ type: 'block', x: 36, y: 14, w: 2, h: 2 }],
    [
      { type: 'block', x: 36, y: 14, w: 2, h: 2 },
      { type: 'block', x: 24, y: 11, w: 1, h: 3 },
    ],
  ] satisfies Piece[][]
).map((pieces, i) => ({ ...STARTER_LEVEL, name: `Practice ${i + 1}`, pieces }));

/** Separate levels, each learned from scratch, to test one skill at a time. */
export const TEST_LEVELS: Level[] = [
  {
    format: LEVEL_FORMAT,
    name: 'Gaps and spikes',
    tiles: tilesFrom([0, 20, 11, 2], [14, 20, 10, 2], [27, 18, 13, 4]),
    start: { x: 2, y: 19 },
    exit: { x: 37, y: 16 },
    pieces: [
      { type: 'spikes', x: 18, y: 19, w: 2, h: 1, points: 'up' },
      { type: 'spikes', x: 32, y: 17, w: 1, h: 1, points: 'up' },
    ],
  },
  {
    format: LEVEL_FORMAT,
    name: 'Saws',
    tiles: tilesFrom([0, 20, 40, 2]),
    start: { x: 2, y: 19 },
    exit: { x: 37, y: 18 },
    pieces: [
      { type: 'saw', x1: 10, y1: 19.2, x2: 16, y2: 19.2, radius: 0.8, speed: 5 },
      { type: 'saw', x1: 25, y1: 14, x2: 25, y2: 19, radius: 0.9, speed: 6 },
    ],
  },
  {
    // The exit is just above the start, but a lip blocks the direct climb. The real way is round the right.
    format: LEVEL_FORMAT,
    name: 'Too high',
    tiles: tilesFrom([0, 20, 40, 2], [0, 14, 12, 1], [12, 13, 2, 2], [18, 18, 3, 2], [23, 16, 3, 1], [17, 14, 4, 1]),
    start: { x: 6, y: 19 },
    exit: { x: 3, y: 12 },
    pieces: [{ type: 'spikes', x: 11, y: 15, w: 3, h: 1, points: 'down' }],
  },
  {
    format: LEVEL_FORMAT,
    name: 'Bounce and ice',
    tiles: tilesFrom([0, 20, 22, 2], [17, 14, 23, 1], [33, 12, 7, 2]),
    start: { x: 2, y: 19 },
    exit: { x: 37, y: 10 },
    pieces: [
      { type: 'bounce', x: 13, y: 20, w: 2 },
      { type: 'ice', x: 19, y: 14, w: 9 },
      { type: 'spikes', x: 28, y: 13, w: 1, h: 1, points: 'up' },
    ],
  },
  {
    format: LEVEL_FORMAT,
    name: 'Wall-jump shaft',
    tiles: tilesFrom([0, 20, 40, 2], [17, 8, 1, 10], [21, 12, 1, 8], [21, 12, 19, 1]),
    start: { x: 4, y: 19 },
    exit: { x: 36, y: 10 },
    pieces: [],
  },
  FIRST_LEVEL,
];

/** Three fixed games: ten traps added to the starter level one at a time. */
export const TRAP_LISTS: { name: string; traps: Piece[] }[] = [
  {
    name: 'Spikes first',
    traps: [
      { type: 'spikes', x: 10, y: 19, w: 1, h: 1, points: 'up' },
      { type: 'block', x: 17, y: 18, w: 2, h: 2 },
      { type: 'spikes', x: 25, y: 19, w: 2, h: 1, points: 'up' },
      { type: 'spikes', x: 24, y: 13, w: 1, h: 1, points: 'up' },
      { type: 'saw', x1: 12.5, y1: 19.3, x2: 15.5, y2: 19.3, radius: 0.6, speed: 3 },
      { type: 'ice', x: 17, y: 14, w: 4 },
      { type: 'block', x: 12, y: 12, w: 1, h: 2 },
      { type: 'spikes', x: 17, y: 15, w: 2, h: 1, points: 'down' },
      { type: 'saw', x1: 20.5, y1: 8, x2: 20.5, y2: 13, radius: 0.7, speed: 5 },
      { type: 'spikes', x: 8, y: 13, w: 2, h: 1, points: 'up' },
    ],
  },
  {
    name: 'Slippery',
    traps: [
      { type: 'ice', x: 8, y: 20, w: 5 },
      { type: 'block', x: 22, y: 18, w: 1, h: 2 },
      { type: 'bounce', x: 14, y: 20, w: 1 },
      { type: 'spikes', x: 27, y: 19, w: 2, h: 1, points: 'up' },
      { type: 'ice', x: 22, y: 14, w: 5 },
      { type: 'saw', x1: 18.5, y1: 16, x2: 18.5, y2: 19.4, radius: 0.7, speed: 4 },
      { type: 'block', x: 16, y: 11, w: 1, h: 3 },
      { type: 'spikes', x: 13, y: 13, w: 2, h: 1, points: 'up' },
      { type: 'bounce', x: 9, y: 14, w: 1 },
      { type: 'saw', x1: 19, y1: 13.3, x2: 23, y2: 13.3, radius: 0.6, speed: 4 },
    ],
  },
  {
    name: 'Saws first',
    traps: [
      { type: 'saw', x1: 9, y1: 19.3, x2: 14, y2: 19.3, radius: 0.6, speed: 4 },
      { type: 'spikes', x: 20, y: 19, w: 2, h: 1, points: 'up' },
      { type: 'saw', x1: 26.5, y1: 16, x2: 26.5, y2: 19.4, radius: 0.7, speed: 4 },
      { type: 'block', x: 26, y: 12, w: 2, h: 2 },
      { type: 'spikes', x: 21, y: 13, w: 3, h: 1, points: 'up' },
      { type: 'ice', x: 15, y: 20, w: 4 },
      { type: 'saw', x1: 12, y1: 13.3, x2: 17, y2: 13.3, radius: 0.6, speed: 4 },
      { type: 'spikes', x: 38, y: 15, w: 2, h: 1, points: 'up' },
      { type: 'block', x: 23, y: 18, w: 1, h: 2 },
      { type: 'spikes', x: 8, y: 13, w: 1, h: 1, points: 'up' },
    ],
  },
];

/** The starter level with the first `count` traps of a list. */
export function levelWithTraps(list: { name: string; traps: Piece[] }, count: number): Level {
  return { ...STARTER_LEVEL, name: `${list.name}, ${count} traps`, pieces: list.traps.slice(0, count) };
}
