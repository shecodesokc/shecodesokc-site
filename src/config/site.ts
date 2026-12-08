// Edit this file to change links, organizers, and which Meetup groups appear on the Events page.

export const site = {
  name: 'SheCodesOKC',
  tagline: 'Women building tech together in Oklahoma City.',
  description:
    'A community of women developers, data engineers, and technologists in Oklahoma City. All genders are welcome at our events.',
  meetup: 'https://www.meetup.com/shecodesokc/',
  slack: 'https://slack.techlahoma.org',
  linkedin: 'https://www.linkedin.com/company/shecodesokc',
  slackChannel: '#shecodesokc',
  techlahoma: 'https://www.techlahoma.org/',
  codeOfConduct: 'https://www.techlahoma.org/code-of-conduct/',
  youtube: 'https://www.youtube.com/playlist?list=PLdW0ayjzW_LCTxJGdEZ63341aTLDGJAbb',
  github: 'https://github.com/shecodesokc',
  nominate: 'https://tiny.cc/nominate-a-techlahoman',
  speakerTips: 'https://github.com/shecodesokc/talks/blob/main/giving-a-talk.md',
  // People to message in Slack for a channel invite
  slackContacts: ['Hannah Campbell', 'Layla Krauss', 'Shanda Biggs'],
  sponsors: [
    { name: 'Techlahoma', url: 'https://www.techlahoma.org/' },
    { name: 'amshot', url: 'https://www.amshot.com/' },
    { name: 'Canyon Trail', url: 'https://canyon-trail.com' },
  ],
};

// Meetup groups whose public iCal feed is pulled in at build time.
// The first entry is our own group. Add any Techlahoma group by its meetup.com slug
// (the part after meetup.com/). Find them all at https://www.meetup.com/pro/techlahoma
export const groups = [
  { slug: 'shecodesokc', name: 'SheCodesOKC', self: true },
  { slug: 'oklahoma-city-techlahoma', name: 'Techlahoma Foundation' },
  { slug: 'okcwebdevs', name: 'OKC Web Devs' },
  { slug: 'Tulsa-Web-Devs', name: 'Tulsa Web Devs' },
  { slug: 'tulsa-data-science-meetup', name: 'Tulsa Data Science' },
];

export const timeZone = 'America/Chicago';
