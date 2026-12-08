#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDirectory=dirname(fileURLToPath(import.meta.url));
const output=(status,detail,extra={})=>process.stdout.write(JSON.stringify({status,...extra,detail})+'\n');
const mode=process.argv[2];
if(!['preflight','active'].includes(mode)){output('fail','Choose preflight or active mode.');process.exit(2);}
if(mode==='active'&&process.env.ACTIVE_TEST_AUTHORIZATION!=='I_AUTHORIZE_DISPOSABLE_ONLY'){
  output('blocked','Explicit active-test authorization is missing.');process.exit(2);
}

let databaseUrl;
try {
  databaseUrl=new URL(process.env.DATABASE_URL??'');
  if(!['postgres:','postgresql:'].includes(databaseUrl.protocol)||!databaseUrl.hostname||!databaseUrl.username||!databaseUrl.password||!/^\/[A-Za-z0-9_.-]+$/.test(databaseUrl.pathname)) throw Error();
} catch {output('fail','DATABASE_URL must be a valid PostgreSQL URL; its value is never printed.');process.exit(2);}
const database=decodeURIComponent(databaseUrl.pathname.slice(1));
const parameters=new Map(databaseUrl.searchParams);
const allowed=new Map([['sslmode','PGSSLMODE'],['sslrootcert','PGSSLROOTCERT'],['sslcert','PGSSLCERT'],['sslkey','PGSSLKEY'],
  ['application_name','PGAPPNAME'],['connect_timeout','PGCONNECT_TIMEOUT'],['options','PGOPTIONS']]);
for(const [key,value] of parameters){const target=allowed.get(key);if(!target){output('fail','DATABASE_URL contains an unsupported connection parameter.');process.exit(2);}}
const temp=mkdtempSync(join(tmpdir(),'postgres-compat-probe-'));
chmodSync(temp,0o700);
const escapePgpass=value=>value.replaceAll('\\','\\\\').replaceAll(':','\\:').replaceAll('\n','').replaceAll('\r','');
const passFile=join(temp,'pgpass');
writeFileSync(passFile,[databaseUrl.hostname,databaseUrl.port||'5432',database,decodeURIComponent(databaseUrl.username),decodeURIComponent(databaseUrl.password)]
  .map(escapePgpass).join(':')+'\n',{mode:0o600});
chmodSync(passFile,0o600);
const env={...process.env,PGHOST:databaseUrl.hostname,PGPORT:databaseUrl.port||'5432',PGDATABASE:database,
  PGUSER:decodeURIComponent(databaseUrl.username),PGPASSFILE:passFile};
for(const [key,value] of parameters) env[allowed.get(key)]=value;
delete env.DATABASE_URL;
delete env.PGPASSWORD;

function psql(args){
  const result=spawnSync('psql',['-X','-q','-v','ON_ERROR_STOP=1','-At',...args],{env,encoding:'utf8',maxBuffer:1024*1024});
  if(result.error||result.status!==0) return {ok:false,stdout:result.stdout??'',stderr:result.stderr??''};
  return {ok:true,stdout:(result.stdout??'').trim(),stderr:''};
}
function stop(status,detail,extra={}){output(status,detail,extra);rmSync(temp,{recursive:true,force:true});process.exit(status==='pass'?0:status==='unverified'?0:1);}

try {
  const connection=psql(['-c',`SELECT current_database(),current_user,owner.rolname,current_user=owner.rolname,
    role.rolcreaterole OR role.rolsuper,
    (SELECT count(*) FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema','public') AND n.nspname NOT LIKE 'pg_toast%'),
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE (n.nspname='public' OR (n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'))
        AND c.relkind IN ('r','p','v','m','S','f')
        AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')),
    EXISTS(SELECT 1 FROM pg_roles WHERE rolname='capability_probe'),
    EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='capability_probe'),
    COALESCE((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false)
    FROM pg_database db JOIN pg_roles owner ON owner.oid=db.datdba JOIN pg_roles role ON role.rolname=current_user
    WHERE db.datname=current_database()`]);
  if(!connection.ok) stop('fail','Database capability query failed; check the connection without sharing its URL.');
  const [actualName,actualUser,databaseOwner,isOwner,canCreateRoles,userSchemas,userRelations,roleExists,schemaExists,tls]=connection.stdout.split('|');
  if(mode==='preflight'){
    const report=psql(['-f',join(packageDirectory,'preflight.sql')]);
    if(!report.ok) stop('fail','Read-only capability inspection failed.');
    let status='fail';try{status=JSON.parse(report.stdout).status;}catch{}
    process.stdout.write(report.stdout+'\n');rmSync(temp,{recursive:true,force:true});process.exit(status==='fail'?1:0);
  }

  const expectedName=process.env.EXPECTED_DATABASE_NAME??'';
  const expectedOwner=process.env.EXPECTED_DATABASE_OWNER??'';
  if(!expectedName||actualName!==expectedName||!/[._-](?:disposable|scratch|throwaway)(?:[._-]|$)/i.test(actualName))
    stop('blocked','Set an exact expected database name that identifies the dedicated disposable database.');
  if(!expectedOwner||actualUser!==expectedOwner||databaseOwner!==expectedOwner||isOwner!=='t')
    stop('blocked','The connected role must be the explicitly expected owner of the dedicated disposable database.');
  if(userSchemas!=='0'||userRelations!=='0'||roleExists==='t'||schemaExists==='t')
    stop('blocked','The database is not empty of application objects or conflicts with a probe object name. No objects were created.');
  if(canCreateRoles!=='t') stop('unsupported','Connected role cannot create the temporary capability role.',{databaseName:actualName});
  const result=psql(['-f',join(packageDirectory,'active-test.sql')]);
  if(!result.ok) stop('unsupported','At least one active disposable capability was denied; its transaction was rolled back.',{databaseName:actualName});
  const statusLine=result.stdout.split('\n').filter(Boolean).at(-1)??'';
  stop('pass','Synthetic capability test succeeded; its transaction was rolled back.',{databaseName:actualName,result:statusLine});
} finally {rmSync(temp,{recursive:true,force:true});}
