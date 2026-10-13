CREATE TABLE household_income_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  source_kind text NOT NULL CHECK (source_kind IN ('participant', 'company')),
  participant_user_id uuid,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  category text NOT NULL CHECK (category IN ('PF', 'PJ')),
  monthly_net_amount_cents bigint NOT NULL CHECK (monthly_net_amount_cents BETWEEN 0 AND 9007199254740991),
  thirteenth_net_amount_cents bigint CHECK (thirteenth_net_amount_cents BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  UNIQUE (household_id, id),
  CONSTRAINT household_income_sources_member_fk
    FOREIGN KEY (household_id, participant_user_id)
    REFERENCES household_members (household_id, user_id) ON DELETE RESTRICT,
  CONSTRAINT household_income_sources_kind_category_ck CHECK (
    (source_kind = 'participant' AND participant_user_id IS NOT NULL AND category = 'PF' AND thirteenth_net_amount_cents IS NOT NULL)
    OR
    (source_kind = 'company' AND participant_user_id IS NULL AND category = 'PJ' AND thirteenth_net_amount_cents IS NULL)
  )
);

CREATE UNIQUE INDEX household_income_sources_participant_idx
  ON household_income_sources (household_id, participant_user_id)
  WHERE source_kind = 'participant' AND deleted_at IS NULL;
CREATE INDEX household_income_sources_household_idx
  ON household_income_sources (household_id, source_kind)
  WHERE deleted_at IS NULL;

ALTER TABLE household_income_sources OWNER TO app_migrator;
GRANT SELECT, INSERT, UPDATE ON household_income_sources TO app_authenticated;
REVOKE DELETE ON household_income_sources FROM app_authenticated;

ALTER TABLE household_income_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE household_income_sources FORCE ROW LEVEL SECURITY;

CREATE POLICY household_income_sources_select_member ON household_income_sources
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY household_income_sources_insert_member ON household_income_sources
  FOR INSERT TO app_authenticated
  WITH CHECK (
    public.is_active_household_member(household_id)
    AND (source_kind = 'company' OR participant_user_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid)
  );
CREATE POLICY household_income_sources_update_owner ON household_income_sources
  FOR UPDATE TO app_authenticated
  USING (
    public.is_active_household_member(household_id)
    AND (source_kind = 'company' OR participant_user_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid)
  )
  WITH CHECK (
    public.is_active_household_member(household_id)
    AND (source_kind = 'company' OR participant_user_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid)
  );

CREATE TRIGGER household_income_sources_audit
  AFTER INSERT OR UPDATE ON household_income_sources
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
