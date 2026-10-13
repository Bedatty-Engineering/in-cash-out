ALTER TABLE transactions DROP CONSTRAINT transactions_status_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_status_check
  CHECK (status IN ('planned', 'pending', 'paid', 'cancelled', 'carried_over'));

CREATE TABLE transaction_carryovers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  source_transaction_id uuid NOT NULL,
  child_transaction_id uuid NOT NULL,
  destination_competence date NOT NULL CHECK (extract(day FROM destination_competence) = 1),
  original_status text NOT NULL CHECK (original_status IN ('planned', 'pending')),
  original_due_date date,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  recurrence_occurrence_id uuid,
  installment_occurrence_id uuid,
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  UNIQUE (household_id, source_transaction_id),
  UNIQUE (household_id, child_transaction_id),
  CHECK (source_transaction_id <> child_transaction_id),
  CHECK (recurrence_occurrence_id IS NULL OR installment_occurrence_id IS NULL),
  CONSTRAINT carryover_source_same_household_fk FOREIGN KEY (household_id, source_transaction_id)
    REFERENCES transactions (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT carryover_child_same_household_fk FOREIGN KEY (household_id, child_transaction_id)
    REFERENCES transactions (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT carryover_recurrence_same_household_fk FOREIGN KEY (household_id, recurrence_occurrence_id)
    REFERENCES recurrence_occurrences (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT carryover_installment_same_household_fk FOREIGN KEY (household_id, installment_occurrence_id)
    REFERENCES installment_occurrences (household_id, id) ON DELETE RESTRICT
);

CREATE INDEX transaction_carryovers_household_destination_idx
  ON transaction_carryovers (household_id, destination_competence);

CREATE FUNCTION public.validate_transaction_carryover()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  source_row public.transactions%ROWTYPE;
  child_row public.transactions%ROWTYPE;
  expected_recurrence_id uuid;
  expected_installment_id uuid;
BEGIN
  IF NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '') IS NOT NULL
    AND NEW.actor_user_id IS DISTINCT FROM
      NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid THEN
    RAISE EXCEPTION 'Carryover actor must match the authenticated user' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO source_row FROM public.transactions
  WHERE household_id = NEW.household_id AND id = NEW.source_transaction_id FOR SHARE;
  SELECT * INTO child_row FROM public.transactions
  WHERE household_id = NEW.household_id AND id = NEW.child_transaction_id FOR SHARE;

  IF source_row.id IS NULL OR child_row.id IS NULL THEN
    RETURN NEW;
  END IF;
  IF source_row.status <> 'carried_over' OR source_row.deleted_at IS NOT NULL
    OR source_row.type NOT IN ('income', 'expense')
    OR child_row.status <> NEW.original_status OR child_row.deleted_at IS NOT NULL
    OR child_row.settled_at IS NOT NULL
    OR child_row.accounting_period <> NEW.destination_competence
    OR NEW.destination_competence <> (source_row.accounting_period + INTERVAL '1 month')::date
    OR NEW.original_due_date IS DISTINCT FROM source_row.due_date
    OR NEW.amount_cents <> source_row.amount_cents
    OR (child_row.type, child_row.description, child_row.amount_cents, child_row.due_date,
        child_row.responsible_party, child_row.account_id, child_row.category_id,
        child_row.payment_method, child_row.note)
       IS DISTINCT FROM
       (source_row.type, source_row.description, source_row.amount_cents, source_row.due_date,
        source_row.responsible_party, source_row.account_id, source_row.category_id,
        source_row.payment_method, source_row.note) THEN
    RAISE EXCEPTION 'Carryover source and child terms must match' USING ERRCODE = '23514';
  END IF;

  SELECT id INTO expected_recurrence_id FROM public.recurrence_occurrences
  WHERE household_id = NEW.household_id AND transaction_id = NEW.source_transaction_id;
  SELECT id INTO expected_installment_id FROM public.installment_occurrences
  WHERE household_id = NEW.household_id AND transaction_id = NEW.source_transaction_id;
  IF NEW.recurrence_occurrence_id IS DISTINCT FROM expected_recurrence_id
    OR NEW.installment_occurrence_id IS DISTINCT FROM expected_installment_id
    OR EXISTS (SELECT 1 FROM public.recurrence_occurrences
      WHERE household_id = NEW.household_id AND transaction_id = NEW.child_transaction_id)
    OR EXISTS (SELECT 1 FROM public.installment_occurrences
      WHERE household_id = NEW.household_id AND transaction_id = NEW.child_transaction_id) THEN
    RAISE EXCEPTION 'Carryover must retain the original occurrence identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.protect_transaction_carryover()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Carryover history is immutable' USING ERRCODE = '23514';
END
$$;

CREATE FUNCTION public.protect_carried_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.status = 'carried_over' THEN
    RAISE EXCEPTION 'Carried source transaction is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

ALTER TABLE transaction_carryovers OWNER TO app_migrator;
ALTER FUNCTION public.validate_transaction_carryover() OWNER TO app_migrator;
ALTER FUNCTION public.protect_transaction_carryover() OWNER TO app_migrator;
ALTER FUNCTION public.protect_carried_transaction() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.validate_transaction_carryover() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_transaction_carryover() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_carried_transaction() FROM PUBLIC;
GRANT SELECT, INSERT ON transaction_carryovers TO app_authenticated;

CREATE POLICY transaction_carryovers_select_member ON transaction_carryovers
  FOR SELECT TO app_authenticated USING (public.is_active_household_member(household_id));
CREATE POLICY transaction_carryovers_insert_member ON transaction_carryovers
  FOR INSERT TO app_authenticated WITH CHECK (public.is_active_household_member(household_id));
ALTER TABLE transaction_carryovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_carryovers FORCE ROW LEVEL SECURITY;

CREATE TRIGGER transaction_carryovers_validate
  BEFORE INSERT ON transaction_carryovers
  FOR EACH ROW EXECUTE FUNCTION public.validate_transaction_carryover();
CREATE TRIGGER transaction_carryovers_immutable
  BEFORE UPDATE OR DELETE ON transaction_carryovers
  FOR EACH ROW EXECUTE FUNCTION public.protect_transaction_carryover();
CREATE TRIGGER transaction_carryovers_audit_row_changes
  AFTER INSERT ON transaction_carryovers
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER transactions_protect_carried_source
  BEFORE UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.protect_carried_transaction();
