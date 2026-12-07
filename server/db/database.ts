export type Value = string | number | bigint | null | Uint8Array;
export type Row = Record<string,Value>;
export type TransactionOptions = { tenant?:string | readonly string[] };
export type DatabaseMetrics = { active:number; idle:number; waiting:number; rejected:number };
export class DatabaseUnavailable extends Error {
  constructor() { super('Database temporarily unavailable.'); }
}
export interface Database {
  prepare(sql:string): {
    all(...parameters:Value[]):Promise<Row[]>;
    get(...parameters:Value[]):Promise<Row|undefined>;
    run(...parameters:Value[]):Promise<{changes:number}>;
  };
  exec(sql:string):Promise<void>;
  transaction<T>(work:()=>Promise<T>,options?:TransactionOptions):Promise<T>;
  metrics():DatabaseMetrics;
  close():Promise<void>;
}
