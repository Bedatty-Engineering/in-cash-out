ALTER TABLE accounts
  ADD COLUMN balance_class text CHECK (balance_class IN ('asset', 'credit_card_liability'));

CREATE TABLE account_opening_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  account_id uuid NOT NULL UNIQUE,
  balance_cents bigint NOT NULL CHECK (balance_cents BETWEEN -9007199254740991 AND 9007199254740991),
  as_of_date date NOT NULL,
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT account_opening_account_same_household_fk
    FOREIGN KEY (household_id, account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT
);

CREATE FUNCTION public.guard_account_opening_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  account_class text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Account opening snapshots are immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.as_of_date > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Account opening date cannot be in the future' USING ERRCODE = '23514';
  END IF;
  -- Serialize confirmation with class updates by locking the parent account first.
  SELECT balance_class INTO account_class
  FROM public.accounts
  WHERE household_id = NEW.household_id AND id = NEW.account_id AND deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND OR account_class IS NULL THEN
    RAISE EXCEPTION 'Account classification is required before opening confirmation' USING ERRCODE = '23514';
  END IF;
  IF account_class = 'credit_card_liability' AND NEW.balance_cents < 0 THEN
    RAISE EXCEPTION 'Credit card liability opening cannot be negative' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.guard_confirmed_account_class()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF NEW.balance_class IS DISTINCT FROM OLD.balance_class
    AND EXISTS (SELECT 1 FROM public.account_opening_snapshots WHERE account_id = OLD.id) THEN
    RAISE EXCEPTION 'Confirmed account class cannot be changed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_account_opening_snapshot() OWNER TO app_migrator;
ALTER FUNCTION public.guard_confirmed_account_class() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_account_opening_snapshot() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_confirmed_account_class() FROM PUBLIC;

CREATE TRIGGER account_opening_snapshot_guard
  BEFORE INSERT OR UPDATE OR DELETE ON account_opening_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.guard_account_opening_snapshot();
CREATE TRIGGER confirmed_account_class_guard
  BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION public.guard_confirmed_account_class();
CREATE TRIGGER account_opening_snapshot_audit
  AFTER INSERT ON account_opening_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

ALTER TABLE account_opening_snapshots OWNER TO app_migrator;
GRANT SELECT, INSERT ON account_opening_snapshots TO app_authenticated;
REVOKE UPDATE, DELETE ON account_opening_snapshots FROM app_authenticated;
ALTER TABLE account_opening_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_opening_snapshots FORCE ROW LEVEL SECURITY;

CREATE POLICY account_openings_select_member ON account_opening_snapshots
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY account_openings_insert_administrator ON account_opening_snapshots
  FOR INSERT TO app_authenticated
  WITH CHECK (
    public.is_household_administrator(household_id)
    AND actor_user_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );
