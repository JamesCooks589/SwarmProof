/**
 * Shares a generation between workers. It knows nothing about browsers or Node:
 * each one supplies its own way to start a worker and pass messages.
 */
import type { AttemptResult } from './attempt.ts';
import { runBatch, type GenerationSpec } from './batch.ts';
import { compileLevel, type CompiledLevel, type Level } from './level.ts';
import { SWARM } from './settings.ts';

export type WorkerRequest =
  | { type: 'level'; level: Level }
  | { type: 'run'; job: number; spec: GenerationSpec; start: number; end: number; brains?: Float32Array[] };

export type WorkerReply =
  | { type: 'done'; job: number; start: number; results: AttemptResult[] }
  | { type: 'error'; message: string };

/** The worker's side: call this once inside a worker, then pass it each message. */
export function createWorkerHandler(reply: (message: WorkerReply) => void): (request: WorkerRequest) => void {
  let level: CompiledLevel | undefined;
  return (request) => {
    try {
      if (request.type === 'level') {
        level = compileLevel(request.level);
        return;
      }
      if (!level) throw new Error('The worker was asked to run before it had a level');
      const results = runBatch(level, request.spec, request.start, request.end, request.brains);
      reply({ type: 'done', job: request.job, start: request.start, results });
    } catch (error) {
      reply({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  };
}

export interface WorkerPort {
  post(message: WorkerRequest): void;
  onReply(listener: (message: WorkerReply) => void): void;
  terminate(): void;
}

interface Job {
  id: number;
  spec: GenerationSpec;
  brains: Float32Array[] | undefined;
  next: number;
  remaining: number;
  results: AttemptResult[];
  resolve(results: AttemptResult[]): void;
  reject(error: Error): void;
}

export class WorkerPool {
  private readonly ports: WorkerPort[];
  private job: Job | undefined;
  private jobCount = 0;
  private closed = false;

  constructor(ports: WorkerPort[]) {
    if (ports.length === 0) throw new Error('A pool needs at least one worker');
    this.ports = ports;
    for (const port of ports) port.onReply((message) => this.receive(port, message));
  }

  get size(): number {
    return this.ports.length;
  }

  setLevel(level: Level): void {
    for (const port of this.ports) port.post({ type: 'level', level });
  }

  /** Results come back in agent order, however many workers there are and whichever finishes first. */
  run(spec: GenerationSpec, brains?: Float32Array[]): Promise<AttemptResult[]> {
    if (this.closed) return Promise.reject(new Error('The pool is closed'));
    if (this.job) return Promise.reject(new Error('The pool is already running a generation'));
    if (spec.size === 0) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      this.job = {
        id: ++this.jobCount,
        spec,
        brains,
        next: 0,
        remaining: spec.size,
        results: new Array<AttemptResult>(spec.size),
        resolve,
        reject,
      };
      for (const port of this.ports) this.giveWork(port);
    });
  }

  close(): void {
    this.closed = true;
    for (const port of this.ports) port.terminate();
    const job = this.job;
    this.job = undefined;
    job?.reject(new Error('The pool was closed'));
  }

  private giveWork(port: WorkerPort): void {
    const { job } = this;
    if (!job || job.next >= job.spec.size) return;
    const start = job.next;
    const end = Math.min(start + SWARM.chunkSize, job.spec.size);
    job.next = end;
    port.post({ type: 'run', job: job.id, spec: job.spec, start, end, ...(job.brains && { brains: job.brains.slice(start, end) }) });
  }

  private receive(port: WorkerPort, message: WorkerReply): void {
    const { job } = this;
    if (!job) return;
    if (message.type === 'error') {
      this.job = undefined;
      job.reject(new Error(message.message));
      return;
    }
    if (message.job !== job.id) return; // left over from a generation that failed
    message.results.forEach((result, i) => (job.results[message.start + i] = result));
    job.remaining -= message.results.length;
    if (job.remaining === 0) {
      this.job = undefined;
      job.resolve(job.results);
    } else this.giveWork(port);
  }
}
