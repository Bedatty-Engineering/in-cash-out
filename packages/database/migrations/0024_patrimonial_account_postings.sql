CREATE FUNCTION public.require_patrimonial_posting_account(
  target_household_id uuid, target_account_id uuid, target_effective_date date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_date date;
BEGIN
  -- Lock the account to serialize a movement against opening confirmation.
  PERFORM 1 FROM public.accounts AS account
  WHERE account.household_id = target_household_id AND account.id = target_account_id
  FOR UPDATE;
  SELECT opening.as_of_date INTO opening_date
  FROM public.accounts AS account
  JOIN public.account_opening_snapshots AS opening
    ON opening.household_id = account.household_id AND opening.account_id = account.id
  WHERE account.household_id = target_household_id AND account.id = target_account_id
    AND account.deleted_at IS NULL AND account.active AND account.balance_class = 'asset';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Patrimonial movement requires a verified active asset account' USING ERRCODE = '23514';
  END IF;
  IF target_effective_date <= opening_date THEN
    RAISE EXCEPTION 'Account movement must follow the opening snapshot date' USING ERRCODE = '23514';
  END IF;
END
$$;

CREATE FUNCTION public.sync_vault_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  original public.account_postings%ROWTYPE;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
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
    PERFORM public.require_patrimonial_posting_account(NEW.household_id, NEW.account_id, NEW.movement_date);
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
    VALUES (NEW.household_id, NEW.account_id, 'vault_movement', NEW.id, 1,
      date_trunc('month', NEW.movement_date)::date, NEW.movement_date,
      CASE WHEN NEW.direction = 'contribution' THEN -NEW.amount_cents ELSE NEW.amount_cents END, actor_id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND NEW.status = 'reversed' THEN
    SELECT * INTO original FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'vault_movement' AND source_id = NEW.id
      AND source_revision = 1;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (NEW.household_id, original.account_id, 'vault_movement', NEW.id, 2,
      original.competence, original.effective_date, -original.amount_cents, original.id, actor_id);
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.sync_loan_advance_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  original public.account_postings%ROWTYPE;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.require_patrimonial_posting_account(NEW.household_id, NEW.source_account_id, NEW.advance_date);
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
    VALUES (NEW.household_id, NEW.source_account_id, 'fund_pix_advance', NEW.id, 1,
      date_trunc('month', NEW.advance_date)::date, NEW.advance_date, -NEW.principal_cents, actor_id);
  ELSIF OLD.status <> 'cancelled' AND NEW.status = 'cancelled' THEN
    SELECT * INTO original FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'fund_pix_advance' AND source_id = NEW.id
      AND source_revision = 1;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (NEW.household_id, original.account_id, 'fund_pix_advance', NEW.id, 2,
      original.competence, original.effective_date, -original.amount_cents, original.id, actor_id);
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.sync_loan_repayment_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  original public.account_postings%ROWTYPE;
  effective_date date := (NEW.paid_at AT TIME ZONE 'America/Sao_Paulo')::date;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.require_patrimonial_posting_account(NEW.household_id, NEW.destination_account_id, effective_date);
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
    VALUES (NEW.household_id, NEW.destination_account_id, 'fund_pix_repayment', NEW.id, 1,
      date_trunc('month', effective_date)::date, effective_date, NEW.amount_cents, actor_id);
  ELSIF OLD.status = 'paid' AND NEW.status = 'reversed' THEN
    SELECT * INTO original FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'fund_pix_repayment' AND source_id = NEW.id
      AND source_revision = 1;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (NEW.household_id, original.account_id, 'fund_pix_repayment', NEW.id, 2,
      original.competence, original.effective_date, -original.amount_cents, original.id, actor_id);
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.sync_investment_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  original public.account_postings%ROWTYPE;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
BEGIN
  IF NEW.kind = 'valuation_adjustment' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.require_patrimonial_posting_account(NEW.household_id,
      CASE WHEN NEW.kind = 'contribution' THEN NEW.source_account_id ELSE NEW.destination_account_id END,
      NEW.movement_date);
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
    VALUES (NEW.household_id,
      CASE WHEN NEW.kind = 'contribution' THEN NEW.source_account_id ELSE NEW.destination_account_id END,
      'investment_movement', NEW.id, 1, date_trunc('month', NEW.movement_date)::date, NEW.movement_date,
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

ALTER FUNCTION public.require_patrimonial_posting_account(uuid, uuid, date) OWNER TO app_migrator;
ALTER FUNCTION public.sync_vault_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.sync_loan_advance_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.sync_loan_repayment_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.sync_investment_account_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.require_patrimonial_posting_account(uuid, uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_vault_account_posting() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_loan_advance_account_posting() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_loan_repayment_account_posting() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_investment_account_posting() FROM PUBLIC;

CREATE TRIGGER vault_account_posting AFTER INSERT OR UPDATE ON vault_movements
  FOR EACH ROW EXECUTE FUNCTION public.sync_vault_account_posting();
CREATE TRIGGER loan_advance_account_posting AFTER INSERT OR UPDATE ON fund_pix_advances
  FOR EACH ROW EXECUTE FUNCTION public.sync_loan_advance_account_posting();
CREATE TRIGGER loan_repayment_account_posting AFTER INSERT OR UPDATE ON fund_pix_repayments
  FOR EACH ROW EXECUTE FUNCTION public.sync_loan_repayment_account_posting();
CREATE TRIGGER investment_account_posting AFTER INSERT OR UPDATE ON investment_movements
  FOR EACH ROW EXECUTE FUNCTION public.sync_investment_account_posting();

CREATE FUNCTION public.backfill_patrimonial_account_postings(target_household_id uuid, target_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_date date;
BEGIN
  SELECT opening.as_of_date INTO opening_date
  FROM public.accounts AS account
  JOIN public.account_opening_snapshots AS opening
    ON opening.household_id = account.household_id AND opening.account_id = account.id
  WHERE account.household_id = target_household_id AND account.id = target_account_id
    AND account.balance_class = 'asset' AND account.active AND account.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  WITH source_rows AS (
    SELECT household_id, account_id, 'vault_movement'::text AS source_type, id AS source_id,
      movement_date AS effective_date,
      CASE WHEN direction = 'contribution' THEN -amount_cents ELSE amount_cents END AS amount_cents
    FROM public.vault_movements
    WHERE household_id = target_household_id AND account_id = target_account_id
      AND status IN ('completed', 'reversed') AND movement_date > opening_date
    UNION ALL
    SELECT household_id, source_account_id, 'fund_pix_advance', id, advance_date, -principal_cents
    FROM public.fund_pix_advances
    WHERE household_id = target_household_id AND source_account_id = target_account_id
      AND advance_date > opening_date
    UNION ALL
    SELECT household_id, destination_account_id, 'fund_pix_repayment', id,
      (paid_at AT TIME ZONE 'America/Sao_Paulo')::date, amount_cents
    FROM public.fund_pix_repayments
    WHERE household_id = target_household_id AND destination_account_id = target_account_id
      AND (paid_at AT TIME ZONE 'America/Sao_Paulo')::date > opening_date
    UNION ALL
    SELECT household_id, COALESCE(source_account_id, destination_account_id), 'investment_movement', id,
      movement_date, CASE WHEN kind = 'contribution' THEN -amount_cents ELSE amount_cents END
    FROM public.investment_movements
    WHERE household_id = target_household_id AND kind <> 'valuation_adjustment'
      AND COALESCE(source_account_id, destination_account_id) = target_account_id
      AND movement_date > opening_date
  )
  INSERT INTO public.account_postings
    (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, actor_user_id)
  SELECT source.household_id, source.account_id, source.source_type, source.source_id, 1,
    date_trunc('month', source.effective_date)::date, source.effective_date, source.amount_cents,
    (SELECT audit.actor_user_id FROM public.audit_events AS audit
      WHERE audit.household_id = source.household_id AND audit.entity_type =
        CASE source.source_type WHEN 'vault_movement' THEN 'vault_movements'
          WHEN 'fund_pix_advance' THEN 'fund_pix_advances'
          WHEN 'fund_pix_repayment' THEN 'fund_pix_repayments'
          ELSE 'investment_movements' END
        AND audit.entity_id = source.source_id AND audit.action = 'INSERT'
      ORDER BY audit.created_at, audit.id LIMIT 1)
  FROM source_rows AS source
  ON CONFLICT (household_id, source_type, source_id, source_revision, source_leg) DO NOTHING;

  INSERT INTO public.account_postings
    (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of, actor_user_id)
  SELECT original.household_id, original.account_id, original.source_type, original.source_id, 2,
    original.competence, original.effective_date, -original.amount_cents, original.id,
    (SELECT audit.actor_user_id FROM public.audit_events AS audit
      WHERE audit.household_id = original.household_id AND audit.entity_type =
        CASE original.source_type WHEN 'vault_movement' THEN 'vault_movements'
          WHEN 'fund_pix_advance' THEN 'fund_pix_advances'
          WHEN 'fund_pix_repayment' THEN 'fund_pix_repayments'
          ELSE 'investment_movements' END
        AND audit.entity_id = original.source_id AND audit.action = 'UPDATE'
        AND audit.subsequent_state ->> 'status' IN ('reversed', 'cancelled')
      ORDER BY audit.created_at DESC, audit.id DESC LIMIT 1)
  FROM public.account_postings AS original
  LEFT JOIN public.vault_movements AS vault
    ON original.source_type = 'vault_movement' AND vault.household_id = original.household_id AND vault.id = original.source_id
  LEFT JOIN public.fund_pix_advances AS advance
    ON original.source_type = 'fund_pix_advance' AND advance.household_id = original.household_id AND advance.id = original.source_id
  LEFT JOIN public.fund_pix_repayments AS repayment
    ON original.source_type = 'fund_pix_repayment' AND repayment.household_id = original.household_id AND repayment.id = original.source_id
  LEFT JOIN public.investment_movements AS investment
    ON original.source_type = 'investment_movement' AND investment.household_id = original.household_id AND investment.id = original.source_id
  WHERE original.household_id = target_household_id AND original.account_id = target_account_id
    AND original.source_revision = 1 AND original.reversal_of IS NULL
    AND (vault.status = 'reversed' OR advance.status = 'cancelled'
      OR repayment.status = 'reversed' OR investment.status = 'reversed')
    AND NOT EXISTS (SELECT 1 FROM public.account_postings AS reversal WHERE reversal.reversal_of = original.id)
  ON CONFLICT (household_id, source_type, source_id, source_revision, source_leg) DO NOTHING;
END
$$;

CREATE FUNCTION public.backfill_patrimonial_postings_on_opening()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM public.backfill_patrimonial_account_postings(NEW.household_id, NEW.account_id);
  RETURN NEW;
END
$$;

ALTER FUNCTION public.backfill_patrimonial_account_postings(uuid, uuid) OWNER TO app_migrator;
ALTER FUNCTION public.backfill_patrimonial_postings_on_opening() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.backfill_patrimonial_account_postings(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.backfill_patrimonial_postings_on_opening() FROM PUBLIC;
CREATE TRIGGER account_opening_patrimonial_backfill AFTER INSERT ON account_opening_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.backfill_patrimonial_postings_on_opening();

DO $$
DECLARE
  opening record;
BEGIN
  FOR opening IN SELECT household_id, account_id FROM public.account_opening_snapshots LOOP
    PERFORM public.backfill_patrimonial_account_postings(opening.household_id, opening.account_id);
  END LOOP;
END
$$;
