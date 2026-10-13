CREATE FUNCTION public.revise_account_transfer_postings(
  target_household_id uuid,
  target_transfer_id uuid,
  target_kind text,
  target_amount_cents bigint,
  target_competence date,
  target_effective_date date,
  target_source_account_id uuid,
  target_destination_account_id uuid,
  target_source_opening date,
  target_destination_opening date,
  actor_id uuid,
  reverse_existing boolean,
  apply_current boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  posting public.account_postings%ROWTYPE;
  next_revision integer;
  reversed_any boolean := false;
BEGIN
  SELECT COALESCE(max(source_revision), 0) + 1 INTO next_revision
  FROM public.account_postings
  WHERE household_id = target_household_id AND source_type = 'account_transfer' AND source_id = target_transfer_id;

  IF reverse_existing THEN
    FOR posting IN
      SELECT current_posting.*
      FROM public.account_postings AS current_posting
      WHERE current_posting.household_id = target_household_id
        AND current_posting.source_type = 'account_transfer'
        AND current_posting.source_id = target_transfer_id
        AND current_posting.reversal_of IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.account_postings AS reversal WHERE reversal.reversal_of = current_posting.id
        )
      ORDER BY current_posting.source_leg
      FOR UPDATE
    LOOP
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, source_leg,
         competence, effective_date, amount_cents, reversal_of, actor_user_id)
      VALUES
        (target_household_id, posting.account_id, 'account_transfer', target_transfer_id, next_revision,
         posting.source_leg, posting.competence, posting.effective_date, -posting.amount_cents, posting.id, actor_id);
      reversed_any := true;
    END LOOP;
    IF reversed_any THEN next_revision := next_revision + 1; END IF;
  END IF;

  IF NOT apply_current THEN RETURN; END IF;
  IF target_effective_date > target_source_opening THEN
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, source_leg,
       competence, effective_date, amount_cents, actor_user_id)
    VALUES
      (target_household_id, target_source_account_id, 'account_transfer', target_transfer_id, next_revision, 'source',
       target_competence, target_effective_date, -target_amount_cents, actor_id);
  END IF;
  IF target_effective_date > target_destination_opening THEN
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, source_leg,
       competence, effective_date, amount_cents, actor_user_id)
    VALUES
      (target_household_id, target_destination_account_id, 'account_transfer', target_transfer_id, next_revision, 'destination',
       target_competence, target_effective_date,
       CASE WHEN target_kind = 'card_payment' THEN -target_amount_cents ELSE target_amount_cents END, actor_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_account_transfer_postings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  source_class text;
  destination_class text;
  source_opening date;
  destination_opening date;
  actor_id uuid;
  financial_terms_changed boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.id IS DISTINCT FROM NEW.id OR OLD.household_id IS DISTINCT FROM NEW.household_id THEN
      RAISE EXCEPTION 'Transfer identity and household cannot change' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'cancelled' THEN
      IF NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'Cancelled transfer cannot change' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'paid' AND NEW.status NOT IN ('paid', 'cancelled') THEN
      RAISE EXCEPTION 'Paid transfer can only be edited or reversed' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'paid' AND NEW.status = 'cancelled' AND
      ROW(NEW.kind, NEW.description, NEW.amount_cents, NEW.competence, NEW.effective_date,
          NEW.source_account_id, NEW.destination_account_id)
      IS DISTINCT FROM
      ROW(OLD.kind, OLD.description, OLD.amount_cents, OLD.competence, OLD.effective_date,
          OLD.source_account_id, OLD.destination_account_id) THEN
      RAISE EXCEPTION 'A paid transfer cannot be edited and reversed in the same operation' USING ERRCODE = '23514';
    END IF;
    IF OLD.status <> 'paid' AND NEW.status = 'cancelled' AND NEW.reversal_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Unpaid transfer has no posting to reverse' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'paid' AND NEW.status = 'cancelled' AND length(btrim(coalesce(NEW.reversal_reason, ''))) = 0 THEN
      RAISE EXCEPTION 'Reversal reason required' USING ERRCODE = '23514';
    END IF;
    financial_terms_changed := ROW(NEW.kind, NEW.amount_cents, NEW.competence, NEW.effective_date,
      NEW.source_account_id, NEW.destination_account_id)
      IS DISTINCT FROM ROW(OLD.kind, OLD.amount_cents, OLD.competence, OLD.effective_date,
      OLD.source_account_id, OLD.destination_account_id);
  END IF;

  IF NEW.status <> 'paid' AND NOT (TG_OP = 'UPDATE' AND OLD.status = 'paid' AND NEW.status = 'cancelled') THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'paid' AND (NEW.source_account_id IS NULL OR NEW.destination_account_id IS NULL
      OR NEW.source_account_id = NEW.destination_account_id) THEN
    RAISE EXCEPTION 'Paid transfer requires distinct paired accounts' USING ERRCODE = '23514';
  END IF;

  PERFORM 1 FROM public.accounts AS account
  WHERE account.household_id = NEW.household_id
    AND account.id = ANY(ARRAY[NEW.source_account_id, NEW.destination_account_id, OLD.source_account_id, OLD.destination_account_id])
  ORDER BY account.id FOR UPDATE;

  actor_id := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  IF TG_OP = 'UPDATE' AND OLD.status = 'paid' AND NEW.status = 'cancelled' THEN
    PERFORM public.revise_account_transfer_postings(NEW.household_id, NEW.id, NEW.kind, NEW.amount_cents,
      NEW.competence, NEW.effective_date, NEW.source_account_id, NEW.destination_account_id,
      NULL, NULL, actor_id, true, false);
    RETURN NEW;
  END IF;

  SELECT account.balance_class, opening.as_of_date INTO source_class, source_opening
  FROM public.accounts AS account
  JOIN public.account_opening_snapshots AS opening
    ON opening.household_id = account.household_id AND opening.account_id = account.id
  WHERE account.household_id = NEW.household_id AND account.id = NEW.source_account_id
    AND account.deleted_at IS NULL AND account.active;
  IF NOT FOUND OR source_class <> 'asset' THEN
    RAISE EXCEPTION 'Transfer source must be a verified active asset' USING ERRCODE = '23514';
  END IF;
  SELECT account.balance_class, opening.as_of_date INTO destination_class, destination_opening
  FROM public.accounts AS account
  JOIN public.account_opening_snapshots AS opening
    ON opening.household_id = account.household_id AND opening.account_id = account.id
  WHERE account.household_id = NEW.household_id AND account.id = NEW.destination_account_id
    AND account.deleted_at IS NULL AND account.active;
  IF NOT FOUND OR destination_class <> (CASE WHEN NEW.kind = 'card_payment' THEN 'credit_card_liability' ELSE 'asset' END) THEN
    RAISE EXCEPTION 'Transfer destination has an incompatible or unverified class' USING ERRCODE = '23514';
  END IF;
  IF NEW.effective_date > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Paid transfer cannot have a future date' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' OR OLD.status <> 'paid' OR financial_terms_changed THEN
    PERFORM public.revise_account_transfer_postings(NEW.household_id, NEW.id, NEW.kind, NEW.amount_cents,
      NEW.competence, NEW.effective_date, NEW.source_account_id, NEW.destination_account_id,
      source_opening, destination_opening, actor_id, TG_OP = 'UPDATE' AND OLD.status = 'paid', true);
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.revise_account_transfer_postings(uuid, uuid, text, bigint, date, date, uuid, uuid, date, date, uuid, boolean, boolean) OWNER TO app_migrator;
ALTER FUNCTION public.sync_account_transfer_postings() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.revise_account_transfer_postings(uuid, uuid, text, bigint, date, date, uuid, uuid, date, date, uuid, boolean, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_account_transfer_postings() FROM PUBLIC;
