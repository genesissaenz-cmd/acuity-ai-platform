-- Append-only token-metering and reservation ledger. Amounts are integer USD microdollars;
-- this is not provider-reported billing or an invoice ledger.
CREATE TABLE usage_ledger (
  tenant text NOT NULL,
  subject_hash text NOT NULL,
  execution text NOT NULL,
  event_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('reservation','usage','release','correction','provider-reported')),
  amount_micros bigint NOT NULL,
  currency text NOT NULL CHECK (currency = 'USD'),
  model text NOT NULL,
  rate_card_id text NOT NULL,
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL CHECK (output_tokens >= 0),
  cached_tokens integer NOT NULL CHECK (cached_tokens >= 0),
  rate_date date NOT NULL,
  occurred_at timestamptz NOT NULL,
  reason text CHECK (reason IS NULL OR reason IN ('delayed_usage','provider_retry','unknown_usage_resolution')),
  PRIMARY KEY (tenant, execution, event_key)
);
CREATE INDEX usage_ledger_tenant_time ON usage_ledger (tenant, occurred_at, execution);
CREATE INDEX usage_ledger_subject_time ON usage_ledger (tenant, subject_hash, occurred_at, execution);
CREATE UNIQUE INDEX usage_ledger_provider_event ON usage_ledger (tenant,event_key) WHERE kind='provider-reported';
CREATE TABLE usage_rate_cards (
  id text PRIMARY KEY,
  provider text NOT NULL,
  model text NOT NULL,
  effective_date date NOT NULL,
  input_rate_micros_per_mtok bigint NOT NULL CHECK (input_rate_micros_per_mtok >= 0),
  output_rate_micros_per_mtok bigint NOT NULL CHECK (output_rate_micros_per_mtok >= 0),
  created_at timestamptz NOT NULL
);
REVOKE UPDATE, DELETE, TRUNCATE ON usage_ledger FROM PUBLIC;
REVOKE UPDATE, DELETE, TRUNCATE ON usage_rate_cards FROM PUBLIC;
CREATE FUNCTION reject_usage_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'usage_ledger is append-only';
END;
$$;
CREATE TRIGGER usage_ledger_append_only BEFORE UPDATE OR DELETE ON usage_ledger
  FOR EACH ROW EXECUTE FUNCTION reject_usage_ledger_mutation();
CREATE TRIGGER usage_ledger_no_truncate BEFORE TRUNCATE ON usage_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION reject_usage_ledger_mutation();
CREATE TRIGGER usage_rate_cards_immutable BEFORE UPDATE OR DELETE ON usage_rate_cards
  FOR EACH ROW EXECUTE FUNCTION reject_usage_ledger_mutation();
CREATE TRIGGER usage_rate_cards_no_truncate BEFORE TRUNCATE ON usage_rate_cards
  FOR EACH STATEMENT EXECUTE FUNCTION reject_usage_ledger_mutation();
