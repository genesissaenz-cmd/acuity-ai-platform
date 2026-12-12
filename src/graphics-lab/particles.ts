import * as THREE from 'three';
import { resampleParticleTarget } from '../spatial-overview/particle-targets.ts';

export type ParticleFormation = 'Photonic Sphere' | 'Neural Intelligence' | 'Computational Continuum';
export type ParticleLayer = 'surface' | 'internal' | 'environment';

export type ParticleOptions = {
  formation: ParticleFormation;
  surfaceCount: number;
  internalCount: number;
  environmentCount: number;
  surfaceDensity: number;
  clusterDensity: number;
  size: number;
  sizeVariation: number;
  opacity: number;
  brightness: number;
  colorVariation: number;
  internalDepth: number;
  displacementAmplitude: number;
  motionSpeed: number;
  fresnelStrength: number;
  imageMapEnabled: boolean;
  orbitalTreatment: 'legacy' | 'pure' | 'precision' | 'equatorial';
  pixelRatio: number;
  scatteredShell?: boolean;
  volumetricInterior?: boolean;
};

export type ParticleSystemHandle = {
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  layer: ParticleLayer;
  count: number;
  dispose(): void;
};

const VS = /* glsl */ `
attribute float aSize;
attribute float aBrightness;
attribute float aPhase;
attribute float aSeed;
attribute float aLayer;
attribute vec3 aColor;
attribute vec3 aMorphTarget;
uniform float uMorph;
uniform float uScreenScatter;
uniform float uTime;
uniform float uMotionSpeed;
uniform float uDisplacement;
uniform float uPointSize;
uniform float uPixelRatio;
uniform float uSizeVariation;
uniform float uFocalIntensity;
uniform float uRimIntensity;
uniform vec3 uPointer;
uniform float uPointerStrength;
varying float vBrightness;
varying float vPhase;
varying float vSeed;
varying float vLayer;
varying vec3 vNormal;
varying vec3 vViewPosition;
varying float vIllumination;
varying vec3 vParticleColor;
varying vec3 vParticlePosition;
void main() {
  vec3 p = mix(position, aMorphTarget, uMorph * (1.0 - uScreenScatter));
  p += normal * sin(aSeed * 37.0 + uMorph * 6.0) * (uMorph * (1.0 - uMorph)) * .10;
  float t = uTime * uMotionSpeed;
  float phase = aPhase + t * (0.62 + aSeed * 0.48);
  float wave = sin(phase + p.y * 3.1) * cos(phase * 0.73 + p.x * 2.8);
  float local = 0.985 + 0.015 * sin(aPhase * 1.7 + t * 0.32);
  p += normal * wave * uDisplacement * (0.35 + aLayer * 0.32);
  p += vec3(sin(phase * 0.41), cos(phase * 0.37), sin(phase * 0.29)) * uDisplacement * 0.12 * aLayer;
  vec3 pointerDelta = p - uPointer;
  float pointerFalloff = exp(-dot(pointerDelta, pointerDelta) * 7.0) * uPointerStrength;
  vec3 pointerTangent = pointerDelta - normal * dot(pointerDelta, normal);
  float surfaceConstraint = 1.0 - smoothstep(0.74, 0.98, aLayer);
  p += normalize(pointerTangent + vec3(0.00001)) * pointerFalloff * 0.026 * surfaceConstraint;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec4 clip = projectionMatrix * mv;
  float scatter = uScreenScatter * smoothstep(aSeed * .18, .82 + aSeed * .18, uMorph);
  vec2 destination = vec2(aSeed, aPhase / 6.2831853) * 1.96 - .98;
  vec2 drift = vec2(sin(aPhase), cos(aPhase)) * (.18 * scatter * (1.0 - scatter));
  clip.xy = mix(clip.xy, destination * clip.w, scatter) + drift * clip.w;
  gl_Position = clip;
  float perspective = 8.4 / max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * uPointSize * (1.0 + aSeed * uSizeVariation) * perspective * uPixelRatio, 1.15 * uPixelRatio, 6.0 * uPixelRatio);
  gl_PointSize *= mix(1.0, .72, scatter);
  vBrightness = aBrightness * local;
  vPhase = phase;
  vSeed = aSeed;
  vLayer = aLayer;
  vParticleColor = aColor;
  vParticlePosition = p;
  vNormal = normalize(normalMatrix * normal);
  vViewPosition = -mv.xyz;
  vec3 lightDir = normalize(vec3(-0.42, 0.2, 0.88));
  float facing = max(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)), 0.0);
  float rim = pow(1.0 - facing, 2.4) * uRimIntensity;
  float hemispheric = 0.26 + 0.27 * max(normal.y, 0.0);
  vIllumination = hemispheric + max(dot(normalize(normal), lightDir), 0.0) * 0.58 * uFocalIntensity + rim * 0.3;
}`;

const FS = /* glsl */ `
uniform float uMorph;
uniform float uScreenScatter;
uniform vec3 uColor;
uniform vec3 uHighlight;
uniform float uTime;
uniform float uOpacity;
uniform float uBrightness;
uniform float uColorVariation;
uniform float uFresnel;
uniform float uLayer;
uniform float uDirectOutput;
uniform float uInternalBoost;
uniform float uDepthFade;
uniform float uDepthContrast;
uniform float uParticleContrast;
uniform float uPathwayBrightness;
uniform float uRefinedPoint;
uniform vec3 uFocusPosition;
uniform float uFocusStrength;
uniform float uFocusIllumination;
uniform float uUnfocusedAttenuation;
uniform float uInspectionDepth;
uniform float uShadowDetail;
varying float vBrightness;
varying float vPhase;
varying float vSeed;
varying float vLayer;
varying vec3 vNormal;
varying vec3 vViewPosition;
varying float vIllumination;
varying vec3 vParticleColor;
varying vec3 vParticlePosition;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(uv, uv);
  float r = sqrt(r2);
  float coverageWidth = max(fwidth(r), 0.012);
  float edgeCoverage = 1.0 - smoothstep(1.0 - coverageWidth, 1.0 + coverageWidth, r);
  float disk = exp(-r2 * 4.2);
  float core = exp(-r2 * 18.0);
  vec3 N = normalize(vec3(uv, sqrt(max(0.0001, 1.0 - r2))));
  vec3 V = normalize(vViewPosition);
  float facing = max(dot(normalize(vNormal), V), 0.0);
  float fresnel = pow(1.0 - facing, 2.2) * uFresnel;
  float legacyPulse = 0.76 + 0.24 * sin(vPhase + uTime * 0.18);
  float pulse = mix(legacyPulse, 0.985 + 0.015 * sin(vPhase + uTime * 0.08), uRefinedPoint);
  float route = mix(1.0, 0.78 + 0.44 * smoothstep(0.52, 0.96, sin(vPhase * 2.1 + vSeed * 8.0) * 0.5 + 0.5), clamp(uPathwayBrightness - 1.0, 0.0, 1.0));
  float lum = vBrightness * pulse * uBrightness * route;
  vec3 col = mix(vParticleColor, uHighlight, clamp(vSeed * uColorVariation + fresnel * 0.72 + core * 0.22, 0.0, 0.92));
  float shadowFloor = mix(0.62, 0.38, clamp(uShadowDetail, 0.0, 1.0));
  float shadowMask = 1.0 - smoothstep(0.28, 0.94, vIllumination);
  col *= lum * (0.20 + disk * 0.88) * max(vIllumination, shadowFloor) * (1.0 + shadowMask * uShadowDetail * 0.3);
  col += uHighlight * core * lum * 0.52;
  float focusDot = dot(normalize(vParticlePosition), normalize(uFocusPosition));
  float focusMask = smoothstep(0.62, 0.96, focusDot);
  float focusGain = mix(1.0 - uFocusStrength * (1.0 - uUnfocusedAttenuation), 1.0, focusMask);
  float innerMask = 1.0 - smoothstep(0.48, 0.84, vLayer);
  float inspectionGain = 1.0 + innerMask * uInspectionDepth * 0.34;
  col *= focusGain * inspectionGain * (1.0 + focusMask * uFocusStrength * uFocusIllumination * 0.28);
  col += uHighlight * focusMask * uFocusStrength * uFocusIllumination * (0.34 + core * 0.18);
  col = max(vec3(0.0), (col - vec3(0.34)) * uParticleContrast + vec3(0.34));
  float depth = mix(0.54, 1.0, clamp((vLayer + 0.25) / 1.6, 0.0, 1.0));
  float depthAttenuation = mix(1.0, mix(0.68, 1.0, depth), uDepthFade);
  depthAttenuation = mix(depthAttenuation, pow(depthAttenuation, 1.0 + uDepthContrast), uDepthContrast);
  float internalBoost = mix(1.0, uInternalBoost, 1.0 - smoothstep(0.28, 0.8, vLayer));
  col *= internalBoost * depthAttenuation;
  float alpha = uOpacity * edgeCoverage * disk * (0.28 + lum * 0.7) * depth * depthAttenuation * focusGain * (1.0 + innerMask * uInspectionDepth * 0.12);
  gl_FragColor = vec4(col, alpha * (1.0 - uScreenScatter * smoothstep(.72, 1.0, uMorph)));
  if (uDirectOutput > 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;

type FormationConfig = {
  radius: number;
  maxLayers: number;
  latWarp: number;
  twist: number;
  bulge: number;
  bands: number;
  clusterPower: number;
  densityMode: number;
};

const FORMATIONS: Record<ParticleFormation, FormationConfig> = {
  'Photonic Sphere': { radius: 1, maxLayers: 1, latWarp: 0.04, twist: 0.14, bulge: 0.018, bands: 7, clusterPower: 0.26, densityMode: 0 },
  'Neural Intelligence': { radius: 0.94, maxLayers: 3, latWarp: 0.2, twist: 0.52, bulge: 0.06, bands: 11, clusterPower: 1.05, densityMode: 1 },
  'Computational Continuum': { radius: 0.98, maxLayers: 2, latWarp: 0.12, twist: 1.1, bulge: 0.1, bands: 9, clusterPower: 0.58, densityMode: 2 },
};

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

let referenceMap: Uint8ClampedArray | null = null;
function sampleReferenceMap(phi: number, latitude: number) {
  if (!referenceMap) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 256;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return 0.55;
    const glow = context.createRadialGradient(256, 128, 6, 256, 128, 250);
    glow.addColorStop(0, '#dcefff'); glow.addColorStop(0.14, '#5e95c3'); glow.addColorStop(0.43, '#172e48'); glow.addColorStop(1, '#03070c');
    context.fillStyle = glow; context.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 22; i++) {
      context.beginPath(); context.ellipse(256 + Math.sin(i * 1.77) * 18, 22 + i * 10.2, 52 + (i % 5) * 24, 3 + i % 3, (i % 2 ? -1 : 1) * 0.08, 0, Math.PI * 2);
      context.strokeStyle = `rgba(180,220,255,${0.08 + (i % 4) * 0.04})`; context.lineWidth = 1 + (i % 3) * 0.45; context.stroke();
    }
    for (let i = 0; i < 260; i++) {
      const x = ((i * 127.1) % 1) * 512, y = ((i * 311.7) % 1) * 256;
      context.beginPath(); context.arc(x, y, 0.7 + (i % 5) * 0.38, 0, Math.PI * 2);
      context.fillStyle = `rgba(218,239,255,${0.12 + (i % 6) * 0.07})`; context.fill();
    }
    referenceMap = context.getImageData(0, 0, 512, 256).data;
  }
  const x = Math.floor((((phi / (Math.PI * 2) + 1) % 1) * 511));
  const y = THREE.MathUtils.clamp(Math.floor((0.5 - latitude / Math.PI) * 255), 0, 255);
  const at = (y * 512 + x) * 4;
  return (referenceMap[at] * 0.2126 + referenceMap[at + 1] * 0.7152 + referenceMap[at + 2] * 0.0722) / 255;
}

function fibonacci(index: number, count: number) {
  const y = 1 - (index / Math.max(1, count - 1)) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = Math.PI * (3 - Math.sqrt(5)) * index;
  return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
}

function makeSurface(count: number, formation: ParticleFormation, density: number, seed: number, imageMapEnabled: boolean, orbitalTreatment: ParticleOptions['orbitalTreatment'], scatteredShell = false) {
  const rand = seeded(seed);
  const cfg = FORMATIONS[formation];
  const precisionGeometry = orbitalTreatment === 'pure' && formation === 'Photonic Sphere';
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const brightness = new Float32Array(count);
  const phases = new Float32Array(count);
  const seeds = new Float32Array(count);
  const layers = new Float32Array(count);
  const legacyPathways = orbitalTreatment === 'legacy';
  const pathwayCount = formation === 'Photonic Sphere' ? 20 : formation === 'Neural Intelligence' ? 16 : 12;
  for (let i = 0; i < count; i++) {
    // Seeded positional dither breaks the visible Fibonacci spiral at presentation scale
    // while preserving its even coverage and deterministic reset behavior.
    const jitter = legacyPathways ? 0.014 : precisionGeometry ? 0 : 0.02;
    const n = fibonacci(i, count).add(new THREE.Vector3((rand() - 0.5) * jitter, (rand() - 0.5) * jitter, (rand() - 0.5) * jitter)).normalize();
    if (scatteredShell) {
      const tangent = new THREE.Vector3(-n.z, 0, n.x);
      if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
      tangent.normalize();
      const bitangent = new THREE.Vector3().crossVectors(n, tangent);
      const angle = rand() * Math.PI * 2;
      const offset = Math.sqrt(rand() * 4 * Math.PI / count) * 0.79;
      n.addScaledVector(tangent, offset * Math.cos(angle))
        .addScaledVector(bitangent, offset * Math.sin(angle)).normalize();
    }
    const pathway = legacyPathways && i % 5 === 0;
    if (pathway) {
      const route = i % pathwayCount;
      const routeIndex = Math.floor(i / pathwayCount);
      const routeSteps = Math.ceil(count / pathwayCount);
      const t = routeIndex / routeSteps * Math.PI * 2;
      const frequency = formation === 'Photonic Sphere' ? 1.18 + route % 3 * 0.12 : formation === 'Neural Intelligence' ? 0.72 + route % 2 * 0.35 : 1.45 + route % 3 * 0.18;
      const amplitude = formation === 'Neural Intelligence' ? 0.62 : formation === 'Computational Continuum' ? 0.68 : 0.48;
      const lat = Math.sin(t * frequency + route * 2.399) * amplitude + Math.sin(t * 2.0 + route) * 0.045;
      const phi = t * (formation === 'Computational Continuum' ? 1.32 : 1.0) + route * 2.399;
      n.set(Math.cos(lat) * Math.cos(phi), Math.sin(lat), Math.cos(lat) * Math.sin(phi)).normalize();
    }
    const phi = Math.atan2(n.z, n.x);
    const lat = Math.asin(n.y);
    const legacyWave = Math.sin(phi * cfg.bands + lat * 5.0) * 0.035 + Math.cos(phi * 3.0 - lat * 8.0) * cfg.bulge;
    const precisionWave = Math.sin(phi * 1.15 + lat * 0.8) * 0.002 + Math.cos(phi * 0.72 - lat * 1.1) * 0.0015;
    const wave = legacyPathways ? legacyWave : precisionGeometry ? 0 : Math.sin(phi * 2.0 + lat * 2.4) * 0.008 + Math.cos(phi * 3.0 - lat * 1.8) * cfg.bulge * 0.16;
    const pole = Math.pow(Math.abs(n.y), cfg.clusterPower + 0.4);
    const band = legacyPathways
      ? Math.pow(0.5 + 0.5 * Math.sin(phi * cfg.bands + lat * 3), cfg.densityMode === 0 ? 2.5 : 1.25)
      : precisionGeometry ? 1 : 0.76 + 0.24 * (0.5 + 0.5 * Math.sin(phi * 1.8 - lat * 2.2 + 0.4));
    const cluster = legacyPathways ? (rand() < density * 0.38 ? 1 : 0.68) : 0.78 + 0.22 * THREE.MathUtils.smoothstep(0.5 + 0.5 * Math.cos(phi * 2.1 - lat * 3.2 + 0.8), 0.28, 0.96);
    const continuumFlow = formation === 'Computational Continuum' ? Math.sin(phi * 3.0 - lat * 5.6) * 0.074 + Math.cos(phi * 5.0 + lat * 2.5) * 0.026 : 0;
    const neuralOpening = formation === 'Neural Intelligence' ? Math.pow(Math.max(0, Math.cos(phi * 2.0 + lat * 2.7)), 10) * 0.12 : 0;
    const r = cfg.radius + wave + continuumFlow - neuralOpening;
    const twist = cfg.twist * n.y + (formation === 'Computational Continuum' ? 0.16 * Math.sin(lat * 3.0) : 0);
    const c = Math.cos(twist), s = Math.sin(twist);
    const x = n.x * c - n.z * s;
    const z = n.x * s + n.z * c;
    const k = i * 3;
    positions[k] = x * r;
    positions[k + 1] = n.y * r;
    positions[k + 2] = z * r;
    normals[k] = x; normals[k + 1] = n.y; normals[k + 2] = z;
    const sizeNoise = rand();
    sizes[i] = (legacyPathways ? 0.72 + Math.pow(sizeNoise, 1.9) * 1.15 : 0.78 + Math.pow(sizeNoise, 2.35) * 0.92) * (pathway ? 1.1 : 1);
    const lobe = 0.5 + 0.5 * Math.cos(phi * 2.1 - lat * 3.2 + 0.8);
    const dimSide = 0.28 + 0.72 * Math.pow(THREE.MathUtils.clamp(0.5 + 0.5 * (n.x * -0.42 + n.y * 0.22 + n.z * 0.88), 0, 1), 1.4);
    const mappedLight = imageMapEnabled && legacyPathways ? 0.38 + sampleReferenceMap(phi, lat) * 1.12 : 0.78;
    const neuralCluster = formation === 'Neural Intelligence' ? 0.72 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(phi * 5.0 + lat * 7.0), 2) : 1;
    brightness[i] = THREE.MathUtils.clamp((0.22 + band * 0.48 + pole * 0.15 + lobe * 0.24) * dimSide * cluster * mappedLight * neuralCluster * (pathway ? 1.65 : 1), 0.08, 1.6);
    phases[i] = rand() * Math.PI * 2;
    seeds[i] = rand();
    layers[i] = 0.85 + rand() * 0.3;
  }
  return { positions, normals, sizes, brightness, phases, seeds, layers };
}

function makeInternal(count: number, formation: ParticleFormation, depth: number, clusterDensity: number, seed: number, volumetric = false) {
  const rand = seeded(seed);
  const cfg = FORMATIONS[formation];
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const brightness = new Float32Array(count);
  const phases = new Float32Array(count);
  const seeds = new Float32Array(count);
  const layers = new Float32Array(count);
  const centerCount = formation === 'Neural Intelligence' ? 9 : 6;
  const centers = Array.from({ length: centerCount }, (_, i) => fibonacci(i, centerCount).multiplyScalar(0.3 + rand() * 0.16));
  const axes = centers.map((center, i) => new THREE.Vector3().crossVectors(center.clone().normalize(), new THREE.Vector3(i % 2 ? 1 : 0.2, 1, i % 3 ? 0.35 : 1)).normalize());
  for (let i = 0; i < count; i++) {
    const clusterIndex = i % centers.length;
    const center = centers[clusterIndex];
    const n = fibonacci(i, count);
    const concentrated = rand() < clusterDensity * 0.56;
    const spread = concentrated ? 0.09 + rand() * 0.13 : 0.18 + rand() * 0.17;
    const angle = (i / count) * Math.PI * 38 + clusterIndex * 0.78 + rand() * 0.3;
    const axis = axes[clusterIndex];
    const side = new THREE.Vector3().crossVectors(axis, center.clone().normalize()).normalize();
    const neuralPath = formation === 'Neural Intelligence';
    const p = neuralPath
      ? center.clone().addScaledVector(axis, Math.cos(angle) * spread * 1.4).addScaledVector(side, Math.sin(angle) * spread * 0.72).addScaledVector(center.clone().normalize(), Math.sin(angle * 0.18) * 0.07)
      : center.clone().add(n.multiplyScalar(spread));
    if (volumetric) {
      const y = rand() * 2 - 1;
      const angle = rand() * Math.PI * 2;
      const planar = Math.sqrt(1 - y * y);
      p.set(planar * Math.cos(angle), y, planar * Math.sin(angle));
      const lobe = 0.5 + 0.5 * Math.sin(p.x * 3.8 + p.y * 4.1 - p.z * 2.5);
      p.multiplyScalar((0.76 + 0.16 * lobe) * Math.cbrt(rand()));
    }
    const maxR = 0.72 - depth * 0.25;
    if (!volumetric && p.length() > maxR) p.setLength(maxR);
    const k = i * 3;
    positions[k] = p.x; positions[k + 1] = p.y; positions[k + 2] = p.z;
    const normal = p.clone().normalize();
    normals[k] = normal.x; normals[k + 1] = normal.y; normals[k + 2] = normal.z;
    sizes[i] = 0.68 + Math.pow(rand(), 1.5) * 1.2;
    brightness[i] = (0.26 + rand() * 0.48) * (concentrated ? 1.25 : 0.72) * (formation === 'Neural Intelligence' ? 1.2 : 1);
    if (volumetric) {
      const flow = 0.5 + 0.5 * Math.sin(p.x * 7 + p.y * 4 - p.z * 5);
      brightness[i] *= (0.45 + flow * flow * 1.35) * (1 - 0.68 * p.length());
    }
    phases[i] = rand() * Math.PI * 2;
    seeds[i] = rand();
    layers[i] = volumetric ? 0.28 + p.length() * 0.56 : 0.28 + rand() * 0.5;
  }
  return { positions, normals, sizes, brightness, phases, seeds, layers };
}

function makeEnvironment(count: number, seed: number) {
  const rand = seeded(seed);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const brightness = new Float32Array(count);
  const phases = new Float32Array(count);
  const seeds = new Float32Array(count);
  const layers = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const n = fibonacci(i, count);
    const radius = 1.35 + rand() * 0.9;
    const k = i * 3;
    positions[k] = n.x * radius; positions[k + 1] = n.y * radius; positions[k + 2] = n.z * radius;
    normals[k] = n.x; normals[k + 1] = n.y; normals[k + 2] = n.z;
    sizes[i] = 0.48 + rand() * 0.42;
    brightness[i] = 0.12 + Math.pow(rand(), 3) * 0.28;
    phases[i] = rand() * Math.PI * 2; seeds[i] = rand(); layers[i] = 0.05;
  }
  return { positions, normals, sizes, brightness, phases, seeds, layers };
}

export function createParticleSystem(
  layer: ParticleLayer,
  count: number,
  options: ParticleOptions,
  palette: { base: string; highlight: string },
  seed: number,
  target?: ArrayLike<number>,
): ParticleSystemHandle {
  const data = layer === 'surface'
    ? makeSurface(count, options.formation, options.surfaceDensity, seed, options.imageMapEnabled, options.orbitalTreatment, options.scatteredShell)
    : layer === 'internal'
      ? makeInternal(count, options.formation, options.internalDepth, options.clusterDensity, seed, options.volumetricInterior)
      : makeEnvironment(count, seed);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  const departure = target
    ? resampleParticleTarget(target, count)
    : data.positions.map((value, index) => value * (index % 3 === 1 ? .51 : .64));
  geometry.setAttribute('aMorphTarget', new THREE.BufferAttribute(departure, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(data.sizes, 1));
  geometry.setAttribute('aBrightness', new THREE.BufferAttribute(data.brightness, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(data.phases, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(data.seeds, 1));
  geometry.setAttribute('aLayer', new THREE.BufferAttribute(data.layers, 1));
  const color = new THREE.Color(palette.base);
  const highlight = new THREE.Color(palette.highlight);
  const particleColors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const mix = THREE.MathUtils.clamp(data.brightness[i] * 0.24 + data.seeds[i] * 0.16, 0.08, 0.62);
    const pointColor = color.clone().lerp(highlight, mix);
    particleColors.set([pointColor.r, pointColor.g, pointColor.b], i * 3);
  }
  geometry.setAttribute('aColor', new THREE.BufferAttribute(particleColors, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMorph: { value: 0 },
      uScreenScatter: { value: 0 },
      uTime: { value: 0 },
      uMotionSpeed: { value: options.motionSpeed },
      uDisplacement: { value: layer === 'surface' ? options.displacementAmplitude : options.displacementAmplitude * 0.62 },
      uPointSize: { value: options.size },
      uPixelRatio: { value: options.pixelRatio },
      uSizeVariation: { value: options.sizeVariation },
      uFocalIntensity: { value: 1 },
      uRimIntensity: { value: 1 },
      uPointer: { value: new THREE.Vector3(99, 99, 99) },
      uPointerStrength: { value: 0 },
      uOpacity: { value: layer === 'environment' ? options.opacity * 0.34 : layer === 'internal' ? options.opacity * 0.72 : options.opacity },
      uBrightness: { value: layer === 'environment' ? options.brightness * 0.48 : layer === 'internal' ? options.brightness * 0.78 : options.brightness },
      uColorVariation: { value: options.colorVariation },
      uFresnel: { value: layer === 'surface' ? options.fresnelStrength : options.fresnelStrength * 0.42 },
      uColor: { value: color },
      uHighlight: { value: highlight },
      uDirectOutput: { value: 1 },
      uInternalBoost: { value: 1 },
      uDepthFade: { value: 0.5 },
      uDepthContrast: { value: 0.5 },
      uParticleContrast: { value: 1 },
      uPathwayBrightness: { value: 1 },
      uRefinedPoint: { value: Number(options.orbitalTreatment !== 'legacy') },
      uFocusPosition: { value: new THREE.Vector3(0, 0, 1) },
      uFocusStrength: { value: 0 },
      uFocusIllumination: { value: 0.3 },
      uUnfocusedAttenuation: { value: 0.64 },
      uInspectionDepth: { value: 0 },
      uShadowDetail: { value: 0.18 },
    },
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, layer, count, dispose() { geometry.dispose(); material.dispose(); } };
}

export function updateParticleSystem(system: ParticleSystemHandle, options: ParticleOptions, time: number) {
  const u = system.points.material.uniforms;
  u.uTime.value = time;
  u.uMotionSpeed.value = options.motionSpeed;
  u.uDisplacement.value = options.displacementAmplitude * (system.layer === 'surface' ? 1 : system.layer === 'internal' ? 0.62 : 0.8);
  u.uPointSize.value = options.size;
  u.uPixelRatio.value = options.pixelRatio;
  u.uRefinedPoint.value = Number(options.orbitalTreatment !== 'legacy');
  u.uSizeVariation.value = options.sizeVariation;
  u.uOpacity.value = options.opacity * (system.layer === 'environment' ? 0.34 : system.layer === 'internal' ? 0.72 : 1);
  u.uBrightness.value = options.brightness * (system.layer === 'environment' ? 0.48 : system.layer === 'internal' ? 0.78 : 1);
  u.uColorVariation.value = options.colorVariation;
  u.uFresnel.value = options.fresnelStrength * (system.layer === 'surface' ? 1 : 0.42);
}
