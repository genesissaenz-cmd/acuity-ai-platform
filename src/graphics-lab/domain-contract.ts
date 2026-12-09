/** Application-owned, authorization-filtered input for the spatial renderer. */
export type DomainAvailability = 'configured' | 'unconfigured' | 'unknown';
export type DomainAnchor = readonly [x: number, y: number, z: number];
export type DomainVisualizationRecord = {
  id: string;
  label: string;
  anchor: DomainAnchor;
  definedFunctionCount: number;
  allocatedPositions?: number;
  description?: string | null;
  availableAssistants?: readonly { id: string; label: string }[];
  approvedSkills?: readonly { id: string; label: string }[];
  availability: DomainAvailability;
  execution?: { recordedCount: number; lastRecordedAt?: string };
};
export type DomainVisualizationInput = {
  authorizedDomains: readonly DomainVisualizationRecord[];
  selectedDomainId: string | null;
  onSelectDomain(id: string): void;
  onReturnToOverview(): void;
};

/** Stable pure layout primitive: push overlapping projected labels apart without layout reads. */
export function packAnnotationTargets<T extends { x: number; y: number; width: number; height: number; priority: number }>(
  items: readonly T[], bounds: { width: number; height: number; top: number; bottom: number }, gap = 14,
): Array<T & { placedX: number; placedY: number }> {
  const sorted = [...items].sort((a, b) => b.priority - a.priority || a.y - b.y || a.x - b.x);
  const placed: Array<T & { placedX: number; placedY: number }> = [];
  for (const item of sorted) {
    const x = Math.max(18, Math.min(bounds.width - item.width - 18, item.x));
    let y = Math.max(bounds.top, Math.min(bounds.height - bounds.bottom - item.height, item.y));
    const step = item.height + gap;
    for (let attempt = 0; attempt < sorted.length + 2; attempt++) {
      const collision = placed.find(other => Math.abs(other.placedY - y) < (other.height + item.height) / 2 + gap &&
        x < other.placedX + other.width + gap && x + item.width + gap > other.placedX);
      if (!collision) break;
      const down = collision.placedY + collision.height + gap;
      const up = collision.placedY - item.height - gap;
      y = down + item.height <= bounds.height - bounds.bottom ? down : Math.max(bounds.top, up);
    }
    placed.push({ ...item, placedX: x, placedY: y });
  }
  return placed;
}
