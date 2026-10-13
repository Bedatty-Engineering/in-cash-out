import { createServer } from 'node:http';

import type { Server } from 'node:http';

const HEALTH_BODY = JSON.stringify({ status: 'ok' });

export function createHealthServer(): Server {
  return createServer((request, response) => {
    if (request.url !== '/healthz') {
      response.writeHead(404).end();
      return;
    }

    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }

    response
      .writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(HEALTH_BODY);
  });
}
