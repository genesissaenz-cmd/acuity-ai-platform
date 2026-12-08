import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { inspectPostgres } from '../server/db/postgres-preflight.ts';
import { postgresTestRolePassword } from './fixtures/postgres-runtime-url.ts';

const base=process.env.ACUITY_LOCAL_POSTGRES_URL;
test('read-only PostgreSQL preflight passes for migrator and flags deliberately restricted runtime capabilities',
  {skip:!base?'Set ACUITY_LOCAL_POSTGRES_URL to exercise PostgreSQL compatibility preflight.':false},async t=>{
  const migrationUrl=new URL(localPostgresUrl(base));
  migrationUrl.username='acuity_migrator';migrationUrl.password=postgresTestRolePassword('migrator');
  const migration=new Pool({connectionString:migrationUrl.href,max:1});
  t.after(()=>migration.end());
  const before=(await migration.query('SELECT count(*)::integer AS roles FROM pg_roles')).rows[0].roles;
  const suitable=await inspectPostgres(migration,'fixture','direct');
  const after=(await migration.query('SELECT count(*)::integer AS roles FROM pg_roles')).rows[0].roles;
  assert.equal(before,after);
  assert.equal(suitable.currentRole,'acuity_migrator');
  assert.equal(suitable.checks.supportedPostgresVersion.status,'pass');
  assert.equal(suitable.checks.effectiveRole.status,'pass');
  assert.equal(suitable.checks.roleMembership.status,'pass');
  assert.equal(suitable.checks.functionAndTriggerCreation.status,'pass');
  assert.equal(suitable.checks.pgcrypto.status,'pass');
  assert.equal(suitable.checks.migrationPrerequisites.status,'pass');
  assert.equal(suitable.checks.connectionPooling.status,'pass');
  const runtimeUrl=new URL(migrationUrl.href);runtimeUrl.username='acuity_runtime';runtimeUrl.password=postgresTestRolePassword('runtime');
  const runtime=new Pool({connectionString:runtimeUrl.href,max:1});
  t.after(()=>runtime.end());
  const restricted=await inspectPostgres(runtime,'fixture','direct');
  assert.equal(restricted.currentRole,'acuity_runtime');
  assert.equal(restricted.checks.effectiveRole.status,'pass');
  assert.equal(restricted.checks.roleCreation.status,'fail');
  assert.equal(restricted.checks.roleMembership.status,'fail');
  assert.equal(restricted.checks.migrationPrerequisites.status,'fail');
});
