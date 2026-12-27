/** Runs independent jobs on several threads. Each worker file answers one message with one result. */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

export async function runJobs<Job, Result>(file: string, jobs: Job[], onDone?: (done: number) => void): Promise<Result[]> {
  const results = new Array<Result>(jobs.length);
  let next = 0;
  let done = 0;
  const threads = Math.min(jobs.length, Math.max(1, availableParallelism() - 3));
  await Promise.all(
    Array.from({ length: threads }, async () => {
      const worker = new Worker(new URL(file, import.meta.url));
      try {
        while (next < jobs.length) {
          const index = next++;
          results[index] = await new Promise<Result>((resolve, reject) => {
            worker.removeAllListeners();
            worker.once('message', resolve);
            worker.once('error', reject);
            worker.postMessage(jobs[index]);
          });
          onDone?.(++done);
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
  return results;
}
