// WCAG contrast for the SheCodesOKC dark theme tokens in src/styles/theme.css.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(new URL('../src/styles/theme.css', import.meta.url), 'utf8');
const colors = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()]));

const lum = (hex) => {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((value) => (
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  ));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};
const ratio = (nameA, nameB) => {
  const [lighter, darker] = [lum(colors[nameA]), lum(colors[nameB])].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
};

// Pairs the UI actually paints. Minimums are AA: 4.5 for text, 3 for UI boundaries and the focus ring.
const pairs = [
  ['text', 'bg', 4.5], ['text', 'surface', 4.5], ['text', 'surface-2', 4.5],
  ['text', 'error-bg', 4.5], ['text', 'success-bg', 4.5],
  ['text-body', 'bg', 4.5], ['text-body', 'surface', 4.5], ['text-body', 'surface-2', 4.5],
  ['text-muted', 'bg', 4.5], ['text-muted', 'surface', 4.5], ['text-muted', 'surface-2', 4.5],
  ['pink-light', 'bg', 4.5], ['pink-light', 'surface', 4.5], ['pink-light', 'surface-2', 4.5],
  ['pink-hover', 'bg', 4.5], ['pink-hover', 'surface', 4.5], ['pink-hover', 'surface-2', 4.5],
  ['violet-tint', 'bg', 4.5], ['violet-tint', 'surface', 4.5], ['violet-tint', 'surface-2', 4.5],
  ['error', 'bg', 4.5], ['error', 'surface', 4.5], ['error', 'error-bg', 4.5],
  ['success', 'bg', 4.5], ['success', 'surface', 4.5], ['success', 'success-bg', 4.5],
  ['bg', 'pink-light', 4.5], ['bg', 'pink-hover', 4.5], ['bg', 'gold', 4.5],
  ['white', 'violet', 4.5],
  ['line-strong', 'bg', 3], ['line-strong', 'surface', 3], ['line-strong', 'surface-2', 3],
  ['gold', 'bg', 3], ['gold', 'surface', 3], ['gold', 'surface-2', 3],
];

export function checkContrast() {
  const results = [];
  for (const [foreground, background, min] of pairs) {
    if (!colors[foreground] || !colors[background]) {
      results.push({ foreground, background, min, ratio: 0, ok: false, missing: true });
      continue;
    }
    const value = ratio(foreground, background);
    results.push({ foreground, background, min, ratio: value, ok: value >= min, missing: false });
  }
  return { colors, results, whiteOnPink: ratio('white', 'pink') };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { results, whiteOnPink } = checkContrast();
  let bad = 0;
  for (const row of results) {
    const label = `${row.foreground} on ${row.background}: ${row.missing ? 'missing' : row.ratio.toFixed(2)} (min ${row.min})`;
    console.log(`${row.ok ? 'ok  ' : 'FAIL'} ${label}`);
    if (!row.ok) bad += 1;
  }
  console.log(`white on pink #FE2784: ${whiteOnPink.toFixed(2)} (must stay under 4.5; buttons use dark text on pink-light)`);
  process.exit(bad ? 1 : 0);
}
