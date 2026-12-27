import { WorkerPool, type WorkerPort } from '@swarmproof/sim';

/** Leaves one thread free so the page stays smooth. */
export const defaultWorkerCount = (): number => Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 4) - 1));

export function createBrowserPool(size: number): WorkerPool {
  const ports = Array.from({ length: size }, (): WorkerPort => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    return {
      post: (message) => worker.postMessage(message),
      onReply: (listener) => {
        worker.onmessage = (event) => listener(event.data);
        worker.onerror = (event) => listener({ type: 'error', message: event.message || 'A worker failed to start' });
      },
      terminate: () => worker.terminate(),
    };
  });
  return new WorkerPool(ports);
}
