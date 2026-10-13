export function accountDto(row: Record<string, unknown>) {
  const currentBalanceRaw = row['current_balance_cents'];
  const currentBalance = currentBalanceRaw === null || currentBalanceRaw === undefined ? null : Number(currentBalanceRaw);
  return {
    active: row['active'],
    balanceClass: row['balance_class'],
    createdAt: row['created_at'],
    id: row['id'],
    name: row['name'],
    currentBalanceCents: currentBalance !== null && Number.isSafeInteger(currentBalance) ? currentBalance : null,
    opening: row['opening_as_of_date'] === null || row['opening_as_of_date'] === undefined ? null : {
      asOfDate: row['opening_as_of_date'],
      balanceCents: Number(row['opening_balance_confirmed_cents']),
      confirmedBy: row['opening_actor_user_id'],
      confirmedAt: row['opening_confirmed_at'],
    },
    type: row['type'],
    updatedAt: row['updated_at'],
  };
}

export const accountSelectColumns = `a.id, a.name, a.type, a.balance_class,
  a.active, a.created_at, a.updated_at,
  to_char(o.as_of_date, 'YYYY-MM-DD') AS opening_as_of_date,
  o.balance_cents AS opening_balance_confirmed_cents,
  o.actor_user_id AS opening_actor_user_id,
  o.created_at AS opening_confirmed_at,
  CASE WHEN o.as_of_date <= (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    (o.balance_cents::numeric + COALESCE((
      SELECT sum(posting.amount_cents)::numeric FROM account_postings posting
      WHERE posting.household_id = a.household_id AND posting.account_id = a.id
        AND (posting.source_type = 'account_transfer' OR posting.effective_date > o.as_of_date)
        AND posting.effective_date <= (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date
    ), 0))::text
  ELSE NULL END AS current_balance_cents`;
