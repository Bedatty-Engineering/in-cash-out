#!/bin/sh
set -eu

WEB_HEALTH_URL=${WEB_HEALTH_URL:-http://127.0.0.1:3000/api/health}
WORKER_HEALTH_URL=${WORKER_HEALTH_URL:-http://127.0.0.1:3001/healthz}
AUTH_HEALTH_URL=${AUTH_HEALTH_URL:-http://127.0.0.1:9999/health}
export WEB_HEALTH_URL WORKER_HEALTH_URL AUTH_HEALTH_URL

node --input-type=module -e '
const endpoints = [
  ["web", process.env.WEB_HEALTH_URL],
  ["worker", process.env.WORKER_HEALTH_URL],
  ["auth", process.env.AUTH_HEALTH_URL],
];

for (const [name, url] of endpoints) {
  const response = await fetch(url);
  if (response.status !== 200) {
    console.error(`${name} health check returned HTTP ${response.status}: ${url}`);
    process.exitCode = 1;
  } else {
    console.info(`${name} health check passed: ${url}`);
  }
}
'
