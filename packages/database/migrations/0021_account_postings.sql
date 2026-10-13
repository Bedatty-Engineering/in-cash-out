CREATE TABLE account_postings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  account_id uuid NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('transaction', 'account_transfer', 'vault_movement', 'fund_pix_advance', 'fund_pix_repayment', 'investment_movement', 'account_adjustment')),
  source_id uuid NOT NULL,
  source_revision integer NOT NULL CHECK (source_revision > 0),
  source_leg text NOT NULL DEFAULT 'main' CHECK (length(btrim(source_leg)) > 0),
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),
  effective_date date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN -9007199254740991 AND 9007199254740991 AND amount_cents <> 0),
  reversal_of uuid,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  UNIQUE (household_id, source_type, source_id, source_revision, source_leg),
  UNIQUE (reversal_of),
  CONSTRAINT account_postings_account_same_household_fk
    FOREIGN KEY (household_id, account_id) REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT account_postings_reversal_same_household_fk
    FOREIGN KEY (household_id, reversal_of) REFERENCES account_postings (household_id, id) ON DELETE RESTRICT
);

CREATE INDEX account_postings_account_date_idx
  ON account_postings (household_id, account_id, effective_date, id);
CREATE INDEX account_postings_source_idx
  ON account_postings (household_id, source_type, source_id, source_revision DESC);

CREATE FUNCTION public.guard_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Account postings are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.sync_ordinary_transaction_posting()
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

  -- Serialize against opening confirmation before reading postings or the snapshot.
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

CREATE FUNCTION public.backfill_ordinary_account_postings(target_household_id uuid, target_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  target_class text;
  opening_date date;
BEGIN
  SELECT account.balance_class, opening.as_of_date INTO target_class, opening_date
  FROM public.accounts AS account
  JOIN public.account_opening_snapshots AS opening
    ON opening.household_id = account.household_id AND opening.account_id = account.id
  WHERE account.household_id = target_household_id AND account.id = target_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified account is required for posting reconstruction' USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.transactions AS transaction_row
    WHERE transaction_row.household_id = target_household_id
      AND transaction_row.account_id = target_account_id
      AND transaction_row.type IN ('income', 'expense')
      AND transaction_row.status = 'paid' AND transaction_row.deleted_at IS NULL
      AND (transaction_row.settled_at AT TIME ZONE 'America/Sao_Paulo')::date > opening_date
      AND (CASE WHEN transaction_row.type = 'expense' AND transaction_row.payment_method = 'credit_card'
        THEN 'credit_card_liability' ELSE 'asset' END) <> target_class
  ) THEN
    RAISE EXCEPTION 'Existing paid transaction conflicts with the account class' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.account_postings
    (household_id, account_id, source_type, source_id, source_revision, source_leg,
     competence, effective_date, amount_cents, actor_user_id)
  SELECT transaction_row.household_id, transaction_row.account_id, 'transaction',
    transaction_row.id, 1, 'main', transaction_row.accounting_period,
    (transaction_row.settled_at AT TIME ZONE 'America/Sao_Paulo')::date,
    CASE WHEN transaction_row.type = 'expense' AND target_class = 'asset'
      THEN -transaction_row.amount_cents ELSE transaction_row.amount_cents END,
    NULL
  FROM public.transactions AS transaction_row
  WHERE transaction_row.household_id = target_household_id
    AND transaction_row.account_id = target_account_id
    AND transaction_row.type IN ('income', 'expense')
    AND transaction_row.status = 'paid' AND transaction_row.deleted_at IS NULL
    AND (transaction_row.settled_at AT TIME ZONE 'America/Sao_Paulo')::date > opening_date
    AND NOT EXISTS (
      SELECT 1 FROM public.account_postings AS existing
      WHERE existing.household_id = transaction_row.household_id
        AND existing.source_type = 'transaction' AND existing.source_id = transaction_row.id
    )
  ON CONFLICT (household_id, source_type, source_id, source_revision, source_leg) DO NOTHING;
END
$$;

CREATE FUNCTION public.backfill_account_postings_on_opening()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM public.backfill_ordinary_account_postings(NEW.household_id, NEW.account_id);
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.sync_ordinary_transaction_posting() OWNER TO app_migrator;
ALTER FUNCTION public.backfill_ordinary_account_postings(uuid, uuid) OWNER TO app_migrator;
ALTER FUNCTION public.backfill_account_postings_on_opening() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_account_posting() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_ordinary_transaction_posting() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.backfill_ordinary_account_postings(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.backfill_account_postings_on_opening() FROM PUBLIC;

CREATE TRIGGER account_postings_immutable
  BEFORE UPDATE OR DELETE ON account_postings
  FOR EACH ROW EXECUTE FUNCTION public.guard_account_posting();
CREATE TRIGGER account_postings_audit
  AFTER INSERT ON account_postings
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER transactions_sync_ordinary_posting
  AFTER INSERT OR UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_ordinary_transaction_posting();
CREATE TRIGGER account_opening_snapshot_posting_backfill
  AFTER INSERT ON account_opening_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.backfill_account_postings_on_opening();

ALTER TABLE account_postings OWNER TO app_migrator;
GRANT SELECT ON account_postings TO app_authenticated;
REVOKE INSERT, UPDATE, DELETE ON account_postings FROM app_authenticated;
ALTER TABLE account_postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_postings FORCE ROW LEVEL SECURITY;
CREATE POLICY account_postings_select_member ON account_postings
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));

DO $$
DECLARE
  opening record;
BEGIN
  FOR opening IN SELECT household_id, account_id FROM public.account_opening_snapshots LOOP
    PERFORM public.backfill_ordinary_account_postings(opening.household_id, opening.account_id);
  END LOOP;
END
$$;
