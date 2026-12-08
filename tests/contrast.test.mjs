import test from 'node:test';
import assert from 'node:assert/strict';
import { checkContrast } from '../scripts/contrast.mjs';

test('theme token pairs meet WCAG AA and white on brand pink does not', () => {
  const { results, whiteOnPink } = checkContrast();
  const failed = results.filter((row) => !row.ok);
  assert.deepEqual(failed, [], failed.map((row) => `${row.foreground} on ${row.background} ${row.ratio.toFixed(2)}`).join('; '));
  assert.ok(whiteOnPink < 4.5, `white on #FE2784 is ${whiteOnPink.toFixed(2)}:1 and must not be used for text`);
});
