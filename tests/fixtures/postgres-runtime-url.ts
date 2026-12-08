export const postgresRuntimeUrl=(value:string|URL)=>{
  const url=new URL(value instanceof URL?value.href:value);
  url.username='acuity_runtime';
  url.password='acuity-local-fixture-test-only-password';
  return url.href;
};
