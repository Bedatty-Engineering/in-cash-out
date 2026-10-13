CREATE TABLE installment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (length(btrim(description)) > 0),
  total_amount_cents bigint NOT NULL CHECK (total_amount_cents BETWEEN 1 AND 9007199254740991),
  installment_count integer NOT NULL CHECK (installment_count BETWEEN 2 AND 120),
  purchase_date date NOT NULL,
  first_due_date date NOT NULL,
  responsible_party text NOT NULL CHECK (responsible_party IN ('he', 'she', 'shared')),
  account_id uuid,
  category_id uuid,
  note text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT installment_plans_account_same_household_fk
    FOREIGN KEY (household_id, account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT installment_plans_category_same_household_fk
    FOREIGN KEY (household_id, category_id)
    REFERENCES categories (household_id, id) ON DELETE RESTRICT
);

CREATE TABLE installment_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL,
  installment_number integer NOT NULL CHECK (installment_number > 0),
  transaction_id uuid NOT NULL,
  individually_edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  UNIQUE (household_id, plan_id, installment_number),
  UNIQUE (household_id, transaction_id),
  CONSTRAINT installment_occurrences_plan_same_household_fk
    FOREIGN KEY (household_id, plan_id)
    REFERENCES installment_plans (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT installment_occurrences_transaction_same_household_fk
    FOREIGN KEY (household_id, transaction_id)
    REFERENCES transactions (household_id, id) ON DELETE RESTRICT
);

CREATE INDEX installment_plans_household_created_idx
  ON installment_plans (household_id, created_at DESC);
CREATE INDEX installment_occurrences_household_plan_number_idx
  ON installment_occurrences (household_id, plan_id, installment_number);

ALTER TABLE installment_plans OWNER TO app_migrator;
ALTER TABLE installment_occurrences OWNER TO app_migrator;

GRANT SELECT, INSERT, UPDATE ON installment_plans, installment_occurrences TO app_authenticated;
REVOKE DELETE ON installment_plans, installment_occurrences FROM app_authenticated;

CREATE POLICY installment_plans_select_member ON installment_plans
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY installment_plans_insert_member ON installment_plans
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY installment_plans_update_member ON installment_plans
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

CREATE POLICY installment_occurrences_select_member ON installment_occurrences
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY installment_occurrences_insert_member ON installment_occurrences
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY installment_occurrences_update_member ON installment_occurrences
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

ALTER TABLE installment_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE installment_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_occurrences FORCE ROW LEVEL SECURITY;

CREATE TRIGGER installment_plans_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON installment_plans
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER installment_occurrences_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON installment_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
