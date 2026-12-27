/**
 * Opens the speed test page in Chrome and Firefox, runs it in each and
 * compares the check codes with Node. Needs `npm run build` first, and once:
 * `npx playwright install firefox`.
 */
import { chromium, firefox, type Browser } from 'playwright';
import { preview } from 'vite';
import { FIRST_LEVEL, FIRST_LEVEL_RUN, selfCheck, type SpeedResult } from '@swarmproof/sim';
import { createNodePool } from './node-pool.ts';

const pool = createNodePool(4);
const nodeCode = await selfCheck(pool, FIRST_LEVEL, FIRST_LEVEL_RUN);
pool.close();
console.log(`Node     ${nodeCode}`);

const server = await preview({ root: 'apps/web', preview: { port: 4199, strictPort: true } });
let failed = false;

// One browser at a time, so they do not slow each other's speed test down.
const launchers: [string, () => Promise<Browser>][] = [
  ['Chrome', () => chromium.launch({ channel: 'chrome' })],
  ['Firefox', () => firefox.launch()],
];
try {
  for (const [name, launch] of launchers) {
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      await page.goto('http://localhost:4199/check.html');
      await page.getByRole('button', { name: 'Run speed test' }).click();
      const element = page.getByTestId('result');
      await element.waitFor({ timeout: 60_000 });
      const result = JSON.parse((await element.getAttribute('data-result'))!) as {
        workers: number;
        oneWorkerCode: string;
        manyWorkerCode: string;
        speed: SpeedResult;
      };
      const same = result.oneWorkerCode === nodeCode && result.manyWorkerCode === nodeCode;
      if (!same || problems.length) failed = true;
      console.log(
        `${name.padEnd(8)} ${result.oneWorkerCode} (1 worker) ${result.manyWorkerCode} (${result.workers} workers) ` +
          `${same ? 'match' : 'MISMATCH'}, typical ${result.speed.typical.toFixed(3)} s, slowest ${result.speed.slowest.toFixed(3)} s`,
      );
      for (const problem of problems) console.log(`  page error: ${problem}`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
process.exitCode = failed ? 1 : 0;
