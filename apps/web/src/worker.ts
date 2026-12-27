import { createWorkerHandler, type WorkerRequest } from '@swarmproof/sim';

const handle = createWorkerHandler((message) => self.postMessage(message));
self.onmessage = (event: MessageEvent<WorkerRequest>) => handle(event.data);
