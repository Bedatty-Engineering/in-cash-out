CREATE OR REPLACE FUNCTION public.guard_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('app.account_transfer_permanent_delete', true) = 'on'
    AND OLD.source_type = 'account_transfer' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.installment_plan_permanent_delete', true) = 'on'
    AND OLD.source_type = 'transaction' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.fund_pix_permanent_delete', true) = 'on'
    AND OLD.source_type IN ('fund_pix_advance', 'fund_pix_repayment') THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.vault_permanent_delete', true) = 'on'
    AND OLD.source_type = 'vault_movement' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND current_setting('app.investment_permanent_delete', true) = 'on'
    AND OLD.source_type = 'investment_movement' THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Account postings are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.audit_row_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  previous_state jsonb;
  subsequent_state jsonb;
  target_household_id uuid;
  target_entity_id uuid;
  actor_id uuid;
BEGIN
  IF current_setting('app.account_transfer_permanent_delete', true) = 'on'
    AND TG_OP = 'DELETE' AND TG_TABLE_NAME IN ('account_transfers', 'account_postings') THEN
    RETURN OLD;
  END IF;
  IF current_setting('app.fund_pix_permanent_delete', true) = 'on'
    AND TG_TABLE_NAME IN ('fund_pix_advances', 'fund_pix_repayments', 'account_postings') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF current_setting('app.vault_permanent_delete', true) = 'on'
    AND TG_TABLE_NAME IN ('vault_movements', 'account_postings') AND TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF TG_TABLE_NAME = 'investment_movements' AND TG_OP = 'DELETE'
    AND current_setting('app.investment_permanent_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' THEN
    previous_state := pg_catalog.to_jsonb(OLD);
    target_household_id := OLD.household_id;
    target_entity_id := OLD.id;
  ELSE
    subsequent_state := pg_catalog.to_jsonb(NEW);
    target_household_id := NEW.household_id;
    target_entity_id := NEW.id;
    IF TG_OP = 'UPDATE' THEN previous_state := pg_catalog.to_jsonb(OLD); END IF;
  END IF;
  actor_id := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  INSERT INTO public.audit_events (household_id, actor_user_id, action, entity_type, entity_id, previous_state, subsequent_state)
  VALUES (target_household_id, actor_id, TG_OP, TG_TABLE_NAME, target_entity_id, previous_state, subsequent_state);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.permanently_delete_account_transfer(target_household_id uuid, target_transfer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  transfer_row public.account_transfers%ROWTYPE;
  affected_month record;
  deleted_count integer;
BEGIN
  IF actor_id IS NULL OR NOT public.is_active_household_member(target_household_id) THEN
    RAISE EXCEPTION 'Active household membership is required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO transfer_row FROM public.account_transfers
  WHERE household_id = target_household_id AND id = target_transfer_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF EXISTS (SELECT 1 FROM public.income_source_monthly_credits
      WHERE household_id = target_household_id AND transfer_id = target_transfer_id) THEN
    RAISE EXCEPTION 'Automatically generated income transfers cannot be deleted here' USING ERRCODE = '23514';
  END IF;

  FOR affected_month IN
    SELECT DISTINCT affected.competence
    FROM (
      SELECT transfer_row.competence
      UNION
      SELECT posting.competence FROM public.account_postings posting
      WHERE posting.household_id = target_household_id
        AND posting.source_type = 'account_transfer' AND posting.source_id = target_transfer_id
    ) affected
    ORDER BY affected.competence
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'monthly-close:' || target_household_id::text || ':' || to_char(affected_month.competence, 'YYYY-MM'), 0));
    IF EXISTS (
      SELECT 1 FROM (
        SELECT DISTINCT ON (close_revision.competence) close_revision.id, close_revision.competence
        FROM public.monthly_close_revisions close_revision
        WHERE close_revision.household_id = target_household_id
        ORDER BY close_revision.competence, close_revision.revision DESC
      ) latest_close
      WHERE latest_close.competence = affected_month.competence
        AND NOT EXISTS (
          SELECT 1 FROM public.monthly_close_reopen_events reopened
          WHERE reopened.household_id = target_household_id AND reopened.revision_id = latest_close.id
        )
    ) THEN
      RAISE EXCEPTION 'Account transfer affects a closed competence and cannot be removed' USING ERRCODE = '23514';
    END IF;
  END LOOP;

  PERFORM account.id FROM public.accounts account
  WHERE account.household_id = target_household_id AND account.id IN (
    SELECT posting.account_id FROM public.account_postings posting
    WHERE posting.household_id = target_household_id
      AND posting.source_type = 'account_transfer' AND posting.source_id = target_transfer_id
  ) ORDER BY account.id FOR UPDATE;

  PERFORM pg_catalog.set_config('app.account_transfer_permanent_delete', 'on', true);
  DELETE FROM public.audit_events event
  WHERE event.household_id = target_household_id
    AND ((event.entity_type = 'account_transfers' AND event.entity_id = target_transfer_id)
      OR (event.entity_type = 'account_postings' AND event.entity_id IN (
        SELECT posting.id FROM public.account_postings posting
        WHERE posting.household_id = target_household_id
          AND posting.source_type = 'account_transfer' AND posting.source_id = target_transfer_id
      )));

  LOOP
    DELETE FROM public.account_postings posting
    WHERE posting.household_id = target_household_id
      AND posting.source_type = 'account_transfer' AND posting.source_id = target_transfer_id
      AND NOT EXISTS (SELECT 1 FROM public.account_postings child WHERE child.reversal_of = posting.id);
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    EXIT WHEN deleted_count = 0;
  END LOOP;
  DELETE FROM public.account_transfers
  WHERE household_id = target_household_id AND id = target_transfer_id;
  PERFORM pg_catalog.set_config('app.account_transfer_permanent_delete', '', true);
  RETURN true;
END
$$;

ALTER FUNCTION public.guard_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.audit_row_changes() OWNER TO app_migrator;
ALTER FUNCTION public.permanently_delete_account_transfer(uuid, uuid) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.permanently_delete_account_transfer(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanently_delete_account_transfer(uuid, uuid) TO app_authenticated;
