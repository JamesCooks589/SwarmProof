/**
 * Every tunable number in the simulation lives here.
 *
 * Distances are in tiles, speeds in tiles per second, and anything ending in
 * `Ticks` counts simulation steps (60 per second).
 *
 * Changing any value changes how replays play out, so bump SIM_VERSION too.
 */
export const SIM_VERSION = 8;

export const TICKS_PER_SECOND = 60;
export const DT = 1 / TICKS_PER_SECOND;

export const PLAYER = {
  width: 0.7,
  height: 0.9,

  runSpeed: 9,
  groundAccel: 90,
  groundFriction: 80,
  airAccel: 60,
  airFriction: 25,
  iceAccel: 14,
  iceFriction: 3,

  jumpSpeed: 17.5,
  /** Gravity while rising. Lower than fallGravity, so jumps float up and drop fast. */
  riseGravity: 46,
  fallGravity: 64,
  maxFallSpeed: 20,
  /** Upward speed is multiplied by this when jump is released early. */
  jumpReleaseFactor: 0.45,
  /** A jump still works this long after walking off a ledge. */
  coyoteTicks: 5,
  /** A jump pressed this long before landing still happens. */
  jumpBufferTicks: 6,

  wallSlideSpeed: 5,
  wallJumpSpeedX: 9.5,
  wallJumpSpeedY: 16,
  /** After a wall-jump, left and right do nothing for this long. */
  wallJumpLockTicks: 8,
  wallCoyoteTicks: 5,
  /** How close a wall must be to count as touching it. */
  wallReach: 0.06,
} as const;

export const PIECES = {
  bounceSpeed: 26,
  /** Saws hurt slightly inside their drawn edge, so near misses feel fair. */
  sawHitScale: 0.88,
  /** Spike hit area: how far it is inset at the sides, and how tall it is. */
  spikeInset: 0.15,
  spikeHeight: 0.5,
} as const;

export const ATTEMPT = {
  maxTicks: 20 * TICKS_PER_SECOND,
  /** An attempt ends after this long without getting closer to the exit. */
  stallTicks: 4 * TICKS_PER_SECOND,
} as const;

export const BRAIN = {
  hidden: 16,
  rayRange: 12,
  /** Saws further away than this are not sensed, and nearer ones are sensed more strongly. */
  sawRange: 12,
  /** Spread of the random starting weights. */
  initialWeightScale: 1,
} as const;

/** Which moves the route finder tries from each place. More moves find more routes but take longer. */
export const ROUTE = {
  jumpHolds: [3, 24],
  standSwitches: [8, 16, 24],
  walkSwitches: [8, 16],
  wallSwitches: [12, 20],
  bounceSwitches: [15, 30, 45],
  /** On ice, assume a run-up only reaches this share of full speed. */
  iceRunUp: 0.6,
  maxMoveTicks: 120,
  /** The direction an agent is given points this many tiles ahead. */
  lookAhead: 2.5,
} as const;

export const EVOLUTION = {
  /** Best agents kept unchanged. */
  elites: 6,
  /** Agents drawn for each parent contest. Higher means the best breed more often. */
  tournament: 3,
  /** Chance of each weight changing in a child. */
  mutationRate: 0.08,
  mutationSize: 0.5,
  /** Chance of a child having two parents. */
  crossoverRate: 0.3,
  /** Random newcomers added every generation. */
  newcomers: 10,
  /** No family may take more than this share of the parent places. */
  maxFamilyShare: 0.4,
  /** After this many generations without progress, mutate more and add more newcomers. */
  stallAfter: 8,
  stalledMutationBoost: 2,
  stalledNewcomers: 20,
} as const;

export const ROUND = {
  /** A level is cracked when this share of the swarm finishes in one generation, so one lucky run is not enough. */
  crackShare: 0.05,
  /** Getting this many tiles further than ever before in the round counts as progress. */
  meaningfulProgress: 0.5,
  /** The swarm gives up after this many generations in a row without progress. */
  giveUpAfter: 25,
  /**
   * If the best agent is still alive when the swarm is about to give up, or wandered off before it
   * died, it got past the traps but got stuck. The swarm then gets this many more generations, once per round.
   */
  secondWind: 25,
  /** An agent that dies this long after its furthest point wandered off. That counts as stuck, not as beaten by a trap. */
  wanderTicks: 60,
  generationCap: 150,
  warmUpCap: 300,
  /** After cracking a level, train until this share finishes or this many generations pass. */
  catchUpShare: 0.2,
  catchUpGenerations: 15,
  /** The warm-up practises for longer, so the first trap does not finish the swarm off. */
  warmUpCatchUpShare: 0.4,
  warmUpCatchUpGenerations: 40,
} as const;

export const GAME = {
  rounds: 10,
  /** In the first few rounds the swarm keeps trying for longer, so one good trap rarely ends the game. */
  earlyRounds: 3,
  earlyPatience: 60,
  piecesOffered: 3,
  /** The first round that offers medium pieces, and the first that offers nasty ones. */
  mediumFrom: 4,
  nastyFrom: 7,
  /** Pieces must stay more than this many tiles away from the start and exit. */
  clearance: 1,
  /** Most key generations kept for each round's replay. */
  keyGenerations: 5,
} as const;

/** Where the visitor starts when they must beat a level the swarm could not. */
export const PROOF = {
  /** They start at least this many tiles before the newest trap. */
  trapMargin: 1.5,
  /** They start at least this far from the exit, in tiles along the route. */
  exitMargin: 10,
} as const;

export const SWARM = {
  size: 200,
  /** How many attempts a worker takes at a time. */
  chunkSize: 10,
} as const;
