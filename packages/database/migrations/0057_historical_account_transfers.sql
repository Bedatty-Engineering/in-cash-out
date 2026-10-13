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
  source_posting public.account_postings%ROWTYPE;
  destination_posting public.account_postings%ROWTYPE;
  actor_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.id IS DISTINCT FROM NEW.id OR OLD.household_id IS DISTINCT FROM NEW.household_id
      OR OLD.kind IS DISTINCT FROM NEW.kind OR OLD.description IS DISTINCT FROM NEW.description
      OR OLD.amount_cents IS DISTINCT FROM NEW.amount_cents OR OLD.competence IS DISTINCT FROM NEW.competence THEN
      RAISE EXCEPTION 'Transfer financial identity cannot change' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'cancelled' THEN
      IF NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'Cancelled transfer cannot change' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'paid' AND (NEW.status NOT IN ('paid', 'cancelled')
      OR OLD.effective_date IS DISTINCT FROM NEW.effective_date
      OR OLD.source_account_id IS DISTINCT FROM NEW.source_account_id
      OR OLD.destination_account_id IS DISTINCT FROM NEW.destination_account_id) THEN
      RAISE EXCEPTION 'Paid transfer can only be reversed' USING ERRCODE = '23514';
    END IF;
    IF OLD.status <> 'paid' AND NEW.status = 'cancelled' AND NEW.reversal_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Unpaid transfer has no posting to reverse' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'paid' AND NEW.status = 'cancelled' AND length(btrim(coalesce(NEW.reversal_reason, ''))) = 0 THEN
      RAISE EXCEPTION 'Reversal reason required' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status <> 'paid' AND NOT (TG_OP = 'UPDATE' AND OLD.status = 'paid' AND NEW.status = 'cancelled') THEN
    RETURN NEW;
  END IF;
  IF NEW.source_account_id IS NULL OR NEW.destination_account_id IS NULL OR NEW.source_account_id = NEW.destination_account_id THEN
    RAISE EXCEPTION 'Paid transfer requires distinct paired accounts' USING ERRCODE = '23514';
  END IF;

  PERFORM 1 FROM public.accounts AS a
  WHERE a.household_id = NEW.household_id AND a.id = ANY(ARRAY[NEW.source_account_id, NEW.destination_account_id])
  ORDER BY a.id FOR UPDATE;
  SELECT a.balance_class, o.as_of_date INTO source_class, source_opening
  FROM public.accounts AS a JOIN public.account_opening_snapshots AS o ON o.household_id = a.household_id AND o.account_id = a.id
  WHERE a.household_id = NEW.household_id AND a.id = NEW.source_account_id AND a.deleted_at IS NULL AND a.active;
  IF NOT FOUND OR source_class <> 'asset' THEN
    RAISE EXCEPTION 'Transfer source must be a verified active asset' USING ERRCODE = '23514';
  END IF;
  SELECT a.balance_class, o.as_of_date INTO destination_class, destination_opening
  FROM public.accounts AS a JOIN public.account_opening_snapshots AS o ON o.household_id = a.household_id AND o.account_id = a.id
  WHERE a.household_id = NEW.household_id AND a.id = NEW.destination_account_id AND a.deleted_at IS NULL AND a.active;
  IF NOT FOUND OR destination_class <> (CASE WHEN NEW.kind = 'card_payment' THEN 'credit_card_liability' ELSE 'asset' END) THEN
    RAISE EXCEPTION 'Transfer destination has an incompatible or unverified class' USING ERRCODE = '23514';
  END IF;
  IF NEW.effective_date > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Paid transfer cannot have a future date' USING ERRCODE = '23514';
  END IF;

  actor_id := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  IF TG_OP = 'UPDATE' AND OLD.status = 'paid' AND NEW.status = 'cancelled' THEN
    SELECT * INTO source_posting FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'account_transfer' AND source_id = NEW.id
      AND source_leg = 'source' AND reversal_of IS NULL;
    SELECT * INTO destination_posting FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'account_transfer' AND source_id = NEW.id
      AND source_leg = 'destination' AND reversal_of IS NULL;
    IF source_posting.id IS NOT NULL THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, source_leg, competence, effective_date, amount_cents, reversal_of, actor_user_id)
      VALUES (NEW.household_id, source_posting.account_id, 'account_transfer', NEW.id, 2, 'source', source_posting.competence,
        source_posting.effective_date, -source_posting.amount_cents, source_posting.id, actor_id);
    END IF;
    IF destination_posting.id IS NOT NULL THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, source_leg, competence, effective_date, amount_cents, reversal_of, actor_user_id)
      VALUES (NEW.household_id, destination_posting.account_id, 'account_transfer', NEW.id, 2, 'destination', destination_posting.competence,
        destination_posting.effective_date, -destination_posting.amount_cents, destination_posting.id, actor_id);
    END IF;
  ELSIF TG_OP = 'INSERT' OR OLD.status <> 'paid' THEN
    -- Each snapshot is an end-of-day balance. Skip only the leg(s) already represented by a snapshot.
    IF NEW.effective_date > source_opening THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, source_leg, competence, effective_date, amount_cents, actor_user_id)
      VALUES (NEW.household_id, NEW.source_account_id, 'account_transfer', NEW.id, 1, 'source', NEW.competence,
        NEW.effective_date, -NEW.amount_cents, actor_id);
    END IF;
    IF NEW.effective_date > destination_opening THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, source_leg, competence, effective_date, amount_cents, actor_user_id)
      VALUES (NEW.household_id, NEW.destination_account_id, 'account_transfer', NEW.id, 1, 'destination', NEW.competence,
        NEW.effective_date, CASE WHEN NEW.kind = 'card_payment' THEN -NEW.amount_cents ELSE NEW.amount_cents END, actor_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.sync_account_transfer_postings() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.sync_account_transfer_postings() FROM PUBLIC;
