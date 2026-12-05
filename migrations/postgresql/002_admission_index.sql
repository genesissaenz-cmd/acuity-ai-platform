CREATE INDEX execution_active_admission ON executions (tenant, started DESC)
  WHERE (payload ->> 'status') IN ('queued','running');
