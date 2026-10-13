CREATE FUNCTION public.guard_paid_settlement_date()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF NEW.status = 'paid' AND NEW.settled_at IS NOT NULL
    AND (NEW.settled_at AT TIME ZONE 'America/Sao_Paulo')::date
      > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Paid transaction settlement date cannot be in the future' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.sync_ordinary_transaction_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  prior_posting public.account_postings%ROWTYPE;
  account_class text;
  opening_date date;
  next_effective_date date;
  next_amount bigint;
  next_revision integer;
  expected_class text;
  actor_id uuid;
  prior_account_id uuid;
  current_account_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.household_id IS DISTINCT FROM NEW.household_id OR OLD.id IS DISTINCT FROM NEW.id THEN
      RAISE EXCEPTION 'Transaction identity and household cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'paid' AND OLD.deleted_at IS NULL AND OLD.type IN ('income', 'expense') THEN
      prior_account_id := OLD.account_id;
    END IF;
  END IF;
  IF NEW.status = 'paid' AND NEW.deleted_at IS NULL AND NEW.type IN ('income', 'expense') THEN
    current_account_id := NEW.account_id;
  END IF;

  -- Serialize account classification, opening confirmation, and transaction updates.
  PERFORM 1 FROM public.accounts AS account
  WHERE account.household_id = NEW.household_id
    AND account.id = ANY(ARRAY[prior_account_id, current_account_id])
  ORDER BY account.id FOR UPDATE;

  SELECT posting.* INTO prior_posting
  FROM public.account_postings AS posting
  WHERE posting.household_id = NEW.household_id
    AND posting.source_type = 'transaction'
    AND posting.source_id = NEW.id
    AND posting.reversal_of IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.account_postings AS reversal WHERE reversal.reversal_of = posting.id
    )
  ORDER BY posting.source_revision DESC
  LIMIT 1;

  actor_id := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;

  -- Allow only an administrator to correct the linked account or payment method of an
  -- unposted legacy paid row before its source account has an opening snapshot.
  IF TG_OP = 'UPDATE'
    AND OLD.status = 'paid' AND OLD.deleted_at IS NULL AND OLD.type IN ('income', 'expense')
    AND prior_posting.id IS NULL
    AND (OLD.account_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.account_opening_snapshots AS opening
      WHERE opening.household_id = OLD.household_id AND opening.account_id = OLD.account_id
    ))
    AND (NEW.account_id IS DISTINCT FROM OLD.account_id OR NEW.payment_method IS DISTINCT FROM OLD.payment_method) THEN
    IF (NEW.type, NEW.amount_cents, NEW.accounting_period, NEW.due_date, NEW.settled_at,
        NEW.status, NEW.responsible_party, NEW.category_id, NEW.description, NEW.note, NEW.deleted_at)
      IS DISTINCT FROM
       (OLD.type, OLD.amount_cents, OLD.accounting_period, OLD.due_date, OLD.settled_at,
        OLD.status, OLD.responsible_party, OLD.category_id, OLD.description, OLD.note, OLD.deleted_at) THEN
      RAISE EXCEPTION 'Legacy reconciliation may only change the account or payment method' USING ERRCODE = '23514';
    END IF;
    IF NOT public.is_household_administrator(NEW.household_id) THEN
      RAISE EXCEPTION 'Administrator role required for legacy reconciliation' USING ERRCODE = '42501';
    END IF;
    IF NEW.account_id IS NULL THEN
      RAISE EXCEPTION 'Legacy reconciliation requires an account' USING ERRCODE = '23514';
    END IF;

    expected_class := CASE WHEN NEW.type = 'expense' AND NEW.payment_method = 'credit_card'
      THEN 'credit_card_liability' ELSE 'asset' END;
    SELECT account.balance_class INTO account_class
    FROM public.accounts AS account
    WHERE account.household_id = NEW.household_id AND account.id = NEW.account_id
      AND account.deleted_at IS NULL;
    IF NOT FOUND OR account_class IS NULL OR account_class IS DISTINCT FROM expected_class THEN
      RAISE EXCEPTION 'Legacy reconciliation requires an active account with a matching class' USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.account_opening_snapshots AS opening
      WHERE opening.household_id = NEW.household_id AND opening.account_id = NEW.account_id
    ) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.status = 'paid' AND NEW.deleted_at IS NULL AND NEW.type IN ('income', 'expense') THEN
    IF NEW.account_id IS NULL OR NEW.settled_at IS NULL THEN
      RAISE EXCEPTION 'Paid ordinary transactions require an account and settlement date' USING ERRCODE = '23514';
    END IF;
    next_effective_date := (NEW.settled_at AT TIME ZONE 'America/Sao_Paulo')::date;
    expected_class := CASE WHEN NEW.type = 'expense' AND NEW.payment_method = 'credit_card'
      THEN 'credit_card_liability' ELSE 'asset' END;
    next_amount := CASE WHEN NEW.type = 'expense' AND expected_class = 'asset'
      THEN -NEW.amount_cents ELSE NEW.amount_cents END;

    SELECT account.balance_class, opening.as_of_date
      INTO account_class, opening_date
    FROM public.accounts AS account
    LEFT JOIN public.account_opening_snapshots AS opening
      ON opening.household_id = account.household_id AND opening.account_id = account.id
    WHERE account.household_id = NEW.household_id AND account.id = NEW.account_id
      AND account.deleted_at IS NULL;
    IF NOT FOUND OR account_class IS DISTINCT FROM expected_class OR opening_date IS NULL THEN
      RAISE EXCEPTION 'Paid transaction requires a verified account of the matching class' USING ERRCODE = '23514';
    END IF;
    IF next_effective_date <= opening_date THEN
      RAISE EXCEPTION 'Account movement must follow the opening snapshot date' USING ERRCODE = '23514';
    END IF;

    IF prior_posting.id IS NOT NULL
      AND prior_posting.account_id = NEW.account_id
      AND prior_posting.competence = NEW.accounting_period
      AND prior_posting.effective_date = next_effective_date
      AND prior_posting.amount_cents = next_amount THEN
      RETURN NEW;
    END IF;
  ELSIF prior_posting.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(max(source_revision), 0) + 1 INTO next_revision
  FROM public.account_postings
  WHERE household_id = NEW.household_id AND source_type = 'transaction' AND source_id = NEW.id;

  IF prior_posting.id IS NOT NULL THEN
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, source_leg,
       competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES
      (prior_posting.household_id, prior_posting.account_id, 'transaction', NEW.id, next_revision,
       'main', prior_posting.competence, prior_posting.effective_date,
       -prior_posting.amount_cents, prior_posting.id, actor_id);
    next_revision := next_revision + 1;
  END IF;

  IF NEW.status = 'paid' AND NEW.deleted_at IS NULL AND NEW.type IN ('income', 'expense') THEN
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, source_leg,
       competence, effective_date, amount_cents, actor_user_id)
    VALUES
      (NEW.household_id, NEW.account_id, 'transaction', NEW.id, next_revision,
       'main', NEW.accounting_period, next_effective_date, next_amount, actor_id);
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_paid_settlement_date() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_paid_settlement_date() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_ordinary_transaction_posting() FROM PUBLIC;

CREATE TRIGGER transactions_paid_settlement_date_guard
  BEFORE INSERT OR UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_paid_settlement_date();
