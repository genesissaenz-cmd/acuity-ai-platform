/** Resample a distribution while preserving the source particle count and index order. */
export function resampleParticleTarget(points: ArrayLike<number>, count: number): Float32Array {
  const size = Math.floor(points.length / 3);
  if (!size) throw new Error('A particle target needs at least one point.');
  const target = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) {
    const source = Math.floor(index * size / count) * 3;
    target.set([points[source], points[source + 1], points[source + 2]], index * 3);
  }
  return target;
}

/** Convert opaque pixels from an authorized image into a centered particle plane. */
export function imageParticleTarget(image: ImageData, count: number): Float32Array {
  const points: number[] = [];
  const extent = Math.max(image.width, image.height);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] < 128) continue;
      points.push((2 * x + 1 - image.width) / extent, (image.height - 2 * y - 1) / extent, 0);
    }
  }
  return resampleParticleTarget(points, count);
}
