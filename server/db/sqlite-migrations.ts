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
  collectionLimitsMigration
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
