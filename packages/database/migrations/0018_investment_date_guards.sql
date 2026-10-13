CREATE FUNCTION public.reject_future_investment_opening()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.as_of_date > (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Investment opening dates cannot be in the future' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.reject_future_investment_movement()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.movement_date > (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Investment movement dates cannot be in the future' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION public.reject_future_investment_opening() OWNER TO app_migrator;
ALTER FUNCTION public.reject_future_investment_movement() OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.reject_future_investment_opening() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reject_future_investment_movement() FROM PUBLIC;

CREATE TRIGGER investment_openings_reject_future_date
  BEFORE INSERT ON investment_openings
  FOR EACH ROW EXECUTE FUNCTION public.reject_future_investment_opening();
CREATE TRIGGER investment_movements_reject_future_date
  BEFORE INSERT ON investment_movements
  FOR EACH ROW EXECUTE FUNCTION public.reject_future_investment_movement();
