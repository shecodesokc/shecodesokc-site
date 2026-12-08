// Edit this file to change links and organizers. Meetup events come from the whole Techlahoma Pro network.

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

// Our own Meetup group. Other events are discovered from every Techlahoma group
// at build time (https://www.meetup.com/pro/techlahoma), not from a fixed list here.
export const groups = [
  { slug: 'shecodesokc', name: 'SheCodesOKC', self: true },
];

export const timeZone = 'America/Chicago';
