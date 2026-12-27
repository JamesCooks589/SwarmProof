/** A page for testing speed, and that every browser gives the same results. Not part of the game. */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FIRST_LEVEL, FIRST_LEVEL_RUN, measureSpeed, selfCheck, type SpeedResult } from '@swarmproof/sim';
import { createBrowserPool, defaultWorkerCount } from './browser-pool.ts';
import './style.css';

interface TestResult {
  workers: number;
  oneWorkerCode: string;
  manyWorkerCode: string;
  speed: SpeedResult;
}

async function runTest(): Promise<TestResult> {
  const workers = defaultWorkerCount();
  const single = createBrowserPool(1);
  const pool = createBrowserPool(workers);
  try {
    const oneWorkerCode = await selfCheck(single, FIRST_LEVEL, FIRST_LEVEL_RUN);
    const manyWorkerCode = await selfCheck(pool, FIRST_LEVEL, FIRST_LEVEL_RUN);
    return { workers, oneWorkerCode, manyWorkerCode, speed: await measureSpeed(pool, FIRST_LEVEL, () => performance.now()) };
  } finally {
    single.close();
    pool.close();
  }
}

function Check() {
  const [state, setState] = useState<'idle' | 'running' | TestResult | Error>('idle');
  return (
    <main>
      <h1>Speed test</h1>
      <p>Times one generation of 200 agents on this device.</p>
      <button disabled={state === 'running'} onClick={() => { setState('running'); runTest().then(setState, setState); }}>
        {state === 'running' ? 'Testing…' : 'Run speed test'}
      </button>
      {state instanceof Error && <p role="alert" className="error">The test failed: {state.message}</p>}
      {typeof state === 'object' && !(state instanceof Error) && (
        <dl className="result" data-testid="result" data-result={JSON.stringify(state)}>
          <div><dt>Workers</dt><dd>{state.workers}</dd></div>
          <div><dt>Random generation</dt><dd>{state.speed.typical.toFixed(3)} s</dd></div>
          <div><dt>Slowest possible generation</dt><dd>{state.speed.slowest.toFixed(3)} s</dd></div>
          <div><dt>Same result with 1 worker and {state.workers}</dt><dd>{state.oneWorkerCode === state.manyWorkerCode ? 'Yes' : 'NO'} ({state.manyWorkerCode})</dd></div>
        </dl>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Check />);
