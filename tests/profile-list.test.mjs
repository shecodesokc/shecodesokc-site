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

async function render(result, configured = true) {
  const root = { innerHTML: 'Loading profiles…' };
  const query = { select: () => query, eq: () => query, order: async () => {
    if (result instanceof Error) throw result;
    return result;
  } };
  const context = {
    document: { getElementById: (id) => { assert.equal(id, 'profiles'); return root; } },
    configured, supabase: configured ? { from: () => query } : null, URL,
  };
  vm.runInNewContext(source, context);
  await context.qaReady;
  return root.innerHTML;
}

test('unconfigured directory does not try to fetch profiles', async () => {
  assert.match(await render(null, false), /Profiles aren't switched on yet/);
});

test('directory shows its empty state for no visible profiles', async () => {
  assert.match(await render({ data: [], error: null }), /Nobody has added a profile yet/);
});

test('directory handles returned and thrown errors without getting stuck loading', async () => {
  for (const result of [{ data: null, error: { message: 'offline' } }, new Error('network rejected')]) {
    assert.match(await render(result), /Couldn't load profiles right now/);
  }
});

test('directory escapes member text and link attributes', async () => {
  const html = await render({ data: [{ name: '<img src=x onerror=alert(1)>', headline: '<script>bad()</script>',
    work_style: 'remote', website: 'https://example.test/?a=1&b=2', linkedin: 'javascript:alert(1)', github: null,
    contact_email: null, skills: 'A & B', looking_for: '', location: 'OKC' }], error: null });
  assert.ok(!html.includes('<script>') && !html.includes('<img '));
  assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/example.test\/\?a=1&amp;b=2"/);
  assert.ok(!html.includes('href="javascript:'));
});
