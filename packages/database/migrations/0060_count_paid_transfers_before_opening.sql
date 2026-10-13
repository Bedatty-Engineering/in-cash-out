CREATE OR REPLACE FUNCTION public.revise_account_transfer_postings(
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
  INSERT INTO public.account_postings
    (household_id, account_id, source_type, source_id, source_revision, source_leg,
     competence, effective_date, amount_cents, actor_user_id)
  VALUES
    (target_household_id, target_source_account_id, 'account_transfer', target_transfer_id, next_revision, 'source',
     target_competence, target_effective_date, -target_amount_cents, actor_id);
  INSERT INTO public.account_postings
    (household_id, account_id, source_type, source_id, source_revision, source_leg,
     competence, effective_date, amount_cents, actor_user_id)
  VALUES
    (target_household_id, target_destination_account_id, 'account_transfer', target_transfer_id, next_revision, 'destination',
     target_competence, target_effective_date,
     CASE WHEN target_kind = 'card_payment' THEN -target_amount_cents ELSE target_amount_cents END, actor_id);
END;
$$;

ALTER FUNCTION public.revise_account_transfer_postings(uuid, uuid, text, bigint, date, date, uuid, uuid, date, date, uuid, boolean, boolean) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.revise_account_transfer_postings(uuid, uuid, text, bigint, date, date, uuid, uuid, date, date, uuid, boolean, boolean) FROM PUBLIC;

DO $$
DECLARE
  incomplete_transfer record;
BEGIN
  FOR incomplete_transfer IN
    SELECT transfer.household_id, transfer.id, transfer.kind, transfer.amount_cents,
           transfer.competence, transfer.effective_date,
           transfer.source_account_id, transfer.destination_account_id
    FROM public.account_transfers AS transfer
    WHERE transfer.status = 'paid'
      AND transfer.source_account_id IS NOT NULL
      AND transfer.destination_account_id IS NOT NULL
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.account_postings AS posting
          WHERE posting.household_id = transfer.household_id
            AND posting.source_type = 'account_transfer' AND posting.source_id = transfer.id
            AND posting.source_leg = 'source' AND posting.reversal_of IS NULL
            AND NOT EXISTS (SELECT 1 FROM public.account_postings AS reversal WHERE reversal.reversal_of = posting.id)
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.account_postings AS posting
          WHERE posting.household_id = transfer.household_id
            AND posting.source_type = 'account_transfer' AND posting.source_id = transfer.id
            AND posting.source_leg = 'destination' AND posting.reversal_of IS NULL
            AND NOT EXISTS (SELECT 1 FROM public.account_postings AS reversal WHERE reversal.reversal_of = posting.id)
        )
      )
    ORDER BY transfer.id
  LOOP
    PERFORM public.revise_account_transfer_postings(
      incomplete_transfer.household_id, incomplete_transfer.id, incomplete_transfer.kind,
      incomplete_transfer.amount_cents, incomplete_transfer.competence, incomplete_transfer.effective_date,
      incomplete_transfer.source_account_id, incomplete_transfer.destination_account_id,
      NULL, NULL, NULL, true, true
    );
  END LOOP;
END;
$$;
