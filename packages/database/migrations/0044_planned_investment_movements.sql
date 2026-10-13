ALTER TABLE public.investment_movements
  DROP CONSTRAINT investment_movement_kind_shape,
  DROP CONSTRAINT investment_movement_reversal_state,
  DROP CONSTRAINT investment_movements_status_check;

ALTER TABLE public.investment_movements
  ADD CONSTRAINT investment_movements_status_check CHECK (status IN ('planned', 'completed', 'reversed')),
  ADD CONSTRAINT investment_movement_kind_shape CHECK (
    (kind = 'contribution' AND amount_cents > 0
      AND investment_name IS NOT NULL AND length(btrim(investment_name)) BETWEEN 1 AND 160
      AND destination_account_id IS NULL
      AND (status = 'planned' OR source_account_id IS NOT NULL))
    OR (kind = 'withdrawal' AND amount_cents > 0
      AND investment_name IS NULL AND source_account_id IS NULL
      AND (status = 'planned' OR destination_account_id IS NOT NULL))
    OR (kind = 'valuation_adjustment' AND amount_cents <> 0
      AND investment_name IS NULL AND source_account_id IS NULL AND destination_account_id IS NULL)
  ),
  ADD CONSTRAINT investment_movement_reversal_state CHECK (
    (status IN ('planned', 'completed') AND reversed_at IS NULL AND reversal_reason IS NULL)
    OR (status = 'reversed' AND reversed_at IS NOT NULL AND reversal_reason IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION public.guard_investment_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_date date;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Investment movements cannot be deleted' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('planned', 'completed') OR NEW.reversed_at IS NOT NULL OR NEW.reversal_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Investment movements must start planned or completed' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NOT (
      (OLD.status = 'planned' AND NEW.status = 'completed'
        AND ROW(NEW.id, NEW.household_id, NEW.kind, NEW.amount_cents, NEW.movement_date,
          NEW.reason, NEW.investment_name, NEW.created_at)
          IS NOT DISTINCT FROM
          ROW(OLD.id, OLD.household_id, OLD.kind, OLD.amount_cents, OLD.movement_date,
          OLD.reason, OLD.investment_name, OLD.created_at))
      OR (OLD.status = 'completed' AND NEW.status = 'reversed'
        AND ROW(NEW.id, NEW.household_id, NEW.kind, NEW.amount_cents, NEW.movement_date,
          NEW.reason, NEW.investment_name, NEW.source_account_id, NEW.destination_account_id,
          NEW.created_at)
          IS NOT DISTINCT FROM
          ROW(OLD.id, OLD.household_id, OLD.kind, OLD.amount_cents, OLD.movement_date,
          OLD.reason, OLD.investment_name, OLD.source_account_id, OLD.destination_account_id,
          OLD.created_at))
    ) THEN
      RAISE EXCEPTION 'Investment movements are immutable except for completion or reversal' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT as_of_date INTO opening_date
  FROM public.investment_openings
  WHERE household_id = NEW.household_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investment opening snapshot is required' USING ERRCODE = '23503';
  END IF;
  IF NEW.movement_date <= opening_date THEN
    RAISE EXCEPTION 'Investment movements must follow the opening date' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.sync_investment_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  original public.account_postings%ROWTYPE;
  account_id uuid;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
BEGIN
  IF NEW.status = 'planned' OR NEW.kind = 'valuation_adjustment' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' OR (OLD.status = 'planned' AND NEW.status = 'completed') THEN
    account_id := CASE WHEN NEW.kind = 'contribution' THEN NEW.source_account_id ELSE NEW.destination_account_id END;
    PERFORM public.require_patrimonial_posting_account(NEW.household_id, account_id, NEW.movement_date);
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
    VALUES (NEW.household_id, account_id, 'investment_movement', NEW.id, 1,
      date_trunc('month', NEW.movement_date)::date, NEW.movement_date,
      CASE WHEN NEW.kind = 'contribution' THEN -NEW.amount_cents ELSE NEW.amount_cents END, actor_id);
  ELSIF OLD.status = 'completed' AND NEW.status = 'reversed' THEN
    SELECT * INTO original FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'investment_movement' AND source_id = NEW.id
      AND source_revision = 1;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (NEW.household_id, original.account_id, 'investment_movement', NEW.id, 2,
      original.competence, original.effective_date, -original.amount_cents, original.id, actor_id);
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_investment_movement() OWNER TO app_migrator;
ALTER FUNCTION public.sync_investment_account_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_investment_movement() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_investment_account_posting() FROM PUBLIC;
