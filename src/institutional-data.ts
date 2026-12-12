import { domainAnchorFor, type DomainVisualizationRecord } from './graphics-lab/domain-contract.ts';

export type FrameworkFunction = { department: string; capability: string; example: string };
export type FrameworkDomain = {
  name: string;
  framework: { managerRole: string; positions: number; functions: FrameworkFunction[] };
};
export type FrameworkOrganization = {
  domainDetails?: Record<string, { description: string; governance: string }>;
  frameworkAssignments?: Record<string, { user: string | null; assistant: string | null }>;
};
export type InstitutionalFrameworkSnapshot = { domains: FrameworkDomain[]; organization: FrameworkOrganization };
export type FrameworkCounts = { domains: number; functions: number | null; positions: number | null };

const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Convert the already authorized bootstrap and existing admin framework response into scene DTOs. */
export function buildDomainVisualizationRecords(input: {
  domainNames: readonly string[];
  framework?: InstitutionalFrameworkSnapshot | null;
  assistants?: readonly { id: string; name: string; domain: string }[];
  skills?: readonly { name: string; label: string; domain: string }[];
}): DomainVisualizationRecord[] {
  const { domainNames, framework } = input;
  return domainNames.map((label, index) => {
    const configured = framework?.domains.find(domain => domain.name === label);
    const availableAssistants = (input.assistants ?? []).filter(item => item.domain === label).map(({ id, name }) => ({ id, label: name }));
    const approvedSkills = (input.skills ?? []).filter(item => item.domain === label).map(({ name, label: title }) => ({ id: name, label: title }));
    const slots = configured?.framework.positions ?? 0;
    const assignments = framework?.organization.frameworkAssignments;
    return {
      id: slug(label), label, anchor: domainAnchorFor(index, domainNames.length),
      definedFunctionCount: configured?.framework.functions.length,
      allocatedPositions: configured?.framework.positions,
      definedFunctions: configured?.framework.functions,
      positionRole: configured?.framework.managerRole,
      positionAssignments: configured ? Array.from({ length: slots }, (_, offset) => {
        const item = assignments?.[`${label}:position:${offset + 1}`];
        return { index: offset + 1, user: item?.user ?? null, assistant: item?.assistant ?? null };
      }) : undefined,
      description: framework?.organization.domainDetails?.[label]?.description ?? null,
      availableAssistants, approvedSkills,
      availability: availableAssistants.length || approvedSkills.length ? 'configured'
        : configured ? 'unconfigured' : 'unknown',
    };
  });
}

/** Aggregate only fully known values; partial or inaccessible data must stay unavailable. */
export function aggregateFramework(records: readonly DomainVisualizationRecord[]): FrameworkCounts {
  const functionsKnown = records.every(record => record.definedFunctionCount !== undefined);
  const positionsKnown = records.every(record => record.allocatedPositions !== undefined);
  return {
    domains: records.length,
    functions: functionsKnown ? records.reduce((sum, record) => sum + (record.definedFunctionCount ?? 0), 0) : null,
    positions: positionsKnown ? records.reduce((sum, record) => sum + (record.allocatedPositions ?? 0), 0) : null,
  };
}
