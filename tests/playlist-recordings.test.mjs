import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { getYouTubeVideoId, isYouTubePlaylistUrl } from '../src/lib/youtube.ts';
import { uniqueRecordings, getRecordingsPage, recordingPageUrl, publicationLabel, RECORDINGS_PER_PAGE } from '../src/lib/recordings.ts';

const root = new URL('../', import.meta.url);
const snapshot = JSON.parse(readFileSync(new URL('src/data/playlist-recordings.json', root), 'utf8'));

test('playlist snapshot includes every verified public entry in source order', () => {
  assert.ok(isYouTubePlaylistUrl(snapshot.playlistUrl));
  assert.ok(snapshot.videos.length >= 83);
  assert.equal(snapshot.videos.length, snapshot.playlistEntryCount);
  assert.deepEqual(snapshot.unavailableEntries, []);
  assert.equal(new Set(snapshot.videos.map((v) => v.id)).size, snapshot.videos.length);
  assert.deepEqual(snapshot.videos.map((v) => v.playlistPosition), snapshot.videos.map((_, i) => i + 1));
});

test('archive orders verified publication dates newest first', () => {
  const timestamps = uniqueRecordings(snapshot.videos).map((v) => Date.parse(v.publishedAt));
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
  const source = readFileSync(new URL('src/components/SpeakersPage.astro', root), 'utf8');
  assert.ok(source.includes('Dates below are video publish dates, not event dates.'));
  assert.ok(source.includes('publicationLabel(recording.publishedAt)'));
  assert.ok(source.includes('href: recording.video'));
  assert.ok(source.includes('alt: `Watch ${recording.title} on YouTube`'));
  assert.ok(source.includes('More talks and resources'));
  assert.ok(source.includes('!playlistIds.has(videoId)'), 'existing matching video cards are not repeated');
});

test('static pagination covers the complete archive once with a bounded page size', () => {
  const first = getRecordingsPage(snapshot.videos);
  assert.equal(RECORDINGS_PER_PAGE, 12);
  assert.equal(first.totalPages, Math.ceil(snapshot.videos.length / 12));
  const all = [];
  for (let page = 1; page <= first.totalPages; page++) {
    const result = getRecordingsPage(snapshot.videos, page);
    assert.ok(result.recordings.length > 0 && result.recordings.length <= 12);
    assert.equal(result.first, (page - 1) * 12 + 1);
    assert.equal(result.last, Math.min(page * 12, first.total));
    all.push(...result.recordings.map((v) => v.id));
  }
  assert.equal(new Set(all).size, snapshot.videos.length);
  assert.deepEqual(all, uniqueRecordings(snapshot.videos).map((v) => v.id));
});

test('deduplication uses video ID, not title; it does not mutate the source snapshot', () => {
  const input = [
    { id: 'same-id', title: 'Same title', playlistPosition: 3, publishedAt: '2024-01-01T00:00:00Z' },
    { id: 'different-id', title: 'Same title', playlistPosition: 2, publishedAt: '2025-01-01T00:00:00Z' },
    { id: 'same-id', title: 'Same title', playlistPosition: 1, publishedAt: '2024-01-01T00:00:00Z' },
    { id: 'unknown-date', title: 'Another talk', playlistPosition: 4, publishedAt: null },
  ];
  const before = JSON.stringify(input);
  const result = uniqueRecordings(input);
  assert.deepEqual(result.map((v) => v.id), ['different-id', 'same-id', 'unknown-date']);
  assert.equal(result[1].playlistPosition, 1);
  assert.equal(JSON.stringify(input), before);
});

test('pagination rejects invalid pages and handles an empty archive', () => {
  for (const page of [0, -1, 1.5, Infinity, NaN, 999]) assert.throws(() => getRecordingsPage(snapshot.videos, page), RangeError);
  assert.deepEqual(getRecordingsPage([]), { recordings: [], total: 0, totalPages: 1, page: 1, first: 0, last: 0 });
  assert.equal(recordingPageUrl(1), '/speakers');
  assert.equal(recordingPageUrl(7), '/speakers/7');
  assert.throws(() => recordingPageUrl(0), RangeError);
});

test('publication labels preserve source date and never invent an unknown date', () => {
  assert.equal(publicationLabel('2025-07-16T23:49:36-07:00'), 'Published July 16, 2025');
  for (const value of [undefined, null, '', 'not a date', '2025']) assert.equal(publicationLabel(value), 'Publication date unavailable');
});

test('pagination links and thumbnail loading work without client-side scripts', () => {
  const pagination = readFileSync(new URL('src/components/ArchivePagination.astro', root), 'utf8');
  assert.ok(pagination.includes('href={`${recordingPageUrl(number)}#recordings`}'));
  assert.ok(pagination.includes('aria-current={number === page'));
  assert.ok(pagination.includes('rel="prev"') && pagination.includes('rel="next"'));
  assert.ok(!pagination.includes('<script'));
  const image = readFileSync(new URL('src/components/RecordingThumbnail.astro', root), 'utf8');
  assert.ok(image.includes('loading="lazy"') && image.includes('decoding="async"'));
  assert.ok(image.includes('recording-fallback') && image.includes('onerror="this.hidden = true"'));
});
