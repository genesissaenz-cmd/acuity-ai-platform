BEGIN READ ONLY;
WITH facts AS (
  SELECT current_database() AS database_name,current_setting('server_version') AS version,
    current_setting('server_version_num')::integer AS version_num,current_user AS role_name,
    r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolbypassrls,
    has_schema_privilege(current_user,current_schema(),'CREATE') AS schema_create,
    EXISTS(SELECT 1 FROM pg_extension WHERE extname='pgcrypto') AS pgcrypto_installed,
    EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pgcrypto') AS pgcrypto_available,
    COALESCE((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false) AS tls
  FROM pg_roles r WHERE r.rolname=current_user
)
SELECT json_build_object(
  'status',CASE WHEN version_num<160000 OR (NOT rolsuper AND NOT rolcreaterole) OR NOT schema_create
      OR (NOT pgcrypto_installed AND NOT pgcrypto_available) THEN 'fail'
    WHEN NOT pgcrypto_installed OR NOT tls THEN 'unverified' ELSE 'pass' END,
  'databaseName',database_name,'postgresVersion',version,'currentRole',role_name,
  'roleAttributes',json_build_object('superuser',rolsuper,'createRole',rolcreaterole,'createDatabase',rolcreatedb,'bypassRls',rolbypassrls),
  'checks',json_build_object(
    'postgresVersion',json_build_object('status',CASE WHEN version_num>=160000 THEN 'pass' ELSE 'fail' END,'detail',version),
    'roleCreation',json_build_object('status',CASE WHEN rolsuper OR rolcreaterole THEN 'pass' ELSE 'fail' END,'detail','Role flags show whether role creation may be attempted.'),
    'roleMembership',json_build_object('status',CASE WHEN rolsuper OR rolcreaterole THEN 'unverified' ELSE 'fail' END,'detail','Membership SET and INHERIT rights are target-specific; verify them with an active disposable test.'),
    'schemaCreation',json_build_object('status',CASE WHEN schema_create THEN 'pass' ELSE 'fail' END,'detail','Current role schema CREATE privilege.'),
    'functionAndTriggerCreation',json_build_object('status','unverified','detail','Requires creating objects; the separately gated active test checks this.'),
    'pgcrypto',json_build_object('status',CASE WHEN pgcrypto_installed THEN 'pass' WHEN pgcrypto_available THEN 'unverified' ELSE 'fail' END,
      'detail',format('installed=%s; available=%s',pgcrypto_installed,pgcrypto_available)),
    'rowLevelSecurity',json_build_object('status',CASE WHEN version_num>=90500 THEN 'pass' ELSE 'fail' END,'detail','RLS support by server version.'),
    'forcedRowLevelSecurity',json_build_object('status',CASE WHEN version_num>=90500 THEN 'pass' ELSE 'fail' END,'detail','FORCE ROW LEVEL SECURITY support by server version.'),
    'securityDefiner',json_build_object('status',CASE WHEN version_num>=70300 THEN 'pass' ELSE 'fail' END,'detail','SECURITY DEFINER support by server version.'),
    'migrationPrerequisites',json_build_object('status','unverified','detail','Role separation, migration history, owner grants and application schema need the application-side verifier.'),
    'backupAndRecovery',json_build_object('status','unverified','detail','Provider backup policy, credential custody and restore require operator verification.'),
    'tls',json_build_object('status',CASE WHEN tls THEN 'pass' ELSE 'unverified' END,'detail',format('TLS session established=%s; provider policy determines the requirement.',tls)),
    'connectionPooling',json_build_object('status','unverified','detail','Confirm direct or transaction pooling and run provider-specific transaction tests.')
  )
) AS compatibility FROM facts;
ROLLBACK;
