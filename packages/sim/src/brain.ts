/**
 * An agent's brain: a small feed-forward network with one hidden layer.
 * There is no training here. Weights are just numbers that evolution will change.
 */
import { isSolid, isSpikes, sawDirection, sawFraction, Tile } from './level.ts';
import { createRandom } from './random.ts';
import { getRoute } from './route.ts';
import { BRAIN, PLAYER, TICKS_PER_SECOND } from './settings.ts';
import { Button, type World } from './world.ts';

const RAY_COUNT = 8;
const VALUES_PER_RAY = 4; // solid distance, hazard distance, is ice, is bounce pad
const HAZARDS_SEEN = 2;
const VALUES_PER_HAZARD = 4; // x, y, x speed, y speed

export const INPUTS = RAY_COUNT * VALUES_PER_RAY + 8 + HAZARDS_SEEN * VALUES_PER_HAZARD + 2;
export const OUTPUTS = 3; // left, right, jump
export const WEIGHTS = (INPUTS + 1) * BRAIN.hidden + (BRAIN.hidden + 1) * OUTPUTS;

const DIAGONAL = 0.7071067811865476;
const RAY_X = [1, DIAGONAL, 0, -DIAGONAL, -1, -DIAGONAL, 0, DIAGONAL];
const RAY_Y = [0, DIAGONAL, 1, DIAGONAL, 0, -DIAGONAL, -1, -DIAGONAL];

/** Weights are 32-bit floats, so a saved brain is identical to the one that ran. */
export function randomBrain(seed: number): Float32Array {
  const random = createRandom(seed);
  const weights = new Float32Array(WEIGHTS);
  for (let i = 0; i < WEIGHTS; i++) {
    // Three uniform numbers added together make a rough bell curve without Math.log or Math.cos.
    weights[i] = (random() + random() + random() - 1.5) * 2 * BRAIN.initialWeightScale;
  }
  return weights;
}

/** Squashes any number into -1..1. Used instead of tanh, which can differ between browsers. */
const squash = (x: number): number => x / (1 + (x < 0 ? -x : x));

export class BrainRunner {
  readonly inputs = new Float64Array(INPUTS);
  private readonly hidden = new Float64Array(BRAIN.hidden);
  /** Which inputs are not zero. About half are zero, and skipping those changes nothing but speed. */
  private readonly active = new Int32Array(INPUTS);

  /** Looks at the world and returns the buttons to press this tick. */
  decide(weights: Float32Array, world: World): number {
    this.sense(world);
    const { inputs, hidden, active } = this;
    let activeCount = 0;
    for (let i = 0; i < INPUTS; i++) if (inputs[i] !== 0) active[activeCount++] = i;
    let w = 0;
    for (let h = 0; h < BRAIN.hidden; h++) {
      let sum = weights[w++]; // bias
      for (let a = 0; a < activeCount; a++) {
        const i = active[a];
        sum += weights[w + i] * inputs[i];
      }
      w += INPUTS;
      hidden[h] = squash(sum);
    }
    let buttons = 0;
    for (let o = 0; o < OUTPUTS; o++) {
      let sum = weights[w++]; // bias
      for (let h = 0; h < BRAIN.hidden; h++) sum += weights[w++] * hidden[h];
      if (sum > 0) buttons |= o === 0 ? Button.Left : o === 1 ? Button.Right : Button.Jump;
    }
    return buttons;
  }

  /** Fills `inputs`. Deliberately leaves out absolute position and time. */
  private sense(world: World): void {
    const { inputs } = this;
    const centreX = world.x + PLAYER.width / 2;
    const centreY = world.y + PLAYER.height / 2;
    let i = 0;

    for (let ray = 0; ray < RAY_COUNT; ray++) {
      this.castRay(world, centreX, centreY, RAY_X[ray], RAY_Y[ray], i);
      i += VALUES_PER_RAY;
    }

    inputs[i++] = world.vx / PLAYER.runSpeed;
    inputs[i++] = world.vy / PLAYER.maxFallSpeed;
    inputs[i++] = world.grounded ? 1 : 0;
    inputs[i++] = world.wallLeft ? 1 : 0;
    inputs[i++] = world.wallRight ? 1 : 0;
    inputs[i++] = world.surface === Tile.Ice ? 1 : 0;
    inputs[i++] = world.surface === Tile.Bounce ? 1 : 0;
    // Jump must be released before it works again, so the brain needs to know it is held.
    inputs[i++] = world.jumpHeld ? 1 : 0;

    this.senseMovingHazards(world, centreX, centreY, i);
    i += HAZARDS_SEEN * VALUES_PER_HAZARD;

    const { level } = world;
    const route = getRoute(level);
    const tileX = Math.floor(centreX);
    const tileY = Math.floor(centreY);
    const inside = tileX >= 0 && tileY >= 0 && tileX < level.width && tileY < level.height;
    inputs[i++] = inside ? route.directionX[tileY * level.width + tileX] : 0;
    inputs[i++] = inside ? route.directionY[tileY * level.width + tileX] : 0;
  }

  /** Walks tile by tile along a ray until it meets something solid. Closer things give bigger values. */
  private castRay(world: World, x: number, y: number, dx: number, dy: number, offset: number): void {
    const { inputs } = this;
    const { level } = world;
    let tileX = Math.floor(x);
    let tileY = Math.floor(y);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const perTileX = dx === 0 ? Infinity : 1 / (dx * stepX);
    const perTileY = dy === 0 ? Infinity : 1 / (dy * stepY);
    let nextX = dx === 0 ? Infinity : (dx > 0 ? tileX + 1 - x : x - tileX) * perTileX;
    let nextY = dy === 0 ? Infinity : (dy > 0 ? tileY + 1 - y : y - tileY) * perTileY;

    const { width, height, tiles } = level;
    let solid: number = BRAIN.rayRange;
    let hazard: number = BRAIN.rayRange;
    let surface: number = Tile.Empty;
    let travelled = 0;
    while (travelled < BRAIN.rayRange) {
      // The same rules as World.tileAt, written out here because this is the busiest loop in the game.
      const below = tileY >= height;
      const tile =
        tileX < 0 || tileX >= width || tileY < 0 ? Tile.Solid : below ? Tile.Empty : tiles[tileY * width + tileX];
      if (isSolid(tile)) {
        solid = travelled;
        surface = tile;
        break;
      }
      // Falling out of the bottom of the level is as deadly as spikes.
      if (hazard === BRAIN.rayRange && (isSpikes(tile) || below)) hazard = travelled;
      if (below) break;
      if (nextX < nextY) {
        travelled = nextX;
        nextX += perTileX;
        tileX += stepX;
      } else {
        travelled = nextY;
        nextY += perTileY;
        tileY += stepY;
      }
    }

    for (const saw of level.saws) {
      const t = sawFraction(saw, world.tick + world.sawOffset);
      const toX = saw.x1 + (saw.x2 - saw.x1) * t - x;
      const toY = saw.y1 + (saw.y2 - saw.y1) * t - y;
      const along = toX * dx + toY * dy;
      const missSquared = toX * toX + toY * toY - along * along;
      const radiusSquared = saw.radius * saw.radius;
      if (missSquared >= radiusSquared) continue;
      const half = Math.sqrt(radiusSquared - missSquared);
      if (along + half < 0) continue; // behind the ray
      const hit = Math.max(0, along - half);
      if (hit < hazard && hit < solid) hazard = hit;
    }

    inputs[offset] = 1 - solid / BRAIN.rayRange;
    inputs[offset + 1] = 1 - hazard / BRAIN.rayRange;
    inputs[offset + 2] = surface === Tile.Ice ? 1 : 0;
    inputs[offset + 3] = surface === Tile.Bounce ? 1 : 0;
  }

  /** Position and movement of the two nearest saws, relative to the agent. Zeros if there are none in range. */
  private senseMovingHazards(world: World, x: number, y: number, offset: number): void {
    const { inputs } = this;
    inputs.fill(0, offset, offset + HAZARDS_SEEN * VALUES_PER_HAZARD);
    let nearest = Infinity;
    let second = Infinity;
    for (const saw of world.level.saws) {
      const t = sawFraction(saw, world.tick + world.sawOffset);
      const dx = saw.x1 + (saw.x2 - saw.x1) * t - x;
      const dy = saw.y1 + (saw.y2 - saw.y1) * t - y;
      const distance = dx * dx + dy * dy;
      if (distance >= second) continue;
      let slot = offset + VALUES_PER_HAZARD;
      if (distance < nearest) {
        inputs.copyWithin(slot, offset, slot);
        second = nearest;
        nearest = distance;
        slot = offset;
      } else second = distance;

      const direction = sawDirection(saw, world.tick + world.sawOffset);
      const perSecond = saw.legTicks ? (direction * TICKS_PER_SECOND) / saw.legTicks : 0;
      // Fade with distance. Otherwise a saw far behind an agent can outweigh the way to the exit.
      const nearness = Math.max(0, 1 - Math.sqrt(distance) / BRAIN.sawRange);
      inputs[slot] = nearness * squash(dx / 4);
      inputs[slot + 1] = nearness * squash(dy / 4);
      inputs[slot + 2] = (nearness * ((saw.x2 - saw.x1) * perSecond - world.vx)) / PLAYER.runSpeed;
      inputs[slot + 3] = (nearness * ((saw.y2 - saw.y1) * perSecond - world.vy)) / PLAYER.maxFallSpeed;
    }
  }
}
