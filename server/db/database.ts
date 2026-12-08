export type Value = string | number | bigint | null | Uint8Array;
export type Row = Record<string,Value>;
export type TransactionOptions = { tenant?:string | readonly string[] };
export type UsageAppend = {
  tenant:string;subjectHash:string;execution:string;eventKey:string;kind:string;amountMicros:number;currency:string;
  model:string;rateCardId:string;inputTokens:number;outputTokens:number;cachedTokens:number;rateDate:string;occurredAt:string;
  reason?:string;inputRateMicrosPerMTok?:number;outputRateMicrosPerMTok?:number;
};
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
  withTenantContext<T>(tenant:string | readonly string[],work:()=>Promise<T>):Promise<T>;
  activeTenants():Promise<string[]>;
  appendUsageEvent(event:UsageAppend):Promise<boolean>;
  transaction<T>(work:()=>Promise<T>,options?:TransactionOptions):Promise<T>;
  metrics():DatabaseMetrics;
  close():Promise<void>;
}
