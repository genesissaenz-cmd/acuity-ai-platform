CREATE TABLE execution_cancellations (
  tenant text NOT NULL,
  actor text NOT NULL,
  id text NOT NULL,
  PRIMARY KEY (tenant, actor, id),
  FOREIGN KEY (tenant, actor, id) REFERENCES executions (tenant, actor, id)
);
