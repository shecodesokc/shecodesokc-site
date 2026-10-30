import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { getYouTubeVideoId, isYouTubePlaylistUrl } from '../src/lib/youtube.ts';

const root = new URL('../', import.meta.url);
const snapshot = JSON.parse(readFileSync(new URL('src/data/playlist-recordings.json', root), 'utf8'));

test('playlist snapshot includes at least ten unique recordings in source order', () => {
  assert.ok(isYouTubePlaylistUrl(snapshot.playlistUrl));
  assert.ok(snapshot.videos.length >= 10);
  assert.equal(new Set(snapshot.videos.map((v) => v.id)).size, snapshot.videos.length);
  assert.deepEqual(snapshot.videos.map((v) => v.playlistPosition), snapshot.videos.map((_, i) => i + 1));
});

test('verified recent playlist order is newest publish date first', () => {
  const timestamps = snapshot.videos.map((v) => Date.parse(v.publishedAt));
  assert.ok(timestamps.every(Number.isFinite));
  for (let i = 1; i < timestamps.length; i++) assert.ok(timestamps[i - 1] >= timestamps[i]);
  assert.ok(timestamps.every((t) => t < Date.parse(`${snapshot.verifiedAt}T23:59:59Z`)));
});

for (const recording of snapshot.videos) {
  test(`${recording.id}: verified metadata and original locally stored JPEG`, () => {
    assert.equal(getYouTubeVideoId(recording.video), recording.id);
    assert.ok(recording.title.trim().length > 0);
    assert.equal(recording.channel, 'Techlahoma');
    assert.equal(recording.thumbnail, `/images/talks/${recording.id}.jpg`);
    assert.equal(recording.thumbnailSource, `https://img.youtube.com/vi/${recording.id}/hqdefault.jpg`);
    const image = readFileSync(fileURLToPath(new URL(`public${recording.thumbnail}`, root)));
    assert.deepEqual([...image.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    assert.ok(image.length > 1000, 'must be an actual thumbnail, not an error response');
  });
}

test('recording UI labels publication dates and keeps source attribution', () => {
  const source = readFileSync(new URL('src/pages/speakers.astro', root), 'utf8');
  assert.ok(source.includes('Dates below are video publish dates, not event dates.'));
  assert.ok(source.includes('Published ${published(recording.publishedAt)}'));
  assert.ok(source.includes('href: recording.video'));
  assert.ok(source.includes('alt: `Watch ${recording.title} on YouTube`'));
  assert.ok(source.includes('More talks and resources'));
});
