CREATE TABLE lifecycle_policies (
  tenant text PRIMARY KEY REFERENCES institutions (id),
  value jsonb NOT NULL
);

CREATE INDEX conversation_retention_archive ON conversations (tenant, (value ->> 'archivedAt'))
  WHERE (value ->> 'archivedAt') IS NOT NULL;
CREATE INDEX reference_retention_archive ON studio_references (tenant, (value ->> 'archivedAt'))
  WHERE (value ->> 'status') = 'archived';
CREATE INDEX execution_privacy_sequence ON executions (tenant, sequence);
