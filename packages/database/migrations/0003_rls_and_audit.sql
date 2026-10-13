DO $$
BEGIN
  CREATE ROLE app_migrator;
EXCEPTION
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE ROLE app_authenticated;
EXCEPTION
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE ROLE app_runtime LOGIN PASSWORD 'local-only-app-password';
EXCEPTION
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;

ALTER ROLE app_migrator
  WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOLOGIN BYPASSRLS;
ALTER ROLE app_authenticated
  WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOLOGIN NOBYPASSRLS;
ALTER ROLE app_runtime
  WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN NOBYPASSRLS
  PASSWORD 'local-only-app-password';
GRANT app_authenticated TO app_runtime;

ALTER TABLE schema_migrations OWNER TO app_migrator;
ALTER TABLE households OWNER TO app_migrator;
ALTER TABLE household_members OWNER TO app_migrator;
ALTER TABLE accounts OWNER TO app_migrator;
ALTER TABLE categories OWNER TO app_migrator;
ALTER TABLE transactions OWNER TO app_migrator;
ALTER TABLE audit_events OWNER TO app_migrator;
ALTER TABLE idempotency_keys OWNER TO app_migrator;

CREATE FUNCTION public.is_active_household_member(target_household_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.household_members AS membership
    JOIN public.households AS household
      ON household.id = membership.household_id
    WHERE membership.household_id = target_household_id
      AND membership.user_id = NULLIF(
        pg_catalog.current_setting('request.jwt.claim.sub', true),
        ''
      )::uuid
      AND membership.status = 'active'
      AND household.deleted_at IS NULL
  )
$$;

CREATE FUNCTION public.is_household_administrator(target_household_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.household_members AS membership
    JOIN public.households AS household
      ON household.id = membership.household_id
    WHERE membership.household_id = target_household_id
      AND membership.user_id = NULLIF(
        pg_catalog.current_setting('request.jwt.claim.sub', true),
        ''
      )::uuid
      AND membership.role = 'administrator'
      AND membership.status = 'active'
      AND household.deleted_at IS NULL
  )
$$;

CREATE FUNCTION public.audit_row_changes()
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
  IF TG_OP = 'DELETE' THEN
    previous_state := pg_catalog.to_jsonb(OLD);
    target_household_id := OLD.household_id;
    target_entity_id := OLD.id;
  ELSE
    subsequent_state := pg_catalog.to_jsonb(NEW);
    target_household_id := NEW.household_id;
    target_entity_id := NEW.id;
    IF TG_OP = 'UPDATE' THEN
      previous_state := pg_catalog.to_jsonb(OLD);
    END IF;
  END IF;

  actor_id := NULLIF(
    pg_catalog.current_setting('request.jwt.claim.sub', true),
    ''
  )::uuid;

  INSERT INTO public.audit_events (
    household_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    previous_state,
    subsequent_state
  ) VALUES (
    target_household_id,
    actor_id,
    TG_OP,
    TG_TABLE_NAME,
    target_entity_id,
    previous_state,
    subsequent_state
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.is_active_household_member(uuid) OWNER TO app_migrator;
ALTER FUNCTION public.is_household_administrator(uuid) OWNER TO app_migrator;
ALTER FUNCTION public.audit_row_changes() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.is_active_household_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_household_administrator(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_row_changes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_household_member(uuid) TO app_authenticated;
GRANT EXECUTE ON FUNCTION public.is_household_administrator(uuid) TO app_authenticated;

GRANT USAGE ON SCHEMA public TO app_authenticated;
GRANT SELECT ON households, household_members, accounts, categories, transactions,
  audit_events, idempotency_keys TO app_authenticated;
GRANT INSERT, UPDATE ON household_members, accounts, categories, transactions
  TO app_authenticated;
GRANT INSERT ON idempotency_keys TO app_authenticated;
REVOKE INSERT, UPDATE, DELETE ON audit_events FROM app_authenticated;
REVOKE DELETE ON households, household_members, accounts, categories, transactions,
  idempotency_keys FROM app_authenticated;

CREATE POLICY households_select_member ON households
  FOR SELECT TO app_authenticated
  USING (deleted_at IS NULL AND public.is_active_household_member(id));

CREATE POLICY household_members_select_member ON household_members
  FOR SELECT TO app_authenticated
  USING (
    public.is_active_household_member(household_id)
    OR public.is_household_administrator(household_id)
  );
CREATE POLICY household_members_insert_administrator ON household_members
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_household_administrator(household_id));
CREATE POLICY household_members_update_administrator ON household_members
  FOR UPDATE TO app_authenticated
  USING (public.is_household_administrator(household_id))
  WITH CHECK (public.is_household_administrator(household_id));

CREATE POLICY accounts_select_member ON accounts
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY accounts_insert_administrator ON accounts
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_household_administrator(household_id));
CREATE POLICY accounts_update_administrator ON accounts
  FOR UPDATE TO app_authenticated
  USING (public.is_household_administrator(household_id))
  WITH CHECK (public.is_household_administrator(household_id));

CREATE POLICY categories_select_member ON categories
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY categories_insert_administrator ON categories
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_household_administrator(household_id));
CREATE POLICY categories_update_administrator ON categories
  FOR UPDATE TO app_authenticated
  USING (public.is_household_administrator(household_id))
  WITH CHECK (public.is_household_administrator(household_id));

CREATE POLICY transactions_select_member ON transactions
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE POLICY transactions_insert_member ON transactions
  FOR INSERT TO app_authenticated
  WITH CHECK (public.is_active_household_member(household_id));
CREATE POLICY transactions_update_member ON transactions
  FOR UPDATE TO app_authenticated
  USING (public.is_active_household_member(household_id))
  WITH CHECK (public.is_active_household_member(household_id));

CREATE POLICY audit_events_select_member ON audit_events
  FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));

CREATE POLICY idempotency_keys_select_actor ON idempotency_keys
  FOR SELECT TO app_authenticated
  USING (
    actor_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    AND public.is_active_household_member(household_id)
  );
CREATE POLICY idempotency_keys_insert_actor ON idempotency_keys
  FOR INSERT TO app_authenticated
  WITH CHECK (
    actor_id = NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    AND public.is_active_household_member(household_id)
  );
ALTER TABLE households ENABLE ROW LEVEL SECURITY;
ALTER TABLE households FORCE ROW LEVEL SECURITY;
ALTER TABLE household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE household_members FORCE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;

CREATE TRIGGER accounts_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON accounts
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER categories_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON categories
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
CREATE TRIGGER transactions_audit_row_changes
  AFTER INSERT OR UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();
