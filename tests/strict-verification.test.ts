import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { assertBrowserScenarioIdentities,assertCompleteBrowser,assertCompleteTap } from '../scripts/strict-test-report.ts';
import { rejectExternalTestDatabaseConfiguration } from '../scripts/postgres-test-cluster.ts';

test('strict TAP reporting accepts complete zero-skip database suites',()=>{
  assert.deepEqual(assertCompleteTap('database checks','# tests 10\n# suites 0\n# pass 10\n# fail 0\n# cancelled 0\n# skipped 0'),
    {tests:10,passed:10,failed:0,cancelled:0,skipped:0});
});

test('strict TAP reporting rejects skipped mandatory database tests',()=>{
  assert.throws(()=>assertCompleteTap('database checks','# tests 10\n# suites 0\n# pass 9\n# fail 0\n# cancelled 0\n# skipped 1'),/failed, were cancelled, or skipped/);
});

test('strict browser reporting rejects a suite with skipped scenarios',()=>{
  assert.throws(()=>assertCompleteBrowser('browser checks','12 passed\n1 skipped',12),/without failures, flakiness, interruption, or skips/);
});

test('strict browser reporting rejects an incomplete suite even without reported skips',()=>{
  assert.throws(()=>assertCompleteBrowser('browser checks','1 passed',12),/all 12 mandatory tests/);
});

test('strict browser reporting rejects failed, flaky, interrupted, and malformed results',()=>{
  for(const output of ['12 passed\n1 failed','12 passed\n1 flaky','12 passed\n1 interrupted','all tests passed'])
    assert.throws(()=>assertCompleteBrowser('browser checks',output,12),/without failures, flakiness, interruption, or skips/);
});

test('strict browser reporting requires each expected scenario identity',()=>{
  assert.throws(()=>assertBrowserScenarioIdentities('browser checks','desktop scenario passed',['desktop scenario','mobile scenario']),/mobile scenario/);
});

test('strict cluster rejects externally supplied database URLs before provisioning',()=>{
  assert.throws(()=>rejectExternalTestDatabaseConfiguration({ACUITY_LOCAL_POSTGRES_URL:'postgresql://admin:synthetic@127.0.0.1:1/institutional_disposable'}),
    /refuses supplied database URLs/);
});

test('strict setup helpers refuse arbitrary database URLs before connecting or changing roles',()=>{
  const cwd=fileURLToPath(new URL('../',import.meta.url));
  const env={PATH:process.env.PATH??'/usr/bin:/bin',HOME:process.env.HOME??'',
    ACUITY_LOCAL_POSTGRES_URL:'postgresql://admin:synthetic@127.0.0.1:1/institutional_disposable'};
  const runner=spawnSync(process.execPath,['scripts/postgres-verify-strict.ts'],{cwd,env,encoding:'utf8',timeout:5000});
  assert.notEqual(runner.status,0);
  assert.match(runner.stderr,/refuses supplied database URLs/);
  assert.doesNotMatch(runner.stderr,/ECONNREFUSED|connection refused/);
  const setup=spawnSync(process.execPath,['scripts/postgres-test-setup.ts'],{cwd,env,encoding:'utf8',timeout:5000});
  assert.notEqual(setup.status,0);
  assert.match(setup.stderr,/private to the strict harness-owned temporary cluster/);
  assert.doesNotMatch(setup.stderr,/ECONNREFUSED|connection refused/);
});
