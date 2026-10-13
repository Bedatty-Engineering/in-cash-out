CREATE OR REPLACE FUNCTION public.validate_investment_daily_balances()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  opening_balance bigint;
  prior_delta numeric;
  invalid_balance boolean;
BEGIN
  SELECT balance_cents INTO opening_balance
  FROM public.investment_openings
  WHERE household_id = NEW.household_id
  FOR UPDATE;

  SELECT COALESCE(sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END), 0)::numeric
  INTO prior_delta
  FROM public.investment_movements
  WHERE household_id = NEW.household_id AND status = 'completed'
    AND movement_date < NEW.movement_date;

  WITH daily_changes AS (
    SELECT movement_date,
      sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END)::numeric AS delta
    FROM public.investment_movements
    WHERE household_id = NEW.household_id AND status = 'completed'
      AND movement_date >= NEW.movement_date
    GROUP BY movement_date
  ), daily_balances AS (
    SELECT opening_balance::numeric + prior_delta + sum(delta) OVER (ORDER BY movement_date) AS closing_balance
    FROM daily_changes
  )
  SELECT EXISTS (
    SELECT 1 FROM daily_balances
    WHERE closing_balance < 0 OR closing_balance > 9007199254740991
  ) INTO invalid_balance;

  IF invalid_balance THEN
    RAISE EXCEPTION 'Investment daily closing balance is negative or unsafe' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
