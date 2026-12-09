import { ClerkProvider, OrganizationSwitcher, SignIn, UserButton, useAuth } from '@clerk/react';
import type { ReactNode } from 'react';

const publishableKey=import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

export function ClerkHostedRoot({renderApp}:{renderApp:(organizationId:string)=>ReactNode}) {
  if (!publishableKey) return <main className="clerk-gate"><h1>Authentication is not configured</h1><p>Set the Clerk publishable key for this hosted build.</p></main>;
  return <ClerkProvider publishableKey={publishableKey} signInFallbackRedirectUrl="/">
    <ClerkSessionGate renderApp={renderApp}/>
  </ClerkProvider>;
}

function ClerkSessionGate({renderApp}:{renderApp:(organizationId:string)=>ReactNode}) {
  const {isLoaded,isSignedIn,orgId}=useAuth();
  if (!isLoaded) return <main className="clerk-gate" role="status">Loading sign-in…</main>;
  if (!isSignedIn) return <main className="clerk-gate"><SignIn routing="hash"/></main>;
  if (!orgId) return <main className="clerk-gate"><section>
    <h1>Choose your institution</h1>
    <p>Select an organization you already belong to. Acuity access also requires an active institutional membership.</p>
    <OrganizationSwitcher hidePersonal afterSelectOrganizationUrl="/" afterCreateOrganizationUrl="/"/>
  </section></main>;
  return <>{renderApp(orgId!)}</>;
}

export function ClerkAccountControls() {
  return <div className="clerk-account-controls">
    <OrganizationSwitcher hidePersonal afterSelectOrganizationUrl="/" afterCreateOrganizationUrl="/"/>
    <UserButton />
  </div>;
}
