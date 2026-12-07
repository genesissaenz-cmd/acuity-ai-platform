export const collectionLimitsMigration = {version:5,sql:`
  CREATE TABLE IF NOT EXISTS request_quotas (
    tenant TEXT NOT NULL,
    actor TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    used INTEGER NOT NULL CHECK (used > 0),
    PRIMARY KEY(tenant, actor)
  );
  CREATE INDEX IF NOT EXISTS conversations_actor_page ON conversations(tenant, actor);
  CREATE INDEX IF NOT EXISTS studio_audit_tenant_page ON studio_audit(tenant);
  CREATE INDEX IF NOT EXISTS evaluation_scenarios_tenant_page ON evaluation_scenarios(tenant);
  CREATE INDEX IF NOT EXISTS evaluation_results_tenant_page ON evaluation_results(tenant);
  CREATE INDEX IF NOT EXISTS execution_actor_page ON executions(tenant, actor, started DESC);
  CREATE INDEX IF NOT EXISTS execution_conversation_page ON executions
    (tenant, actor, json_extract(payload,'$.conversationId'), started DESC);
`};
