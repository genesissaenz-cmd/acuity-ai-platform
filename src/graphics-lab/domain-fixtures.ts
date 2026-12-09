import { institutionalFramework } from '../../server/institutional-framework.ts';
import type { DomainVisualizationRecord } from './domain-contract.ts';

const syntheticConfigured: Record<string, { assistants: string[]; skills: string[] }> = {
  Marketing: { assistants: ['Marketing Assistant'], skills: ['Territory Intelligence', 'Campaign Strategy', 'Content Development'] },
  Parent: { assistants: ['Parent Support'], skills: ['Parent Onboarding Guide'] },
  Administrative: { assistants: ['Administrative Assistant'], skills: ['Administrative Brief'] },
};
const anchorFor = (index: number): [number, number, number] => {
  const y = 1 - ((index + 0.5) / 7) * 2;
  const radius = Math.sqrt(1 - y * y);
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
};
export const fullDomainFixture: readonly DomainVisualizationRecord[] = Object.keys(institutionalFramework).map((label, index) => {
  const framework = institutionalFramework[label];
  const config = syntheticConfigured[label];
  return {
    id: label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), label,
    anchor: anchorFor(index),
    definedFunctionCount: framework.functions.length, allocatedPositions: framework.positions,
    description: null,
    ...(config ? {
      availableAssistants: config.assistants.map((name, i) => ({ id: `${label}-fixture-${i}`, label: name })),
      approvedSkills: config.skills.map((name, i) => ({ id: `${label}-skill-${i}`, label: name })),
    } : { availableAssistants: [], approvedSkills: [] }),
    availability: config ? 'configured' : 'unconfigured',
  };
});
export const limitedDomainFixture = fullDomainFixture.filter(domain => ['administrative', 'marketing', 'parent'].includes(domain.id));

export function authorizedFixture(authorizedIds: readonly string[]) {
  const allow = new Set(authorizedIds);
  return fullDomainFixture.filter(domain => allow.has(domain.id));
}
