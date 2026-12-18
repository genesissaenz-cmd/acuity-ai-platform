import { useEffect, useRef } from 'react';

type Ribbon = {
  base: number;
  amplitude: number;
  secondaryAmplitude: number;
  frequency: number;
  secondaryFrequency: number;
  phase: number;
  cycle: number;
  secondaryCycle: number;
  liftCycle: number;
  thickness: number;
  color: string;
  edge: string;
  blur: number;
  opacity: number;
};

const ribbons: Ribbon[] = [
  // PS3 XMB-inspired silk: long, low-contrast folds, with a deep shadow face
  // and a restrained cool-silver crest instead of luminous neon bands.
  { base: .435, amplitude: .025, secondaryAmplitude: .006, frequency: .7, secondaryFrequency: 1.38, phase: .1, cycle: 104, secondaryCycle: 77, liftCycle: 144, thickness: .052, color: '#596b7b', edge: 'rgba(159,177,194,.13)', blur: 10, opacity: .48 },
  { base: .421, amplitude: .03, secondaryAmplitude: .008, frequency: .86, secondaryFrequency: 1.62, phase: .52, cycle: 91, secondaryCycle: 68, liftCycle: 128, thickness: .035, color: '#9aa9b8', edge: 'rgba(202,212,222,.18)', blur: 3.2, opacity: .43 },
  { base: .409, amplitude: .034, secondaryAmplitude: .006, frequency: .98, secondaryFrequency: 1.78, phase: 1.08, cycle: 112, secondaryCycle: 83, liftCycle: 156, thickness: .019, color: '#c4ccd5', edge: 'rgba(223,229,235,.16)', blur: 1, opacity: .38 },
];

function pointsForRibbon(width: number, height: number, time: number, ribbon: Ribbon) {
  const points: Array<{ x: number; center: number; half: number }> = [];
  const phase = time * Math.PI * 2;
  const count = Math.max(56, Math.min(120, Math.ceil(width / 12)));
  for (let index = 0; index <= count; index++) {
    const x = -width * .12 + width * 1.24 * index / count;
    const nx = index / count;
    const main = Math.sin(nx * Math.PI * 2 * ribbon.frequency + phase / ribbon.cycle + ribbon.phase);
    const secondary = Math.sin(nx * Math.PI * 2 * ribbon.secondaryFrequency - phase / ribbon.secondaryCycle + ribbon.phase * .61);
    const drift = Math.sin(phase / ribbon.liftCycle + ribbon.phase) * .013;
    // A broad diagonal sweep carries the silk upward across the screen like the XMB wave.
    const diagonal = (nx - .5) * -.115;
    const center = height * (ribbon.base + diagonal + drift + main * ribbon.amplitude + secondary * ribbon.secondaryAmplitude);
    const thicknessModulation = .78 + .16 * Math.sin(nx * Math.PI * 2 * .74 + phase / 59 + ribbon.phase)
      + .06 * Math.sin(nx * Math.PI * 2 * 1.7 - phase / 37);
    points.push({ x, center, half: height * ribbon.thickness * thicknessModulation * .5 });
  }
  return points;
}

function traceEdge(context: CanvasRenderingContext2D, points: ReturnType<typeof pointsForRibbon>, side: -1 | 1, fraction = 1) {
  context.beginPath();
  points.forEach((point, index) => {
    const x = point.x;
    const modulation = Math.sin(index / points.length * Math.PI * 4 + point.center * .002) * point.half * .12;
    const y = point.center + side * point.half * fraction + modulation;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
}

function drawRibbon(context: CanvasRenderingContext2D, width: number, height: number, time: number, ribbon: Ribbon) {
  const points = pointsForRibbon(width, height, time, ribbon);
  const surface = context.createLinearGradient(0, height * (ribbon.base - ribbon.thickness), 0, height * (ribbon.base + ribbon.thickness));
  surface.addColorStop(0, 'rgba(139,155,172,.008)');
  surface.addColorStop(.2, 'rgba(57,72,87,.08)');
  surface.addColorStop(.48, 'rgba(159,173,187,.10)');
  surface.addColorStop(.63, 'rgba(93,108,125,.055)');
  surface.addColorStop(.84, 'rgba(39,53,67,.018)');
  surface.addColorStop(1, 'rgba(25,37,49,.006)');

  context.save();
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = ribbon.opacity;
  context.filter = `blur(${ribbon.blur}px)`;
  context.beginPath();
  points.forEach((point, index) => {
    const y = point.center - point.half;
    if (index === 0) context.moveTo(point.x, y);
    else context.lineTo(point.x, y);
  });
  for (let index = points.length - 1; index >= 0; index--) {
    const point = points[index];
    context.lineTo(point.x, point.center + point.half);
  }
  context.closePath();
  context.fillStyle = surface;
  context.fill();

  context.filter = `blur(${Math.max(.4, ribbon.blur * .22)}px)`;
  context.lineWidth = Math.max(.65, height * .0009);
  context.strokeStyle = ribbon.edge;
  traceEdge(context, points, -1);
  context.stroke();
  context.globalAlpha *= .52;
  traceEdge(context, points, 1);
  context.stroke();

  context.filter = 'none';
  context.globalAlpha *= .38;
  context.lineWidth = Math.max(.5, height * .00055);
  context.strokeStyle = 'rgba(218,225,232,.075)';
  traceEdge(context, points, -1, .43);
  context.stroke();
  context.restore();
}

/** One persistent, decorative canvas for slow environmental light ribbons. */
export function AmbientWaveEnvironment() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true, desynchronized: true });
    if (!canvas || !context) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let frame = 0;
    const startedAt = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      draw(0);
    };

    const draw = (now: number) => {
      if (!width || !height) return;
      context.clearRect(0, 0, width, height);
      const time = reducedMotion.matches ? 0 : (now - startedAt) / 1000;
      // Sparse, low-contrast grain flecks add the distant dusty texture in the reference.
      context.save();
      context.fillStyle = 'rgba(188,201,214,.16)';
      for (let index = 0; index < 74; index++) {
        const x = ((index * 97.37 + 19) % 997) / 997 * width;
        const y = ((index * 53.91 + 37) % 991) / 991 * height;
        const waveDistance = Math.abs(y / height - (.44 - (x / width - .5) * .115));
        if (waveDistance < .15) continue;
        const size = index % 11 === 0 ? 1.05 : .55;
        context.globalAlpha = .12 + .08 * Math.sin(time * .21 + index * 1.7);
        context.fillRect(x, y, size, size);
      }
      context.restore();
      for (const ribbon of ribbons) drawRibbon(context, width, height, time, ribbon);
    };

    const animate = (now: number) => {
      frame = 0;
      draw(now);
      if (!reducedMotion.matches && document.visibilityState === 'visible') frame = requestAnimationFrame(animate);
    };

    const start = () => {
      if (!frame && !reducedMotion.matches && document.visibilityState === 'visible') frame = requestAnimationFrame(animate);
      else draw(performance.now());
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
      } else start();
    };

    resize();
    start();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    reducedMotion.addEventListener('change', start);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
      reducedMotion.removeEventListener('change', start);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-wave-canvas" aria-hidden="true" />;
}
