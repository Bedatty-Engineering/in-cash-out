import { request } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { createHealthServer } from '../src/health-server.js';

import type { Server } from 'node:http';

let server: Server | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => (error ? reject(error) : resolve()));
    });
    server = undefined;
  }
});

async function startServer(): Promise<number> {
  server = createHealthServer();

  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Health server did not bind to a TCP port');
  }
  return address.port;
}

async function callServer(
  port: number,
  path: string,
  method = 'GET',
): Promise<{ readonly body: string; readonly statusCode: number }> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      { host: '127.0.0.1', method, path, port },
      (incoming) => {
        const chunks: Buffer[] = [];
        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('end', () =>
          resolve({
            body: Buffer.concat(chunks).toString('utf8'),
            statusCode: incoming.statusCode ?? 0,
          }),
        );
      },
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}

describe('createHealthServer', () => {
  it('returns a JSON success response from GET /healthz', async () => {
    const port = await startServer();

    const response = await callServer(port, '/healthz');

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ status: 'ok' });
  });

  it('returns not found for an unknown path', async () => {
    const port = await startServer();

    const response = await callServer(port, '/missing');

    expect(response.statusCode).toBe(404);
  });

  it('rejects unsupported methods without reporting healthy', async () => {
    const port = await startServer();

    const response = await callServer(port, '/healthz', 'POST');

    expect(response.statusCode).toBe(405);
  });
});
