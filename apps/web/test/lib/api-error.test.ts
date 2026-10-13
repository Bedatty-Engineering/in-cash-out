import { describe, expect, it } from 'vitest';

import { CLOSED_COMPETENCE_MESSAGE, localizedMutationError } from '../../src/lib/api-error.js';
import { translate } from '../../src/lib/language.js';

describe('localized API mutation errors', () => {
  it('translates the closed competence problem while preserving unrelated errors', async () => {
    const language = 'pt-BR';
    const fallback = 'The transaction could not be saved.';
    const closed = new Response(JSON.stringify({ code: 'competence_closed' }), { status: 409 });
    await expect(localizedMutationError(closed, (message) => translate(message, language), fallback))
      .resolves.toBe(translate(CLOSED_COMPETENCE_MESSAGE, language));

    const conflict = new Response(JSON.stringify({ code: 'idempotency_conflict' }), { status: 409 });
    await expect(localizedMutationError(conflict, (message) => translate(message, language), fallback))
      .resolves.toBe(translate(fallback, language));
  });
});
