import { Pool } from 'pg';

import { createHealthServer } from './health-server.js';
import { readWorkerEnvironment } from './environment.js';
import { getSaoPauloDate, runMonthlyIncomeCredits, runRecurrenceJobs } from './recurrence-jobs.js';
import { createShutdownController } from './shutdown.js';

const environment = readWorkerEnvironment(process.env);
const port = environment.WORKER_PORT;
const workerPool = new Pool({
  application_name: 'in-cash-out-worker',
  connectionString: environment.APP_WORKER_DATABASE_URL,
  max: 4,
});

const server = createHealthServer();

server.listen(port, '0.0.0.0', () => {
  console.info(JSON.stringify({ event: 'worker_started', port }));
});

const shutdown = createShutdownController(server, {
  log: (event, details = {}) => console.info(JSON.stringify({ event, ...details })),
  timeoutMs: 10_000,
});

let jobCycleRunning = false;
async function runJobCycle(): Promise<void> {
  if (jobCycleRunning) return;
  jobCycleRunning = true;
  try {
    const result = await runRecurrenceJobs(workerPool, getSaoPauloDate());
    console.info(JSON.stringify({ event: 'recurrence_jobs_complete', ...result }));
    const incomeCreditCount = await runMonthlyIncomeCredits(workerPool, getSaoPauloDate());
    console.info(JSON.stringify({ event: 'monthly_income_credits_complete', createdCount: incomeCreditCount }));
  } catch (error: unknown) {
    console.error(JSON.stringify({
      event: 'recurrence_jobs_failed',
      message: error instanceof Error ? error.message : 'Unexpected recurrence job error',
    }));
  } finally {
    jobCycleRunning = false;
  }
}

const recurrenceTimer = setInterval(() => { void runJobCycle(); }, 60_000);
recurrenceTimer.unref();
void runJobCycle();

function handleSignal(signal: string): void {
  clearInterval(recurrenceTimer);
  void shutdown(signal).then(() => workerPool.end()).catch(() => {
    console.error(JSON.stringify({ event: 'worker_stop_failed' }));
    process.exitCode = 1;
  });
}

process.once('SIGINT', () => handleSignal('SIGINT'));
process.once('SIGTERM', () => handleSignal('SIGTERM'));
