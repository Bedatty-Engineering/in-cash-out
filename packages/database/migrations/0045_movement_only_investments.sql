ALTER TABLE public.investment_movements
  ADD COLUMN institution_name text;

ALTER TABLE public.investment_movements
  ADD CONSTRAINT investment_movement_institution_name_check
  CHECK (institution_name IS NULL OR length(btrim(institution_name)) BETWEEN 1 AND 160);

ALTER TABLE public.investment_movements DROP CONSTRAINT investment_movement_kind_shape;
ALTER TABLE public.investment_movements ADD CONSTRAINT investment_movement_kind_shape CHECK (
  (kind = 'contribution' AND amount_cents > 0
    AND investment_name IS NOT NULL AND length(btrim(investment_name)) BETWEEN 1 AND 160
    AND destination_account_id IS NULL AND (status = 'planned' OR source_account_id IS NOT NULL))
  OR (kind = 'withdrawal' AND amount_cents > 0
    AND (investment_name IS NULL OR length(btrim(investment_name)) BETWEEN 1 AND 160)
    AND source_account_id IS NULL AND (status = 'planned' OR destination_account_id IS NOT NULL))
  OR (kind = 'valuation_adjustment' AND amount_cents <> 0
    AND investment_name IS NULL AND source_account_id IS NULL AND destination_account_id IS NULL)
);

CREATE OR REPLACE FUNCTION public.guard_investment_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('investment-balance:' || COALESCE(NEW.household_id, OLD.household_id)::text, 0));
  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.investment_permanent_delete', true) = 'on' THEN RETURN OLD; END IF;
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
          NEW.reason, NEW.investment_name, NEW.institution_name, NEW.created_at)
          IS NOT DISTINCT FROM
          ROW(OLD.id, OLD.household_id, OLD.kind, OLD.amount_cents, OLD.movement_date,
          OLD.reason, OLD.investment_name, OLD.institution_name, OLD.created_at))
      OR (OLD.status = 'completed' AND NEW.status = 'reversed'
        AND ROW(NEW.id, NEW.household_id, NEW.kind, NEW.amount_cents, NEW.movement_date,
          NEW.reason, NEW.investment_name, NEW.institution_name, NEW.source_account_id,
          NEW.destination_account_id, NEW.created_at)
          IS NOT DISTINCT FROM
          ROW(OLD.id, OLD.household_id, OLD.kind, OLD.amount_cents, OLD.movement_date,
          OLD.reason, OLD.investment_name, OLD.institution_name, OLD.source_account_id,
          OLD.destination_account_id, OLD.created_at))
    ) THEN
      RAISE EXCEPTION 'Investment movements are immutable except for completion or reversal' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.validate_investment_daily_balances()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  invalid_balance boolean;
BEGIN
  WITH prior AS (
    SELECT COALESCE(sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END), 0)::numeric AS delta
    FROM public.investment_movements
    WHERE household_id = NEW.household_id AND status = 'completed' AND movement_date < NEW.movement_date
  ), daily_changes AS (
    SELECT movement_date,
      sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END)::numeric AS delta
    FROM public.investment_movements
    WHERE household_id = NEW.household_id AND status = 'completed' AND movement_date >= NEW.movement_date
    GROUP BY movement_date
  ), daily_balances AS (
    SELECT prior.delta + sum(daily_changes.delta) OVER (ORDER BY daily_changes.movement_date) AS closing_balance
    FROM daily_changes CROSS JOIN prior
  )
  SELECT EXISTS (SELECT 1 FROM daily_balances
    WHERE closing_balance < 0 OR closing_balance > 9007199254740991) INTO invalid_balance;
  IF invalid_balance THEN
    RAISE EXCEPTION 'Investment daily closing balance is negative or unsafe' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.guard_investment_movement() OWNER TO app_migrator;
ALTER FUNCTION public.validate_investment_daily_balances() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_investment_movement() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_investment_daily_balances() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.permanently_delete_investment_movement(target_household_id uuid, target_movement_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  movement public.investment_movements%ROWTYPE;
  active_posting public.account_postings%ROWTYPE;
  affected_competence date;
  max_revision integer;
  invalid_balance boolean;
BEGIN
  IF actor_id IS NULL OR NOT public.is_active_household_member(target_household_id) THEN
    RAISE EXCEPTION 'Active household membership is required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO movement FROM public.investment_movements
    WHERE household_id = target_household_id AND id = target_movement_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF movement.status = 'completed' THEN
    WITH daily_changes AS (
      SELECT movement_date,
        sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END)::numeric AS delta
      FROM public.investment_movements
      WHERE household_id = target_household_id AND status = 'completed' AND id <> target_movement_id
      GROUP BY movement_date
    ), daily_balances AS (
      SELECT sum(delta) OVER (ORDER BY daily_changes.movement_date) AS closing_balance
      FROM daily_changes
    )
    SELECT EXISTS (SELECT 1 FROM daily_balances WHERE closing_balance < 0 OR closing_balance > 9007199254740991)
      INTO invalid_balance;
    IF invalid_balance THEN
      RAISE EXCEPTION 'Removing this movement would make an investment daily closing balance invalid' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT posting.* INTO active_posting FROM public.account_postings posting
  WHERE posting.household_id = target_household_id AND posting.source_type = 'investment_movement'
    AND posting.source_id = target_movement_id AND posting.reversal_of IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.account_postings reversal WHERE reversal.reversal_of = posting.id)
  ORDER BY posting.source_revision DESC LIMIT 1;

  IF active_posting.id IS NOT NULL THEN
    affected_competence := active_posting.competence;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'monthly-close:' || target_household_id::text || ':' || to_char(affected_competence, 'YYYY-MM'), 0));
    IF EXISTS (SELECT 1 FROM public.monthly_close_revisions close_revision
      WHERE close_revision.household_id = target_household_id AND close_revision.competence = affected_competence
        AND NOT EXISTS (SELECT 1 FROM public.monthly_close_reopen_events reopened
          WHERE reopened.household_id = close_revision.household_id AND reopened.revision_id = close_revision.id)
        AND close_revision.revision = (SELECT max(latest.revision) FROM public.monthly_close_revisions latest
          WHERE latest.household_id = target_household_id AND latest.competence = affected_competence)) THEN
      RAISE EXCEPTION 'Investment movement affects a closed competence' USING ERRCODE = '23514';
    END IF;
    PERFORM 1 FROM public.accounts account WHERE account.household_id = target_household_id
      AND account.id = active_posting.account_id FOR UPDATE;
    SELECT COALESCE(max(source_revision), 0) + 1 INTO max_revision FROM public.account_postings
    WHERE household_id = target_household_id AND source_type = 'investment_movement' AND source_id = target_movement_id;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, source_leg,
       competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (target_household_id, active_posting.account_id, 'investment_movement', target_movement_id,
      max_revision, 'permanent-delete-compensation', active_posting.competence,
      active_posting.effective_date, -active_posting.amount_cents, active_posting.id, actor_id);
  END IF;

  PERFORM pg_catalog.set_config('app.investment_permanent_delete', 'on', true);
  DELETE FROM public.audit_events WHERE household_id = target_household_id
    AND entity_type = 'investment_movements' AND entity_id = target_movement_id;
  DELETE FROM public.investment_movements WHERE household_id = target_household_id AND id = target_movement_id;
  PERFORM pg_catalog.set_config('app.investment_permanent_delete', '', true);
  RETURN true;
END
$$;

ALTER FUNCTION public.permanently_delete_investment_movement(uuid, uuid) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.permanently_delete_investment_movement(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanently_delete_investment_movement(uuid, uuid) TO app_authenticated;
