import { describe, expect, it } from 'vitest';

import { GET } from '../../src/app/api/health/route.js';

describe('GET /api/health', () => {
  it('returns a JSON success response', async () => {
    const response = GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
  });
});
