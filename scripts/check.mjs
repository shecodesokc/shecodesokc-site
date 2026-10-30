// Content-only verification: no Meetup refresh or deployment; requires no service credentials.
// Public feature values are overridden below. This is not a secret scrubber or network sandbox.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function verificationEnvironment(base = process.env) {
  return {
    ...base,
    ASTRO_TELEMETRY_DISABLED: '1',
    PUBLIC_SUPABASE_URL: '',
    PUBLIC_SUPABASE_ANON_KEY: '',
    PUBLIC_FORMS_ENABLED: 'false',
  };
}

export function verificationSteps(root) {
  return [
    { label: 'Unit tests', args: ['--test'] },
    // Use the installed binary directly: no npx download and no build pre-hook.
    { label: 'Static build from saved content', args: [resolve(root, 'node_modules/astro/bin/astro.mjs'), 'build'] },
  ];
}

export function runVerification({ root, run = spawnSync, environment = process.env } = {}) {
  const project = root ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const eventsFile = resolve(project, 'src/data/events.json');
  const digest = () => createHash('sha256').update(readFileSync(eventsFile)).digest('hex');
  const before = digest();
  for (const step of verificationSteps(project)) {
    console.log(`\n${step.label}`);
    const result = run(process.execPath, step.args, {
      cwd: project,
      env: verificationEnvironment(environment),
      stdio: 'inherit',
    });
    if (result.error) {
      console.error(result.error.message);
      return 1;
    }
    if (result.status !== 0) return result.status ?? 1;
  }
  if (digest() !== before) {
    console.error('Verification changed src/data/events.json. Review the change; content-only checks must not refresh events.');
    return 1;
  }
  console.log('\nTests and static build passed. Saved event data is unchanged. Live services were not verified.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = runVerification();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
