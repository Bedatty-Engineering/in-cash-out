import { describe, expect, it, vi } from 'vitest';

import { createShutdownController } from '../src/shutdown.js';

import type { Server } from 'node:http';

describe('createShutdownController', () => {
  it('closes the server once when multiple signals arrive', async () => {
    let finishClose: () => void = () => undefined;
    const server = {
      close: vi.fn((callback: () => void) => {
        finishClose = callback;
        return server;
      }),
      closeAllConnections: vi.fn(),
    } as unknown as Server;
    const events: string[] = [];
    const shutdown = createShutdownController(server, {
      log: (event) => events.push(event),
      timeoutMs: 1_000,
    });

    const first = shutdown('SIGTERM');
    const second = shutdown('SIGINT');
    finishClose();
    await Promise.all([first, second]);

    expect(server.close).toHaveBeenCalledOnce();
    expect(events).toEqual(['worker_stopping', 'worker_stopped']);
  });

  it('forces lingering connections closed after the timeout', async () => {
    let finishClose: () => void = () => undefined;
    const server = {
      close: vi.fn((callback: () => void) => {
        finishClose = callback;
        return server;
      }),
      closeAllConnections: vi.fn(() => finishClose()),
    } as unknown as Server;
    const shutdown = createShutdownController(server, {
      log: () => undefined,
      timeoutMs: 1,
    });

    await shutdown('SIGTERM');

    expect(server.closeAllConnections).toHaveBeenCalledOnce();
  });
});
