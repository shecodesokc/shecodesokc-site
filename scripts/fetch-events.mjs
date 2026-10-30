// Pulls upcoming events from each Meetup group's public iCal feed and writes src/data/events.json.
// Runs before every build (see package.json). If a feed can't be reached, the last saved
// events for that group are kept, so a Meetup hiccup never breaks the site.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'src/data/events.json');

// Keep in sync with src/config/site.ts (this script can't import .ts directly).
const configSource = await readFile(path.join(root, 'src/config/site.ts'), 'utf8');
const groups = [...configSource.matchAll(/slug:\s*'([^']+)',\s*name:\s*'([^']+)'(,\s*self:\s*true)?/g)].map(
  (m) => ({ slug: m[1], name: m[2], self: Boolean(m[3]) }),
);

const PAST_MONTHS_TO_KEEP = 18;

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function unescape(v = '') {
  return v.replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
}

// Convert "20261120T180000" in an IANA zone to an ISO instant.
function zonedToIso(value, tz) {
  if (/Z$/.test(value)) return new Date(value.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, '$1-$2-$3T$4:$5:$6Z')).toISOString();
  const m = value.match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?/);
  if (!m) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = m;
  const guess = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asIfUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(guess - (asIfUtc - guess)).toISOString();
}

function parseIcs(text, group) {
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
    const url = unescape(props.URL?.value) || (props.DESCRIPTION?.value.match(/https:\/\/www\.meetup\.com\/[^\s\\]+/) || [])[0] || `https://www.meetup.com/${group.slug}/events/`;
    events.push({
      id: unescape(props.UID?.value) || `${group.slug}-${start.value}`,
      group: group.slug,
      groupName: group.name,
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

async function fetchGroup(group) {
  const url = `https://www.meetup.com/${group.slug}/events/ical/`;
  const res = await fetch(url, { headers: { 'User-Agent': 'shecodesokc.org build (events feed)' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('not an iCal response');
  return parseIcs(text, group);
}

let previous = { fetchedAt: null, events: [] };
try {
  previous = JSON.parse(await readFile(outFile, 'utf8'));
} catch {}

const cutoff = Date.now() - PAST_MONTHS_TO_KEEP * 30 * 86400000;
const byGroup = {};
for (const e of previous.events || []) (byGroup[e.group] ||= []).push(e);

let anyFetched = false;
for (const group of groups) {
  try {
    const events = await fetchGroup(group);
    // Meetup's feed carries upcoming events plus recent past ones; merge with what we had so history grows.
    const merged = new Map((byGroup[group.slug] || []).map((e) => [e.id, e]));
    for (const e of events) merged.set(e.id, e);
    byGroup[group.slug] = [...merged.values()];
    anyFetched = true;
    console.log(`✓ ${group.name}: ${events.length} events in feed`);
  } catch (err) {
    console.warn(`! ${group.name}: ${err.message} (keeping ${byGroup[group.slug]?.length || 0} saved events)`);
  }
}

const events = Object.values(byGroup)
  .flat()
  .filter((e) => new Date(e.start).getTime() > cutoff)
  .sort((a, b) => a.start.localeCompare(b.start));

await writeFile(
  outFile,
  JSON.stringify({ fetchedAt: anyFetched ? new Date().toISOString() : previous.fetchedAt, events }, null, 2) + '\n',
);
console.log(`Wrote ${events.length} events to src/data/events.json`);
