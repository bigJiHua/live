import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tempRoot } from './test-temp.mjs';
import path from 'node:path';
import { loadEnv } from 'vite';
import { inspectEnvironment, templateIssues, main } from './env-check.mjs';

const basic = () => ({ VITE_PORT: '5173', VITE_API_BASE_URL: 'http://localhost:7788',
  VITE_FILE_BASE_URL: 'http://localhost:7788/api/public', VITE_APP_DEMO: 'false' });

test('base template works and source keys are documented', () => {
  assert.deepEqual(inspectEnvironment(basic()).errors, []);
  assert.deepEqual(templateIssues(), []);
});
test('refuses missing values, invalid ports and duplicated API path', () => {
  assert.match(inspectEnvironment({}).errors.join('\n'), /VITE_API_BASE_URL/);
  assert.match(inspectEnvironment({ ...basic(), VITE_PORT: '70000' }).errors.join('\n'), /VITE_PORT/);
  const result = inspectEnvironment({ ...basic(), VITE_API_BASE_URL: 'http://localhost:7788/api/' });
  assert.match(result.errors.join('\n'), /不能附带/);
});
test('accepts same origin file URLs and rejects URL credentials without printing them', () => {
  assert.deepEqual(inspectEnvironment({ ...basic(), VITE_FILE_BASE_URL: '/api/public' }).errors, []);
  const result = inspectEnvironment({ ...basic(), VITE_API_BASE_URL: 'https://user:private-value@example.com',
    VITE_FILE_BASE_URL: '//another.example/api/public' });
  assert.ok(result.errors.length >= 2);
  assert.ok(!JSON.stringify(result).includes('private-value'));
});
test('production requires CSP and refuses any injected demo password', () => {
  assert.match(inspectEnvironment(basic(), { mode: 'production' }).errors.join('\n'), /VITE_CSP/);
  const env = { ...basic(), VITE_FILE_BASE_URL: '/api/public', VITE_CSP: "default-src 'self'", VITE_LOGIN_PASSWORD: 'private-value' };
  assert.match(inspectEnvironment(env, { mode: 'production' }).errors.join('\n'), /VITE_LOGIN_PASSWORD/);
  assert.deepEqual(inspectEnvironment(env, { mode: 'development' }).errors, []);
});
test('loads actual Vite mode with local overrides and isolates development passwords', () => {
  const root = fs.mkdtempSync(path.join(tempRoot, 'live-web-env-mode-'));
  try {
    fs.writeFileSync(path.join(root, '.env'), 'VITE_PORT=5173\nVITE_API_BASE_URL=http://localhost:7788\nVITE_FILE_BASE_URL=/api/public\n');
    fs.writeFileSync(path.join(root, '.env.development'), 'VITE_LOGIN_PASSWORD=dev-only-value\n');
    fs.writeFileSync(path.join(root, '.env.production'), "VITE_CSP=default-src 'self'\n");
    fs.writeFileSync(path.join(root, '.env.staging'), 'VITE_PORT=5174\n');
    fs.writeFileSync(path.join(root, '.env.staging.local'), 'VITE_PORT=5180\n');
    assert.equal(loadEnv('development', root, '').VITE_LOGIN_PASSWORD, 'dev-only-value');
    const production = loadEnv('production', root, '');
    assert.equal(production.VITE_LOGIN_PASSWORD, undefined);
    assert.deepEqual(inspectEnvironment(production, { mode: 'production' }).errors, []);
    assert.equal(loadEnv('staging', root, '').VITE_PORT, '5180');
  } finally {
    assert.ok(path.resolve(root).startsWith(path.resolve(tempRoot) + path.sep));
    assert.ok(path.basename(root).startsWith('live-web-env-mode-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('CLI refuses unsupported options', () => {
  assert.equal(main(['--unsupported']), 1);
  assert.equal(main(['--mode']), 1);
});
