DO $$
BEGIN
  CREATE ROLE app_worker LOGIN PASSWORD 'local-only-worker-password';
EXCEPTION
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;

ALTER ROLE app_worker
  WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN NOBYPASSRLS
  PASSWORD 'local-only-worker-password';
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_worker', current_database());
END
$$;
GRANT USAGE ON SCHEMA public TO app_worker;

CREATE FUNCTION public.list_active_recurrence_rules()
RETURNS TABLE (
  id uuid,
  household_id uuid,
  description text,
  transaction_type text,
  amount_cents bigint,
  responsible_party text,
  account_id uuid,
  category_id uuid,
  interval_unit text,
  interval_count integer,
  start_date text,
  end_date text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT rule.id, rule.household_id, rule.description, rule.transaction_type,
         rule.amount_cents, rule.responsible_party, rule.account_id,
         rule.category_id, rule.interval_unit, rule.interval_count,
         rule.start_date::text, rule.end_date::text
  FROM public.recurrence_rules AS rule
  WHERE rule.status = 'active'
    AND rule.deleted_at IS NULL
  ORDER BY rule.household_id, rule.id
$$;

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
  rule_row public.recurrence_rules%ROWTYPE;
  existing_transaction_id uuid;
  day_offset integer;
  month_offset integer;
  anchor_day integer;
  target_day integer;
  target_last_day integer;
  is_aligned boolean;
  inserted_transaction_id uuid;
BEGIN
  SELECT * INTO rule_row
  FROM public.recurrence_rules AS rule
  WHERE rule.id = target_rule_id
    AND rule.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR rule_row.status <> 'active' THEN
    RETURN NULL;
  END IF;

  IF target_occurrence_date < rule_row.start_date
     OR (rule_row.end_date IS NOT NULL AND target_occurrence_date > rule_row.end_date) THEN
    RAISE EXCEPTION 'Occurrence date is outside the active recurrence bounds'
      USING ERRCODE = 'P0001';
  END IF;

  day_offset := target_occurrence_date - rule_row.start_date;
  month_offset := (
    (extract(year FROM target_occurrence_date)::integer - extract(year FROM rule_row.start_date)::integer) * 12
    + extract(month FROM target_occurrence_date)::integer
    - extract(month FROM rule_row.start_date)::integer
  );
  anchor_day := extract(day FROM rule_row.start_date)::integer;
  target_day := extract(day FROM target_occurrence_date)::integer;
  target_last_day := extract(day FROM (
    date_trunc('month', target_occurrence_date) + interval '1 month' - interval '1 day'
  ))::integer;

  is_aligned := CASE rule_row.interval_unit
    WHEN 'day' THEN day_offset % rule_row.interval_count = 0
    WHEN 'week' THEN day_offset % (rule_row.interval_count::bigint * 7) = 0
    WHEN 'month' THEN month_offset % rule_row.interval_count = 0
      AND target_day = least(anchor_day, target_last_day)
    WHEN 'year' THEN (extract(year FROM target_occurrence_date)::integer
      - extract(year FROM rule_row.start_date)::integer) % rule_row.interval_count = 0
      AND extract(month FROM target_occurrence_date) = extract(month FROM rule_row.start_date)
      AND target_day = least(anchor_day, target_last_day)
    ELSE false
  END;

  IF NOT is_aligned THEN
    RAISE EXCEPTION 'Occurrence date does not match its recurrence interval'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT occurrence.transaction_id INTO existing_transaction_id
  FROM public.recurrence_occurrences AS occurrence
  WHERE occurrence.household_id = rule_row.household_id
    AND occurrence.rule_id = rule_row.id
    AND occurrence.occurrence_date = target_occurrence_date;
  IF FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.transactions (
    household_id, type, description, amount_cents, accounting_period,
    due_date, status, responsible_party, account_id, category_id
  ) VALUES (
    rule_row.household_id,
    rule_row.transaction_type,
    rule_row.description,
    rule_row.amount_cents,
    date_trunc('month', target_occurrence_date)::date,
    target_occurrence_date,
    'planned',
    rule_row.responsible_party,
    rule_row.account_id,
    rule_row.category_id
  ) RETURNING id INTO inserted_transaction_id;

  INSERT INTO public.recurrence_occurrences (
    household_id, rule_id, occurrence_date, transaction_id
  ) VALUES (
    rule_row.household_id, rule_row.id, target_occurrence_date, inserted_transaction_id
  );

  RETURN inserted_transaction_id;
END
$$;

CREATE FUNCTION public.promote_due_recurrence_occurrences(target_date date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  updated_count integer;
BEGIN
  UPDATE public.transactions AS transaction_row
  SET status = 'pending', updated_at = clock_timestamp()
  FROM public.recurrence_occurrences AS occurrence
  WHERE occurrence.household_id = transaction_row.household_id
    AND occurrence.transaction_id = transaction_row.id
    AND occurrence.individually_edited_at IS NULL
    AND transaction_row.status = 'planned'
    AND transaction_row.deleted_at IS NULL
    AND transaction_row.accounting_period <= date_trunc('month', target_date)::date;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count;
END
$$;

ALTER FUNCTION public.list_active_recurrence_rules() OWNER TO app_migrator;
ALTER FUNCTION public.create_recurrence_occurrence(uuid, date) OWNER TO app_migrator;
ALTER FUNCTION public.promote_due_recurrence_occurrences(date) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.list_active_recurrence_rules() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_recurrence_occurrence(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.promote_due_recurrence_occurrences(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_active_recurrence_rules() TO app_worker;
GRANT EXECUTE ON FUNCTION public.create_recurrence_occurrence(uuid, date) TO app_worker;
GRANT EXECUTE ON FUNCTION public.promote_due_recurrence_occurrences(date) TO app_worker;
