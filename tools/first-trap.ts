/**
 * How often would a well-placed first trap end the game in round 1?
 *   node tools/first-trap.ts --seeds=16 "base" "warmUpCatchUpShare=0.7,warmUpCatchUpGenerations=80"
 * Swarms get long patience here, so one run shows the result for any shorter patience.
 */
import { ROUND, type RoundSettings } from '@swarmproof/sim';
import { FIRST_TRAPS, type FirstTrapJob, type FirstTrapResult } from './first-trap-worker.ts';
import { runJobs } from './threads.ts';

const args = process.argv.slice(2);
const seeds = Number(args.find((arg) => arg.startsWith('--seeds='))?.split('=')[1] ?? 16);
const texts = args.filter((arg) => !arg.startsWith('--'));
const configs = (texts.length ? texts : ['base']).map((text) => {
  const limits: RoundSettings = { ...ROUND };
  for (const part of text === 'base' ? [] : text.split(',')) {
    const [name, value] = part.split('=');
    if (!(name in limits)) throw new Error(`Unknown setting: ${name}`);
    limits[name as keyof RoundSettings] = Number(value);
  }
  return { text, limits };
});
const jobs = configs.flatMap(({ limits }) => Array.from({ length: seeds }, (_, i): FirstTrapJob => ({ seed: 301 + i, limits })));
const results = await runJobs<FirstTrapJob, FirstTrapResult>('./first-trap-worker.ts', jobs);
configs.forEach(({ text }, c) => {
  const runs = results.slice(c * seeds, (c + 1) * seeds);
  console.log(`\n${text}: warm-up averages ${(runs.reduce((sum, run) => sum + run.warmUp, 0) / seeds).toFixed(0)} generations`);
  console.log('  swarm gives up in round 1, if its patience is   25    40    60   100');
  const row = (tries: FirstTrapResult['traps']) =>
    [25, 40, 60, 100].map((patience) => `${Math.round((100 * tries.filter((t) => !t.cracked || t.longestStall >= patience).length) / tries.length)}%`.padStart(4)).join('  ');
  FIRST_TRAPS.forEach((trap, i) => console.log(`  ${`${trap.type} ${i + 1}`.padEnd(46)} ${row(runs.map((run) => run.traps[i]))}`));
  console.log(`  ${'all'.padEnd(46)} ${row(runs.flatMap((run) => run.traps))}`);
});
