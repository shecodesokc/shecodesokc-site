export const RECORDINGS_PER_PAGE = 12;

export interface ArchiveRecording {
  id: string;
  playlistPosition: number;
  publishedAt?: string | null;
}

/** Keep one card per video ID; preserve distinct recordings with similar titles. */
export function uniqueRecordings<T extends ArchiveRecording>(input: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const recording of [...input].sort((a, b) => a.playlistPosition - b.playlistPosition)) {
    if (!byId.has(recording.id)) byId.set(recording.id, recording);
  }
  const timestamp = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? Date.parse(value) : -Infinity;
  return [...byId.values()].sort((a, b) => {
    const aTime = timestamp(a.publishedAt);
    const bTime = timestamp(b.publishedAt);
    return aTime === bTime ? a.playlistPosition - b.playlistPosition : aTime > bTime ? -1 : 1;
  });
}

export function getRecordingsPage<T extends ArchiveRecording>(input: readonly T[], page = 1) {
  const recordings = uniqueRecordings(input);
  const totalPages = Math.max(1, Math.ceil(recordings.length / RECORDINGS_PER_PAGE));
  if (!Number.isInteger(page) || page < 1 || page > totalPages) throw new RangeError('Recording page is out of range');
  const offset = (page - 1) * RECORDINGS_PER_PAGE;
  return {
    recordings: recordings.slice(offset, offset + RECORDINGS_PER_PAGE),
    total: recordings.length,
    totalPages,
    page,
    first: recordings.length ? offset + 1 : 0,
    last: Math.min(offset + RECORDINGS_PER_PAGE, recordings.length),
  };
}

export function recordingPageUrl(page: number): string {
  if (!Number.isInteger(page) || page < 1) throw new RangeError('Recording page must be a positive integer');
  return page === 1 ? '/speakers' : `/speakers/${page}`;
}

export function publicationLabel(value?: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) return 'Publication date unavailable';
  // Keep the date stated by YouTube, rather than shifting it across time zones.
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return `Published ${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`;
}
