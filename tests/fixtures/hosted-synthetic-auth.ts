import { createHmac } from 'node:crypto';
import type { NextFunction,Request,Response } from 'express';
import { verifiedIdentityAdapter } from '../../server/auth.ts';

const issuer='https://synthetic.identity.test';
const subject='synthetic-hosted-admin';
const identitySecret='local hosted authentication fixture mapping secret only';
const tenant='demo-institution';
const actor=createHmac('sha256',identitySecret).update(issuer+'\0'+subject).digest('hex');

export function createAuthenticationProvider(env:NodeJS.ProcessEnv) {
  if(env.ACUITY_DATABASE_TARGET!=='staging'||env.ACUITY_DATABASE_PROVIDER!=='external'||env.NODE_ENV!=='production') {
    throw new Error('Synthetic hosted identity is restricted to the isolated local staging test.');
  }
  const middleware=(_request:Request,_response:Response,next:NextFunction)=>next();
  return verifiedIdentityAdapter({trustedIssuers:[issuer],secret:identitySecret,middleware,
    verifySession:async request=>request.get('authorization')==='Bearer synthetic-hosted-test-token'
      ? {issuer,subject,active:true}:null,
    resolveMembership:async(candidateIssuer,stableActorId,tenantChoice)=>candidateIssuer===issuer&&stableActorId===actor
      &&(tenantChoice===null||tenantChoice===tenant)?{tenant,user:'local-operator'}:null
  });
}
