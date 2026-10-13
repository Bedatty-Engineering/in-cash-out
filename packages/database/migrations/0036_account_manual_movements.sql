CREATE TABLE account_manual_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  account_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('increase', 'decrease')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  effective_date date NOT NULL,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'reversed')),
  reversal_reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  CONSTRAINT account_manual_movements_account_same_household_fk
    FOREIGN KEY (household_id, account_id) REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT account_manual_movements_reversal_reason_ck
    CHECK ((status = 'completed' AND reversal_reason IS NULL) OR (status = 'reversed' AND length(btrim(coalesce(reversal_reason, ''))) BETWEEN 1 AND 240))
);

CREATE INDEX account_manual_movements_account_date_idx
  ON account_manual_movements (household_id, account_id, effective_date DESC, id DESC);

CREATE FUNCTION public.sync_account_manual_movement_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_date date;
  original public.account_postings%ROWTYPE;
  actor_id uuid := NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(OLD.id, OLD.household_id, OLD.account_id, OLD.kind, OLD.amount_cents, OLD.effective_date, OLD.description)
      IS DISTINCT FROM ROW(NEW.id, NEW.household_id, NEW.account_id, NEW.kind, NEW.amount_cents, NEW.effective_date, NEW.description) THEN
      RAISE EXCEPTION 'Manual account movement terms are immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.status <> 'completed' OR NEW.status <> 'reversed'
      OR length(btrim(coalesce(NEW.reversal_reason, ''))) = 0 THEN
      RAISE EXCEPTION 'Manual account movement can only be reversed with a reason' USING ERRCODE = '23514';
    END IF;
    SELECT * INTO original FROM public.account_postings
    WHERE household_id = NEW.household_id AND source_type = 'account_adjustment'
      AND source_id = NEW.id AND source_revision = 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Manual account movement posting is missing' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.account_postings
      (household_id, account_id, source_type, source_id, source_revision, source_leg,
       competence, effective_date, amount_cents, reversal_of, actor_user_id)
    VALUES (NEW.household_id, original.account_id, 'account_adjustment', NEW.id, 2, 'main',
      original.competence, original.effective_date, -original.amount_cents, original.id, actor_id);
    RETURN NEW;
  END IF;

  PERFORM 1 FROM public.accounts AS account
  WHERE account.household_id = NEW.household_id AND account.id = NEW.account_id
  FOR UPDATE;
  SELECT opening.as_of_date INTO opening_date
  FROM public.accounts AS account
  JOIN public.account_opening_snapshots AS opening
    ON opening.household_id = account.household_id AND opening.account_id = account.id
  WHERE account.household_id = NEW.household_id AND account.id = NEW.account_id
    AND account.deleted_at IS NULL AND account.active
    AND account.balance_class IN ('asset', 'credit_card_liability');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Manual movement requires a verified active account' USING ERRCODE = '23514';
  END IF;
  IF NEW.effective_date <= opening_date THEN
    RAISE EXCEPTION 'Manual account movement must follow the opening snapshot date' USING ERRCODE = '23514';
  END IF;
  IF NEW.effective_date > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Manual account movement cannot be future dated' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.account_postings
    (household_id, account_id, source_type, source_id, source_revision, source_leg,
     competence, effective_date, amount_cents, actor_user_id)
  VALUES (NEW.household_id, NEW.account_id, 'account_adjustment', NEW.id, 1, 'main',
    date_trunc('month', NEW.effective_date)::date, NEW.effective_date,
    CASE WHEN NEW.kind = 'increase' THEN NEW.amount_cents ELSE -NEW.amount_cents END, actor_id);
  RETURN NEW;
END
$$;

ALTER FUNCTION public.sync_account_manual_movement_posting() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.sync_account_manual_movement_posting() FROM PUBLIC;
CREATE TRIGGER account_manual_movements_sync_posting
  AFTER INSERT OR UPDATE ON account_manual_movements
  FOR EACH ROW EXECUTE FUNCTION public.sync_account_manual_movement_posting();
CREATE TRIGGER account_manual_movements_audit
  AFTER INSERT OR UPDATE ON account_manual_movements
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

ALTER TABLE account_manual_movements OWNER TO app_migrator;
GRANT SELECT, INSERT, UPDATE ON account_manual_movements TO app_authenticated;
ALTER TABLE account_manual_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_manual_movements FORCE ROW LEVEL SECURITY;
CREATE POLICY account_manual_movements_select ON account_manual_movements
  FOR SELECT TO app_authenticated USING (public.is_active_household_member(household_id));
CREATE POLICY account_manual_movements_insert ON account_manual_movements
  FOR INSERT TO app_authenticated WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY account_manual_movements_update ON account_manual_movements
  FOR UPDATE TO app_authenticated USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));
