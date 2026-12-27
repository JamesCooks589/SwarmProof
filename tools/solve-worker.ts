import { parentPort } from 'node:worker_threads';
import type { Level } from '@swarmproof/sim';
import { solve } from './solver.ts';

parentPort!.on('message', (level: Level) => parentPort!.postMessage(solve(level)));
