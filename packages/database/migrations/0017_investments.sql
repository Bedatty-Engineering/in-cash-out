CREATE TABLE investment_openings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL UNIQUE REFERENCES households (id) ON DELETE RESTRICT,
  as_of_date date NOT NULL,
  balance_cents bigint NOT NULL CHECK (balance_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id)
);

CREATE TABLE investment_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('contribution', 'withdrawal', 'valuation_adjustment')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN -9007199254740991 AND 9007199254740991),
  movement_date date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 240),
  investment_name text,
  source_account_id uuid,
  destination_account_id uuid,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'reversed')),
  reversed_at timestamptz,
  reversal_reason text CHECK (reversal_reason IS NULL OR length(btrim(reversal_reason)) BETWEEN 1 AND 240),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT investment_movement_source_same_household_fk
    FOREIGN KEY (household_id, source_account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT investment_movement_destination_same_household_fk
    FOREIGN KEY (household_id, destination_account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT investment_movement_kind_shape CHECK (
    (kind = 'contribution' AND amount_cents > 0
      AND investment_name IS NOT NULL AND length(btrim(investment_name)) BETWEEN 1 AND 160
      AND source_account_id IS NOT NULL AND destination_account_id IS NULL)
    OR (kind = 'withdrawal' AND amount_cents > 0
      AND investment_name IS NULL AND source_account_id IS NULL AND destination_account_id IS NOT NULL)
    OR (kind = 'valuation_adjustment' AND amount_cents <> 0
      AND investment_name IS NULL AND source_account_id IS NULL AND destination_account_id IS NULL)
  ),
  CONSTRAINT investment_movement_reversal_state CHECK (
    (status = 'completed' AND reversed_at IS NULL AND reversal_reason IS NULL)
    OR (status = 'reversed' AND reversed_at IS NOT NULL AND reversal_reason IS NOT NULL)
  )
);

CREATE INDEX investment_movements_household_date_idx
  ON investment_movements (household_id, movement_date, id);
CREATE INDEX investment_movements_household_created_idx
  ON investment_movements (household_id, created_at DESC, id DESC);
CREATE INDEX investment_movements_household_source_idx
  ON investment_movements (household_id, source_account_id, status)
  WHERE source_account_id IS NOT NULL;
CREATE INDEX investment_movements_household_destination_idx
  ON investment_movements (household_id, destination_account_id, status)
  WHERE destination_account_id IS NOT NULL;

CREATE FUNCTION public.guard_investment_opening()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  RAISE EXCEPTION 'Investment opening snapshots are immutable' USING ERRCODE = '23514';
END
$$;

CREATE FUNCTION public.guard_investment_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_date date;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Investment movements cannot be deleted' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'completed' OR NEW.reversed_at IS NOT NULL OR NEW.reversal_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Investment movements must start completed' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF OLD.status <> 'completed' OR NEW.status <> 'reversed' OR
      ROW(NEW.id, NEW.household_id, NEW.kind, NEW.amount_cents, NEW.movement_date,
          NEW.reason, NEW.investment_name, NEW.source_account_id, NEW.destination_account_id,
          NEW.created_at)
      IS DISTINCT FROM
      ROW(OLD.id, OLD.household_id, OLD.kind, OLD.amount_cents, OLD.movement_date,
          OLD.reason, OLD.investment_name, OLD.source_account_id, OLD.destination_account_id,
          OLD.created_at) THEN
      RAISE EXCEPTION 'Investment movements are immutable except for reversal' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT as_of_date INTO opening_date
  FROM public.investment_openings
  WHERE household_id = NEW.household_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investment opening snapshot is required' USING ERRCODE = '23503';
  END IF;
  IF NEW.movement_date <= opening_date THEN
    RAISE EXCEPTION 'Investment movements must follow the opening date' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.validate_investment_daily_balances()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_balance bigint;
  invalid_balance boolean;
BEGIN
  SELECT balance_cents INTO opening_balance
  FROM public.investment_openings
  WHERE household_id = NEW.household_id
  FOR UPDATE;

  WITH daily_changes AS (
    SELECT movement_date,
      sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END)::numeric AS delta
    FROM public.investment_movements
    WHERE household_id = NEW.household_id AND status = 'completed'
    GROUP BY movement_date
  ), daily_balances AS (
    SELECT opening_balance::numeric + sum(delta) OVER (ORDER BY movement_date) AS closing_balance
    FROM daily_changes
  )
  SELECT EXISTS (
    SELECT 1 FROM daily_balances
    WHERE closing_balance < 0 OR closing_balance > 9007199254740991
  ) INTO invalid_balance;

  IF invalid_balance THEN
    RAISE EXCEPTION 'Investment daily closing balance is negative or unsafe' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_investment_opening() OWNER TO app_migrator;
ALTER FUNCTION public.guard_investment_movement() OWNER TO app_migrator;
ALTER FUNCTION public.validate_investment_daily_balances() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_investment_opening() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_investment_movement() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_investment_daily_balances() FROM PUBLIC;

CREATE TRIGGER investment_openings_immutable
  BEFORE UPDATE OR DELETE ON investment_openings
  FOR EACH ROW EXECUTE FUNCTION public.guard_investment_opening();
CREATE TRIGGER investment_movements_guard
  BEFORE INSERT OR UPDATE OR DELETE ON investment_movements
  FOR EACH ROW EXECUTE FUNCTION public.guard_investment_movement();
CREATE CONSTRAINT TRIGGER investment_movements_validate_daily_balance
  AFTER INSERT OR UPDATE ON investment_movements
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.validate_investment_daily_balances();
CREATE TRIGGER investment_openings_audit
  AFTER INSERT OR UPDATE OR DELETE ON investment_openings
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER investment_movements_audit
  AFTER INSERT OR UPDATE OR DELETE ON investment_movements
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

ALTER TABLE investment_openings OWNER TO app_migrator;
ALTER TABLE investment_movements OWNER TO app_migrator;
GRANT SELECT, INSERT ON investment_openings TO app_authenticated;
GRANT SELECT, INSERT, UPDATE ON investment_movements TO app_authenticated;
REVOKE UPDATE, DELETE ON investment_openings FROM app_authenticated;
REVOKE DELETE ON investment_movements FROM app_authenticated;
ALTER TABLE investment_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_openings FORCE ROW LEVEL SECURITY;
ALTER TABLE investment_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_movements FORCE ROW LEVEL SECURITY;

CREATE POLICY investment_openings_select_member ON investment_openings
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY investment_openings_insert_member ON investment_openings
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY investment_movements_select_member ON investment_movements
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY investment_movements_insert_member ON investment_movements
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY investment_movements_update_member ON investment_movements
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));
