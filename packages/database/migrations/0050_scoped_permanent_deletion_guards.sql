CREATE OR REPLACE FUNCTION public.guard_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('app.installment_plan_permanent_delete', true) = 'on'
    AND OLD.source_type = 'transaction' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.fund_pix_permanent_delete', true) = 'on'
    AND OLD.source_type IN ('fund_pix_advance', 'fund_pix_repayment') THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.vault_permanent_delete', true) = 'on'
    AND OLD.source_type = 'vault_movement' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.investment_permanent_delete', true) = 'on'
    AND OLD.source_type = 'investment_movement' THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Account postings are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.protect_carried_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.installment_plan_permanent_delete', true) = 'on' THEN
    IF OLD.status = 'carried_over' THEN
      RAISE EXCEPTION 'Carried source transaction is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'carried_over' THEN
    RAISE EXCEPTION 'Carried source transaction is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.protect_carried_transaction() OWNER TO app_migrator;
