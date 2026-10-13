CREATE OR REPLACE FUNCTION public.guard_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('app.fund_pix_permanent_delete', true) = 'on'
    AND OLD.source_type IN ('fund_pix_advance', 'fund_pix_repayment') THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Account postings are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.guard_fund_pix_repayment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  target_principal bigint;
  target_advance_status text;
  existing_paid bigint;
  target_household_id uuid;
  target_advance_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.fund_pix_permanent_delete', true) = 'on' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Fund/Pix repayments cannot be deleted' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' AND (NEW.status <> 'paid' OR NEW.reversed_at IS NOT NULL OR NEW.reversal_reason IS NOT NULL) THEN
    RAISE EXCEPTION 'Fund/Pix repayments must start paid' USING ERRCODE = '23514';
  END IF;
  target_household_id := NEW.household_id;
  target_advance_id := NEW.advance_id;

  SELECT principal_cents, status INTO target_principal, target_advance_status
  FROM public.fund_pix_advances
  WHERE household_id = target_household_id AND id = target_advance_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund/Pix advance does not exist' USING ERRCODE = '23503';
  END IF;
  IF target_advance_status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled Fund/Pix advances cannot receive repayments' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.household_id <> OLD.household_id OR NEW.advance_id <> OLD.advance_id THEN
      RAISE EXCEPTION 'Repayments cannot be moved between advances' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'reversed' AND NEW.status <> 'reversed' THEN
      RAISE EXCEPTION 'Reversed Fund/Pix repayments cannot be reinstated' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'reversed' OR NEW.amount_cents <> OLD.amount_cents
      OR NEW.destination_account_id <> OLD.destination_account_id OR NEW.paid_at <> OLD.paid_at THEN
      RAISE EXCEPTION 'Fund/Pix repayments are immutable except for reversal' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = OLD.status THEN
      RAISE EXCEPTION 'Fund/Pix repayment updates must reverse a paid receipt' USING ERRCODE = '23514';
    END IF;
  END IF;
  SELECT COALESCE(sum(amount_cents), 0) INTO existing_paid
  FROM public.fund_pix_repayments
  WHERE household_id = target_household_id AND advance_id = target_advance_id AND status = 'paid'
    AND (TG_OP <> 'UPDATE' OR id <> OLD.id);
  IF NEW.status = 'paid' AND existing_paid + NEW.amount_cents > target_principal THEN
    RAISE EXCEPTION 'Fund/Pix repayment exceeds outstanding principal' USING ERRCODE = '23514';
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
  IF current_setting('app.fund_pix_permanent_delete', true) = 'on'
    AND TG_TABLE_NAME IN ('fund_pix_advances', 'fund_pix_repayments', 'account_postings') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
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

CREATE FUNCTION public.permanently_delete_fund_pix_advance(target_household_id uuid, target_advance_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  target_month record;
  deleted_count integer;
BEGIN
  IF actor_id IS NULL OR NOT public.is_active_household_member(target_household_id) THEN
    RAISE EXCEPTION 'Active household membership is required' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.fund_pix_advances
  WHERE household_id = target_household_id AND id = target_advance_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fund/Pix advance not found' USING ERRCODE = 'P0002'; END IF;

  FOR target_month IN
    SELECT DISTINCT to_char(posting.competence, 'YYYY-MM') AS competence
    FROM public.account_postings posting
    LEFT JOIN public.fund_pix_repayments repayment
      ON posting.source_type = 'fund_pix_repayment'
     AND repayment.household_id = posting.household_id AND repayment.id = posting.source_id
    WHERE posting.household_id = target_household_id
      AND ((posting.source_type = 'fund_pix_advance' AND posting.source_id = target_advance_id)
        OR (posting.source_type = 'fund_pix_repayment' AND repayment.advance_id = target_advance_id))
    ORDER BY competence
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'monthly-close:' || target_household_id::text || ':' || target_month.competence, 0));
  END LOOP;

  IF EXISTS (
    WITH affected_competences AS (
      SELECT DISTINCT posting.competence
      FROM public.account_postings posting
      LEFT JOIN public.fund_pix_repayments repayment
        ON posting.source_type = 'fund_pix_repayment'
       AND repayment.household_id = posting.household_id AND repayment.id = posting.source_id
      WHERE posting.household_id = target_household_id
        AND ((posting.source_type = 'fund_pix_advance' AND posting.source_id = target_advance_id)
          OR (posting.source_type = 'fund_pix_repayment' AND repayment.advance_id = target_advance_id))
    ), latest_closes AS (
      SELECT DISTINCT ON (close_revision.competence) close_revision.id, close_revision.competence
      FROM public.monthly_close_revisions close_revision
      WHERE close_revision.household_id = target_household_id
      ORDER BY close_revision.competence, close_revision.revision DESC
    )
    SELECT 1 FROM affected_competences affected
    JOIN latest_closes closed ON closed.competence = affected.competence
    WHERE NOT EXISTS (
      SELECT 1 FROM public.monthly_close_reopen_events reopened
      WHERE reopened.household_id = target_household_id AND reopened.revision_id = closed.id
    )
  ) THEN
    RAISE EXCEPTION 'Fund/Pix record affects a closed competence' USING ERRCODE = '23514';
  END IF;

  PERFORM account.id FROM public.accounts account
  WHERE account.household_id = target_household_id AND account.id IN (
    SELECT posting.account_id FROM public.account_postings posting
    LEFT JOIN public.fund_pix_repayments repayment
      ON posting.source_type = 'fund_pix_repayment'
     AND repayment.household_id = posting.household_id AND repayment.id = posting.source_id
    WHERE posting.household_id = target_household_id
      AND ((posting.source_type = 'fund_pix_advance' AND posting.source_id = target_advance_id)
        OR (posting.source_type = 'fund_pix_repayment' AND repayment.advance_id = target_advance_id))
  ) ORDER BY account.id FOR UPDATE;

  PERFORM pg_catalog.set_config('app.fund_pix_permanent_delete', 'on', true);
  DELETE FROM public.audit_events event
  WHERE event.household_id = target_household_id
    AND ((event.entity_type = 'fund_pix_advances' AND event.entity_id = target_advance_id)
      OR (event.entity_type = 'fund_pix_repayments' AND event.entity_id IN (
        SELECT repayment.id FROM public.fund_pix_repayments repayment
        WHERE repayment.household_id = target_household_id AND repayment.advance_id = target_advance_id
      ))
      OR (event.entity_type = 'account_postings' AND event.entity_id IN (
        SELECT posting.id FROM public.account_postings posting
        LEFT JOIN public.fund_pix_repayments repayment
          ON posting.source_type = 'fund_pix_repayment'
         AND repayment.household_id = posting.household_id AND repayment.id = posting.source_id
        WHERE posting.household_id = target_household_id
          AND ((posting.source_type = 'fund_pix_advance' AND posting.source_id = target_advance_id)
            OR (posting.source_type = 'fund_pix_repayment' AND repayment.advance_id = target_advance_id))
      )));

  LOOP
    DELETE FROM public.account_postings posting
    WHERE posting.household_id = target_household_id
      AND ((posting.source_type = 'fund_pix_advance' AND posting.source_id = target_advance_id)
        OR (posting.source_type = 'fund_pix_repayment' AND posting.source_id IN (
          SELECT repayment.id FROM public.fund_pix_repayments repayment
          WHERE repayment.household_id = target_household_id AND repayment.advance_id = target_advance_id
        )))
      AND NOT EXISTS (SELECT 1 FROM public.account_postings dependent WHERE dependent.reversal_of = posting.id);
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    EXIT WHEN deleted_count = 0;
  END LOOP;

  DELETE FROM public.fund_pix_repayments
  WHERE household_id = target_household_id AND advance_id = target_advance_id;
  DELETE FROM public.fund_pix_advances
  WHERE household_id = target_household_id AND id = target_advance_id;
  PERFORM pg_catalog.set_config('app.fund_pix_permanent_delete', '', true);
END
$$;

ALTER FUNCTION public.guard_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.guard_fund_pix_repayment() OWNER TO app_migrator;
ALTER FUNCTION public.audit_row_changes() OWNER TO app_migrator;
ALTER FUNCTION public.permanently_delete_fund_pix_advance(uuid, uuid) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.permanently_delete_fund_pix_advance(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanently_delete_fund_pix_advance(uuid, uuid) TO app_authenticated;
