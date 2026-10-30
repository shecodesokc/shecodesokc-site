import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');

test('homepage shows the three newest award entries, not unrelated spotlights', () => {
  assert.match(page, /filter\(\(m\) => m\.data\.type === 'award'\)/);
  assert.match(page, /sort\(\(a, b\) => b\.data\.month\.getTime\(\) - a\.data\.month\.getTime\(\)\)/);
  assert.match(page, /members\.slice\(0, 3\)\.map/);
  assert.match(page, /featuredMembers\.map\(\(member, index\)/);
  assert.doesNotMatch(page, /latestMember|MemberBody/);
});

test('homepage gives each honoree their actual recognition month and year', () => {
  assert.match(page, /month: 'long', year: 'numeric', timeZone: 'UTC'/);
  assert.match(page, /badge=\{memberMonth\(member\.data\.month\)\}/);
  assert.match(page, /sub=\{member\.data\.role \?\? 'Techlahoma Member of the Month'\}/);
  assert.match(page, /id="member-recognitions-title">Members of the month<\/h2>/);
  assert.match(page, /featured=\{index === 0\}/);
  assert.match(page, /featuredMembers\.length > 0/);
});

test('homepage recognition cards form three columns and stack on small screens', () => {
  assert.match(page, /class="people home-members"/);
  assert.match(page, /\.home-members\s*\{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(page, /@media \(max-width: 760px\)\s*\{\s*\.home-members\s*\{\s*grid-template-columns: 1fr/);
});
