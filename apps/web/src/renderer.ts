/** Draws the level with plain shapes. It only reads the simulation and never changes it. */
import { Application, Container, Graphics, GraphicsContext } from 'pixi.js';
import {
  compileLevel, isSolid, isSpikes, PLAYER, sawFraction, STARTER_LEVEL, Tile, type CompiledLevel, type Piece, type Saw,
} from '@swarmproof/sim';
import { COLOURS } from './colours.ts';

const SCALE = 32; // drawing units per tile, before fitting to the window
const { width: COLUMNS, height: ROWS } = compileLevel(STARTER_LEVEL);

export interface Body {
  x: number;
  y: number;
  colour: number;
  alpha: number;
  outlined: boolean;
}

interface BodyShape {
  root: Container;
  fill: Graphics;
  outline: Graphics;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly app: Application;
  private readonly tiles = new Graphics();
  private readonly heat = new Graphics();
  private readonly sawLayer = new Container();
  private readonly preview = new Container();
  private readonly bodyLayer = new Container();
  private bodies: BodyShape[] = [];
  private blades: Graphics[] = [];
  private level: CompiledLevel | undefined;
  private readonly bodyShape = new GraphicsContext().rect(0, 0, PLAYER.width * SCALE, PLAYER.height * SCALE).fill(0xffffff);
  private readonly outlineShape = new GraphicsContext()
    .rect(-3, -3, PLAYER.width * SCALE + 6, PLAYER.height * SCALE + 6)
    .stroke({ width: 3, color: 0xffffff });

  static async create(host: HTMLElement): Promise<Renderer> {
    const app = new Application();
    await app.init({
      width: COLUMNS * SCALE,
      height: ROWS * SCALE,
      background: COLOURS.background,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoStart: false, // the scene's loop draws
    });
    app.canvas.setAttribute('role', 'img');
    app.canvas.setAttribute('aria-label', 'The level');
    host.appendChild(app.canvas);
    return new Renderer(app);
  }

  private constructor(app: Application) {
    this.app = app;
    this.canvas = app.canvas;
    app.stage.addChild(this.tiles, this.heat, this.sawLayer, this.preview, this.bodyLayer);
  }

  setLevel(level: CompiledLevel): void {
    if (level === this.level) return;
    this.level = level;
    this.tiles.clear();
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) drawTile(this.tiles, level.tiles[y * level.width + x], x, y);
    }
    const { exit } = level.source;
    this.tiles
      .rect(exit.x * SCALE + 3, exit.y * SCALE + 3, SCALE - 6, SCALE * 2 - 3)
      .fill({ color: COLOURS.exit, alpha: 0.85 });

    for (const child of this.sawLayer.removeChildren()) child.destroy();
    this.blades = level.saws.map((saw) => {
      const blade = drawBlade(saw.radius);
      this.sawLayer.addChild(drawTrack(saw), blade);
      return blade;
    });
  }

  /** Shows a piece before it is placed. Red means it cannot go there. */
  setPreview(piece: Piece | undefined, allowed: boolean): void {
    for (const child of this.preview.removeChildren()) child.destroy();
    if (!piece) return;
    const g = new Graphics();
    const colour = allowed ? COLOURS.exit : COLOURS.hazard;
    if (piece.type === 'saw') {
      const blade = drawBlade(piece.radius);
      blade.position.set(piece.x1 * SCALE, piece.y1 * SCALE);
      const far = drawBlade(piece.radius);
      far.position.set(piece.x2 * SCALE, piece.y2 * SCALE);
      far.alpha = 0.4;
      this.preview.addChild(drawTrack(piece), far, blade);
      const r = piece.radius;
      g.rect((piece.x1 - r) * SCALE, (piece.y1 - r) * SCALE, (piece.x2 - piece.x1 + 2 * r) * SCALE, (piece.y2 - piece.y1 + 2 * r) * SCALE);
    } else {
      const h = 'h' in piece ? piece.h : 1;
      const tile =
        piece.type === 'block' ? Tile.Solid
        : piece.type === 'ice' ? Tile.Ice
        : piece.type === 'bounce' ? Tile.Bounce
        : { up: Tile.SpikesUp, down: Tile.SpikesDown, left: Tile.SpikesLeft, right: Tile.SpikesRight }[piece.points];
      for (let y = 0; y < h; y++) for (let x = 0; x < piece.w; x++) drawTile(g, tile, piece.x + x, piece.y + y);
      g.rect(piece.x * SCALE, piece.y * SCALE, piece.w * SCALE, h * SCALE);
    }
    g.fill({ color: colour, alpha: 0.18 }).stroke({ width: 3, color: colour });
    this.preview.addChild(g);
  }

  /** Shades the tiles where agents died. */
  setHeat(deaths: Float32Array | undefined): void {
    this.heat.clear();
    if (!deaths) return;
    let most = 0;
    for (const value of deaths) most = Math.max(most, value);
    if (!most) return;
    deaths.forEach((value, cell) => {
      if (!value) return;
      // The square root keeps quieter spots visible next to a very deadly one.
      const alpha = 0.15 + 0.65 * Math.sqrt(value / most);
      const x = cell % COLUMNS;
      this.heat.rect(x * SCALE, ((cell - x) / COLUMNS) * SCALE, SCALE, SCALE).fill({ color: COLOURS.heat, alpha });
    });
  }

  /** `tick` may be fractional, for smooth movement between simulation steps. */
  draw(tick: number, bodies: readonly Body[]): void {
    this.level?.saws.forEach((saw, i) => {
      const t = sawFraction(saw, tick);
      this.blades[i].position.set((saw.x1 + (saw.x2 - saw.x1) * t) * SCALE, (saw.y1 + (saw.y2 - saw.y1) * t) * SCALE);
      this.blades[i].rotation = tick * 0.15;
    });
    while (this.bodies.length < bodies.length) {
      const shape = { root: new Container(), fill: new Graphics(this.bodyShape), outline: new Graphics(this.outlineShape) };
      shape.root.addChild(shape.fill, shape.outline);
      this.bodyLayer.addChild(shape.root);
      this.bodies.push(shape);
    }
    this.bodies.forEach(({ root, fill, outline }, i) => {
      const body = bodies[i];
      root.visible = body !== undefined;
      if (!body) return;
      root.position.set(body.x * SCALE, body.y * SCALE);
      root.alpha = body.alpha;
      fill.tint = body.colour;
      outline.visible = body.outlined;
    });
    this.app.render();
  }

  /** Which tile is under a point on the page. */
  tileAt(clientX: number, clientY: number): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    const clamp = (value: number, count: number) => Math.max(0, Math.min(count - 1, Math.floor(value * count)));
    return { x: clamp((clientX - box.left) / box.width, COLUMNS), y: clamp((clientY - box.top) / box.height, ROWS) };
  }

  destroy(): void {
    this.app.destroy({ removeView: true }, { children: true });
    this.bodyShape.destroy();
    this.outlineShape.destroy();
  }
}

function drawTrack({ x1, y1, x2, y2 }: Pick<Saw, 'x1' | 'y1' | 'x2' | 'y2'>): Graphics {
  return new Graphics()
    .moveTo(x1 * SCALE, y1 * SCALE)
    .lineTo(x2 * SCALE, y2 * SCALE)
    .stroke({ width: 3, color: COLOURS.solid });
}

function drawBlade(radius: number): Graphics {
  const blade = new Graphics();
  const r = radius * SCALE;
  for (let i = 0; i < 4; i++) {
    const points = [0, 1, 2, 3].flatMap((corner) => {
      const angle = (i * Math.PI) / 8 + (corner * Math.PI) / 2;
      return [Math.cos(angle) * r, Math.sin(angle) * r];
    });
    blade.poly(points).fill(COLOURS.hazard);
  }
  return blade.circle(0, 0, r * 0.3).fill(COLOURS.background);
}

function drawTile(g: Graphics, tile: number, x: number, y: number): void {
  const px = x * SCALE;
  const py = y * SCALE;
  if (isSolid(tile)) {
    g.rect(px, py, SCALE, SCALE).fill(COLOURS.solid);
    if (tile === Tile.Ice) g.rect(px, py, SCALE, SCALE * 0.4).fill(COLOURS.ice);
    if (tile === Tile.Bounce) g.rect(px + 2, py - 5, SCALE - 4, 14).fill(COLOURS.bounce);
  } else if (isSpikes(tile)) {
    // Two triangles per tile, drawn pointing up and then turned.
    for (const from of [0, 0.5]) {
      const corners = [[from, 1], [from + 0.25, 0.3], [from + 0.5, 1]].flatMap(([a, b]) => {
        const [cx, cy] =
          tile === Tile.SpikesUp ? [a, b] : tile === Tile.SpikesDown ? [a, 1 - b] : tile === Tile.SpikesLeft ? [b, a] : [1 - b, a];
        return [px + cx * SCALE, py + cy * SCALE];
      });
      g.poly(corners).fill(COLOURS.hazard);
    }
  }
}
