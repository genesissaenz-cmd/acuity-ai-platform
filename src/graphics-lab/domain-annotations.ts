import * as THREE from 'three';
import { packAnnotationTargets, type DomainVisualizationRecord } from './domain-contract.ts';
import { FOCUS_REGIONS } from './spatial-interaction.ts';

export type AnnotationComposition = 'constellation' | 'surface' | 'observatory';
const compositions: Record<AnnotationComposition, string> = { constellation: 'Spatial Constellation', surface: 'Surface Intelligence', observatory: 'Asymmetric Observatory' };

/** Semantic HTML labels and SVG leaders projected from the existing Three.js camera. */
export class DomainAnnotations {
  private records: readonly DomainVisualizationRecord[] = [];
  private selectedId: string | null = null;
  private composition: AnnotationComposition = 'observatory';
  private maxVisible: number | null = null;
  private readonly nodes = new Map<string, { button: HTMLButtonElement; directory: HTMLButtonElement; leader: SVGPathElement; x: number; y: number; width: number; height: number; markerStart: number; markerEnd: number }>();
  private readonly world = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private readonly cameraPosition = new THREE.Vector3();
  private readonly svg: SVGSVGElement;
  private readonly layer: HTMLElement;
  private frameWidth = 1;
  private frameHeight = 1;
  private projectionMsTotal = 0;
  private projectionUpdates = 0;
  private measuredLabels = 0;
  private reserved = { left: 258, right: 292, bottom: 110 };
  private observer: ResizeObserver;

  constructor(private readonly root: THREE.Group, private readonly camera: THREE.PerspectiveCamera,
    private readonly host: HTMLElement, private readonly onSelect: (id: string) => void,
    private readonly focusRegions: readonly THREE.Vector3[] = FOCUS_REGIONS) {
    this.layer = host.querySelector<HTMLElement>('[data-annotations]')!;
    this.svg = host.querySelector<SVGSVGElement>('[data-leaders]')!;
    this.observer = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect;
      if (!box) return;
      this.frameWidth = box.width; this.frameHeight = box.height;
      this.measureLabels();
      this.update();
    });
    this.observer.observe(host);
    host.querySelectorAll<HTMLButtonElement>('[data-composition]').forEach(button => button.addEventListener('click', () => {
      this.setComposition(button.dataset.composition as AnnotationComposition);
    }));
  }

  setData(records: readonly DomainVisualizationRecord[], selectedId: string | null) {
    this.records = records;
    this.selectedId = records.some(record => record.id === selectedId) ? selectedId : null;
    this.layer.replaceChildren();
    this.svg.replaceChildren();
    this.nodes.clear();
    const directory = this.host.querySelector<HTMLElement>('[data-domain-directory]')!;
    directory.replaceChildren();
    for (const record of records) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'domain-annotation'; button.dataset.domainId = record.id;
      const functionCount = record.definedFunctionCount === undefined ? 'Function count unavailable' : `${record.definedFunctionCount} defined functions`;
      button.setAttribute('aria-label', `${record.label}, ${functionCount}, ${record.availability}`);
      button.innerHTML = `<span class="annotation-marker" aria-hidden="true"></span><span class="annotation-copy"><span class="annotation-name"></span><span class="annotation-count"></span></span>`;
      button.querySelector('.annotation-name')!.textContent = record.label;
      button.querySelector('.annotation-count')!.textContent = record.definedFunctionCount === undefined ? 'Functions unavailable' : `${record.definedFunctionCount} functions`;
      button.addEventListener('click', () => this.onSelect(record.id));
      this.layer.append(button);
      const leader = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      leader.classList.add('leader'); leader.setAttribute('aria-hidden', 'true'); this.svg.append(leader);
      const row = document.createElement('button');
      row.type = 'button'; row.className = 'directory-entry'; row.dataset.domainId = record.id;
      const index = String(records.indexOf(record) + 1).padStart(2, '0');
      row.innerHTML = `<span class="directory-index">${index}</span><span class="directory-label"></span><span class="directory-count"></span><span aria-hidden="true">↗</span>`;
      row.querySelector('.directory-label')!.textContent = record.label;
      row.querySelector('.directory-count')!.textContent = record.definedFunctionCount === undefined ? '—' : String(record.definedFunctionCount);
      row.setAttribute('aria-label', `Explore ${record.label}, ${functionCount}`);
      row.addEventListener('click', () => this.onSelect(record.id));
      directory.append(row);
      this.nodes.set(record.id, { button, directory: row, leader, x: 0, y: 0, width: 150, height: 38, markerStart: 9, markerEnd: 9 });
    }
    this.measureLabels();
    this.syncSelection();
    this.update();
  }

  setSelected(id: string | null) { this.selectedId = id; this.syncSelection(); this.update(); }
  setSafeInsets(insets: { left?: number; right?: number; bottom?: number }) {
    this.reserved = { ...this.reserved, ...insets };
    this.update();
  }
  setComposition(value: AnnotationComposition) {
    this.composition = value;
    this.host.dataset.composition = value;
    this.host.querySelectorAll<HTMLButtonElement>('[data-composition]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.composition === value)));
    this.update();
  }
  setMaxVisible(count: number | null) { this.maxVisible = count; this.update(); }
  compositionName() { return compositions[this.composition]; }
  get performance() { return { projectionUpdates: this.projectionUpdates, averageProjectionMs: this.projectionUpdates ? this.projectionMsTotal / this.projectionUpdates : 0, layoutMeasurements: this.measuredLabels }; }
  dispose() { this.observer.disconnect(); this.nodes.clear(); }

  update(reducedMotion = false) {
    const start = performance.now();
    if (!this.records.length || !this.host.isConnected) return;
    this.root.updateMatrixWorld(true); this.camera.updateMatrixWorld(true);
    this.camera.getWorldPosition(this.cameraPosition);
    const candidates: Array<{ id: string; x: number; y: number; width: number; height: number; priority: number; depth: number; facing: number; visible: boolean }> = [];
    for (const record of this.records) {
      const index = domainAnchorIndex(record, this.focusRegions);
      const node = this.nodes.get(record.id)!;
      const anchor = new THREE.Vector3(...record.anchor);
      this.world.copy(anchor).applyMatrix4(this.root.matrixWorld);
      const normal = anchor.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(this.root.matrixWorld)).normalize();
      const facing = normal.dot(this.cameraPosition.clone().sub(this.world).normalize());
      this.projected.copy(this.world).project(this.camera);
      const x = (this.projected.x * 0.5 + 0.5) * this.frameWidth;
      const y = (-this.projected.y * 0.5 + 0.5) * this.frameHeight;
      const visible = this.projected.z > -1 && this.projected.z < 1 && x > -25 && x < this.frameWidth + 25 && y > -25 && y < this.frameHeight + 25;
      let tx = x + 36, ty = y - node.height / 2;
      if (this.composition === 'constellation') {
        const direction = (index % 2 === 0 ? 1 : -1);
        tx = x + direction * (node.width * 0.45 + 36); ty = y + (index % 3 - 1) * 25 - node.height / 2;
      } else if (this.composition === 'surface') {
        const side = x > this.frameWidth * 0.55 ? -1 : 1;
        tx = x + side * (node.width * 0.44 + 16); ty = y - node.height / 2 + (index % 2 ? 16 : -16);
      } else {
        const side = index === 0 || index === 3 || index === 5 ? -1 : 1;
        const spread = index;
        tx = x + side * (node.width * 0.44 + 40);
        ty = y + ([ -76, -34, 54, 86, 10, -16, 64 ][spread]) - node.height / 2;
      }
      if (this.frameWidth < 680 && record.id === this.selectedId) { tx = (this.frameWidth - node.width) / 2; ty = 238; }
      const leftReserved = tx < this.reserved.left && ty < this.frameHeight - this.reserved.bottom && ty + node.height > 70;
      const rightReserved = tx + node.width > this.frameWidth - this.reserved.right && ty < Math.min(480, this.frameHeight - this.reserved.bottom - 70);
      if (this.frameWidth >= 680 && (leftReserved || rightReserved)) {
        // Keep annotations near their anchor. Moving a collision to the opposite
        // edge creates long, misleading leaders across the nucleus.
        const minSafeX = this.reserved.left + 8;
        const maxSafeX = this.frameWidth - this.reserved.right - node.width - 8;
        tx = THREE.MathUtils.clamp(tx, minSafeX, Math.max(minSafeX, maxSafeX));
      }
      candidates.push({ id: record.id, x: tx, y: ty, width: node.width, height: node.height,
        priority: record.id === this.selectedId ? 100 : 10, depth: this.projected.z, facing, visible });
    }
    const mobile = this.frameWidth < 680;
    const visibleDomains = candidates.filter(item => item.visible)
      .sort((left, right) => right.facing - left.facing || left.y - right.y)
      .slice(0, this.maxVisible ?? candidates.length);
    const packed = packAnnotationTargets(visibleDomains,
      { width: this.frameWidth, height: this.frameHeight, top: mobile ? 42 : 82, bottom: mobile ? 50 : 110 }, mobile ? 8 : 14);
    const byId = new Map(packed.map(item => [item.id, item]));

    for (const record of this.records) {
      const node = this.nodes.get(record.id)!;
      const place = byId.get(record.id);
      node.button.hidden = !place;
      node.button.classList.toggle('is-selected', record.id === this.selectedId);
      node.leader.classList.toggle('leader-selected', record.id === this.selectedId);
      if (place) {
        const easing = reducedMotion ? 1 : 0.22;
        node.x += (place.placedX - node.x) * easing; node.y += (place.placedY - node.y) * easing;
        node.button.style.transform = `translate3d(${node.x.toFixed(2)}px, ${node.y.toFixed(2)}px, 0)`;
      } else node.button.style.transform = 'translate3d(-10000px, -10000px, 0)';
      if (!place) { node.leader.setAttribute('d', ''); continue; }
      this.world.set(...record.anchor).applyMatrix4(this.root.matrixWorld).project(this.camera);
      const ax = (this.world.x * 0.5 + 0.5) * this.frameWidth;
      const ay = (-this.world.y * 0.5 + 0.5) * this.frameHeight;
      // Labels ease toward their packed targets. Route to their rendered position,
      // not the future target, so the leader stays visually attached during rotation.
      const labelX = node.x;
      const labelY = node.y;
      const labelCenterX = labelX + node.width / 2;
      const attachLeft = labelCenterX >= ax;
      node.button.classList.toggle('is-anchor-right', !attachLeft);
      const ex = attachLeft ? labelX + node.markerStart : labelX + node.markerEnd;
      const ey = labelY + node.height / 2;
      node.leader.setAttribute('d', `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`);
    }
    this.svg.setAttribute('viewBox', `0 0 ${this.frameWidth} ${this.frameHeight}`);
    for (const [id, node] of this.nodes) node.directory.setAttribute('aria-pressed', String(id === this.selectedId));
    this.projectionMsTotal += performance.now() - start; this.projectionUpdates++;
  }

  private measureLabels() {
    for (const node of this.nodes.values()) {
      this.measuredLabels++;
      const rect = node.button.getBoundingClientRect();
      if (rect.width > 0) {
        node.width = rect.width; node.height = rect.height;
        const marker = node.button.querySelector<HTMLElement>('.annotation-marker')?.getBoundingClientRect();
        if (marker) {
          node.markerStart = marker.left + marker.width / 2 - rect.left;
          node.markerEnd = rect.right - marker.left - marker.width / 2;
        }
      }
    }
  }
  private syncSelection() {
    for (const [id, node] of this.nodes) {
      node.button.setAttribute('aria-pressed', String(id === this.selectedId));
      node.button.classList.toggle('is-selected', id === this.selectedId);
    }
  }
}

export const domainAnchorIndex = (record: DomainVisualizationRecord, regions: readonly THREE.Vector3[] = FOCUS_REGIONS) => {
  const vector = new THREE.Vector3(...record.anchor).normalize();
  let match = -1, score = -Infinity;
  regions.forEach((region, index) => { const dot = vector.dot(region); if (dot > score) { score = dot; match = index; } });
  return match;
};
