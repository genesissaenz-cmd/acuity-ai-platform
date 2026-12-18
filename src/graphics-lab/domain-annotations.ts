import * as THREE from 'three';
import { type DomainVisualizationRecord } from './domain-contract.ts';
import { FOCUS_REGIONS } from './spatial-interaction.ts';

export type AnnotationComposition = 'constellation' | 'surface' | 'observatory';
const compositions: Record<AnnotationComposition, string> = { constellation: 'Spatial Constellation', surface: 'Surface Intelligence', observatory: 'Asymmetric Observatory' };

/** Semantic HTML labels and SVG leaders projected from the existing Three.js camera. */
export class DomainAnnotations {
  private records: readonly DomainVisualizationRecord[] = [];
  private selectedId: string | null = null;
  private composition: AnnotationComposition = 'observatory';
  private maxVisible: number | null = null;
  private readonly nodes = new Map<string, { button: HTMLButtonElement; directory: HTMLButtonElement; leader: SVGPathElement; marker: HTMLElement; x: number; y: number; width: number; height: number }>();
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
  private reserved = { left: 258, right: 292, bottom: 88 };
  private observer: ResizeObserver;
  private labelObserver: ResizeObserver;

  constructor(private readonly root: THREE.Group, private readonly camera: THREE.PerspectiveCamera,
    private readonly host: HTMLElement, private readonly onSelect: (id: string) => void,
    private readonly focusRegions: readonly THREE.Vector3[] = FOCUS_REGIONS) {
    this.layer = host.querySelector<HTMLElement>('[data-annotations]')!;
    this.svg = host.querySelector<SVGSVGElement>('[data-leaders]')!;
    this.observer = new ResizeObserver(entries => {
      const box = entries.find(entry => entry.target === host)?.contentRect;
      if (!box) return;
      this.frameWidth = box.width; this.frameHeight = box.height;
      this.measureLabels();
      this.update();
    });
    this.observer.observe(host);
    this.labelObserver = new ResizeObserver(() => {
      this.measureLabels();
      this.update();
    });
    host.querySelectorAll<HTMLButtonElement>('[data-composition]').forEach(button => button.addEventListener('click', () => {
      this.setComposition(button.dataset.composition as AnnotationComposition);
    }));
  }

  setData(records: readonly DomainVisualizationRecord[], selectedId: string | null) {
    this.records = records;
    this.selectedId = records.some(record => record.id === selectedId) ? selectedId : null;
    this.layer.replaceChildren();
    this.svg.replaceChildren();
    this.labelObserver.disconnect();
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
      this.labelObserver.observe(button);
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
      this.nodes.set(record.id, { button, directory: row, leader, marker: button.querySelector<HTMLElement>('.annotation-marker')!, x: 0, y: 0, width: 150, height: 38 });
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
  dispose() { this.observer.disconnect(); this.labelObserver.disconnect(); this.nodes.clear(); }

  update(reducedMotion = false) {
    const start = performance.now();
    if (!this.records.length || !this.host.isConnected) return;
    this.root.updateMatrixWorld(true); this.camera.updateMatrixWorld(true);
    this.camera.getWorldPosition(this.cameraPosition);
    const nucleusCenter = new THREE.Vector3().applyMatrix4(this.root.matrixWorld).project(this.camera);
    const centerX = (nucleusCenter.x * 0.5 + 0.5) * this.frameWidth;
    const centerY = (-nucleusCenter.y * 0.5 + 0.5) * this.frameHeight;
    const candidates: Array<{ id: string; x: number; y: number; width: number; height: number; priority: number; depth: number; facing: number; visible: boolean; ux: number; uy: number }> = [];
    for (const record of this.records) {
      const node = this.nodes.get(record.id)!;
      const anchor = new THREE.Vector3(...record.anchor);
      this.world.copy(anchor).applyMatrix4(this.root.matrixWorld);
      const normal = anchor.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(this.root.matrixWorld)).normalize();
      const facing = normal.dot(this.cameraPosition.clone().sub(this.world).normalize());
      this.projected.copy(this.world).project(this.camera);
      const x = (this.projected.x * 0.5 + 0.5) * this.frameWidth;
      const y = (-this.projected.y * 0.5 + 0.5) * this.frameHeight;
      const visible = this.projected.z > -1 && this.projected.z < 1 && x > -25 && x < this.frameWidth + 25 && y > -25 && y < this.frameHeight + 25;
      // Leave a deliberate leader run between the particle node and title.
      // A tiny gap made the annotations read as if they were touching nodes.
      const labelGap = 122;
      const radialX = x - centerX;
      const radialY = y - centerY;
      const radialLength = Math.hypot(radialX, radialY) || 1;
      const ux = radialX / radialLength;
      const uy = radialY / radialLength;
      const halfW = node.width / 2;
      const halfH = node.height / 2;
      const radialReach = Math.abs(ux) * halfW + Math.abs(uy) * halfH + labelGap;
      const radialTarget = { x: x + ux * radialReach - halfW, y: y + uy * radialReach - halfH };
      // The domain list and hero heading occupy only part of the left rail.
      // A full-width reserved inset was pushing left-side cards back across
      // their anchor even when there was clear space above the directory.
      // The left rail contains the domain directory. Reserve enough of it to
      // keep outward-facing labels from landing on top of the directory, while
      // scaling the rail down on narrower screens.
      const leftBound = this.frameWidth < 680 ? 18 : Math.max(18, Math.min(this.reserved.left, this.frameWidth * 0.255));
      const rightBound = this.frameWidth >= 680 ? this.frameWidth - this.reserved.right - node.width - 8 : this.frameWidth - node.width - 8;
      const topBound = this.frameWidth < 680 ? 42 : 24;
      const bottomBound = this.frameHeight - (this.frameWidth < 680 ? 50 : this.reserved.bottom) - node.height;
      const horizontal = ux < 0
        ? { x: x - node.width - labelGap, y: y - halfH }
        : { x: x + labelGap, y: y - halfH };
      const vertical = uy < 0
        ? { x: x - halfW, y: y - node.height - labelGap }
        : { x: x - halfW, y: y + labelGap };
      // When the nearest edge is blocked by the header, directory, or task
      // composer, fan out along nearby outward diagonals. This keeps a useful
      // leader length without placing the title card back across the node.
      const diagonal = [Math.PI / 6, -Math.PI / 6, Math.PI / 4, -Math.PI / 4, Math.PI / 3, -Math.PI / 3]
        .map(angle => {
          const directionX = ux * Math.cos(angle) - uy * Math.sin(angle);
          const directionY = ux * Math.sin(angle) + uy * Math.cos(angle);
          const reach = Math.abs(directionX) * halfW + Math.abs(directionY) * halfH + labelGap;
          return { x: x + directionX * reach - halfW, y: y + directionY * reach - halfH };
        });
      const outwardCandidates = [...(Math.abs(ux) >= Math.abs(uy) ? [horizontal, vertical] : [vertical, horizontal]), ...diagonal]
        .map(target => ({
          // Clamp within the viewport, then verify that the rendered card still
          // lies outward of this point. Never let a reserved panel reverse it.
          x: THREE.MathUtils.clamp(target.x, leftBound, Math.max(leftBound, rightBound)),
          y: THREE.MathUtils.clamp(target.y, topBound, Math.max(topBound, bottomBound)),
        }))
        .map(target => {
          const dx = target.x + halfW - x;
          const dy = target.y + halfH - y;
          const centerDistance = Math.hypot(dx, dy);
          const edgeScale = Math.min(
            Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity,
            Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity,
          );
          return { ...target,
            outward: dx * ux + dy * uy,
            leaderLength: centerDistance * (1 - edgeScale),
          };
        })
        // If an edge clamp squeezes a card back against its node, reject that
        // side and try the next outward edge. Positive alone allowed labels to
        // technically face outward while leaving almost no visible leader.
        .filter(target => target.outward > 0 && target.leaderLength >= 64);
      // The node's dominant screen axis determines the card side. If a panel
      // blocks that side, use its perpendicular outer side instead.
      const bestAvailable = outwardCandidates[0];
      let tx = bestAvailable?.x ?? THREE.MathUtils.clamp(radialTarget.x, leftBound, Math.max(leftBound, rightBound));
      let ty = bestAvailable?.y ?? THREE.MathUtils.clamp(radialTarget.y, topBound, Math.max(topBound, bottomBound));
      if (this.frameWidth < 680 && record.id === this.selectedId) { tx = (this.frameWidth - node.width) / 2; ty = 238; }
      candidates.push({ id: record.id, x: tx, y: ty, width: node.width, height: node.height,
        priority: record.id === this.selectedId ? 100 : 10, depth: this.projected.z, facing, visible, ux, uy });
    }
    const mobile = this.frameWidth < 680;
    const visibleDomains = candidates.filter(item => item.visible)
      .sort((left, right) => right.facing - left.facing || left.y - right.y)
      .slice(0, this.maxVisible ?? candidates.length);
    // Resolve collisions by moving each card farther along its own outward
    // vector. Generic vertical packing can push a bottom-facing card above its
    // node (or a left-facing card to the node's right), reversing the intended
    // spatial relationship. Keep every adjustment on the same radial side.
    const bounds = {
      left: this.frameWidth < 680 ? 18 : Math.max(18, Math.min(this.reserved.left, this.frameWidth * 0.255)),
      right: this.frameWidth >= 680 ? this.frameWidth - this.reserved.right - 8 : this.frameWidth - 8,
      top: mobile ? 42 : 82,
      bottom: this.frameHeight - (mobile ? 50 : 110),
    };
    const placed: Array<{ id: string; x: number; y: number; width: number; height: number }> = [];
    for (const item of [...visibleDomains].sort((a, b) => b.priority - a.priority || a.y - b.y || a.x - b.x)) {
      let x = THREE.MathUtils.clamp(item.x, bounds.left, Math.max(bounds.left, bounds.right - item.width));
      let y = THREE.MathUtils.clamp(item.y, bounds.top, Math.max(bounds.top, bounds.bottom - item.height));
      const step = mobile ? 10 : 14;
      for (let attempt = 0; attempt < visibleDomains.length * 8; attempt++) {
        const collision = placed.some(other => x < other.x + other.width + step && x + item.width + step > other.x &&
          y < other.y + other.height + step && y + item.height + step > other.y);
        if (!collision) break;
        const nextX = THREE.MathUtils.clamp(x + item.ux * step, bounds.left, Math.max(bounds.left, bounds.right - item.width));
        const nextY = THREE.MathUtils.clamp(y + item.uy * step, bounds.top, Math.max(bounds.top, bounds.bottom - item.height));
        if (Math.abs(nextX - x) < 0.1 && Math.abs(nextY - y) < 0.1) break;
        x = nextX; y = nextY;
      }
      placed.push({ id: item.id, x, y, width: item.width, height: item.height });
    }
    const byId = new Map(placed.map(item => [item.id, { placedX: item.x, placedY: item.y }]));

    for (const record of this.records) {
      const node = this.nodes.get(record.id)!;
      const place = byId.get(record.id);
      node.button.hidden = !place;
      node.button.classList.toggle('is-selected', record.id === this.selectedId);
      node.leader.classList.toggle('leader-selected', record.id === this.selectedId);
      if (place) {
        const lag = Math.hypot(place.placedX - node.x, place.placedY - node.y);
        const easing = reducedMotion ? 1 : Math.min(0.82, 0.38 + lag / 400);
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
      const labelRight = labelX + node.width;
      const labelBottom = labelY + node.height;
      const cx = labelX + node.width / 2;
      const cy = labelY + node.height / 2;
      const dx = ax - cx;
      const dy = ay - cy;
      // Place the marker at the exact rectangle intersection along the ray
      // from label center to anchor. The SVG leader uses this same point, so
      // diagonal labels cannot end on the wrong side during rotation.
      const edgeScale = Math.min(
        Math.abs(dx) > 0.001 ? node.width / 2 / Math.abs(dx) : Infinity,
        Math.abs(dy) > 0.001 ? node.height / 2 / Math.abs(dy) : Infinity,
      );
      const ex = cx + dx * edgeScale;
      const ey = cy + dy * edgeScale;
      node.marker.style.left = `${(ex - labelX).toFixed(2)}px`;
      node.marker.style.top = `${(ey - labelY).toFixed(2)}px`;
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
