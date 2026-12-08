/** Transport-neutral contract for a future managed or direct AI gateway adapter. */
export type ModelCapabilities={structuredOutput:boolean;toolInvocation:boolean;streaming:boolean;tokenUsage:boolean;cancellation:boolean};
export type AiTransportConfiguration={provider:string;endpoint:string;model:string;credentialEnvironmentVariable:string;capabilities:ModelCapabilities;
  timeoutMs:number;maxOutputTokens:number;maxRetries:number;pricing?:{currency:'USD';inputMicrosPerMillion:number;outputMicrosPerMillion:number;effectiveDate:string}};
export type ApprovedTool={id:string;name:string;inputSchema:Record<string,unknown>};
export type AiTransportRequest={instructions:string;input:unknown;responseSchema:Record<string,unknown>;tools:readonly ApprovedTool[];signal:AbortSignal};
export type AiTransportEvent={type:'text-delta';text:string}|{type:'tool-call';toolId:string;arguments:unknown}|{type:'usage';inputTokens:number;outputTokens:number;cachedTokens?:number};
export type AiTransportResult={structuredOutput:unknown;usage?:{inputTokens:number;outputTokens:number;cachedTokens?:number};providerRequestId?:string};
export type AiTransportErrorCode='authentication'|'rate-limit'|'temporary'|'rejected'|'timeout'|'transport'|'invalid-response'|'unsupported-capability';
export class AiTransportError extends Error {
  readonly code:AiTransportErrorCode;
  readonly retryable:boolean;
  constructor(code:AiTransportErrorCode,retryable:boolean){super('AI provider request failed.');this.code=code;this.retryable=retryable;}
}
export interface AiProviderTransport {
  execute(configuration:AiTransportConfiguration,request:AiTransportRequest,onEvent?:(event:AiTransportEvent)=>void):Promise<AiTransportResult>;
}

export function validateAiTransportConfiguration(configuration:AiTransportConfiguration,env:NodeJS.ProcessEnv):AiTransportConfiguration {
  let endpoint:URL;try{endpoint=new URL(configuration.endpoint);}catch{throw new Error('AI provider endpoint must be an approved HTTPS URL.');}
  const allowed=(env.ACUITY_AI_ENDPOINT_ALLOWLIST??'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean);
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.hash||endpoint.search||!allowed.includes(endpoint.hostname.toLowerCase())) {
    throw new Error('AI provider endpoint must use HTTPS and an exact configured hostname allowlist.');
  }
  // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- Literal anchored validators cap matches to at most 200 characters; they have no nested or ambiguous repetition.
  if(!/^[a-z][a-z0-9_-]{0,63}$/.test(configuration.provider)||! /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(configuration.model)
    ) throw new Error('Invalid AI provider configuration.');
  // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- This anchored literal validator accepts only short operator configuration names and has no ambiguous repetition.
  if(!/^ACUITY_[A-Z0-9_]{1,60}$/.test(configuration.credentialEnvironmentVariable)) throw new Error('Invalid AI provider configuration.');
  if(!env[configuration.credentialEnvironmentVariable]) throw new Error('AI provider credential is not configured.');
  if(!Number.isInteger(configuration.timeoutMs)||configuration.timeoutMs<100||configuration.timeoutMs>120_000
      ||!Number.isInteger(configuration.maxOutputTokens)||configuration.maxOutputTokens<1||configuration.maxOutputTokens>16_000
      ||!Number.isInteger(configuration.maxRetries)||configuration.maxRetries<0||configuration.maxRetries>3) throw new Error('Invalid AI provider limits.');
  for(const [key,enabled] of Object.entries(configuration.capabilities)) if(!['structuredOutput','toolInvocation','streaming','tokenUsage','cancellation'].includes(key)||typeof enabled!=='boolean') {
    throw new Error('Invalid AI provider capabilities.');
  }
  // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- Literal fixed-width date validator performs exactly ten character checks.
  if(configuration.pricing&&(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(configuration.pricing.effectiveDate)
      ||![configuration.pricing.inputMicrosPerMillion,configuration.pricing.outputMicrosPerMillion].every(value=>Number.isSafeInteger(value)&&value>=0))) {
    throw new Error('Invalid AI provider pricing metadata.');
  }
  return {...configuration,endpoint:endpoint.href};
}

/** Validate capability requirements before any provider request is dispatched. */
export function requireAiCapabilities(capabilities:ModelCapabilities,required:Partial<ModelCapabilities>) {
  for(const [name,needed] of Object.entries(required) as [keyof ModelCapabilities,boolean][]) {
    if(needed&&!capabilities[name]) throw new AiTransportError('unsupported-capability',false);
  }
}
