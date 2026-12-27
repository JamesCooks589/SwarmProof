/**
 * Compares evolution settings side by side on the same seeds.
 *   node tools/sweep.ts --seeds=4 --from=101 "base" "mutationRate=0.04" "newcomers=10,tournament=3"
 */
import { EVOLUTION, ROUND, TRAP_LISTS, type EvolutionSettings, type RoundSettings } from '@swarmproof/sim';
import type { Job, JobResult } from './experiment-worker.ts';
import { runJobs } from './threads.ts';

const args = process.argv.slice(2);
const read = (name: string, fallback: number): number =>
  Number(args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const configs = args.filter((arg) => !arg.startsWith('--'));
const seeds = Array.from({ length: read('seeds', 4) }, (_, i) => read('from', 101) + i);
const hardLevels = [2, 5]; // "Too high" and "First steps"

const jobs: (Job & { config: number })[] = [];
configs.forEach((text, config) => {
  const evolution: EvolutionSettings = { ...EVOLUTION };
  const limits: RoundSettings = { ...ROUND };
  for (const part of text === 'base' ? [] : text.split(',')) {
    const [name, value] = part.split('=');
    if (name in evolution) evolution[name as keyof EvolutionSettings] = Number(value);
    else if (name in limits) limits[name as keyof RoundSettings] = Number(value);
    else throw new Error(`Unknown setting: ${name}`);
  }
  for (const seed of seeds) {
    TRAP_LISTS.forEach((_, index) => jobs.push({ config, kind: 'game', index, seed, evolution, limits }));
    for (const index of hardLevels) jobs.push({ config, kind: 'level', index, seed, evolution, limits });
  }
});

const started = performance.now();
const results = await runJobs<Job, JobResult>('./experiment-worker.ts', jobs);
console.log('survived  instant cracks  median gens  rounds beaten  too high  first steps  warm-up  settings');
configs.forEach((text, config) => {
  const pick = (kind: string, index?: number) =>
    results.filter((_, i) => jobs[i].config === config && jobs[i].kind === kind && (index === undefined || jobs[i].index === index));
  const games = pick('game').map((r) => r.rounds.slice(1).filter((round) => round.cracked).length);
  const rounds = pick('game').flatMap((r) => r.rounds.slice(1)).filter((r) => r.cracked);
  const instant = Math.round((100 * rounds.filter((r) => r.generations === 1).length) / rounds.length);
  const median = rounds.map((r) => r.generations).sort((a, b) => a - b)[rounds.length >> 1];
  const cracked = (index: number) => pick('level', index).filter((r) => r.rounds[0].cracked).length;
  const warmUps = pick('game', 0).map((r) => r.rounds[0].generations);
  console.log(
    `${`${games.filter((n) => n === 10).length}/${games.length}`.padStart(8)}  ${`${instant}%`.padStart(14)}  ${String(median).padStart(11)}  ${(games.reduce((a, b) => a + b, 0) / games.length).toFixed(1).padStart(13)}  ` +
      `${`${cracked(2)}/${seeds.length}`.padStart(8)}  ${`${cracked(5)}/${seeds.length}`.padStart(11)}  ${warmUps.join(' ').padStart(7)}  ${text}`,
  );
});
console.log(`Took ${((performance.now() - started) / 1000).toFixed(0)} s`);
