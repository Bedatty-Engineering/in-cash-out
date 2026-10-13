CREATE TABLE vault_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 160),
  direction text NOT NULL CHECK (direction IN ('contribution', 'withdrawal')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  movement_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('planned', 'completed', 'cancelled', 'reversed')),
  account_id uuid,
  completed_at timestamptz,
  reversed_at timestamptz,
  reversal_reason text CHECK (reversal_reason IS NULL OR length(btrim(reversal_reason)) BETWEEN 1 AND 240),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT vault_movement_account_same_household_fk
    FOREIGN KEY (household_id, account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT vault_movement_completed_requires_account
    CHECK (status NOT IN ('completed', 'reversed') OR (account_id IS NOT NULL AND completed_at IS NOT NULL)),
  CONSTRAINT vault_movement_planned_has_no_completion
    CHECK (status NOT IN ('planned', 'cancelled') OR (completed_at IS NULL AND reversed_at IS NULL)),
  CONSTRAINT vault_movement_reversal_requires_reason
    CHECK (status <> 'reversed' OR (reversed_at IS NOT NULL AND reversal_reason IS NOT NULL)),
  CONSTRAINT vault_movement_non_reversed_has_no_reversal_date
    CHECK (status = 'reversed' OR (reversed_at IS NULL AND reversal_reason IS NULL))
);

CREATE INDEX vault_movements_household_date_idx
  ON vault_movements (household_id, movement_date DESC, id DESC);
CREATE INDEX vault_movements_household_account_idx
  ON vault_movements (household_id, account_id, status)
  WHERE account_id IS NOT NULL;

ALTER TABLE vault_movements OWNER TO app_migrator;
GRANT SELECT, INSERT, UPDATE ON vault_movements TO app_authenticated;
REVOKE DELETE ON vault_movements FROM app_authenticated;
ALTER TABLE vault_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_movements FORCE ROW LEVEL SECURITY;

CREATE POLICY vault_movements_select_member ON vault_movements
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY vault_movements_insert_member ON vault_movements
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY vault_movements_update_member ON vault_movements
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

CREATE TRIGGER vault_movements_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON vault_movements
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
