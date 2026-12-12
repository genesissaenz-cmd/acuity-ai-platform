import { platinumRefined as platinum } from '../spatial-overview/platinum-preset.js';
import * as THREE from 'three';
import GUI from 'lil-gui';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { nucleusFragmentShader, nucleusVertexShader } from './shaders.js';
import { createParticleSystem, type ParticleFormation, type ParticleLayer, type ParticleOptions, type ParticleSystemHandle, updateParticleSystem } from './particles.js';
import { FOCUS_REGIONS, SpatialInteractionController, type SpatialSettings } from './spatial-interaction.js';
import { fullDomainFixture, limitedDomainFixture } from './domain-fixtures.js';
import { DomainAnnotations, domainAnchorIndex } from './domain-annotations.js';
import type { DomainVisualizationInput, DomainVisualizationRecord } from './domain-contract.js';

type Preset = 'Computational Lattice' | 'Layered Intelligence Core' | 'Filament Structure' | 'Refined Intelligence Core';
type MaterialPreset = 'Neural Filament' | 'Photonic Intelligence' | 'Digital Topology';
type FinishPreset = 'Photonic Sphere · Approved' | 'Platinum Intelligence' | 'Glacial Intelligence' | 'Photonic Depth';
type OrbitalTreatment = 'Legacy Project 01' | 'Pure Photonic Core' | 'Symmetrical Precision Rings' | 'Minimal Equatorial';
type RenderQuality = 'Adaptive' | 'High Definition';
type LabParams = {
  preset: Preset; materialPreset: MaterialPreset; density: number; layers: number; separation: number; coreSize: number;
  resolution: number; lineThickness: number; curvature: number; openness: number;
  structureScale: number; cameraDistance: number; fieldOfView: number; sphereSize: number;
  materialColor: string; roughness: number; metalness: number;
  keyX: number; keyY: number; keyZ: number; keyIntensity: number; keyColor: string;
  fillX: number; fillY: number; fillZ: number; fillIntensity: number; fillColor: string;
  rimX: number; rimY: number; rimZ: number; rimIntensity: number; rimColor: string;
  exposure: number; pixelRatio: number; renderQuality: RenderQuality; orbitalTreatment: OrbitalTreatment;
  showOuter: boolean; showMiddle: boolean; showCore: boolean;
  noiseFrequency: number; noiseAmplitude: number; displacementStrength: number;
  fresnelExponent: number; fresnelIntensity: number; emissiveStrength: number; detailIntensity: number;
  filamentThickness: number; transparency: number; energyIntensity: number;
  animationSpeed: number; animationIntensity: number; primaryColor: string; secondaryColor: string;
  enableNoise: boolean; enableDisplacement: boolean; enableFresnel: boolean; enableDetail: boolean; enableEnergy: boolean;
  rotationX: number; rotationY: number;
  geometryDensity: number; geometryLayers: number; geometryOpenness: number;
  particleFormation: ParticleFormation; surfaceCount: number; internalCount: number; environmentCount: number;
  particleSize: number; particleSizeVariation: number; surfaceDensity: number; clusterDensity: number;
  particleOpacity: number; particleBrightness: number; colorVariation: number; internalDepth: number;
  displacementAmplitude: number; motionSpeed: number; particleFresnel: number; imageMapEnabled: boolean; connectionsVisible: boolean;
  surfaceVisible: boolean; internalVisible: boolean; environmentVisible: boolean; adaptiveQuality: boolean;
  finishPreset: FinishPreset; finishingEnabled: boolean; bloomStrength: number; bloomRadius: number; bloomThreshold: number;
  whiteBalance: number; blueAccent: number; focalIntensity: number; rimGain: number; internalIllumination: number; atmosphericAttenuation: number; depthContrast: number; pathwayBrightness: number; particleContrast: number;
  interactionEnabled: boolean; pointerParallaxEnabled: boolean; particleResponseEnabled: boolean; focusLightingEnabled: boolean; ambientRotationEnabled: boolean; manualRotationEnabled: boolean;
  pointerParallaxIntensity: number; pointerSmoothing: number; rotationSensitivity: number; inertia: number; damping: number; ambientRotationSpeed: number;
  zoomMinimum: number; zoomMaximum: number; cameraFocusDistance: number; transitionDuration: number; focusIlluminationStrength: number;
  unfocusedRegionAttenuation: number; particleResponseIntensity: number; selectedFocusRegion: string; inspectionDepth: number; shadowDetail: number;
  toneMap: string; antialiasQuality: string;
};

const DEFAULTS: LabParams = {
  preset: 'Refined Intelligence Core', materialPreset: 'Neural Filament', density: 4, layers: 3, separation: 0.16, coreSize: 0.15,
  resolution: 96, lineThickness: 0.006, curvature: 0.46, openness: 0.56, structureScale: 1,
  cameraDistance: 3.25, fieldOfView: 38, sphereSize: 1,
  materialColor: '#547b9f', roughness: 0.52, metalness: 0.24,
  keyX: -3.2, keyY: 3.4, keyZ: 4.2, keyIntensity: 500, keyColor: '#e2edf5',
  fillX: 3.5, fillY: 0.7, fillZ: 2.4, fillIntensity: 75, fillColor: '#4775a3',
  rimX: 0.8, rimY: 2.1, rimZ: -3.1, rimIntensity: 460, rimColor: '#c2d7e8',
  exposure: 1.07, pixelRatio: Math.min(window.devicePixelRatio || 1, 1.35), renderQuality: 'Adaptive', orbitalTreatment: 'Pure Photonic Core',
  showOuter: true, showMiddle: true, showCore: true,
  noiseFrequency: 2.4, noiseAmplitude: 0.35, displacementStrength: 0.022,
  fresnelExponent: 2.4, fresnelIntensity: 0.35, emissiveStrength: 0.48, detailIntensity: 0.48,
  filamentThickness: 0.0065, transparency: 0.22, energyIntensity: 0.35,
  animationSpeed: 0.18, animationIntensity: 0.45, primaryColor: '#80c7ff', secondaryColor: '#234f82',
  enableNoise: true, enableDisplacement: true, enableFresnel: true, enableDetail: true, enableEnergy: true,
  rotationX: 0.46, rotationY: 0.12, geometryDensity: 2, geometryLayers: 2, geometryOpenness: 0.72,
  particleFormation: 'Photonic Sphere', surfaceCount: 32000, internalCount: 9000, environmentCount: 1400,
  particleSize: 1.3, particleSizeVariation: 0.82, surfaceDensity: 0.72, clusterDensity: 0.62,
  particleOpacity: 0.88, particleBrightness: 1.55, colorVariation: 0.76, internalDepth: 0.62,
  displacementAmplitude: 0.014, motionSpeed: 0.18, particleFresnel: 0.82, imageMapEnabled: true, connectionsVisible: false,
  surfaceVisible: true, internalVisible: true, environmentVisible: false, adaptiveQuality: true,
  finishPreset: 'Platinum Intelligence', finishingEnabled: true, bloomStrength: 0.1, bloomRadius: 0.22, bloomThreshold: 0.92, toneMap: 'ACES Filmic', antialiasQuality: 'SMAA',
  whiteBalance: 0.015, blueAccent: 0.01, focalIntensity: 1.06, rimGain: 0.82, internalIllumination: 0.98, atmosphericAttenuation: 0.26, depthContrast: 0.68, pathwayBrightness: 1.04, particleContrast: 1.14,
  interactionEnabled: true, pointerParallaxEnabled: true, particleResponseEnabled: true, focusLightingEnabled: true, ambientRotationEnabled: true, manualRotationEnabled: true,
  pointerParallaxIntensity: 0.055, pointerSmoothing: 9, rotationSensitivity: 0.0042, inertia: 0.88, damping: 6.5, ambientRotationSpeed: 0.012,
  zoomMinimum: 2.45, zoomMaximum: 4.2, cameraFocusDistance: 3.05, transitionDuration: 640, focusIlluminationStrength: 0.44,
  unfocusedRegionAttenuation: 0.72, particleResponseIntensity: 0.42, selectedFocusRegion: 'Overview', inspectionDepth: 0.62, shadowDetail: 0.22,
};

const FINISH_PRESETS: Record<FinishPreset, Pick<LabParams, 'finishingEnabled' | 'antialiasQuality' | 'bloomStrength' | 'bloomRadius' | 'bloomThreshold' | 'exposure' | 'whiteBalance' | 'blueAccent' | 'focalIntensity' | 'rimGain' | 'internalIllumination' | 'atmosphericAttenuation' | 'depthContrast' | 'pathwayBrightness' | 'particleContrast' | 'keyColor' | 'keyIntensity' | 'rimColor' | 'rimIntensity'>> = {
  'Photonic Sphere · Approved': { finishingEnabled: false, antialiasQuality: 'Off', bloomStrength: 0.16, bloomRadius: 0.32, bloomThreshold: 0.82, exposure: 1.12, whiteBalance: 0, blueAccent: 0.08, focalIntensity: 1, rimGain: 1, internalIllumination: 1, atmosphericAttenuation: 0.5, depthContrast: 0.5, pathwayBrightness: 1, particleContrast: 1, keyColor: '#b8dcf8', keyIntensity: 440, rimColor: '#8ec8ff', rimIntensity: 560 },
  'Platinum Intelligence': { finishingEnabled: true, antialiasQuality: 'SMAA', bloomStrength: 0.1, bloomRadius: 0.22, bloomThreshold: 0.92, exposure: 1.07, whiteBalance: 0.015, blueAccent: 0.01, focalIntensity: 1.06, rimGain: 0.82, internalIllumination: 0.98, atmosphericAttenuation: 0.26, depthContrast: 0.68, pathwayBrightness: 1.04, particleContrast: 1.14, keyColor: '#e2edf5', keyIntensity: 500, rimColor: '#c2d7e8', rimIntensity: 460 },
  'Glacial Intelligence': { finishingEnabled: true, antialiasQuality: 'SMAA', bloomStrength: 0.2, bloomRadius: 0.31, bloomThreshold: 0.9, exposure: 1.08, whiteBalance: 0.008, blueAccent: 0.24, focalIntensity: 1.05, rimGain: 1.36, internalIllumination: 1.16, atmosphericAttenuation: 0.43, depthContrast: 0.56, pathwayBrightness: 1.1, particleContrast: 1.08, keyColor: '#d5e9fa', keyIntensity: 460, rimColor: '#a5cff0', rimIntensity: 670 },
  'Photonic Depth': { finishingEnabled: true, antialiasQuality: 'SMAA', bloomStrength: 0.25, bloomRadius: 0.3, bloomThreshold: 0.88, exposure: 0.98, whiteBalance: -0.01, blueAccent: 0.065, focalIntensity: 1.48, rimGain: 1.24, internalIllumination: 1.3, atmosphericAttenuation: 0.82, depthContrast: 0.92, pathwayBrightness: 1.35, particleContrast: 1.35, keyColor: '#eff5fa', keyIntensity: 600, rimColor: '#b5d5ee', rimIntensity: 640 },
};

const MATERIAL_DEFAULTS: Record<MaterialPreset, Pick<LabParams,
  'noiseFrequency' | 'noiseAmplitude' | 'displacementStrength' | 'fresnelExponent' | 'fresnelIntensity'
  | 'emissiveStrength' | 'detailIntensity' | 'filamentThickness' | 'transparency' | 'energyIntensity'
  | 'animationSpeed' | 'animationIntensity' | 'primaryColor' | 'secondaryColor'>> = {
  'Neural Filament': {
    noiseFrequency: 2.4, noiseAmplitude: 0.35, displacementStrength: 0.022,
    fresnelExponent: 2.4, fresnelIntensity: 0.35, emissiveStrength: 0.48, detailIntensity: 0.48,
    filamentThickness: 0.0045, transparency: 0.22, energyIntensity: 0.35,
    animationSpeed: 0.18, animationIntensity: 0.45, primaryColor: '#80c7ff', secondaryColor: '#234f82',
  },
  'Photonic Intelligence': {
    noiseFrequency: 1.7, noiseAmplitude: 0.28, displacementStrength: 0.016,
    fresnelExponent: 2.0, fresnelIntensity: 0.55, emissiveStrength: 0.2, detailIntensity: 0.55,
    filamentThickness: 0.0038, transparency: 0.48, energyIntensity: 0.18,
    animationSpeed: 0.12, animationIntensity: 0.32, primaryColor: '#a4d9ed', secondaryColor: '#285d89',
  },
  'Digital Topology': {
    noiseFrequency: 3.4, noiseAmplitude: 0.22, displacementStrength: 0.011,
    fresnelExponent: 3.2, fresnelIntensity: 0.42, emissiveStrength: 0.64, detailIntensity: 0.82,
    filamentThickness: 0.003, transparency: 0.16, energyIntensity: 0.52,
    animationSpeed: 0.14, animationIntensity: 0.28, primaryColor: '#6ab9ff', secondaryColor: '#193b66',
  },
};

const canvas = document.querySelector<HTMLCanvasElement>('#nucleus-canvas')!;
const fallback = document.querySelector<HTMLDivElement>('#fallback')!;
const status = document.querySelector<HTMLOutputElement>('#render-status')!;
const contextMessage = document.querySelector<HTMLElement>('#context-message')!;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const params = { ...DEFAULTS };
const spatialSettings: SpatialSettings = {
  interactionEnabled: params.interactionEnabled, pointerParallaxEnabled: params.pointerParallaxEnabled,
  particleResponseEnabled: params.particleResponseEnabled, focusLightingEnabled: params.focusLightingEnabled,
  ambientRotationEnabled: params.ambientRotationEnabled, manualRotationEnabled: params.manualRotationEnabled,
  pointerParallaxIntensity: params.pointerParallaxIntensity, pointerSmoothing: params.pointerSmoothing,
  rotationSensitivity: params.rotationSensitivity, inertia: params.inertia, damping: params.damping,
  ambientRotationSpeed: params.ambientRotationSpeed, zoomMinimum: params.zoomMinimum, zoomMaximum: params.zoomMaximum,
  cameraFocusDistance: params.cameraFocusDistance, transitionDuration: params.transitionDuration,
  focusIlluminationStrength: params.focusIlluminationStrength, unfocusedRegionAttenuation: params.unfocusedRegionAttenuation,
  particleResponseIntensity: params.particleResponseIntensity, inspectionDepth: params.inspectionDepth, shadowDetail: params.shadowDetail,
};
const scene = new THREE.Scene();
scene.background = new THREE.Color('#030711');

let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
} catch {
  canvas.hidden = true;
  fallback.hidden = false;
  status.textContent = 'WEBGL UNAVAILABLE';
  throw new Error('WebGL renderer could not be initialized');
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false;
renderer.toneMappingExposure = params.exposure;
const effectivePixelRatio = () => THREE.MathUtils.clamp(params.renderQuality === 'High Definition' ? params.pixelRatio : Math.min(params.pixelRatio, window.devicePixelRatio || 1, 1.5), 0.5, 2);
renderer.setPixelRatio(effectivePixelRatio());

const camera = new THREE.PerspectiveCamera(params.fieldOfView, 1, 0.1, 100);
camera.position.set(0, 0, params.cameraDistance);
camera.lookAt(0, 0, 0);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), params.bloomStrength, params.bloomRadius, params.bloomThreshold);
composer.addPass(bloomPass);
const finishingPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, whiteBalance: { value: params.whiteBalance }, blueAccent: { value: params.blueAccent } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float whiteBalance; uniform float blueAccent; varying vec2 vUv; void main(){ vec4 s=texture2D(tDiffuse,vUv); float l=dot(s.rgb,vec3(0.2126,0.7152,0.0722)); vec3 c=s.rgb; c.r+=whiteBalance*0.16*l; c.b-=whiteBalance*0.12*l; float selective=clamp(blueAccent*1.5,0.0,0.42)*smoothstep(0.28,0.88,l); c=mix(c,c*vec3(0.78,0.9,1.12),selective); gl_FragColor=vec4(c,s.a); }',
});
composer.addPass(finishingPass);
const outputPass = new OutputPass();
composer.addPass(outputPass);
const antialiasPass = new SMAAPass();
antialiasPass.enabled = params.antialiasQuality === 'SMAA';
composer.addPass(antialiasPass);

const key = new THREE.PointLight(params.keyColor, params.keyIntensity, 0, 2);
const fill = new THREE.PointLight(params.fillColor, params.fillIntensity, 0, 2);
const rim = new THREE.PointLight(params.rimColor, params.rimIntensity, 0, 2);
key.position.set(params.keyX, params.keyY, params.keyZ);
fill.position.set(params.fillX, params.fillY, params.fillZ);
rim.position.set(params.rimX, params.rimY, params.rimZ);
scene.add(key, fill, rim);

const structure = new THREE.Group();
scene.add(structure);
const particleRoot = new THREE.Group();
particleRoot.rotation.set(params.rotationX, params.rotationY, 0);
scene.add(particleRoot);
const orbitalGroup = new THREE.Group();
particleRoot.add(orbitalGroup);
const orbitalResources: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
function clearOrbitalTreatment() {
  orbitalGroup.clear();
  orbitalResources.forEach(resource => { resource.geometry.dispose(); resource.material.dispose(); });
  orbitalResources.length = 0;
}
function makeOrbitalRing(radius: number, tilt: THREE.Euler, color: string, opacity: number, tubeRadius: number) {
  const points = Array.from({ length: 513 }, (_, index) => {
    const angle = index / 512 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0).applyEuler(tilt);
  });
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  const geometry = new THREE.TubeGeometry(curve, 512, tubeRadius, 8, true);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  orbitalGroup.add(mesh); orbitalResources.push({ geometry, material });
}
function setOrbitalTreatment(treatment = params.orbitalTreatment) {
  params.orbitalTreatment = treatment;
  clearOrbitalTreatment();
  orbitalGroup.visible = treatment !== 'Legacy Project 01';
  if (treatment === 'Symmetrical Precision Rings') {
    const rotations = [new THREE.Euler(Math.PI / 2, 0, 0), new THREE.Euler(0, Math.PI / 2, 0), new THREE.Euler(Math.PI / 2, 0, Math.PI / 3)];
    rotations.forEach((rotation, index) => makeOrbitalRing(1.13 + index * 0.028, rotation, index === 1 ? '#9ec7e5' : '#c2d3df', index === 1 ? 0.28 : 0.22, 0.0018));
  }
  if (treatment === 'Minimal Equatorial') makeOrbitalRing(1.16, new THREE.Euler(Math.PI / 2 - 0.12, 0.05, 0), '#bacbda', 0.36, 0.0022);
  if (typeof gui !== 'undefined') gui.controllersRecursive().forEach(controller => controller.updateDisplay());
}
const spatial = new SpatialInteractionController(camera, particleRoot);
const fixtureScopeSelect = document.querySelector<HTMLSelectElement>('#fixture-scope')!;
const directoryToggle = document.querySelector<HTMLButtonElement>('#directory-mobile-toggle')!;
const domainDirectory = document.querySelector<HTMLElement>('.domain-directory')!;
const inspectRegionButton = document.querySelector<HTMLButtonElement>('#inspect-region')!;

const returnOverviewButton = document.querySelector<HTMLButtonElement>('#return-overview')!;
const spatialStateOutput = document.querySelector<HTMLOutputElement>('#spatial-state')!;
const contextName = document.querySelector<HTMLElement>('#domain-context-name')!;
const contextDescription = document.querySelector<HTMLElement>('#domain-context-description')!;
const contextFunctionCount = document.querySelector<HTMLElement>('#domain-function-count')!;
const contextPositionCount = document.querySelector<HTMLElement>('#domain-position-count')!;
const contextAssistants = document.querySelector<HTMLElement>('#domain-assistants')!;
const contextSkills = document.querySelector<HTMLElement>('#domain-skills')!;
const contextExecution = document.querySelector<HTMLElement>('#domain-execution')!;
const contextStateIndicator = document.querySelector<HTMLElement>('#domain-state-indicator')!;
const contextStateLabel = document.querySelector<HTMLElement>('#domain-state-label')!;
let authorizedDomains: readonly DomainVisualizationRecord[] = fullDomainFixture;
let selectedDomainId: string | null = null;
function createFocusMarkerGeometry(records: readonly DomainVisualizationRecord[]) {
  const positions = new Float32Array(records.length * 3);
  records.forEach((domain, index) => positions.set(new THREE.Vector3(...domain.anchor).normalize().multiplyScalar(1.015).toArray(), index * 3));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aRegionIndex', new THREE.Float32BufferAttribute(records.map(record => domainAnchorIndex(record)), 1));
  return geometry;
}
let focusMarkerGeometry = createFocusMarkerGeometry(authorizedDomains);
const focusMarkerMaterial = new THREE.ShaderMaterial({
  uniforms: { uSelectedRegion: { value: -1 }, uFocusAmount: { value: 0 } },
  vertexShader: 'attribute float aRegionIndex; uniform float uSelectedRegion; uniform float uFocusAmount; varying float vSelected; void main(){ vSelected=1.0-step(0.5,abs(aRegionIndex-uSelectedRegion)); vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=mix(2.2,6.2,vSelected*uFocusAmount); }',
  fragmentShader: 'varying float vSelected; void main(){ vec2 p=gl_PointCoord-0.5; float r=length(p); float dotMark=1.0-smoothstep(0.2,0.5,r); float ring=smoothstep(0.34,0.43,r)*(1.0-smoothstep(0.45,0.5,r)); float a=max(dotMark*0.34,ring*vSelected*0.62); vec3 c=mix(vec3(0.42,0.59,0.74),vec3(0.62,0.82,1.0),vSelected); gl_FragColor=vec4(c,a); }',
  transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
});
const focusMarkers = new THREE.Points(focusMarkerGeometry, focusMarkerMaterial);
focusMarkers.frustumCulled = false;
particleRoot.add(focusMarkers);
function refreshFocusMarkers() {
  const previous = focusMarkerGeometry;
  focusMarkerGeometry = createFocusMarkerGeometry(authorizedDomains);
  focusMarkers.geometry = focusMarkerGeometry;
  previous.dispose();
}
let applicationCallbacks: Pick<DomainVisualizationInput, 'onSelectDomain' | 'onReturnToOverview'> = { onSelectDomain: () => {}, onReturnToOverview: () => {} };
function selectedDomain() { return authorizedDomains.find(domain => domain.id === selectedDomainId) ?? null; }
function renderDomainPreview(domain: DomainVisualizationRecord | null) {
  if (!domain) {
    const full = authorizedDomains.length === fullDomainFixture.length;
    contextName.textContent = 'Shared intelligence';
    contextDescription.textContent = full ? 'Select an authorized domain to inspect its framework allocation.' : 'Select an authorized domain to inspect its supplied configuration.';
    const knownFunctions = authorizedDomains.every(item => item.definedFunctionCount !== undefined);
    contextFunctionCount.innerHTML = full ? '82 <small>ACROSS FRAMEWORK</small>' : `${knownFunctions ? authorizedDomains.reduce((sum, item) => sum + (item.definedFunctionCount ?? 0), 0) : '—'} <small>AUTHORIZED FRAMEWORK</small>`;
    contextPositionCount.innerHTML = full ? '30 <small>FRAMEWORK TOTAL</small>' : `${authorizedDomains.reduce((sum, item) => sum + (item.allocatedPositions ?? 0), 0)} <small>AUTHORIZED POSITIONS</small>`;
    contextAssistants.textContent = 'No assistant configuration supplied.';
    contextExecution.textContent = 'No execution information supplied; ambient motion is decorative.';
    contextSkills.textContent = `${authorizedDomains.length} authorized domains in this synthetic fixture`;
    contextStateIndicator.style.background = '#70899b';
    contextStateLabel.textContent = 'SYNTHETIC FIXTURE';
    inspectRegionButton.disabled = true; inspectRegionButton.setAttribute('aria-pressed', 'false'); inspectRegionButton.textContent = 'Inspect domain →';
    return;
  }
  contextName.textContent = domain.label;
  contextDescription.textContent = domain.description ?? 'No domain-specific description supplied by the framework.';
  contextFunctionCount.innerHTML = `${domain.definedFunctionCount ?? '—'} <small>DEFINED FUNCTIONS</small>`;
  contextPositionCount.innerHTML = domain.allocatedPositions === undefined ? 'Not supplied' : `${domain.allocatedPositions} <small>ALLOCATED POSITIONS</small>`;
  contextAssistants.textContent = domain.availableAssistants?.length ? domain.availableAssistants.map(item => item.label).join(' · ') : domain.availability === 'unknown' ? 'Configuration availability not supplied.' : 'No assistant configuration supplied.';
  contextSkills.textContent = domain.approvedSkills?.length ? domain.approvedSkills.map(item => item.label).join(' · ') : 'No approved skills supplied.';
  contextExecution.textContent = domain.execution ? `${domain.execution.recordedCount} recorded executions${domain.execution.lastRecordedAt ? ` · ${domain.execution.lastRecordedAt}` : ''}` : 'No execution information supplied; ambient motion is decorative.';
  contextStateIndicator.style.background = domain.availability === 'configured' ? '#86c8ff' : domain.availability === 'unconfigured' ? '#667480' : '#c7aa72';
  contextStateLabel.textContent = domain.availability === 'configured' ? 'CONFIGURED · FIXTURE' : domain.availability === 'unconfigured' ? 'UNCONFIGURED · FIXTURE' : 'STATUS NOT SUPPLIED';
  inspectRegionButton.disabled = false; inspectRegionButton.setAttribute('aria-pressed', String(spatial.inspection > 0));
  inspectRegionButton.textContent = spatial.inspection > 0 ? 'Return focus ←' : 'Inspect domain →';
}
function selectDomain(id: string) {
  const domain = authorizedDomains.find(item => item.id === id);
  if (!domain) return;
  selectedDomainId = id;
  const closeMobileDirectory = window.matchMedia('(max-width: 600px)').matches;
  if (closeMobileDirectory) { domainDirectory.classList.remove('is-open'); directoryToggle.setAttribute('aria-expanded', 'false'); directoryToggle.innerHTML = `DOMAINS · ${String(authorizedDomains.length).padStart(2, '0')} <span aria-hidden="true">＋</span>`; }
  applicationCallbacks.onSelectDomain(id);
  const index = domainAnchorIndex(domain);
  params.selectedFocusRegion = domain.label;
  spatial.selectRegion(index, currentSpatialSettings(), reducedMotion.matches);
  focusMarkerMaterial.uniforms.uSelectedRegion.value = index;
  spatialStateOutput.textContent = `${domain.label} · focus`;
  annotations.setSelected(id);
  renderDomainPreview(domain);
  if (closeMobileDirectory && document.activeElement instanceof HTMLElement && document.activeElement.closest('.domain-directory')) {
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`.domain-annotation[data-domain-id="${CSS.escape(id)}"]`)?.focus()));
  }
  updateSpatialControllers(); syncSpatialUniforms();
}
const annotations = new DomainAnnotations(particleRoot, camera, document.querySelector<HTMLElement>('.lab')!, selectDomain);
annotations.setData(authorizedDomains, selectedDomainId);
let particleSystems: ParticleSystemHandle[] = [];
let particleBuildQueued = false;
let lastStableParticleGeometryCount = 0;
let qualityLastFrame = 0;
let qualityWindowStart = 0;
let qualityIntervals = 0;
let qualityIntervalSum = 0;
let slowQualityWindows = 0;
let fastQualityWindows = 0;
let adaptiveScale = 1;
let renderQualityProfile = `${window.innerWidth < 720 ? 'mobile' : 'desktop'}-${(window.devicePixelRatio || 1) > 1.5 ? 'high-dpr' : 'standard-dpr'}`;
const layerGroups = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
layerGroups.forEach((group) => structure.add(group));
const layerMaterials = [
  new THREE.MeshStandardMaterial({ color: '#8ecaff', roughness: 0.45, metalness: 0.32, transparent: true, opacity: 0.76 }),
  new THREE.MeshStandardMaterial({ color: '#548bb8', roughness: 0.5, metalness: 0.28, transparent: true, opacity: 0.64 }),
  new THREE.MeshStandardMaterial({ color: '#c3e6ff', roughness: 0.4, metalness: 0.2, transparent: true, opacity: 0.9 }),
];
const coreMaterial = new THREE.MeshStandardMaterial({ color: params.materialColor, roughness: params.roughness, metalness: params.metalness });
let ownedGeometries: THREE.BufferGeometry[] = [];
let ownedMaterials: THREE.Material[] = [];
let shaderMaterials: THREE.ShaderMaterial[] = [];
let shaderTime = 0;
let materialFrom = 0;
let materialTo = 0;
let materialTransitionStart = 0;
let materialBlend = 1;
let rebuildQueued = false;
let renderStartSum = 0;
let timingSamples = 0;
let intervalAverageMs = 0;
let intervalSamples = 0;
let reportedFrameIntervalMs = 0;
let reportedGpuTimeMs: number | null = null;
let activeGpuQuery: WebGLQuery | null = null;
const gl = renderer.getContext() as WebGL2RenderingContext;
const gpuTimer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
let previousGpuTimeMs: number | null = null;
const shaderStyle: Record<MaterialPreset, number> = {
  'Neural Filament': 0,
  'Photonic Intelligence': 1,
  'Digital Topology': 2,
};
let updateShaderControllers = () => {};
let updateExposureControl = () => {};

function currentParticleOptions(): ParticleOptions {
  return {
    formation: params.particleFormation,
    surfaceCount: params.surfaceCount,
    internalCount: params.internalCount,
    environmentCount: params.environmentCount,
    surfaceDensity: params.surfaceDensity,
    clusterDensity: params.clusterDensity,
    size: params.particleSize,
    sizeVariation: params.particleSizeVariation,
    opacity: params.particleOpacity,
    brightness: params.particleBrightness,
    colorVariation: params.colorVariation,
    internalDepth: params.internalDepth,
    displacementAmplitude: params.displacementAmplitude,
    motionSpeed: params.motionSpeed,
    fresnelStrength: params.particleFresnel,
    imageMapEnabled: params.imageMapEnabled,
    orbitalTreatment: params.orbitalTreatment === 'Legacy Project 01' ? 'legacy' : params.orbitalTreatment === 'Symmetrical Precision Rings' ? 'precision' : params.orbitalTreatment === 'Minimal Equatorial' ? 'equatorial' : 'pure',
    pixelRatio: renderer.getPixelRatio(),
  };
}

function currentSpatialSettings(): SpatialSettings {
  spatialSettings.interactionEnabled = params.interactionEnabled;
  spatialSettings.pointerParallaxEnabled = params.pointerParallaxEnabled;
  spatialSettings.particleResponseEnabled = params.particleResponseEnabled;
  spatialSettings.focusLightingEnabled = params.focusLightingEnabled;
  spatialSettings.ambientRotationEnabled = params.ambientRotationEnabled;
  spatialSettings.manualRotationEnabled = params.manualRotationEnabled;
  spatialSettings.pointerParallaxIntensity = params.pointerParallaxIntensity;
  spatialSettings.pointerSmoothing = params.pointerSmoothing;
  spatialSettings.rotationSensitivity = params.rotationSensitivity;
  spatialSettings.inertia = params.inertia;
  spatialSettings.damping = params.damping;
  spatialSettings.ambientRotationSpeed = params.ambientRotationSpeed;
  spatialSettings.zoomMinimum = params.zoomMinimum;
  spatialSettings.zoomMaximum = params.zoomMaximum;
  spatialSettings.cameraFocusDistance = params.cameraFocusDistance;
  spatialSettings.transitionDuration = params.transitionDuration;
  spatialSettings.focusIlluminationStrength = params.focusIlluminationStrength;
  spatialSettings.unfocusedRegionAttenuation = params.unfocusedRegionAttenuation;
  spatialSettings.particleResponseIntensity = params.particleResponseIntensity;
  spatialSettings.inspectionDepth = params.inspectionDepth;
  spatialSettings.shadowDetail = params.shadowDetail;
  return spatialSettings;
}

function regionName(index: number | null) {
  if (index === null) return 'Overview';
  return authorizedDomains.find(domain => domainAnchorIndex(domain) === index)?.label ?? 'Overview';
}
function resetSpatialOverview() {
  const restoreMobileDirectoryFocus = window.matchMedia('(max-width: 600px)').matches && document.activeElement instanceof HTMLElement && Boolean(document.activeElement.closest('.domain-annotation, .directory-entry'));
  applicationCallbacks.onReturnToOverview();
  spatial.setOverviewDistance(params.cameraDistance, currentSpatialSettings());
  spatial.returnToOverview(currentSpatialSettings(), reducedMotion.matches);
  selectedDomainId = null;
  params.selectedFocusRegion = 'Overview';
  focusMarkerMaterial.uniforms.uSelectedRegion.value = -1;
  focusMarkerMaterial.uniforms.uFocusAmount.value = 0;
  spatialStateOutput.textContent = 'Overview';
  if (restoreMobileDirectoryFocus) directoryToggle.focus();
  annotations.setSelected(null);
  renderDomainPreview(null);
  updateSpatialControllers();
  syncSpatialUniforms();
}

function updateSpatialControllers() {
  if (typeof gui !== 'undefined') gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
}

function clearParticleSystems() {
  particleSystems.forEach((system) => { system.points.removeFromParent(); system.dispose(); });
  particleSystems = [];
}

function rebuildParticleSystems() {
  if (particleBuildQueued || disposed) return;
  particleBuildQueued = true;
  requestAnimationFrame(() => {
    particleBuildQueued = false;
    clearParticleSystems();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const mobileFactor = window.innerWidth < 720 ? 0.42 : dpr > 1.5 ? 0.72 : 1;
    const qualityFactor = params.adaptiveQuality ? adaptiveScale : 1;
    const options = currentParticleOptions();
    const palette = params.particleFormation === 'Photonic Sphere'
      ? { base: '#679bd3', highlight: '#e7f7ff' }
      : params.particleFormation === 'Neural Intelligence'
        ? { base: '#5f90c9', highlight: '#d5edff' }
        : { base: '#528ec8', highlight: '#d5f3ff' };
    const make = (layer: ParticleLayer, count: number, seed: number) => {
      if (count <= 0) return;
      const scaledCount = Math.max(layer === 'surface' ? 3000 : 0, Math.round(count * mobileFactor * qualityFactor));
      const system = createParticleSystem(layer, scaledCount, options, palette, seed);
      system.points.visible = layer === 'surface' ? params.surfaceVisible : layer === 'internal' ? params.internalVisible : params.environmentVisible;
      particleRoot.add(system.points);
      particleSystems.push(system);
    };
    if (params.preset === 'Refined Intelligence Core') {
      make('surface', options.surfaceCount, 7331);
      make('internal', options.internalCount, 9157);
      make('environment', options.environmentCount, 21839);
    }
    lastStableParticleGeometryCount = particleSystems.length;
    applySpatialFrame(0, reducedMotion.matches);
    syncFinishing();
  });
}

function syncParticleControls(rebuild = false) {
  particleSystems.forEach((system) => {
    const visible = system.layer === 'surface' ? params.surfaceVisible : system.layer === 'internal' ? params.internalVisible : params.environmentVisible;
    system.points.visible = visible;
    updateParticleSystem(system, currentParticleOptions(), shaderTime);
  });
  if (rebuild) rebuildParticleSystems();
}

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function fibonacciPoint(index: number, count: number, radius: number, phase = 0) {
  const y = 1 - (index / Math.max(1, count - 1)) * 2;
  const ring = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = Math.PI * (3 - Math.sqrt(5)) * index + phase;
  return new THREE.Vector3(Math.cos(theta) * ring * radius, y * radius, Math.sin(theta) * ring * radius);
}
function pushSegment(points: number[], a: THREE.Vector3, b: THREE.Vector3) {
  points.push(a.x, a.y, a.z, b.x, b.y, b.z);
}
function rgb(hex: string) {
  const color = new THREE.Color(hex);
  return new THREE.Vector3(color.r, color.g, color.b);
}
function shaderParameters(layerIndex: number, isCore = false): THREE.ShaderMaterialParameters['uniforms'] {
  const layerColors = ['#285987', '#4476a3', '#5798c6'];
  const style = shaderStyle[params.materialPreset];
  return {
    uTime: { value: 0 },
    uNoiseFrequency: { value: params.noiseFrequency },
    uNoiseAmplitude: { value: params.noiseAmplitude },
    uDisplacementStrength: { value: params.displacementStrength },
    uFresnelExponent: { value: params.fresnelExponent },
    uFresnelIntensity: { value: params.fresnelIntensity },
    uEmissiveStrength: { value: params.emissiveStrength },
    uDetailIntensity: { value: params.detailIntensity },
    uTransparency: { value: params.transparency },
    uEnergyIntensity: { value: params.energyIntensity },
    uAnimationSpeed: { value: params.animationSpeed },
    uAnimationIntensity: { value: params.animationIntensity },
    uMaterialOpacity: { value: isCore ? 0.78 : [0.74, 0.62, 0.68][layerIndex] },
    uLayer: { value: layerIndex },
    uIsCore: { value: isCore ? 1 : 0 },
    uMaterialFrom: { value: style },
    uMaterialTo: { value: style },
    uMaterialBlend: { value: 1 },
  uDirectOutput: { value: 1 },
    uEnableNoise: { value: Number(params.enableNoise) },
    uEnableDisplacement: { value: Number(params.enableDisplacement) },
    uEnableFresnel: { value: Number(params.enableFresnel) },
    uEnableDetail: { value: Number(params.enableDetail) },
    uEnableEnergy: { value: Number(params.enableEnergy) },
    uPrimaryColor: { value: rgb(params.primaryColor) },
    uSecondaryColor: { value: rgb(params.secondaryColor) },
    uBaseColor: { value: rgb(layerColors[layerIndex]) },
    uKeyPosition: { value: new THREE.Vector3() },
    uFillPosition: { value: new THREE.Vector3() },
    uRimPosition: { value: new THREE.Vector3() },
    uKeyColor: { value: rgb(params.keyColor) },
    uFillColor: { value: rgb(params.fillColor) },
    uRimColor: { value: rgb(params.rimColor) },
    uKeyPower: { value: 0 },
    uFillPower: { value: 0 },
    uRimPower: { value: 0 },
    uRoughness: { value: params.roughness },
    uMetalness: { value: params.metalness },
  };
}
function createStudyMaterial(layerIndex: number, isCore = false) {
  const material = new THREE.ShaderMaterial({
    uniforms: shaderParameters(layerIndex, isCore),
    vertexShader: nucleusVertexShader,
    fragmentShader: nucleusFragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
  ownedMaterials.push(material);
  shaderMaterials.push(material);
  return material;
}
function syncShaderControls() {
  for (const material of shaderMaterials) {
    const u = material.uniforms;
    u.uNoiseFrequency.value = params.noiseFrequency;
    u.uNoiseAmplitude.value = params.noiseAmplitude;
    u.uDisplacementStrength.value = params.displacementStrength;
    u.uFresnelExponent.value = params.fresnelExponent;
    u.uFresnelIntensity.value = params.fresnelIntensity;
    u.uEmissiveStrength.value = params.emissiveStrength;
    u.uDetailIntensity.value = params.detailIntensity;
    u.uTransparency.value = params.transparency;
    u.uEnergyIntensity.value = params.energyIntensity;
    u.uAnimationSpeed.value = params.animationSpeed;
    u.uAnimationIntensity.value = params.animationIntensity;
    u.uEnableNoise.value = Number(params.enableNoise);
    u.uEnableDisplacement.value = Number(params.enableDisplacement);
    u.uEnableFresnel.value = Number(params.enableFresnel);
    u.uEnableDetail.value = Number(params.enableDetail);
    u.uEnableEnergy.value = Number(params.enableEnergy);
    u.uPrimaryColor.value.copy(rgb(params.primaryColor));
    u.uSecondaryColor.value.copy(rgb(params.secondaryColor));
    u.uKeyColor.value.copy(rgb(params.keyColor));
    u.uFillColor.value.copy(rgb(params.fillColor));
    u.uRimColor.value.copy(rgb(params.rimColor));
    u.uRoughness.value = params.roughness;
    u.uMetalness.value = params.metalness;
  }
}
function appendTube(
  arrays: { positions: number[]; normals: number[]; uvs: number[]; indices: number[] },
  curve: THREE.Curve<THREE.Vector3>,
  radius: number,
  random: () => number,
  longitudinalSegments: number,
  radialSegments = 5,
) {
  const points = curve.getSpacedPoints(longitudinalSegments);
  const vertexOffset = arrays.positions.length / 3;
  for (let ring = 0; ring <= longitudinalSegments; ring++) {
    const t = ring / longitudinalSegments;
    const center = points[ring];
    const tangent = points[Math.min(ring + 1, longitudinalSegments)].clone()
      .sub(points[Math.max(0, ring - 1)]).normalize();
    const reference = Math.abs(tangent.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const axisA = new THREE.Vector3().crossVectors(tangent, reference).normalize();
    const axisB = new THREE.Vector3().crossVectors(tangent, axisA).normalize();
    const taper = 0.72 + Math.sin(Math.PI * t) * 0.28;
    const localRadius = radius * taper * (0.91 + random() * 0.18);
    for (let side = 0; side <= radialSegments; side++) {
      const angle = side / radialSegments * Math.PI * 2;
      const normal = axisA.clone().multiplyScalar(Math.cos(angle)).addScaledVector(axisB, Math.sin(angle)).normalize();
      const vertex = center.clone().addScaledVector(normal, localRadius);
      arrays.positions.push(vertex.x, vertex.y, vertex.z);
      arrays.normals.push(normal.x, normal.y, normal.z);
      arrays.uvs.push(t, side / radialSegments);
      if (ring < longitudinalSegments && side < radialSegments) {
        const a = vertexOffset + ring * (radialSegments + 1) + side;
        const b = a + radialSegments + 1;
        arrays.indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
}
function tubeGeometry(curves: Array<{ curve: THREE.Curve<THREE.Vector3>; radius: number }>, longitudinalSegments: number) {
  const arrays = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], indices: [] as number[] };
  const random = seeded(924617);
  curves.forEach(({ curve, radius }) => appendTube(arrays, curve, radius, random, longitudinalSegments, 8));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(arrays.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(arrays.uvs, 2));
  geometry.setIndex(arrays.indices);
  geometry.computeBoundingSphere();
  return geometry;
}
function addCurvedFilaments(group: THREE.Group, curves: Array<{ curve: THREE.Curve<THREE.Vector3>; radius: number }>, layerIndex: number) {
  if (curves.length === 0) return;
  const geometry = tubeGeometry(curves, Math.max(12, Math.round(params.resolution * 0.2)));
  const mesh = new THREE.Mesh(geometry, createStudyMaterial(layerIndex));
  group.add(mesh);
  ownedGeometries.push(geometry);
}
function addShaderNodes(group: THREE.Group, points: THREE.Vector3[], layerIndex: number, radius: number) {
  if (!points.length) return;
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const mesh = new THREE.InstancedMesh(geometry, createStudyMaterial(layerIndex), points.length);
  const dummy = new THREE.Object3D();
  const random = seeded(8127 + layerIndex * 137);
  points.forEach((point, index) => {
    dummy.position.copy(point);
    dummy.scale.setScalar(radius * (0.68 + random() * 0.56));
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
  ownedGeometries.push(geometry);
}
function addLineBatch(group: THREE.Group, points: number[], materialIndex: number, thickness = params.lineThickness) {
  if (points.length === 0) return;
  const count = points.length / 6;
  const geometry = new THREE.CylinderGeometry(thickness, thickness, 1, 5, 1, true);
  const material = new THREE.MeshStandardMaterial({
    color: layerMaterials[materialIndex].color,
    roughness: 0.55,
    metalness: 0.3,
    transparent: true,
    opacity: layerMaterials[materialIndex].opacity,
    depthWrite: false,
  });
  const batch = new THREE.InstancedMesh(geometry, material, count);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const midpoint = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < count; i++) {
    a.fromArray(points, i * 6);
    b.fromArray(points, i * 6 + 3);
    direction.subVectors(b, a);
    midpoint.addVectors(a, b).multiplyScalar(0.5);
    quaternion.setFromUnitVectors(up, direction.clone().normalize());
    scale.set(1, direction.length(), 1);
    matrix.compose(midpoint, quaternion, scale);
    batch.setMatrixAt(i, matrix);
  }
  batch.instanceMatrix.needsUpdate = true;
  batch.renderOrder = materialIndex;
  group.add(batch);
  ownedGeometries.push(geometry);
  ownedMaterials.push(material);
}
function addIcosphere(group: THREE.Group, radius: number, detail: number, materialIndex: number, wire = false) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const mesh = new THREE.Mesh(geometry, layerMaterials[materialIndex]);
  mesh.material = layerMaterials[materialIndex];
  if (wire) {
    const edges = new THREE.EdgesGeometry(geometry, 18);
    const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
      color: layerMaterials[materialIndex].color,
      transparent: true,
      opacity: layerMaterials[materialIndex].opacity,
      depthWrite: false,
    }));
    group.add(lines);
    ownedGeometries.push(edges);
  } else {
    group.add(mesh);
  }
  ownedGeometries.push(geometry);
}
function buildLattice() {
  const [outer, middle] = layerGroups;
  const outerPoints: number[] = [];
  const midPoints: number[] = [];
  const seed = seeded(713);
  const count = Math.round(50 + params.density * 8 + params.resolution * 0.5);
  const candidates = Array.from({ length: count }, (_, i) => fibonacciPoint(i, count, 1, 0.17));
  const nodes: THREE.Vector3[] = [];
  // Density sits in offset patches; broad unpopulated windows keep the silhouette from becoming a globe grid.
  candidates.forEach((point, i) => {
    const band = Math.sin(Math.atan2(point.z, point.x) * 2.1 + point.y * 3.2);
    const aperture = Math.cos(Math.atan2(point.z, point.x) * 1.3 - point.y * 2.4);
    const keep = (band > -0.18 || aperture > 0.82) && seed() > params.openness * 0.18;
    if (!keep) return;
    const radius = 0.84 + params.separation * 0.35 + (seed() - 0.5) * 0.10;
    nodes.push(point.multiplyScalar(radius));
  });
  for (let i = 0; i < nodes.length; i++) {
    const point = nodes[i];
    const nearest = nodes.map((candidate, j) => ({ candidate, j, distance: point.distanceToSquared(candidate) }))
      .filter((entry) => entry.j > i)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 3);
    nearest.forEach(({ candidate, j }, edge) => {
      const densityKeep = THREE.MathUtils.clamp(0.58 + params.density * 0.038, 0.58, 0.96);
      if (seed() > densityKeep || seed() < params.openness * 0.34) return;
      const start = point.clone().lerp(candidate, 0.08 + seed() * 0.12);
      const end = point.clone().lerp(candidate, 0.78 + seed() * 0.16);
      const bulge = start.clone().add(end).normalize().multiplyScalar(0.97 + params.curvature * 0.07 + (edge % 2) * 0.018);
      const mid = start.clone().lerp(end, 0.5).lerp(bulge, 0.16 + params.curvature * 0.13);
      pushSegment(outerPoints, start, mid);
      pushSegment(outerPoints, mid, end);
      if (j % Math.max(3, 12 - params.density) === 0 && params.density > 2) {
        pushSegment(midPoints, mid.clone().multiplyScalar(0.92), mid.clone().multiplyScalar(0.42 + params.separation * 0.38));
      }
    });
  }
  const nodeGeometry = new THREE.IcosahedronGeometry(0.018, 1);
  const nodeInstances = new THREE.InstancedMesh(nodeGeometry, layerMaterials[0], nodes.length);
  const dummy = new THREE.Object3D();
  nodes.forEach((point, i) => {
    dummy.position.copy(point);
    dummy.scale.setScalar(0.48 + seed() * (0.4 + params.density * 0.035));
    dummy.updateMatrix();
    nodeInstances.setMatrixAt(i, dummy.matrix);
  });
  outer.add(nodeInstances);
  ownedGeometries.push(nodeGeometry);
  addLineBatch(outer, outerPoints, 0);
  addLineBatch(middle, midPoints, 1);
  addIcosphere(layerGroups[2], params.coreSize, 2, 2, false);
}
function buildLayeredCore() {
  const count = Math.max(2, params.layers);
  const subdivision = THREE.MathUtils.clamp(Math.round(1 + (params.resolution - 16) / 56), 1, 3);
  for (let layer = 0; layer < count; layer++) {
    const t = layer / Math.max(1, count - 1);
    const radius = 0.32 + t * (0.54 + params.separation);
    const detail = Math.min(3, subdivision + (layer % 2));
    const surface = new THREE.IcosahedronGeometry(radius, detail);
    const edges = new THREE.EdgesGeometry(surface, 10);
    const attribute = edges.getAttribute('position');
    const source = attribute.array as ArrayLike<number>;
    const selected: number[] = [];
    const edgeCount = source.length / 6;
    for (let edge = 0; edge < edgeCount; edge++) {
      const phase = (edge * 7 + layer * 11) % 17;
      // Leave asymmetric apertures through every shell; alternate the missing cells by layer.
      const omit = phase < params.openness * 10 || (edge + layer * 3) % 13 === 0;
      if (omit) continue;
      for (let axis = 0; axis < 6; axis++) selected.push(source[edge * 6 + axis]);
    }
    const shellGroup = layerGroups[layer % 2];
    const shell = new THREE.Group();
    shell.rotation.set(0.31 + layer * 0.71, 0.24 + layer * 0.89, 0.18 + layer * 0.53);
    shell.scale.set(1, 0.84 + (layer % 2) * 0.12, 0.92 + (layer % 3) * 0.035);
    shellGroup.add(shell);
    addLineBatch(shell, selected, layer % 2, params.lineThickness * (1 - layer * 0.1));
    ownedGeometries.push(surface, edges);
  }
  const coreGeo = new THREE.IcosahedronGeometry(params.coreSize, 3);
  layerGroups[2].add(new THREE.Mesh(coreGeo, coreMaterial));
  ownedGeometries.push(coreGeo);
}
function buildFilaments() {
  const count = Math.round(10 + params.density * 2);
  const segments = Math.max(24, params.resolution);
  const random = seeded(99173);
  const paths = [[], [], []] as number[][];
  const endpoints = Array.from({ length: count }, (_, i) => fibonacciPoint(i, count, 0.84 + random() * 0.12, random() * 0.4));
  for (let strand = 0; strand < count; strand++) {
    const start = endpoints[strand];
    const end = endpoints[(strand + Math.max(2, Math.floor(count / 3)) + strand % 4) % count];
    const axis = start.clone().add(end).normalize();
    const bendAxis = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).cross(axis).normalize();
    const bend = axis.clone().add(bendAxis.multiplyScalar((random() - 0.5) * params.curvature * 0.95)).normalize();
    const control = bend.multiplyScalar(0.68 + random() * 0.14);
    const curve = new THREE.QuadraticBezierCurve3(start, control, end);
    const points = curve.getPoints(segments);
    const layerIndex = strand % 2;
    for (let i = 0; i < points.length - 1; i++) pushSegment(paths[layerIndex], points[i], points[i + 1]);
    if (strand % 3 === 0) {
      const inner = points[Math.floor(points.length * 0.54)].clone().multiplyScalar(0.38 + params.separation * 0.3);
      pushSegment(paths[2], points[Math.floor(points.length * 0.54)], inner);
    }
  }
  paths.forEach((points, index) => addLineBatch(layerGroups[index], points, index));
  const coreGeo = new THREE.IcosahedronGeometry(params.coreSize, 2);
  layerGroups[2].add(new THREE.Mesh(coreGeo, coreMaterial));
  ownedGeometries.push(coreGeo);
}
function buildRefinedNucleus() {
  const random = seeded(320011);
  const shellPoints: THREE.Vector3[][] = [];
  const angularResolution = Math.max(64, params.resolution * 2);
  for (let layer = 0; layer < Math.min(params.layers, 3); layer++) {
    const radius = 0.82 - layer * (0.19 + params.separation * 0.12);
    const inclination = [0.42, 0.82, 1.18][layer];
    const rotation = layer * 0.86 + 0.22;
    const pathCount = Math.max(3, Math.round(params.density * 0.55));
    const points: THREE.Vector3[] = [];
    const curves: Array<{ curve: THREE.Curve<THREE.Vector3>; radius: number }> = [];
    for (let path = 0; path < pathCount; path++) {
      const pathOffset = path / pathCount * Math.PI * 2 + rotation;
      const from = 0.14 + (path % 3) * 0.06;
      const to = Math.PI * 2 - 0.14 - (path % 3) * 0.06;
      const pathPoints: THREE.Vector3[] = [];
      for (let step = 0; step <= angularResolution; step++) {
        const u = from + (to - from) * step / angularResolution;
        const sweep = u + pathOffset;
        const wobble = Math.sin(u * 3 + pathOffset) * params.curvature * 0.024;
        const r = radius + wobble;
        const point = new THREE.Vector3(
          r * Math.sin(inclination) * Math.cos(sweep),
          r * Math.cos(inclination) * Math.sin(u),
          r * Math.sin(inclination) * Math.sin(sweep),
        );
        pathPoints.push(point);
        if (step % Math.max(1, Math.floor(angularResolution / 8)) === 0) points.push(point);
      }
      const curve = new THREE.CatmullRomCurve3(pathPoints, false, 'centripetal');
      curves.push({ curve, radius: params.filamentThickness * (0.76 + (path % 3) * 0.16) });
    }
    // Alternate whole, smooth arcs around each shell; large empty sectors remain intentional.
    const selectedCurves = curves.filter((_curve, path) => (path + layer) % 3 !== 1);
    const shell = new THREE.Group();
    shell.rotation.set(0.12 + layer * 0.38, rotation, 0.08 + layer * 0.29);
    layerGroups[layer % 2].add(shell);
    addCurvedFilaments(shell, selectedCurves, layer % 2);
    addShaderNodes(shell, points, layer % 2, params.filamentThickness * 1.15);
    shellPoints.push(points);
  }

  // A few broad, smooth links make depth legible without closing the open shells.
  const bridges: Array<{ curve: THREE.Curve<THREE.Vector3>; radius: number }> = [];
  for (let layer = 0; layer < shellPoints.length - 1; layer++) {
    const outer = shellPoints[layer];
    const inner = shellPoints[layer + 1];
    const bridgeCount = 3;
    for (let bridge = 0; bridge < bridgeCount && outer.length && inner.length; bridge++) {
      const start = outer[Math.floor((bridge / bridgeCount) * (outer.length - 1))];
      const end = inner[Math.floor(((bridge + 1) / bridgeCount) * (inner.length - 1))];
      const normal = start.clone().add(end).normalize();
      const bow = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(0.2, 1, 0.3)).normalize()
        .multiplyScalar((bridge % 2 ? 1 : -1) * 0.12);
      const controlA = start.clone().lerp(end, 0.32).add(bow);
      const controlB = start.clone().lerp(end, 0.68).addScaledVector(bow, -0.7);
      bridges.push({
        curve: new THREE.CubicBezierCurve3(start, controlA, controlB, end),
        radius: params.filamentThickness * 0.55,
      });
    }
  }
  addCurvedFilaments(layerGroups[2], bridges, 2);

  // Keep the material surface open: the nucleus is a focal ring structure, not an opaque bead.
}
function rebuildGeometry() {
  if (rebuildQueued) return;
  rebuildQueued = true;
  requestAnimationFrame(() => {
    rebuildQueued = false;
    layerGroups.forEach((group) => {
      group.clear();
      group.rotation.set(0, 0, 0);
    });
    ownedGeometries.forEach((geometry) => geometry.dispose());
    ownedGeometries = [];
    ownedMaterials.forEach((material) => material.dispose());
    ownedMaterials = [];
    shaderMaterials = [];
    renderStartSum = 0;
    timingSamples = 0;
    switch (params.preset) {
      case 'Computational Lattice': buildLattice(); break;
      case 'Layered Intelligence Core': buildLayeredCore(); break;
      case 'Filament Structure': buildFilaments(); break;
      case 'Refined Intelligence Core': buildRefinedNucleus(); break;
    }
    particleRoot.visible = params.preset === 'Refined Intelligence Core';
    rebuildParticleSystems();
    structure.scale.setScalar(params.structureScale * params.sphereSize);
    layerGroups[0].visible = params.showOuter;
    layerGroups[1].visible = params.showMiddle;
    layerGroups[2].visible = params.showCore;
    layerGroups.forEach((group, index) => group.visible = [params.showOuter, params.showMiddle, params.showCore][index] && params.connectionsVisible);
    particleRoot.visible = params.preset === 'Refined Intelligence Core';
    syncParticleControls();
  });
}

const gui = new GUI({ title: 'NUCLEUS / RENDER CONTROLS', width: 286 });
gui.close();
setOrbitalTreatment();
  const geometryFolder = gui.addFolder('Geometry study');
let updateShaderFolder = () => {};
geometryFolder.add(params, 'preset', ['Refined Intelligence Core', 'Computational Lattice', 'Layered Intelligence Core', 'Filament Structure'])
  .name('Geometry').onChange(() => { structure.visible = true; particleRoot.visible = params.preset === 'Refined Intelligence Core'; rebuildGeometry(); updateShaderFolder(); });
geometryFolder.add({ previousStage: () => { params.preset = 'Refined Intelligence Core'; params.connectionsVisible = true; params.surfaceVisible = false; params.internalVisible = false; params.environmentVisible = false; structure.visible = true; particleRoot.visible = false; gui.controllersRecursive().forEach((c) => c.updateDisplay()); rebuildGeometry(); } }, 'previousStage').name('Show Prompt 03 structure');
geometryFolder.add(params, 'density', 1, 10, 1).name('Structural density').onChange(rebuildGeometry);
geometryFolder.add(params, 'layers', 1, 6, 1).name('Geometric layers').onChange(rebuildGeometry);
geometryFolder.add(params, 'separation', 0, 0.42, 0.01).name('Layer separation').onChange(rebuildGeometry);
geometryFolder.add(params, 'coreSize', 0.1, 0.48, 0.01).name('Internal core size').onChange(rebuildGeometry);
geometryFolder.add(params, 'resolution', 16, 128, 1).name('Surface subdivision').onChange(rebuildGeometry);
geometryFolder.add(params, 'lineThickness', 0.002, 0.028, 0.001).name('Structural thickness').onChange(rebuildGeometry);
geometryFolder.add(params, 'curvature', 0, 1, 0.01).name('Curvature').onChange(rebuildGeometry);
geometryFolder.add(params, 'openness', 0, 0.9, 0.01).name('Openness').onChange(rebuildGeometry);
geometryFolder.add(params, 'sphereSize', 0.55, 1.6, 0.01).name('Overall size').onChange(() => { structure.scale.setScalar(params.structureScale * params.sphereSize); resize(); });
geometryFolder.add(params, 'structureScale', 0.5, 1.4, 0.01).name('Structure scale').onChange(() => structure.scale.setScalar(params.structureScale * params.sphereSize));
const visibilityFolder = gui.addFolder('Layer visibility');
visibilityFolder.add(params, 'showOuter').name('Outer structure').onChange((v: boolean) => layerGroups[0].visible = v);
visibilityFolder.add(params, 'showMiddle').name('Middle structure').onChange((v: boolean) => layerGroups[1].visible = v);
visibilityFolder.add(params, 'showCore').name('Internal core').onChange((v: boolean) => layerGroups[2].visible = v);
const cameraFolder = gui.addFolder('Camera');
cameraFolder.add(params, 'cameraDistance', 2.2, 5.2, 0.01).name('Distance').onChange((v: number) => { params.cameraDistance = THREE.MathUtils.clamp(v, params.zoomMinimum, params.zoomMaximum); spatial.setOverviewDistance(params.cameraDistance, currentSpatialSettings()); resize(); });
cameraFolder.add(params, 'fieldOfView', 18, 75, 1).name('Field of view').onChange((v: number) => { camera.fov = v; resize(); });
cameraFolder.add(params, 'rotationX', -Math.PI, Math.PI, 0.01).name('Structure angle X').onChange((v: number) => { structure.rotation.x = v; spatial.setRotation(v, params.rotationY); });
cameraFolder.add(params, 'rotationY', -Math.PI, Math.PI, 0.01).name('Structure angle Y').onChange((v: number) => { structure.rotation.y = v; spatial.setRotation(params.rotationX, v); });
const materialFolder = gui.addFolder('Core material');
materialFolder.addColor(params, 'materialColor').name('Color').onChange((v: string) => coreMaterial.color.set(v));
materialFolder.add(params, 'roughness', 0, 1, 0.01).name('Roughness').onChange((v: number) => coreMaterial.roughness = v);
materialFolder.add(params, 'metalness', 0, 1, 0.01).name('Metalness').onChange((v: number) => coreMaterial.metalness = v);
const shaderFolder = gui.addFolder('Shader study / refined core');
let particleFolder: GUI;
function applyMaterialPreset(name: MaterialPreset, transition = true) {
  materialFrom = transition ? materialTo : shaderStyle[name];
  materialTo = shaderStyle[name];
  Object.assign(params, MATERIAL_DEFAULTS[name], { materialPreset: name });
  params.filamentThickness = MATERIAL_DEFAULTS[name].filamentThickness;
  materialTransitionStart = performance.now() / 1000;
  materialBlend = transition && !reducedMotion.matches ? 0 : 1;
  if (materialBlend === 1) materialFrom = materialTo;
  shaderMaterials.forEach((material) => {
    material.uniforms.uMaterialFrom.value = materialFrom;
    material.uniforms.uMaterialTo.value = materialTo;
    material.uniforms.uMaterialBlend.value = materialBlend;
  });
  syncShaderControls();
  rebuildGeometry();
  updateShaderControllers();
}
shaderFolder.add(params, 'materialPreset', ['Neural Filament', 'Photonic Intelligence', 'Digital Topology'])
  .name('Material study').onChange((v: MaterialPreset) => applyMaterialPreset(v));
shaderFolder.add(params, 'noiseFrequency', 0.5, 7, 0.05).name('Noise frequency').onChange(syncShaderControls);
shaderFolder.add(params, 'noiseAmplitude', 0, 1, 0.01).name('Noise amplitude').onChange(syncShaderControls);
shaderFolder.add(params, 'displacementStrength', 0, 0.12, 0.001).name('Displacement strength').onChange(syncShaderControls);
shaderFolder.add(params, 'fresnelExponent', 0.4, 6, 0.05).name('Fresnel exponent').onChange(syncShaderControls);
shaderFolder.add(params, 'fresnelIntensity', 0, 1.4, 0.01).name('Fresnel intensity').onChange(syncShaderControls);
shaderFolder.add(params, 'emissiveStrength', 0, 1.5, 0.01).name('Emissive strength').onChange(syncShaderControls);
shaderFolder.add(params, 'detailIntensity', 0, 1, 0.01).name('Surface detail').onChange(syncShaderControls);
shaderFolder.add(params, 'filamentThickness', 0.001, 0.012, 0.0005).name('Filament thickness').onChange(rebuildGeometry);
shaderFolder.add(params, 'transparency', 0, 0.85, 0.01).name('Transparency').onChange(syncShaderControls);
shaderFolder.add(params, 'energyIntensity', 0, 1.2, 0.01).name('Energy pathways').onChange(syncShaderControls);
shaderFolder.add(params, 'animationSpeed', 0, 0.7, 0.01).name('Animation speed').onChange(syncShaderControls);
shaderFolder.add(params, 'animationIntensity', 0, 1.5, 0.01).name('Animation intensity').onChange(syncShaderControls);
shaderFolder.addColor(params, 'primaryColor').name('Primary color').onChange(syncShaderControls);
shaderFolder.addColor(params, 'secondaryColor').name('Secondary color').onChange(syncShaderControls);
const effectFolder = shaderFolder.addFolder('Shader effects');
effectFolder.add(params, 'enableNoise').name('Procedural noise').onChange(syncShaderControls);
effectFolder.add(params, 'enableDisplacement').name('Surface displacement').onChange(syncShaderControls);
effectFolder.add(params, 'enableFresnel').name('Fresnel edges').onChange(syncShaderControls);
effectFolder.add(params, 'enableDetail').name('Surface pattern').onChange(syncShaderControls);
effectFolder.add(params, 'enableEnergy').name('Energy motion').onChange(syncShaderControls);
particleFolder = gui.addFolder('GPU particle study');
function applyFormationPreset(formation: ParticleFormation) {
  params.particleFormation = formation;
  if (formation === 'Neural Intelligence') Object.assign(params, { surfaceCount: 24000, internalCount: 11200, environmentCount: 900, clusterDensity: 0.82, internalDepth: 0.74, surfaceDensity: 0.78, particleBrightness: 1.85, colorVariation: 0.64, particleFresnel: 0.68 });
  if (formation === 'Photonic Sphere') Object.assign(params, { surfaceCount: 32000, internalCount: 9000, environmentCount: 1400, clusterDensity: 0.62, internalDepth: 0.62, surfaceDensity: 0.72, particleBrightness: 1.65, colorVariation: 0.76, particleFresnel: 0.82 });
  if (formation === 'Computational Continuum') Object.assign(params, { surfaceCount: 26000, internalCount: 9600, environmentCount: 1400, clusterDensity: 0.7, internalDepth: 0.82, surfaceDensity: 0.66, particleBrightness: 1.5, colorVariation: 0.82, particleFresnel: 0.72 });
  params.preset = 'Refined Intelligence Core';
  particleRoot.visible = true;
  structure.visible = false;
  updateShaderControllers();
  syncParticleControls();
  resize();
}
particleFolder.add(params, 'particleFormation', ['Photonic Sphere', 'Neural Intelligence', 'Computational Continuum'])
  .name('Formation').onChange((formation: ParticleFormation) => {
    applyFormationPreset(formation);
    rebuildParticleSystems();
  });
particleFolder.add(params, 'orbitalTreatment', ['Legacy Project 01', 'Pure Photonic Core', 'Symmetrical Precision Rings', 'Minimal Equatorial'])
  .name('Orbital treatment').onChange((treatment: OrbitalTreatment) => { setOrbitalTreatment(treatment); rebuildParticleSystems(); });
const overviewStudy = { density: 'Balanced', motion: 'Balanced', organic: true };
const studyFolder = particleFolder.addFolder('Overview studies');
function applyOverviewStudy() {
  applyFormationPreset('Photonic Sphere');
  setOrbitalTreatment('Pure Photonic Core');
  const counts = { Delicate: 18400, Balanced: 23200, Detailed: 27200 };
  const speeds = { Refined: 1.25, Balanced: 1.4, Dynamic: 1.6 };
  const speed = speeds[overviewStudy.motion as keyof typeof speeds];
  Object.assign(params, {
    surfaceCount: counts[overviewStudy.density as keyof typeof counts],
    internalCount: 6800, environmentCount: 0, particleBrightness: 1.3,
    displacementAmplitude: overviewStudy.organic ? 0.028 : 0.005,
    motionSpeed: 0.09 * (1 + (speed - 1) * 0.55),
    ambientRotationSpeed: 0.008 * speed, imageMapEnabled: false,
  });
  syncSpatialUniforms();
  updateShaderControllers();
  rebuildParticleSystems();
}
studyFolder.add(overviewStudy, 'density', ['Delicate', 'Balanced', 'Detailed']).onChange(applyOverviewStudy);
studyFolder.add(overviewStudy, 'motion', ['Refined', 'Balanced', 'Dynamic']).onChange(applyOverviewStudy);
studyFolder.add(overviewStudy, 'organic').onChange(applyOverviewStudy);
studyFolder.add({ applyPlatinum() {
  applyFormationPreset('Photonic Sphere');
  setOrbitalTreatment('Pure Photonic Core');
  Object.assign(params, {
    surfaceCount: platinum.surfaceCount, internalCount: platinum.internalCount,
    environmentCount: platinum.environmentCount, particleSize: platinum.size,
    particleSizeVariation: platinum.sizeVariation, particleBrightness: platinum.brightness,
    displacementAmplitude: platinum.displacementAmplitude, motionSpeed: platinum.surfaceMotion,
    ambientRotationSpeed: 0.008 * platinum.ambientMultiplier, imageMapEnabled: false,
  });
  syncSpatialUniforms();
  updateShaderControllers();
  rebuildParticleSystems();
} }, 'applyPlatinum').name(platinum.name);
studyFolder.add({ apply: applyOverviewStudy }, 'apply').name('Apply overview study');
particleFolder.add(params, 'surfaceCount', 5000, 40000, 1000).name('Surface points').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'internalCount', 0, 18000, 500).name('Internal points').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'environmentCount', 0, 5000, 100).name('Environmental points').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'particleSize', 0.5, 2.4, 0.05).name('Point size').onChange(() => syncParticleControls());
particleFolder.add(params, 'particleSizeVariation', 0, 1.8, 0.05).name('Size variation').onChange(() => syncParticleControls());
particleFolder.add(params, 'surfaceDensity', 0.1, 1, 0.01).name('Surface density').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'clusterDensity', 0, 1, 0.01).name('Cluster density').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'particleOpacity', 0.1, 1, 0.01).name('Opacity').onChange(() => syncParticleControls());
particleFolder.add(params, 'particleBrightness', 0.3, 2.4, 0.05).name('Brightness').onChange(() => syncParticleControls());
particleFolder.add(params, 'colorVariation', 0, 1, 0.01).name('Color variation').onChange(() => syncParticleControls());
particleFolder.add(params, 'imageMapEnabled').name('Image map lighting').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'internalDepth', 0.15, 1, 0.01).name('Internal depth').onChange(() => rebuildParticleSystems());
particleFolder.add(params, 'displacementAmplitude', 0, 0.06, 0.001).name('Motion amplitude').onChange(() => syncParticleControls());
particleFolder.add(params, 'motionSpeed', 0, 1, 0.01).name('Motion speed').onChange(() => syncParticleControls());
particleFolder.add(params, 'particleFresnel', 0, 1.8, 0.01).name('Fresnel strength').onChange(() => syncParticleControls());
particleFolder.add(params, 'connectionsVisible').name('Fine connections').onChange(() => { structure.visible = params.connectionsVisible; layerGroups.forEach((g, i) => { g.visible = [params.showOuter, params.showMiddle, params.showCore][i] && params.connectionsVisible; }); });
particleFolder.add(params, 'surfaceVisible').name('Surface layer').onChange(() => syncParticleControls());
particleFolder.add(params, 'internalVisible').name('Internal layer').onChange(() => syncParticleControls());
particleFolder.add(params, 'environmentVisible').name('Environmental layer').onChange(() => syncParticleControls());
particleFolder.add(params, 'adaptiveQuality').name('Adaptive quality').onChange(() => rebuildParticleSystems());
updateShaderControllers = () => gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
updateShaderFolder = () => params.preset === 'Refined Intelligence Core' ? shaderFolder.show() : shaderFolder.hide();
function addLightControls(folder: GUI, light: THREE.PointLight, prefix: 'key' | 'fill' | 'rim') {
  folder.add(params, `${prefix}X`, -6, 6, 0.05).name('X').onChange((v: number) => light.position.x = v);
  folder.add(params, `${prefix}Y`, -6, 6, 0.05).name('Y').onChange((v: number) => light.position.y = v);
  folder.add(params, `${prefix}Z`, -6, 6, 0.05).name('Z').onChange((v: number) => light.position.z = v);
  folder.add(params, `${prefix}Intensity`, 0, 1200, 1).name('Intensity').onChange((v: number) => light.intensity = v);
  folder.addColor(params, `${prefix}Color`).name('Color').onChange((v: string) => light.color.set(v));
}
addLightControls(gui.addFolder('Key / cool primary'), key, 'key');
addLightControls(gui.addFolder('Fill / restrained'), fill, 'fill');
addLightControls(gui.addFolder('Rim / contrast'), rim, 'rim');
const renderFolder = gui.addFolder('Renderer');
renderFolder.add(params, 'exposure', 0.35, 2, 0.01).name('Exposure').onChange((v: number) => renderer.toneMappingExposure = v);
updateExposureControl = () => renderer.toneMappingExposure = params.exposure;
renderFolder.add(params, 'renderQuality', ['Adaptive', 'High Definition']).name('Resolution mode').onChange((mode: RenderQuality) => {
  params.pixelRatio = mode === 'High Definition' ? 2 : Math.min(window.devicePixelRatio || 1, 1.35);
  resize(); syncParticleControls();
  gui.controllersRecursive().forEach(controller => controller.updateDisplay());
});
renderFolder.add(params, 'pixelRatio', 0.5, 2, 0.05).name('Pixel ratio').onChange(() => { resize(); syncParticleControls(); });
const finishingFolder = gui.addFolder('Cinematic finishing');
finishingFolder.add(params, 'finishPreset', Object.keys(FINISH_PRESETS)).name('Art direction').onChange((v: FinishPreset) => applyFinishPreset(v));
finishingFolder.add(params, 'finishingEnabled').name('Bloom / finishing').onChange(syncFinishing);
finishingFolder.add(params, 'bloomStrength', 0, 0.65, 0.01).name('Bloom strength').onChange(syncFinishing);
finishingFolder.add(params, 'bloomRadius', 0, 1, 0.01).name('Bloom radius').onChange(syncFinishing);
finishingFolder.add(params, 'bloomThreshold', 0.5, 1, 0.01).name('Bloom threshold').onChange(syncFinishing);
finishingFolder.add(params, 'toneMap', ['ACES Filmic', 'AgX', 'Neutral']).name('Tone mapping').onChange(syncFinishing);
finishingFolder.add(params, 'antialiasQuality', ['Off', 'SMAA']).name('Antialiasing').onChange(syncFinishing);
finishingFolder.add(params, 'whiteBalance', -0.15, 0.15, 0.005).name('White balance').onChange(syncFinishing);
finishingFolder.add(params, 'blueAccent', 0, 0.3, 0.005).name('Ice blue restraint').onChange(syncFinishing);
finishingFolder.add(params, 'focalIntensity', 0.5, 1.5, 0.01).name('Focal light').onChange(syncFinishing);
finishingFolder.add(params, 'rimGain', 0.5, 1.5, 0.01).name('Rim response').onChange(syncFinishing);
finishingFolder.add(params, 'internalIllumination', 0.5, 1.5, 0.01).name('Internal illumination').onChange(syncFinishing);
finishingFolder.add(params, 'atmosphericAttenuation', 0, 1, 0.01).name('Atmospheric attenuation').onChange(syncFinishing);
finishingFolder.add(params, 'depthContrast', 0, 1, 0.01).name('Depth contrast').onChange(syncFinishing);
finishingFolder.add(params, 'pathwayBrightness', 0.5, 1.5, 0.01).name('Pathway brightness').onChange(syncFinishing);
finishingFolder.add(params, 'particleContrast', 0.5, 1.5, 0.01).name('Particle contrast').onChange(syncFinishing);
finishingFolder.add(params, 'shadowDetail', 0, 0.65, 0.01).name('Shadow detail').onChange(() => syncSpatialUniforms());
const spatialFolder = gui.addFolder('Spatial interaction');
spatialFolder.add(params, 'interactionEnabled').name('Enable interaction').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'pointerParallaxEnabled').name('Pointer parallax').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'particleResponseEnabled').name('Particle response').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'focusLightingEnabled').name('Focus illumination').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'ambientRotationEnabled').name('Ambient rotation').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'manualRotationEnabled').name('Drag rotation').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'pointerParallaxIntensity', 0, 0.12, 0.002).name('Parallax intensity').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'pointerSmoothing', 2, 18, 0.5).name('Pointer smoothing').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'rotationSensitivity', 0.001, 0.012, 0.0002).name('Rotation sensitivity').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'inertia', 0, 1.2, 0.02).name('Inertia').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'damping', 1, 12, 0.25).name('Damping').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'ambientRotationSpeed', 0, 0.04, 0.001).name('Ambient speed').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'zoomMinimum', 2.15, 3.4, 0.01).name('Zoom minimum').onChange((v: number) => {
  params.zoomMaximum = Math.max(params.zoomMaximum, v + 0.25);
  params.cameraFocusDistance = THREE.MathUtils.clamp(params.cameraFocusDistance, params.zoomMinimum, params.zoomMaximum);
  updateSpatialControllers();
});
spatialFolder.add(params, 'zoomMaximum', 3.1, 5.2, 0.01).name('Zoom maximum').onChange((v: number) => {
  params.zoomMinimum = Math.min(params.zoomMinimum, v - 0.25);
  params.cameraFocusDistance = THREE.MathUtils.clamp(params.cameraFocusDistance, params.zoomMinimum, params.zoomMaximum);
  updateSpatialControllers();
});
spatialFolder.add(params, 'cameraFocusDistance', 2.4, 4.4, 0.01).name('Focus distance').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'transitionDuration', 400, 900, 10).name('Transition ms').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'focusIlluminationStrength', 0, 0.8, 0.01).name('Focus light strength').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'unfocusedRegionAttenuation', 0.5, 0.95, 0.01).name('Unfocused attenuation').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'particleResponseIntensity', 0, 1, 0.01).name('Response intensity').onChange(syncSpatialUniforms);
spatialFolder.add(params, 'inspectionDepth', 0, 1, 0.01).name('Inspection depth').onChange((v: number) => {
  if (spatial.selectedRegion !== null && spatial.inspection > 0) spatial.inspect(v, currentSpatialSettings(), reducedMotion.matches, spatial.selectedRegion);
  syncSpatialUniforms();
});
spatialFolder.add({ overview: resetSpatialOverview }, 'overview').name('Reset to overview');
function applySpatialFrame(dt: number, reduced = reducedMotion.matches) {
  const frame = spatial.update(dt, currentSpatialSettings(), reduced);
  focusMarkerMaterial.uniforms.uSelectedRegion.value = frame.focusRegion ?? -1;
  focusMarkerMaterial.uniforms.uFocusAmount.value = frame.focusStrength;
  particleSystems.forEach((system) => {
    const u = system.points.material.uniforms;
    u.uPointer.value.copy(frame.pointerLocal);
    u.uPointerStrength.value = frame.pointerStrength;
    u.uFocusPosition.value.copy(frame.focusLocal);
    u.uFocusStrength.value = frame.focusStrength;
    u.uFocusIllumination.value = params.focusIlluminationStrength;
    u.uUnfocusedAttenuation.value = params.unfocusedRegionAttenuation;
    u.uInspectionDepth.value = frame.inspectionDepth;
    u.uShadowDetail.value = params.shadowDetail;
  });
  return frame;
}
function syncSpatialUniforms() {
  if (reducedMotion.matches && !disposed && !contextLost && !document.hidden) {
    updateShaderFrame(0);
    renderer.info.reset();
    if (params.finishingEnabled) composer.render(); else renderer.render(scene, camera);
  } else applySpatialFrame(0);
}
function pointerToNdc(event: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
}
let dragLastX = 0;
let dragLastY = 0;
let dragLastTime = 0;
let pointerTravel = 0;
canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !params.interactionEnabled) return;
  spatial.setPointer(pointerToNdc(event));
  spatial.beginDrag();
  dragLastX = event.clientX; dragLastY = event.clientY; dragLastTime = event.timeStamp; pointerTravel = 0;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  const ndc = pointerToNdc(event);
  spatial.setPointer(ndc);
  if (!spatial.dragging) return;
  const dx = event.clientX - dragLastX;
  const dy = event.clientY - dragLastY;
  pointerTravel += Math.abs(dx) + Math.abs(dy);
  if (pointerTravel > 4) spatial.dragBy(dx, dy, (event.timeStamp - dragLastTime) / 1000, currentSpatialSettings());
  dragLastX = event.clientX; dragLastY = event.clientY; dragLastTime = event.timeStamp;
});
function finishPointer(event: PointerEvent) {
  if (!spatial.dragging) return;
  if (pointerTravel <= 7) {
    const index = spatial.nearestRegion(pointerToNdc(event));
    const domain = index === null ? null : authorizedDomains.find(record => domainAnchorIndex(record) === index);
    if (domain) selectDomain(domain.id);
  }
  spatial.endDrag(currentSpatialSettings());
  syncSpatialUniforms();
}
canvas.addEventListener('pointerup', finishPointer);
canvas.addEventListener('pointercancel', (event) => { if (spatial.dragging) spatial.endDrag(currentSpatialSettings()); clearPointerOnCancel(event); });
function clearPointerOnCancel(_event: PointerEvent) { spatial.clearPointer(); }
canvas.addEventListener('pointerleave', () => { if (!spatial.dragging) spatial.clearPointer(); });
directoryToggle.addEventListener('click', () => {
  const open = !domainDirectory.classList.contains('is-open');
  domainDirectory.classList.toggle('is-open', open);
  directoryToggle.setAttribute('aria-expanded', String(open));
  directoryToggle.innerHTML = `DOMAINS · ${String(authorizedDomains.length).padStart(2, '0')} <span aria-hidden="true">${open ? '−' : '＋'}</span>`;
});
fixtureScopeSelect.addEventListener('change', () => {
  authorizedDomains = fixtureScopeSelect.value === 'limited' ? limitedDomainFixture : fullDomainFixture;
  refreshFocusMarkers();
  directoryToggle.innerHTML = `DOMAINS · ${String(authorizedDomains.length).padStart(2, '0')} <span aria-hidden="true">＋</span>`;
  selectedDomainId = null;
  spatial.returnToOverview(currentSpatialSettings(), reducedMotion.matches);
  annotations.setData(authorizedDomains, null);
  renderDomainPreview(null);
  spatialStateOutput.textContent = `Limited fixture · ${authorizedDomains.length} authorized domains`;
  focusMarkerMaterial.uniforms.uSelectedRegion.value = -1;
  focusMarkerMaterial.uniforms.uFocusAmount.value = 0;
});
inspectRegionButton.addEventListener('click', () => {
  const domain = selectedDomain();
  if (!domain) return;
  const index = domainAnchorIndex(domain);
  const nextDepth = spatial.inspection > 0.02 ? 0 : params.inspectionDepth;
  spatial.inspect(nextDepth, currentSpatialSettings(), reducedMotion.matches, index);
  inspectRegionButton.setAttribute('aria-pressed', String(nextDepth > 0));
  inspectRegionButton.textContent = nextDepth > 0 ? 'Return focus ←' : 'Inspect domain →';
  spatialStateOutput.textContent = `${domain.label} · ${nextDepth > 0 ? 'inspection' : 'focus'}`;
  syncSpatialUniforms();
});
returnOverviewButton.addEventListener('click', resetSpatialOverview);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { resetSpatialOverview(); return; }
  const target = event.target;
  if (target instanceof HTMLElement && ['INPUT', 'SELECT', 'BUTTON'].includes(target.tagName)) return;
  if (event.key === '+' || event.key === '=') spatial.zoomBy(-0.18, currentSpatialSettings(), reducedMotion.matches);
  if (event.key === '-' || event.key === '_') spatial.zoomBy(0.18, currentSpatialSettings(), reducedMotion.matches);
});

function resetControls() {
  Object.assign(params, DEFAULTS);
  adaptiveScale = 1;
  setOrbitalTreatment(params.orbitalTreatment);
  materialFrom = shaderStyle[params.materialPreset];
  materialTo = materialFrom;
  materialBlend = 1;
  spatial.setOverviewDistance(params.cameraDistance, currentSpatialSettings());
  spatial.setRotation(params.rotationX, params.rotationY);
  resetSpatialOverview();
  camera.fov = params.fieldOfView;
  camera.updateProjectionMatrix();
  coreMaterial.color.set(params.materialColor);
  coreMaterial.roughness = params.roughness;
  coreMaterial.metalness = params.metalness;
  key.position.set(params.keyX, params.keyY, params.keyZ); key.intensity = params.keyIntensity; key.color.set(params.keyColor);
  fill.position.set(params.fillX, params.fillY, params.fillZ); fill.intensity = params.fillIntensity; fill.color.set(params.fillColor);
  rim.position.set(params.rimX, params.rimY, params.rimZ); rim.intensity = params.rimIntensity; rim.color.set(params.rimColor);
  syncFinishing();
  bloomPass.strength = params.bloomStrength; bloomPass.radius = params.bloomRadius; bloomPass.threshold = params.bloomThreshold;
  renderer.setPixelRatio(effectivePixelRatio());
  particleRoot.visible = params.preset === 'Refined Intelligence Core';
  structure.rotation.set(params.rotationX, params.rotationY, 0);
  gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
  syncShaderControls();
  rebuildGeometry();
  updateShaderFolder();
  particleRoot.visible = params.preset === 'Refined Intelligence Core';
  syncParticleControls();
  resize();
}
gui.add({ reset: resetControls }, 'reset').name('Reset to defaults');

function resize() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const isMobile = width < 720;
  const verticalFill = isMobile ? 0.70 : 0.68;
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const baseDistance = spatial.selectedRegion === null ? params.cameraDistance : params.cameraFocusDistance;
  const baseRadius = Math.tan(fov * 0.5) * baseDistance;
  const desiredRadius = Math.min(baseRadius * verticalFill, baseRadius * (isMobile ? 0.8 : 0.7) * camera.aspect);
  particleRoot.scale.setScalar(THREE.MathUtils.clamp(desiredRadius / Math.max(0.001, baseRadius) * params.sphereSize, 0.3, 1.7));
  const pixelRatio = effectivePixelRatio();
  if (renderer.getPixelRatio() !== pixelRatio) {
    renderer.setPixelRatio(pixelRatio);
    composer.setPixelRatio(pixelRatio);
    particleSystems.forEach(system => updateParticleSystem(system, currentParticleOptions(), shaderTime));
  }
  renderer.setSize(width, height, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);
  syncFinishing();
  const nextProfile = `${isMobile ? 'mobile' : 'desktop'}-${(window.devicePixelRatio || 1) > 1.5 ? 'high-dpr' : 'standard-dpr'}`;
  if (nextProfile !== renderQualityProfile) {
    renderQualityProfile = nextProfile;
    rebuildParticleSystems();
  }
}
let visible = true;
let contextLost = false;
let disposed = false;
let frameCount = 0;
let contextMessageTimer = 0;
let animationFrameId = 0;
let lastFpsTime = performance.now();
let lastFrameTime = performance.now();
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
function updateShaderFrame(dt: number) {
  if (!reducedMotion.matches) shaderTime += dt;
  applySpatialFrame(dt, reducedMotion.matches);
  const elapsed = performance.now() / 1000 - materialTransitionStart;
  materialBlend = materialFrom === materialTo ? 1 : THREE.MathUtils.smoothstep(elapsed, 0, 0.95);
  camera.updateMatrixWorld();
  const updateLight = (light: THREE.PointLight, positionName: string, colorName: string, powerName: string) => {
    for (const material of shaderMaterials) {
      material.uniforms[positionName].value.copy(light.position).applyMatrix4(camera.matrixWorldInverse);
      material.uniforms[colorName].value.set(light.color.r, light.color.g, light.color.b);
      material.uniforms[powerName].value = light.intensity / 180;
    }
  };
  for (const material of shaderMaterials) {
    const u = material.uniforms;
    u.uTime.value = shaderTime;
    u.uMaterialFrom.value = materialFrom;
    u.uMaterialTo.value = materialTo;
    u.uMaterialBlend.value = materialBlend;
    u.uDirectOutput.value = params.finishingEnabled ? 0 : 1;
  }
  updateLight(key, 'uKeyPosition', 'uKeyColor', 'uKeyPower');
  updateLight(fill, 'uFillPosition', 'uFillColor', 'uFillPower');
  updateLight(rim, 'uRimPosition', 'uRimColor', 'uRimPower');
  shaderMaterials.forEach((material) => {
    material.uniforms.uKeyPower.value *= params.focalIntensity;
    material.uniforms.uFillPower.value *= params.internalIllumination;
    material.uniforms.uRimPower.value *= params.rimGain;
  });
  structure.rotation.x = params.rotationX + (reducedMotion.matches ? 0 : Math.sin(shaderTime * 0.12) * 0.012);
  structure.rotation.y = params.rotationY + (reducedMotion.matches ? 0 : shaderTime * 0.035);
  if (params.preset === 'Refined Intelligence Core') {
    const options = currentParticleOptions();
    particleSystems.forEach((system) => updateParticleSystem(system, options, shaderTime));
  }
}
function syncFinishing() {
  renderer.toneMapping = params.toneMap === 'AgX' ? THREE.AgXToneMapping : params.toneMap === 'Neutral' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = params.exposure;
  bloomPass.strength = params.bloomStrength;
  if (window.innerWidth < 720 || (window.devicePixelRatio || 1) > 2) bloomPass.strength = Math.min(bloomPass.strength, 0.12);
  bloomPass.radius = params.bloomRadius;
  bloomPass.threshold = params.bloomThreshold;
  finishingPass.uniforms.whiteBalance.value = params.whiteBalance;
  finishingPass.uniforms.blueAccent.value = params.blueAccent;
  antialiasPass.enabled = params.antialiasQuality === 'SMAA' && window.innerWidth >= 720 && (window.devicePixelRatio || 1) <= 2;
  shaderMaterials.forEach((material) => { material.uniforms.uDirectOutput.value = params.finishingEnabled ? 0 : 1; });
  particleSystems.forEach((system) => {
    const u = system.points.material.uniforms;
    u.uFocalIntensity.value = params.focalIntensity;
    u.uRimIntensity.value = params.rimGain;
    u.uDirectOutput.value = params.finishingEnabled ? 0 : 1;
    u.uInternalBoost.value = params.internalIllumination;
    u.uDepthFade.value = params.atmosphericAttenuation;
    u.uDepthContrast.value = params.depthContrast;
    u.uParticleContrast.value = params.particleContrast;
    u.uPathwayBrightness.value = params.pathwayBrightness;
  });
  if (reducedMotion.matches && !disposed && !contextLost && !document.hidden) {
    renderer.info.reset();
    if (params.finishingEnabled) composer.render(); else renderer.render(scene, camera);
  }
}
function applyFinishPreset(name: FinishPreset) {
  Object.assign(params, FINISH_PRESETS[name], { finishPreset: name, toneMap: 'ACES Filmic' });
  key.color.set(params.keyColor); key.intensity = params.keyIntensity;
  rim.color.set(params.rimColor); rim.intensity = params.rimIntensity;
  renderer.toneMappingExposure = params.exposure;
  bloomPass.strength = params.bloomStrength; bloomPass.radius = params.bloomRadius; bloomPass.threshold = params.bloomThreshold;
  syncFinishing();
  gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
}
function collectGpuTiming() {
  if (!gpuTimer || !activeGpuQuery) return;
  if (!gl.getQueryParameter(activeGpuQuery, gl.QUERY_RESULT_AVAILABLE)) return;
  const disjoint = gl.getParameter(gpuTimer.GPU_DISJOINT_EXT) as boolean;
  if (!disjoint) {
    previousGpuTimeMs = Number(gl.getQueryParameter(activeGpuQuery, gl.QUERY_RESULT)) / 1_000_000;
    reportedGpuTimeMs = previousGpuTimeMs;
  }
  gl.deleteQuery(activeGpuQuery);
  activeGpuQuery = null;
}
function frame(now: number) {
  animationFrameId = 0;
  if (disposed) return;
  if (!contextLost && visible && !document.hidden) {
    const rawInterval = Math.max(0, now - lastFrameTime);
    if (params.adaptiveQuality && params.preset === 'Refined Intelligence Core') {
      if (qualityWindowStart === 0) qualityWindowStart = now;
      qualityIntervals++; qualityIntervalSum += rawInterval;
      if (now - qualityWindowStart >= 1400) {
        const averageInterval = qualityIntervalSum / Math.max(1, qualityIntervals);
        slowQualityWindows = averageInterval > 20.5 ? slowQualityWindows + 1 : 0;
        fastQualityWindows = averageInterval < 17.5 ? fastQualityWindows + 1 : 0;
        const lowerQuality = slowQualityWindows >= 2 && adaptiveScale > 0.55;
        const restoreQuality = fastQualityWindows >= 4 && adaptiveScale < 1;
        qualityWindowStart = now; qualityIntervals = 0; qualityIntervalSum = 0;
        if (lowerQuality) {
          adaptiveScale = Math.max(0.55, adaptiveScale * 0.9);
          slowQualityWindows = 0; fastQualityWindows = 0; qualityLastFrame = now; rebuildParticleSystems();
        } else if (restoreQuality) {
          adaptiveScale = Math.min(1, adaptiveScale + 0.05);
          slowQualityWindows = 0; fastQualityWindows = 0; qualityLastFrame = now; rebuildParticleSystems();
        }
      }
    }
    const dt = Math.min(rawInterval / 1000, 0.1);
    updateShaderFrame(dt);
    annotations.update(reducedMotion.matches);
    collectGpuTiming();
    const shouldTimeGpu = Boolean(gpuTimer) && !activeGpuQuery && frameCount % 45 === 0;
    if (shouldTimeGpu) {
      activeGpuQuery = gl.createQuery();
      if (activeGpuQuery) gl.beginQuery(gpuTimer!.TIME_ELAPSED_EXT, activeGpuQuery);
    }
    const start = performance.now();
    renderer.info.reset();
    if (params.finishingEnabled) composer.render(); else renderer.render(scene, camera);
    if (shouldTimeGpu && activeGpuQuery) gl.endQuery(gpuTimer!.TIME_ELAPSED_EXT);
    renderStartSum += performance.now() - start;
    timingSamples++;
    intervalAverageMs += rawInterval;
    intervalSamples++;
    lastFrameTime = now;
    frameCount++;
    if (now - lastFpsTime >= 1000) {
      const fps = Math.round(frameCount * 1000 / (now - lastFpsTime));
      const avg = renderStartSum / Math.max(1, timingSamples);
      const interval = intervalSamples ? intervalAverageMs / intervalSamples : 0;
      reportedFrameIntervalMs = interval;
      status.textContent = `WEBGL ACTIVE · ${fps} FPS · ${avg.toFixed(2)} MS SUBMIT`;
      intervalAverageMs = 0;
      intervalSamples = 0;
      frameCount = 0;
      lastFpsTime = now;
    }
  } else lastFrameTime = now;
  scheduleFrame();
}
function scheduleFrame() {
  if (disposed || contextLost || reducedMotion.matches || document.hidden || !visible || animationFrameId) return;
  animationFrameId = requestAnimationFrame(frame);
}
function onContextLost(event: Event) {
  event.preventDefault();
  contextLost = true;
  cancelAnimationFrame(animationFrameId);
  animationFrameId = 0;
  status.textContent = 'WEBGL CONTEXT LOST';
  contextMessage.hidden = false;
  window.clearTimeout(contextMessageTimer);
  contextMessageTimer = window.setTimeout(() => {
    if (contextLost) contextMessage.innerHTML = '<strong>WebGL context lost</strong><span>Reload this tab to restore the graphics lab.</span>';
  }, 1800);
}
function onContextRestored() {
  contextLost = false;
  window.clearTimeout(contextMessageTimer);
  contextMessage.hidden = true;
  lastFrameTime = performance.now();
  status.textContent = 'WEBGL RESTORED';
  if (reducedMotion.matches) {
    updateShaderFrame(0);
    renderer.info.reset();
    if (params.finishingEnabled) composer.render(); else renderer.render(scene, camera);
  } else scheduleFrame();
}
function onVisibilityChange() {
  lastFrameTime = performance.now();
  if (document.hidden) { cancelAnimationFrame(animationFrameId); animationFrameId = 0; }
  else scheduleFrame();
}
const visibilityObserver = new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  if (!visible) { cancelAnimationFrame(animationFrameId); animationFrameId = 0; }
  else { lastFrameTime = performance.now(); scheduleFrame(); }
}, { threshold: 0 });
visibilityObserver.observe(canvas);
function onReducedMotionChange(event: MediaQueryListEvent) {
  if (event.matches) {
    shaderTime = 0;
    materialFrom = materialTo;
    materialBlend = 1;
    structure.rotation.set(params.rotationX, params.rotationY, 0);
    particleSystems.forEach((system) => updateParticleSystem(system, currentParticleOptions(), 0));
    updateShaderFrame(0);
    renderer.info.reset();
    if (params.finishingEnabled) composer.render(); else renderer.render(scene, camera);
    cancelAnimationFrame(animationFrameId);
    animationFrameId = 0;
  } else {
    lastFrameTime = performance.now();
    scheduleFrame();
  }
}
function dispose() {
  if (disposed) return;
  disposed = true;
  visibilityObserver.disconnect();
  annotations.dispose();
  clearParticleSystems();
  clearOrbitalTreatment();
  focusMarkerGeometry.dispose();
  focusMarkerMaterial.dispose();
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  reducedMotion.removeEventListener?.('change', onReducedMotionChange);
  canvas.removeEventListener('webglcontextlost', onContextLost);
  canvas.removeEventListener('webglcontextrestored', onContextRestored);
  gui.destroy();
  composer.dispose(); bloomPass.dispose(); finishingPass.dispose(); outputPass.dispose(); antialiasPass.dispose();
  if (activeGpuQuery) gl.deleteQuery(activeGpuQuery);
  ownedGeometries.forEach((geometry) => geometry.dispose());
  ownedMaterials.forEach((material) => material.dispose());
  layerMaterials.forEach((material) => material.dispose());
  coreMaterial.dispose();
  scene.clear();
  renderer.dispose();
}
window.addEventListener('resize', resize, { passive: true });
document.addEventListener('visibilitychange', onVisibilityChange);
reducedMotion.addEventListener?.('change', onReducedMotionChange);

canvas.addEventListener('webglcontextlost', onContextLost, false);
canvas.addEventListener('webglcontextrestored', onContextRestored, false);
window.addEventListener('pagehide', dispose, { once: true });
window.addEventListener('beforeunload', dispose, { once: true });
resize();
scheduleFrame();

const statsNode = document.createElement('pre');
statsNode.id = 'renderer-stats';
statsNode.hidden = true;
statsNode.setAttribute('aria-label', 'Renderer diagnostics');
document.body.append(statsNode);
function countSceneVertices() {
  let vertices = 0;
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const positionCount = object.geometry.getAttribute('position')?.count ?? 0;
    vertices += positionCount * (object instanceof THREE.InstancedMesh ? object.count : 1);
  });
  return vertices;
}
window.setInterval(() => {
  if (disposed) return;
  const drawingBuffer = renderer.getDrawingBufferSize(new THREE.Vector2());
  statsNode.textContent = JSON.stringify({
    preset: params.preset,
    renderer: 'Three.js WebGLRenderer',
    finishPreset: params.finishPreset,
    orbitalTreatment: params.orbitalTreatment,
    renderQuality: params.renderQuality,
    finishingEnabled: params.finishingEnabled,
    renderTargetsAllocated: 2 + 1 + bloomPass.renderTargetsHorizontal.length + bloomPass.renderTargetsVertical.length,
    renderTargetsActive: params.finishingEnabled ? 2 + 1 + bloomPass.renderTargetsHorizontal.length + bloomPass.renderTargetsVertical.length : 0,
    postTarget: [composer.readBuffer.width, composer.readBuffer.height],
    bloomTarget: [bloomPass.renderTargetsHorizontal[0]?.width ?? 0, bloomPass.renderTargetsHorizontal[0]?.height ?? 0],
    antialiasing: params.antialiasQuality,
    antialiasingActive: antialiasPass.enabled,
    toneMapping: params.toneMap,
    webgl: renderer.getContext().getParameter(renderer.getContext().VERSION),
    info: { ...renderer.info.render, ...renderer.info.memory },
    vertices: countSceneVertices(),
    totalParticles: particleSystems.reduce((sum, system) => sum + (system.points.visible ? system.count : 0), 0),
    particleCounts: Object.fromEntries(particleSystems.map((system) => [system.layer, system.count])),
    adaptiveScale,
    spatialMode: spatial.mode,
    rotation: [Number(particleRoot.rotation.x.toFixed(3)), Number(particleRoot.rotation.y.toFixed(3))],
    selectedRegion: spatial.selectedRegion === null ? null : regionName(spatial.selectedRegion),
    selectedDomainId, annotationComposition: annotations.compositionName(), annotationPerformance: annotations.performance, authorizedDomainCount: authorizedDomains.length, authorizedFunctionCount: authorizedDomains.reduce((sum, domain) => sum + (domain.definedFunctionCount ?? 0), 0), authorizedPositionCount: authorizedDomains.reduce((sum, domain) => sum + (domain.allocatedPositions ?? 0), 0),
    authorizedAnchorMarkers: authorizedDomains.length,
    inspectionDepth: Number(spatial.inspection.toFixed(3)),
    transitionProgress: Number(spatial.transitionProgress.toFixed(3)),
    cameraDistance: Number(camera.position.length().toFixed(3)),
    shaderMaterials: shaderMaterials.length,
    gpuTimerExtension: Boolean(gpuTimer),
    lastGpuRenderMs: reportedGpuTimeMs === null ? null : Number(reportedGpuTimeMs.toFixed(3)),
    pixelRatio: renderer.getPixelRatio(),
    drawingBuffer: [drawingBuffer.x, drawingBuffer.y],
    averageCpuSubmitMs: Number((renderStartSum / Math.max(1, timingSamples)).toFixed(3)),
    averageFrameIntervalMs: Number(reportedFrameIntervalMs.toFixed(3)),
  });
}, 1000);
rebuildGeometry();
updateShaderFolder();
function captureHighResolutionStill(scale = 2) {
  const priorQuality = params.renderQuality;
  const priorRatio = params.pixelRatio;
  params.renderQuality = 'High Definition';
  params.pixelRatio = THREE.MathUtils.clamp(scale, 1, 2);
  try {
    resize();
    renderer.info.reset();
    if (params.finishingEnabled) composer.render(); else renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    params.renderQuality = priorQuality;
    params.pixelRatio = priorRatio;
    resize();
    gui.controllersRecursive().forEach(controller => controller.updateDisplay());
  }
}
document.querySelector<HTMLButtonElement>('#capture-still')?.addEventListener('click', () => {
  try {
    const download = document.createElement('a');
    download.href = captureHighResolutionStill(2);
    download.download = 'acuity-nucleus-review-2x.png';
    download.click();
  } catch (error) {
    status.textContent = `STILL CAPTURE FAILED · ${error instanceof Error ? error.message : 'unknown error'}`;
  }
});
Object.assign(window, {
  __graphicsLab: {
    setPreset(preset: Preset) {
      params.preset = preset;
      structure.visible = true;
      particleRoot.visible = preset === 'Refined Intelligence Core';
      if (particleFolder) particleFolder.show();
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
      rebuildGeometry();
    },
    setFormation(formation: ParticleFormation) {
      resetSpatialOverview();
      params.preset = 'Refined Intelligence Core';
      params.particleFormation = formation;
      particleRoot.visible = true;
      structure.visible = false;
      applyFormationPreset(formation);
      rebuildParticleSystems();
    },
    setAdaptiveQuality(enabled: boolean) {
      params.adaptiveQuality = enabled;
      if (enabled) adaptiveScale = 1;
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
      rebuildParticleSystems();
    },
    setParticleBudget(total: number) {
      params.preset = 'Refined Intelligence Core';
      params.adaptiveQuality = false;
      params.surfaceVisible = true; params.internalVisible = false; params.environmentVisible = false;
      params.surfaceCount = THREE.MathUtils.clamp(Math.round(total / 1000) * 1000, 5000, 40000);
      params.internalCount = 0; params.environmentCount = 0;
      particleRoot.visible = true; structure.visible = false;
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
      rebuildParticleSystems();
    },
    setMaterialPreset(preset: MaterialPreset) {
      applyMaterialPreset(preset);
    },
    setFinishPreset(preset: FinishPreset) {
      applyFinishPreset(preset);
    },
    setOrbitalTreatment(treatment: OrbitalTreatment) { setOrbitalTreatment(treatment); rebuildParticleSystems(); },
    setRenderQuality(quality: RenderQuality) {
      params.renderQuality = quality;
      params.pixelRatio = quality === 'High Definition' ? 2 : Math.min(window.devicePixelRatio || 1, 1.35);
      resize(); syncParticleControls(); gui.controllersRecursive().forEach(controller => controller.updateDisplay());
    },
    captureStill: captureHighResolutionStill,
    focusRegion(index: number) {
      const domain = authorizedDomains.find(record => domainAnchorIndex(record) === THREE.MathUtils.clamp(Math.round(index), 0, 6));
      if (domain) selectDomain(domain.id);
    },
    setDomainInput(input: DomainVisualizationInput) {
      const ids = new Set<string>();
      for (const domain of input.authorizedDomains) {
        if (!domain.id || !domain.label || ids.has(domain.id) || (domain.definedFunctionCount !== undefined && (!Number.isFinite(domain.definedFunctionCount) || domain.definedFunctionCount < 0)) || domain.anchor.length !== 3 || domain.anchor.some(value => !Number.isFinite(value))) {
          throw new Error('Invalid authorized domain visualization input.');
        }
        ids.add(domain.id);
      }
      applicationCallbacks = { onSelectDomain: input.onSelectDomain, onReturnToOverview: input.onReturnToOverview };
      authorizedDomains = input.authorizedDomains.map(domain => ({ ...domain, anchor: [...domain.anchor] as [number, number, number] }));
      refreshFocusMarkers();
      directoryToggle.innerHTML = `DOMAINS · ${String(authorizedDomains.length).padStart(2, '0')} <span aria-hidden="true">＋</span>`;
      selectedDomainId = input.authorizedDomains.some(domain => domain.id === input.selectedDomainId) ? input.selectedDomainId : null;
      annotations.setData(authorizedDomains, selectedDomainId);
      if (selectedDomainId) {
        const domain = selectedDomain()!;
        spatial.selectRegion(domainAnchorIndex(domain), currentSpatialSettings(), reducedMotion.matches);
        focusMarkerMaterial.uniforms.uSelectedRegion.value = domainAnchorIndex(domain);
      } else { spatial.returnToOverview(currentSpatialSettings(), reducedMotion.matches); focusMarkerMaterial.uniforms.uSelectedRegion.value = -1; }
      renderDomainPreview(selectedDomain());
      fixtureScopeSelect.value = 'all';
      spatialStateOutput.textContent = selectedDomainId ? `${selectedDomain()!.label} · focus` : `Overview · ${authorizedDomains.length} authorized domains`;
      return { renderedDomainCount: authorizedDomains.length };
    },
    setComposition(composition: 'constellation' | 'surface' | 'observatory') { annotations.setComposition(composition); },
    inspectRegion(depth = params.inspectionDepth) {
      spatial.inspect(depth, currentSpatialSettings(), reducedMotion.matches, spatial.selectedRegion ?? 0);
      inspectRegionButton.setAttribute('aria-pressed', String(depth > 0));
      inspectRegionButton.textContent = depth > 0 ? 'Return focus' : 'Inspect';
    },
    returnToOverview() {
      resetSpatialOverview();
    },
    setZoom(distance: number) {
      spatial.zoomBy(distance - camera.position.length(), currentSpatialSettings(), reducedMotion.matches);
    },
    setFinishingEnabled(enabled: boolean) {
      params.finishingEnabled = enabled;
      syncFinishing();
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
    },
    setView(options: { rotationX?: number; rotationY?: number; density?: number; layers?: number; openness?: number }) {
      if (options.density !== undefined) params.density = options.density;
      if (options.layers !== undefined) params.layers = options.layers;
      if (options.openness !== undefined) params.openness = options.openness;
      if (options.rotationX !== undefined) params.rotationX = options.rotationX;
      if (options.rotationY !== undefined) params.rotationY = options.rotationY;
      structure.rotation.set(params.rotationX, params.rotationY, 0);
      spatial.setRotation(params.rotationX, params.rotationY);
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
      rebuildGeometry();
    },
    reset() {
      resetControls();
    },
    get stats() {
      return {
        preset: params.preset,
        renderer: 'Three.js WebGLRenderer',
        finishPreset: params.finishPreset,
        orbitalTreatment: params.orbitalTreatment,
        renderQuality: params.renderQuality,
        finishingEnabled: params.finishingEnabled,
        renderTargetsAllocated: 2 + 1 + bloomPass.renderTargetsHorizontal.length + bloomPass.renderTargetsVertical.length,
        renderTargetsActive: params.finishingEnabled ? 2 + 1 + bloomPass.renderTargetsHorizontal.length + bloomPass.renderTargetsVertical.length : 0,
        antialiasing: params.antialiasQuality,
        antialiasingActive: antialiasPass.enabled,
        info: { ...renderer.info.render, ...renderer.info.memory },
        totalParticles: particleSystems.reduce((sum, system) => sum + (system.points.visible ? system.count : 0), 0),
        particleCounts: Object.fromEntries(particleSystems.map((system) => [system.layer, system.count])),
        adaptiveScale,
        spatialMode: spatial.mode,
        selectedRegion: spatial.selectedRegion === null ? null : regionName(spatial.selectedRegion),
    selectedDomainId, annotationComposition: annotations.compositionName(), annotationPerformance: annotations.performance, authorizedDomainCount: authorizedDomains.length, authorizedFunctionCount: authorizedDomains.reduce((sum, domain) => sum + (domain.definedFunctionCount ?? 0), 0), authorizedPositionCount: authorizedDomains.reduce((sum, domain) => sum + (domain.allocatedPositions ?? 0), 0),
        inspectionDepth: spatial.inspection,
        transitionProgress: Number(spatial.transitionProgress.toFixed(3)),
        cameraPosition: camera.position.toArray().map((value) => Number(value.toFixed(3))),
        rotation: [Number(particleRoot.rotation.x.toFixed(3)), Number(particleRoot.rotation.y.toFixed(3))],
        pixelRatio: renderer.getPixelRatio(),
        drawingBuffer: renderer.getDrawingBufferSize(new THREE.Vector2()).toArray(),
        postTarget: [composer.readBuffer.width, composer.readBuffer.height],
        bloomTarget: [bloomPass.renderTargetsHorizontal[0]?.width ?? 0, bloomPass.renderTargetsHorizontal[0]?.height ?? 0],
        timingSamples,
        averageCpuSubmitMs: Number((renderStartSum / Math.max(1, timingSamples)).toFixed(3)),
        averageFrameIntervalMs: Number(reportedFrameIntervalMs.toFixed(3)),
      };
    },
  },
});
