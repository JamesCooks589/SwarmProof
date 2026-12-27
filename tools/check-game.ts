/**
 * Plays the real game in real browsers. Uses the development build, which lets
 * this script add specific pieces and feed in exact key presses.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, firefox, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import { gameCode, STARTER_LEVEL, type Piece } from '@swarmproof/sim';
import { solve } from './solver.ts';

const URL = 'http://localhost:4198/?seed=3';
const server = await createServer({ root: 'apps/web', configFile: 'apps/web/vite.config.ts', cacheDir: '../../node_modules/.vite-check', server: { port: 4198, strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
mkdirSync('test-results', { recursive: true });

const harmless = (i: number): Piece => ({ type: 'block', x: 6 + i * 3, y: 4, w: 2, h: 1 });
// It leaves a gap at the top, because the game never allows a sealed level.
const wall: Piece = { type: 'block', x: 20, y: 1, w: 1, h: 13 };

function check(condition: boolean, what: string): void {
  if (!condition) throw new Error(what);
}

function helpers(page: Page, name: string) {
  const click = (text: string | RegExp) => page.getByRole('button', { name: text }).first().click();
  const view = (...views: string[]) => page.locator(views.map((v) => `[data-view="${v}"]`).join(',')).waitFor({ timeout: 25_000 });
  const viewNow = () => page.getByTestId('panel').getAttribute('data-view');
  return {
    click, view, viewNow,
    shot: (label: string) => page.screenshot({ path: `test-results/${name}-${label}.png` }),
    total: () => page.getByTestId('total').textContent(),
    force: (piece: Piece, label: string) => page.evaluate(([p, l]) => (window as any).swarmproof.placePiece(p, l), [piece, label] as const),
    /** Gets from the first try to the result, skipping whatever can be skipped. */
    async toResult() {
      await view('first try');
      await click('Skip');
      await view('replay', 'result', 'end');
      if ((await viewNow()) === 'replay') await click('Continue');
      await view('result', 'end');
    },
  };
}

async function winningGame(page: Page, name: string): Promise<void> {
  const { click, view, viewNow, shot, total, force, toResult } = helpers(page, name);
  await page.goto(URL);
  await view('home');
  await shot('1-home');
  await click('Release the swarm');
  await view('first try');
  await page.waitForTimeout(900);
  await shot('2-first-try');
  await click('Skip');
  await view('replay');
  await page.waitForTimeout(1500);
  await shot('3-replay');
  await click('Continue');
  await view('result');
  await shot('4-result');
  await click('Choose a trap');

  // Place a piece with the mouse and keyboard.
  await view('building');
  await page.locator('.piece').first().click();
  const box = (await page.locator('canvas').boundingBox())!;
  const point = (x: number, y: number) => ({ x: box.x + ((x + 0.5) * box.width) / 40, y: box.y + ((y + 0.5) * box.height) / 22 });
  const start = point(2, 19);
  await page.mouse.click(start.x, start.y);
  await page.getByTestId('hint').getByText('too close to the start').waitFor();
  check(await page.getByRole('button', { name: 'Send in the swarm' }).isDisabled(), 'A piece could be placed on the start');
  for (const y of [19, 17, 18]) {
    const spot = point(22, y);
    await page.mouse.click(spot.x, spot.y);
    if (await page.getByRole('button', { name: 'Send in the swarm' }).isEnabled()) break;
  }
  await page.keyboard.press('ArrowRight');
  await shot('5-building');

  // Try the level first, using a run known to finish.
  await click('Play the level');
  await view('playing');
  const recording = solve(STARTER_LEVEL).recording!.flatMap(([buttons, ticks]) => Array<number>(ticks).fill(buttons));
  check(recording[0] !== 0, 'The recording must start with a key press');
  await page.evaluate((inputs) => {
    let i = 0;
    (window as any).swarmproof.scene.keyboard.read = () => inputs[i++] ?? 0;
  }, recording);
  await page.waitForTimeout(3000);
  await shot('6-playing');
  await page.getByText('You finished in').waitFor({ timeout: 15_000 });
  await click('Back to building');
  await view('building');

  // The piece must follow the pointer again, and swapping pieces must not pin it either.
  const placing = () => page.evaluate(() => (({ x, y, fixed }) => ({ x, y, fixed }))((window as any).swarmproof.getSnapshot().placing));
  const hover = async (x: number) => {
    const spot = point(x, 19);
    await page.mouse.move(spot.x, spot.y);
    const now = await placing();
    check(now.x === x && !now.fixed, 'The piece did not follow the pointer');
  };
  await hover(15);
  await page.mouse.click(point(16, 19).x, point(16, 19).y);
  check((await placing()).fixed, 'Clicking did not put the piece down');
  await page.locator('.piece').first().click();
  await hover(24);
  await page.mouse.click(point(23, 19).x, point(23, 19).y);
  await click('Send in the swarm');
  await toResult();

  // Close the page between rounds and come back.
  await click('Choose the next trap');
  const before = [await total(), await page.locator('.piece').allTextContents()].join();
  await page.reload();
  await view('building');
  check(before === [await total(), await page.locator('.piece').allTextContents()].join(), 'Reloading while building changed the game');

  // Close the page during training. It must reach the same result as it would have.
  await force(harmless(5), 'Block');
  await view('first try');
  await page.reload();
  await toResult();
  await click('Choose the next trap');
  const pieces = () => page.evaluate(() => (window as any).swarmproof.saved.state.pieces.length as number);
  check((await pieces()) === 2, 'Reloading during training lost a piece');

  // A wall nobody can pass: the swarm gives up, and so does the visitor.
  const beforeWall = await total();
  await force(wall, 'Wall');
  await view('first try');
  await click('Skip');
  await view('training', 'replay', 'result');
  await page.waitForTimeout(150);
  await shot('7-training');
  // There is only a replay if the swarm improved on its first try.
  await view('replay', 'result');
  if ((await viewNow()) === 'replay') await click('Continue');
  await page.getByText('The swarm gave up!').waitFor();
  await shot('8-gave-up');
  await page.reload();
  await page.getByText('The swarm gave up!').waitFor();
  await click('Beat it yourself');
  await view('playing');
  const standing = () => page.evaluate(() => (({ x, y, tick }) => ({ x, y, tick }))((window as any).swarmproof.scene.activity.world));
  const spot = await standing();
  check(spot.x > 20 && spot.tick === 0, `The proof run did not start where the swarm got to, but at ${spot.x}, ${spot.y}`);
  await shot('8b-proving');
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(100);
  check(JSON.stringify(await standing()) === JSON.stringify(spot), 'Restarting did not go back to the start of the proof run');
  await click(/I can’t/);
  await view('building');
  check((await pieces()) === 2 && (await total()) === beforeWall, 'Taking a piece back did not restore the game');

  // Again, but this time pretend the visitor made it.
  await force(wall, 'Wall');
  await toResult();
  await click('Beat it yourself');
  await view('playing');
  await page.evaluate(() => (window as any).swarmproof.finishPlay(9.5));
  await click('See your result');
  await view('end');
  await page.getByText('Swarmproof!', { exact: true }).waitFor();
  await shot('9-won');
  await click('Copy game code');
  await page.getByText('SWARMPROOF:').or(page.getByText('Game code copied')).waitFor();
  writeFileSync(`test-results/${name}-code.txt`, gameCode(await page.evaluate(() => (window as any).swarmproof.saved.state)));
  await page.reload();
  await view('end');
  await click(/Wall/);
  await view('replay');
  await click('Continue');
  await view('end');
  await click('New game');
  await view('home');
  await page.reload();
  await view('home');
}

async function losingGame(page: Page, name: string): Promise<void> {
  const { click, view, shot, force, toResult } = helpers(page, name);
  await page.goto(URL);
  await view('home');
  await click('Release the swarm');
  await toResult();
  for (let round = 1; round <= 10; round++) {
    await click(/^Choose/);
    await view('building');
    await force(harmless(round), 'Block');
    await toResult();
  }
  await view('end');
  await page.getByText('The swarm survived').waitFor();
  await shot('survived');
}

type Game = (page: Page, name: string) => Promise<void>;
const runs: [string, () => Promise<Browser>, Game][] = [
  ['Chrome', () => chromium.launch({ channel: 'chrome' }), winningGame],
  ['Firefox', () => firefox.launch(), winningGame],
  ['Chrome-lose', () => chromium.launch({ channel: 'chrome' }), losingGame],
];
const outcomes = await Promise.all(
  runs.map(async ([name, launch, play]) => {
    const browser = await launch();
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      // Firefox reports workers cut off by a page reload. That is expected here.
      if (message.type() === 'error' && !message.text().includes('NS_BINDING_ABORTED')) problems.push(message.text());
    });
    try {
      await play(page, name);
    } catch (error) {
      problems.push(error instanceof Error ? error.message.split('\n').slice(0, 6).join('\n') : String(error));
      await page.screenshot({ path: `test-results/${name}-failed.png` });
    } finally {
      await browser.close();
    }
    console.log(`${name}: ${problems.length ? `FAILED\n  ${problems.join('\n  ')}` : 'passed'}`);
    return problems.length === 0;
  }),
);
await server.close();
process.exit(outcomes.every(Boolean) ? 0 : 1);
