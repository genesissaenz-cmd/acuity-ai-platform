/** Fixture and migration tooling may only connect over loopback TCP. */
export function localPostgresUrl(value:string|undefined) {
  let url:URL;
  try { url=new URL(value ?? ''); }
  catch { throw new Error('A loopback PostgreSQL URL is required.'); }
  const parameters=[...url.searchParams];
  if (!['postgres:','postgresql:'].includes(url.protocol)
      || !['127.0.0.1','localhost','[::1]'].includes(url.hostname)
      || !url.port || Number(url.port)<1 || url.hash
      || !/^\/[A-Za-z0-9_-]+$/.test(url.pathname)
      || parameters.length>1
      || parameters.some(([key,option])=>key!=='options' || !/^-c search_path=[a-z_][a-z0-9_]{0,62}$/.test(option))) {
    throw new Error('A loopback PostgreSQL URL with explicit port and database is required.');
  }
  if (url.hostname==='localhost') url.hostname='127.0.0.1';
  return url.href;
}
