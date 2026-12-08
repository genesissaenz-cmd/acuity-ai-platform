import { lifecycleMigration } from './lifecycle-migration.ts';
import { collectionLimitsMigration } from './collection-limits-migration.ts';
import type { DatabaseSync } from 'node:sqlite';

const migrations = [
  { version:1, sql:`
    CREATE TABLE IF NOT EXISTS executions (
      tenant TEXT NOT NULL, actor TEXT NOT NULL, id TEXT NOT NULL,
      started TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (tenant, actor, id)
    );
    CREATE INDEX IF NOT EXISTS execution_tenant_day ON executions(tenant, started);
    CREATE TABLE IF NOT EXISTS knowledge (
      tenant TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL,
      body TEXT NOT NULL, PRIMARY KEY (tenant, id)
    );
    CREATE TABLE IF NOT EXISTS studio_skills (
      tenant TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (tenant, id)
    );
    CREATE TABLE IF NOT EXISTS studio_references (
      tenant TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, value TEXT NOT NULL,
      PRIMARY KEY (tenant, id, version)
    );
    CREATE TABLE IF NOT EXISTS conversations (
      tenant TEXT NOT NULL, actor TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (tenant, actor, id)
    );
    CREATE TABLE IF NOT EXISTS studio_audit (tenant TEXT NOT NULL, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS evaluation_scenarios (
      tenant TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (tenant, id)
    );
    CREATE TABLE IF NOT EXISTS evaluation_results (
      tenant TEXT NOT NULL, id TEXT NOT NULL, scenario TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (tenant, id)
    );
    CREATE INDEX IF NOT EXISTS eval_tenant_scenario ON evaluation_results(tenant, scenario);
  ` },
  { version:2, sql:`
    CREATE TABLE IF NOT EXISTS institutions (id TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS institution_members (
      tenant TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(tenant,id)
    );
    CREATE TABLE IF NOT EXISTS assistant_profiles (
      tenant TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(tenant,id)
    );
    CREATE TABLE IF NOT EXISTS marketing_workflows (
      tenant TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,
      value TEXT NOT NULL,PRIMARY KEY(tenant,id)
    );
  ` },
  { version:3, sql:`
    CREATE TABLE IF NOT EXISTS execution_cancellations (
      tenant TEXT NOT NULL, actor TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (tenant,actor,id)
    );
  ` },
  lifecycleMigration,
  collectionLimitsMigration,
  { version:6, sql:`
    CREATE TABLE IF NOT EXISTS usage_rate_cards (
      id TEXT PRIMARY KEY, provider TEXT NOT NULL, model TEXT NOT NULL, effective_date TEXT NOT NULL,
      input_rate_micros_per_mtok INTEGER NOT NULL CHECK(input_rate_micros_per_mtok>=0),
      output_rate_micros_per_mtok INTEGER NOT NULL CHECK(output_rate_micros_per_mtok>=0), created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS usage_ledger (
      tenant TEXT NOT NULL, subject_hash TEXT NOT NULL, execution TEXT NOT NULL, event_key TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('reservation','usage','release','correction','provider-reported')),
      amount_micros INTEGER NOT NULL, currency TEXT NOT NULL CHECK(currency='USD'), model TEXT NOT NULL, rate_card_id TEXT NOT NULL,
      input_tokens INTEGER NOT NULL CHECK(input_tokens>=0), output_tokens INTEGER NOT NULL CHECK(output_tokens>=0),
      cached_tokens INTEGER NOT NULL CHECK(cached_tokens>=0), rate_date TEXT NOT NULL, occurred_at TEXT NOT NULL,
      reason TEXT CHECK(reason IS NULL OR reason IN ('delayed_usage','provider_retry','unknown_usage_resolution')),
      PRIMARY KEY(tenant,execution,event_key)
    );
    CREATE INDEX IF NOT EXISTS usage_ledger_tenant_time ON usage_ledger(tenant,occurred_at,execution);
    CREATE INDEX IF NOT EXISTS usage_ledger_subject_time ON usage_ledger(tenant,subject_hash,occurred_at,execution);
    CREATE UNIQUE INDEX IF NOT EXISTS usage_ledger_provider_event ON usage_ledger(tenant,event_key) WHERE kind='provider-reported';
    CREATE TRIGGER IF NOT EXISTS usage_ledger_no_update BEFORE UPDATE ON usage_ledger
      BEGIN SELECT RAISE(ABORT,'usage_ledger is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS usage_ledger_no_delete BEFORE DELETE ON usage_ledger
      BEGIN SELECT RAISE(ABORT,'usage_ledger is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS usage_rate_cards_no_update BEFORE UPDATE ON usage_rate_cards
      BEGIN SELECT RAISE(ABORT,'usage_rate_cards are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS usage_rate_cards_no_delete BEFORE DELETE ON usage_rate_cards
      BEGIN SELECT RAISE(ABORT,'usage_rate_cards are immutable'); END;
  ` }
];

export function migrateSqlite(db:DatabaseSync) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('CREATE TABLE IF NOT EXISTS acuity_schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
    const applied = db.prepare('SELECT 1 FROM acuity_schema_migrations WHERE version = ?');
    const record = db.prepare('INSERT INTO acuity_schema_migrations VALUES (?, ?)');
    for (const migration of migrations) {
      if (applied.get(migration.version)) continue;
      db.exec(migration.sql);
      record.run(migration.version,new Date().toISOString());
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
