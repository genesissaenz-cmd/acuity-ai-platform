import * as THREE from 'three';
import { domainAnchorFor } from './domain-contract.ts';

export type SpatialMode = 'overview' | 'pointer-exploration' | 'manual-rotation' | 'region-focus' | 'deeper-inspection' | 'reduced-motion';

export type SpatialSettings = {
  interactionEnabled: boolean;
  pointerParallaxEnabled: boolean;
  particleResponseEnabled: boolean;
  focusLightingEnabled: boolean;
  ambientRotationEnabled: boolean;
  manualRotationEnabled: boolean;
  pointerParallaxIntensity: number;
  pointerSmoothing: number;
  rotationSensitivity: number;
  inertia: number;
  damping: number;
  ambientRotationSpeed: number;
  zoomMinimum: number;
  zoomMaximum: number;
  cameraFocusDistance: number;
  transitionDuration: number;
  focusIlluminationStrength: number;
  unfocusedRegionAttenuation: number;
  particleResponseIntensity: number;
  inspectionDepth: number;
  shadowDetail: number;
};

export const createFocusRegions = (count: number) => Array.from({ length: Math.max(0, Math.min(64, Math.floor(count))) }, (_, index) => {
  return new THREE.Vector3(...domainAnchorFor(index, count)).normalize();
});
export const FOCUS_REGIONS = createFocusRegions(7);

const BASE_ROTATION = new THREE.Vector2(0.46, 0.12);
const wrapAngle = (angle: number) => THREE.MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI;
const smoother = (value: number) => value * value * value * (value * (value * 6 - 15) + 10);
const expFactor = (rate: number, dt: number) => 1 - Math.exp(-Math.max(0, rate) * dt);

type Transition = {
  elapsed: number;
  duration: number;
  fromPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  fromRotation: THREE.Vector2;
  fromInspection: number;
  toInspection: number;
};

export class SpatialInteractionController {
  readonly pointerLocal = new THREE.Vector3(99, 99, 99);
  readonly focusLocal = new THREE.Vector3(0, 0, 1);
  readonly parallax = new THREE.Vector2();
  readonly raycaster = new THREE.Raycaster();
  selectedRegion: number | null = null;
  mode: SpatialMode = 'overview';
  dragging = false;
  dragDistance = 0;
  inspection = 0;
  private inspectionTarget = 0;
  transitionProgress = 1;
  pointerStrength = 0;
  private pointerNdc = new THREE.Vector2();
  private pointerActive = false;
  private pointerTarget = new THREE.Vector2();
  private lookTarget = new THREE.Vector3();
  private rotation = BASE_ROTATION.clone();
  private overviewRotation = BASE_ROTATION.clone();
  private velocity = new THREE.Vector2();
  private transition: Transition | null = null;
  private zoomDistance = 3.25;
  private ambientElapsed = 0;
  private reducedMotion = false;
  private readonly zeroPointer = new THREE.Vector2();
  private readonly focusTarget = new THREE.Vector3();
  private readonly focusWorld = new THREE.Vector3();
  private readonly rootWorld = new THREE.Vector3();
  private readonly raySphere = new THREE.Sphere();
  private readonly rayHit = new THREE.Vector3();
  private readonly localHit = new THREE.Vector3();
  private readonly inverseRootMatrix = new THREE.Matrix4();
  private readonly cameraDirection = new THREE.Vector3(0, 0, 1);
  private readonly cameraPose = { target: new THREE.Vector3(), position: new THREE.Vector3() };
  private readonly viewCenter = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly root: THREE.Group, center = new THREE.Vector3(),
    private readonly focusRegions: readonly THREE.Vector3[] = FOCUS_REGIONS) {
    this.viewCenter.copy(center);
    this.rotation.set(root.rotation.x, root.rotation.y);
    this.zoomDistance = camera.position.length();
    this.camera.lookAt(this.lookTarget);
  }

  setViewCenter(center: THREE.Vector3) {
    this.viewCenter.copy(center);
  }

  setPointer(ndc: THREE.Vector2) {
    this.pointerNdc.copy(ndc);
    this.pointerActive = true;
    this.pointerTarget.copy(ndc);
  }

  clearPointer() {
    this.pointerActive = false;
    this.pointerTarget.set(0, 0);
  }

  beginDrag() {
    this.dragging = true;
    this.dragDistance = 0;
    this.velocity.set(0, 0);
    this.transition = null;
    if (this.selectedRegion === null) this.mode = 'manual-rotation';
  }

  dragBy(deltaX: number, deltaY: number, deltaSeconds: number, settings: SpatialSettings) {
    if (!this.dragging || !settings.manualRotationEnabled || !settings.interactionEnabled) return;
    this.dragDistance += Math.abs(deltaX) + Math.abs(deltaY);
    const dx = deltaX * settings.rotationSensitivity;
    const dy = deltaY * settings.rotationSensitivity;
    // Keep both axes continuously rotatable. Wrapping prevents precision loss
    // during long drags while preserving the same orientation at each seam.
    this.rotation.y = wrapAngle(this.rotation.y + dx);
    this.rotation.x = wrapAngle(this.rotation.x + dy);
    this.root.rotation.set(this.rotation.x, this.rotation.y, 0);
    const safeDelta = Math.max(0.008, deltaSeconds);
    this.velocity.set(dx / safeDelta, dy / safeDelta);
  }

  endDrag(settings: SpatialSettings) {
    this.dragging = false;
    if (this.selectedRegion !== null) this.mode = this.inspection > 0.02 ? 'deeper-inspection' : 'region-focus';
    else this.mode = this.pointerActive && settings.interactionEnabled ? 'pointer-exploration' : 'overview';
  }

  setOverviewDistance(distance: number, settings: SpatialSettings) {
    this.zoomDistance = THREE.MathUtils.clamp(distance, settings.zoomMinimum, settings.zoomMaximum);
  }

  setRotation(x: number, y: number) {
    this.overviewRotation.set(x, y);
    this.rotation.set(x, y);
    if (!this.transition && this.selectedRegion === null) this.root.rotation.set(x, y, 0);
  }

  selectRegion(index: number, settings: SpatialSettings, reducedMotion = this.reducedMotion) {
    if (!this.focusRegions.length) return;
    const fromInspection = this.inspection;
    this.selectedRegion = THREE.MathUtils.clamp(Math.round(index), 0, this.focusRegions.length - 1);
    this.inspectionTarget = 0;
    this.mode = reducedMotion ? 'reduced-motion' : 'region-focus';
    this.startTransition(settings, reducedMotion, fromInspection);
  }

  inspect(depth: number, settings: SpatialSettings, reducedMotion = this.reducedMotion, regionIndex = 0) {
    const fromInspection = this.inspection;
    if (this.selectedRegion === null && this.focusRegions.length) this.selectedRegion = THREE.MathUtils.clamp(Math.round(regionIndex), 0, this.focusRegions.length - 1);
    this.inspectionTarget = THREE.MathUtils.clamp(depth, 0, 1);
    this.mode = reducedMotion ? 'reduced-motion' : 'deeper-inspection';
    this.startTransition(settings, reducedMotion, fromInspection);
  }

  returnToOverview(settings: SpatialSettings, reducedMotion = this.reducedMotion) {
    const fromInspection = this.inspection;
    this.selectedRegion = null;
    this.inspectionTarget = 0;
    this.mode = reducedMotion ? 'reduced-motion' : 'overview';
    this.velocity.set(0, 0);
    this.startTransition(settings, reducedMotion, fromInspection);
  }

  zoomBy(amount: number, settings: SpatialSettings, reducedMotion = this.reducedMotion) {
    this.zoomDistance = THREE.MathUtils.clamp(this.zoomDistance + amount, settings.zoomMinimum, settings.zoomMaximum);
    this.startTransition({ ...settings, transitionDuration: Math.min(settings.transitionDuration, 360) }, reducedMotion, this.inspection);
  }

  nearestRegion(ndc: THREE.Vector2) {
    this.raycaster.setFromCamera(ndc, this.camera);
    this.root.updateMatrixWorld(true);
    this.rootWorld.set(0, 0, 0).applyMatrix4(this.root.matrixWorld);
    const radius = Math.max(0.1, this.root.scale.x * 1.04);
    this.raySphere.set(this.rootWorld, radius);
    const hit = this.raycaster.ray.intersectSphere(this.raySphere, this.rayHit);
    if (!hit) return null;
    const localHit = this.localHit.copy(hit).applyMatrix4(this.inverseRootMatrix.copy(this.root.matrixWorld).invert()).normalize();
    let bestIndex = 0;
    let bestDot = -Infinity;
    this.focusRegions.forEach((region, index) => {
      const dot = localHit.dot(region);
      if (dot > bestDot) { bestDot = dot; bestIndex = index; }
    });
    return bestIndex;
  }

  update(dt: number, settings: SpatialSettings, reducedMotion: boolean) {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.reducedMotion = reducedMotion;
    if (!this.dragging && !reducedMotion && Math.hypot(this.velocity.x, this.velocity.y) > 0.002) {
      this.rotation.y = wrapAngle(this.rotation.y + this.velocity.x * step);
      this.rotation.x = wrapAngle(this.rotation.x + this.velocity.y * step);
      const friction = Math.exp(-settings.damping * step) * THREE.MathUtils.lerp(0.45, 0.99, THREE.MathUtils.clamp(settings.inertia, 0, 1));
      this.velocity.multiplyScalar(friction);
      if (Math.hypot(this.velocity.x, this.velocity.y) < 0.025) this.velocity.set(0, 0);
    }
    if (!this.dragging && !this.transition && !reducedMotion && settings.ambientRotationEnabled && this.selectedRegion === null) {
      this.ambientElapsed += step;
      this.rotation.y = wrapAngle(this.rotation.y + settings.ambientRotationSpeed * step);
    }

    if (this.transition) {
      const transition = this.transition;
      transition.elapsed += step;
      const linear = reducedMotion ? 1 : Math.min(1, transition.elapsed / transition.duration);
      this.transitionProgress = smoother(linear);
      this.root.rotation.x = THREE.MathUtils.lerp(transition.fromRotation.x, this.selectedRegion === null ? this.overviewRotation.x : transition.fromRotation.x, this.transitionProgress);
      this.root.rotation.y = THREE.MathUtils.lerp(transition.fromRotation.y, this.selectedRegion === null ? this.overviewRotation.y : transition.fromRotation.y, this.transitionProgress);
      this.rotation.set(this.root.rotation.x, this.root.rotation.y);
      this.inspection = THREE.MathUtils.lerp(transition.fromInspection, transition.toInspection, this.transitionProgress);
      const desired = this.desiredCameraPose(settings, transition.toInspection);
      this.camera.position.copy(transition.fromPosition).lerp(desired.position, this.transitionProgress);
      this.lookTarget.copy(transition.fromTarget).lerp(desired.target, this.transitionProgress);
      if (linear >= 1) {
        this.transition = null;
        this.transitionProgress = 1;
        this.rotation.set(this.root.rotation.x, this.root.rotation.y);
        this.inspection = transition.toInspection;
        this.lookTarget.copy(desired.target);
      }
    } else {
      this.root.rotation.set(this.rotation.x, this.rotation.y, 0);
      const desired = this.desiredCameraPose(settings);
      const follow = reducedMotion ? 1 : expFactor(11, step);
      this.camera.position.lerp(desired.position, follow);
      this.lookTarget.lerp(desired.target, follow);
    }
    this.camera.lookAt(this.lookTarget);
    this.camera.updateMatrixWorld(true);

    const pointerEase = expFactor(settings.pointerSmoothing, step);
    this.parallax.lerp(this.pointerActive && settings.interactionEnabled && settings.pointerParallaxEnabled ? this.pointerTarget : this.zeroPointer, pointerEase);
    this.pointerStrength = THREE.MathUtils.damp(this.pointerStrength, this.pointerActive && settings.interactionEnabled && settings.particleResponseEnabled && !reducedMotion ? 1 : 0, settings.pointerSmoothing, step);
    if (this.pointerActive && settings.interactionEnabled && settings.particleResponseEnabled) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      this.root.updateMatrixWorld(true);
      this.rootWorld.set(0, 0, 0).applyMatrix4(this.root.matrixWorld);
      const radius = Math.max(0.1, this.root.scale.x * 1.04);
      this.raySphere.set(this.rootWorld, radius);
      const hit = this.raycaster.ray.intersectSphere(this.raySphere, this.rayHit);
      if (hit) this.pointerLocal.copy(hit).applyMatrix4(this.inverseRootMatrix.copy(this.root.matrixWorld).invert());
      else this.pointerLocal.set(99, 99, 99);
    } else this.pointerLocal.set(99, 99, 99);
    if (this.selectedRegion !== null && this.focusRegions[this.selectedRegion]) this.focusLocal.copy(this.focusRegions[this.selectedRegion]);
    if (!this.dragging && !this.transition && this.selectedRegion === null) this.mode = this.pointerActive ? 'pointer-exploration' : 'overview';
    return {
      pointerLocal: this.pointerLocal,
      pointerStrength: this.pointerStrength * settings.particleResponseIntensity,
      focusLocal: this.focusLocal,
      focusStrength: this.selectedRegion === null || !settings.focusLightingEnabled ? 0 : (1 - this.inspection * 0.12),
      inspectionDepth: this.selectedRegion === null ? 0 : this.inspection,
      focusRegion: this.selectedRegion,
      transitionProgress: this.transitionProgress,
      parallax: this.parallax,
      mode: reducedMotion ? 'reduced-motion' as const : this.mode,
    };
  }

  private desiredCameraPose(settings: SpatialSettings, inspection = this.inspection) {
    const target = this.cameraPose.target.copy(this.viewCenter);
    const direction = this.cameraDirection.set(0, 0, 1);
    let distance = this.zoomDistance;
    if (this.selectedRegion !== null) {
      const region = this.focusRegions[this.selectedRegion];
      this.root.updateMatrixWorld(true);
      this.rootWorld.set(0, 0, 0).applyMatrix4(this.root.matrixWorld);
      this.focusWorld.copy(region).applyMatrix4(this.root.matrixWorld);
      direction.copy(this.focusWorld).sub(this.rootWorld).normalize();
      this.focusTarget.copy(region).multiplyScalar(0.16 + inspection * 0.13).applyMatrix4(this.root.matrixWorld);
      target.copy(this.focusTarget);
      distance = THREE.MathUtils.clamp(settings.cameraFocusDistance + (this.zoomDistance - 3.25) - inspection * 0.34, settings.zoomMinimum, settings.zoomMaximum);
    }
    if (this.selectedRegion === null && settings.interactionEnabled && settings.pointerParallaxEnabled) {
      target.x += this.parallax.x * settings.pointerParallaxIntensity * 0.16;
      target.y += this.parallax.y * settings.pointerParallaxIntensity * 0.1;
    }
    this.cameraPose.position.copy(target).addScaledVector(direction, distance);
    return this.cameraPose;
  }

  private startTransition(settings: SpatialSettings, reducedMotion: boolean, fromInspection: number) {
    const fromPosition = this.camera.position.clone();
    const fromTarget = this.lookTarget.clone();
    const fromRotation = new THREE.Vector2(this.root.rotation.x, this.root.rotation.y);
    this.transition = { elapsed: 0, duration: Math.max(0.4, settings.transitionDuration / 1000), fromPosition, fromTarget, fromRotation, fromInspection, toInspection: this.inspectionTarget };
    this.transitionProgress = 0;
    if (reducedMotion) {
      this.inspection = this.inspectionTarget;
      const desired = this.desiredCameraPose(settings);
      this.root.rotation.set(this.selectedRegion === null ? this.overviewRotation.x : fromRotation.x, this.selectedRegion === null ? this.overviewRotation.y : fromRotation.y, 0);
      this.rotation.set(this.root.rotation.x, this.root.rotation.y);
      this.camera.position.copy(desired.position);
      this.lookTarget.copy(desired.target);
      this.camera.lookAt(this.lookTarget);
      this.transition = null;
      this.transitionProgress = 1;
    }
  }
}
