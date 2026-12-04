import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';

export type Skill = {
  name: string; description: string; metadata: {
    title: string; version: string; domain: string; owner: string; roles: string;
    tools: string; knowledge: string; input: string; output: string; approvals: string;
    evaluation: string; status: string; match: string; order: string;
  }; instructions: string;
};

export function loadSkills(root = 'skills'): Skill[] {
  return readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => {
    const file = readFileSync(resolve(root, entry.name, 'SKILL.md'), 'utf8');
    const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]+)$/.exec(file);
    if (!match) throw new Error('Invalid skill package: ' + entry.name);
    const skill = parse(match[1]) as Omit<Skill, 'instructions'>;
    const fields = ['title','version','domain','owner','roles','tools','knowledge','input','output','approvals','evaluation','status','match','order'] as const;
    if (skill.name !== entry.name || typeof skill.description !== 'string'
      || !fields.every(field => typeof skill.metadata?.[field] === 'string')
      || !/^\d+\.\d+\.\d+$/.test(skill.metadata.version)
      || skill.metadata.tools !== 'knowledge.lookup' || !Number.isFinite(Number(skill.metadata.order))) {
      throw new Error('Unsupported skill metadata: ' + entry.name);
    }
    return { ...skill, instructions: match[2].trim() };
  }).sort((a, b) => Number(a.metadata.order) - Number(b.metadata.order));
}

export function discover(skills: Skill[], task: string) {
  const normalized = task.toLowerCase();
  const matches = skills.filter(skill => skill.metadata.match.split(', ').some(word =>
    new RegExp('\\b' + word.replace(/[^a-z0-9 ]/g, '') + 's?\\b').test(normalized)));
  return matches.length ? matches : skills.filter(skill => skill.name === 'campaign-strategy');
}
