import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { assertCompleteBrowser,assertCompleteTap } from './strict-test-report.ts';

const projectRoot=resolve(fileURLToPath(new URL('../',import.meta.url)));
const required=['ACUITY_LOCAL_POSTGRES_URL','ACUITY_COLLECTION_POSTGRES_URL','ACUITY_LIFECYCLE_POSTGRES_URL',
  'ACUITY_BROWSER_ADMIN_POSTGRES_URL','ACUITY_BROWSER_POSTGRES_URL','ACUITY_BROWSER_REPORTING_POSTGRES_URL',
  'ACUITY_HOSTED_TEST_ADMIN_URL','ACUITY_HOSTED_TEST_RUNTIME_URL','ACUITY_HOSTED_TEST_REPORTING_URL','ACUITY_HOSTED_TEST_CA_CERT'];
const missing=required.filter(key=>!process.env[key]);
if(missing.length)throw new Error('Strict PostgreSQL verification needs: '+missing.join(', '));
if(process.env.ACUITY_POSTGRES_DISPOSABLE!=='1'||process.env.ACUITY_POSTGRES_TEST_CONFIRMATION!=='I_APPROVE_LOCAL_DISPOSABLE_POSTGRES') {
  throw new Error('Strict PostgreSQL verification requires disposable-database opt-in and ACUITY_POSTGRES_TEST_CONFIRMATION=I_APPROVE_LOCAL_DISPOSABLE_POSTGRES.');
}
const adminKeys=['ACUITY_LOCAL_POSTGRES_URL','ACUITY_COLLECTION_POSTGRES_URL','ACUITY_LIFECYCLE_POSTGRES_URL',
  'ACUITY_BROWSER_ADMIN_POSTGRES_URL','ACUITY_HOSTED_TEST_ADMIN_URL'];
const names=new Set<string>();
for(const key of adminKeys){
  const url=new URL(localPostgresUrl(process.env[key]));
  const database=decodeURIComponent(url.pathname.slice(1));
  if(!/(?:^|[._-])disposable(?:[._-]|$)/i.test(database))throw new Error(`${key} must target an explicitly named disposable local database.`);
  if(names.has(database))throw new Error('Each PostgreSQL test area must use its own database.');
  names.add(database);
}
for(const key of ['ACUITY_BROWSER_POSTGRES_URL','ACUITY_BROWSER_REPORTING_POSTGRES_URL']){
  const url=new URL(localPostgresUrl(process.env[key]));
  if(!names.has(decodeURIComponent(url.pathname.slice(1))))throw new Error(`${key} must target the dedicated browser disposable database.`);
}
const hostedAdmin=new URL(localPostgresUrl(process.env.ACUITY_HOSTED_TEST_ADMIN_URL));
for(const [key,role] of [['ACUITY_HOSTED_TEST_RUNTIME_URL','acuity_runtime'],['ACUITY_HOSTED_TEST_REPORTING_URL','acuity_reporting']] as const){
  const url=new URL(process.env[key]!);
  if(url.protocol!=='postgresql:'&&url.protocol!=='postgres:')throw new Error(`${key} must be a PostgreSQL URL.`);
  if(url.hostname!=='localhost'||url.searchParams.get('sslmode')!=='verify-full'||decodeURIComponent(url.pathname)!==hostedAdmin.pathname
    ||decodeURIComponent(url.username)!==role||!url.password)throw new Error(`${key} must use the isolated hosted-test role, database and verified TLS URL.`);
}
if(process.env.ACUITY_HOSTED_TEST_CA_CERT!==process.env.NODE_EXTRA_CA_CERTS||!existsSync(process.env.ACUITY_HOSTED_TEST_CA_CERT)) {
  throw new Error('Set NODE_EXTRA_CA_CERTS and ACUITY_HOSTED_TEST_CA_CERT to the local database test CA file.');
}
const env={...process.env,ACUITY_DB_CONTEXT_SECRET:'local hosted runtime database tenant context secret 2026',
  ACUITY_POSTGRES_DISPOSABLE:'1',NODE_EXTRA_CA_CERTS:process.env.ACUITY_HOSTED_TEST_CA_CERT};
function run(label:string,command:string,args:string[],reporter:'tap'|'playwright'='tap'){
  const result=spawnSync(command,args,{cwd:projectRoot,env,encoding:'utf8',maxBuffer:40*1024*1024,timeout:180_000});
  if(result.error||result.status!==0){
    process.stderr.write(`\n${label} failed\n`+(result.stdout??'').slice(-12000)+(result.stderr??'').slice(-12000));
    throw result.error??new Error(`${label} exited ${result.status}.`);
  }
  if(reporter==='tap'){
    const summary=assertCompleteTap(label,result.stdout);
    process.stdout.write(`${label}: ${summary.passed} passed; 0 failed, 0 skipped.\n`);
  }else{
    const summary=assertCompleteBrowser(label,result.stdout);
    process.stdout.write(`${label}: ${summary.passed} passed; 0 skipped.\n`);
  }
}
const setup=spawnSync(process.execPath,[projectRoot+'/scripts/postgres-test-setup.ts'],{cwd:projectRoot,env,encoding:'utf8',maxBuffer:8*1024*1024,timeout:180_000});
if(setup.error||setup.status!==0){process.stderr.write('\nDisposable PostgreSQL bootstrap failed\n'+(setup.stdout??'')+(setup.stderr??''));throw setup.error??new Error('Disposable PostgreSQL bootstrap failed.');}
const setupRows=setup.stdout.trim().split('\n').filter(Boolean).map(line=>{try{return JSON.parse(line) as {fixtureDatabase:string;setup:string;source:string};}catch{return null;}});
if(setupRows.length!==names.size||setupRows.some(row=>!row||row.setup!=='roles, migrations 001-009, runtime/reporting grants, forced RLS and ledger verified')) {
  throw new Error('Disposable PostgreSQL setup did not verify all five isolated databases.');
}
process.stdout.write(`Disposable PostgreSQL bootstrap and migrations: ${setupRows.length} databases verified.\n`);
const tests=(await readdir(projectRoot+'/tests')).filter(file=>file.endsWith('.test.ts')).sort().map(file=>'tests/'+file);
run('Full application suite on SQLite and PostgreSQL','node',['--test','--test-concurrency=1','--test-reporter=tap',...tests]);
run('Native PostgreSQL regression suite','node',['--test','--test-concurrency=1','--test-reporter=tap',
  'tests/postgres.test.ts','tests/postgres-resilience.test.ts','tests/postgres-security.test.ts','tests/postgres-compatibility.test.ts']);
const browserEnv={...env,ACUITY_BROWSER_POSTGRES_URL:process.env.ACUITY_BROWSER_POSTGRES_URL,
  ACUITY_BROWSER_REPORTING_POSTGRES_URL:process.env.ACUITY_BROWSER_REPORTING_POSTGRES_URL};
const browser=spawnSync('npm',['run','test:browser','--','--reporter=list'],{cwd:projectRoot,env:browserEnv,encoding:'utf8',maxBuffer:40*1024*1024,timeout:180_000});
if(browser.error||browser.status!==0){process.stderr.write('\nPostgreSQL browser suite failed\n'+(browser.stdout??'').slice(-12000)+(browser.stderr??'').slice(-12000));throw browser.error??new Error(`PostgreSQL browser suite exited ${browser.status}.`);}
const browserSummary=assertCompleteBrowser('PostgreSQL browser suite',browser.stdout,12);
process.stdout.write(`PostgreSQL browser suite: ${browserSummary.passed} passed; 0 skipped.\n`);
