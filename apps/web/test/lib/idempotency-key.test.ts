import { describe, expect, it } from 'vitest';

import { createIdempotencyKey } from '../../src/lib/idempotency-key.js';

describe('createIdempotencyKey', () => {
  it('returns a UUID v4 key using Web Crypto random values', () => {
    expect(createIdempotencyKey()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
