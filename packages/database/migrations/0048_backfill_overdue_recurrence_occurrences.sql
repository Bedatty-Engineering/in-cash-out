-- Earlier monthly rules were anchored to the next due date when created after
-- this month's due day. Restore the intended first occurrence for that exact
-- default pattern so the worker can create it as an overdue pending transaction.
WITH rule_dates AS (
  SELECT rule.id,
         timezone('America/Sao_Paulo', rule.created_at)::date AS created_date,
         rule.due_day,
         rule.start_date,
         (date_trunc('month', timezone('America/Sao_Paulo', rule.created_at))::date
           + LEAST(rule.due_day, EXTRACT(day FROM (
             date_trunc('month', timezone('America/Sao_Paulo', rule.created_at)) + interval '1 month - 1 day'
           ))::integer) - 1) AS intended_first_date,
         ((date_trunc('month', timezone('America/Sao_Paulo', rule.created_at)) + interval '1 month')::date
           + LEAST(rule.due_day, EXTRACT(day FROM (
             date_trunc('month', timezone('America/Sao_Paulo', rule.created_at)) + interval '2 months - 1 day'
           ))::integer) - 1) AS legacy_next_date
  FROM public.recurrence_rules AS rule
  WHERE rule.interval_unit = 'month'
    AND rule.deleted_at IS NULL
)
UPDATE public.recurrence_rules AS rule
SET start_date = rule_dates.intended_first_date,
    updated_at = clock_timestamp()
FROM rule_dates
WHERE rule.id = rule_dates.id
  AND rule_dates.intended_first_date < rule_dates.created_date
  AND rule_dates.start_date = rule_dates.legacy_next_date
  AND (rule.end_date IS NULL OR rule.end_date >= rule_dates.intended_first_date);
