/**
 * Compares old and new rules by replaying the traps from shared games and the built-in lists against new swarms.
 *   node tools/lists.ts --seeds=5 --from=1 game1.txt game2.txt
 */
import { readFileSync } from 'node:fs';
import { BRAIN, readGameCode, ROUND, TRAP_LISTS, type Piece } from '@swarmproof/sim';
import type { ListJob, ListResult } from './lists-worker.ts';
import { runJobs } from './threads.ts';

const option = (name: string, fallback: number): number =>
  Number(process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const seeds = option('seeds', 5);
const from = option('from', 1);
const builtIn = !process.argv.includes('--shared-only');
const lists: { name: string; traps: Piece[] }[] = [
  ...process.argv.slice(2).filter((arg) => !arg.startsWith('--')).map((file) => ({ name: file.split(/[\\/]/).at(-1)!, traps: readGameCode(readFileSync(file, 'utf8')).pieces })),
  ...(builtIn ? TRAP_LISTS : []),
];
const NEVER = 1e9;
const arms = [
  { name: 'version 7', sawRange: NEVER, wanderTicks: NEVER },
  { name: 'now', sawRange: BRAIN.sawRange, wanderTicks: ROUND.wanderTicks },
];
const cases = arms.flatMap((arm) => lists.flatMap((list) => Array.from({ length: seeds }, (_, i) => ({ arm, list, seed: from + i }))));
const started = performance.now();
const results = await runJobs<ListJob, ListResult>('./lists-worker.ts', cases.map(({ arm, list, seed }) => ({ traps: list.traps, seed, sawRange: arm.sawRange, wanderTicks: arm.wanderTicks })));
for (const arm of arms) {
  const mine = results.filter((_, i) => cases[i].arm === arm);
  const sum = (value: (result: ListResult) => number) => mine.reduce((total, result) => total + value(result), 0);
  console.log(`\n${arm.name}: survived ${sum((r) => +r.survived)} of ${mine.length}, rounds cracked ${sum((r) => r.cracked)}, hollow wins ${sum((r) => +r.hollow)}, second winds ${sum((r) => r.secondWindsThatWorked)} of ${sum((r) => r.secondWinds)} worked, ${sum((r) => r.generations)} generations`);
  for (const list of lists) {
    const row = results.filter((_, i) => cases[i].arm === arm && cases[i].list === list);
    console.log(`  ${list.name.padEnd(14)} of ${String(list.traps.length).padStart(2)} rounds: ${row.map((r) => `${r.survived ? 'all' : r.cracked}${r.hollow ? '(hollow)' : ''}`).join(' ')}`);
  }
}
console.log(`\nTook ${((performance.now() - started) / 1000).toFixed(0)} s`);
