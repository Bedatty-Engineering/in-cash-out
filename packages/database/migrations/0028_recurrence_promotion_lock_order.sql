CREATE OR REPLACE FUNCTION public.promote_due_recurrence_occurrences_detailed(target_date date)
RETURNS TABLE (promoted_count integer, skipped_closed_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  candidate_transaction_ids uuid[];
BEGIN
  SELECT COALESCE(pg_catalog.array_agg(candidate.id), ARRAY[]::uuid[])
  INTO candidate_transaction_ids
  FROM (
    SELECT transaction_row.id
    FROM public.transactions AS transaction_row
    JOIN public.recurrence_occurrences AS occurrence
      ON occurrence.household_id = transaction_row.household_id
     AND occurrence.transaction_id = transaction_row.id
    WHERE occurrence.individually_edited_at IS NULL
      AND transaction_row.status = 'planned'
      AND transaction_row.deleted_at IS NULL
      AND transaction_row.accounting_period <= date_trunc('month', target_date)::date
    ORDER BY transaction_row.household_id, transaction_row.accounting_period, transaction_row.id
    FOR UPDATE OF transaction_row
  ) AS candidate;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'monthly-close:' || competence.household_id::text || ':' || pg_catalog.to_char(competence.accounting_period, 'YYYY-MM'), 0
  ))
  FROM (
    SELECT DISTINCT transaction_row.household_id, transaction_row.accounting_period
    FROM public.transactions AS transaction_row
    WHERE transaction_row.id = ANY(candidate_transaction_ids)
    ORDER BY transaction_row.household_id, transaction_row.accounting_period
  ) AS competence;

  SELECT count(*)::integer INTO skipped_closed_count
  FROM public.transactions AS transaction_row
  JOIN public.recurrence_occurrences AS occurrence
    ON occurrence.household_id = transaction_row.household_id
   AND occurrence.transaction_id = transaction_row.id
  WHERE transaction_row.id = ANY(candidate_transaction_ids)
    AND occurrence.individually_edited_at IS NULL
    AND transaction_row.status = 'planned'
    AND transaction_row.deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.monthly_close_revisions AS close_revision
      LEFT JOIN public.monthly_close_reopen_events AS reopen_event
        ON reopen_event.household_id = close_revision.household_id
       AND reopen_event.revision_id = close_revision.id
      WHERE close_revision.household_id = transaction_row.household_id
        AND close_revision.id = (
          SELECT latest.id FROM public.monthly_close_revisions AS latest
          WHERE latest.household_id = transaction_row.household_id
            AND latest.competence = transaction_row.accounting_period
          ORDER BY latest.revision DESC LIMIT 1
        )
        AND reopen_event.id IS NULL
    );

  UPDATE public.transactions AS transaction_row
  SET status = 'pending', updated_at = clock_timestamp()
  FROM public.recurrence_occurrences AS occurrence
  WHERE transaction_row.id = ANY(candidate_transaction_ids)
    AND occurrence.household_id = transaction_row.household_id
    AND occurrence.transaction_id = transaction_row.id
    AND occurrence.individually_edited_at IS NULL
    AND transaction_row.status = 'planned'
    AND transaction_row.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.monthly_close_revisions AS close_revision
      LEFT JOIN public.monthly_close_reopen_events AS reopen_event
        ON reopen_event.household_id = close_revision.household_id
       AND reopen_event.revision_id = close_revision.id
      WHERE close_revision.household_id = transaction_row.household_id
        AND close_revision.id = (
          SELECT latest.id FROM public.monthly_close_revisions AS latest
          WHERE latest.household_id = transaction_row.household_id
            AND latest.competence = transaction_row.accounting_period
          ORDER BY latest.revision DESC LIMIT 1
        )
        AND reopen_event.id IS NULL
    );
  GET DIAGNOSTICS promoted_count = ROW_COUNT;
  RETURN NEXT;
END
$$;
