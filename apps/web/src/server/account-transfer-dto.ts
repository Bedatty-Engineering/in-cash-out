interface TransferRow extends Record<string, unknown> {
  readonly id: string;
  readonly household_id: string;
  readonly kind: string;
  readonly description: string;
  readonly amount_cents: string;
  readonly competence: Date | string;
  readonly effective_date: Date | string;
  readonly status: string;
  readonly source_account_id: string | null;
  readonly destination_account_id: string | null;
  readonly reversal_reason: string | null;
}

function dateOnly(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function accountTransferDto(row: TransferRow) {
  return {
    id: row.id, householdId: row.household_id, kind: row.kind, description: row.description,
    amountCents: Number(row.amount_cents), competence: dateOnly(row.competence), effectiveDate: dateOnly(row.effective_date),
    status: row.status, sourceAccountId: row.source_account_id, destinationAccountId: row.destination_account_id,
    reversalReason: row.reversal_reason,
  };
}

export type { TransferRow };
