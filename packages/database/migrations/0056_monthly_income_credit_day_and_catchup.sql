ALTER TABLE public.household_income_sources
  ADD COLUMN monthly_credit_day smallint NOT NULL DEFAULT 1
    CHECK (monthly_credit_day BETWEEN 1 AND 31);

CREATE OR REPLACE FUNCTION public.process_monthly_income_sources(target_date date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  month_start date := date_trunc('month', target_date)::date;
  month_last_day date;
  scheduled_date date;
  effective_date date;
  source_row public.household_income_sources%ROWTYPE;
  company_row public.household_income_sources%ROWTYPE;
  account_opening_date date;
  company_opening_date date;
  company_credit_date date;
  created_transaction_id uuid;
  created_transfer_id uuid;
  created_count integer := 0;
BEGIN
  IF target_date IS NULL OR target_date > (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Monthly income credits cannot be processed for a future date' USING ERRCODE = '22023';
  END IF;

  month_last_day := (month_start + interval '1 month - 1 day')::date;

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
    scheduled_date := month_start + LEAST(source_row.monthly_credit_day, extract(day FROM month_last_day)::integer) - 1;
    IF scheduled_date > target_date THEN CONTINUE; END IF;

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
    IF account_opening_date IS NULL THEN CONTINUE; END IF;

    effective_date := GREATEST(scheduled_date, account_opening_date + 1);

    IF source_row.source_kind = 'participant' AND source_row.paying_company_source_id IS NOT NULL THEN
      SELECT company.* INTO company_row
      FROM public.household_income_sources AS company
      WHERE company.household_id = source_row.household_id
        AND company.id = source_row.paying_company_source_id
        AND company.source_kind = 'company' AND company.deleted_at IS NULL
        AND company.account_id IS NOT NULL;
      IF NOT FOUND OR company_row.account_id = source_row.account_id THEN CONTINUE; END IF;

      SELECT opening.as_of_date INTO company_opening_date
      FROM public.accounts AS account
      JOIN public.account_opening_snapshots AS opening
        ON opening.household_id = account.household_id AND opening.account_id = account.id
      WHERE account.household_id = company_row.household_id AND account.id = company_row.account_id
        AND account.active AND account.deleted_at IS NULL AND account.balance_class = 'asset';
      IF company_opening_date IS NULL THEN CONTINUE; END IF;

      SELECT (transaction.settled_at AT TIME ZONE 'America/Sao_Paulo')::date
        INTO company_credit_date
      FROM public.income_source_monthly_credits AS credit
      JOIN public.transactions AS transaction
        ON transaction.household_id = credit.household_id AND transaction.id = credit.transaction_id
      WHERE credit.household_id = source_row.household_id
        AND credit.source_id = company_row.id
        AND credit.competence = month_start
        AND credit.credit_kind = 'income';
      IF company_credit_date IS NULL THEN CONTINUE; END IF;

      effective_date := GREATEST(effective_date, company_opening_date + 1, company_credit_date);
      IF effective_date > target_date THEN CONTINUE; END IF;

      INSERT INTO public.account_transfers (
        household_id, kind, description, amount_cents, competence, effective_date,
        status, source_account_id, destination_account_id
      ) VALUES (
        source_row.household_id, 'asset_transfer', source_row.name,
        source_row.monthly_net_amount_cents, month_start, effective_date,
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
      IF effective_date > target_date THEN CONTINUE; END IF;
      INSERT INTO public.transactions (
        household_id, type, description, amount_cents, accounting_period, due_date,
        settled_at, status, responsible_party, account_id
      ) VALUES (
        source_row.household_id, 'income', source_row.name, source_row.monthly_net_amount_cents,
        month_start, scheduled_date,
        (effective_date::timestamp + interval '12 hours') AT TIME ZONE 'America/Sao_Paulo',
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
