ALTER TABLE transactions
  ADD COLUMN payment_method text
  CHECK (payment_method IN ('pix', 'food_benefit_card', 'credit_card', 'other'));

ALTER TABLE transactions
  ADD CONSTRAINT transactions_transfer_requires_pix_method
  CHECK (type <> 'transfer' OR payment_method = 'pix');

CREATE INDEX transactions_household_period_payment_method_idx
  ON transactions (household_id, accounting_period, payment_method)
  WHERE deleted_at IS NULL;
