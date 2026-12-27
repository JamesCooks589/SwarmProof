import { Worker } from 'node:worker_threads';
import { WorkerPool, type WorkerPort } from '@swarmproof/sim';

export function createNodePool(size: number): WorkerPool {
  const ports = Array.from({ length: size }, (): WorkerPort => {
    const worker = new Worker(new URL('./node-worker.ts', import.meta.url));
    return {
      post: (message) => worker.postMessage(message),
      onReply: (listener) => {
        worker.on('message', listener);
        worker.on('error', (error) => listener({ type: 'error', message: String(error) }));
      },
      terminate: () => void worker.terminate(),
    };
  });
  return new WorkerPool(ports);
}
