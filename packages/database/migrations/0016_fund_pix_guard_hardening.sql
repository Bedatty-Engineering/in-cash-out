CREATE OR REPLACE FUNCTION public.guard_fund_pix_advance_state()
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

CREATE OR REPLACE FUNCTION public.guard_fund_pix_repayment()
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

CREATE OR REPLACE FUNCTION public.sync_fund_pix_advance_status()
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
