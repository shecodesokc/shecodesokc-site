import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

// Exercise the real page script offline without adding a DOM or network library.
const page = readFileSync(new URL('../src/pages/work/index.astro', import.meta.url), 'utf8');
let script = page.match(/<script>([\s\S]+?)<\/script>/)?.[1];
assert.ok(script);
assert.match(script, /\bload\(\);\s*$/);
script = script.replace(/^\s*import .+;\s*$/m, '').replace(/\bload\(\);\s*$/, 'globalThis.qaReady = load();');
const clientSource = readFileSync(new URL('../src/lib/supabase.ts', import.meta.url), 'utf8');
const utilities = clientSource.slice(clientSource.indexOf('export function escapeHtml')).replaceAll('export function', 'function');
const source = stripTypeScriptTypes(utilities + '\n' + script);

async function render(result, status = 200) {
  const root = { innerHTML: 'Loading profiles…' };
  const context = {
    document: { getElementById: (id) => { assert.equal(id, 'profiles'); return root; } },
    fetch: async () => {
      if (result instanceof Error) throw result;
      return { status, ok: status >= 200 && status < 300, json: async () => result };
    },
    URL,
  };
  vm.runInNewContext(source, context);
  await context.qaReady;
  return root.innerHTML;
}

test('unconfigured directory does not invent profiles', async () => {
  assert.match(await render(null, 503), /Profiles aren't switched on yet/);
});

test('directory shows its empty state for no visible profiles', async () => {
  assert.match(await render({ profiles: [] }), /Nobody has added a profile yet/);
});

test('directory handles returned and thrown errors without getting stuck loading', async () => {
  for (const result of [null, new Error('network rejected')]) {
    assert.match(await render(result, result instanceof Error ? 200 : 500), /Couldn't load profiles right now/);
  }
});

test('directory escapes member text and link attributes', async () => {
  const html = await render({ profiles: [{ name: '<img src=x onerror=alert(1)>', headline: '<script>bad()</script>',
    work_style: 'remote', website: 'https://example.test/?a=1&b=2', linkedin: 'javascript:alert(1)', github: null,
    contact_email: null, skills: 'A & B', looking_for: '', location: 'OKC' }] });
  assert.ok(!html.includes('<script>') && !html.includes('<img '));
  assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/example.test\/\?a=1&amp;b=2"/);
  assert.ok(!html.includes('href="javascript:'));
});
