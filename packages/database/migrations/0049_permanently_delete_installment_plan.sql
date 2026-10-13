CREATE OR REPLACE FUNCTION public.guard_account_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.installment_plan_permanent_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Account postings are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.protect_carried_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'carried_over' THEN
      RAISE EXCEPTION 'Carried source transaction is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'carried_over' THEN
    RAISE EXCEPTION 'Carried source transaction is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.permanently_delete_installment_plan(target_household_id uuid, target_plan_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  plan public.installment_plans%ROWTYPE;
  transaction_ids uuid[];
  occurrence_ids uuid[];
  posting_ids uuid[];
  deleted_transaction_count integer;
BEGIN
  IF actor_id IS NULL OR NOT public.is_active_household_member(target_household_id) THEN
    RAISE EXCEPTION 'Active household membership is required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO plan FROM public.installment_plans
  WHERE household_id = target_household_id AND id = target_plan_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT COALESCE(array_agg(occurrence.transaction_id), ARRAY[]::uuid[]),
         COALESCE(array_agg(occurrence.id), ARRAY[]::uuid[])
    INTO transaction_ids, occurrence_ids
  FROM public.installment_occurrences occurrence
  WHERE occurrence.household_id = target_household_id AND occurrence.plan_id = target_plan_id;

  PERFORM 1 FROM public.transactions transaction_row
  WHERE transaction_row.household_id = target_household_id AND transaction_row.id = ANY(transaction_ids)
  ORDER BY transaction_row.id FOR UPDATE;

  SELECT COALESCE(array_agg(posting.id), ARRAY[]::uuid[]) INTO posting_ids
  FROM public.account_postings posting
  WHERE posting.household_id = target_household_id
    AND posting.source_type = 'transaction' AND posting.source_id = ANY(transaction_ids);

  IF EXISTS (
    SELECT 1 FROM public.transaction_carryovers carryover
    WHERE carryover.household_id = target_household_id
      AND (carryover.source_transaction_id = ANY(transaction_ids)
        OR carryover.child_transaction_id = ANY(transaction_ids))
  ) OR EXISTS (
    SELECT 1 FROM public.recurrence_occurrences occurrence
    WHERE occurrence.household_id = target_household_id AND occurrence.transaction_id = ANY(transaction_ids)
  ) THEN
    RAISE EXCEPTION 'Installment plan transactions are linked to another financial history' USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.transactions transaction_row
    JOIN public.monthly_close_revisions closed
      ON closed.household_id = transaction_row.household_id
     AND closed.competence = transaction_row.accounting_period
     AND closed.revision = (
       SELECT max(latest.revision) FROM public.monthly_close_revisions latest
       WHERE latest.household_id = closed.household_id AND latest.competence = closed.competence
     )
    WHERE transaction_row.household_id = target_household_id AND transaction_row.id = ANY(transaction_ids)
      AND NOT EXISTS (
        SELECT 1 FROM public.monthly_close_reopen_events reopened
        WHERE reopened.household_id = closed.household_id AND reopened.revision_id = closed.id
      )
  ) THEN
    RAISE EXCEPTION 'Installment plan affects a closed competence' USING ERRCODE = '23514';
  END IF;

  PERFORM pg_catalog.set_config('app.installment_plan_permanent_delete', 'on', true);
  DELETE FROM public.account_postings posting
  WHERE posting.household_id = target_household_id
    AND posting.source_type = 'transaction' AND posting.source_id = ANY(transaction_ids);
  DELETE FROM public.installment_occurrences
  WHERE household_id = target_household_id AND id = ANY(occurrence_ids);
  DELETE FROM public.transactions
  WHERE household_id = target_household_id AND id = ANY(transaction_ids);
  GET DIAGNOSTICS deleted_transaction_count = ROW_COUNT;
  IF deleted_transaction_count <> cardinality(transaction_ids) THEN
    RAISE EXCEPTION 'Installment plan transaction deletion was incomplete (% of %)',
      deleted_transaction_count, cardinality(transaction_ids) USING ERRCODE = '23514';
  END IF;
  DELETE FROM public.installment_plans
  WHERE household_id = target_household_id AND id = target_plan_id;

  DELETE FROM public.audit_events
  WHERE household_id = target_household_id
    AND ((entity_type = 'installment_plans' AND entity_id = target_plan_id)
      OR (entity_type = 'installment_occurrences' AND entity_id = ANY(occurrence_ids))
      OR (entity_type = 'transactions' AND entity_id = ANY(transaction_ids))
      OR (entity_type = 'account_postings' AND entity_id = ANY(posting_ids)));
  PERFORM pg_catalog.set_config('app.installment_plan_permanent_delete', '', true);
  RETURN true;
END
$$;

ALTER FUNCTION public.guard_account_posting() OWNER TO app_migrator;
ALTER FUNCTION public.protect_carried_transaction() OWNER TO app_migrator;
ALTER FUNCTION public.permanently_delete_installment_plan(uuid, uuid) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.permanently_delete_installment_plan(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanently_delete_installment_plan(uuid, uuid) TO app_authenticated;
