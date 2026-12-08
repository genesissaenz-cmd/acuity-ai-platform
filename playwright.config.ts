import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { portNumber } from './server/config.ts';
import { defineConfig } from '@playwright/test';

const port = portNumber(process.env.ACUITY_TEST_PORT,4174);
const baseURL = 'http://127.0.0.1:'+port;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL, channel: process.env.PW_CHANNEL === 'bundled' ? undefined : process.env.PW_CHANNEL || 'chrome', actionTimeout:6000 },
  webServer: {
    command: 'node server/index.ts',
    url:baseURL,
    env: { ACUITY_LIMIT_ACTOR_PER_MINUTE:'2000',ACUITY_LIMIT_TENANT_PER_MINUTE:'4000',ACUITY_LIMIT_PROCESS_PER_MINUTE:'6000',ACUITY_LIMIT_WRITE_ACTOR_PER_MINUTE:'600',ACUITY_LIMIT_WRITE_TENANT_PER_MINUTE:'1200', ACUITY_STORAGE:process.env.ACUITY_BROWSER_POSTGRES_URL?'postgres':'sqlite', DATABASE_URL:process.env.ACUITY_BROWSER_POSTGRES_URL ?? '', ACUITY_REPORTING_DATABASE_URL:process.env.ACUITY_BROWSER_REPORTING_POSTGRES_URL ?? '', ACUITY_DB_CONTEXT_SECRET:process.env.ACUITY_DB_CONTEXT_SECRET ?? 'fixture-only database context signing key for browser tests', ACUITY_USAGE_PSEUDONYM_SECRET:process.env.ACUITY_USAGE_PSEUDONYM_SECRET ?? 'fixture-only usage pseudonym secret for browser tests', ACUITY_CURSOR_SECRET:process.env.ACUITY_CURSOR_SECRET ?? 'fixture-only cursor signing key for browser tests', PORT:String(port), ACUITY_HOST:'127.0.0.1', NODE_ENV: 'test', ACUITY_MODE: 'openai', OPENAI_API_KEY: '', ACUITY_DB: join(mkdtempSync(join(tmpdir(), 'acuity-browser-')), 'browser.sqlite') }
  },
  workers: 1
});
