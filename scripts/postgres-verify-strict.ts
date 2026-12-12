import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rejectExternalTestDatabaseConfiguration,startOwnedPostgresTestCluster } from './postgres-test-cluster.ts';
import { assertBrowserScenarioIdentities,assertCompleteBrowser,assertCompleteTap } from './strict-test-report.ts';

const projectRoot=resolve(fileURLToPath(new URL('../',import.meta.url)));
const mode=process.argv[2]??'all';
if(!['all','--postgres-only'].includes(mode))throw new Error('Use no arguments for full strict verification or --postgres-only for the PostgreSQL regression suite.');
rejectExternalTestDatabaseConfiguration(process.env);

const browserTitles=[
  'spatial overview uses authorized capabilities and opens the existing workspace',
  'spatial overview respects reduced motion and the workspace command search opens a skill',
  'overview task composer hands off its draft and domain without starting an execution',
  'spatial framework summary and domain directory use the authorized framework response',
  'personal dashboard shows only returned authorized domains and capabilities',
  'empty authorized scope exposes no domains in the overview or task composer and blocks direct administration navigation',
  'persistent navigation exposes all management destinations at 1440',
  'persistent navigation exposes all management destinations at 1221',
  'persistent navigation exposes all management destinations at 1220',
  'persistent navigation exposes all management destinations at 1024',
  'persistent navigation exposes all management destinations at 1000',
  'persistent navigation exposes all management destinations at 821',
  'persistent navigation exposes all management destinations at 820',
  'persistent navigation exposes all management destinations at 390',
  'persistent navigation exposes all management destinations at 360',
  'search follows visible result order and restores focus when closed',
  'small mobile fallback preserves the heading and directory details',
  'institution and assistant management are connected to Workspace execution',
  'workspace deletion requires a typed identifier and the institution can export approved data',
  'all release modules at 1920px','all release modules at 1440px','all release modules at 1280px',
  'all release modules at 820px','all release modules at 390px',
  'desktop workflow from overview to persisted results and usage',
  'mobile navigation, keyboard focus, and API error feedback',
  'create, validate, test, activate, invoke, revise and roll back a governed skill',
  'evaluation scenarios run as a suite, retain failures and export deterministic results',
  'retries a lost execution response without creating a duplicate',
  'import a governed draft and archive an approved reference from the UI',
  'synthetic marketing campaign reaches referral attribution through its configured assistant'
  ,'the spatial shell and renderer persist across workspace transitions'
  ,'spatial scenes choreograph entry, return, operational navigation and interrupted routes'
  ,'assistant discovery is data-backed and prepares the selected assistant without starting inference'
  ,'persistent ambient lights and compact operational compositions render across route changes'
  ,'authorized capability relationships prepare a task and preserve the directory'
  ,'optical relighting tracks a local pointer and respects reduced motion'
  ,'nucleus reverses an interrupted morph without replacing the renderer'
];
const requiredApplicationTests=['async-security','collection-limits','governance','hosted-postgres','hosted-readiness','lifecycle',
  'observability','postgres-compatibility','postgres-resilience','postgres-security','postgres','provider-security','release',
  'runtime','skill-governance','strict-verification','workflow','institutional-data','particle-targets'].map(name=>`tests/${name}.test.ts`);
const requiredPostgresTests=['postgres-compatibility','postgres-resilience','postgres-security','postgres'].map(name=>`tests/${name}.test.ts`);

const cluster=await startOwnedPostgresTestCluster();
const childEnv:NodeJS.ProcessEnv={PATH:process.env.PATH??'/usr/bin:/bin',...(process.env.HOME?{HOME:process.env.HOME}:{}),
  ...(process.env.TMPDIR?{TMPDIR:process.env.TMPDIR}:{}),LANG:'C',LC_ALL:'C',
  ACUITY_LOCAL_POSTGRES_URL:cluster.databaseUrls.acuity_regression_disposable,
  ACUITY_COLLECTION_POSTGRES_URL:cluster.databaseUrls.acuity_collection_disposable,
  ACUITY_LIFECYCLE_POSTGRES_URL:cluster.databaseUrls.acuity_lifecycle_disposable,
  ACUITY_BROWSER_ADMIN_POSTGRES_URL:cluster.databaseUrls.acuity_browser_disposable,
  ACUITY_BROWSER_POSTGRES_URL:cluster.runtimeUrls.acuity_browser_disposable,
  ACUITY_BROWSER_REPORTING_POSTGRES_URL:cluster.reportingUrls.acuity_browser_disposable,
  ACUITY_HOSTED_TEST_ADMIN_URL:cluster.databaseUrls.acuity_hosted_disposable,
  ACUITY_HOSTED_TEST_RUNTIME_URL:cluster.runtimeHostedUrl,
  ACUITY_HOSTED_TEST_REPORTING_URL:cluster.reportingHostedUrl,
  ACUITY_HOSTED_TEST_CA_CERT:cluster.certificate,NODE_EXTRA_CA_CERTS:cluster.certificate,
  ACUITY_DB_CONTEXT_SECRET:'local hosted runtime database tenant context secret 2026',
  ACUITY_POSTGRES_DISPOSABLE:'1',
  ACUITY_POSTGRES_TEST_CLUSTER_NONCE:cluster.nonce,ACUITY_POSTGRES_TEST_DATA_DIRECTORY:cluster.root,
  ACUITY_POSTGRES_TEST_CLUSTER_PORT:String(cluster.port),ACUITY_POSTGRES_TEST_SYSTEM_IDENTIFIER:cluster.systemIdentifier,
  ACUITY_POSTGRES_TEST_CONTROL_URL:cluster.controlUrl,ACUITY_POSTGRES_TEST_ADMIN_PASSWORD:cluster.adminPassword,
  ACUITY_POSTGRES_TEST_RUNTIME_PASSWORD:cluster.rolePasswords.runtime,
  ACUITY_POSTGRES_TEST_MIGRATOR_PASSWORD:cluster.rolePasswords.migrator,
  ACUITY_POSTGRES_TEST_REPORTING_PASSWORD:cluster.rolePasswords.reporting,
  ACUITY_POSTGRES_TEST_BACKUP_PASSWORD:cluster.rolePasswords.backup,
  ACUITY_POSTGRES_TEST_RECOVERY_PASSWORD:cluster.rolePasswords.recovery};

function redact(value:string) {
  let result=value;
  for(const [key,secret] of Object.entries(childEnv))if(secret&&/(?:URL|PASSWORD|SECRET|NONCE|SYSTEM_IDENTIFIER)/i.test(key))result=result.split(secret).join('[redacted]');
  return result.replace(/\b(?:postgres(?:ql)?):\/\/[^\s/:@]+:[^\s@]+@[^\s/]+/g,'postgresql://[redacted]').slice(-12000);
}
function run(label:string,command:string,args:string[],reporter:'tap'|'browser'='tap') {
  const result=spawnSync(command,args,{cwd:projectRoot,env:childEnv,encoding:'utf8',maxBuffer:40*1024*1024,timeout:180_000});
  if(result.error||result.status!==0){
    process.stderr.write(`\n${label} failed (exit ${String(result.status)}).\n`+redact((result.stdout??'')+(result.stderr??'')));
    throw result.error??new Error(`${label} exited ${result.status}.`);
  }
  const output=result.stdout??'';
  if(reporter==='tap'){
    const summary=assertCompleteTap(label,output);
    process.stdout.write(`${label}: ${summary.passed} passed; 0 failed, 0 skipped.\n`);
    return output;
  }
  const summary=assertCompleteBrowser(label,output,browserTitles.length);
  assertBrowserScenarioIdentities(label,output,browserTitles);
  process.stdout.write(`${label}: ${summary.passed} expected scenarios passed; 0 failed, flaky, interrupted, or skipped.\n`);
  return output;
}

try {
  await cluster.verify();
  const setup=spawnSync(process.execPath,[projectRoot+'/scripts/postgres-test-setup.ts'],
    {cwd:projectRoot,env:childEnv,encoding:'utf8',maxBuffer:8*1024*1024,timeout:180_000});
  if(setup.error||setup.status!==0){
    process.stderr.write('\nOwned-cluster database bootstrap failed (credentials redacted).\n'+redact((setup.stdout??'')+(setup.stderr??'')));
    throw setup.error??new Error('PostgreSQL test bootstrap failed.');
  }
  const setupRows=(setup.stdout??'').trim().split('\n').filter(Boolean).map(line=>{try{return JSON.parse(line) as {fixtureDatabase:string;setup:string};}catch{return null;}});
  if(setupRows.length!==5||setupRows.some(row=>!row||row.setup!=='owned cluster, roles, migrations 001-009, runtime/reporting grants, forced RLS and ledger verified'))
    throw new Error('Harness-owned PostgreSQL setup did not verify all five isolated databases.');
  await cluster.verify();
  process.stdout.write(`Harness-owned PostgreSQL cluster: PostgreSQL 16 verified; ${setupRows.length} isolated databases and migrations 001–009 verified.\n`);

  const testEntries=await readdir(projectRoot+'/tests',{withFileTypes:true});
  const applicationTests=testEntries.filter(entry=>entry.isFile()&&entry.name.endsWith('.test.ts')).map(entry=>'tests/'+entry.name).sort();
  const postgresTests=testEntries.filter(entry=>entry.isFile()&&/^postgres.*\.test\.ts$/.test(entry.name)).map(entry=>'tests/'+entry.name).sort();
  const missingApplication=requiredApplicationTests.filter(name=>!applicationTests.includes(name));
  const missingPostgres=requiredPostgresTests.filter(name=>!postgresTests.includes(name));
  if(missingApplication.length||missingPostgres.length)
    throw new Error(`Mandatory test inventory is incomplete. Missing application tests: ${missingApplication.join(', ')||'none'}; PostgreSQL tests: ${missingPostgres.join(', ')||'none'}.`);
  run('Full application suite on SQLite and PostgreSQL',process.execPath,['--test','--test-concurrency=1','--test-reporter=tap',...applicationTests]);
  run('Native PostgreSQL regression suite',process.execPath,['--test','--test-concurrency=1','--test-reporter=tap',...postgresTests]);
  if(mode==='all'){
    const listing=spawnSync('npm',['run','test:browser','--','--list'],{cwd:projectRoot,env:childEnv,encoding:'utf8',maxBuffer:8*1024*1024,timeout:60_000});
    if(listing.error||listing.status!==0)throw listing.error??new Error('Playwright scenario inventory could not be listed.');
    assertBrowserScenarioIdentities('Playwright scenario inventory',listing.stdout??'',browserTitles);
    run('PostgreSQL browser suite','npm',['run','test:browser','--','--reporter=list'],'browser');
  }
  await cluster.verify();
} finally {await cluster.cleanup();}
