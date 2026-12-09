import { localPostgresUrl } from './local-url.ts';

export type PostgresConnectionMode = 'fixture' | 'replit-managed' | 'external' | 'render-internal';

/** Keep local fixture URLs loopback-only. Hosted external URLs require certificate validation. */
export function postgresConnectionUrl(value:string|undefined,mode:PostgresConnectionMode) {
  if (mode==='fixture') return {connectionString:localPostgresUrl(value),ssl:false as const};
  let url:URL;
  try { url=new URL(value ?? ''); } catch { throw new Error('A PostgreSQL connection URL is required.'); }
  if (!['postgres:','postgresql:'].includes(url.protocol) || !url.hostname || !url.password
      || url.hash || !/^\/[A-Za-z0-9_-]+$/.test(url.pathname)) throw new Error('Invalid PostgreSQL connection URL.');
  if (mode==='replit-managed') {
    // Replit documents its current Helium database as private to the app and not using SSL.
    // This mode is selected only by the hosted config after validating the Replit deployment marker.
    if (url.search || url.hostname==='localhost' || url.hostname==='127.0.0.1') {
      throw new Error('Replit-managed PostgreSQL must use the platform connection URL without local or SSL overrides.');
    }
    return {connectionString:url.href,ssl:false as const};
  }
  if (mode==='render-internal') {
    const parameters=[...url.searchParams];
    if (!url.hostname.toLowerCase().endsWith('.render.com') || parameters.length!==1
        || parameters[0][0]!=='sslmode' || parameters[0][1]!=='require') {
      throw new Error('Render PostgreSQL requires an internal Render hostname and sslmode=require.');
    }
    // Render's private database endpoint uses a Render-managed certificate that
    // cannot be checked with verify-full. `require` still rejects plaintext.
    return {connectionString:url.href};
  }
  const parameters=[...url.searchParams];
  if(parameters.length!==1||parameters[0][0]!=='sslmode'||parameters[0][1]!=='verify-full') {
    throw new Error('External PostgreSQL requires only sslmode=verify-full with certificate validation.');
  }
  // pg honors the sslmode and validates the certificate and hostname using the system CA store.
  return {connectionString:url.href};
}
