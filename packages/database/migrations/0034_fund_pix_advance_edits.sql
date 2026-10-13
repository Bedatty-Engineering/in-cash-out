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
  terms_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' OR NEW.cancelled_at IS NOT NULL OR NEW.cancellation_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Fund/Pix advances must start open' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id OR NEW.household_id <> OLD.household_id THEN
    RAISE EXCEPTION 'Fund/Pix advance identity is immutable' USING ERRCODE = '23514';
  END IF;
  terms_changed := ROW(NEW.description, NEW.counterparty_name, NEW.principal_cents,
    NEW.advance_date, NEW.due_date, NEW.source_account_id)
    IS DISTINCT FROM ROW(OLD.description, OLD.counterparty_name, OLD.principal_cents,
      OLD.advance_date, OLD.due_date, OLD.source_account_id);

  IF OLD.status = 'cancelled' THEN
    IF ROW(NEW.description, NEW.counterparty_name, NEW.principal_cents, NEW.advance_date,
      NEW.due_date, NEW.source_account_id, NEW.status, NEW.cancelled_at, NEW.cancellation_reason)
      IS DISTINCT FROM ROW(OLD.description, OLD.counterparty_name, OLD.principal_cents, OLD.advance_date,
      OLD.due_date, OLD.source_account_id, OLD.status, OLD.cancelled_at, OLD.cancellation_reason) THEN
      RAISE EXCEPTION 'Cancelled Fund/Pix advances are immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF terms_changed AND current_setting('app.fund_pix_terms_edit', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Fund/Pix advance terms can only change through the audited edit operation' USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled Fund/Pix advances cannot be reopened' USING ERRCODE = '23514';
  END IF;

  SELECT count(*), COALESCE(sum(amount_cents), 0)
    INTO effective_repayment_count, effective_paid_cents
  FROM public.fund_pix_repayments
  WHERE household_id = OLD.household_id AND advance_id = OLD.id AND status = 'paid';

  IF NEW.status = 'cancelled' THEN
    IF terms_changed OR effective_repayment_count > 0 THEN
      RAISE EXCEPTION 'Reverse received repayments before cancelling this loan advance' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF effective_paid_cents > NEW.principal_cents THEN
      RAISE EXCEPTION 'Loan principal cannot be lower than received repayments' USING ERRCODE = '23514';
    END IF;
    derived_status := CASE WHEN effective_paid_cents = NEW.principal_cents THEN 'repaid'
                           WHEN effective_paid_cents > 0 THEN 'partially_repaid'
                           ELSE 'open' END;
    IF NEW.status IS DISTINCT FROM derived_status THEN
      RAISE EXCEPTION 'Fund/Pix advance status must match effective repayments' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.sync_loan_advance_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  active_posting public.account_postings%ROWTYPE;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  next_revision integer;
  terms_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.require_patrimonial_posting_account(NEW.household_id, NEW.source_account_id, NEW.advance_date);
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
    VALUES (NEW.household_id, NEW.source_account_id, 'fund_pix_advance', NEW.id, 1,
      date_trunc('month', NEW.advance_date)::date, NEW.advance_date, -NEW.principal_cents, actor_id);
    RETURN NEW;
  END IF;

  terms_changed := ROW(NEW.principal_cents, NEW.advance_date, NEW.source_account_id)
    IS DISTINCT FROM ROW(OLD.principal_cents, OLD.advance_date, OLD.source_account_id);
  IF OLD.status <> 'cancelled' AND (NEW.status = 'cancelled' OR terms_changed) THEN
    SELECT * INTO active_posting
    FROM public.account_postings AS posting
    WHERE posting.household_id = NEW.household_id AND posting.source_type = 'fund_pix_advance'
      AND posting.source_id = NEW.id
      AND NOT EXISTS (SELECT 1 FROM public.account_postings reversal WHERE reversal.reversal_of = posting.id)
    ORDER BY posting.source_revision DESC LIMIT 1 FOR UPDATE;
    IF active_posting.id IS NULL THEN
      RAISE EXCEPTION 'Active account posting for loan advance was not found' USING ERRCODE = '23514';
    END IF;

    PERFORM account.id FROM public.accounts AS account
    WHERE account.household_id = NEW.household_id AND account.id IN (active_posting.account_id, NEW.source_account_id)
    ORDER BY account.id FOR UPDATE;
    IF terms_changed THEN
      PERFORM public.require_patrimonial_posting_account(NEW.household_id, NEW.source_account_id, NEW.advance_date);
    END IF;
    SELECT COALESCE(max(source_revision), 0) + 1 INTO next_revision
    FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'fund_pix_advance' AND source_id = NEW.id;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (NEW.household_id, active_posting.account_id, 'fund_pix_advance', NEW.id, next_revision,
      active_posting.competence, active_posting.effective_date, -active_posting.amount_cents, active_posting.id, actor_id);

    IF terms_changed AND NEW.status <> 'cancelled' THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
      VALUES (NEW.household_id, NEW.source_account_id, 'fund_pix_advance', NEW.id, next_revision + 1,
        date_trunc('month', NEW.advance_date)::date, NEW.advance_date, -NEW.principal_cents, actor_id);
    END IF;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_fund_pix_advance_state() OWNER TO app_migrator;
ALTER FUNCTION public.sync_loan_advance_account_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_fund_pix_advance_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_loan_advance_account_posting() FROM PUBLIC;
