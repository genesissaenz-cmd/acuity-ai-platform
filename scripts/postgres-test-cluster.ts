import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { Pool } from 'pg';

const databaseNames=['acuity_regression_disposable','acuity_collection_disposable','acuity_lifecycle_disposable',
  'acuity_browser_disposable','acuity_hosted_disposable'] as const;
const externalUrlKeys=['ACUITY_LOCAL_POSTGRES_URL','ACUITY_COLLECTION_POSTGRES_URL','ACUITY_LIFECYCLE_POSTGRES_URL',
  'ACUITY_BROWSER_ADMIN_POSTGRES_URL','ACUITY_BROWSER_POSTGRES_URL','ACUITY_BROWSER_REPORTING_POSTGRES_URL',
  'ACUITY_HOSTED_TEST_ADMIN_URL','ACUITY_HOSTED_TEST_RUNTIME_URL','ACUITY_HOSTED_TEST_REPORTING_URL',
  'ACUITY_PG_PREFLIGHT_URL','ACUITY_MIGRATION_DATABASE_URL','DATABASE_URL'] as const;
const ownerFile='harness-owner.json';
const clusterVersion=16;

type OwnerRecord={nonce:string;root:string;data:string;createdBy:number;port:number;postmasterPid?:number;systemIdentifier?:string};

export function rejectExternalTestDatabaseConfiguration(env:NodeJS.ProcessEnv=process.env) {
  const supplied=externalUrlKeys.filter(key=>env[key]);
  if(supplied.length)throw new Error(`Strict PostgreSQL verification owns its temporary cluster and refuses supplied database URLs: ${supplied.join(', ')}.`);
  if(env.ACUITY_POSTGRES_TEST_CLUSTER_NONCE||env.ACUITY_POSTGRES_TEST_DATA_DIRECTORY)
    throw new Error('Strict PostgreSQL cluster ownership values are internal and cannot be supplied to the runner.');
}

export const ownedTestDatabaseNames=databaseNames;

function safeEnvironment():NodeJS.ProcessEnv {
  return {PATH:process.env.PATH??'/usr/bin:/bin',...(process.env.HOME?{HOME:process.env.HOME}:{}),
    ...(process.env.TMPDIR?{TMPDIR:process.env.TMPDIR}:{}),LANG:'C',LC_ALL:'C'};
}

function run(binary:string,args:string[],env=safeEnvironment(),cwd?:string) {
  const result=spawnSync(binary,args,{env,cwd,encoding:'utf8',timeout:60_000,maxBuffer:4*1024*1024});
  if(result.error||result.status!==0)throw new Error(`Required PostgreSQL test-harness command failed (${binary} ${args[0]??''}).`);
  return (result.stdout??'').trim();
}

function postgresBinDirectory() {
  const configured=process.env.ACUITY_POSTGRES_BIN_DIR;
  const candidate=configured?resolve(configured):run('pg_config',['--bindir']);
  const version=run(join(candidate,'postgres'),['--version']);
  const major=/\b(\d+)\.\d+/.exec(version)?.[1];
  if(major!==String(clusterVersion))throw new Error(`The strict native test harness requires PostgreSQL ${clusterVersion}; found ${major??'unknown'}.`);
  for(const binary of ['initdb','pg_ctl','postgres'])run(join(candidate,binary),['--version']);
  return candidate;
}

function writePrivate(path:string,contents:string) {
  writeFileSync(path,contents,{mode:0o600,flag:'wx'});
  chmodSync(path,0o600);
}

function url(database:string,role:string,password:string,port:number,tls=false) {
  const result=new URL(`postgresql://${encodeURIComponent(role)}:${encodeURIComponent(password)}@${tls?'localhost':'127.0.0.1'}:${port}/${database}`);
  if(tls)result.searchParams.set('sslmode','verify-full');
  return result.href;
}

function assertOwnedFiles(owner:OwnerRecord,rootIdentity:{dev:number;ino:number}) {
  const rootStat=lstatSync(owner.root);
  if(rootStat.isSymbolicLink()||!rootStat.isDirectory()||rootStat.uid!==process.getuid?.()||rootStat.dev!==rootIdentity.dev||rootStat.ino!==rootIdentity.ino
    ||(rootStat.mode&0o077)!==0||realpathSync(owner.root)!==owner.root)
    throw new Error('The PostgreSQL test cluster directory is no longer owned by this harness.');
  const saved=JSON.parse(readFileSync(join(owner.root,ownerFile),'utf8')) as OwnerRecord;
  if(saved.nonce!==owner.nonce||saved.root!==owner.root||saved.data!==owner.data||saved.createdBy!==owner.createdBy||saved.port!==owner.port)
    throw new Error('The PostgreSQL test cluster ownership marker does not match.');
}

async function reservePort() {
  const server=createServer();
  await new Promise<void>((resolvePromise,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolvePromise());});
  const address=server.address();
  if(!address||typeof address==='string')throw new Error('Could not reserve a local PostgreSQL port.');
  const port=address.port;
  await new Promise<void>((resolvePromise,reject)=>server.close(error=>error?reject(error):resolvePromise()));
  return port;
}

export async function startOwnedPostgresTestCluster() {
  const binaries=postgresBinDirectory();
  const nonce=randomBytes(32).toString('hex');
  const root=realpathSync(mkdtempSync(join('/tmp','acpg-')));
  chmodSync(root,0o700);
  const rootIdentity=statSync(root);
  const data=join(root,'data');
  const sockets=join(root,'socket');
  mkdirSync(data,{mode:0o700});mkdirSync(sockets,{mode:0o700});
  const port=await reservePort();
  const adminPassword=randomBytes(32).toString('base64url');
  const rolePasswords={runtime:randomBytes(32).toString('base64url'),migrator:randomBytes(32).toString('base64url'),
    reporting:randomBytes(32).toString('base64url'),backup:randomBytes(32).toString('base64url'),recovery:randomBytes(32).toString('base64url')};
  const owner:OwnerRecord={nonce,root,data,createdBy:process.pid,port};
  writePrivate(join(root,ownerFile),JSON.stringify(owner));
  const initPassword=join(root,'initdb-password');
  writePrivate(initPassword,adminPassword+'\n');
  let started=false;
  try {
    run(join(binaries,'initdb'),['-D',data,'--username=acuity_test_admin',`--pwfile=${initPassword}`,
      '--auth-local=scram-sha-256','--auth-host=scram-sha-256','--encoding=UTF8','--no-locale']);
    rmSync(initPassword,{force:true});
    const certificate=join(root,'server.crt');
    const privateKey=join(root,'server.key');
    run('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','2','-keyout',privateKey,'-out',certificate,
      '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1']);
    chmodSync(privateKey,0o600);chmodSync(certificate,0o600);
    const hba=join(data,'pg_hba.conf');
    writeFileSync(hba,[
      'local all all scram-sha-256',
      'host all all 127.0.0.1/32 scram-sha-256',
      'hostssl all all 127.0.0.1/32 scram-sha-256'
    ].join('\n')+'\n',{mode:0o600});
    writeFileSync(join(data,'postgresql.conf'),[
      `listen_addresses = '127.0.0.1'`,`port = ${port}`,`unix_socket_directories = '${sockets}'`,
      `ssl = on`,`ssl_cert_file = '${certificate}'`,`ssl_key_file = '${privateKey}'`,`ssl_ca_file = '${certificate}'`,
      `password_encryption = 'scram-sha-256'`,`log_min_messages = 'warning'`
    ].join('\n')+'\n',{flag:'a',mode:0o600});
    run(join(binaries,'pg_ctl'),['-D',data,'-l',join(root,'postgres.log'),'-w','-t','20','start'],safeEnvironment());
    started=true;
    const pool=new Pool({connectionString:url('postgres','acuity_test_admin',adminPassword,port),max:1,connectionTimeoutMillis:5000,
      application_name:'acuity-owned-postgres-test-cluster'});
    try {
      const identity=(await pool.query<{role:string;data:string;config:string;server:string;port:string;version:number;system:string}>(`
        SELECT current_user AS role,current_setting('data_directory') AS data,current_setting('config_file') AS config,
          inet_server_addr()::text AS server,current_setting('port') AS port,current_setting('server_version_num')::integer AS version,
          (SELECT system_identifier::text FROM pg_control_system()) AS system`)).rows[0];
      const actualData=realpathSync(identity.data);
      const actualConfig=realpathSync(identity.config);
      const pid=Number(readFileSync(join(data,'postmaster.pid'),'utf8').split('\n')[0]);
      const pidData=realpathSync(readFileSync(join(data,'postmaster.pid'),'utf8').split('\n')[1]);
      if(identity.role!=='acuity_test_admin'||actualData!==realpathSync(data)||actualConfig!==resolve(data,'postgresql.conf')
        ||pidData!==actualData||identity.server.split('/')[0]!=='127.0.0.1'||Number(identity.port)!==port
        ||identity.version<160000||identity.version>=170000||!Number.isSafeInteger(pid)||pid<1)
        throw new Error('PostgreSQL server identity does not match the temporary harness-owned cluster: '+JSON.stringify({role:identity.role,
          actualData,actualConfig,expectedData:realpathSync(data),expectedConfig:resolve(data,'postgresql.conf'),pidData,
          server:identity.server,port:Number(identity.port),expectedPort:port,version:identity.version,pid}));
      try {process.kill(pid,0);} catch {throw new Error('The harness-owned PostgreSQL process is not running.');}
      assertOwnedFiles(owner,{dev:rootIdentity.dev,ino:rootIdentity.ino});
      owner.postmasterPid=pid;owner.systemIdentifier=identity.system;
      writeFileSync(join(root,ownerFile),JSON.stringify(owner),{mode:0o600});chmodSync(join(root,ownerFile),0o600);
      await pool.query('CREATE SCHEMA acuity_test_harness');
      await pool.query('CREATE TABLE acuity_test_harness.cluster_owner(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),nonce text NOT NULL,data_directory text NOT NULL,system_identifier text NOT NULL)');
      await pool.query('INSERT INTO acuity_test_harness.cluster_owner(singleton,nonce,data_directory,system_identifier) VALUES(true,$1,$2,$3)',
        [nonce,actualData,identity.system]);
      await verifyOwnedPostgresTestCluster(pool,{root,nonce,expectedAdmin:'acuity_test_admin',expectedPort:port,
        expectedDataDirectory:data,expectedSystemIdentifier:identity.system,rootIdentity});
      for(const database of databaseNames)await pool.query(`CREATE DATABASE ${database}`);
    } finally {await pool.end();}
  } catch(error) {
    rmSync(initPassword,{force:true});
    if(started) {
      try {run(join(binaries,'pg_ctl'),['-D',data,'-m','fast','-w','-t','20','stop']);}
      catch {throw new Error('Owned temporary PostgreSQL cluster failed to start cleanly; its data directory was retained for safe manual cleanup.');}
    }
    assertOwnedFiles(owner,{dev:rootIdentity.dev,ino:rootIdentity.ino});
    rmSync(root,{recursive:true,force:true});
    throw error;
  }

  const databaseUrls=Object.fromEntries(databaseNames.map(database=>[database,url(database,'acuity_test_admin',adminPassword,port)])) as Record<typeof databaseNames[number],string>;
  const runtimeUrls=Object.fromEntries(databaseNames.map(database=>[database,url(database,'acuity_runtime',rolePasswords.runtime,port)])) as Record<typeof databaseNames[number],string>;
  const reportingUrls=Object.fromEntries(databaseNames.map(database=>[database,url(database,'acuity_reporting',rolePasswords.reporting,port)])) as Record<typeof databaseNames[number],string>;
  const controlUrl=url('postgres','acuity_test_admin',adminPassword,port);
  const runtimeHostedUrl=url('acuity_hosted_disposable','acuity_runtime',rolePasswords.runtime,port,true);
  const reportingHostedUrl=url('acuity_hosted_disposable','acuity_reporting',rolePasswords.reporting,port,true);
  let cleaned=false;
  return {
    root,data,nonce,port,adminPassword,rolePasswords,controlUrl,systemIdentifier:owner.systemIdentifier!,certificate:join(root,'server.crt'),
    databaseUrls,runtimeUrls,reportingUrls,runtimeHostedUrl,reportingHostedUrl,
    async verify() {
      assertOwnedFiles(owner,{dev:rootIdentity.dev,ino:rootIdentity.ino});
      const pool=new Pool({connectionString:controlUrl,max:1,connectionTimeoutMillis:5000,
        application_name:'acuity-owned-postgres-test-cluster-verify'});
      try {await verifyOwnedPostgresTestCluster(pool,{root,nonce,expectedAdmin:'acuity_test_admin',expectedPort:port,
        expectedDataDirectory:data,expectedSystemIdentifier:owner.systemIdentifier!,rootIdentity});}
      finally {await pool.end();}
    },
    async cleanup() {
      if(cleaned)return;
      await this.verify();
      run(join(binaries,'pg_ctl'),['-D',data,'-m','fast','-w','-t','20','stop']);
      assertOwnedFiles(owner,{dev:rootIdentity.dev,ino:rootIdentity.ino});
      cleaned=true;
      rmSync(root,{recursive:true,force:true});
    }
  };
}

export async function verifyOwnedPostgresTestCluster(pool:Pool,expected:{root:string;nonce:string;expectedAdmin:string;expectedPort:number;
  expectedDataDirectory:string;expectedSystemIdentifier:string;rootIdentity:{dev:number;ino:number}}) {
  const root=realpathSync(expected.root);
  const marker=JSON.parse(readFileSync(join(root,ownerFile),'utf8')) as OwnerRecord;
  const rootStat=lstatSync(root);
  if(rootStat.isSymbolicLink()||rootStat.uid!==process.getuid?.()||rootStat.dev!==expected.rootIdentity.dev||rootStat.ino!==expected.rootIdentity.ino
    ||(rootStat.mode&0o077)!==0||marker.nonce!==expected.nonce||marker.root!==root||marker.data!==expected.expectedDataDirectory
    ||marker.port!==expected.expectedPort||!marker.postmasterPid||!marker.systemIdentifier)
    throw new Error('PostgreSQL test setup requires a cluster directory owned by this harness.');
  const result=(await pool.query<{role:string;data:string;config:string;server:string;port:string;system:string;version:number;nonce:string|null;marker_data:string|null;marker_system:string|null}>(`
    SELECT current_user AS role,current_setting('data_directory') AS data,current_setting('config_file') AS config,
      inet_server_addr()::text AS server,current_setting('port') AS port,
      (SELECT system_identifier::text FROM pg_control_system()) AS system,
      current_setting('server_version_num')::integer AS version,
      (SELECT nonce FROM acuity_test_harness.cluster_owner WHERE singleton) AS nonce,
      (SELECT data_directory FROM acuity_test_harness.cluster_owner WHERE singleton) AS marker_data,
      (SELECT system_identifier FROM acuity_test_harness.cluster_owner WHERE singleton) AS marker_system`)).rows[0];
  const actualData=realpathSync(result.data);
  const actualConfig=realpathSync(result.config);
  const pidPath=join(expected.expectedDataDirectory,'postmaster.pid');
  const pidLines=readFileSync(pidPath,'utf8').split('\n');
  const pid=Number(pidLines[0]);
  const pidData=realpathSync(pidLines[1]);
  if(result.role!==expected.expectedAdmin||actualData!==realpathSync(expected.expectedDataDirectory)
    ||actualConfig!==resolve(expected.expectedDataDirectory,'postgresql.conf')||pidData!==actualData||pid!==marker.postmasterPid
    ||result.server.split('/')[0]!=='127.0.0.1'||Number(result.port)!==expected.expectedPort||result.version<160000||result.version>=170000
    ||result.system!==expected.expectedSystemIdentifier||marker.systemIdentifier!==result.system||marker.nonce!==result.nonce
    ||result.marker_data!==actualData||result.marker_system!==result.system)
    throw new Error('Refusing PostgreSQL role or schema changes: active server is not the verified harness-owned cluster.');
  try {process.kill(pid,0);} catch {throw new Error('The verified test-cluster PostgreSQL process is not running.');}
}
