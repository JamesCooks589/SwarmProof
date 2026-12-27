/**
 * The platformer physics: one character in one level.
 *
 * People and AI both drive this same class with the same three buttons.
 * It uses only + - * / and comparisons, so every machine gets the same result.
 */
import { isSolid, isSpikes, sawFraction, Tile, type CompiledLevel } from './level.ts';
import { DT, PIECES, PLAYER } from './settings.ts';

/** Buttons are bits, so one tick of input is a single small number. */
export const Button = { Left: 1, Right: 2, Jump: 4 } as const;

export const Status = { Alive: 0, Dead: 1, Finished: 2 } as const;

/** Stops a body resting exactly on a tile edge from counting as inside the next tile. */
const EDGE = 1e-6;

const { width: W, height: H } = PLAYER;

function approach(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(value + amount, target);
  return Math.max(value - amount, target);
}

export class World {
  readonly level: CompiledLevel;
  tick = 0;
  /** Added to the tick when placing saws. Zero in the real game; experiments vary it. */
  readonly sawOffset: number;
  status: number = Status.Alive;

  /** Top-left corner of the body. */
  x: number;
  y: number;
  vx = 0;
  vy = 0;

  grounded = false;
  wallLeft = false;
  wallRight = false;
  /** Surface being touched: the floor if grounded, otherwise a wall. */
  surface: number = Tile.Empty;
  jumpHeld = false;

  private coyote = 0;
  private wallCoyote = 0;
  /** Direction pointing away from the last wall touched. */
  private awayFromWall = 0;
  private jumpBuffer = 0;
  private controlLock = 0;
  /** True while releasing jump would cut the current rise short. */
  private canCutJump = false;

  constructor(level: CompiledLevel, sawOffset = 0) {
    this.level = level;
    this.sawOffset = sawOffset;
    const { start } = level.source;
    this.x = start.x + (1 - W) / 2;
    this.y = start.y + 1 - H;
    this.senseContacts();
  }

  /** An independent copy, used by search tools. */
  clone(): World {
    return Object.assign(Object.create(World.prototype) as World, this);
  }

  /** Puts the character somewhere with a given speed. Used by the route finder, never during play. */
  placeAt(x: number, y: number, vx: number, vy: number, grounded: boolean): void {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.grounded = grounded;
    this.coyote = grounded ? PLAYER.coyoteTicks : 0;
    this.senseContacts();
    if (!grounded && vy === 0 && (this.wallLeft || this.wallRight)) {
      this.wallCoyote = PLAYER.wallCoyoteTicks;
      this.awayFromWall = this.wallLeft ? 1 : -1;
    }
    if (this.touchesHazard()) this.status = Status.Dead;
  }

  tileAt(x: number, y: number): number {
    // The sides and top of the level are walls. The bottom is open: fall out and you die.
    if (x < 0 || x >= this.level.width || y < 0) return Tile.Solid;
    if (y >= this.level.height) return Tile.Empty;
    return this.level.tiles[y * this.level.width + x];
  }

  step(buttons: number): void {
    if (this.status !== Status.Alive) return;

    this.steer(buttons);
    this.jump((buttons & Button.Jump) !== 0);
    this.fall(buttons);
    this.moveX(this.vx * DT);
    const landed = this.moveY(this.vy * DT);
    this.tick++;

    this.grounded = landed;
    this.senseContacts();
    if (landed) this.land();
    if (this.grounded) this.coyote = PLAYER.coyoteTicks;
    else if (this.coyote > 0) this.coyote--;

    if (!this.grounded && (this.wallLeft || this.wallRight)) {
      this.wallCoyote = PLAYER.wallCoyoteTicks;
      this.awayFromWall = this.wallLeft ? 1 : -1;
    } else if (this.wallCoyote > 0) this.wallCoyote--;

    if (this.y > this.level.height || this.touchesHazard()) this.status = Status.Dead;
    else if (this.touchesExit()) this.status = Status.Finished;
  }

  private steer(buttons: number): void {
    if (this.controlLock > 0) {
      this.controlLock--;
      return;
    }
    const direction = (buttons & Button.Right ? 1 : 0) - (buttons & Button.Left ? 1 : 0);
    let rate: number;
    if (!this.grounded) rate = direction ? PLAYER.airAccel : PLAYER.airFriction;
    else if (this.surface === Tile.Ice) rate = direction ? PLAYER.iceAccel : PLAYER.iceFriction;
    else rate = direction ? PLAYER.groundAccel : PLAYER.groundFriction;
    this.vx = approach(this.vx, direction * PLAYER.runSpeed, rate * DT);
  }

  private jump(held: boolean): void {
    if (held && !this.jumpHeld) this.jumpBuffer = PLAYER.jumpBufferTicks;
    else if (this.jumpBuffer > 0) this.jumpBuffer--;
    this.jumpHeld = held;

    if (this.jumpBuffer > 0) {
      if (this.coyote > 0) {
        this.vy = -PLAYER.jumpSpeed;
        this.startJump();
      } else if (this.wallCoyote > 0) {
        this.vx = this.awayFromWall * PLAYER.wallJumpSpeedX;
        this.vy = -PLAYER.wallJumpSpeedY;
        this.controlLock = PLAYER.wallJumpLockTicks;
        this.startJump();
      }
    }

    if (this.canCutJump && !held && this.vy < 0) {
      this.vy *= PLAYER.jumpReleaseFactor;
      this.canCutJump = false;
    }
  }

  private startJump(): void {
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.wallCoyote = 0;
    this.canCutJump = true;
  }

  private fall(buttons: number): void {
    const gravity = this.vy < 0 ? PLAYER.riseGravity : PLAYER.fallGravity;
    this.vy = Math.min(this.vy + gravity * DT, PLAYER.maxFallSpeed);
    if (this.vy >= 0) this.canCutJump = false;

    const pushingWall =
      (this.wallLeft && (buttons & Button.Left) !== 0) || (this.wallRight && (buttons & Button.Right) !== 0);
    if (!this.grounded && pushingWall && this.vy > PLAYER.wallSlideSpeed) this.vy = PLAYER.wallSlideSpeed;
  }

  // Nothing moves a whole tile in one tick, so checking the leading edge is enough.

  private moveX(amount: number): void {
    this.x += amount;
    if (amount === 0) return;
    const column = Math.floor(amount > 0 ? this.x + W - EDGE : this.x);
    if (this.solidInColumn(column)) {
      this.x = amount > 0 ? column - W : column + 1;
      this.vx = 0;
    }
  }

  /** Returns true if the character landed on something. */
  private moveY(amount: number): boolean {
    this.y += amount;
    const row = Math.floor(amount > 0 ? this.y + H - EDGE : this.y);
    const last = Math.floor(this.x + W - EDGE);
    for (let column = Math.floor(this.x); column <= last; column++) {
      if (!isSolid(this.tileAt(column, row))) continue;
      this.y = amount > 0 ? row - H : row + 1;
      this.vy = 0;
      return amount > 0;
    }
    return false;
  }

  private solidInColumn(column: number): boolean {
    const last = Math.floor(this.y + H - EDGE);
    for (let row = Math.floor(this.y); row <= last; row++) {
      if (isSolid(this.tileAt(column, row))) return true;
    }
    return false;
  }

  private senseContacts(): void {
    const leftColumn = Math.floor(this.x - PLAYER.wallReach);
    const rightColumn = Math.floor(this.x + W + PLAYER.wallReach);
    this.wallLeft = this.solidInColumn(leftColumn);
    this.wallRight = this.solidInColumn(rightColumn);

    this.surface = Tile.Empty;
    if (this.grounded) {
      // Use the tile under the middle of the body, or whichever foot has support.
      const row = Math.floor(this.y + H + 0.5);
      for (const footX of [this.x + W / 2, this.x, this.x + W - EDGE]) {
        const tile = this.tileAt(Math.floor(footX), row);
        if (!isSolid(tile)) continue;
        this.surface = tile;
        break;
      }
    } else if (this.wallLeft || this.wallRight) {
      const tile = this.tileAt(this.wallLeft ? leftColumn : rightColumn, Math.floor(this.y + H / 2));
      this.surface = isSolid(tile) ? tile : Tile.Solid;
    }
  }

  private land(): void {
    if (this.surface !== Tile.Bounce) return;
    this.vy = -PIECES.bounceSpeed;
    this.grounded = false;
    this.coyote = 0;
    this.canCutJump = false;
  }

  private touchesHazard(): boolean {
    const right = this.x + W;
    const bottom = this.y + H;

    const lastRow = Math.floor(bottom - EDGE);
    const lastColumn = Math.floor(right - EDGE);
    for (let row = Math.floor(this.y); row <= lastRow; row++) {
      for (let column = Math.floor(this.x); column <= lastColumn; column++) {
        const tile = this.tileAt(column, row);
        if (!isSpikes(tile)) continue;
        const inset = PIECES.spikeInset;
        const blunt = 1 - PIECES.spikeHeight;
        const spikeLeft = column + (tile === Tile.SpikesLeft ? blunt : tile === Tile.SpikesRight ? 0 : inset);
        const spikeRight = column + 1 - (tile === Tile.SpikesRight ? blunt : tile === Tile.SpikesLeft ? 0 : inset);
        const spikeTop = row + (tile === Tile.SpikesUp ? blunt : tile === Tile.SpikesDown ? 0 : inset);
        const spikeBottom = row + 1 - (tile === Tile.SpikesDown ? blunt : tile === Tile.SpikesUp ? 0 : inset);
        if (right > spikeLeft && this.x < spikeRight && bottom > spikeTop && this.y < spikeBottom) return true;
      }
    }

    for (const saw of this.level.saws) {
      const t = sawFraction(saw, this.tick + this.sawOffset);
      const sawX = saw.x1 + (saw.x2 - saw.x1) * t;
      const sawY = saw.y1 + (saw.y2 - saw.y1) * t;
      const dx = sawX - Math.max(this.x, Math.min(sawX, right));
      const dy = sawY - Math.max(this.y, Math.min(sawY, bottom));
      const reach = saw.radius * PIECES.sawHitScale;
      if (dx * dx + dy * dy < reach * reach) return true;
    }
    return false;
  }

  private touchesExit(): boolean {
    const { exit } = this.level.source;
    return this.x + W > exit.x + 0.2 && this.x < exit.x + 0.8 && this.y + H > exit.y && this.y < exit.y + 2;
  }
}
