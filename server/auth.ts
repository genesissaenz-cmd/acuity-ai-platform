import type { Request } from 'express';
import type { Identity } from './store.ts';

/** Implementations verify a session and map its issuer/subject into an Acuity user ID.
 * Acuity independently resolves this principal's membership and role.
 */
export type Principal = Pick<Identity,'tenant'|'user'> & { fixtureOperator?:boolean };
export interface AuthenticationProvider {
  authenticate(request:Request):Principal|null|Promise<Principal|null>;
}
export function fixtureAuthentication(identity:Identity,env:NodeJS.ProcessEnv):AuthenticationProvider {
  if (env.NODE_ENV==='production') throw new Error('Fixture authentication is unavailable in production.');
  const principal={ tenant:identity.tenant,user:identity.user,fixtureOperator:identity.user==='local-operator' };
  return { authenticate:()=>principal };
}
