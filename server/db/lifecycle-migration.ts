export const lifecycleMigration={version:4,sql:`
  CREATE TABLE IF NOT EXISTS lifecycle_policies (
    tenant TEXT PRIMARY KEY REFERENCES institutions (id),
    value TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS conversation_retention_archive ON conversations (tenant, json_extract(value,'$.archivedAt'))
    WHERE json_extract(value,'$.archivedAt') IS NOT NULL;
  CREATE INDEX IF NOT EXISTS reference_retention_archive ON studio_references (tenant, json_extract(value,'$.archivedAt'))
    WHERE json_extract(value,'$.status') = 'archived';
`};
