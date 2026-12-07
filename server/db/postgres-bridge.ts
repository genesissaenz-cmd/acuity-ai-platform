import { localPostgresUrl } from './local-url.ts';
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';
import type { Database, Row, Value } from './database.ts';

export function postgresSql(sql:string) {
  if (sql==="SELECT unixepoch('subsec') * 1000 AS clock") return 'SELECT extract(epoch FROM clock_timestamp()) * 1000 AS clock';
  const ignore = /^INSERT OR IGNORE INTO /i.test(sql);
  let index=0;
  const translated=sql.replace(/^INSERT OR IGNORE INTO /i,'INSERT INTO ')
    .replace(/json_extract\(([\w.]+),\s*'\$\.([\w.]+)'\)/g,(_match,column:string,path:string) =>
      '('+column+' #>> \'{'+path.replaceAll('.',',')+'}\')')
    .replace(/json_each\(([\w.]+),'\$\.plan'\) (\w+)/g,
      "LATERAL jsonb_array_elements(COALESCE($1->'plan','[]'::jsonb)) AS $2(value)")
    .replace(/\browid\b/g,'sequence')
    .replace(/\?/g,()=>'$'+(++index));
  return translated+(ignore?' ON CONFLICT DO NOTHING':'');
}

/** Keeps synchronous application transactions on one PostgreSQL connection.
 * The worker owns network I/O. A bounded round trip keeps lock failures detectable.
 */
export class PostgresDatabase implements Database {
  private readonly channel = new MessageChannel();
  private readonly worker:Worker;
  private closed=false;
  constructor(value:string|undefined) {
    const connectionString=localPostgresUrl(value);
    this.worker=new Worker(new URL('./postgres-worker.ts',import.meta.url),{
      workerData:{connectionString,port:this.channel.port2},transferList:[this.channel.port2]
    });
    this.worker.unref();
    try { this.request('init','',[]); }
    catch(error) { this.close(); throw error; }
  }
  private request(action:string,sql:string,parameters:Value[]) {
    if (this.closed) throw new Error('Database connection is closed.');
    const wake=new Int32Array(new SharedArrayBuffer(4));
    this.channel.port1.postMessage({action,sql,parameters,wake});
    if (Atomics.wait(wake,0,0,15_000)==='timed-out') {
      this.close();
      throw new Error('PostgreSQL worker did not respond.');
    }
    const reply=receiveMessageOnPort(this.channel.port1)?.message as
      {rows:Row[];changes:number;error?:string}|undefined;
    if (!reply || reply.error) throw new Error('PostgreSQL operation failed'+(reply?.error ? ' ('+reply.error+')' : ''));
    return reply;
  }
  prepare(sql:string) {
    const query=postgresSql(sql);
    const execute=(...parameters:Value[])=>this.request('query',query,parameters);
    return {
      all:(...parameters:Value[])=>execute(...parameters).rows,
      get:(...parameters:Value[])=>execute(...parameters).rows[0],
      run:(...parameters:Value[])=>({changes:execute(...parameters).changes})
    };
  }
  exec(sql:string) {
    if (sql==='BEGIN IMMEDIATE') this.request('begin','',[]);
    else this.request('query',sql,[]);
  }
  close() {
    if (this.closed) return;
    this.closed=true;
    this.channel.port1.close();
    void this.worker.terminate();
  }
}
