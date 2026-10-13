CREATE TABLE monthly_close_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  competence date NOT NULL CHECK (competence = date_trunc('month', competence)::date),
  revision integer NOT NULL CHECK (revision > 0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  closed_by uuid NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, competence, revision),
  UNIQUE (household_id, id),
  FOREIGN KEY (household_id, closed_by)
    REFERENCES household_members (household_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE monthly_close_reopen_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  revision_id uuid NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  actor_user_id uuid NOT NULL,
  reopened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, revision_id),
  FOREIGN KEY (household_id, revision_id)
    REFERENCES monthly_close_revisions (household_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (household_id, actor_user_id)
    REFERENCES household_members (household_id, user_id) ON DELETE RESTRICT
);

CREATE FUNCTION public.guard_monthly_close_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  actor_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Monthly close records are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'monthly_close_revisions' THEN
    actor_id := NEW.closed_by;
  ELSE
    actor_id := NEW.actor_user_id;
  END IF;
  IF actor_id IS DISTINCT FROM NULLIF(
    pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid THEN
    RAISE EXCEPTION 'Monthly close actor must match the authenticated user' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'monthly_close_revisions' THEN
    IF NOT public.is_active_household_member(NEW.household_id) THEN
      RAISE EXCEPTION 'Active household membership is required to close a competence' USING ERRCODE = '42501';
    END IF;
  ELSIF NOT public.is_household_administrator(NEW.household_id) THEN
    RAISE EXCEPTION 'Active household administrator membership is required to reopen a competence' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;

ALTER TABLE monthly_close_revisions OWNER TO app_migrator;
ALTER TABLE monthly_close_reopen_events OWNER TO app_migrator;
ALTER FUNCTION public.guard_monthly_close_record() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.guard_monthly_close_record() FROM PUBLIC;

CREATE TRIGGER monthly_close_revision_guard
  BEFORE INSERT OR UPDATE OR DELETE ON monthly_close_revisions
  FOR EACH ROW EXECUTE FUNCTION public.guard_monthly_close_record();
CREATE TRIGGER monthly_close_reopen_event_guard
  BEFORE INSERT OR UPDATE OR DELETE ON monthly_close_reopen_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_monthly_close_record();
CREATE TRIGGER monthly_close_revisions_audit
  AFTER INSERT ON monthly_close_revisions
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER monthly_close_reopen_events_audit
  AFTER INSERT ON monthly_close_reopen_events
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

GRANT SELECT, INSERT ON monthly_close_revisions, monthly_close_reopen_events TO app_authenticated;
REVOKE UPDATE, DELETE ON monthly_close_revisions, monthly_close_reopen_events FROM app_authenticated;
ALTER TABLE monthly_close_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_close_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE monthly_close_reopen_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_close_reopen_events FORCE ROW LEVEL SECURITY;

CREATE POLICY monthly_close_revisions_select_member ON monthly_close_revisions
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY monthly_close_revisions_insert_member ON monthly_close_revisions
  FOR INSERT TO app_authenticated
  WITH CHECK (
    public.is_active_household_member(household_id)
    AND closed_by = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );
CREATE POLICY monthly_close_reopen_events_select_member ON monthly_close_reopen_events
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY monthly_close_reopen_events_insert_administrator ON monthly_close_reopen_events
  FOR INSERT TO app_authenticated
  WITH CHECK (
    public.is_household_administrator(household_id)
    AND actor_user_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );
