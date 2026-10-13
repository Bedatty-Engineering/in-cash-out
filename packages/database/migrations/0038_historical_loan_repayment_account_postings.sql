CREATE OR REPLACE FUNCTION public.sync_loan_repayment_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  active_posting public.account_postings%ROWTYPE;
  opening_date date;
  effective_date date := (NEW.paid_at AT TIME ZONE 'America/Sao_Paulo')::date;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  next_revision integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM 1 FROM public.accounts AS account
    WHERE account.household_id = NEW.household_id AND account.id = NEW.destination_account_id
      AND account.deleted_at IS NULL AND account.active AND account.balance_class = 'asset'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Loan repayment requires an active asset account' USING ERRCODE = '23514';
    END IF;
    SELECT as_of_date INTO opening_date
    FROM public.account_opening_snapshots
    WHERE household_id = NEW.household_id AND account_id = NEW.destination_account_id;
    -- Payments on or before the confirmed end-of-day snapshot are already included in it.
    -- Keep their receivable history, but do not count the cash movement twice.
    IF NOT FOUND OR effective_date > opening_date THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
      VALUES (NEW.household_id, NEW.destination_account_id, 'fund_pix_repayment', NEW.id, 1,
        date_trunc('month', effective_date)::date, effective_date, NEW.amount_cents, actor_id);
    END IF;
    RETURN NEW;
  ELSIF OLD.status = 'paid' AND NEW.status = 'reversed' THEN
    SELECT * INTO active_posting
    FROM public.account_postings AS posting
    WHERE posting.household_id = NEW.household_id AND posting.source_type = 'fund_pix_repayment'
      AND posting.source_id = NEW.id
      AND NOT EXISTS (SELECT 1 FROM public.account_postings reversal WHERE reversal.reversal_of = posting.id)
    ORDER BY posting.source_revision DESC LIMIT 1 FOR UPDATE;
    IF active_posting.id IS NOT NULL THEN
      SELECT COALESCE(max(source_revision), 0) + 1 INTO next_revision
      FROM public.account_postings
      WHERE household_id = NEW.household_id AND source_type = 'fund_pix_repayment' AND source_id = NEW.id;
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
      VALUES (NEW.household_id, active_posting.account_id, 'fund_pix_repayment', NEW.id, next_revision,
        active_posting.competence, active_posting.effective_date, -active_posting.amount_cents, active_posting.id, actor_id);
    END IF;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.sync_loan_repayment_account_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.sync_loan_repayment_account_posting() FROM PUBLIC;
