import { describe, expect, it } from 'vitest';

import { monthlyCloseDecisionInputSchema, monthlyClosePreviewQuerySchema, monthlyClosePreviewResponseSchema,
  monthlyCloseReopenInputSchema, monthlyCloseRevisionListResponseSchema } from '../src/monthly-close.js';

describe('monthly close preview contract', () => {
  it('requires nullable payment metadata and explicit account activity for safe payment decisions', () => {
    const id = '10000000-0000-4000-8000-000000000001';
    const empty = { count: 0, items: [] };
    const item = { id, type: 'expense', description: 'Synthetic pending item', amountCents: 100,
      accountId: id, paymentMethod: 'credit_card', dueDate: null };
    const payload = { householdId: id, competence: '2026-08', canClose: false,
      blockers: [{ kind: 'pending', transactionId: id }],
      ordinary: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0,
        statuses: { paid: empty, cancelled: empty, planned: empty, pending: { count: 1, items: [item] } } },
      accounts: [{ id, name: 'Synthetic card', active: false, deleted: false, balanceClass: 'credit_card_liability',
        opening: null, balanceCents: null, blocker: 'unconfirmed' }],
      stocks: { vaultBalanceCents: 0, investmentBalanceCents: null, loanOutstandingPrincipalCents: 0 },
      food: { limitCents: null, paidConsumptionCents: 0, rollsOver: false } };
    expect(monthlyClosePreviewResponseSchema.safeParse(payload).success).toBe(true);
    expect(monthlyClosePreviewResponseSchema.safeParse({ ...payload, accounts: [{ ...payload.accounts[0], active: undefined }] }).success).toBe(false);
    for (const paymentMethod of [null, 'pix', 'food_benefit_card', 'other']) {
      const input = { ...payload, ordinary: { ...payload.ordinary, statuses: { ...payload.ordinary.statuses,
        pending: { count: 1, items: [{ ...item, paymentMethod }] } } } };
      expect(monthlyClosePreviewResponseSchema.safeParse(input).success).toBe(true);
    }
  });

  it('rejects malformed or duplicate query values and preserves explicit account blockers', () => {
    const householdId = '10000000-0000-4000-8000-000000000001';
    expect(monthlyClosePreviewQuerySchema.safeParse({ householdId, competence: '2026-13' }).success).toBe(false);
    expect(monthlyClosePreviewQuerySchema.safeParse({ householdId, competence: ['2026-08', '2026-09'] }).success).toBe(false);
    expect(monthlyClosePreviewResponseSchema.safeParse({ householdId, competence: '2026-08', accounts: [{ id: householdId, balanceCents: 0 }] }).success).toBe(false);
  });
});

describe('monthly close decision contract', () => {
  const householdId = '10000000-0000-4000-8000-000000000001';
  const transactionId = '10000000-0000-4000-8000-000000000002';

  it('accepts a bounded carryover decision without trusting a claimed prior status', () => {
    const valid = { householdId, transactionId, competence: '2026-08', action: 'carry_over' };
    expect(monthlyCloseDecisionInputSchema.safeParse(valid).success).toBe(true);
    expect(monthlyCloseDecisionInputSchema.safeParse({ ...valid, originalStatus: 'planned' }).success).toBe(false);
    expect(monthlyCloseDecisionInputSchema.safeParse({ ...valid, competence: '2026-13' }).success).toBe(false);
    expect(monthlyCloseDecisionInputSchema.safeParse({ ...valid, action: 'paid' }).success).toBe(false);
  });

  it('requires a settlement timestamp only for a pay decision', () => {
    const base = { householdId, transactionId, competence: '2026-08' };
    expect(monthlyCloseDecisionInputSchema.safeParse({ ...base, action: 'pay' }).success).toBe(false);
    expect(monthlyCloseDecisionInputSchema.safeParse({ ...base, action: 'cancel', settledAt: '2026-08-20T12:00:00Z' }).success).toBe(false);
    expect(monthlyCloseDecisionInputSchema.safeParse({ ...base, action: 'confirm' }).success).toBe(true);
  });
});

describe('monthly close revision contract', () => {
  const householdId = '10000000-0000-4000-8000-000000000001';

  it('requires a nonblank bounded reopen reason and strict monthly scope', () => {
    const base = { householdId, competence: '2026-08', reason: 'Correction' };
    expect(monthlyCloseReopenInputSchema.safeParse(base).success).toBe(true);
    expect(monthlyCloseReopenInputSchema.safeParse({ ...base, reason: '  ' }).success).toBe(false);
    expect(monthlyCloseReopenInputSchema.safeParse({ ...base, competence: '2026-13' }).success).toBe(false);
    expect(monthlyCloseReopenInputSchema.safeParse({ ...base, actorUserId: householdId }).success).toBe(false);
  });

  it('validates immutable snapshots and optional audited reopen metadata', () => {
    const snapshot = { householdId, competence: '2026-08', canClose: true, blockers: [],
      ordinary: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0,
        statuses: { paid: { count: 0, items: [] }, cancelled: { count: 0, items: [] },
          planned: { count: 0, items: [] }, pending: { count: 0, items: [] } } },
      accounts: [], stocks: { vaultBalanceCents: 0, investmentBalanceCents: null, loanOutstandingPrincipalCents: 0 },
      food: { limitCents: null, paidConsumptionCents: 0, rollsOver: false } };
    const revision = { id: householdId, householdId, competence: '2026-08', revision: 1,
      closedBy: householdId, closedAt: '2026-09-30T12:00:00.000Z', reopenedAt: null,
      reopenReason: null, reopenedBy: null, snapshot };
    expect(monthlyCloseRevisionListResponseSchema.safeParse([revision]).success).toBe(true);
    expect(monthlyCloseRevisionListResponseSchema.safeParse([{ ...revision, snapshot: { ...snapshot, result: 1 } }]).success).toBe(false);
    expect(monthlyCloseRevisionListResponseSchema.safeParse([{ ...revision, revision: 0 }]).success).toBe(false);
  });
});
