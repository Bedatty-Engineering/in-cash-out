ALTER TABLE household_income_sources
  ADD COLUMN monthly_gross_amount_cents bigint
    CHECK (monthly_gross_amount_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN monthly_deductions_amount_cents bigint
    CHECK (monthly_deductions_amount_cents BETWEEN 0 AND 9007199254740991),
  ADD COLUMN net_calculation_mode text NOT NULL DEFAULT 'manual'
    CHECK (net_calculation_mode IN ('manual', 'gross_minus_deductions')),
  ADD CONSTRAINT household_income_sources_net_calculation_ck CHECK (
    net_calculation_mode = 'manual'
    OR (
      monthly_gross_amount_cents IS NOT NULL
      AND monthly_net_amount_cents = monthly_gross_amount_cents - COALESCE(monthly_deductions_amount_cents, 0)
    )
  );
