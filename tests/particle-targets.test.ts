import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { imageParticleTarget, resampleParticleTarget } from '../src/spatial-overview/particle-targets.ts';

test('geometry sampling retains target count and stable ordering', () => {
  const points = [1, 2, 3, 4, 5, 6];
  assert.deepEqual([...resampleParticleTarget(points, 4)], [1, 2, 3, 1, 2, 3, 4, 5, 6, 4, 5, 6]);
  assert.throws(() => resampleParticleTarget([], 4));
});

test('image target ignores transparent pixels and preserves the image aspect ratio', () => {
  const image = {width: 2, height: 1, data: new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 255])} as ImageData;
  assert.deepEqual([...imageParticleTarget(image, 2)], [.5, 0, 0, .5, 0, 0]);
});
