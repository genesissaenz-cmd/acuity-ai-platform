/** Replit workspace entry point. It deliberately reuses the restricted hosted runtime. */
if (!process.env.REPL_ID || !process.env.REPLIT_DEV_DOMAIN) {
  throw new Error('Replit development startup is available only inside a Replit workspace.');
}
if (process.env.REPLIT_DEPLOYMENT === '1') {
  throw new Error('Use start:hosted for Replit deployments.');
}
if (process.env.ACUITY_DATABASE_TARGET && process.env.ACUITY_DATABASE_TARGET !== 'development') {
  throw new Error('Replit workspace startup is restricted to the development database target.');
}
if (process.env.ACUITY_DATABASE_PROVIDER && process.env.ACUITY_DATABASE_PROVIDER !== 'replit-managed') {
  throw new Error('Replit workspace startup requires the isolated Replit-managed development database.');
}
process.env.ACUITY_RUNTIME_MODE = 'replit-development';
process.env.ACUITY_DATABASE_TARGET = 'development';
process.env.ACUITY_DATABASE_PROVIDER = 'replit-managed';
await import('./hosted.ts');
