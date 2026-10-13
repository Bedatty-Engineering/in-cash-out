ALTER TABLE household_income_sources
  ADD COLUMN monthly_deduction_items jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(monthly_deduction_items) = 'array');
