BEGIN;

-- Local-first contract. Production authentication and app queries are a separate adapter.
CREATE TABLE acuity_schema_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE executions (
  tenant text NOT NULL,
  actor text NOT NULL,
  id text NOT NULL,
  started timestamptz NOT NULL,
  payload jsonb NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  PRIMARY KEY (tenant, actor, id)
);
CREATE INDEX execution_tenant_day ON executions (tenant, started);
CREATE INDEX execution_actor_history ON executions (tenant, actor, started DESC, sequence DESC);
CREATE INDEX execution_conversation_history ON executions
  (tenant, actor, (payload ->> 'conversationId'), started DESC, sequence DESC);

CREATE TABLE knowledge (
  tenant text NOT NULL, id text NOT NULL, title text NOT NULL,
  kind text NOT NULL, body text NOT NULL,
  PRIMARY KEY (tenant, id)
);
CREATE TABLE studio_skills (
  tenant text NOT NULL, id text NOT NULL, value jsonb NOT NULL,
  PRIMARY KEY (tenant, id)
);
CREATE TABLE studio_references (
  tenant text NOT NULL, id text NOT NULL, version integer NOT NULL, value jsonb NOT NULL,
  PRIMARY KEY (tenant, id, version)
);
CREATE TABLE conversations (
  tenant text NOT NULL, actor text NOT NULL, id text NOT NULL, value jsonb NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  PRIMARY KEY (tenant, actor, id)
);
CREATE TABLE studio_audit (
  tenant text NOT NULL, value jsonb NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
CREATE INDEX studio_audit_tenant_sequence ON studio_audit (tenant, sequence DESC);

CREATE TABLE evaluation_scenarios (
  tenant text NOT NULL, id text NOT NULL, value jsonb NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  PRIMARY KEY (tenant, id)
);
CREATE TABLE evaluation_results (
  tenant text NOT NULL, id text NOT NULL, scenario text NOT NULL, value jsonb NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  PRIMARY KEY (tenant, id),
  FOREIGN KEY (tenant, scenario) REFERENCES evaluation_scenarios (tenant, id)
);
CREATE INDEX eval_tenant_scenario ON evaluation_results (tenant, scenario);

INSERT INTO acuity_schema_migrations (version) VALUES (1);
COMMIT;
