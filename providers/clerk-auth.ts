import { clerkMiddleware, getAuth } from '@clerk/express';
import type { AuthenticationProvider } from '../server/auth.ts';

/**
 * Clerk proves the user's session and active organization. Acuity still checks
 * that the (organization, user) pair has an active institutional membership
 * and resolves the role from its own database.
 */
export function createAuthenticationProvider(env:NodeJS.ProcessEnv):AuthenticationProvider {
  const publishableKey=env.CLERK_PUBLISHABLE_KEY;
  const secretKey=env.CLERK_SECRET_KEY;
  const publicOrigin=env.ACUITY_PUBLIC_ORIGIN;
  if (!publishableKey || !secretKey) throw new Error('Clerk publishable and secret keys are required.');
  if (!publicOrigin) throw new Error('ACUITY_PUBLIC_ORIGIN is required for Clerk authorized parties.');
  const origin=new URL(publicOrigin);
  if (origin.protocol!=='https:' || origin.pathname!=='/' || origin.search || origin.hash) {
    throw new Error('Clerk requires ACUITY_PUBLIC_ORIGIN to be a bare HTTPS origin.');
  }
  const middleware=clerkMiddleware({publishableKey,secretKey,authorizedParties:[origin.origin]});
  return {
    middleware,
    authenticate(request) {
      const auth=getAuth(request);
      if (!auth.isAuthenticated || !auth.userId || !auth.orgId) return null;
      return {tenant:auth.orgId,user:auth.userId};
    }
  };
}
