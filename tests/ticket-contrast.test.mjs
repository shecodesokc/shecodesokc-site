import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const theme = readFileSync(new URL('../src/styles/theme.css', import.meta.url), 'utf8');
const rgb = (hex) => hex.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16));
const luminance = (color) => color.map((channel) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a, b) => {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
};

test('ticket text stays opaque and primary buttons use dark text on pink-light', () => {
  const token = theme.match(/--pink-deep:\s*(#[a-f\d]{6})/i)?.[1];
  assert.equal(token?.toLowerCase(), '#c20f66');
  assert.match(theme, /--pink-light:\s*#FF6CAC/i);
  assert.match(theme, /\.btn-primary[^{]*\{[^}]*color:\s*var\(--bg\)/);
  assert.doesNotMatch(theme, /background:\s*var\(--pink\)[^;]*;[^}]*color:\s*(#fff|#ffffff|var\(--white\))/i);
  for (const selector of ['kicker', 'meta']) {
    const rule = css.match(new RegExp(`\\.ticket \\.${selector}\\s*\\{([^}]+)\\}`))?.[1];
    assert.ok(rule, selector);
    assert.doesNotMatch(rule, /opacity:/, `${selector} text must stay fully opaque`);
  }
});

test('homepage centers women building technology with an inclusive event welcome', () => {
  const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(page, /Women building tech\./);
  assert.match(page, /hero-accent[^>]*>Together\./);
  assert.match(page, /women developers, data engineers, and technologists/);
  assert.match(page, /Women, non-binary people, and men are welcome at our events/);
  assert.doesNotMatch(page, /Your tech community in OKC/);
});

test('hero text and controls retain AA contrast on the dark background', () => {
  const dark = rgb('#0b0b0f');
  const surface = rgb('#17171c');
  for (const hex of ['#ffffff', '#ff6cac', '#b9b5c1', '#9a96a6', '#8f7ff0']) {
    assert.ok(contrast(rgb(hex), dark) >= 4.5, `${hex} against the page background is ${contrast(rgb(hex), dark).toFixed(2)}:1`);
    assert.ok(contrast(rgb(hex), surface) >= 4.5, `${hex} against a surface is ${contrast(rgb(hex), surface).toFixed(2)}:1`);
  }
  assert.ok(contrast(rgb('#0b0b0f'), rgb('#ff6cac')) >= 4.5, 'dark text on pink-light buttons');
  assert.ok(contrast(rgb('#ffffff'), rgb('#fe2784')) < 4.5, 'white text on brand pink stays unused');
});

test('typography is self-hosted with licensed assets and readable fallbacks', () => {
  const layout = readFileSync(new URL('../src/layouts/Base.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(layout, /fonts\.googleapis\.com|fonts\.gstatic\.com|Bricolage/);
  for (const file of ['chakra-petch-600.woff2', 'chakra-petch-700.woff2', 'ibm-plex-sans-400.woff2']) {
    const bytes = readFileSync(new URL(`../public/fonts/${file}`, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString(), 'wOF2', `${file} is a valid WOFF2 asset`);
  }
  for (const family of ['chakrapetch', 'ibmplexsans']) {
    assert.match(readFileSync(new URL(`../public/fonts/${family}-OFL.txt`, import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE/);
  }
  assert.match(theme, /font-display: swap/);
  assert.match(theme, /chakra-petch-600\.woff2/);
  assert.match(theme, /chakra-petch-700\.woff2/);
  assert.match(theme, /ibm-plex-sans-400\.woff2/);
});


test('connect section invites community participation and networking', () => {
  const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(page, /Get involved in our community\. Connect with fellow developers, data engineers, and technologists, and build your network\./);
  assert.doesNotMatch(page, /Pick whichever feels easiest|Most people start with Meetup/);
});
