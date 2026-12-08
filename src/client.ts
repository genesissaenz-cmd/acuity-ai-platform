export async function api<T>(path:string, options?:RequestInit):Promise<T> {
  // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_ssrf_rule-node-ssrf -- browser-only same-origin API client; server provider egress remains fixture-only.
  const response = await fetch(path,options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Request failed.');
  return result as T;
}
export function post<T>(path:string, body:unknown = {}) {
  return api<T>(path, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });
}
export function download(filename:string, content:string) {
  const url = URL.createObjectURL(new Blob([content],{ type:'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function message(error:unknown) { return error instanceof Error ? error.message : 'The request failed.'; }
