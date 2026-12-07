import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

type Fields={requestId?:string;method?:string;status?:number;durationMs?:number;backend?:string;recovered?:number};
type EventLevel='info'|'warn'|'error';
export type DiagnosticSink=(event:Readonly<Fields & {level:EventLevel;event:string;at:string}>)=>void;

export function telemetry(sink?:DiagnosticSink) {
  const emit=(level:EventLevel,event:string,fields:Fields={})=>sink?.({
    level,event,at:new Date().toISOString(),requestId:fields.requestId,method:fields.method,status:fields.status,
    durationMs:fields.durationMs,backend:fields.backend,recovered:fields.recovered
  });
  const request:RequestHandler=(req,res,next)=>{
    const requestId=randomUUID();
    const started=performance.now();
    res.locals.requestId=requestId;
    res.set('X-Request-ID',requestId);
    res.once('finish',()=>{
      const status=res.statusCode;
      const denied=[401,403,429].includes(status);
      emit(status>=500?'error':denied?'warn':'info',denied?'security_request_denied':'http_request',{
        requestId,method:req.method,status,durationMs:Math.round(performance.now()-started)
      });
    });
    next();
  };
  return { emit,request };
}
export const stdoutDiagnostics:DiagnosticSink=record=>console.log(JSON.stringify(record));
