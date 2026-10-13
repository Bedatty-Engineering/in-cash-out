CREATE OR REPLACE FUNCTION public.sync_vault_account_posting()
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
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('completed', 'reversed') AND
    ROW(OLD.id, OLD.household_id, OLD.direction, OLD.amount_cents, OLD.movement_date, OLD.account_id)
    IS DISTINCT FROM ROW(NEW.id, NEW.household_id, NEW.direction, NEW.amount_cents, NEW.movement_date, NEW.account_id) THEN
    RAISE EXCEPTION 'Completed Vault financial terms are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'reversed' AND NEW.status <> 'reversed' THEN
    RAISE EXCEPTION 'Reversed Vault movement cannot be reinstated' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND NEW.status NOT IN ('completed', 'reversed') THEN
    RAISE EXCEPTION 'Completed Vault movement can only be reversed' USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status <> 'completed') THEN
    PERFORM 1 FROM public.accounts AS account
    WHERE account.household_id = NEW.household_id AND account.id = NEW.account_id
      AND account.deleted_at IS NULL AND account.active AND account.balance_class = 'asset'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Vault movement requires an active asset account' USING ERRCODE = '23514';
    END IF;
    SELECT as_of_date INTO opening_date
    FROM public.account_opening_snapshots
    WHERE household_id = NEW.household_id AND account_id = NEW.account_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Vault movement requires a confirmed account opening snapshot' USING ERRCODE = '23514';
    END IF;
    -- Historical reserve movements remain in the reserve ledger, but the opening
    -- snapshot already contains their cash effect, so do not apply it a second time.
    IF NEW.movement_date > opening_date THEN
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
      VALUES (NEW.household_id, NEW.account_id, 'vault_movement', NEW.id, 1,
        date_trunc('month', NEW.movement_date)::date, NEW.movement_date,
        CASE WHEN NEW.direction = 'contribution' THEN -NEW.amount_cents ELSE NEW.amount_cents END, actor_id);
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND NEW.status = 'reversed' THEN
    SELECT posting.* INTO active_posting
    FROM public.account_postings AS posting
    WHERE posting.household_id = NEW.household_id AND posting.source_type = 'vault_movement' AND posting.source_id = NEW.id
      AND NOT EXISTS (SELECT 1 FROM public.account_postings reversal WHERE reversal.reversal_of = posting.id)
    ORDER BY posting.source_revision DESC LIMIT 1 FOR UPDATE;
    IF active_posting.id IS NOT NULL THEN
      SELECT COALESCE(max(source_revision), 0) + 1 INTO next_revision
      FROM public.account_postings
      WHERE household_id = NEW.household_id AND source_type = 'vault_movement' AND source_id = NEW.id;
      INSERT INTO public.account_postings
        (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
      VALUES (NEW.household_id, active_posting.account_id, 'vault_movement', NEW.id, next_revision,
        active_posting.competence, active_posting.effective_date, -active_posting.amount_cents, active_posting.id, actor_id);
    END IF;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.sync_vault_account_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.sync_vault_account_posting() FROM PUBLIC;
