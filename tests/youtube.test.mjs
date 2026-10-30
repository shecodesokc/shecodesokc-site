import assert from 'node:assert/strict';
import test from 'node:test';
import { getYouTubeVideoId, getYouTubeThumbnailUrl, isYouTubePlaylistUrl } from '../src/lib/youtube.ts';

const id = '7rx2D33W30w';
for (const url of [
  `https://www.youtube.com/watch?v=${id}`,
  `https://youtube.com/watch?v=${id}&list=PLexample&t=10`,
  `https://m.youtube.com/watch?v=${id}`,
  `https://youtu.be/${id}?si=example`,
  `https://www.youtu.be/${id}/`,
  `https://www.youtube.com/embed/${id}`,
  `https://www.youtube-nocookie.com/embed/${id}`,
  `https://www.youtube.com/shorts/${id}`,
  `https://www.youtube.com/live/${id}`,
]) {
  test(`extracts only the video ID from ${url}`, () => {
    assert.equal(getYouTubeVideoId(url), id);
    assert.equal(getYouTubeThumbnailUrl(url), `https://img.youtube.com/vi/${id}/hqdefault.jpg`);
  });
}

for (const url of [
  undefined, '', 'not a URL', id,
  'https://www.youtube.com/playlist?list=PLdW0ayjzW_LCTxJGdEZ63341aTLDGJAbb',
  `https://notyoutube.com/watch?v=${id}`,
  `https://youtube.com.evil.test/watch?v=${id}`,
  `https://youtube.com@evil.test/watch?v=${id}`,
  `https://user@youtube.com/watch?v=${id}`,
  `https://youtube.com:8443/watch?v=${id}`,
  `ftp://youtube.com/watch?v=${id}`,
  `https://youtube.com/other?v=${id}`,
  `https://youtu.be/${id}/extra`,
  'https://youtube.com/watch?v=too-short',
  `https://youtube.com/watch?v=${id}extra`,
  'https://youtube.com/watch?v=7rx2D33W30%2F',
  `https://youtube.com/watch?v=${id}&v=X152vdEEEXc`,
]) {
  test(`does not invent a thumbnail for ${String(url)}`, () => {
    assert.equal(getYouTubeVideoId(url), undefined);
    assert.equal(getYouTubeThumbnailUrl(url), undefined);
  });
}

test('labels playlist-only links without claiming a specific recording', () => {
  assert.equal(isYouTubePlaylistUrl('https://www.youtube.com/playlist?list=PLdW0ayjzW_LCTxJGdEZ63341aTLDGJAbb'), true);
  assert.equal(isYouTubePlaylistUrl(`https://youtube.com/watch?v=${id}&list=PLexample`), false);
  assert.equal(isYouTubePlaylistUrl('https://evil.test/playlist?list=PLexample'), false);
  assert.equal(isYouTubePlaylistUrl('https://youtube.com/playlist'), false);
  assert.equal(isYouTubePlaylistUrl(undefined), false);
});
