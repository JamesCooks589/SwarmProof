/**
 * Balance test: scripted visitors play whole games.
 *   node tools/builders.ts --seeds=8 --giveUpAfter=20
 */
import { EVOLUTION, ROUND, type EvolutionSettings, type RoundSettings } from '@swarmproof/sim';
import type { BuilderJob, BuilderResult, Style } from './builder-worker.ts';
import { runJobs } from './threads.ts';

const evolution: EvolutionSettings = { ...EVOLUTION };
const limits: RoundSettings = { ...ROUND };
let seeds = 8;
let from = 1;
for (const arg of process.argv.slice(2)) {
  const [name, value] = arg.replace(/^--/, '').split('=');
  if (name === 'seeds') seeds = Number(value);
  else if (name === 'from') from = Number(value);
  else if (name in evolution) evolution[name as keyof EvolutionSettings] = Number(value);
  else if (name in limits) limits[name as keyof RoundSettings] = Number(value);
  else throw new Error(`Unknown option: ${name}`);
}
const styles: Style[] = ['ruthless', 'in the way', 'anywhere'];
const jobs = styles.flatMap((style) => Array.from({ length: seeds }, (_, i): BuilderJob => ({ style, seed: from + i, evolution, limits })));
const started = performance.now();
const results = await runJobs<BuilderJob, BuilderResult>('./builder-worker.ts', jobs);
for (const style of styles) {
  const games = results.filter((_, i) => jobs[i].style === style);
  const wins = games.filter((game) => game.won);
  console.log(`\n${style}: visitor won ${wins.length} of ${games.length}, in rounds ${wins.map((game) => game.round).sort((a, b) => a - b).join(' ') || '-'}`);
  for (const game of games) {
    console.log(`  ${game.won ? 'WON ' : 'lost'} warm-up ${String(game.warmUp).padStart(3)} | ${game.generations.map((n) => String(n).padStart(3)).join(' ')}${game.takenBack ? `  (${game.takenBack} taken back)` : ''}${game.won ? `  beaten by: ${game.pieces.at(-1)}` : ''}${game.secondWinds.map((w) => `  [second wind in round ${w.round} ${w.cracked ? 'worked' : 'failed'}]`).join('')}`);
  }
}
console.log(`\nTook ${((performance.now() - started) / 1000).toFixed(0)} s`);
