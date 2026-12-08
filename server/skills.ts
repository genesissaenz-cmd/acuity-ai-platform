import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { projectRoot } from './config.ts';
import { metadataList, parseSkillDocument } from './skill-document.ts';
import { appRoles, domains, tools } from './catalog.ts';

export const MAX_STEPS = 3;
export const skillKey = (skill:Skill) => skill.name+'@'+skill.metadata.version;

export type Skill = {
  name: string; description: string; sourceIds?: string[]; toolIds?: string[]; dependencies?:string[]; approvalRequired?:boolean; metadata: {
    title: string; version: string; domain: string; owner: string; roles: string;
    tools: string; knowledge: string; input: string; output: string; approvals: string;
    evaluation: string; status: string; match: string; order: string; fixtureText?:string; fixtureCitation?:string; fallback?:string;
  }; instructions: string;
};

export function loadSkills(root = resolve(projectRoot,'skills')): Skill[] {
  return readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => {
    const file = readFileSync(resolve(root, entry.name, 'SKILL.md'), 'utf8');
    const skill = parseSkillDocument(file);
    const fields = ['title','version','domain','owner','roles','tools','knowledge','input','output','approvals','evaluation','status','match','order'] as const;
    if (skill.name !== entry.name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill.name) || skill.name.length > 64
      || typeof skill.description !== 'string' || !skill.description.trim() || skill.description.length > 1024
      || !fields.every(field => typeof skill.metadata?.[field] === 'string')
      || !/^\d+\.\d+\.\d+$/.test(skill.metadata.version)
      || !domains.some(domain => domain === skill.metadata.domain)
      || !metadataList(skill.metadata.roles).length
      || !metadataList(skill.metadata.roles).every(role => appRoles.some(known => known === role))
      || !skill.metadata.tools.split(', ').filter(Boolean).every(id => tools.some(tool => tool.id === id))
      || !['Active','Approved','approved'].includes(skill.metadata.status) || !Number.isFinite(Number(skill.metadata.order))) {
      throw new Error('Unsupported skill metadata: ' + entry.name);
    }
    return { ...skill,
      metadata:skill.metadata as Skill['metadata'],
      dependencies:metadataList(skill.metadata.dependencies),
      approvalRequired:skill.metadata.approvalRequired === 'true',
      toolIds:metadataList(skill.metadata.tools),
      sourceIds:metadataList(skill.metadata.sources) };
  }).sort((a, b) => Number(a.metadata.order) - Number(b.metadata.order));
}

export function discover(skills: Skill[], task: string) {
  const normalized = task.toLowerCase();
  const matches = skills.filter(skill => skill.metadata.match.split(', ').filter(Boolean).some(word =>
    // nosemgrep: security.semgrep.gitlab-mit.javascript_dos_rule-non-literal-regexp -- word comes from validated local skill metadata and is stripped to letters/spaces before compiling.
    new RegExp('\\b' + word.replace(/[^a-z0-9 ]/g, '') + 's?\\b').test(normalized)));
  return (matches.length ? matches : skills.filter(skill => skill.metadata.fallback === 'true')).slice(0, MAX_STEPS);
}
