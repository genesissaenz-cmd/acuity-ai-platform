import { platinumRefined as platinum } from './platinum-preset.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { createParticleSystem, type ParticleLayer, type ParticleOptions, type ParticleSystemHandle, updateParticleSystem } from '../graphics-lab/particles.js';
import { DomainAnnotations, domainAnchorIndex } from '../graphics-lab/domain-annotations.js';
import type { DomainVisualizationRecord } from '../graphics-lab/domain-contract.js';
import { fullDomainFixture } from '../graphics-lab/domain-fixtures.js';
import { createFocusRegions, SpatialInteractionController, type SpatialSettings } from '../graphics-lab/spatial-interaction.js';

type OverviewConcept = 'photonic' | 'observatory' | 'studio';
type OverviewEvents = { onDissipated?(): void; onSelectDomain(id: string): void; onReturnToOverview(): void; onWebglUnavailable(): void; onContextState(state: 'lost' | 'restored'): void };
type OverviewStats = {
  instanceId: string;
  renderer: 'Three.js WebGLRenderer';
  webgl: string;
  dpr: number;
  drawingBuffer: [number, number];
  postTarget: [number, number];
  bloomTarget: [number, number];
  particles: number;
  selectedDomainId: string | null;
  renderCalls: number;
  renderedFrames: number;
  contextLost: boolean;
  canvasConnected: boolean;
  lastRenderedAt: number | null;
  geometries: number;
  textures: number;
  averageFrameIntervalMs: number;
  averageCpuSubmitMs: number;
  lastGpuRenderMs: number | null;
};

export type SpatialNucleusHandle = {
  setActive(active: boolean): void;
  setDeparting(departing: boolean): void;
  readonly morphProgress: number;
  selectDomain(id: string): void;
  setDomains(records: readonly DomainVisualizationRecord[]): void;
  returnToOverview(): void;
  dispose(): void;
  readonly stats: OverviewStats;
};

declare global {
  interface Window { __acuitySpatialOverview?: SpatialNucleusHandle; }
}

const baseSettings: SpatialSettings = {
  interactionEnabled: true, pointerParallaxEnabled: true, particleResponseEnabled: true, focusLightingEnabled: true,
  ambientRotationEnabled: true, manualRotationEnabled: true, pointerParallaxIntensity: 0.045, pointerSmoothing: 8,
  rotationSensitivity: 0.0065, inertia: 0.88, damping: 6.5, ambientRotationSpeed: 0.008,
  zoomMinimum: 2.7, zoomMaximum: 4.1, cameraFocusDistance: 3.08, transitionDuration: 680,
  focusIlluminationStrength: 0.38, unfocusedRegionAttenuation: 0.76, particleResponseIntensity: 0.3,
  inspectionDepth: 0.4, shadowDetail: 0.26,
};

const layout = (concept: OverviewConcept, width: number, height: number) => {
  const centerFraction = concept === 'observatory' ? 0.405 : concept === 'studio' ? 0.47 : 0.49;
  const verticalFraction = concept === 'photonic' ? (width <= 820 ? 0.5 : 0.43) : concept === 'observatory' ? 0.49 : 0.50;
  const sizeFraction = concept === 'photonic' ? (width <= 820 ? 0.86 : 0.645) : concept === 'observatory' ? 0.70 : 0.67;
  const fov = THREE.MathUtils.degToRad(37);
  const distance = 3.25;
  const visibleHeight = 2 * distance * Math.tan(fov / 2);
  const center = new THREE.Vector3((centerFraction - 0.5) * visibleHeight * width / height, (0.5 - verticalFraction) * visibleHeight, 0);
  const scale = sizeFraction * visibleHeight / 2;
  const mobileScaleLimit = width < 640 ? width * 0.76 * visibleHeight / (2 * height) : scale;
  return { center, scale: Math.min(scale, mobileScaleLimit), fov };
};

export function mountSpatialNucleus(canvas: HTMLCanvasElement, host: HTMLElement, concept: OverviewConcept, events: OverviewEvents,
  authorizedDomains: readonly DomainVisualizationRecord[] = fullDomainFixture, initiallyDeparting = false): SpatialNucleusHandle {
  const unavailableStats: OverviewStats = { instanceId: 'unavailable', renderer: 'Three.js WebGLRenderer', webgl: 'unavailable', dpr: 1, drawingBuffer: [0, 0], postTarget: [0, 0], bloomTarget: [0, 0], particles: 0, selectedDomainId: null, renderCalls: 0, renderedFrames: 0, contextLost: false, canvasConnected: false, lastRenderedAt: null, geometries: 0, textures: 0, averageFrameIntervalMs: 0, averageCpuSubmitMs: 0, lastGpuRenderMs: null };
  const empty: SpatialNucleusHandle = { setActive() {}, setDeparting() {}, morphProgress: 0, selectDomain() {}, setDomains() {}, returnToOverview() {}, dispose() {}, get stats() { return unavailableStats; } };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  } catch {
    canvas.hidden = true;
    events.onWebglUnavailable();
    return empty;
  }

  const scene = new THREE.Scene();
  scene.background = null;
  let renderingPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
  const rendererPixelRatio = () => renderingPixelRatio;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(rendererPixelRatio());
  renderer.info.autoReset = false;

  const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 60);
  camera.position.set(0, 0, 3.25);
  const root = new THREE.Group();
  scene.add(root);
  const composition = layout(concept, host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
  root.position.copy(composition.center);
  root.scale.setScalar(composition.scale);
  const focusRegions = createFocusRegions(authorizedDomains.length);
  const spatial = new SpatialInteractionController(camera, root, composition.center, focusRegions);
  const study = new URLSearchParams(location.search);
  const refined = !study.has('density') && study.get('preset') !== 'balanced';
  const baseline = study.get('density') === 'baseline';
  const surfaceCount = ({ delicate: 12000, balanced: 16000, detailed: 22000, baseline: 26000 })[study.get('density') ?? ''] ?? (refined ? Math.min(platinum.surfaceCount, 16000) : 16000);
  const speed = baseline ? 1 : ({ refined: 1.25, balanced: 1.4, dynamic: 1.6 })[study.get('speed') ?? ''] ?? (refined ? platinum.ambientMultiplier : 1.4);
  const geometryTreatment = study.get('geometry') === 'photonic' || study.get('shape') === 'sphere' ? 'photonic' : study.get('geometry') === 'legacy' ? 'legacy' : 'organic';
  const scatteredShell = geometryTreatment === 'organic' && study.get('shell') !== 'previous';
  const settings = { ...baseSettings, ambientRotationSpeed: baseSettings.ambientRotationSpeed * speed };
  const systems: ParticleSystemHandle[] = [];
  const palette = { base: '#aab8c5', highlight: '#f3f8fc' };
  const qualityFactor = () => window.innerWidth < 640 ? 0.5 : rendererPixelRatio() >= 1.2 ? 0.78 : rendererPixelRatio() >= 1 ? 0.7 : 0.6;
  const options = (): ParticleOptions => ({
    formation: 'Photonic Sphere', surfaceCount, internalCount: baseline ? 6000 : refined ? Math.min(platinum.internalCount, 4200) : 4200, environmentCount: 0,
    surfaceDensity: 0.78, clusterDensity: 0.82, size: refined ? platinum.size : 1.24, sizeVariation: baseline ? 0.72 : refined ? platinum.sizeVariation : 0.86, opacity: 0.9,
    brightness: baseline ? 1.47 : refined ? platinum.brightness : 1.3, colorVariation: 0.52, internalDepth: 0.72, displacementAmplitude: geometryTreatment === 'legacy' ? platinum.displacementAmplitude : geometryTreatment === 'organic' && !scatteredShell ? (baseline ? 0.005 : 0.0035) : 0,
    motionSpeed: refined && !study.has('speed') ? platinum.surfaceMotion : 0.09 * (1 + (speed - 1) * 0.55), fresnelStrength: 0.72, imageMapEnabled: false,
    scatteredShell, volumetricInterior: scatteredShell && study.get('interior') !== 'previous',
    orbitalTreatment: 'pure', pixelRatio: renderer.getPixelRatio(),
  });
  let currentQualityFactor = -1;
  const rebuildParticles = () => {
    systems.forEach(system => { root.remove(system.points); system.dispose(); });
    systems.length = 0;
    const factor = qualityFactor();
    currentQualityFactor = factor;
    const opts = options();
    for (const [layer, count, seed] of [['surface', opts.surfaceCount, 7331], ['internal', opts.internalCount, 9157]] as const) {
      const actualCount = Math.max(3000, Math.round(count * factor));
      const system = createParticleSystem(layer as ParticleLayer, actualCount, opts, refined && layer === 'internal' ? platinum.internalPalette : palette, seed);
      root.add(system.points); systems.push(system);
      const uniforms = system.points.material.uniforms;
      uniforms.uScreenScatter.value = 1;
      uniforms.uFocalIntensity.value = 1.02;
      uniforms.uRimIntensity.value = 0.76;
      uniforms.uInternalBoost.value = concept === 'photonic' && refined ? 1.02 : 0.88;
      uniforms.uDepthFade.value = 0.32;
      uniforms.uDepthContrast.value = 0.7;
      uniforms.uParticleContrast.value = 1.16;
      uniforms.uShadowDetail.value = concept === 'photonic' && refined ? 0.34 : 0.28;
      uniforms.uDirectOutput.value = 0;
    }
  };
  rebuildParticles();

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), baseline ? 0.085 : refined ? platinum.bloom : 0.065, 0.18, 0.94);
  const outputPass = new OutputPass();
  const antialiasPass = new SMAAPass();
  composer.addPass(renderPass);
  if (study.get('bloom') !== 'off') composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(antialiasPass);

  let selectedDomainId: string | null = null;
  const annotations = new DomainAnnotations(root, camera, host, id => selectDomain(id), focusRegions);
  annotations.setSafeInsets(concept === 'photonic' ? { left: 400, right: 316, bottom: 38 }
    : concept === 'observatory' ? { left: 460, right: 400, bottom: 38 }
      : { left: 420, right: 340, bottom: 38 });
  annotations.setComposition(concept === 'photonic' ? 'constellation' : concept === 'observatory' ? 'observatory' : 'surface');
  // Keep the spatial field clear: show the three domains facing the camera,
  // then replace them with the next domains as the user rotates the nucleus.
  annotations.setMaxVisible(3);
  annotations.setData(authorizedDomains, null);

  let disposed = false;
  let contextLost = false;
  let visible = true;
  let active = true;
  let frameId = 0;
  let shaderTime = 0;
  let lastFrame = performance.now();
  let frameStart = performance.now();
  let frameCount = 0;
  let intervalSum = 0;
  let submitSum = 0;
  let lastGpuRenderMs: number | null = null;
  const rendererInstanceId = `spatial-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let renderedFrames = 0;
  let qualityWindowAt = performance.now();
  let qualityIntervalSum = 0;
  let qualityFrames = 0;
  let slowQualityWindows = 0;
  let fastQualityWindows = 0;
  let activeQuery: WebGLQuery | null = null;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const clearQuery = () => {
    if (!activeQuery) return;
    if (gl.getQueryParameter(activeQuery, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(timer!.GPU_DISJOINT_EXT)) {
      lastGpuRenderMs = Number(gl.getQueryParameter(activeQuery, gl.QUERY_RESULT)) / 1_000_000;
      gl.deleteQuery(activeQuery); activeQuery = null;
    } else if (gl.getParameter(timer!.GPU_DISJOINT_EXT)) { gl.deleteQuery(activeQuery); activeQuery = null; }
  };
  let stats: OverviewStats = { ...unavailableStats, webgl: gl.getParameter(gl.VERSION), dpr: renderer.getPixelRatio() };

  let currentDomains = authorizedDomains;
  const currentDomain = (id: string) => currentDomains.find(item => item.id === id);
  function selectDomain(id: string) {
    const record = currentDomain(id);
    if (!record) return;
    selectedDomainId = id;
    spatial.selectRegion(domainAnchorIndex(record, focusRegions), settings, reducedMotion.matches);
    annotations.setSelected(id);
    events.onSelectDomain(id);
  }
  function returnToOverview() {
    selectedDomainId = null;
    spatial.returnToOverview(settings, reducedMotion.matches);
    annotations.setSelected(null);
    events.onReturnToOverview();
  }

  const resize = () => {
    const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    const profile = layout(concept, width, height);
    root.position.copy(profile.center); root.scale.setScalar(profile.scale);
    spatial.setViewCenter(profile.center);
    const ratio = rendererPixelRatio();
    if (renderer.getPixelRatio() !== ratio) {
      renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio);
      systems.forEach(system => updateParticleSystem(system, options(), shaderTime));
    }
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio); composer.setSize(width, height);
    annotations.setSafeInsets(concept === 'photonic' ? { left: width < 700 ? 18 : 400, right: width < 700 ? 18 : 316, bottom: width < 700 ? 206 : 38 }
      : concept === 'observatory' ? { left: width < 700 ? 18 : 460, right: width < 700 ? 18 : 400, bottom: width < 700 ? 206 : 38 }
        : { left: width < 700 ? 18 : 420, right: width < 700 ? 18 : 340, bottom: width < 700 ? 206 : 38 });
    const nextFactor = qualityFactor();
    if (nextFactor !== currentQualityFactor) rebuildParticles();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();

  const reducedChange = () => { if (reducedMotion.matches) spatial.clearPointer(); };
  reducedMotion.addEventListener?.('change', reducedChange);
  const visibilityObserver = new IntersectionObserver(entries => {
    visible = Boolean(entries[0]?.isIntersecting);
    if (!visible && frameId) { cancelAnimationFrame(frameId); frameId = 0; }
    if (active && visible && !document.hidden && !contextLost && !frameId) frameId = requestAnimationFrame(frame);
  });
  visibilityObserver.observe(host);
  const onVisibility = () => {
    if (document.hidden && frameId) { cancelAnimationFrame(frameId); frameId = 0; return; }
    if (!document.hidden && active && visible && !contextLost && !frameId) { lastFrame = performance.now(); frameId = requestAnimationFrame(frame); }
  };
  document.addEventListener('visibilitychange', onVisibility);
  const setPointer = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    spatial.setPointer(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1));
  };
  const interactionSurface = host.querySelector<HTMLElement>('.spatial-stage') ?? canvas;
  const annotationLayer = host.querySelector<HTMLElement>('[data-annotations]');
  let pointerX = 0, pointerY = 0, pointerTime = 0;
  let dragStartedOnAnnotation = false;
  let suppressAnnotationClick = false;
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const annotation = target?.closest('.domain-annotation');
    if (event.target !== canvas && !annotation) return;
    dragStartedOnAnnotation = Boolean(annotation);
    setPointer(event); pointerX = event.clientX; pointerY = event.clientY; pointerTime = performance.now();
    spatial.beginDrag();
    (annotation instanceof HTMLElement ? annotation : interactionSurface).setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    setPointer(event);
    if (!spatial.dragging) return;
    const now = performance.now();
    spatial.dragBy(event.clientX - pointerX, event.clientY - pointerY, (now - pointerTime) / 1000, settings);
    pointerX = event.clientX; pointerY = event.clientY; pointerTime = now;
  };
  const finishDrag = (event: PointerEvent) => {
    if (!spatial.dragging) return;
    if (spatial.dragDistance <= 7 && !dragStartedOnAnnotation) {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      const index = spatial.nearestRegion(ndc);
      if (index !== null) {
        const record = authorizedDomains.find(domain => domainAnchorIndex(domain) === index);
        if (record) selectDomain(record.id);
      }
    }
    if (dragStartedOnAnnotation && spatial.dragDistance > 7) {
      suppressAnnotationClick = true;
      window.setTimeout(() => { suppressAnnotationClick = false; }, 0);
    }
    spatial.endDrag(settings);
    dragStartedOnAnnotation = false;
  };
  const onAnnotationClick = (event: MouseEvent) => {
    if (!suppressAnnotationClick) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressAnnotationClick = false;
  };
  const onPointerCancel = () => { spatial.endDrag(settings); dragStartedOnAnnotation = false; };
  const onPointerLeave = () => { if (!spatial.dragging) spatial.clearPointer(); };
  interactionSurface.addEventListener('pointerdown', onPointerDown);
  interactionSurface.addEventListener('pointermove', onPointerMove);
  interactionSurface.addEventListener('pointerup', finishDrag);
  interactionSurface.addEventListener('pointercancel', onPointerCancel);
  interactionSurface.addEventListener('pointerleave', onPointerLeave);
  annotationLayer?.addEventListener('click', onAnnotationClick, true);
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    returnToOverview();
  };
  document.addEventListener('keydown', onKey);

  const onContextLost = (event: Event) => {
    event.preventDefault(); contextLost = true;
    if (frameId) { cancelAnimationFrame(frameId); frameId = 0; }
    events.onContextState('lost');
  };
  const onContextRestored = () => {
    contextLost = false; activeQuery = null; renderer.resetState(); resize(); events.onContextState('restored');
    if (active && visible && !document.hidden && !frameId) frameId = requestAnimationFrame(frame);
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  let morph = initiallyDeparting && !reducedMotion.matches ? 1 : 0;
  let departing = initiallyDeparting;
  let departureReported = false;

  function frame(now: number) {
    frameId = 0;
    if (disposed) return;
    if (!contextLost && visible && !document.hidden) {
      const interval = Math.max(0, Math.min(100, now - lastFrame));
      const dt = interval / 1000;
      if (!reducedMotion.matches) shaderTime += dt;
      const destination = departing ? 1 : 0;
      const rate = dt / (departing ? .48 : .52);
      morph = reducedMotion.matches ? 0 : Math.max(0, Math.min(1, morph + Math.sign(destination - morph) * Math.min(rate, Math.abs(destination - morph))));
      const easedMorph = morph * morph * (3 - 2 * morph);
      const interaction = spatial.update(dt, settings, reducedMotion.matches);
      const particleOptions = options();
      systems.forEach(system => {
        updateParticleSystem(system, refined && !study.has('speed') && system.layer === 'internal'
          ? { ...particleOptions, motionSpeed: platinum.internalMotion } : particleOptions, shaderTime);
        const uniforms = system.points.material.uniforms;
        uniforms.uMorph.value = easedMorph;
        uniforms.uPointer.value.copy(interaction.pointerLocal);
        uniforms.uPointerStrength.value = interaction.pointerStrength;
        uniforms.uFocusPosition.value.copy(interaction.focusLocal);
        uniforms.uFocusStrength.value = interaction.focusStrength;
        uniforms.uFocusIllumination.value = settings.focusIlluminationStrength;
        uniforms.uUnfocusedAttenuation.value = settings.unfocusedRegionAttenuation;
        uniforms.uInspectionDepth.value = interaction.inspectionDepth;
      });
      annotations.update(reducedMotion.matches);
      clearQuery();
      const measureGpu = Boolean(timer) && !activeQuery && frameCount % 60 === 0;
      if (measureGpu) { activeQuery = gl.createQuery(); if (activeQuery) gl.beginQuery(timer!.TIME_ELAPSED_EXT, activeQuery); }
      const start = performance.now();
      renderer.info.reset(); composer.render();
      if (departing && morph === 1 && !departureReported) {
        departureReported = true;
        events.onDissipated?.();
      }
      if (measureGpu && activeQuery) gl.endQuery(timer!.TIME_ELAPSED_EXT);
      submitSum += performance.now() - start; intervalSum += interval; frameCount++; renderedFrames++;
      qualityIntervalSum += interval; qualityFrames++;
      if (now - qualityWindowAt >= 1400) {
        const average = qualityIntervalSum / Math.max(1, qualityFrames);
        let nextRatio = renderingPixelRatio;
        if (average > 20.5) { slowQualityWindows++; fastQualityWindows = 0; }
        else if (average < 17.5) { fastQualityWindows++; slowQualityWindows = 0; }
        else { slowQualityWindows = 0; fastQualityWindows = 0; }
        if (slowQualityWindows >= 2) { nextRatio = Math.max(0.8, renderingPixelRatio - 0.1); slowQualityWindows = 0; }
        if (fastQualityWindows >= 4) { nextRatio = Math.min(Math.min(window.devicePixelRatio || 1, 1.25), renderingPixelRatio + 0.05); fastQualityWindows = 0; }
        if (nextRatio !== renderingPixelRatio) { renderingPixelRatio = nextRatio; resize(); }
        qualityWindowAt = now; qualityIntervalSum = 0; qualityFrames = 0;
      }
      if (now - frameStart > 1000) {
        const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
        stats = { instanceId: rendererInstanceId, renderer: 'Three.js WebGLRenderer', webgl: gl.getParameter(gl.VERSION), dpr: renderer.getPixelRatio(),
          drawingBuffer: [buffer.x, buffer.y], postTarget: [composer.readBuffer.width, composer.readBuffer.height],
          bloomTarget: [bloomPass.renderTargetsHorizontal[0]?.width ?? 0, bloomPass.renderTargetsHorizontal[0]?.height ?? 0],
          particles: systems.reduce((sum, system) => sum + system.count, 0), selectedDomainId, renderedFrames, contextLost, canvasConnected: canvas.isConnected, lastRenderedAt: now,
          renderCalls: renderer.info.render.calls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
          averageFrameIntervalMs: intervalSum / Math.max(1, frameCount), averageCpuSubmitMs: submitSum / Math.max(1, frameCount),
          lastGpuRenderMs: lastGpuRenderMs === null ? null : Number(lastGpuRenderMs.toFixed(3)) };
        frameStart = now; frameCount = 0; intervalSum = 0; submitSum = 0;
      }
      lastFrame = now;
    } else lastFrame = now;
    if (active && visible && !document.hidden && !contextLost && !disposed) frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);

  const handle: SpatialNucleusHandle = {
    get morphProgress() { return morph; },
    setDeparting(nextDeparting) {
      departing = nextDeparting;
      if (!departing) departureReported = false;
    },
    setActive(nextActive) {
      active = nextActive;
      if (!active && frameId) { cancelAnimationFrame(frameId); frameId = 0; }
      if (active && visible && !document.hidden && !contextLost && !disposed && !frameId) {
        lastFrame = performance.now();
        frameId = requestAnimationFrame(frame);
      }
    },
    selectDomain,
    setDomains(records) {
      const previousIndex = selectedDomainId && currentDomains.find(record => record.id === selectedDomainId)
        ? domainAnchorIndex(currentDomains.find(record => record.id === selectedDomainId)!, focusRegions) : -1;
      currentDomains = records;
      focusRegions.splice(0, focusRegions.length, ...createFocusRegions(records.length));
      const selected = selectedDomainId && records.find(record => record.id === selectedDomainId);
      if (selectedDomainId && !selected) returnToOverview();
      else if (selected && previousIndex !== domainAnchorIndex(selected, focusRegions)) spatial.selectRegion(domainAnchorIndex(selected, focusRegions), settings, reducedMotion.matches);
      annotations.setData(records, selectedDomainId);
    },
    returnToOverview,
    get stats() { return stats; },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect(); visibilityObserver.disconnect();
      reducedMotion.removeEventListener?.('change', reducedChange);
      document.removeEventListener('visibilitychange', onVisibility); document.removeEventListener('keydown', onKey);
      interactionSurface.removeEventListener('pointerdown', onPointerDown); interactionSurface.removeEventListener('pointermove', onPointerMove);
      interactionSurface.removeEventListener('pointerup', finishDrag); interactionSurface.removeEventListener('pointercancel', onPointerCancel);
      interactionSurface.removeEventListener('pointerleave', onPointerLeave);
      annotationLayer?.removeEventListener('click', onAnnotationClick, true);
      canvas.removeEventListener('webglcontextlost', onContextLost); canvas.removeEventListener('webglcontextrestored', onContextRestored);
      annotations.dispose(); systems.forEach(system => { root.remove(system.points); system.dispose(); });
      composer.dispose(); bloomPass.dispose(); outputPass.dispose(); antialiasPass.dispose(); renderPass.dispose();
      if (activeQuery) gl.deleteQuery(activeQuery);
      scene.clear(); renderer.dispose();
      if (window.__acuitySpatialOverview === handle) delete window.__acuitySpatialOverview;
    },
  };
  window.__acuitySpatialOverview = handle;
  return handle;
}
