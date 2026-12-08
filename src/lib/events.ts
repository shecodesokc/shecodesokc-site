import data from '../data/events.json';
import { groups, timeZone } from '../config/site';

// Keep the event contract explicit so an empty saved feed does not infer never[].
export type MeetupEvent = {
  id: string;
  group: string;
  groupName: string;
  title: string;
  start: string;
  end: string | null;
  location: string;
  description: string;
  url: string;
};

const now = Date.now();
const selfSlug = (groups.find((g) => g.self)?.slug ?? 'shecodesokc').toLowerCase();
const isOurs = (event: MeetupEvent) => event.group.toLowerCase() === selfSlug;

export const allEvents: MeetupEvent[] = data.events;
export const fetchedAt = data.fetchedAt;

export const upcoming = allEvents.filter((e) => new Date(e.end ?? e.start).getTime() >= now);
export const past = allEvents.filter((e) => new Date(e.end ?? e.start).getTime() < now).reverse();

export const ourUpcoming = upcoming.filter(isOurs);
export const ourPast = past.filter(isOurs);
export const othersUpcoming = upcoming.filter((e) => !isOurs(e));

export const nextEvent = ourUpcoming[0] ?? null;

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone, ...opts });
export const day = (iso: string) => fmt({ day: 'numeric' }).format(new Date(iso));
export const month = (iso: string) => fmt({ month: 'short' }).format(new Date(iso));
export const weekday = (iso: string) => fmt({ weekday: 'long' }).format(new Date(iso));
export const time = (iso: string) => fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(iso)).replace(':00', '');
export const longDate = (iso: string) => fmt({ weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(iso));
export const fullDate = (iso: string) => fmt({ month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(iso));

export const venueName = (location: string) => location.split(',')[0]?.trim() ?? location;
