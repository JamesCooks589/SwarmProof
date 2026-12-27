/** Proves that every built-in level can be beaten, at every step of the trap lists. */
import { writeFileSync } from 'node:fs';
import { FIRST_LEVEL, levelWithTraps, STARTER_LEVEL, TEST_LEVELS, TRAP_LISTS } from '@swarmproof/sim';
import type { Solution } from './solver.ts';
import { runJobs } from './threads.ts';

const levels = [
  STARTER_LEVEL,
  ...TEST_LEVELS,
  ...TRAP_LISTS.flatMap((list) => list.traps.map((_, i) => levelWithTraps(list, i + 1))),
];
const solutions = await runJobs<unknown, Solution>('./solve-worker.ts', levels);
solutions.forEach(({ recording, seconds, tries, routeFound }, i) => {
  if (!recording || !routeFound) process.exitCode = 1;
  const outcome = recording ? `beaten in ${seconds.toFixed(1).padStart(4)} s` : 'NOT BEATEN      ';
  console.log(`${levels[i].name.padEnd(26)} ${outcome}  route ${routeFound ? 'found' : 'NOT FOUND'}  ${tries} tries`);
});

const run = solutions[levels.indexOf(FIRST_LEVEL)].recording;
if (run) {
  writeFileSync(
    new URL('../packages/sim/src/recorded-run.ts', import.meta.url),
    `import type { InputRecording } from './selfcheck.ts';\n\n/** A run that beats FIRST_LEVEL. Made by \`npm run solve\`; run it again after changing physics or the level. */\nexport const FIRST_LEVEL_RUN: InputRecording = ${JSON.stringify(run)};\n`,
  );
}
