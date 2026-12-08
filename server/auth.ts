import type { NextFunction, Request, Response } from 'express';
import { createHmac } from 'node:crypto';
import type { Identity } from './store.ts';

/** Implementations verify a session and map its issuer/subject into an Acuity user ID.
 * Acuity independently resolves this principal's membership and role.
 */
export type Principal = Pick<Identity,'tenant'|'user'> & { fixtureOperator?:boolean };
export interface AuthenticationProvider {
  authenticate(request:Request):Principal|null|Promise<Principal|null>;
  /** Request-signature middleware runs before body parsing when the provider needs it. */
  middleware?:(request:Request,response:Response,next:NextFunction)=>void;
}

export type VerifiedIdentitySession={issuer:string;subject:string;active:boolean};
export type IdentityAdapterOptions={
  trustedIssuers:readonly string[];
  secret:string;
  verifySession:(request:Request)=>Promise<VerifiedIdentitySession|null>;
  resolveMembership:(issuer:string,stableActorId:string,tenantChoice:string|null)=>Promise<Principal|null>;
  middleware:(request:Request,response:Response,next:NextFunction)=>void;
};

/** Identity proof is delegated to the provider SDK; Acuity maps issuer/subject separately from tenant authorization. */
export function verifiedIdentityAdapter(options:IdentityAdapterOptions):AuthenticationProvider {
  if (Buffer.byteLength(options.secret)<32) throw new Error('Identity mapping secret must contain at least 32 bytes.');
  const trusted=new Set(options.trustedIssuers.map(value=>{
    const issuer=new URL(value);
    if (issuer.protocol!=='https:'||issuer.pathname!=='/'||issuer.search||issuer.hash) throw new Error('Trusted identity issuers must be bare HTTPS origins.');
    return issuer.origin;
  }));
  if (!trusted.size) throw new Error('At least one trusted identity issuer is required.');
  return {
    middleware:options.middleware,
    async authenticate(request) {
      const session=await options.verifySession(request);
      if (!session||!session.active||!trusted.has(session.issuer)||!session.subject||session.subject.length>512) return null;
      const stableActorId=createHmac('sha256',options.secret).update(session.issuer+'\0'+session.subject).digest('hex');
      const choice=request.get('x-acuity-tenant');
      if (choice!==undefined&&(choice.length<1||choice.length>256)) return null;
      // The resolver checks an active Acuity membership. A caller-selected tenant is only a lookup hint.
      return options.resolveMembership(session.issuer,stableActorId,choice ?? null);
    }
  };
}
export function fixtureAuthentication(identity:Identity,env:NodeJS.ProcessEnv):AuthenticationProvider {
  if (env.NODE_ENV==='production') throw new Error('Fixture authentication is unavailable in production.');
  const principal={ tenant:identity.tenant,user:identity.user,fixtureOperator:identity.user==='local-operator' };
  return { authenticate:()=>principal };
}
