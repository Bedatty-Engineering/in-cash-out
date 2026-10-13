ALTER TABLE recurrence_occurrences
  ADD COLUMN cancellation_reason_code text,
  ADD COLUMN cancelled_by_user_id uuid,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN previous_rule_snapshot jsonb,
  ADD CONSTRAINT recurrence_occurrences_cancellation_fields_check CHECK (
    (cancellation_reason_code IS NULL AND cancelled_by_user_id IS NULL AND cancelled_at IS NULL AND previous_rule_snapshot IS NULL)
    OR
    (cancellation_reason_code = 'superseded_by_recurrence_change'
      AND cancelled_by_user_id IS NOT NULL AND cancelled_at IS NOT NULL AND previous_rule_snapshot IS NOT NULL)
  );
