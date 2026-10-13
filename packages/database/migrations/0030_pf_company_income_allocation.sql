ALTER TABLE household_income_sources
  ADD COLUMN paying_company_source_id uuid;

ALTER TABLE household_income_sources
  ADD CONSTRAINT household_income_sources_paying_company_fk
  FOREIGN KEY (household_id, paying_company_source_id)
  REFERENCES household_income_sources (household_id, id)
  ON DELETE RESTRICT;

CREATE INDEX household_income_sources_paying_company_idx
  ON household_income_sources (household_id, paying_company_source_id)
  WHERE paying_company_source_id IS NOT NULL AND deleted_at IS NULL;

CREATE FUNCTION public.validate_income_source_paying_company()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF NEW.paying_company_source_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.source_kind <> 'participant' THEN
    RAISE EXCEPTION 'Only participant income sources may link to a paying company' USING ERRCODE = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.household_income_sources AS company
    WHERE company.household_id = NEW.household_id
      AND company.id = NEW.paying_company_source_id
      AND company.source_kind = 'company'
      AND company.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Paying company must be an active company source in the same household' USING ERRCODE = '23503';
  END IF;

  RETURN NEW;
END
$$;

ALTER FUNCTION public.validate_income_source_paying_company() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.validate_income_source_paying_company() FROM PUBLIC;

CREATE TRIGGER household_income_sources_paying_company_validate
  BEFORE INSERT OR UPDATE OF source_kind, household_id, paying_company_source_id
  ON household_income_sources
  FOR EACH ROW EXECUTE FUNCTION public.validate_income_source_paying_company();
