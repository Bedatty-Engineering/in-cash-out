CREATE TABLE fund_pix_advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 160),
  counterparty_name text NOT NULL CHECK (length(btrim(counterparty_name)) BETWEEN 1 AND 120),
  principal_cents bigint NOT NULL CHECK (principal_cents BETWEEN 1 AND 9007199254740991),
  account_effect_cents bigint GENERATED ALWAYS AS (CASE WHEN status = 'cancelled' THEN 0 ELSE -principal_cents END) STORED,
  advance_date date NOT NULL,
  due_date date NOT NULL,
  source_account_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partially_repaid', 'repaid', 'cancelled')),
  cancelled_at timestamptz,
  cancellation_reason text CHECK (cancellation_reason IS NULL OR length(btrim(cancellation_reason)) BETWEEN 1 AND 240),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT fund_pix_advance_source_account_same_household_fk
    FOREIGN KEY (household_id, source_account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT fund_pix_advance_cancellation_state
    CHECK (
      (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL)
      OR (status <> 'cancelled' AND cancelled_at IS NULL AND cancellation_reason IS NULL)
    )
);

CREATE TABLE fund_pix_repayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  advance_id uuid NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  account_effect_cents bigint GENERATED ALWAYS AS (CASE WHEN status = 'paid' THEN amount_cents ELSE 0 END) STORED,
  destination_account_id uuid NOT NULL,
  paid_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'reversed')),
  reversed_at timestamptz,
  reversal_reason text CHECK (reversal_reason IS NULL OR length(btrim(reversal_reason)) BETWEEN 1 AND 240),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT fund_pix_repayment_advance_same_household_fk
    FOREIGN KEY (household_id, advance_id)
    REFERENCES fund_pix_advances (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT fund_pix_repayment_destination_account_same_household_fk
    FOREIGN KEY (household_id, destination_account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT fund_pix_repayment_reversal_state
    CHECK (
      (status = 'reversed' AND reversed_at IS NOT NULL AND reversal_reason IS NOT NULL)
      OR (status = 'paid' AND reversed_at IS NULL AND reversal_reason IS NULL)
    )
);

CREATE INDEX fund_pix_advances_household_due_idx
  ON fund_pix_advances (household_id, due_date, id);
CREATE INDEX fund_pix_advances_household_account_idx
  ON fund_pix_advances (household_id, source_account_id, status);
CREATE INDEX fund_pix_repayments_household_advance_idx
  ON fund_pix_repayments (household_id, advance_id, paid_at, id);
CREATE INDEX fund_pix_repayments_household_destination_idx
  ON fund_pix_repayments (household_id, destination_account_id, paid_at DESC);

CREATE FUNCTION public.guard_fund_pix_advance_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  effective_repayment_count bigint;
  effective_paid_cents bigint;
  derived_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' OR NEW.cancelled_at IS NOT NULL OR NEW.cancellation_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Fund/Pix advances must start open' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled Fund/Pix advances cannot be reopened' USING ERRCODE = '23514';
  END IF;

  IF NEW.id <> OLD.id OR NEW.household_id <> OLD.household_id
    OR NEW.description <> OLD.description OR NEW.counterparty_name <> OLD.counterparty_name
    OR NEW.principal_cents <> OLD.principal_cents OR NEW.advance_date <> OLD.advance_date
    OR NEW.due_date <> OLD.due_date OR NEW.source_account_id <> OLD.source_account_id THEN
    RAISE EXCEPTION 'Fund/Pix advance terms are immutable' USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    SELECT count(*), COALESCE(sum(amount_cents), 0)
      INTO effective_repayment_count, effective_paid_cents
    FROM public.fund_pix_repayments
    WHERE household_id = OLD.household_id AND advance_id = OLD.id AND status = 'paid';
    IF NEW.status = 'cancelled' THEN
      IF effective_repayment_count > 0 THEN
        RAISE EXCEPTION 'Fund/Pix advances with effective repayments cannot be cancelled' USING ERRCODE = '23514';
      END IF;
    ELSE
      derived_status := CASE WHEN effective_paid_cents = NEW.principal_cents THEN 'repaid'
                             WHEN effective_paid_cents > 0 THEN 'partially_repaid'
                             ELSE 'open' END;
      IF NEW.status <> derived_status THEN
        RAISE EXCEPTION 'Fund/Pix advance status must match effective repayments' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.guard_fund_pix_repayment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  target_principal bigint;
  target_advance_status text;
  existing_paid bigint;
  target_household_id uuid;
  target_advance_id uuid;
BEGIN
  IF TG_OP = 'INSERT' AND (NEW.status <> 'paid' OR NEW.reversed_at IS NOT NULL OR NEW.reversal_reason IS NOT NULL) THEN
    RAISE EXCEPTION 'Fund/Pix repayments must start paid' USING ERRCODE = '23514';
  END IF;

  target_household_id := NEW.household_id;
  target_advance_id := NEW.advance_id;

  SELECT principal_cents, status INTO target_principal, target_advance_status
  FROM public.fund_pix_advances
  WHERE household_id = target_household_id AND id = target_advance_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund/Pix advance does not exist' USING ERRCODE = '23503';
  END IF;
  IF target_advance_status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled Fund/Pix advances cannot receive repayments' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.household_id <> OLD.household_id OR NEW.advance_id <> OLD.advance_id THEN
      RAISE EXCEPTION 'Repayments cannot be moved between advances' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'reversed' AND NEW.status <> 'reversed' THEN
      RAISE EXCEPTION 'Reversed Fund/Pix repayments cannot be reinstated' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'reversed' OR NEW.amount_cents <> OLD.amount_cents
      OR NEW.destination_account_id <> OLD.destination_account_id OR NEW.paid_at <> OLD.paid_at THEN
      RAISE EXCEPTION 'Fund/Pix repayments are immutable except for reversal' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = OLD.status THEN
      RAISE EXCEPTION 'Fund/Pix repayment updates must reverse a paid receipt' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT COALESCE(sum(amount_cents), 0) INTO existing_paid
  FROM public.fund_pix_repayments
  WHERE household_id = target_household_id AND advance_id = target_advance_id AND status = 'paid'
    AND (TG_OP <> 'UPDATE' OR id <> OLD.id);

  IF NEW.status = 'paid' AND existing_paid + NEW.amount_cents > target_principal THEN
    RAISE EXCEPTION 'Fund/Pix repayment exceeds outstanding principal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.sync_fund_pix_advance_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  target_household_id uuid;
  target_advance_id uuid;
  target_principal bigint;
  paid_total bigint;
  next_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_household_id := OLD.household_id;
    target_advance_id := OLD.advance_id;
  ELSE
    target_household_id := NEW.household_id;
    target_advance_id := NEW.advance_id;
  END IF;

  SELECT principal_cents INTO target_principal
  FROM public.fund_pix_advances
  WHERE household_id = target_household_id AND id = target_advance_id;
  SELECT COALESCE(sum(amount_cents), 0) INTO paid_total
  FROM public.fund_pix_repayments
  WHERE household_id = target_household_id AND advance_id = target_advance_id AND status = 'paid';

  next_status := CASE WHEN paid_total = target_principal THEN 'repaid'
                      WHEN paid_total > 0 THEN 'partially_repaid'
                      ELSE 'open' END;
  UPDATE public.fund_pix_advances
  SET status = next_status, updated_at = clock_timestamp()
  WHERE household_id = target_household_id AND id = target_advance_id AND status <> 'cancelled';

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_fund_pix_advance_state() OWNER TO app_migrator;
ALTER FUNCTION public.guard_fund_pix_repayment() OWNER TO app_migrator;
ALTER FUNCTION public.sync_fund_pix_advance_status() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_fund_pix_advance_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_fund_pix_repayment() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_fund_pix_advance_status() FROM PUBLIC;

CREATE TRIGGER fund_pix_advances_guard_state
  BEFORE INSERT OR UPDATE ON fund_pix_advances
  FOR EACH ROW EXECUTE FUNCTION public.guard_fund_pix_advance_state();
CREATE TRIGGER fund_pix_repayments_guard_amount
  BEFORE INSERT OR UPDATE ON fund_pix_repayments
  FOR EACH ROW EXECUTE FUNCTION public.guard_fund_pix_repayment();
CREATE TRIGGER fund_pix_repayments_sync_advance_status
  AFTER INSERT OR UPDATE OR DELETE ON fund_pix_repayments
  FOR EACH ROW EXECUTE FUNCTION public.sync_fund_pix_advance_status();

ALTER TABLE fund_pix_advances OWNER TO app_migrator;
ALTER TABLE fund_pix_repayments OWNER TO app_migrator;
GRANT SELECT, INSERT, UPDATE ON fund_pix_advances, fund_pix_repayments TO app_authenticated;
REVOKE DELETE ON fund_pix_advances, fund_pix_repayments FROM app_authenticated;
ALTER TABLE fund_pix_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE fund_pix_advances FORCE ROW LEVEL SECURITY;
ALTER TABLE fund_pix_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE fund_pix_repayments FORCE ROW LEVEL SECURITY;

CREATE POLICY fund_pix_advances_select_member ON fund_pix_advances
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY fund_pix_advances_insert_member ON fund_pix_advances
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY fund_pix_advances_update_member ON fund_pix_advances
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY fund_pix_repayments_select_member ON fund_pix_repayments
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY fund_pix_repayments_insert_member ON fund_pix_repayments
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY fund_pix_repayments_update_member ON fund_pix_repayments
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

CREATE TRIGGER fund_pix_advances_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON fund_pix_advances
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER fund_pix_repayments_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON fund_pix_repayments
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
