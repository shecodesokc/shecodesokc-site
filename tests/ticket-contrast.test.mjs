import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
const rgb = (hex) => hex.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16));
const luminance = (color) => color.map((channel) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a, b) => {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
};

test('ticket text meets 4.5:1 contrast on its base and decorative overlay', () => {
  const token = css.match(/--pink-deep:\s*(#[a-f\d]{6})/i)?.[1];
  assert.ok(token, 'deep-pink token is present');
  assert.match(css, /\.ticket\s*\{[^}]*background:\s*var\(--pink-deep\)/);
  const background = rgb(token);
  const opacity = Number(css.match(/\.ticket::after\s*\{[^}]*rgba\(255,\s*255,\s*255,\s*([\d.]+)\)/)?.[1]);
  assert.ok(Number.isFinite(opacity), 'decoration opacity is known');
  const overlay = background.map((value) => 255 * opacity + value * (1 - opacity));
  for (const [name, color] of [['base', background], ['overlay', overlay]]) {
    assert.ok(contrast([255, 255, 255], color) >= 4.5, `${name} contrast is ${contrast([255, 255, 255], color).toFixed(2)}:1`);
  }
  for (const selector of ['kicker', 'meta']) {
    const rule = css.match(new RegExp(`\\.ticket \\.${selector}\\s*\\{([^}]+)\\}`))?.[1];
    assert.ok(rule);
    assert.doesNotMatch(rule, /opacity:/, `${selector} text must stay fully opaque`);
  }
});

test('homepage centers women building technology with an inclusive event welcome', () => {
  const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(page, /<h1><span>Women<\/span> <span>building tech\.<\/span> <span class="hero-accent">Together\.<\/span><\/h1>/);
  assert.match(page, /women developers, data engineers, and technologists/);
  assert.match(page, /Women, non-binary people, and men are welcome at our events/);
  assert.doesNotMatch(page, /Your tech community in OKC/);
});

test('futuristic hero text and controls retain AA text contrast', () => {
  const dark = rgb('#17171c');
  for (const hex of ['#ffffff', '#ff6cac', '#dedbe2', '#b9b5c1', '#d1cdd7']) {
    assert.ok(contrast(rgb(hex), dark) >= 4.5, `${hex} against hero background is ${contrast(rgb(hex), dark).toFixed(2)}:1`);
  }
});

test('typography is self-hosted with licensed assets and readable fallbacks', () => {
  const layout = readFileSync(new URL('../src/layouts/Base.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(layout, /fonts\.googleapis\.com|fonts\.gstatic\.com|Bricolage/);
  for (const file of ['chakra-petch-600.woff2', 'chakra-petch-700.woff2', 'ibm-plex-sans-400.woff2']) {
    const bytes = readFileSync(new URL(`../public/fonts/${file}`, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString(), 'wOF2', `${file} is a valid WOFF2 asset`);
    assert.match(css, new RegExp(file.replaceAll('.', '\\.')));
  }
  for (const family of ['chakrapetch', 'ibmplexsans']) {
    assert.match(readFileSync(new URL(`../public/fonts/${family}-OFL.txt`, import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE/);
  }
  assert.match(css, /font-display: swap/);
});


test('connect section invites community participation and networking', () => {
  const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(page, /Get involved in our community\. Connect with fellow developers, data engineers, and technologists, and build your network\./);
  assert.doesNotMatch(page, /Pick whichever feels easiest|Most people start with Meetup/);
});
