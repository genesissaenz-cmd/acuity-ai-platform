import test from 'node:test';
import assert from 'node:assert/strict';
import { fullDomainFixture, limitedDomainFixture, authorizedFixture } from '../src/graphics-lab/domain-fixtures.ts';
import { packAnnotationTargets } from '../src/graphics-lab/domain-contract.ts';

test('development fixture maps canonical domains to 82 framework functions and 30 positions', () => {
  assert.equal(fullDomainFixture.length, 7);
  assert.equal(fullDomainFixture.reduce((sum, domain) => sum + (domain.definedFunctionCount ?? 0), 0), 82);
  assert.equal(fullDomainFixture.reduce((sum, domain) => sum + (domain.allocatedPositions ?? 0), 0), 30);
  assert.deepEqual(fullDomainFixture.map(domain => domain.label), ['Administrative', 'Teacher & Staff', 'Student', 'Operational', 'Marketing', 'Parent', 'Stakeholder']);
  assert.equal(fullDomainFixture.filter(domain => domain.availability === 'configured').length, 3);
  assert.ok(fullDomainFixture.every(domain => domain.description === null && domain.execution === undefined));
});

test('partial access fixture contains only supplied records and exposes no excluded labels/counts', () => {
  const allowed = new Set(['administrative', 'marketing', 'parent']);
  const subset = authorizedFixture([...allowed]);
  assert.deepEqual(subset.map(domain => domain.id), ['administrative', 'marketing', 'parent']);
  const serialized = JSON.stringify(subset);
  for (const domain of fullDomainFixture.filter(item => !allowed.has(item.id))) {
    assert.equal(serialized.includes(domain.label), false);
    assert.equal(serialized.includes(domain.id), false);
    assert.equal(serialized.includes(JSON.stringify(domain)), false);
  }
  assert.equal(limitedDomainFixture.length, 3);
  assert.equal(limitedDomainFixture.reduce((sum, domain) => sum + (domain.definedFunctionCount ?? 0), 0), 32);
});

test('annotation packing is repeatable, bounded and separates labels', () => {
  const input = [
    { id: 'a', x: 120, y: 150, width: 130, height: 36, priority: 1 },
    { id: 'b', x: 122, y: 152, width: 130, height: 36, priority: 10 },
    { id: 'c', x: 1000, y: -50, width: 130, height: 36, priority: 1 },
  ];
  const packed = packAnnotationTargets(input, { width: 900, height: 600, top: 70, bottom: 90 });
  assert.deepEqual(packAnnotationTargets(input, { width: 900, height: 600, top: 70, bottom: 90 }), packed);
  assert.ok(packed.every(item => item.placedX >= 18 && item.placedX + item.width <= 882 && item.placedY >= 70 && item.placedY + item.height <= 510));
  assert.notEqual(packed.find(item => item.id === 'a')?.placedY, packed.find(item => item.id === 'b')?.placedY);
});
