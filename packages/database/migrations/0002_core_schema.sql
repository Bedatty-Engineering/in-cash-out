CREATE TABLE households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  currency char(3) NOT NULL DEFAULT 'BRL',
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz
);

CREATE TABLE household_members (
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('administrator', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  personal_label text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (household_id, user_id)
);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  type text NOT NULL CHECK (length(btrim(type)) > 0),
  opening_balance_cents bigint NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  UNIQUE (household_id, id)
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  type text NOT NULL CHECK (length(btrim(type)) > 0),
  parent_category_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  UNIQUE (household_id, id),
  CONSTRAINT categories_parent_same_household_fk
    FOREIGN KEY (household_id, parent_category_id)
    REFERENCES categories (household_id, id) ON DELETE RESTRICT
);

CREATE TABLE transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  type text NOT NULL CHECK (type IN ('income', 'expense', 'transfer', 'contribution', 'withdrawal')),
  description text NOT NULL CHECK (length(btrim(description)) > 0),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  accounting_period date NOT NULL CHECK (extract(day FROM accounting_period) = 1),
  due_date date,
  settled_at timestamptz,
  status text NOT NULL CHECK (status IN ('planned', 'pending', 'paid', 'cancelled')),
  responsible_party text NOT NULL CHECK (responsible_party IN ('he', 'she', 'shared')),
  account_id uuid,
  category_id uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  UNIQUE (household_id, id),
  CONSTRAINT transactions_paid_requires_settlement
    CHECK (status <> 'paid' OR settled_at IS NOT NULL),
  CONSTRAINT transactions_account_same_household_fk
    FOREIGN KEY (household_id, account_id)
    REFERENCES accounts (household_id, id) ON DELETE RESTRICT,
  CONSTRAINT transactions_category_same_household_fk
    FOREIGN KEY (household_id, category_id)
    REFERENCES categories (household_id, id) ON DELETE RESTRICT
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  actor_user_id uuid,
  action text NOT NULL CHECK (length(btrim(action)) > 0),
  entity_type text NOT NULL CHECK (length(btrim(entity_type)) > 0),
  entity_id uuid NOT NULL,
  previous_state jsonb,
  subsequent_state jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  operation text NOT NULL CHECK (length(btrim(operation)) > 0),
  key text NOT NULL CHECK (length(btrim(key)) > 0),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  response_status integer NOT NULL CHECK (response_status BETWEEN 100 AND 599),
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, actor_id, operation, key)
);

CREATE INDEX household_members_user_id_idx ON household_members (user_id);
CREATE INDEX accounts_household_active_idx ON accounts (household_id, active) WHERE deleted_at IS NULL;
CREATE INDEX categories_household_type_idx ON categories (household_id, type) WHERE deleted_at IS NULL;
CREATE INDEX transactions_household_period_idx ON transactions (household_id, accounting_period) WHERE deleted_at IS NULL;
CREATE INDEX transactions_household_status_idx ON transactions (household_id, status) WHERE deleted_at IS NULL;
CREATE INDEX audit_events_household_created_idx ON audit_events (household_id, created_at DESC);
