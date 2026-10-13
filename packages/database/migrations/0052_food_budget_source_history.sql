ALTER TABLE food_budget_sources
  ADD COLUMN end_competence date,
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT food_budget_sources_end_competence_check
    CHECK (end_competence IS NULL OR (
      extract(day FROM end_competence) = 1
      AND end_competence >= start_competence
    ));

GRANT UPDATE ON food_budget_sources TO app_authenticated;
CREATE POLICY food_budget_sources_update_administrator ON food_budget_sources
  FOR UPDATE TO app_authenticated
  USING (public.is_household_administrator(household_id))
  WITH CHECK (public.is_household_administrator(household_id));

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
  SELECT sum(source.limit_cents)
    INTO source_limit
  FROM public.food_budget_sources AS source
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

  effective_limit := CASE
    WHEN configured_sources THEN COALESCE(source_limit, 0)
    ELSE budget_row.limit_cents
  END;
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

CREATE OR REPLACE FUNCTION public.refresh_food_budget_after_source_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_food_budget_alerts(OLD.household_id, OLD.start_competence);
    RETURN OLD;
  END IF;

  PERFORM public.recalculate_food_budget_alerts(NEW.household_id, NEW.start_competence);
  IF TG_OP = 'UPDATE' AND OLD.start_competence IS DISTINCT FROM NEW.start_competence THEN
    PERFORM public.recalculate_food_budget_alerts(OLD.household_id, OLD.start_competence);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.end_competence IS DISTINCT FROM NEW.end_competence
     AND NEW.end_competence IS NOT NULL THEN
    PERFORM public.recalculate_food_budget_alerts(
      NEW.household_id, (NEW.end_competence + INTERVAL '1 month')::date
    );
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.refresh_food_budget_after_source_change() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.refresh_food_budget_after_source_change() FROM PUBLIC;

DROP TRIGGER food_budget_sources_audit_insert ON food_budget_sources;
CREATE TRIGGER food_budget_sources_audit_changes
  AFTER INSERT OR UPDATE OR DELETE ON food_budget_sources
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

DROP TRIGGER food_budget_sources_refresh_alerts ON food_budget_sources;
CREATE TRIGGER food_budget_sources_refresh_alerts
  AFTER INSERT OR UPDATE ON food_budget_sources
  FOR EACH ROW EXECUTE FUNCTION public.refresh_food_budget_after_source_change();
