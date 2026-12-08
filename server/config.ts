import { fileURLToPath } from 'node:url';

export const projectRoot = fileURLToPath(new URL('../',import.meta.url));

export function portNumber(raw:string|undefined,fallback:number) {
  if (raw === undefined) return fallback;
  const port = Number(raw);
  // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- short digit-only port input, followed by an integer range check.
  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) throw new Error('Expected a TCP port from 1 to 65535.');
  return port;
}

export function fixtureConfig(env:NodeJS.ProcessEnv) {
  if (env.NODE_ENV === 'production') throw new Error('Public deployment requires an institutional authentication integration.');
  const host = env.ACUITY_HOST ?? '127.0.0.1';
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('The fixture server requires a loopback host.');
  return { host,port:portNumber(env.PORT,4173),databasePath:env.ACUITY_DB || fileURLToPath(new URL('../data/sandbox.sqlite',import.meta.url)) };
}

export function postgresUsagePseudonymSecret(raw:string|undefined) {
  if (!raw || Buffer.byteLength(raw)<32) throw new Error('PostgreSQL fixture storage requires a stable usage pseudonym secret of at least 32 bytes.');
  return raw;
}

export function postgresTenantContextSecret(raw:string|undefined) {
  if (!raw || Buffer.byteLength(raw)<32) throw new Error('Restricted PostgreSQL runtime requires a tenant-context signing secret of at least 32 bytes.');
  return raw;
}
