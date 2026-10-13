CREATE TABLE recurrence_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (length(btrim(description)) > 0),
  transaction_type text NOT NULL CHECK (transaction_type IN ('income', 'expense')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  responsible_party text NOT NULL CHECK (responsible_party IN ('he', 'she', 'shared')),
  account_id uuid,
  category_id uuid,
  interval_unit text NOT NULL CHECK (interval_unit IN ('day', 'week', 'month', 'year')),
  interval_count integer NOT NULL CHECK (interval_count > 0),
  start_date date NOT NULL,
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  UNIQUE (household_id, id),
  CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT recurrence_rules_account_same_household_fk
    FOREIGN KEY (household_id, account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT recurrence_rules_category_same_household_fk
    FOREIGN KEY (household_id, category_id)
    REFERENCES categories (household_id, id) ON DELETE RESTRICT
);

CREATE TABLE recurrence_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  rule_id uuid NOT NULL,
  occurrence_date date NOT NULL,
  transaction_id uuid NOT NULL,
  individually_edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  UNIQUE (household_id, rule_id, occurrence_date),
  UNIQUE (household_id, transaction_id),
  CONSTRAINT recurrence_occurrences_rule_same_household_fk
    FOREIGN KEY (household_id, rule_id)
    REFERENCES recurrence_rules (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT recurrence_occurrences_transaction_same_household_fk
    FOREIGN KEY (household_id, transaction_id)
    REFERENCES transactions (household_id, id) ON DELETE RESTRICT
);

CREATE INDEX recurrence_rules_household_status_idx
  ON recurrence_rules (household_id, status)
  WHERE deleted_at IS NULL;
CREATE INDEX recurrence_occurrences_household_date_idx
  ON recurrence_occurrences (household_id, occurrence_date);

ALTER TABLE recurrence_rules OWNER TO app_migrator;
ALTER TABLE recurrence_occurrences OWNER TO app_migrator;

GRANT SELECT, INSERT, UPDATE ON recurrence_rules, recurrence_occurrences
  TO app_authenticated;
REVOKE DELETE ON recurrence_rules, recurrence_occurrences FROM app_authenticated;

CREATE POLICY recurrence_rules_select_member ON recurrence_rules
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY recurrence_rules_insert_member ON recurrence_rules
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY recurrence_rules_update_member ON recurrence_rules
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

CREATE POLICY recurrence_occurrences_select_member ON recurrence_occurrences
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY recurrence_occurrences_insert_member ON recurrence_occurrences
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY recurrence_occurrences_update_member ON recurrence_occurrences
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

ALTER TABLE recurrence_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurrence_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE recurrence_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurrence_occurrences FORCE ROW LEVEL SECURITY;

CREATE TRIGGER recurrence_rules_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON recurrence_rules
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER recurrence_occurrences_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON recurrence_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
