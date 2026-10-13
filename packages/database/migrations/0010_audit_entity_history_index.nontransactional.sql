CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_events_entity_history_idx
  ON audit_events (household_id, entity_type, entity_id, created_at, id);
