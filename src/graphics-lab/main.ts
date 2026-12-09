import * as THREE from 'three';
import GUI from 'lil-gui';

type Preset = 'Computational Lattice' | 'Layered Intelligence Core' | 'Filament Structure';
type LabParams = {
  preset: Preset; density: number; layers: number; separation: number; coreSize: number;
  resolution: number; lineThickness: number; curvature: number; openness: number;
  structureScale: number; cameraDistance: number; fieldOfView: number; sphereSize: number;
  materialColor: string; roughness: number; metalness: number;
  keyX: number; keyY: number; keyZ: number; keyIntensity: number; keyColor: string;
  fillX: number; fillY: number; fillZ: number; fillIntensity: number; fillColor: string;
  rimX: number; rimY: number; rimZ: number; rimIntensity: number; rimColor: string;
  exposure: number; pixelRatio: number;
  showOuter: boolean; showMiddle: boolean; showCore: boolean;
};

const DEFAULTS: LabParams = {
  preset: 'Computational Lattice', density: 5, layers: 3, separation: 0.16, coreSize: 0.24,
  resolution: 48, lineThickness: 0.009, curvature: 0.32, openness: 0.42, structureScale: 1,
  cameraDistance: 5.15, fieldOfView: 38, sphereSize: 1,
  materialColor: '#547b9f', roughness: 0.52, metalness: 0.24,
  keyX: -3.2, keyY: 3.4, keyZ: 4.2, keyIntensity: 440, keyColor: '#b8dcf8',
  fillX: 3.5, fillY: 0.7, fillZ: 2.4, fillIntensity: 75, fillColor: '#4775a3',
  rimX: 0.8, rimY: 2.1, rimZ: -3.1, rimIntensity: 560, rimColor: '#8ec8ff',
  exposure: 0.78, pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  showOuter: true, showMiddle: true, showCore: true,
};

const canvas = document.querySelector<HTMLCanvasElement>('#nucleus-canvas')!;
const fallback = document.querySelector<HTMLDivElement>('#fallback')!;
const status = document.querySelector<HTMLOutputElement>('#render-status')!;
const contextMessage = document.querySelector<HTMLElement>('#context-message')!;
const params = { ...DEFAULTS };
const scene = new THREE.Scene();
scene.background = new THREE.Color('#05080d');

let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch {
  canvas.hidden = true;
  fallback.hidden = false;
  status.textContent = 'WEBGL UNAVAILABLE';
  throw new Error('WebGL renderer could not be initialized');
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = params.exposure;
renderer.setPixelRatio(params.pixelRatio);

const camera = new THREE.PerspectiveCamera(params.fieldOfView, 1, 0.1, 100);
camera.position.set(0, 0, params.cameraDistance);
camera.lookAt(0, 0, 0);

const key = new THREE.PointLight(params.keyColor, params.keyIntensity, 0, 2);
const fill = new THREE.PointLight(params.fillColor, params.fillIntensity, 0, 2);
const rim = new THREE.PointLight(params.rimColor, params.rimIntensity, 0, 2);
key.position.set(params.keyX, params.keyY, params.keyZ);
fill.position.set(params.fillX, params.fillY, params.fillZ);
rim.position.set(params.rimX, params.rimY, params.rimZ);
scene.add(key, fill, rim);

const structure = new THREE.Group();
scene.add(structure);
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
let rebuildQueued = false;
let renderStartSum = 0;
let timingSamples = 0;
let intervalAverageMs = 0;
let intervalSamples = 0;
let reportedFrameIntervalMs = 0;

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
    renderStartSum = 0;
    timingSamples = 0;
    switch (params.preset) {
      case 'Computational Lattice': buildLattice(); break;
      case 'Layered Intelligence Core': buildLayeredCore(); break;
      case 'Filament Structure': buildFilaments(); break;
    }
    structure.scale.setScalar(params.structureScale * params.sphereSize);
    layerGroups[0].visible = params.showOuter;
    layerGroups[1].visible = params.showMiddle;
    layerGroups[2].visible = params.showCore;
  });
}

const gui = new GUI({ title: 'NUCLEUS / RENDER CONTROLS', width: 286 });
gui.close();
const geometryFolder = gui.addFolder('Geometry study');
geometryFolder.add(params, 'preset', ['Computational Lattice', 'Layered Intelligence Core', 'Filament Structure']).name('Preset').onChange(rebuildGeometry);
geometryFolder.add(params, 'density', 1, 10, 1).name('Structural density').onChange(rebuildGeometry);
geometryFolder.add(params, 'layers', 1, 6, 1).name('Geometric layers').onChange(rebuildGeometry);
geometryFolder.add(params, 'separation', 0, 0.42, 0.01).name('Layer separation').onChange(rebuildGeometry);
geometryFolder.add(params, 'coreSize', 0.1, 0.48, 0.01).name('Internal core size').onChange(rebuildGeometry);
geometryFolder.add(params, 'resolution', 16, 128, 1).name('Surface subdivision').onChange(rebuildGeometry);
geometryFolder.add(params, 'lineThickness', 0.002, 0.028, 0.001).name('Structural thickness').onChange(rebuildGeometry);
geometryFolder.add(params, 'curvature', 0, 1, 0.01).name('Curvature').onChange(rebuildGeometry);
geometryFolder.add(params, 'openness', 0, 0.9, 0.01).name('Openness').onChange(rebuildGeometry);
geometryFolder.add(params, 'sphereSize', 0.55, 1.6, 0.01).name('Overall size').onChange(() => structure.scale.setScalar(params.structureScale * params.sphereSize));
geometryFolder.add(params, 'structureScale', 0.5, 1.4, 0.01).name('Structure scale').onChange(() => structure.scale.setScalar(params.structureScale * params.sphereSize));
const visibilityFolder = gui.addFolder('Layer visibility');
visibilityFolder.add(params, 'showOuter').name('Outer structure').onChange((v: boolean) => layerGroups[0].visible = v);
visibilityFolder.add(params, 'showMiddle').name('Middle structure').onChange((v: boolean) => layerGroups[1].visible = v);
visibilityFolder.add(params, 'showCore').name('Internal core').onChange((v: boolean) => layerGroups[2].visible = v);
const cameraFolder = gui.addFolder('Camera');
cameraFolder.add(params, 'cameraDistance', 2.2, 8, 0.01).name('Distance').onChange((v: number) => camera.position.z = v);
cameraFolder.add(params, 'fieldOfView', 18, 75, 1).name('Field of view').onChange((v: number) => { camera.fov = v; camera.updateProjectionMatrix(); });
const materialFolder = gui.addFolder('Core material');
materialFolder.addColor(params, 'materialColor').name('Color').onChange((v: string) => coreMaterial.color.set(v));
materialFolder.add(params, 'roughness', 0, 1, 0.01).name('Roughness').onChange((v: number) => coreMaterial.roughness = v);
materialFolder.add(params, 'metalness', 0, 1, 0.01).name('Metalness').onChange((v: number) => coreMaterial.metalness = v);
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
renderFolder.add(params, 'pixelRatio', 0.5, Math.min(window.devicePixelRatio || 1, 2), 0.05).name('Pixel ratio').onChange((v: number) => { renderer.setPixelRatio(v); resize(); });
gui.add({ reset: () => {
  Object.assign(params, DEFAULTS);
  camera.position.z = params.cameraDistance;
  camera.fov = params.fieldOfView;
  camera.updateProjectionMatrix();
  coreMaterial.color.set(params.materialColor);
  coreMaterial.roughness = params.roughness;
  coreMaterial.metalness = params.metalness;
  key.position.set(params.keyX, params.keyY, params.keyZ); key.intensity = params.keyIntensity; key.color.set(params.keyColor);
  fill.position.set(params.fillX, params.fillY, params.fillZ); fill.intensity = params.fillIntensity; fill.color.set(params.fillColor);
  rim.position.set(params.rimX, params.rimY, params.rimZ); rim.intensity = params.rimIntensity; rim.color.set(params.rimColor);
  renderer.toneMappingExposure = params.exposure;
  renderer.setPixelRatio(params.pixelRatio);
  gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
  rebuildGeometry();
  resize();
} }, 'reset').name('Reset to defaults');

function resize() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
let visible = true;
let contextLost = false;
let disposed = false;
let frameCount = 0;
let lastFpsTime = performance.now();
let lastFrameTime = performance.now();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0 });
observer.observe(canvas);
function frame(now: number) {
  if (disposed) return;
  if (!contextLost && visible && !document.hidden) {
    const rawInterval = Math.max(0, now - lastFrameTime);
    const dt = Math.min(rawInterval / 1000, 0.1);
    if (!reducedMotion.matches) structure.rotation.y += dt * 0.035;
    const start = performance.now();
    renderer.render(scene, camera);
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
  requestAnimationFrame(frame);
}
function onContextLost(event: Event) { event.preventDefault(); contextLost = true; status.textContent = 'WEBGL CONTEXT LOST'; contextMessage.hidden = false; }
function onContextRestored() { contextLost = false; contextMessage.hidden = true; lastFrameTime = performance.now(); status.textContent = 'WEBGL RESTORED'; }
function onVisibilityChange() { lastFrameTime = performance.now(); }
function dispose() {
  if (disposed) return;
  disposed = true;
  observer.disconnect();
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  canvas.removeEventListener('webglcontextlost', onContextLost);
  canvas.removeEventListener('webglcontextrestored', onContextRestored);
  gui.destroy();
  ownedGeometries.forEach((geometry) => geometry.dispose());
  ownedMaterials.forEach((material) => material.dispose());
  layerMaterials.forEach((material) => material.dispose());
  coreMaterial.dispose();
  scene.clear();
  renderer.dispose();
}
window.addEventListener('resize', resize, { passive: true });
document.addEventListener('visibilitychange', onVisibilityChange);
canvas.addEventListener('webglcontextlost', onContextLost, false);
canvas.addEventListener('webglcontextrestored', onContextRestored, false);
window.addEventListener('pagehide', dispose, { once: true });
window.addEventListener('beforeunload', dispose, { once: true });
resize();
requestAnimationFrame(frame);

const statsNode = document.createElement('pre');
statsNode.id = 'renderer-stats';
statsNode.hidden = true;
statsNode.setAttribute('aria-label', 'Renderer diagnostics');
document.body.append(statsNode);
window.setInterval(() => {
  if (disposed) return;
  const drawingBuffer = renderer.getDrawingBufferSize(new THREE.Vector2());
  statsNode.textContent = JSON.stringify({
    preset: params.preset,
    renderer: 'Three.js WebGLRenderer',
    webgl: renderer.getContext().getParameter(renderer.getContext().VERSION),
    info: { ...renderer.info.render, ...renderer.info.memory },
    pixelRatio: renderer.getPixelRatio(),
    drawingBuffer: [drawingBuffer.x, drawingBuffer.y],
    averageCpuSubmitMs: Number((renderStartSum / Math.max(1, timingSamples)).toFixed(3)),
    averageFrameIntervalMs: Number(reportedFrameIntervalMs.toFixed(3)),
  });
}, 1000);
rebuildGeometry();
Object.assign(window, {
  __graphicsLab: {
    setPreset(preset: Preset) {
      params.preset = preset;
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
      rebuildGeometry();
    },
    get stats() {
      return {
        preset: params.preset,
        renderer: 'Three.js WebGLRenderer',
        info: { ...renderer.info.render, ...renderer.info.memory },
        pixelRatio: renderer.getPixelRatio(),
        drawingBuffer: renderer.getDrawingBufferSize(new THREE.Vector2()).toArray(),
        timingSamples,
        averageCpuSubmitMs: Number((renderStartSum / Math.max(1, timingSamples)).toFixed(3)),
        averageFrameIntervalMs: Number(reportedFrameIntervalMs.toFixed(3)),
      };
    },
  },
});
