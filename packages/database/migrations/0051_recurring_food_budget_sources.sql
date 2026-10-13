CREATE TABLE food_budget_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  limit_cents bigint NOT NULL CHECK (limit_cents BETWEEN 1 AND 9007199254740991),
  start_competence date NOT NULL CHECK (extract(day FROM start_competence) = 1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id)
);

CREATE INDEX food_budget_sources_household_start_idx
  ON food_budget_sources (household_id, start_competence, created_at);

ALTER TABLE food_budget_sources OWNER TO app_migrator;
GRANT SELECT, INSERT ON food_budget_sources TO app_authenticated;
REVOKE UPDATE, DELETE ON food_budget_sources FROM app_authenticated;

CREATE POLICY food_budget_sources_select_member ON food_budget_sources
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY food_budget_sources_insert_administrator ON food_budget_sources
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_household_administrator(household_id));

ALTER TABLE food_budget_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_budget_sources FORCE ROW LEVEL SECURITY;

-- Keep the latest already-configured monthly amount as the starting recurring source.
INSERT INTO food_budget_sources (household_id, name, limit_cents, start_competence)
SELECT DISTINCT ON (budget.household_id)
       budget.household_id,
       'Food benefit',
       budget.limit_cents,
       budget.competence
FROM food_budgets AS budget
WHERE budget.competence <= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date
ORDER BY budget.household_id, budget.competence DESC;

CREATE OR REPLACE FUNCTION public.recalculate_food_budget_alerts(
  target_household_id uuid,
  target_competence date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  budget_row public.food_budgets%ROWTYPE;
  source_limit numeric;
  effective_limit numeric;
  consumed_total numeric;
BEGIN
  SELECT sum(source.limit_cents)
    INTO source_limit
  FROM public.food_budget_sources AS source
  WHERE source.household_id = target_household_id
    AND source.start_competence <= target_competence;

  IF source_limit IS NOT NULL THEN
    IF source_limit > 9007199254740991 THEN
      RAISE EXCEPTION 'Food budget total exceeds the supported safe integer range'
        USING ERRCODE = '22003';
    END IF;

    INSERT INTO public.food_budgets (household_id, competence, limit_cents)
    VALUES (target_household_id, target_competence, source_limit::bigint)
    ON CONFLICT (household_id, competence) DO NOTHING;
  END IF;

  SELECT * INTO budget_row
  FROM public.food_budgets
  WHERE household_id = target_household_id
    AND competence = target_competence;

  effective_limit := COALESCE(source_limit, budget_row.limit_cents);
  IF effective_limit IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(sum(transaction_row.amount_cents), 0)
    INTO consumed_total
  FROM public.transactions AS transaction_row
  JOIN public.categories AS category_row
    ON category_row.household_id = transaction_row.household_id
   AND category_row.id = transaction_row.category_id
  WHERE transaction_row.household_id = target_household_id
    AND transaction_row.accounting_period = target_competence
    AND transaction_row.type = 'expense'
    AND transaction_row.status = 'paid'
    AND transaction_row.deleted_at IS NULL
    AND category_row.name = 'Food'
    AND category_row.type = 'expense';

  IF consumed_total > 9007199254740991 THEN
    RAISE EXCEPTION 'Food budget consumption exceeds the supported safe integer range'
      USING ERRCODE = '22003';
  END IF;

  INSERT INTO public.food_budget_alerts (
    household_id, competence, threshold_percent, limit_cents, consumed_cents
  )
  SELECT target_household_id, target_competence, threshold.threshold_percent,
         effective_limit::bigint, consumed_total::bigint
  FROM (VALUES (80::smallint), (100::smallint)) AS threshold(threshold_percent)
  WHERE consumed_total * 100 >= effective_limit * threshold.threshold_percent
  ON CONFLICT (household_id, competence, threshold_percent) DO NOTHING;
END
$$;

ALTER FUNCTION public.recalculate_food_budget_alerts(uuid, date) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.recalculate_food_budget_alerts(uuid, date) FROM PUBLIC;

CREATE FUNCTION public.refresh_food_budget_after_source_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM public.recalculate_food_budget_alerts(NEW.household_id, NEW.start_competence);
  RETURN NULL;
END
$$;

ALTER FUNCTION public.refresh_food_budget_after_source_insert() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.refresh_food_budget_after_source_insert() FROM PUBLIC;

CREATE TRIGGER food_budget_sources_audit_insert
  AFTER INSERT ON food_budget_sources
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER food_budget_sources_refresh_alerts
  AFTER INSERT ON food_budget_sources
  FOR EACH ROW EXECUTE FUNCTION public.refresh_food_budget_after_source_insert();
