const videoHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
const embedHosts = new Set(['youtube-nocookie.com', 'www.youtube-nocookie.com']);
const shortHosts = new Set(['youtu.be', 'www.youtu.be']);
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;

function parseYouTubeUrl(value?: string): URL | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return;
    if (videoHosts.has(url.hostname) || embedHosts.has(url.hostname) || shortHosts.has(url.hostname)) return url;
  } catch {
    // Missing, malformed, and non-YouTube links do not have a video thumbnail.
  }
}

/** Only individual videos get a thumbnail. A playlist ID is not a video ID. */
export function getYouTubeVideoId(value?: string): string | undefined {
  const url = parseYouTubeUrl(value);
  if (!url) return;

  let id: string | undefined;
  if (shortHosts.has(url.hostname)) {
    id = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1];
  } else if (videoHosts.has(url.hostname) && /^\/watch\/?$/.test(url.pathname)) {
    if (url.searchParams.getAll('v').length === 1) id = url.searchParams.get('v') ?? undefined;
  } else if (videoHosts.has(url.hostname) || embedHosts.has(url.hostname)) {
    const pattern = embedHosts.has(url.hostname)
      ? /^\/embed\/([A-Za-z0-9_-]{11})\/?$/
      : /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})\/?$/;
    id = pattern.exec(url.pathname)?.[1];
  }
  return id && videoIdPattern.test(id) ? id : undefined;
}

export function getYouTubeThumbnailUrl(value?: string): string | undefined {
  const id = getYouTubeVideoId(value);
  // hqdefault is available more broadly than maxresdefault, including older talks.
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : undefined;
}

export function isYouTubePlaylistUrl(value?: string): boolean {
  const url = parseYouTubeUrl(value);
  return !!url && videoHosts.has(url.hostname) && /^\/playlist\/?$/.test(url.pathname)
    && /^[A-Za-z0-9_-]+$/.test(url.searchParams.get('list') ?? '');
}
