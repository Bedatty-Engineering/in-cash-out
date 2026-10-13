CREATE OR REPLACE FUNCTION public.sync_loan_advance_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  active_posting public.account_postings%ROWTYPE;
  opening_date date;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  next_revision integer;
  terms_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM 1 FROM public.accounts AS account
    WHERE account.household_id = NEW.household_id AND account.id = NEW.source_account_id
      AND account.deleted_at IS NULL AND account.active AND account.balance_class = 'asset'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Loan advance requires an active asset account' USING ERRCODE = '23514';
    END IF;
    SELECT as_of_date INTO opening_date
    FROM public.account_opening_snapshots
    WHERE household_id = NEW.household_id AND account_id = NEW.source_account_id;
    -- A snapshot already contains earlier activity: keep the loan record and receivable,
    -- but do not replay that historical cash movement into the account ledger.
    IF FOUND AND NEW.advance_date > opening_date THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
      VALUES (NEW.household_id, NEW.source_account_id, 'fund_pix_advance', NEW.id, 1,
        date_trunc('month', NEW.advance_date)::date, NEW.advance_date, -NEW.principal_cents, actor_id);
    END IF;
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

    SELECT COALESCE(max(source_revision), 0) + 1 INTO next_revision
    FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'fund_pix_advance' AND source_id = NEW.id;

    IF active_posting.id IS NOT NULL THEN
      PERFORM account.id FROM public.accounts AS account
      WHERE account.household_id = NEW.household_id AND account.id IN (active_posting.account_id, NEW.source_account_id)
      ORDER BY account.id FOR UPDATE;
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
      VALUES (NEW.household_id, active_posting.account_id, 'fund_pix_advance', NEW.id, next_revision,
        active_posting.competence, active_posting.effective_date, -active_posting.amount_cents, active_posting.id, actor_id);
      next_revision := next_revision + 1;
    END IF;

    IF terms_changed AND NEW.status <> 'cancelled' THEN
      PERFORM 1 FROM public.accounts AS account
      WHERE account.household_id = NEW.household_id AND account.id = NEW.source_account_id
        AND account.deleted_at IS NULL AND account.active AND account.balance_class = 'asset'
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan advance requires an active asset account' USING ERRCODE = '23514';
      END IF;
      SELECT as_of_date INTO opening_date
      FROM public.account_opening_snapshots
      WHERE household_id = NEW.household_id AND account_id = NEW.source_account_id;
      IF FOUND AND NEW.advance_date > opening_date THEN
        INSERT INTO public.account_postings
          (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
        VALUES (NEW.household_id, NEW.source_account_id, 'fund_pix_advance', NEW.id, next_revision,
          date_trunc('month', NEW.advance_date)::date, NEW.advance_date, -NEW.principal_cents, actor_id);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.sync_loan_advance_account_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.sync_loan_advance_account_posting() FROM PUBLIC;
