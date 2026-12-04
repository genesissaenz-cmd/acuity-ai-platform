import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL: 'http://127.0.0.1:4174', channel: process.env.PW_CHANNEL || 'chrome', actionTimeout:6000 },
  webServer: {
    command: 'node server/index.ts',
    url: 'http://127.0.0.1:4174',
    env: { PORT: '4174', NODE_ENV: 'test', ACUITY_MODE: 'openai', OPENAI_API_KEY: '', ACUITY_DB: join(mkdtempSync(join(tmpdir(), 'acuity-browser-')), 'browser.sqlite') }
  },
  workers: 1
});
