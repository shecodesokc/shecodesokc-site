// Pulls Techlahoma events into src/data/events.json.
// Meetup's per-group iCal feeds currently return calendars with no events, so the
// primary source is the public Pro network: Meetup's gql2 endpoint when it answers,
// plus the server-rendered __NEXT_DATA__ on the network page and each member group's
// events page. iCal remains a fallback.
// techlahoma.org has no events iCal or calendar API. Conferences live in the
// WordPress pages API (the conferences page and the home page). A conference is
// added only when that content includes a calendar date. The same event as a Meetup
// listing (same Meetup URL, or the same title and a start within a few hours) is
// stored once. If the website request fails, Meetup events are still saved.
// A failed or empty fetch keeps the saved file and never fails the build.
// This does not log visitors or send analytics.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'src/data/events.json');

const PRO_URL = 'https://www.meetup.com/pro/techlahoma/';
const DIRECTORY_URL = 'https://www.techlahoma.org/user-groups/';
const ORG_PAGES = 'https://www.techlahoma.org/wp-json/wp/v2/pages';
const ORG_TIME_ZONE = 'America/Chicago';
const GQL_URL = 'https://www.meetup.com/gql2';
const NETWORK = 'techlahoma';
// Oklahoma is small enough that one wide radius covers OKC, Tulsa, and online events.
const NETWORK_FILTER = { latitude: 35.55, longitude: -97.4, radius: 400 };
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PAST_MONTHS_TO_KEEP = 18;
const MAX_GROUPS = 40;
const SAME_EVENT_MS = 4 * 60 * 60 * 1000;
const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};
const DATED_EVENT = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(20\d{2})\b/i;
const CLOCK_RANGE = /\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*[-\u2013\u2014]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\b/i;
const UNDATED = /to be announced|\btba\b|coming soon|early list/i;

const RESERVED = new Set([
  'pro', 'find', 'login', 'register', 'blog', 'about', 'apps', 'cities', 'members',
  'topics', 'lp', 'meetup-pro', 'gql2', 'graphql', 'api', 'start', 'account', 'help',
]);

const CITY_LABELS = {
  'oklahoma city': 'OKC',
  okc: 'OKC',
  tulsa: 'Tulsa',
  norman: 'Norman',
  edmond: 'Edmond',
  stillwater: 'Stillwater',
  'broken arrow': 'Broken Arrow',
  moore: 'Moore',
  lawton: 'Lawton',
};

const GROUPS_QUERY = `
  query getProNetworkGroupsByUrlname($urlname: ID!, $first: Int, $after: String, $lat: Float, $lon: Float, $radius: Float) {
    proNetwork(urlname: $urlname) {
      groupsSearch(input: { first: $first, after: $after, filter: { latitude: $lat, longitude: $lon, radius: $radius, activeGroups: true } }) {
        pageInfo { hasNextPage endCursor }
        edges { node { name link city state } }
      }
    }
  }
`;

const EVENTS_QUERY = `
  query getProNetworkEventsByUrlname($urlname: ID!, $first: Int, $filter: ProNetworkSuggestedEventsFilter!) {
    proNetwork(urlname: $urlname) {
      suggestedEvents(input: { first: $first, filter: $filter }) {
        totalCount
        pageInfo { hasNextPage endCursor }
        edges {
          node {
            id title dateTime endTime eventType isOnline eventUrl description status
            group { name urlname city state timezone }
            venue { name city state address }
          }
        }
      }
    }
  }
`;

export function readSelfGroup(source) {
  const match = String(source).match(/slug:\s*'([^']+)',\s*name:\s*'([^']+)',\s*self:\s*true/);
  if (!match) return { slug: 'shecodesokc', name: 'SheCodesOKC' };
  return { slug: match[1], name: match[2] };
}

export function directorySlugs(html) {
  return uniqueSlugs(String(html).matchAll(/https?:\/\/(?:www\.)?meetup\.com\/([A-Za-z0-9_-]+)/gi));
}

export function eventGroupSlugs(html) {
  return uniqueSlugs(String(html).matchAll(/https?:\/\/(?:www\.)?meetup\.com\/([A-Za-z0-9_-]+)\/events\/\d+/gi), { allowLocale: true });
}

function uniqueSlugs(matches, { allowLocale = false } = {}) {
  const slugs = [];
  const seen = new Set();
  for (const match of matches) {
    const slug = match[1];
    const key = slug.toLowerCase();
    if (RESERVED.has(key) || seen.has(key)) continue;
    if (!allowLocale && /^[a-z]{2}(-[a-z]{2})?$/i.test(slug)) continue;
    seen.add(key);
    slugs.push(slug);
  }
  return slugs;
}

function decodeEntities(value) {
  return value
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function cleanText(value) {
  return decodeEntities(String(value ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cityLabel(city) {
  const raw = cleanText(city);
  if (!raw) return '';
  return CITY_LABELS[raw.toLowerCase()] || raw;
}

export function eventLocation(event, group, venue) {
  const venueName = cleanText(venue?.name).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const online = event?.isOnline === true || event?.eventType === 'ONLINE' || /^online\b/i.test(venueName);
  if (online) return 'Online';
  const city = cityLabel(venue?.city) || cityLabel(group?.city);
  if (city && venueName && !venueName.toLowerCase().includes(city.toLowerCase())) return `${city} - ${venueName}`;
  return venueName || city || '';
}

function toIso(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function groupSlugOf(group, event, selfSlug) {
  const fromUrl = String(event?.eventUrl || event?.url || '').match(/meetup\.com\/([A-Za-z0-9_-]+)\/events/i);
  const raw = group?.urlname || group?.slug || fromUrl?.[1] || '';
  const slug = String(raw).trim().toLowerCase();
  if (!slug) return '';
  if (selfSlug && slug === String(selfSlug).toLowerCase()) return selfSlug;
  return slug;
}

function normalizeEvent(event, group, venue, options) {
  if (!event || event.__typename && event.__typename !== 'Event') return null;
  const status = event.status;
  if (status && status !== 'ACTIVE' && status !== 'PAST') return null;
  const slug = groupSlugOf(group, event, options.selfSlug);
  const start = toIso(event.dateTime || event.start);
  const id = event.id || event.eventUrl?.match(/events\/(\d+)/)?.[1];
  if (!slug || !start || !id) return null;
  const description = cleanText(event.description).slice(0, 600).trim();
  return {
    id: String(id),
    group: slug,
    groupName: cleanText(group?.name) || (slug === options.selfSlug ? options.selfName : slug),
    title: cleanText(event.title) || 'Untitled event',
    start,
    end: toIso(event.endTime || event.end),
    location: eventLocation(event, group, venue),
    description,
    url: event.eventUrl || event.url || `https://www.meetup.com/${slug}/events/${id}/`,
  };
}

function resolveRef(state, value) {
  if (!value || typeof value !== 'object') return null;
  if (value.__ref && state?.[value.__ref]) return state[value.__ref];
  if (value.__typename || value.name || value.urlname) return value;
  return null;
}

export function parseNextData(data, options = {}) {
  const pageProps = data?.props?.pageProps ?? data?.pageProps ?? {};
  const events = [];
  const state = pageProps.__APOLLO_STATE__;
  if (state && typeof state === 'object') {
    for (const value of Object.values(state)) {
      if (!value || value.__typename !== 'Event') continue;
      const normalized = normalizeEvent(value, resolveRef(state, value.group), resolveRef(state, value.venue), options);
      if (normalized) events.push(normalized);
    }
  }
  const inline = pageProps?.SEOData?.events;
  if (Array.isArray(inline)) {
    for (const value of inline) {
      if (!value || value.__typename !== 'Event') continue;
      const normalized = normalizeEvent(value, value.group, value.venue, options);
      if (normalized) events.push(normalized);
    }
  }
  return dedupe(events);
}

export function eventsFromSuggested(data, options = {}) {
  const edges = data?.proNetwork?.suggestedEvents?.edges ?? [];
  const events = [];
  for (const edge of edges) {
    const node = edge?.node;
    if (!node) continue;
    const normalized = normalizeEvent(node, node.group, node.venue, options);
    if (normalized) events.push(normalized);
  }
  return dedupe(events);
}

function dedupe(events) {
  const map = new Map();
  for (const event of events) {
    if (!event?.id) continue;
    const id = String(event.id);
    const current = map.get(id);
    if (!current) {
      map.set(id, event);
      continue;
    }
    // A later copy from a group page should win, without dropping an end time the new copy lacks.
    map.set(id, {
      ...current,
      ...event,
      end: event.end || current.end,
      location: event.location || current.location,
      description: event.description || current.description,
    });
  }
  return [...map.values()];
}

export function applyFetch(previousEvents, incoming, now = Date.now()) {
  if (!incoming?.length) return previousEvents ?? [];
  return mergeEvents(previousEvents ?? [], incoming, now);
}

export function mergeEvents(previousEvents, incoming, now = Date.now()) {
  const cutoff = now - PAST_MONTHS_TO_KEEP * 30 * 86400000;
  const map = new Map();
  for (const event of [...previousEvents, ...incoming]) {
    if (!event?.id || !event.start) continue;
    const time = new Date(event.start).getTime();
    if (Number.isNaN(time) || time <= cutoff) continue;
    map.set(String(event.id), { ...event, id: String(event.id) });
  }
  return [...map.values()].sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function unescape(v = '') {
  return v.replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
}

function zonedToIso(value, tz) {
  if (/Z$/.test(value)) return new Date(value.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, '$1-$2-$3T$4:$5:$6Z')).toISOString();
  const match = value.match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?/);
  if (!match) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = match;
  const guess = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asIfUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(guess - (asIfUtc - guess)).toISOString();
}

export function parseIcs(text, group) {
  const events = [];
  const blocks = unfold(text).split('BEGIN:VEVENT').slice(1);
  for (const block of blocks) {
    const body = block.split('END:VEVENT')[0];
    const props = {};
    for (const line of body.split('\n')) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const [key, ...paramParts] = line.slice(0, idx).split(';');
      const params = Object.fromEntries(paramParts.map((p) => p.split('=')));
      props[key] = { value: line.slice(idx + 1), params };
    }
    const start = props.DTSTART;
    if (!start) continue;
    const tz = start.params.TZID || 'America/Chicago';
    const startIso = zonedToIso(start.value, tz);
    const endIso = props.DTEND ? zonedToIso(props.DTEND.value, props.DTEND.params.TZID || tz) : null;
    const slug = String(group.slug || '').toLowerCase() === String(group.selfSlug || '').toLowerCase() && group.selfSlug
      ? group.selfSlug
      : String(group.slug || '').toLowerCase();
    const url = unescape(props.URL?.value) || (props.DESCRIPTION?.value.match(/https:\/\/www\.meetup\.com\/[^\s\\]+/) || [])[0] || `https://www.meetup.com/${slug}/events/`;
    if (!startIso || !slug) continue;
    events.push({
      id: unescape(props.UID?.value) || `${slug}-${start.value}`,
      group: slug,
      groupName: group.name || slug,
      title: unescape(props.SUMMARY?.value) || 'Untitled event',
      start: startIso,
      end: endIso,
      location: unescape(props.LOCATION?.value),
      description: unescape(props.DESCRIPTION?.value).slice(0, 600),
      url,
    });
  }
  return events;
}

function normTitle(title) {
  return cleanText(title).toLowerCase().replace(/\b20\d{2}\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function chicagoDay(iso) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ORG_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(iso));
}

function htmlDocument(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
}

function visibleText(html) {
  return decodeEntities(htmlDocument(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '));
}

function headingSections(html) {
  const source = htmlDocument(html);
  const marks = [];
  const pattern = /<h2\b[^>]*>[\s\S]*?<\/h2>/gi;
  let match;
  while ((match = pattern.exec(source))) {
    const inner = match[0].replace(/<h2\b[^>]*>/i, '').replace(/<\/h2>$/i, '');
    marks.push({ title: cleanText(inner), tagStart: match.index, bodyStart: pattern.lastIndex });
  }
  return marks.map((mark, index) => ({
    title: mark.title,
    body: source.slice(mark.bodyStart, index + 1 < marks.length ? marks[index + 1].tagStart : source.length),
  }));
}

function paragraphs(html) {
  return [...String(html).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => cleanText(match[1]))
    .filter(Boolean);
}

function clockTo24(hour, minute, ap) {
  let h = Number(hour) % 12;
  if (String(ap).toUpperCase() === 'PM') h += 12;
  return [h, Number(minute || 0)];
}

function compactStamp(year, month, day, hour, minute) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}${pad(month)}${pad(day)}T${pad(hour)}${pad(minute)}00`;
}

function datedParts(text) {
  const match = String(text).match(DATED_EVENT);
  if (!match) return null;
  const around = text.slice(Math.max(0, match.index - 48), match.index + match[0].length + 48);
  if (UNDATED.test(around)) return null;
  const day = Number(match[2]);
  const month = MONTHS[match[1].toLowerCase()];
  const year = Number(match[3]);
  if (!month || day < 1 || day > 31) return null;
  return { year, month, day, index: match.index };
}

function inferCity(place) {
  const lower = place.toLowerCase();
  if (/\bokc\b/.test(lower) || lower.includes('oklahoma city')) return 'Oklahoma City';
  if (lower.includes('tulsa')) return 'Tulsa';
  if (lower.includes('norman')) return 'Norman';
  if (lower.includes('edmond')) return 'Edmond';
  return '';
}

function placeFromText(text) {
  const place = cleanText(text).replace(/^location:\s*/i, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (!place || datedParts(place)) return '';
  const city = inferCity(place);
  return eventLocation({ eventType: 'PHYSICAL' }, { city }, { name: place, city });
}

function urlRank(url) {
  if (/thunderplainsconf\.com|200ok\.us/i.test(url)) return 3;
  if (/ti\.to\//i.test(url)) return 1;
  if (/techlahoma\.org\/(?:$|conferences|user-group|networking|home)/i.test(url)) return 0;
  return 2;
}

function pickOrgUrl(html) {
  const links = [...String(html).matchAll(/href="([^"]+)"/gi)].map((match) => decodeEntities(match[1]));
  const usable = links.filter((href) => /^https?:\/\//i.test(href) && !/youtube\.com|youtu\.be|facebook\.com|instagram\.com|linkedin\.com|twitter\.com|(?:^|\.)x\.com|mailto:/i.test(href));
  return usable.sort((a, b) => urlRank(b) - urlRank(a))[0] || 'https://www.techlahoma.org/conferences/';
}

function orgDescription(body) {
  const text = paragraphs(body).find((paragraph) => !datedParts(paragraph) && !DATED_EVENT.test(paragraph) && !/^(date|time|location)\s*:/i.test(paragraph));
  return (text || '').slice(0, 600).trim();
}

function buildOrgEvent({ title, body, text }) {
  const when = datedParts(text);
  if (!when) return null;
  const cleanTitle = cleanText(title).replace(/\s+/g, ' ').trim();
  if (cleanTitle.length < 3) return null;
  const clock = text.match(CLOCK_RANGE);
  const [startHour, startMinute] = clock ? clockTo24(clock[1], clock[2], clock[3]) : [0, 0];
  const [endHour, endMinute] = clock ? clockTo24(clock[4], clock[5], clock[6]) : [0, 0];
  const start = zonedToIso(compactStamp(when.year, when.month, when.day, startHour, startMinute), ORG_TIME_ZONE);
  const end = clock ? zonedToIso(compactStamp(when.year, when.month, when.day, endHour, endMinute), ORG_TIME_ZONE) : null;
  if (!start) return null;
  const locationLine = text.match(/Location:\s*([^\n|]+)/i);
  const lineEnd = text.indexOf('\n', when.index);
  const dateLine = text.slice(when.index, lineEnd < 0 ? text.length : lineEnd);
  const piped = dateLine.includes('|') ? dateLine.split('|').slice(1).join('|') : '';
  return {
    group: 'techlahoma',
    groupName: 'Techlahoma',
    title: cleanTitle,
    start,
    end,
    location: placeFromText(locationLine?.[1] || piped),
    description: orgDescription(body),
    url: pickOrgUrl(body),
    timed: Boolean(clock),
  };
}

function parseOrgDocument(html) {
  const events = [];
  for (const section of headingSections(html)) {
    const event = buildOrgEvent({ title: section.title, body: section.body, text: visibleText(section.body) });
    if (event) events.push(event);
  }
  return events;
}

function preferShortTitle(a, b) {
  const left = normTitle(a);
  const right = normTitle(b);
  if (left === right) return a.length <= b.length ? a : b;
  if (left.includes(right)) return b;
  if (right.includes(left)) return a;
  return a.length <= b.length ? a : b;
}

function mergeOrgPair(a, b) {
  const timed = a.timed ? a : b.timed ? b : null;
  const start = timed ? timed.start : a.start;
  const end = (timed && timed.end) || a.end || b.end;
  return {
    group: 'techlahoma',
    groupName: 'Techlahoma',
    title: preferShortTitle(a.title, b.title),
    start,
    end,
    location: a.location || b.location,
    description: (a.description || '').length >= (b.description || '').length ? a.description : b.description,
    url: urlRank(a.url) >= urlRank(b.url) ? a.url : b.url,
    timed: Boolean(a.timed || b.timed),
  };
}

function titlesMatch(a, b) {
  const left = normTitle(a);
  const right = normTitle(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function collapseOrg(events) {
  const kept = [];
  for (const event of events) {
    const idx = kept.findIndex((other) => chicagoDay(other.start) === chicagoDay(event.start) && titlesMatch(other.title, event.title));
    if (idx < 0) kept.push(event);
    else kept[idx] = mergeOrgPair(kept[idx], event);
  }
  return kept;
}

function orgEventId(title, iso) {
  const slug = normTitle(title).replace(/\s+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'event';
  return `techlahoma-${slug}-${chicagoDay(iso)}`;
}

export function eventsFromOrgPages(documents) {
  const docs = Array.isArray(documents) ? documents : [documents];
  return collapseOrg(docs.flatMap((doc) => parseOrgDocument(doc))).map((event) => ({
    id: orgEventId(event.title, event.start),
    group: event.group,
    groupName: event.groupName,
    title: event.title,
    start: event.start,
    end: event.end,
    location: event.location,
    description: event.description,
    url: event.url,
  }));
}

function canonicalMeetupUrl(url) {
  try {
    const parsed = new URL(String(url));
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'meetup.com') return '';
    return `${host}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return '';
  }
}

function sameCrossEvent(a, b) {
  if (String(a.id) === String(b.id)) return true;
  const urlA = canonicalMeetupUrl(a.url);
  const urlB = canonicalMeetupUrl(b.url);
  if (urlA && urlA === urlB) return true;
  const titleA = normTitle(a.title);
  const titleB = normTitle(b.title);
  if (!titleA || titleA !== titleB) return false;
  const delta = Math.abs(new Date(a.start).getTime() - new Date(b.start).getTime());
  return Number.isFinite(delta) && delta <= SAME_EVENT_MS;
}

function preferCrossEvent(a, b) {
  const primary = canonicalMeetupUrl(a.url) || !canonicalMeetupUrl(b.url) ? a : b;
  const secondary = primary === a ? b : a;
  return {
    ...secondary,
    ...primary,
    end: primary.end || secondary.end,
    location: primary.location || secondary.location,
    description: primary.description || secondary.description,
  };
}

export function dedupeAcrossSources(events) {
  const kept = [];
  for (const event of events) {
    if (!event?.id || !event.start) continue;
    const idx = kept.findIndex((other) => sameCrossEvent(other, event));
    if (idx < 0) kept.push(event);
    else kept[idx] = preferCrossEvent(kept[idx], event);
  }
  return kept;
}

function extractNextData(html) {
  const match = String(html).match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('no __NEXT_DATA__');
  return JSON.parse(match[1]);
}

async function fetchText(url, accept = 'text/html,application/json;q=0.9,*/*;q=0.8') {
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: accept,
      'Accept-Language': 'en-US,en;q=0.9',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function gql(query, variables, operationName) {
  const res = await fetch(GQL_URL, {
    method: 'POST',
    headers: {
      'User-Agent': BROWSER_UA,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: 'https://www.meetup.com',
      Referer: PRO_URL,
    },
    body: JSON.stringify({ operationName, query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join('; '));
  return body.data;
}

async function fetchGqlGroupSlugs() {
  const slugs = [];
  let after = null;
  for (let page = 0; page < 10; page += 1) {
    const data = await gql(GROUPS_QUERY, {
      urlname: NETWORK,
      first: 20,
      after,
      lat: NETWORK_FILTER.latitude,
      lon: NETWORK_FILTER.longitude,
      radius: NETWORK_FILTER.radius,
    }, 'getProNetworkGroupsByUrlname');
    const search = data?.proNetwork?.groupsSearch;
    for (const edge of search?.edges ?? []) {
      const link = edge?.node?.link || '';
      const match = link.match(/meetup\.com\/([A-Za-z0-9_-]+)/i);
      if (match) slugs.push(match[1]);
    }
    if (!search?.pageInfo?.hasNextPage || !search.pageInfo.endCursor) break;
    after = search.pageInfo.endCursor;
  }
  return slugs;
}

async function fetchGqlEvents(options) {
  const data = await gql(EVENTS_QUERY, {
    urlname: NETWORK,
    first: 100,
    filter: NETWORK_FILTER,
  }, 'getProNetworkEventsByUrlname');
  const connection = data?.proNetwork?.suggestedEvents;
  const events = eventsFromSuggested(data, options);
  if (connection?.pageInfo?.hasNextPage) {
    console.warn(`! network event list stopped at ${events.length}; group pages fill in the rest`);
  }
  return events;
}

async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const current = next;
      next += 1;
      results[current] = await fn(items[current]);
    }
  }
  const workers = Math.max(1, Math.min(limit, items.length || 1));
  await Promise.all(Array.from({ length: items.length ? workers : 0 }, () => worker()));
  return results;
}

async function collectEvents(previousEvents, options) {
  const slugMap = new Map();
  const add = (slug) => {
    const clean = String(slug || '').trim();
    const key = clean.toLowerCase();
    if (!clean || RESERVED.has(key) || /^[a-z]{2}(-[a-z]{2})?$/i.test(clean)) return;
    if (!slugMap.has(key)) slugMap.set(key, clean);
  };
  add(options.selfSlug);
  for (const event of previousEvents ?? []) add(event.group);

  const [proHtml, directoryHtml, gqlSlugs, gqlEvents] = await Promise.all([
    fetchText(PRO_URL).catch((err) => { console.warn(`! Techlahoma Pro page: ${err.message}`); return ''; }),
    fetchText(DIRECTORY_URL).catch((err) => { console.warn(`! Techlahoma group directory: ${err.message}`); return ''; }),
    fetchGqlGroupSlugs().catch((err) => { console.warn(`! network group list: ${err.message}`); return []; }),
    fetchGqlEvents(options).catch((err) => { console.warn(`! network events: ${err.message}`); return []; }),
  ]);

  for (const slug of eventGroupSlugs(proHtml)) add(slug);
  for (const slug of directorySlugs(directoryHtml)) add(slug);
  for (const slug of gqlSlugs) add(slug);

  let slugs = [...slugMap.values()].sort((a, b) => a.localeCompare(b));
  if (slugs.length > MAX_GROUPS) {
    console.warn(`! ${slugs.length} group slugs found; fetching ${MAX_GROUPS}`);
    slugs = slugs.slice(0, MAX_GROUPS);
  }
  console.log(`Looking up ${slugs.length} Techlahoma groups`);

  const pageResults = await mapPool(slugs, 4, async (slug) => {
    const pageUrl = `https://www.meetup.com/${encodeURIComponent(slug)}/events/`;
    try {
      const html = await fetchText(pageUrl);
      const events = parseNextData(extractNextData(html), options);
      console.log(`✓ ${slug}: ${events.length} events`);
      return events;
    } catch (err) {
      console.warn(`! ${slug}: ${err.message} (trying iCal)`);
      try {
        const ics = await fetchText(`https://www.meetup.com/${encodeURIComponent(slug)}/events/ical/`, 'text/calendar,text/plain,*/*');
        if (!ics.includes('BEGIN:VCALENDAR')) throw new Error('not an iCal response');
        const events = parseIcs(ics, { slug, name: slug, selfSlug: options.selfSlug });
        console.log(`✓ ${slug}: ${events.length} events from iCal`);
        return events;
      } catch (icalErr) {
        console.warn(`! ${slug}: iCal ${icalErr.message} (keeping saved events for this group)`);
        return [];
      }
    }
  });

  let proEvents = [];
  if (proHtml) {
    try {
      proEvents = parseNextData(extractNextData(proHtml), options);
    } catch (err) {
      console.warn(`! Techlahoma Pro events: ${err.message}`);
    }
  }

  let orgEvents = [];
  try {
    orgEvents = await fetchOrgEvents();
    console.log(`✓ techlahoma.org: ${orgEvents.length} dated events`);
  } catch (err) {
    console.warn(`! techlahoma.org: ${err.message} (keeping Meetup events)`);
  }

  // Group pages are the fuller Meetup list. A website conference that is the same
  // Meetup event is dropped so the Meetup copy wins.
  return dedupeAcrossSources(dedupe([...gqlEvents, ...proEvents, ...pageResults.flat(), ...orgEvents]));
}

async function fetchOrgEvents() {
  const slugs = ['conferences', 'home'];
  const settled = await Promise.allSettled(slugs.map((slug) => fetchText(`${ORG_PAGES}?slug=${encodeURIComponent(slug)}`, 'application/json')));
  const docs = [];
  settled.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.warn(`! techlahoma.org ${slugs[index]}: ${result.reason?.message || result.reason}`);
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(result.value);
    } catch (err) {
      console.warn(`! techlahoma.org ${slugs[index]}: ${err.message}`);
      return;
    }
    for (const page of Array.isArray(parsed) ? parsed : []) {
      if (page?.content?.rendered) docs.push(String(page.content.rendered));
    }
  });
  if (!docs.length) throw new Error('conference pages unavailable');
  return eventsFromOrgPages(docs);
}

async function main() {
  let previous = { fetchedAt: null, events: [] };
  try {
    const parsed = JSON.parse(await readFile(outFile, 'utf8'));
    previous = { fetchedAt: parsed.fetchedAt ?? null, events: Array.isArray(parsed.events) ? parsed.events : [] };
  } catch {}

  const self = readSelfGroup(await readFile(path.join(root, 'src/config/site.ts'), 'utf8'));
  let incoming = [];
  try {
    incoming = await collectEvents(previous.events, self);
  } catch (err) {
    console.warn(`! event fetch failed: ${err.message} (keeping saved events)`);
    return;
  }
  if (!incoming.length) {
    console.warn('! no events returned (keeping saved events)');
    return;
  }

  const events = applyFetch(previous.events, incoming);
  const fetchedAt = new Date().toISOString();
  await writeFile(outFile, `${JSON.stringify({ fetchedAt, events }, null, 2)}\n`);
  const upcoming = events.filter((event) => new Date(event.end ?? event.start).getTime() >= Date.now());
  const groups = [...new Set(upcoming.map((event) => event.groupName))].sort();
  console.log(`Wrote ${events.length} events (${upcoming.length} upcoming) to src/data/events.json`);
  console.log(`Upcoming groups: ${groups.join(', ') || 'none'}`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((err) => {
    console.warn(`! event fetch failed: ${err.message} (keeping saved events)`);
  });
}
