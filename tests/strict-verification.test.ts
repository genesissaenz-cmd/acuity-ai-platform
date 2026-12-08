import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertCompleteBrowser,assertCompleteTap } from '../scripts/strict-test-report.ts';

test('strict TAP reporting accepts complete zero-skip database suites',()=>{
  assert.deepEqual(assertCompleteTap('database checks','# tests 10\n# suites 0\n# pass 10\n# fail 0\n# cancelled 0\n# skipped 0'),
    {tests:10,passed:10,failed:0,cancelled:0,skipped:0});
});

test('strict TAP reporting rejects skipped mandatory database tests',()=>{
  assert.throws(()=>assertCompleteTap('database checks','# tests 10\n# suites 0\n# pass 9\n# fail 0\n# cancelled 0\n# skipped 1'),/failed, were cancelled, or skipped/);
});

test('strict browser reporting rejects a suite with skipped scenarios',()=>{
  assert.throws(()=>assertCompleteBrowser('browser checks','12 passed\n1 skipped',12),/without skips/);
});

test('strict browser reporting rejects an incomplete suite even without reported skips',()=>{
  assert.throws(()=>assertCompleteBrowser('browser checks','1 passed',12),/all 12 mandatory tests/);
});
