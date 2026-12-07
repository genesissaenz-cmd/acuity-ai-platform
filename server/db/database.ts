export type Value = string | number | bigint | null | Uint8Array;
export type Row = Record<string,Value>;
export interface Database {
  prepare(sql:string): {
    all(...parameters:Value[]):Row[];
    get(...parameters:Value[]):Row|undefined;
    run(...parameters:Value[]):{changes:number|bigint};
  };
  exec(sql:string):void;
  close():void;
}
