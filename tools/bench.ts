import { availableParallelism, cpus } from 'node:os';
import { FIRST_LEVEL, FIRST_LEVEL_RUN, measureSpeed, selfCheck } from '@swarmproof/sim';
import { createNodePool } from './node-pool.ts';

const most = Math.max(1, availableParallelism() - 1);
console.log(`${cpus()[0]?.model.trim()}, ${availableParallelism()} threads, Node ${process.version}\n`);
console.log('workers  check     typical s/gen  slowest s/gen');
const codes = new Set<string>();
for (const workers of [...new Set([1, 2, 4, most])].filter((n) => n <= most)) {
  const pool = createNodePool(workers);
  const code = await selfCheck(pool, FIRST_LEVEL, FIRST_LEVEL_RUN);
  const speed = await measureSpeed(pool, FIRST_LEVEL, () => performance.now());
  pool.close();
  codes.add(code);
  console.log(`${String(workers).padStart(7)}  ${code}  ${speed.typical.toFixed(4).padStart(13)}  ${speed.slowest.toFixed(4).padStart(13)}`);
}
console.log(codes.size === 1 ? '\nIdentical results for every worker count.' : '\nMISMATCH between worker counts!');
if (codes.size !== 1) process.exitCode = 1;
