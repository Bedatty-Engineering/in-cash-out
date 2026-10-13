CREATE INDEX CONCURRENTLY IF NOT EXISTS recurrence_occurrences_history_cursor_idx
  ON recurrence_occurrences (household_id, rule_id, occurrence_date, id);
