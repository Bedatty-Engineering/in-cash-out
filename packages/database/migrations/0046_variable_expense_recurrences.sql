ALTER TABLE public.recurrence_rules
  ADD COLUMN amount_mode text NOT NULL DEFAULT 'fixed'
    CHECK (amount_mode IN ('fixed', 'average'));

ALTER TABLE public.recurrence_rules
  DROP CONSTRAINT recurrence_rules_amount_cents_check,
  ADD CONSTRAINT recurrence_rules_amount_mode_amount_check CHECK (
    (amount_mode = 'fixed' AND amount_cents BETWEEN 1 AND 9007199254740991)
    OR (amount_mode = 'average' AND amount_cents BETWEEN 0 AND 9007199254740991)
  );

ALTER TABLE public.transactions
  ADD COLUMN is_variable_estimate boolean NOT NULL DEFAULT false;

ALTER TABLE public.transactions
  DROP CONSTRAINT transactions_amount_cents_check,
  ADD CONSTRAINT transactions_amount_cents_check CHECK (
    amount_cents BETWEEN 1 AND 9007199254740991
    OR (amount_cents = 0 AND is_variable_estimate AND type = 'expense'
      AND status IN ('planned', 'pending', 'cancelled'))
  );

CREATE FUNCTION public.guard_zero_variable_estimate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.amount_cents = 0 THEN
    IF (TG_OP = 'INSERT' OR OLD.amount_cents IS DISTINCT FROM NEW.amount_cents)
       AND current_setting('app.allow_variable_estimate', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'Zero amounts are reserved for variable recurrence estimates'
        USING ERRCODE = '23514';
    END IF;
    IF current_setting('app.allow_variable_estimate', true) = 'on' THEN
      NEW.is_variable_estimate := true;
    END IF;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_zero_variable_estimate() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_zero_variable_estimate() FROM PUBLIC;
CREATE TRIGGER transactions_guard_zero_variable_estimate_insert
  BEFORE INSERT ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_zero_variable_estimate();
CREATE TRIGGER transactions_guard_zero_variable_estimate_update
  BEFORE UPDATE OF amount_cents ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_zero_variable_estimate();

CREATE FUNCTION public.average_recent_paid_expense(
  target_household_id uuid,
  target_description text,
  target_responsible_party text
)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT COALESCE(round(COALESCE(sum(month_total.amount_cents), 0) / 3.0), 0)::bigint
  FROM generate_series(
    date_trunc('month', timezone('America/Sao_Paulo', now())) - interval '3 months',
    date_trunc('month', timezone('America/Sao_Paulo', now())) - interval '1 month',
    interval '1 month'
  ) AS months(month_start)
  LEFT JOIN LATERAL (
    SELECT COALESCE(sum(transaction_row.amount_cents), 0)::numeric AS amount_cents
    FROM public.transactions AS transaction_row
    WHERE transaction_row.household_id = target_household_id
      AND transaction_row.type = 'expense'
      AND transaction_row.status = 'paid'
      AND transaction_row.deleted_at IS NULL
      AND transaction_row.accounting_period = months.month_start::date
      AND lower(btrim(transaction_row.description)) = lower(btrim(target_description))
      AND transaction_row.responsible_party = target_responsible_party
  ) AS month_total ON true
  WHERE session_user = 'app_worker'
     OR public.is_active_household_member(target_household_id)
$$;

ALTER FUNCTION public.average_recent_paid_expense(uuid, text, text) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.average_recent_paid_expense(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.average_recent_paid_expense(uuid, text, text) TO app_authenticated, app_worker;

ALTER FUNCTION public.create_recurrence_occurrence_unchecked(uuid, date)
  RENAME TO create_recurrence_occurrence_fixed_unchecked;
REVOKE ALL ON FUNCTION public.create_recurrence_occurrence_fixed_unchecked(uuid, date) FROM PUBLIC, app_worker;

CREATE FUNCTION public.create_recurrence_occurrence_unchecked(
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
  target_description text;
  target_responsible_party text;
  target_amount_mode text;
  occurrence_transaction_id uuid;
  estimated_amount bigint;
  previous_setting text;
BEGIN
  SELECT rule.household_id, rule.description, rule.responsible_party, rule.amount_mode
    INTO target_household_id, target_description, target_responsible_party, target_amount_mode
  FROM public.recurrence_rules AS rule
  WHERE rule.id = target_rule_id AND rule.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  estimated_amount := CASE WHEN target_amount_mode = 'average'
    THEN public.average_recent_paid_expense(target_household_id, target_description, target_responsible_party)
    ELSE NULL END;

  IF target_amount_mode = 'average' THEN
    previous_setting := current_setting('app.allow_variable_estimate', true);
    PERFORM set_config('app.allow_variable_estimate', 'on', true);
  END IF;

  occurrence_transaction_id := public.create_recurrence_occurrence_fixed_unchecked(
    target_rule_id, target_occurrence_date
  );
  IF target_amount_mode = 'average' THEN
    PERFORM set_config('app.allow_variable_estimate', COALESCE(previous_setting, ''), true);
  END IF;
  IF occurrence_transaction_id IS NOT NULL AND estimated_amount IS NOT NULL THEN
    UPDATE public.transactions
    SET amount_cents = estimated_amount, updated_at = clock_timestamp()
    WHERE id = occurrence_transaction_id
      AND household_id = target_household_id
      AND amount_cents IS DISTINCT FROM estimated_amount;
  END IF;
  RETURN occurrence_transaction_id;
END
$$;

ALTER FUNCTION public.create_recurrence_occurrence_fixed_unchecked(uuid, date) OWNER TO app_migrator;
ALTER FUNCTION public.create_recurrence_occurrence_unchecked(uuid, date) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.create_recurrence_occurrence_unchecked(uuid, date)
  FROM PUBLIC, app_worker, app_authenticated;

CREATE FUNCTION public.list_active_recurrence_rules_v2()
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
  end_date text,
  amount_mode text,
  latest_occurrence_date text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT rule.id, rule.household_id, rule.description, rule.transaction_type,
         rule.amount_cents, rule.responsible_party, rule.account_id,
         rule.category_id, rule.interval_unit, rule.interval_count,
         rule.start_date::text, rule.end_date::text, rule.amount_mode,
         (SELECT max(occurrence.occurrence_date)::text
          FROM public.recurrence_occurrences AS occurrence
          JOIN public.transactions AS transaction_row
            ON transaction_row.household_id = occurrence.household_id
           AND transaction_row.id = occurrence.transaction_id
          WHERE occurrence.household_id = rule.household_id AND occurrence.rule_id = rule.id
            AND transaction_row.status IN ('planned', 'pending') AND transaction_row.deleted_at IS NULL)
  FROM public.recurrence_rules AS rule
  WHERE rule.status = 'active' AND rule.deleted_at IS NULL
  ORDER BY rule.household_id, rule.id
$$;

ALTER FUNCTION public.list_active_recurrence_rules_v2() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.list_active_recurrence_rules_v2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_active_recurrence_rules_v2() TO app_worker;
