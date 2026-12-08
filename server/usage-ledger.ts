import { createHmac } from 'node:crypto';
import { CatalogError } from './catalog.ts';
import type { Database } from './db/database.ts';
import type { Identity, Run } from './store.ts';

export type UsageLedgerEvent={tenant:string;actor:string;execution:string;eventKey:string;
  kind:'reservation'|'usage'|'release'|'correction'|'provider-reported';amountMicros:number;currency:'USD';
  model:string;rateCardId:string;input:number;output:number;cached:number;rateDate:string;occurredAt:string;reason?:string;
  inputRateMicrosPerMTok?:number;outputRateMicrosPerMTok?:number};

export class UsageLedger {
  private readonly db:Database;
  private readonly pseudonymSecret:string;
  constructor(db:Database,pseudonymSecret:string) {
    this.db=db;
    this.pseudonymSecret=pseudonymSecret;
  }

  async append(event:UsageLedgerEvent) {
    if (!Number.isSafeInteger(event.amountMicros) || event.amountMicros<0 && event.kind!=='release' && event.kind!=='correction') {
      throw new Error('Invalid append-only usage ledger event.');
    }
    if (event.kind==='usage' && event.rateCardId.startsWith('sha256:')
        && event.inputRateMicrosPerMTok!==undefined && event.outputRateMicrosPerMTok!==undefined) {
      await this.db.prepare(`INSERT INTO usage_rate_cards(id,provider,model,effective_date,input_rate_micros_per_mtok,output_rate_micros_per_mtok,created_at)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(event.rateCardId,'openai',event.model,event.rateDate,
          event.inputRateMicrosPerMTok,event.outputRateMicrosPerMTok,event.occurredAt);
      const card=await this.db.prepare('SELECT provider,model,CAST(effective_date AS TEXT) AS effective_date,input_rate_micros_per_mtok,output_rate_micros_per_mtok FROM usage_rate_cards WHERE id=?')
        .get(event.rateCardId);
      if (!card || card.provider!=='openai' || card.model!==event.model || String(card.effective_date)!==event.rateDate
          || Number(card.input_rate_micros_per_mtok)!==event.inputRateMicrosPerMTok
          || Number(card.output_rate_micros_per_mtok)!==event.outputRateMicrosPerMTok) throw new Error('Immutable usage rate card identity conflict.');
    }
    await this.db.prepare(`INSERT INTO usage_ledger
      (tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,input_tokens,output_tokens,cached_tokens,rate_date,occurred_at,reason)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
      .run(event.tenant,this.subject(event.tenant,event.actor),event.execution,event.eventKey,event.kind,event.amountMicros,event.currency,event.model,
        event.rateCardId,event.input,event.output,event.cached,event.rateDate,event.occurredAt,event.reason ?? null);
  }

  async reconcileSynthetic(identity:Identity,raw:unknown) {
    if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw new CatalogError(400,'Provide a valid synthetic usage reconciliation record.');
    const input=raw as Record<string,unknown>;
    const {execution,eventId,model,amountMicros,input:inputTokens,output,cached,rateDate,reason}=input;
    if (identity.refresh && (await identity.refresh())!=='admin' || !identity.refresh && identity.role!=='admin') throw new CatalogError(403,'Institution administration is restricted.');
    if (typeof execution!=='string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(execution)
        || typeof eventId!=='string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(eventId)
        || typeof model!=='string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(model)
        || typeof amountMicros!=='number' || !Number.isSafeInteger(amountMicros) || amountMicros<0 || amountMicros>1_000_000_000_000
        || typeof inputTokens!=='number' || typeof output!=='number' || typeof cached!=='number'
        || ![inputTokens,output,cached].every(value=>Number.isSafeInteger(value)&&value>=0&&value<=10_000_000)
        || cached>inputTokens || typeof rateDate!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(rateDate)
        || !['delayed_usage','provider_retry','unknown_usage_resolution'].includes(String(reason))) throw new CatalogError(400,'Provide a valid synthetic usage reconciliation record.');
    const date=new Date(rateDate+'T00:00:00.000Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==rateDate) throw new CatalogError(400,'Choose a valid rate date.');
    return this.db.transaction(async()=>{
      const record=identity.role==='admin'
        ? await this.db.prepare('SELECT payload FROM executions WHERE tenant=? AND id=?').get(identity.tenant,execution)
        : await this.db.prepare('SELECT payload FROM executions WHERE tenant=? AND actor=? AND id=?').get(identity.tenant,identity.user,execution);
      const run=record ? JSON.parse(String(record.payload)) as Run : null;
      if (!run) throw new CatalogError(404,'Execution not found.');
      if (['queued','running'].includes(run.status)) throw new CatalogError(409,'Wait for the execution to finish before reconciling usage.');
      const eventKey='provider:synthetic-fixture:'+eventId;
      const existing=await this.db.prepare(`SELECT execution,amount_micros,model,input_tokens,output_tokens,cached_tokens,
        CAST(rate_date AS TEXT) AS rate_date,reason FROM usage_ledger WHERE tenant=? AND event_key=? AND kind='provider-reported'`)
        .get(identity.tenant,eventKey);
      if (existing) {
        if (existing.execution!==run.id || Number(existing.amount_micros)!==amountMicros || existing.model!==model
          || Number(existing.input_tokens)!==inputTokens || Number(existing.output_tokens)!==output
          || Number(existing.cached_tokens)!==cached || String(existing.rate_date)!==rateDate || existing.reason!==reason) {
          throw new CatalogError(409,'This provider event identifier already has different usage.');
        }
        return {duplicate:true,execution:run.id,providerReportedMicros:amountMicros};
      }
      const outstanding=Number((await this.db.prepare(`SELECT COALESCE(SUM(amount_micros),0) AS amount FROM usage_ledger
        WHERE tenant=? AND execution=? AND kind IN ('reservation','release')`).get(identity.tenant,run.id))?.amount ?? 0);
      await this.append({tenant:identity.tenant,actor:run.actor ?? identity.user,execution:run.id,eventKey,kind:'provider-reported',
        amountMicros,currency:'USD',model,rateCardId:'provider-reported',input:inputTokens,output,cached,rateDate,
        occurredAt:new Date().toISOString(),reason:String(reason)});
      if (outstanding>0) await this.append({tenant:identity.tenant,actor:run.actor ?? identity.user,execution:run.id,
        eventKey:'reconciliation-release:'+eventId,kind:'release',amountMicros:-outstanding,currency:'USD',model,
        rateCardId:'provider-reported',input:0,output:0,cached:0,rateDate,occurredAt:new Date().toISOString()});
      await this.db.prepare('INSERT INTO studio_audit (tenant,value) VALUES (?,?)').run(identity.tenant,JSON.stringify({
        actor:identity.user,action:'usage.reconciled',target:run.id,time:new Date().toISOString(),reason:String(reason)}));
      return {duplicate:false,execution:run.id,providerReportedMicros:amountMicros,reservationReleasedMicros:Math.max(0,outstanding),source:'synthetic-fixture'};
    },{tenant:identity.tenant});
  }

  private subject(tenant:string,actor:string) {
    return createHmac('sha256',this.pseudonymSecret).update('acuity-usage-subject-v1\0'+tenant+'\0'+actor).digest('hex');
  }
}
