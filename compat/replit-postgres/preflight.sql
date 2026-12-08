BEGIN READ ONLY;
SELECT json_build_object(
  'postgresVersion',current_setting('server_version'),
  'currentRole',current_user,
  'currentRoleSuperuser',r.rolsuper,
  'currentRoleCreateRole',r.rolcreaterole,
  'currentRoleCreateDatabase',r.rolcreatedb,
  'currentRoleBypassRls',r.rolbypassrls,
  'currentSchema',current_schema(),
  'currentSchemaCreate',has_schema_privilege(current_user,current_schema(),'CREATE'),
  'pgcryptoInstalled',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pgcrypto'),
  'pgcryptoAvailable',EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pgcrypto'),
  'rlsSupported',current_setting('server_version_num')::integer>=90500,
  'tls',COALESCE((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false),
  'availableRoleCreation',r.rolcreaterole OR r.rolsuper
) AS compatibility;
ROLLBACK;
