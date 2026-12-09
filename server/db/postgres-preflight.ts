import type { Pool } from 'pg';
import { postgresConnectionUrl, type PostgresConnectionMode } from './connection-url.ts';

export type Check={status:'pass'|'fail'|'unverified';detail:string};
export type PreflightReport={databaseVersion:string;currentRole:string;checks:Record<string,Check>};
const result=(ok:boolean,detail:string):Check=>({status:ok?'pass':'fail',detail});

/** Read-only inspection. This function never creates or changes a database object. */
export async function inspectPostgres(pool:Pool,mode:PostgresConnectionMode,pooling:'direct'|'transaction'|'unknown'='unknown'):Promise<PreflightReport> {
  const client=await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const info=await client.query<{version:string;version_num:number;role:string;super:boolean;create_role:boolean;create_db:boolean;login:boolean;inherit:boolean;bypass:boolean;schema:string;schema_owner:string|null;owns_schema:boolean;schema_create:boolean;owner_schema_create:boolean;ssl:boolean;pgcrypto:boolean;pgcrypto_available:boolean;role_names:string[];owner_set:boolean;backup_bypass:boolean}> (`
      SELECT current_setting('server_version') AS version,current_setting('server_version_num')::integer AS version_num,
        r.rolname AS role,r.rolsuper AS super,r.rolcreaterole AS create_role,r.rolcreatedb AS create_db,r.rolcanlogin AS login,
        r.rolinherit AS inherit,r.rolbypassrls AS bypass, COALESCE(current_schema(),'public') AS schema,
        (SELECT rolname FROM pg_roles WHERE oid=n.nspowner) AS schema_owner,
        n.nspowner=(SELECT oid FROM pg_roles WHERE rolname='acuity_db_owner') AS owns_schema,
        has_schema_privilege(r.oid,n.oid,'CREATE') AS schema_create,
        has_schema_privilege('acuity_db_owner',n.oid,'CREATE') AS owner_schema_create,
        COALESCE((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false) AS ssl,
        EXISTS(SELECT 1 FROM pg_extension WHERE extname='pgcrypto') AS pgcrypto,
        EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pgcrypto') AS pgcrypto_available,
        array_to_json(ARRAY(SELECT rolname FROM pg_roles WHERE rolname LIKE 'acuity_%' ORDER BY rolname)) AS role_names,
        pg_has_role(r.oid,'acuity_db_owner','SET') AS owner_set,
        EXISTS(SELECT 1 FROM pg_roles WHERE rolname='acuity_backup' AND rolbypassrls AND rolcanlogin) AS backup_bypass
      FROM pg_roles r LEFT JOIN pg_namespace n ON n.nspname=COALESCE(current_schema(),'public') WHERE r.oid=(SELECT oid FROM pg_roles WHERE rolname=current_user)`);
    const row=info.rows[0];
    if (!row) throw new Error('Database role inspection did not return a current role.');
    const roles=new Set(row.role_names);
    const checkRoles=['acuity_db_owner','acuity_ledger_writer','acuity_runtime','acuity_migrator','acuity_reporting','acuity_backup','acuity_recovery'].every(role=>roles.has(role));
    const migrationReady=row.role==='acuity_migrator' && row.owner_set && row.owner_schema_create && !row.super&&!row.create_db&&!row.create_role&&!row.bypass;
    const checks:Record<string,Check>={
      supportedPostgresVersion:result(row.version_num>=160000,`PostgreSQL ${row.version}; migration 009 requires PostgreSQL 16 or later.`),
      effectiveRole:result(Boolean(row.login)&&!row.super&&!row.bypass,`Current role ${row.role}; login=${row.login}, superuser=${row.super}, BYPASSRLS=${row.bypass}.`),
      roleCreation:result(row.create_role===true||row.super,`Current role may create roles: ${row.create_role||row.super}.`),
      roleMembership:result(checkRoles&&(row.owner_set||row.super),`Required Acuity role names present=${checkRoles}; current role can SET ROLE acuity_db_owner=${row.owner_set||row.super}.`),
      schemaOwnership:row.owns_schema?result(true,`Current schema ${row.schema ?? '(none)'} is owned by acuity_db_owner.`):
        row.owner_schema_create?{status:'unverified',detail:`Schema ${row.schema ?? '(none)'} is owned by ${row.schema_owner??'unknown'}; acuity_db_owner has the explicit CREATE grant required by the migration procedure.`}:
          result(false,`Neither ownership nor CREATE privilege for acuity_db_owner was found on ${row.schema??'(none)'}.`),
      functionAndTriggerCreation:result(row.owner_schema_create,`acuity_db_owner has CREATE on current schema=${row.owner_schema_create}; security-definer and trigger SQL support is available on supported versions.`),
      pgcrypto:result(row.pgcrypto,`pgcrypto installed=${row.pgcrypto}; provider reports extension available=${row.pgcrypto_available}.`),
      rowLevelSecurity:result(row.version_num>=90500,`PostgreSQL ${row.version} supports RLS and FORCE ROW LEVEL SECURITY.`),
      securityDefiner:result(row.version_num>=70300,'PostgreSQL supports SECURITY DEFINER functions; ownership and safe search_path must be verified after migration.'),
      migrationPrerequisites:result(migrationReady,`Migration login is acuity_migrator with owner SET membership and schema CREATE=${migrationReady}.`),
      backupRecoveryRoles:result(roles.has('acuity_backup')&&row.backup_bypass&&roles.has('acuity_recovery'),`Dedicated BYPASSRLS backup and recovery roles exist=${roles.has('acuity_backup')&&row.backup_bypass&&roles.has('acuity_recovery')}; backup credentials, custody and restore rehearsal remain operational checks.`),
      tls:mode==='external'?result(row.ssl,'External database TLS session must be encrypted and certificate-validated (sslmode=verify-full).'):
        mode==='render-internal'?result(row.ssl,'Render internal PostgreSQL TLS is required (sslmode=require); the Render-managed certificate is encrypted but not hostname-validated.'):
        mode==='replit-managed'?{status:'unverified',detail:'Replit documents Helium as private to the app and without SSL; confirm this is the Replit-managed endpoint in the Replit deployment.'}:result(!row.ssl,'Loopback fixture connections do not require TLS.'),
      connectionPooling:pooling==='unknown'?{status:'unverified',detail:'Set ACUITY_PG_POOLING=direct or transaction after checking the selected provider connection endpoint.'}:
        result(true,pooling==='direct'?'Direct connection; bounded node-postgres pooling is configured.':'Transaction pooling is compatible with the current transaction-local tenant context and transaction-scoped advisory locks; hosted validation remains required.'),
      backupAndRecovery:{status:'unverified',detail:'PostgreSQL privileges cannot prove that provider backups are enabled or that a restore is usable. Confirm backup policy, retention, encryption, access custody and perform an isolated restore rehearsal.'}
    };
    if (mode==='replit-managed' && process.env.REPLIT_DEPLOYMENT!=='1') checks.tls=result(false,'Replit-managed connection mode requires REPLIT_DEPLOYMENT=1.');
    if (mode==='external' && !row.ssl) checks.tls=result(false,'External database connection is not encrypted.');
    if (mode==='render-internal' && (process.env.RENDER!=='true'||!process.env.RENDER_SERVICE_ID)) checks.tls=result(false,'Render internal connection mode requires a Render service.');
    checks.migrationPrerequisites=result(migrationReady,`Migration preflight is intended to run as restricted acuity_migrator after bootstrap; schema owner can create objects=${row.owner_schema_create}.`);
    await client.query('ROLLBACK');
    return {databaseVersion:row.version,currentRole:row.role,checks};
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally { client.release(); }
}

export function validatePreflightTarget(value:string|undefined,mode:PostgresConnectionMode,allowRemote=false) {
  if (mode!=='fixture'&&!allowRemote) throw new Error('Remote inspection needs ACUITY_PG_PREFLIGHT_ALLOW_REMOTE=READ_ONLY_ONLY.');
  const connection=postgresConnectionUrl(value,mode);
  if(mode==='external'||mode==='render-internal') {
    const host=new URL(connection.connectionString).hostname.toLowerCase();
    const allowed=(process.env.ACUITY_PG_PREFLIGHT_HOST_ALLOWLIST??'').split(',').map(item=>item.trim().toLowerCase()).filter(Boolean);
    if(!allowed.includes(host)) throw new Error('Preflight host is outside ACUITY_PG_PREFLIGHT_HOST_ALLOWLIST.');
  }
  return connection;
}
