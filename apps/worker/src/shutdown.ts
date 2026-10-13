import type { Server } from 'node:http';

export interface ShutdownOptions {
  readonly log: (event: string, details?: Record<string, unknown>) => void;
  readonly timeoutMs: number;
}

export function createShutdownController(
  server: Server,
  options: ShutdownOptions,
): (signal: string) => Promise<void> {
  let shutdownPromise: Promise<void> | undefined;

  return (signal) => {
    shutdownPromise ??= new Promise<void>((resolve, reject) => {
      options.log('worker_stopping', { signal });
      const timeout = setTimeout(() => server.closeAllConnections(), options.timeoutMs);
      timeout.unref();

      server.close((error) => {
        clearTimeout(timeout);
        if (error !== undefined) {
          reject(error);
          return;
        }
        options.log('worker_stopped');
        resolve();
      });
    });

    return shutdownPromise;
  };
}
