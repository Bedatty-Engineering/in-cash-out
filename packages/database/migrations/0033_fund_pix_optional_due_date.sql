ALTER TABLE public.fund_pix_advances
  ALTER COLUMN due_date DROP NOT NULL;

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
    OR NEW.due_date IS DISTINCT FROM OLD.due_date OR NEW.source_account_id <> OLD.source_account_id THEN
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

ALTER FUNCTION public.guard_fund_pix_advance_state() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_fund_pix_advance_state() FROM PUBLIC;
