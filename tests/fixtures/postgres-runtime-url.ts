export type PostgresTestRole='runtime'|'migrator'|'reporting'|'backup'|'recovery';

export const postgresTestRolePassword=(role:PostgresTestRole)=>{
  const password=process.env[`ACUITY_POSTGRES_TEST_${role.toUpperCase()}_PASSWORD`];
  if(!password)throw new Error(`Missing harness-generated ${role} test credential.`);
  return password;
};

export const postgresRuntimeUrl=(value:string|URL)=>{
  const url=new URL(value instanceof URL?value.href:value);
  url.username='acuity_runtime';
  url.password=postgresTestRolePassword('runtime');
  return url.href;
};
