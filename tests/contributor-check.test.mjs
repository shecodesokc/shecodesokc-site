import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runVerification, verificationEnvironment, verificationSteps } from '../scripts/check.mjs';

function fixture(t) {
  // Failure-path fixtures should not print misleading check results in test logs.
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const root = mkdtempSync(join(tmpdir(), 'shecodes-check-'));
  mkdirSync(join(root, 'src/data'), { recursive: true });
  writeFileSync(join(root, 'src/data/events.json'), '[]\n');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('verification overrides enabled public services without mutating caller environment', () => {
  const original = { PATH: '/test/bin', PUBLIC_SUPABASE_URL: 'https://test.invalid', PUBLIC_SUPABASE_ANON_KEY: 'test-public-key', PUBLIC_FORMS_ENABLED: 'true' };
  const env = verificationEnvironment(original);
  assert.equal(env.PUBLIC_SUPABASE_URL, '');
  assert.equal(env.PUBLIC_SUPABASE_ANON_KEY, '');
  assert.equal(env.PUBLIC_FORMS_ENABLED, 'false');
  assert.equal(env.ASTRO_TELEMETRY_DISABLED, '1');
  assert.equal(env.PATH, original.PATH);
  assert.equal(original.PUBLIC_FORMS_ENABLED, 'true');
});

test('verification executes tests and installed Astro directly with disabled services', (t) => {
  const root = fixture(t);
  const calls = [];
  assert.equal(runVerification({ root, environment: { PUBLIC_FORMS_ENABLED: 'true' }, run: (...args) => { calls.push(args); return { status: 0 }; } }), 0);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0][1], ['--test']);
  assert.deepEqual(calls[1][1], [join(root, 'node_modules/astro/bin/astro.mjs'), 'build']);
  for (const [command, , options] of calls) {
    assert.equal(command, process.execPath);
    assert.equal(options.cwd, root);
    assert.equal(options.env.PUBLIC_FORMS_ENABLED, 'false');
  }
  assert.equal(verificationSteps(root).length, 2);
});

test('a failed test stops verification before the build and preserves failure status', (t) => {
  const root = fixture(t);
  let calls = 0;
  assert.equal(runVerification({ root, run: () => { calls++; return { status: 7 }; } }), 7);
  assert.equal(calls, 1);
});

test('a terminated process is reported as failure, not a passing check', (t) => {
  const root = fixture(t);
  assert.equal(runVerification({ root, run: () => ({ status: null, signal: 'SIGTERM' }) }), 1);
});

test('event snapshot mutation fails even when both commands report success', (t) => {
  const root = fixture(t);
  let calls = 0;
  assert.equal(runVerification({ root, run: () => {
    if (++calls === 2) writeFileSync(join(root, 'src/data/events.json'), '[{"changed":true}]\n');
    return { status: 0 };
  } }), 1);
});
