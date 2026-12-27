import { parentPort } from 'node:worker_threads';
import { createWorkerHandler } from '@swarmproof/sim';

const handle = createWorkerHandler((message) => parentPort!.postMessage(message));
parentPort!.on('message', handle);
