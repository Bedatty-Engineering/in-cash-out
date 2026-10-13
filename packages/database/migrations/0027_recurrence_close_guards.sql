ALTER FUNCTION public.create_recurrence_occurrence(uuid, date)
  RENAME TO create_recurrence_occurrence_unchecked;
REVOKE ALL ON FUNCTION public.create_recurrence_occurrence_unchecked(uuid, date) FROM PUBLIC, app_worker;

CREATE FUNCTION public.create_recurrence_occurrence(
  target_rule_id uuid,
  target_occurrence_date date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  target_household_id uuid;
  target_rule_status text;
  already_generated boolean;
  competence_is_closed boolean;
BEGIN
  SELECT rule.household_id, rule.status INTO target_household_id, target_rule_status
  FROM public.recurrence_rules AS rule
  WHERE rule.id = target_rule_id AND rule.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR target_rule_status <> 'active' THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.recurrence_occurrences AS occurrence
    WHERE occurrence.household_id = target_household_id
      AND occurrence.rule_id = target_rule_id
      AND occurrence.occurrence_date = target_occurrence_date
  ) INTO already_generated;
  IF already_generated THEN
    RETURN NULL;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'monthly-close:' || target_household_id::text || ':' || pg_catalog.to_char(target_occurrence_date, 'YYYY-MM'), 0
  ));

  SELECT EXISTS (
    SELECT 1
    FROM public.monthly_close_revisions AS close_revision
    LEFT JOIN public.monthly_close_reopen_events AS reopen_event
      ON reopen_event.household_id = close_revision.household_id
     AND reopen_event.revision_id = close_revision.id
    WHERE close_revision.household_id = target_household_id
      AND close_revision.id = (
        SELECT latest.id FROM public.monthly_close_revisions AS latest
        WHERE latest.household_id = target_household_id
          AND latest.competence = date_trunc('month', target_occurrence_date)::date
        ORDER BY latest.revision DESC LIMIT 1
      )
      AND reopen_event.id IS NULL
  ) INTO competence_is_closed;

  IF competence_is_closed THEN
    RAISE EXCEPTION 'Recurrence occurrence competence is closed' USING ERRCODE = 'P0002';
  END IF;

  RETURN public.create_recurrence_occurrence_unchecked(target_rule_id, target_occurrence_date);
END
$$;

ALTER FUNCTION public.create_recurrence_occurrence(uuid, date) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.create_recurrence_occurrence(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_recurrence_occurrence(uuid, date) TO app_worker;

ALTER FUNCTION public.promote_due_recurrence_occurrences(date)
  RENAME TO promote_due_recurrence_occurrences_unchecked;
REVOKE ALL ON FUNCTION public.promote_due_recurrence_occurrences_unchecked(date) FROM PUBLIC, app_worker;

CREATE FUNCTION public.promote_due_recurrence_occurrences_detailed(target_date date)
RETURNS TABLE (promoted_count integer, skipped_closed_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'monthly-close:' || competence.household_id::text || ':' || pg_catalog.to_char(competence.accounting_period, 'YYYY-MM'), 0
  ))
  FROM (
    SELECT DISTINCT transaction_row.household_id, transaction_row.accounting_period
    FROM public.transactions AS transaction_row
    JOIN public.recurrence_occurrences AS occurrence
      ON occurrence.household_id = transaction_row.household_id
     AND occurrence.transaction_id = transaction_row.id
    WHERE occurrence.individually_edited_at IS NULL
      AND transaction_row.status = 'planned'
      AND transaction_row.deleted_at IS NULL
      AND transaction_row.accounting_period <= date_trunc('month', target_date)::date
  ) AS competence
  ORDER BY competence.household_id, competence.accounting_period;

  SELECT count(*)::integer INTO skipped_closed_count
  FROM public.transactions AS transaction_row
  JOIN public.recurrence_occurrences AS occurrence
    ON occurrence.household_id = transaction_row.household_id
   AND occurrence.transaction_id = transaction_row.id
  WHERE occurrence.individually_edited_at IS NULL
    AND transaction_row.status = 'planned'
    AND transaction_row.deleted_at IS NULL
    AND transaction_row.accounting_period <= date_trunc('month', target_date)::date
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
  WHERE occurrence.household_id = transaction_row.household_id
    AND occurrence.transaction_id = transaction_row.id
    AND occurrence.individually_edited_at IS NULL
    AND transaction_row.status = 'planned'
    AND transaction_row.deleted_at IS NULL
    AND transaction_row.accounting_period <= date_trunc('month', target_date)::date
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

CREATE FUNCTION public.promote_due_recurrence_occurrences(target_date date)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT result.promoted_count
  FROM public.promote_due_recurrence_occurrences_detailed(target_date) AS result
$$;

ALTER FUNCTION public.promote_due_recurrence_occurrences_detailed(date) OWNER TO app_migrator;
ALTER FUNCTION public.promote_due_recurrence_occurrences(date) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.promote_due_recurrence_occurrences_detailed(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.promote_due_recurrence_occurrences(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.promote_due_recurrence_occurrences_detailed(date) TO app_worker;
GRANT EXECUTE ON FUNCTION public.promote_due_recurrence_occurrences(date) TO app_worker;
