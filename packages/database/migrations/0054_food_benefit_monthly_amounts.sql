CREATE TABLE food_budget_source_monthly_amounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  source_id uuid NOT NULL,
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),
  limit_cents bigint NOT NULL CHECK (limit_cents BETWEEN 1 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, source_id, competence),
  FOREIGN KEY (household_id, source_id)
    REFERENCES food_budget_sources (household_id, id) ON DELETE RESTRICT
);

ALTER TABLE food_budget_source_monthly_amounts OWNER TO app_migrator;
GRANT SELECT, INSERT, UPDATE ON food_budget_source_monthly_amounts TO app_authenticated;
CREATE POLICY food_budget_source_monthly_amounts_select_member
  ON food_budget_source_monthly_amounts FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY food_budget_source_monthly_amounts_insert_administrator
  ON food_budget_source_monthly_amounts FOR INSERT TO app_authenticated
  WITH CHECK (public.is_household_administrator(household_id));
CREATE POLICY food_budget_source_monthly_amounts_update_administrator
  ON food_budget_source_monthly_amounts FOR UPDATE TO app_authenticated
  USING (public.is_household_administrator(household_id))
  WITH CHECK (public.is_household_administrator(household_id));
ALTER TABLE food_budget_source_monthly_amounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_budget_source_monthly_amounts FORCE ROW LEVEL SECURITY;

CREATE TRIGGER food_budget_source_monthly_amounts_audit
  AFTER INSERT OR UPDATE OR DELETE ON food_budget_source_monthly_amounts
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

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
  configured_sources boolean;
  effective_limit numeric;
  consumed_total numeric;
BEGIN
  SELECT sum(COALESCE(adjustment.limit_cents, source.limit_cents))
    INTO source_limit
  FROM public.food_budget_sources AS source
  LEFT JOIN public.food_budget_source_monthly_amounts AS adjustment
    ON adjustment.household_id = source.household_id
   AND adjustment.source_id = source.id
   AND adjustment.competence = target_competence
  WHERE source.household_id = target_household_id
    AND source.start_competence <= target_competence
    AND (source.end_competence IS NULL OR source.end_competence >= target_competence)
    AND source.deleted_at IS NULL;

  SELECT EXISTS (
    SELECT 1 FROM public.food_budget_sources AS source
    WHERE source.household_id = target_household_id
      AND source.start_competence <= target_competence
  ) INTO configured_sources;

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

  effective_limit := CASE WHEN configured_sources THEN COALESCE(source_limit, 0) ELSE budget_row.limit_cents END;
  IF effective_limit IS NULL OR effective_limit = 0 THEN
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

CREATE FUNCTION public.refresh_food_budget_after_monthly_amount_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_food_budget_alerts(OLD.household_id, OLD.competence);
    RETURN OLD;
  END IF;
  PERFORM public.recalculate_food_budget_alerts(NEW.household_id, NEW.competence);
  RETURN NEW;
END
$$;

ALTER FUNCTION public.refresh_food_budget_after_monthly_amount_change() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.refresh_food_budget_after_monthly_amount_change() FROM PUBLIC;
CREATE TRIGGER food_budget_source_monthly_amounts_refresh_alerts
  AFTER INSERT OR UPDATE OR DELETE ON food_budget_source_monthly_amounts
  FOR EACH ROW EXECUTE FUNCTION public.refresh_food_budget_after_monthly_amount_change();
