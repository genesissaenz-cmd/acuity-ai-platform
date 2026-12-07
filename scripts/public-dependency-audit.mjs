import { readFileSync } from 'node:fs';

const { packages }=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
const dependencies=new Map();
for (const [path,entry] of Object.entries(packages)) {
  if (!path) continue;
  const name=path.split('node_modules/').at(-1);
  const registry=new URL(entry.resolved);
  const tarball='/'+name+'/-/'+name.split('/').at(-1)+'-'+entry.version+'.tgz';
  if (!/^(@[\w.-]+\/)?[\w.-]+$/.test(name) || registry.origin!=='https://registry.npmjs.org'
      || registry.pathname!==tarball || !/^sha(?:256|384|512)-[A-Za-z0-9+/]+=*$/.test(entry.integrity)
      || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(entry.version)) {
    throw new Error('Review non-registry or unrecognized dependency entries locally before running this check.');
  }
  const versions=dependencies.get(name) ?? new Set();
  versions.add(entry.version);
  dependencies.set(name,versions);
}
const response=await fetch('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(10_000),
  headers:{'content-type':'application/json'},
  body:JSON.stringify(Object.fromEntries([...dependencies].map(([name,versions])=>[name,[...versions]])))
});
if (!response.ok) throw new Error('Public advisory metadata is unavailable (HTTP '+response.status+').');
const data=await response.json();
const advisories=Object.entries(data).flatMap(([name,entries])=>entries.map(
  ({id,severity,url,vulnerable_versions})=>({name,id,severity,url,vulnerable_versions})
));
console.log(JSON.stringify({checkedAt:new Date().toISOString(),publicPackages:dependencies.size,advisories},null,2));
if (advisories.length) process.exitCode=1;
