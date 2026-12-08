import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';

const git=(args)=>execFileSync('git',args,{maxBuffer:16*1024*1024}).toString('utf8');
const secrets=[
  ['private-key',/-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/],
  ['github-token',/\b(?:gh[pousr]_[A-Za-z0-9]{32,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['aws-access-id',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['google-api-key',/\bAIza[A-Za-z0-9_-]{35}\b/],
  ['openai-secret',/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}\b/],
  ['slack-token',/\bxox[baprs]-[A-Za-z0-9-]{20,}\b/],
  ['credentialed-url',/\b(?:postgres(?:ql)?|https?):\/\/[^\s/:@]+:[^\s@]+@[^\s/]+/g]
];
const database=/\.(?:sqlite\w*(?:-wal|-shm|-journal)?|db(?:-wal|-shm|-journal)?|dump|pfx|p12|sql\.gz)$/i;
const checks=new Map();
const historical=git(['rev-list','--objects','--all']).trim().split('\n');
function inspect(path,bytes) {
  const flags=new Set();
  // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- constant extension allowlist regex is applied to a bounded repository path, not attacker input.
  if (database.test(path) || bytes.subarray(0,16).toString()==='SQLite format 3\0') flags.add('database-or-key-container');
  if (!bytes.includes(0)) {
    const content=bytes.toString('utf8');
    for (const [label,pattern] of secrets) {
      if (label!=='credentialed-url') {
        if (pattern.test(content)) flags.add(label);
        continue;
      }
      for (const match of content.matchAll(pattern)) {
        if (!/^(?:postgres(?:ql)?):\/\/(?:fixture:local|acuity_fixture:ephemeral_fixture_password|user:password|postgres:postgres)@(?:127\.0\.0\.1|localhost):/.test(match[0])) flags.add(label);
      }
    }
    if (/\/(?:Users|home)\/[\w.-]+\/(?:Documents|Downloads|\.codex|\.agents)\//.test(content)) flags.add('machine-specific-path');
  }
  if (flags.size) checks.set(path,new Set([...(checks.get(path) ?? []),...flags]));
}
let blobs=0;
for (const entry of historical) {
  const separator=entry.indexOf(' ');
  if (separator===-1) continue;
  const [object,path]=[entry.slice(0,separator),entry.slice(separator+1)];
  if (git(['cat-file','-t',object]).trim()!=='blob') continue;
  blobs++;
  inspect(path,Buffer.from(git(['cat-file','blob',object])));
}
const snapshot=git(['ls-files','--stage','-z']).split('\0').filter(Boolean);
for (const entry of snapshot) {
  const match=/^(100644|100755|120000) ([0-9a-f]+) [0-3]\t([\s\S]+)$/.exec(entry);
  if (match) inspect(match[3],Buffer.from(git(['cat-file','blob',match[2]])));
}
const working=git(['ls-files','-z','--cached','--others','--exclude-standard']).split('\0').filter(Boolean);
for (const path of new Set(working)) {
  try {
    const metadata=lstatSync(path);
    if (metadata.isSymbolicLink()) inspect(path,Buffer.from(readlinkSync(path)));
    else if (metadata.isFile()) inspect(path,readFileSync(path));
  } catch(error) { if (error.code!=='ENOENT') throw error; }
}
console.log(JSON.stringify({historicalBlobs:blobs,indexEntries:snapshot.length,workingFiles:new Set(working).size,
  review:[...checks].map(([path,flags])=>({path,flags:[...flags]}))},null,2));
if (checks.size) process.exitCode=1;
