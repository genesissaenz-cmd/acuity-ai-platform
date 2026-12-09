import * as THREE from 'three';
import GUI from 'lil-gui';

type LabParams = {
  cameraDistance: number;
  fieldOfView: number;
  sphereSize: number;
  resolution: number;
  materialColor: string;
  roughness: number;
  metalness: number;
  keyX: number;
  keyY: number;
  keyZ: number;
  keyIntensity: number;
  keyColor: string;
  fillX: number;
  fillY: number;
  fillZ: number;
  fillIntensity: number;
  fillColor: string;
  rimX: number;
  rimY: number;
  rimZ: number;
  rimIntensity: number;
  rimColor: string;
  exposure: number;
  pixelRatio: number;
};

const DEFAULTS: LabParams = {
  cameraDistance: 4.2, fieldOfView: 38, sphereSize: 1.12, resolution: 96,
  materialColor: '#496d91', roughness: 0.42, metalness: 0.16,
  keyX: -3.2, keyY: 3.4, keyZ: 4.2, keyIntensity: 950, keyColor: '#a9d4ff',
  fillX: 3.5, fillY: 0.7, fillZ: 2.4, fillIntensity: 130, fillColor: '#4775a3',
  rimX: 0.8, rimY: 2.1, rimZ: -3.1, rimIntensity: 1250, rimColor: '#8ec8ff',
  exposure: 1.0, pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
};

const canvas = document.querySelector<HTMLCanvasElement>('#nucleus-canvas')!;
const fallback = document.querySelector<HTMLDivElement>('#fallback')!;
const status = document.querySelector<HTMLOutputElement>('#render-status')!;
const contextMessage = document.querySelector<HTMLElement>('#context-message')!;
const params: LabParams = { ...DEFAULTS };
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

const material = new THREE.MeshStandardMaterial({
  color: params.materialColor,
  roughness: params.roughness,
  metalness: params.metalness,
});
let geometry = new THREE.SphereGeometry(params.sphereSize, params.resolution, params.resolution);
const sphere = new THREE.Mesh(geometry, material);
scene.add(sphere);

// Physical point lights approximate a simple studio key, fill and rim setup.
const key = new THREE.PointLight(params.keyColor, params.keyIntensity, 0, 2);
const fill = new THREE.PointLight(params.fillColor, params.fillIntensity, 0, 2);
const rim = new THREE.PointLight(params.rimColor, params.rimIntensity, 0, 2);
key.position.set(params.keyX, params.keyY, params.keyZ);
fill.position.set(params.fillX, params.fillY, params.fillZ);
rim.position.set(params.rimX, params.rimY, params.rimZ);
scene.add(key, fill, rim);

const gui = new GUI({ title: 'NUCLEUS / RENDER CONTROLS', width: 286 });
gui.close();
const cameraFolder = gui.addFolder('Camera');
cameraFolder.add(params, 'cameraDistance', 2.2, 8, 0.01).name('Distance').onChange((v: number) => { camera.position.z = v; });
cameraFolder.add(params, 'fieldOfView', 18, 75, 1).name('Field of view').onChange((v: number) => { camera.fov = v; camera.updateProjectionMatrix(); });
const sphereFolder = gui.addFolder('Sphere geometry');
sphereFolder.add(params, 'sphereSize', 0.55, 1.8, 0.01).name('Size').onChange((v: number) => {
  const next = new THREE.SphereGeometry(v, params.resolution, params.resolution);
  sphere.geometry = next;
  geometry.dispose();
  geometry = next;
});
sphereFolder.add(params, 'resolution', 12, 192, 1).name('Segments').onChange((v: number) => {
  const next = new THREE.SphereGeometry(params.sphereSize, v, v);
  sphere.geometry = next;
  geometry.dispose();
  geometry = next;
});
const materialFolder = gui.addFolder('PBR material');
materialFolder.addColor(params, 'materialColor').name('Color').onChange((v: string) => material.color.set(v));
materialFolder.add(params, 'roughness', 0, 1, 0.01).name('Roughness').onChange((v: number) => material.roughness = v);
materialFolder.add(params, 'metalness', 0, 1, 0.01).name('Metalness').onChange((v: number) => material.metalness = v);

function addLightControls(folder: GUI, light: THREE.PointLight, prefix: 'key' | 'fill' | 'rim') {
  folder.add(params, `${prefix}X`, -6, 6, 0.05).name('X').onChange((v: number) => light.position.x = v);
  folder.add(params, `${prefix}Y`, -6, 6, 0.05).name('Y').onChange((v: number) => light.position.y = v);
  folder.add(params, `${prefix}Z`, -6, 6, 0.05).name('Z').onChange((v: number) => light.position.z = v);
  folder.add(params, `${prefix}Intensity`, 0, 2000, 1).name('Intensity').onChange((v: number) => light.intensity = v);
  folder.addColor(params, `${prefix}Color`).name('Color').onChange((v: string) => light.color.set(v));
}
addLightControls(gui.addFolder('Key / cool primary'), key, 'key');
addLightControls(gui.addFolder('Fill / restrained'), fill, 'fill');
addLightControls(gui.addFolder('Rim / contrast'), rim, 'rim');
const renderFolder = gui.addFolder('Renderer');
renderFolder.add(params, 'exposure', 0.35, 2, 0.01).name('Exposure').onChange((v: number) => renderer.toneMappingExposure = v);
renderFolder.add(params, 'pixelRatio', 0.5, Math.min(window.devicePixelRatio || 1, 2), 0.05).name('Pixel ratio').onChange((v: number) => {
  renderer.setPixelRatio(v);
  resize();
});
gui.add({ reset: () => {
  Object.assign(params, DEFAULTS);
  camera.position.z = params.cameraDistance;
  camera.fov = params.fieldOfView;
  camera.updateProjectionMatrix();
  sphere.scale.setScalar(1);
  material.color.set(params.materialColor);
  material.roughness = params.roughness;
  material.metalness = params.metalness;
  const fresh = new THREE.SphereGeometry(params.sphereSize, params.resolution, params.resolution);
  sphere.geometry = fresh;
  geometry.dispose();
  geometry = fresh;
  for (const [light, prefix] of [[key, 'key'], [fill, 'fill'], [rim, 'rim']] as const) {
    light.position.set(params[`${prefix}X`], params[`${prefix}Y`], params[`${prefix}Z`]);
    light.intensity = params[`${prefix}Intensity`];
    light.color.set(params[`${prefix}Color`]);
  }
  renderer.toneMappingExposure = params.exposure;
  renderer.setPixelRatio(params.pixelRatio);
  gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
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
let timingSamples: number[] = [];
let lastFrameTime = performance.now();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0 });
observer.observe(canvas);

function frame(now: number) {
  if (disposed) return;
  if (!contextLost && visible && !document.hidden) {
    const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
    lastFrameTime = now;
    if (!reducedMotion.matches) sphere.rotation.y += dt * 0.045;
    const start = performance.now();
    renderer.render(scene, camera);
    timingSamples.push(performance.now() - start);
    if (timingSamples.length > 120) timingSamples.shift();
    frameCount++;
    if (now - lastFpsTime >= 1000) {
      const fps = Math.round(frameCount * 1000 / (now - lastFpsTime));
      const avg = timingSamples.reduce((sum, value) => sum + value, 0) / Math.max(1, timingSamples.length);
      status.textContent = `WEBGL ACTIVE · ${fps} FPS · ${avg.toFixed(2)} MS CPU SUBMIT`;
      frameCount = 0;
      lastFpsTime = now;
    }
  } else {
    lastFrameTime = now;
  }
  requestAnimationFrame(frame);
}

function onContextLost(event: Event) {
  event.preventDefault();
  contextLost = true;
  status.textContent = 'WEBGL CONTEXT LOST';
  contextMessage.hidden = false;
}
function onContextRestored() {
  contextLost = false;
  contextMessage.hidden = true;
  lastFrameTime = performance.now();
  status.textContent = 'WEBGL RESTORED';
}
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
  geometry.dispose();
  material.dispose();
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

// Keep inspectable renderer statistics available in the DOM for browser QA.
const statsNode = document.createElement('pre');
statsNode.id = 'renderer-stats';
statsNode.hidden = true;
statsNode.setAttribute('aria-label', 'Renderer diagnostics');
document.body.append(statsNode);
window.setInterval(() => {
  if (disposed) return;
  const drawingBuffer = renderer.getDrawingBufferSize(new THREE.Vector2());
  const average = timingSamples.reduce((sum, value) => sum + value, 0) / Math.max(1, timingSamples.length);
  statsNode.textContent = JSON.stringify({
    renderer: 'Three.js WebGLRenderer',
    webgl: renderer.getContext().getParameter(renderer.getContext().VERSION),
    info: { ...renderer.info.render, ...renderer.info.memory },
    pixelRatio: renderer.getPixelRatio(),
    drawingBuffer: [drawingBuffer.x, drawingBuffer.y],
    timingSamples: timingSamples.length,
    averageCpuSubmitMs: Number(average.toFixed(3)),
  });
}, 1000);
