CREATE TABLE food_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),
  limit_cents bigint NOT NULL CHECK (limit_cents BETWEEN 1 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, competence),
  UNIQUE (household_id, id)
);

CREATE TABLE food_budget_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),
  threshold_percent smallint NOT NULL CHECK (threshold_percent IN (80, 100)),
  limit_cents bigint NOT NULL CHECK (limit_cents BETWEEN 1 AND 9007199254740991),
  consumed_cents bigint NOT NULL CHECK (consumed_cents BETWEEN 1 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, competence, threshold_percent),
  CONSTRAINT food_budget_alerts_budget_fk
    FOREIGN KEY (household_id, competence)
    REFERENCES food_budgets (household_id, competence) ON DELETE RESTRICT
);

CREATE INDEX food_budgets_household_competence_idx
  ON food_budgets (household_id, competence DESC);
CREATE INDEX food_budget_alerts_household_created_idx
  ON food_budget_alerts (household_id, created_at DESC);

ALTER TABLE food_budgets OWNER TO app_migrator;
ALTER TABLE food_budget_alerts OWNER TO app_migrator;

GRANT SELECT, INSERT, UPDATE ON food_budgets TO app_authenticated;
GRANT SELECT ON food_budget_alerts TO app_authenticated;
REVOKE DELETE ON food_budgets, food_budget_alerts FROM app_authenticated;
REVOKE INSERT, UPDATE, DELETE ON food_budget_alerts FROM app_authenticated;

CREATE POLICY food_budgets_select_member ON food_budgets
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY food_budgets_insert_administrator ON food_budgets
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_household_administrator(household_id));
CREATE POLICY food_budgets_update_administrator ON food_budgets
  FOR UPDATE TO app_authenticated
  USING (public.is_household_administrator(household_id))
  WITH CHECK (public.is_household_administrator(household_id));
CREATE POLICY food_budget_alerts_select_member ON food_budget_alerts
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));

ALTER TABLE food_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_budgets FORCE ROW LEVEL SECURITY;
ALTER TABLE food_budget_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_budget_alerts FORCE ROW LEVEL SECURITY;

CREATE FUNCTION public.recalculate_food_budget_alerts(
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
  consumed_total numeric;
BEGIN
  SELECT * INTO budget_row
  FROM public.food_budgets
  WHERE household_id = target_household_id
    AND competence = target_competence;

  IF NOT FOUND THEN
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
         budget_row.limit_cents, consumed_total::bigint
  FROM (VALUES (80::smallint), (100::smallint)) AS threshold(threshold_percent)
  WHERE consumed_total * 100 >= budget_row.limit_cents * threshold.threshold_percent
  ON CONFLICT (household_id, competence, threshold_percent) DO NOTHING;
END
$$;

CREATE FUNCTION public.refresh_food_budget_after_transaction_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM public.recalculate_food_budget_alerts(OLD.household_id, OLD.accounting_period);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM public.recalculate_food_budget_alerts(NEW.household_id, NEW.accounting_period);
  END IF;
  RETURN NULL;
END
$$;

CREATE FUNCTION public.refresh_food_budget_after_budget_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM public.recalculate_food_budget_alerts(NEW.household_id, NEW.competence);
  RETURN NULL;
END
$$;

ALTER FUNCTION public.recalculate_food_budget_alerts(uuid, date) OWNER TO app_migrator;
ALTER FUNCTION public.refresh_food_budget_after_transaction_change() OWNER TO app_migrator;
ALTER FUNCTION public.refresh_food_budget_after_budget_change() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.recalculate_food_budget_alerts(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_food_budget_after_transaction_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_food_budget_after_budget_change() FROM PUBLIC;

CREATE TRIGGER food_budgets_audit_row_changes
  AFTER INSERT OR UPDATE ON food_budgets
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER food_budget_alerts_audit_insert
  AFTER INSERT ON food_budget_alerts
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER transactions_refresh_food_budget_alerts
  AFTER INSERT OR UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.refresh_food_budget_after_transaction_change();
CREATE TRIGGER food_budgets_refresh_alerts
  AFTER INSERT OR UPDATE ON food_budgets
  FOR EACH ROW EXECUTE FUNCTION public.refresh_food_budget_after_budget_change();
