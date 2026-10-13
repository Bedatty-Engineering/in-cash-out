ALTER TABLE public.recurrence_rules ADD COLUMN due_day smallint;
ALTER TABLE public.recurrence_rules DISABLE TRIGGER recurrence_rules_audit_row_changes;
UPDATE public.recurrence_rules
SET due_day = extract(day FROM start_date)::smallint
WHERE due_day IS NULL;
ALTER TABLE public.recurrence_rules ENABLE TRIGGER recurrence_rules_audit_row_changes;
ALTER TABLE public.recurrence_rules
  ALTER COLUMN due_day SET NOT NULL,
  ADD CONSTRAINT recurrence_rules_due_day_check CHECK (due_day BETWEEN 1 AND 31);

CREATE FUNCTION public.sync_recurrence_due_day()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.due_day IS NULL THEN
    NEW.due_day := extract(day FROM NEW.start_date)::smallint;
  ELSIF TG_OP = 'UPDATE' AND NEW.start_date IS DISTINCT FROM OLD.start_date
        AND NEW.due_day IS NOT DISTINCT FROM OLD.due_day THEN
    NEW.due_day := extract(day FROM NEW.start_date)::smallint;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.sync_recurrence_due_day() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.sync_recurrence_due_day() FROM PUBLIC;
CREATE TRIGGER recurrence_rules_sync_due_day_insert
  BEFORE INSERT ON public.recurrence_rules
  FOR EACH ROW EXECUTE FUNCTION public.sync_recurrence_due_day();
CREATE TRIGGER recurrence_rules_sync_due_day_update
  BEFORE UPDATE OF start_date, due_day ON public.recurrence_rules
  FOR EACH ROW EXECUTE FUNCTION public.sync_recurrence_due_day();

CREATE FUNCTION public.list_active_recurrence_rules_v3()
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
  due_day integer,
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
         rule.due_day::integer,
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

ALTER FUNCTION public.list_active_recurrence_rules_v3() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.list_active_recurrence_rules_v3() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_active_recurrence_rules_v3() TO app_worker;
