# Content review before launch

The source QA pass removed these clearly unfinished public-facing strings without inventing replacement facts:

- Member biography editorial instruction: "Add a few sentences here about what Irine does and why she was nominated." The existing biography sentence, name and award date remain unchanged.
- Member spotlights empty-state implementation instruction: "First spotlight coming soon. Add a file to src/content/members/ with type: spotlight." This now reads as a normal visitor-facing empty state; organizer editing guidance remains in the README.
- Proposed food sponsorship price: "roughly $150 to $250." The source itself labeled amounts as placeholders. The public page now asks sponsors to discuss the budget rather than presenting an unapproved price.

The following supplied claims were not independently verified in this QA pass and should be confirmed by an organizer before production launch:

- The 500+ membership figure and monthly meeting cadence.
- Named Slack contacts and the channel's invitation process.
- Member award date and biography; speaker names, dates and talk-specific recording links. One speaker's recording link is a whole YouTube playlist rather than an individual talk.
- Current sponsors, sponsorship benefits and the Techlahoma sponsorship process. In particular, "First look at members who are job hunting" should not imply privileged access to member information without an agreed process and member consent.
- All Meetup feeds returned zero events during the build. The interface correctly shows empty states, but this does not establish that the groups have no upcoming events; verify feed reliability and group slugs against the organizers' actual calendar.
- The four Netlify-dependent forms still require replacement delivery/storage handling for Cloudflare. Their submission success message must not be treated as evidence that data was stored or sent.

The sample event data and example job are retained outside production under `docs/examples/`.
