import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applyFetch,
  directorySlugs,
  eventGroupSlugs,
  mergeEvents,
  parseIcs,
  parseNextData,
  readSelfGroup,
} from '../scripts/fetch-events.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/techlahoma-next-data.json', import.meta.url), 'utf8'));
const options = { selfSlug: 'shecodesokc', selfName: 'SheCodesOKC' };

function parsed() {
  return parseNextData(fixture, options);
}

test('next data parser keeps Techlahoma events and flags SheCodesOKC as ours', () => {
  const events = parsed();
  const ids = events.map((event) => event.id).sort();
  assert.deepEqual(ids, ['100', '101', '102', '105']);

  const tulsa = events.find((event) => event.id === '100');
  assert.equal(tulsa.group, 'tulsa-game-developers');
  assert.equal(tulsa.groupName, 'Tulsa Game Developers');
  assert.equal(tulsa.title, 'December hangout');
  assert.equal(tulsa.location, 'Tulsa - Rayzor Hall');
  assert.equal(tulsa.description, 'Join us in Tulsa for the monthly hangout.');
  assert.equal(tulsa.start, '2026-12-11T00:00:00.000Z');
  assert.equal(tulsa.end, '2026-12-11T02:00:00.000Z');
  assert.equal(tulsa.url, 'https://www.meetup.com/tulsa-game-developers/events/100/');

  const online = events.find((event) => event.id === '101');
  assert.equal(online.group, 'okc-lugnuts');
  assert.equal(online.location, 'Online');

  const ours = events.find((event) => event.id === '102');
  assert.equal(ours.group, 'shecodesokc');
  assert.equal(ours.groupName, 'SheCodesOKC');
  assert.equal(ours.location, 'OKC - Cap City Coffee');

  for (const event of events) {
    assert.ok(event.description.length <= 600);
    assert.deepEqual(Object.keys(event).sort(), ['description', 'end', 'group', 'groupName', 'id', 'location', 'start', 'title', 'url']);
  }
});

test('next data parser caps descriptions at 600 characters and drops cancelled events', () => {
  const data = structuredClone(fixture);
  data.props.pageProps.__APOLLO_STATE__['Event:105'].description = `${'word '.repeat(200)}<em>tail</em>`;
  data.props.pageProps.__APOLLO_STATE__['Event:106'] = {
    __typename: 'Event',
    id: '106',
    title: 'Draft night',
    status: 'DRAFT',
    dateTime: '2026-12-20T18:00:00-06:00',
    eventUrl: 'https://www.meetup.com/tulsa-game-developers/events/106/',
    group: { __ref: 'Group:1' },
    venue: { __ref: 'Venue:10' },
  };
  const events = parseNextData(data, options);
  const notes = events.find((event) => event.id === '105');
  assert.ok(notes.description.length <= 600);
  assert.ok(notes.description.length >= 500);
  assert.equal(events.some((event) => event.id === '103' || event.id === '106'), false);
});

test('duplicate event ids from Apollo state and the Pro page collapse to one', () => {
  const events = parsed().filter((event) => event.id === '100');
  assert.equal(events.length, 1);
});

test('an empty fetch keeps the saved events', () => {
  const saved = [{ id: 'old', group: 'shecodesokc', groupName: 'SheCodesOKC', title: 'Saved', start: '2020-01-01T00:00:00.000Z', end: null, location: 'OKC', description: '', url: 'https://www.meetup.com/shecodesokc/events/old/' }];
  assert.equal(applyFetch(saved, []), saved);
  assert.deepEqual(applyFetch(saved, []), saved);
});

test('a successful fetch merges by id, drops events older than 18 months, and sorts by start', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z');
  const previous = [
    { id: '100', title: 'Old title', start: '2026-12-11T00:00:00.000Z', group: 'tulsa-game-developers' },
    { id: 'ancient', title: 'Too old', start: '2024-01-01T00:00:00.000Z', group: 'shecodesokc' },
    { id: 'kept', title: 'Still here', start: '2026-06-01T00:00:00.000Z', group: 'shecodesokc' },
  ];
  const incoming = parsed();
  const merged = mergeEvents(previous, incoming, now);
  assert.deepEqual(merged.map((event) => event.id), ['kept', '105', '100', '101', '102']);
  assert.equal(merged.find((event) => event.id === '100').title, 'December hangout');
  assert.equal(merged.some((event) => event.id === 'ancient'), false);
});

test('group discovery ignores Meetup chrome and keeps event group slugs', () => {
  const directory = '<a href="https://www.meetup.com/pro/techlahoma/">Pro</a><a href="https://www.meetup.com/en-AU/">locale</a><a href="https://www.meetup.com/tulsa-web-devs/">Tulsa</a><a href="https://www.meetup.com/Tulsa-Web-Devs/">dup</a>';
  assert.deepEqual(directorySlugs(directory), ['tulsa-web-devs']);
  const pro = 'https://www.meetup.com/oklahomai-developers/events/317740449/ https://www.meetup.com/find/?source=EVENTS https://www.meetup.com/okc-lugnuts/events/312580704/';
  assert.deepEqual(eventGroupSlugs(pro), ['oklahomai-developers', 'okc-lugnuts']);
});

test('the self group is read from site config', () => {
  assert.deepEqual(readSelfGroup("export const groups = [\n  { slug: 'shecodesokc', name: 'SheCodesOKC', self: true },\n];"), {
    slug: 'shecodesokc',
    name: 'SheCodesOKC',
  });
});

test('iCal fallback still maps a calendar into the saved event shape', () => {
  const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:ical-1
SUMMARY:Fallback meetup
DTSTART:20261215T180000Z
DTEND:20261215T190000Z
LOCATION:Online
DESCRIPTION:Hello from iCal
URL:https://www.meetup.com/shecodesokc/events/1/
END:VEVENT
END:VCALENDAR
`;
  const [event] = parseIcs(ics, { slug: 'shecodesokc', name: 'SheCodesOKC', selfSlug: 'shecodesokc' });
  assert.equal(event.id, 'ical-1');
  assert.equal(event.group, 'shecodesokc');
  assert.equal(event.groupName, 'SheCodesOKC');
  assert.equal(event.title, 'Fallback meetup');
  assert.equal(event.start, '2026-12-15T18:00:00.000Z');
  assert.equal(event.end, '2026-12-15T19:00:00.000Z');
  assert.equal(event.location, 'Online');
  assert.equal(event.description, 'Hello from iCal');
  assert.equal(event.url, 'https://www.meetup.com/shecodesokc/events/1/');
});

test('the events page no longer names a fixed group list', () => {
  const page = readFileSync(new URL('../src/pages/events.astro', import.meta.url), 'utf8');
  const home = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(page, /We show events from every Techlahoma group across Oklahoma\./);
  assert.doesNotMatch(page, /otherGroups\.map/);
  assert.match(home, /monthKey/);
  assert.doesNotMatch(home, /othersUpcoming\.slice\(0,\s*4\)/);
  assert.match(home, /60 \* 24 \* 60 \* 60 \* 1000/);
});
