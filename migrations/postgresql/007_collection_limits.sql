-- Bounded lookups and shared, short-window mutation accounting.
CREATE TABLE request_quotas (
  tenant text NOT NULL,
  actor text NOT NULL,
  window_start bigint NOT NULL,
  used integer NOT NULL CHECK (used > 0),
  PRIMARY KEY(tenant, actor)
);
CREATE INDEX conversations_actor_sequence ON conversations(tenant, actor, sequence DESC);
CREATE INDEX evaluation_scenario_sequence ON evaluation_scenarios(tenant, sequence DESC);
CREATE INDEX evaluation_results_sequence ON evaluation_results(tenant, sequence DESC);
CREATE INDEX evaluation_results_scenario_sequence ON evaluation_results(tenant, scenario, sequence DESC);
CREATE INDEX execution_usage_page ON executions(tenant, started DESC, sequence DESC);
