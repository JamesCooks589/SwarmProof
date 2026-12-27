/**
 * Tests whether the swarm learns.
 *   node tools/experiment.ts                      levels and full games, 5 seeds each
 *   node tools/experiment.ts --only=level         just the separate levels (or --only=game)
 *   node tools/experiment.ts --seeds=8 --from=100 other seeds
 *   node tools/experiment.ts --mutationRate=0.05  try a different setting
 *   node tools/experiment.ts --save=name          also write results/name.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { EVOLUTION, ROUND, TEST_LEVELS, TRAP_LISTS, type EvolutionSettings, type RoundSettings } from '@swarmproof/sim';
import type { Job, JobResult } from './experiment-worker.ts';
import { runJobs } from './threads.ts';

const options = new Map(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=') as [string, string]));
const evolution: EvolutionSettings = { ...EVOLUTION };
const limits: RoundSettings = { ...ROUND };
for (const [name, value] of options) {
  if (name in evolution) evolution[name as keyof EvolutionSettings] = Number(value);
  else if (name in limits) limits[name as keyof RoundSettings] = Number(value);
  else if (!['only', 'seeds', 'from', 'save'].includes(name)) throw new Error(`Unknown option: ${name}`);
}
const only = options.get('only');
const from = Number(options.get('from') ?? 1);
const seeds = Array.from({ length: Number(options.get('seeds') ?? 5) }, (_, i) => from + i);

const jobs: Job[] = [];
// Games first: they take longest, so starting them early keeps every thread busy.
if (only !== 'level') TRAP_LISTS.forEach((_, index) => seeds.forEach((seed) => jobs.push({ kind: 'game', index, seed, evolution, limits })));
if (only !== 'level') TRAP_LISTS.forEach((_, index) => seeds.forEach((seed) => jobs.push({ kind: 'scratch', index, seed, evolution, limits })));
if (only !== 'game') TEST_LEVELS.forEach((_, index) => seeds.forEach((seed) => jobs.push({ kind: 'level', index, seed, evolution, limits })));

const started = performance.now();
const results = await runJobs<Job, JobResult>('./experiment-worker.ts', jobs);
const resultsFor = (kind: string, index: number) => results.filter((_, i) => jobs[i].kind === kind && jobs[i].index === index);

if (only !== 'game') {
  console.log('LEVELS, each from scratch. Generations to crack, or "gave up@generation(tiles reached)".');
  TEST_LEVELS.forEach((level, index) => {
    const runs = resultsFor('level', index);
    const text = runs.map(({ rounds: [r] }) => (r.cracked ? String(r.generations) : `x@${r.generations}(${r.progress.toFixed(0)})`));
    const stall = Math.max(0, ...runs.filter((r) => r.rounds[0].cracked).map((r) => r.rounds[0].longestStall));
    const sum = (key: 'swarmFinishes' | 'randomFinishes') => runs.reduce((total, run) => total + run[key], 0);
    console.log(
      `${level.name.padEnd(17)} ${runs.filter((r) => r.rounds[0].cracked).length}/${runs.length}  ${text.join(' ').padEnd(34)} ` +
        `longest winning stall ${stall}, finishes ${sum('swarmFinishes')} vs random ${sum('randomFinishes')}`,
    );
  });
}
if (only !== 'level') {
  console.log('\nGAMES: warm-up | rounds 1 to 10');
  let survived = 0;
  const stalls: number[] = [];
  TRAP_LISTS.forEach((list, index) => {
    resultsFor('game', index).forEach(({ rounds }, i) => {
      const beaten = rounds.slice(1).filter((r) => r.cracked).length;
      if (beaten === 10) survived++;
      stalls.push(...rounds.slice(1).filter((r) => r.cracked).map((r) => r.longestStall));
      const text = rounds.map((r) => (r.cracked ? String(r.generations) : `x${r.generations}`));
      console.log(`${list.name.padEnd(13)} seed ${seeds[i]}  ${String(beaten).padStart(2)}/10  ${text[0].padStart(3)} | ${text.slice(1).map((t) => t.padStart(3)).join(' ')}`);
    });
  });
  const scratch = results.filter((_, i) => jobs[i].kind === 'scratch');
  console.log(`New swarms put straight on the finished ten-trap levels: ${scratch.filter((r) => r.rounds[0].cracked).length} of ${scratch.length} cracked it`);
  const faced = Array.from({ length: 10 }, (_, i) => results.filter((r, j) => jobs[j].kind === 'game' && r.rounds.length > i + 1));
  console.log(`Failures by round: ${faced.map((runs, i) => `${runs.filter((r) => !r.rounds[i + 1].cracked).length}/${runs.length}`).join(' ')}`);
  stalls.sort((a, b) => a - b);
  console.log(`Survived all 10: ${survived} of ${TRAP_LISTS.length * seeds.length}. Winning stalls: 90% within ${stalls[Math.floor(stalls.length * 0.9)]}, longest ${stalls.at(-1)}`);
}
const percent = (values: number[]) => `${((100 * values.reduce((a, b) => a + b, 0)) / values.length).toFixed(0)}%`;
for (const [label, kind] of [['Saws level', 'level'], ['Finished games', 'game']]) {
  const tests = results.filter((r, i) => jobs[i].kind === kind && r.saws).map((r) => r.saws!);
  if (tests.length) console.log(`${label}: ${percent(tests.map((t) => t.trained))} finish with saws as trained, ${percent(tests.map((t) => t.moved))} with saws moved (best agent ${percent(tests.map((t) => t.championMoved))})`);
}
console.log(`\nTook ${((performance.now() - started) / 1000).toFixed(0)} s`);

const name = options.get('save');
if (name) {
  const folder = new URL('../results/', import.meta.url);
  mkdirSync(folder, { recursive: true });
  const summary = jobs.map(({ kind, index, seed }, i) => ({ kind, index, seed, ...results[i] }));
  writeFileSync(new URL(`${name}.json`, folder), JSON.stringify({ evolution, limits, runs: summary }, null, 1));
}
