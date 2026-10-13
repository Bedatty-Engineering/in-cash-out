ALTER TABLE public.household_income_sources
  ADD COLUMN account_id uuid,
  ADD COLUMN automatic_credit_start_date date;

ALTER TABLE public.household_income_sources
  ADD CONSTRAINT household_income_sources_account_fk
    FOREIGN KEY (household_id, account_id)
    REFERENCES public.accounts (household_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT household_income_sources_credit_start_ck
    CHECK ((account_id IS NULL AND automatic_credit_start_date IS NULL)
        OR (account_id IS NOT NULL AND automatic_credit_start_date IS NOT NULL
            AND extract(day FROM automatic_credit_start_date) = 1));

CREATE INDEX household_income_sources_monthly_credit_idx
  ON public.household_income_sources (automatic_credit_start_date, household_id)
  WHERE deleted_at IS NULL AND account_id IS NOT NULL;

CREATE TABLE public.income_source_monthly_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households (id) ON DELETE RESTRICT,
  source_id uuid NOT NULL,
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),
  credit_kind text NOT NULL CHECK (credit_kind IN ('income', 'salary_transfer')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  account_id uuid NOT NULL,
  transaction_id uuid,
  transfer_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (household_id, id),
  UNIQUE (household_id, source_id, competence),
  CHECK ((credit_kind = 'income' AND transaction_id IS NOT NULL AND transfer_id IS NULL)
      OR (credit_kind = 'salary_transfer' AND transaction_id IS NULL AND transfer_id IS NOT NULL)),
  FOREIGN KEY (household_id, source_id)
    REFERENCES public.household_income_sources (household_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (household_id, account_id)
    REFERENCES public.accounts (household_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (household_id, transaction_id)
    REFERENCES public.transactions (household_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (household_id, transfer_id)
    REFERENCES public.account_transfers (household_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.income_source_monthly_credits OWNER TO app_migrator;
CREATE INDEX income_source_monthly_credits_transaction_idx
  ON public.income_source_monthly_credits (household_id, transaction_id)
  WHERE transaction_id IS NOT NULL;
CREATE INDEX income_source_monthly_credits_transfer_idx
  ON public.income_source_monthly_credits (household_id, transfer_id)
  WHERE transfer_id IS NOT NULL;
ALTER TABLE public.income_source_monthly_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.income_source_monthly_credits FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.income_source_monthly_credits TO app_authenticated;
CREATE POLICY income_source_monthly_credits_select_member
  ON public.income_source_monthly_credits FOR SELECT TO app_authenticated
  USING (public.is_active_household_member(household_id));
CREATE TRIGGER income_source_monthly_credits_audit
  AFTER INSERT ON public.income_source_monthly_credits
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_changes();

CREATE FUNCTION public.process_monthly_income_sources(target_date date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  month_start date := date_trunc('month', target_date)::date;
  source_row public.household_income_sources%ROWTYPE;
  company_row public.household_income_sources%ROWTYPE;
  account_opening_date date;
  company_opening_date date;
  created_transaction_id uuid;
  created_transfer_id uuid;
  created_count integer := 0;
BEGIN
  IF target_date IS NULL OR target_date > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Monthly income credits cannot be processed for a future date' USING ERRCODE = '22023';
  END IF;

  FOR source_row IN
    SELECT source.*
    FROM public.household_income_sources AS source
    WHERE source.deleted_at IS NULL
      AND source.account_id IS NOT NULL
      AND source.automatic_credit_start_date <= month_start
      AND source.monthly_net_amount_cents > 0
      AND month_start <= target_date
    ORDER BY CASE WHEN source.source_kind = 'company' THEN 0 ELSE 1 END,
             source.household_id, source.id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(source_row.household_id::text || ':' || source_row.id::text || ':' || month_start::text, 0)
    );
    IF EXISTS (
      SELECT 1 FROM public.income_source_monthly_credits AS credit
      WHERE credit.household_id = source_row.household_id
        AND credit.source_id = source_row.id AND credit.competence = month_start
    ) THEN
      CONTINUE;
    END IF;

    SELECT opening.as_of_date INTO account_opening_date
    FROM public.accounts AS account
    JOIN public.account_opening_snapshots AS opening
      ON opening.household_id = account.household_id AND opening.account_id = account.id
    WHERE account.household_id = source_row.household_id AND account.id = source_row.account_id
      AND account.active AND account.deleted_at IS NULL AND account.balance_class = 'asset';
    IF account_opening_date IS NULL OR account_opening_date >= month_start THEN
      CONTINUE;
    END IF;

    IF source_row.source_kind = 'participant' AND source_row.paying_company_source_id IS NOT NULL THEN
      SELECT company.* INTO company_row
      FROM public.household_income_sources AS company
      WHERE company.household_id = source_row.household_id
        AND company.id = source_row.paying_company_source_id
        AND company.source_kind = 'company' AND company.deleted_at IS NULL
        AND company.account_id IS NOT NULL;
      IF NOT FOUND THEN CONTINUE; END IF;

      SELECT opening.as_of_date INTO company_opening_date
      FROM public.accounts AS account
      JOIN public.account_opening_snapshots AS opening
        ON opening.household_id = account.household_id AND opening.account_id = account.id
      WHERE account.household_id = company_row.household_id AND account.id = company_row.account_id
        AND account.active AND account.deleted_at IS NULL AND account.balance_class = 'asset';
      IF company_opening_date IS NULL OR company_opening_date >= month_start
         OR company_row.account_id = source_row.account_id THEN
        CONTINUE;
      END IF;

      INSERT INTO public.account_transfers (
        household_id, kind, description, amount_cents, competence, effective_date,
        status, source_account_id, destination_account_id
      ) VALUES (
        source_row.household_id, 'asset_transfer', source_row.name,
        source_row.monthly_net_amount_cents, month_start, month_start,
        'paid', company_row.account_id, source_row.account_id
      ) RETURNING id INTO created_transfer_id;
      INSERT INTO public.income_source_monthly_credits (
        household_id, source_id, competence, credit_kind, amount_cents, account_id, transfer_id
      ) VALUES (
        source_row.household_id, source_row.id, month_start, 'salary_transfer',
        source_row.monthly_net_amount_cents, source_row.account_id, created_transfer_id
      );
      created_count := created_count + 1;
    ELSE
      INSERT INTO public.transactions (
        household_id, type, description, amount_cents, accounting_period, due_date,
        settled_at, status, responsible_party, account_id
      ) VALUES (
        source_row.household_id, 'income', source_row.name, source_row.monthly_net_amount_cents,
        month_start, month_start,
        (month_start::timestamp + interval '12 hours') AT TIME ZONE 'America/Sao_Paulo',
        'paid', 'shared', source_row.account_id
      ) RETURNING id INTO created_transaction_id;
      INSERT INTO public.income_source_monthly_credits (
        household_id, source_id, competence, credit_kind, amount_cents, account_id, transaction_id
      ) VALUES (
        source_row.household_id, source_row.id, month_start, 'income',
        source_row.monthly_net_amount_cents, source_row.account_id, created_transaction_id
      );
      created_count := created_count + 1;
    END IF;
  END LOOP;
  RETURN created_count;
END
$$;

ALTER FUNCTION public.process_monthly_income_sources(date) OWNER TO app_migrator;
REVOKE ALL ON FUNCTION public.process_monthly_income_sources(date) FROM PUBLIC, app_authenticated;
GRANT EXECUTE ON FUNCTION public.process_monthly_income_sources(date) TO app_worker;
