ALTER TABLE food_budget_sources
  ADD COLUMN responsible_party text NOT NULL DEFAULT 'shared'
  CHECK (responsible_party IN ('he', 'she', 'shared'));
