import { workerData } from 'node:worker_threads';
import { Pool, types, type PoolClient } from 'pg';
import { migratePostgres } from './postgres.ts';
import type { Value } from './database.ts';

const { connectionString,port }=workerData;
// Application repositories own JSON decoding on both engines.
types.setTypeParser(114,value=>value);
types.setTypeParser(3802,value=>value);
const pool=new Pool({connectionString,max:1,connectionTimeoutMillis:3500,statement_timeout:8000,lock_timeout:4500});
pool.on('error',()=>{ /* The next request obtains a new connection. */ });
let transaction:PoolClient|undefined;

port.on('message',async({action,sql,parameters,wake}:{action:string;sql:string;parameters:Value[];wake:Int32Array})=>{
  try {
    if (action==='init') await migratePostgres(pool);
    if (action==='begin') {
      if (transaction) throw new Error('An application transaction is already active.');
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('acuity:http-write',0))");
        transaction=client;
      } catch(error) {
        client.release(true);
        throw error;
      }
    }
    let rows:unknown[]=[];
    let changes=0;
    if (action==='query') {
      let failed=false;
      try {
        const result=await (transaction ?? pool).query(sql,parameters);
        rows=result.rows;
        changes=result.rowCount ?? 0;
      } catch(error) {
        failed=true;
        throw error;
      } finally {
        if (sql==='COMMIT' || sql==='ROLLBACK') {
          transaction?.release(failed);
          transaction=undefined;
        }
      }
    }
    port.postMessage({rows,changes});
  } catch(error) {
    const code=(error as {code?:unknown})?.code;
    port.postMessage({error:typeof code==='string' && /^[A-Z0-9_]{2,16}$/.test(code) ? code : 'unavailable'});
  } finally {
    Atomics.store(wake,0,1);
    Atomics.notify(wake,0);
  }
});
