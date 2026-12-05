CREATE TABLE institutions (
  id text PRIMARY KEY, value jsonb NOT NULL
);
CREATE TABLE institution_members (
  tenant text NOT NULL REFERENCES institutions (id),
  id text NOT NULL, value jsonb NOT NULL,
  PRIMARY KEY (tenant, id)
);
CREATE TABLE assistant_profiles (
  tenant text NOT NULL REFERENCES institutions (id),
  id text NOT NULL, value jsonb NOT NULL,
  PRIMARY KEY (tenant, id)
);
CREATE TABLE marketing_workflows (
  tenant text NOT NULL REFERENCES institutions (id),
  id text NOT NULL, revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  value jsonb NOT NULL, PRIMARY KEY (tenant, id)
);
