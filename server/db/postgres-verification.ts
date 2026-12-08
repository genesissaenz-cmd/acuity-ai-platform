import type { Pool } from 'pg';

const tenantTables=['institutions','lifecycle_policies','institution_members','assistant_profiles','marketing_workflows','executions',
  'execution_cancellations','knowledge','studio_skills','studio_references','conversations','studio_audit','evaluation_scenarios',
  'evaluation_results','request_quotas','usage_ledger'];

/** Read-only release guard for the security invariants that application startup depends on. */
export async function verifyPostgresSecurity(pool:Pool,expectedRole:'acuity_runtime'|'acuity_reporting') {
  const client=await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const role=(await client.query<{version:number;role:string;super:boolean;bypass:boolean;create_role:boolean;create_db:boolean;schema_create:boolean;inherit:boolean;login:boolean}>(`
      SELECT current_setting('server_version_num')::integer AS version,current_user AS role,r.rolsuper AS super,
        r.rolbypassrls AS bypass,r.rolcreaterole AS create_role,r.rolcreatedb AS create_db,r.rolinherit AS inherit,r.rolcanlogin AS login,
        has_schema_privilege(current_user,current_schema(),'CREATE') AS schema_create
      FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
    if (!role||role.version<160000||role.role!==expectedRole||role.super||role.bypass||role.create_role||role.create_db||role.schema_create||role.inherit||!role.login) {
      throw new Error(`PostgreSQL ${expectedRole} role security check failed.`);
    }
    if (!(await client.query("SELECT to_regclass('acuity_schema_migrations') IS NOT NULL AS present")).rows[0]?.present) {
      throw new Error('PostgreSQL migration ledger is missing. Run the explicit migration command.');
    }
    if(expectedRole==='acuity_reporting') {
      const grants=(await client.query<{canRead:boolean;canInsert:boolean;canUpdate:boolean;canDelete:boolean;canTruncate:boolean}>(`
        SELECT has_table_privilege(current_user,'usage_ledger','SELECT') AS "canRead",
          has_table_privilege(current_user,'usage_ledger','INSERT') AS "canInsert",
          has_table_privilege(current_user,'usage_ledger','UPDATE') AS "canUpdate",
          has_table_privilege(current_user,'usage_ledger','DELETE') AS "canDelete",
          has_table_privilege(current_user,'usage_ledger','TRUNCATE') AS "canTruncate"`)).rows[0];
      if(!grants.canRead||grants.canInsert||grants.canUpdate||grants.canDelete||grants.canTruncate) throw new Error('PostgreSQL reporting grants are not read-only.');
    }
    if (expectedRole==='acuity_runtime') {
      const rows=(await client.query<{name:string;rls:boolean;forced:boolean;policy:boolean}>(`
        SELECT c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS forced,
          EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='acuity_tenant_scope') AS policy
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=current_schema() AND c.relname=ANY($1) AND c.relkind IN ('r','p')`,[tenantTables])).rows;
      const protectedTables=new Set(rows.filter(row=>row.rls&&row.forced&&row.policy).map(row=>row.name));
      if (tenantTables.some(name=>!protectedTables.has(name))) throw new Error('PostgreSQL tenant tables are missing forced RLS or tenant policy.');
      const ledger=(await client.query<{canInsert:boolean;canUpdate:boolean;canDelete:boolean;canTruncate:boolean;append:boolean;immutable:number;definer:boolean}>(`
        SELECT has_table_privilege(current_user,'usage_ledger','INSERT') AS "canInsert",
          has_table_privilege(current_user,'usage_ledger','UPDATE') AS "canUpdate",
          has_table_privilege(current_user,'usage_ledger','DELETE') AS "canDelete",
          has_table_privilege(current_user,'usage_ledger','TRUNCATE') AS "canTruncate",
          has_function_privilege(current_user,'acuity_append_usage_event(text,text,text,text,text,bigint,text,text,text,integer,integer,integer,date,timestamptz,text,bigint,bigint)','EXECUTE') AS append,
          (SELECT count(*)::integer FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relname='usage_ledger' AND NOT t.tgisinternal AND t.tgenabled<>'D') AS immutable,
          EXISTS(SELECT 1 FROM pg_proc p WHERE p.proname='acuity_append_usage_event' AND p.prosecdef) AS definer`)).rows[0];
      if (ledger.canInsert||ledger.canUpdate||ledger.canDelete||ledger.canTruncate||!ledger.append||ledger.immutable<2||!ledger.definer) {
        throw new Error('PostgreSQL ledger privileges, append function, or immutable triggers failed verification.');
      }
      const tenantFn=(await client.query<{definers:number;context_secret:boolean;active_tenants:boolean}>(`
        SELECT (SELECT count(*)::integer FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname='acuity_private' AND p.proname IN ('tenant_allowed','set_tenant_context','execution_exists') AND p.prosecdef) AS definers,
          has_function_privilege(current_user,'acuity_private.set_tenant_context(text,text,text)','EXECUTE') AS context_secret,
          has_function_privilege(current_user,'acuity_active_tenants()','EXECUTE') AS active_tenants`)).rows[0];
      if (tenantFn.definers!==3||!tenantFn.context_secret||!tenantFn.active_tenants) throw new Error('PostgreSQL signed tenant context functions failed verification.');
    }
    await client.query('ROLLBACK');
    return {status:'pass' as const,role:expectedRole,migrationLedgerPresent:true,tenantIsolation:expectedRole==='acuity_runtime',ledgerControls:expectedRole==='acuity_runtime'};
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally { client.release(); }
}
