# Talk thumbnail sources

Verified on October 30, 2026. These are the linked videos' original YouTube thumbnails, not generated artwork or speaker portraits. Each thumbnail links to its source recording on Techlahoma's YouTube channel.

| Talk | Video | Retrieved image | Local copy |
|---|---|---|---|
| GitHub Pull Requests with Cassie Koelsch | https://www.youtube.com/watch?v=7rx2D33W30w | https://img.youtube.com/vi/7rx2D33W30w/hqdefault.jpg | `public/images/talks/7rx2D33W30w.jpg` |
| What to Expect When You're Expecting your First Tech Interview with Elizabeth McHughes | https://www.youtube.com/watch?v=X152vdEEEXc | https://img.youtube.com/vi/X152vdEEEXc/hqdefault.jpg | `public/images/talks/X152vdEEEXc.jpg` |

Both files are 480 x 360 JPEGs, downloaded and visually checked against the talk title. Cards crop the existing letterboxing to a 16:9 recording frame. The video title and channel were checked in each public watch page's metadata; no API key is required.

The supplied [SheCodesOKC playlist](https://www.youtube.com/playlist?list=PLdW0ayjzW_LCTxJGdEZ63341aTLDGJAbb) exposed 83 public video entries. Elizabeth's recording appears there. A different, older Cassie recording, `7kUe46mBD18`, is titled “Learning Pull Requests in GitHub”; it was not substituted for the existing “GitHub Pull Requests” recording. No clear Chloe Sheasby / Claude Skills or May 2026 OKWIT panel match was present in those entries, so no recording or thumbnail was invented for those cards.

Existing event dates were not changed based on upload dates. In particular, Cassie's linked video was published on October 4, 2022 while the current card says October 2023. Confirm the intended event date separately before launch.

## Complete public playlist archive

Verified on October 30, 2026. The public playlist reports 83 videos, and its video-list renderer contains all 83 public entries. Each entry was checked against its individual watch page: title, video ID, Techlahoma channel, publication timestamp, and playable status all matched. No entry was unavailable and there were no duplicate video IDs. Original JPEGs were downloaded, decoded as 480 x 360 images, and visually inspected in contact sheets. Total thumbnail bytes for these 83 recordings: 1,672,328.

The source snapshot is `src/data/playlist-recordings.json`. Original playlist positions are retained there, while the archive sorts by verified publication time descending. Source titles are kept verbatim, including original spelling. No speaker biographies or meetup dates were inferred. The archive spans February 24, 2018 through July 16, 2025 by YouTube publication date.

### Navigation, duplicates, and loading

- Seven static pages: `/speakers`, then `/speakers/2` through `/speakers/7`. At most 12 playlist cards per page; the last page has 11.
- Numbered, Previous, and Next links appear above and below the cards, with current-page labels and 44px minimum link targets. No client-side JavaScript is required for pagination.
- Images are served locally, lazy-loaded, and have fixed dimensions, descriptive alternatives, original video links, and an error fallback. No YouTube player embeds or API keys are loaded.
- Deduplication uses video ID, not title. Both distinct “Intro to Angular” videos remain, as do the distinct Cassie recordings.
- Elizabeth’s existing recording also appears in the playlist, so it appears once in the archive rather than again in “More talks and resources.” Its original content file is retained. Chloe’s playlist link, the OKWIT slides, and Cassie’s separate recording remain as extra resources on page 1.

| Playlist position | Source video title | Published date | Recording |
|---|---|---|---|
| 1 | Neurodiversity as an Asset - Lida Tohidi | 2025-07-16 | [oZV74ghAohY](https://www.youtube.com/watch?v=oZV74ghAohY) |
| 2 | Organizational Transformation & Innovation in Goverment - Megan Allen & Alex Stringer: SheCodesOKC | 2025-07-06 | [eva8opKEFrQ](https://www.youtube.com/watch?v=eva8opKEFrQ) |
| 3 | Conversation Design - Dr. Ashwini Ganeshan: SheCodesOKC | 2025-07-06 | [cc_0TVKxgKY](https://www.youtube.com/watch?v=cc_0TVKxgKY) |
| 4 | Keyboard Accessibility - Lyssa Prince: SheCodesOKC | 2025-07-06 | [78MaAX1ha38](https://www.youtube.com/watch?v=78MaAX1ha38) |
| 5 | Navigating Career Paths in Tech - Molly Cariker: SheCodesOKC | 2025-07-06 | [rUyBKo_i3oc](https://www.youtube.com/watch?v=rUyBKo_i3oc) |
| 6 | A Day in the Life of a Solution Architect - Natasha Martin: SheCodesOKC | 2025-04-23 | [tfxJzaK4Rxc](https://www.youtube.com/watch?v=tfxJzaK4Rxc) |
| 7 | Introduction to Parallelism - Crystal Schmidt: SheCodesOKC | 2025-04-23 | [N71ZtWr9qM8](https://www.youtube.com/watch?v=N71ZtWr9qM8) |
| 8 | Ada Lovelace - Emerald Stocco: SheCodesOKC | 2025-04-23 | [WJo7LNQcEms](https://www.youtube.com/watch?v=WJo7LNQcEms) |
| 9 | Skills in Disguise - Katherine Ferrell: SheCodesOKC | 2025-04-23 | [mRpQI6BGFJc](https://www.youtube.com/watch?v=mRpQI6BGFJc) |
| 10 | Coding Bootcamp Panel - SheCodesOKC | 2024-09-07 | [OlZbcQqlKtM](https://www.youtube.com/watch?v=OlZbcQqlKtM) |
| 11 | Nailing your Next Interview w/ Elizabeth Hamlin - SheCodesOKC | 2024-07-13 | [sW-GwnQIEoQ](https://www.youtube.com/watch?v=sW-GwnQIEoQ) |
| 12 | Crystal Schmidt - Tips to Navigate the Current Tech Job Market | 2024-05-18 | [sGxTIfFdV7Q](https://www.youtube.com/watch?v=sGxTIfFdV7Q) |
| 13 | Building Scalable Web Applications with Serverless Architecture w/ Michelle Tabor - SheCodesOKC | 2024-03-23 | [tIbWaX7zzig](https://www.youtube.com/watch?v=tIbWaX7zzig) |
| 14 | National Diversity in STEM Conference w/ Patricia Salas - SheCodesOKC | 2024-03-13 | [U2ErdSir0Mk](https://www.youtube.com/watch?v=U2ErdSir0Mk) |
| 15 | Stored Procedures in SQL Server w/ Kimberly Collins - SheCodesOKC | 2024-03-13 | [H7iKGajR9Js](https://www.youtube.com/watch?v=H7iKGajR9Js) |
| 16 | Corazón Sazón & No/Low Code Apps w/ Bianca Flores - SheCodesOKC | 2024-03-13 | [nNmGBC2S0oY](https://www.youtube.com/watch?v=nNmGBC2S0oY) |
| 17 | Regular Expressions & RegExr w/ Karina Burns - SheCodesOKC | 2024-03-13 | [H0PP_rhHIsM](https://www.youtube.com/watch?v=H0PP_rhHIsM) |
| 18 | What to Expect When You're Expecting your First Tech Interview w/ Elizabeth Mchughes - SheCodesOKC | 2023-10-15 | [X152vdEEEXc](https://www.youtube.com/watch?v=X152vdEEEXc) |
| 19 | The Carpentries w/ Amanda Kis - SheCodesOKC | 2023-10-15 | [Ek0Hy7Xvovo](https://www.youtube.com/watch?v=Ek0Hy7Xvovo) |
| 20 | It's Never Too Late to Find your Passion in Tech w/ Chelsea Haldane - SheCodesOKC | 2023-10-15 | [W_XyiDKmdgg](https://www.youtube.com/watch?v=W_XyiDKmdgg) |
| 21 | Code Poetry in Motion with Valerie Blackburn - SheCodesOKC | 2023-05-04 | [MsRZ5TkMW4Q](https://www.youtube.com/watch?v=MsRZ5TkMW4Q) |
| 22 | An Overview of Data Engineering with Snigdha Alathur - SheCodesOKC | 2023-05-04 | [0lZMswGgDyE](https://www.youtube.com/watch?v=0lZMswGgDyE) |
| 23 | Your First Developer Interviews with Tabby Douglass - SheCodesOKC | 2023-05-04 | [I7p6YcYOALI](https://www.youtube.com/watch?v=I7p6YcYOALI) |
| 24 | More Than REST with Michelle Tabor - SheCodesOKC | 2023-05-04 | [bYl479wljqQ](https://www.youtube.com/watch?v=bYl479wljqQ) |
| 25 | Start Again - April Cook: freeCodeCamp Oklahoma | 2021-07-20 | [syEy-wnAUUU](https://www.youtube.com/watch?v=syEy-wnAUUU) |
| 26 | Creating a Game using CSS Flexbox, Grid, and JavaScript - Megan Mackey: freeCodeCamp Oklahoma | 2021-04-25 | [RLmjk2v9O5I](https://www.youtube.com/watch?v=RLmjk2v9O5I) |
| 27 | Data Jobs in Tech Companies - Berenice Dethier: freeCodeCamp Oklahoma Lightning Talks 3/28/21 | 2021-03-31 | [NpvpSmYtQg4](https://www.youtube.com/watch?v=NpvpSmYtQg4) |
| 28 | Talking About Your Code: It's Easy as Pie! - Kelsie Merchant: freeCodeCamp Oklahoma | 2021-03-15 | [5w07ja9qzRs](https://www.youtube.com/watch?v=5w07ja9qzRs) |
| 29 | PyPy Pi - Julia Layne: freeCodeCamp Oklahoma | 2021-03-15 | [NfTwihZblGs](https://www.youtube.com/watch?v=NfTwihZblGs) |
| 30 | Skills Needed for a Successful Programming Project - Lauren Smith: freeCodeCamp Oklahoma | 2021-02-08 | [Rz7IapCQSts](https://www.youtube.com/watch?v=Rz7IapCQSts) |
| 31 | Lauren Smith - Moore Norman NASA App Development Challenge: OKC# Lightning Talks | 2021-02-01 | [isTLgrBEj4k](https://www.youtube.com/watch?v=isTLgrBEj4k) |
| 32 | How to Find a Mentor - Rebecca Hartwig: OKC# | 2021-01-18 | [AaPGwbekRF8](https://www.youtube.com/watch?v=AaPGwbekRF8) |
| 33 | Git and GitHub: Cassie Koelsch - DjangoFest 2020 | 2021-01-10 | [hRxtZgTGBOA](https://www.youtube.com/watch?v=hRxtZgTGBOA) |
| 34 | How to Find the Right Recruiter for You - Sarah Espinosa | ThunderPlains 2020 | 2020-12-09 | [fMc2sXcyXc0](https://www.youtube.com/watch?v=fMc2sXcyXc0) |
| 35 | Automation Testing with Mocha - Hong Langford: freeCodeCamp Oklahoma | 2020-11-16 | [zLC84iiMGRs](https://www.youtube.com/watch?v=zLC84iiMGRs) |
| 36 | Joining the Dark-Side: Developer Turned Recruiter - Rebekah Law: freeCodeCamp OKC | 2020-09-17 | [8sF0pwiS6bM](https://www.youtube.com/watch?v=8sF0pwiS6bM) |
| 37 | Promoting Yourself in STEM: the Good, the Bad, the Ugly - Ashley Coffey: freeCodeCamp OKC | 2020-07-12 | [FwK2W5hwnpQ](https://www.youtube.com/watch?v=FwK2W5hwnpQ) |
| 38 | Intro to React - Cassie Koelsch: freeCodeCamp OKC | 2020-07-12 | [D9iW3e-neO4](https://www.youtube.com/watch?v=D9iW3e-neO4) |
| 39 | How to Break Into Tech Webinar - Kristin Garcia, Diana Varnes: Techlahoma | 2020-04-17 | [xwW3z3UIxao](https://www.youtube.com/watch?v=xwW3z3UIxao) |
| 40 | Galadriel Thompson: Use What You've Got - FreeCodeCamp OKC | 2020-02-12 | [thfXVHywdvU](https://www.youtube.com/watch?v=thfXVHywdvU) |
| 41 | Why You Should Give a Lightning Talk - Carmen Bourlon: ThunderPlains 2019 | 2019-11-29 | [gDxa4DRW2-I](https://www.youtube.com/watch?v=gDxa4DRW2-I) |
| 42 | Getting Traction in your Job Search - Danielle Chitty: ThunderPlains 2019 | 2019-11-23 | [sVOEbZv4lNg](https://www.youtube.com/watch?v=sVOEbZv4lNg) |
| 43 | Changing Careers at (Insert Your Age Here) - Mandi Howell: OKC# | 2019-11-07 | [-jbuN3bUanQ](https://www.youtube.com/watch?v=-jbuN3bUanQ) |
| 44 | Starting a Project - Amy Egan: freeCodeCamp Oklahoma | 2019-09-17 | [QrRCQONOWHs](https://www.youtube.com/watch?v=QrRCQONOWHs) |
| 45 | Interview Tips - Mary Licanin: Free Code Camp OKC | 2019-07-22 | [Vl-0IOeLRvg](https://www.youtube.com/watch?v=Vl-0IOeLRvg) |
| 46 | Intro to SQL and Relational Databases - Kimberly Collins: OKC Analytics | 2019-06-21 | [kGMLSpLR-fk](https://www.youtube.com/watch?v=kGMLSpLR-fk) |
| 47 | How to get involved with Techlahoma and upcoming meetups June 15, 2019 - June 26, 2019 | 2019-06-19 | [ec9afR6jvzA](https://www.youtube.com/watch?v=ec9afR6jvzA) |
| 48 | Growing Your Career Panel Discussion: OKC Ruby | 2019-05-10 | [nuKv705cnFE](https://www.youtube.com/watch?v=nuKv705cnFE) |
| 49 | Intro to Angular - Amy Egan: She Codes OKC | 2019-05-02 | [H0KYNDo7N_c](https://www.youtube.com/watch?v=H0KYNDo7N_c) |
| 50 | Intro to Angular - Amy Egan: She Codes OKC | 2019-04-30 | [9xYkPPKDfow](https://www.youtube.com/watch?v=9xYkPPKDfow) |
| 51 | webpack - Carmen Bourlon: She Codes OKC | 2019-03-25 | [2GFHzY8VVVU](https://www.youtube.com/watch?v=2GFHzY8VVVU) |
| 52 | LINQ and LINQPad - Kimberly Collins: She Codes OKC | 2019-03-25 | [eJTnT93djzY](https://www.youtube.com/watch?v=eJTnT93djzY) |
| 53 | Becoming a Developer: Getting in the Door and Keeping Up - Melissa Timmons: Free Code Camp OKC | 2019-03-14 | [yAhNojdlCQU](https://www.youtube.com/watch?v=yAhNojdlCQU) |
| 54 | Hangman Tutorial - Erin Yener: OKC Python | 2019-02-20 | [Zmg1BwMPzNo](https://www.youtube.com/watch?v=Zmg1BwMPzNo) |
| 55 | Lightning Talks: Caitlin Stewart - SheCodesOKC - ThunderPlains 2018 | 2019-02-18 | [J1NnnEO3Ldc](https://www.youtube.com/watch?v=J1NnnEO3Ldc) |
| 56 | Carmen Bourlon - At Your Service with Service Workers - ThunderPlains 2018 | 2019-02-18 | [58k4aBJqtOc](https://www.youtube.com/watch?v=58k4aBJqtOc) |
| 57 | Using Turf.js to Map the Internet - Carmen Bourlon: OKC.js | 2019-01-23 | [rvk_p9bPBSQ](https://www.youtube.com/watch?v=rvk_p9bPBSQ) |
| 58 | Intro to Front-End Development - Melissa Timmons: Free Code Camp OKC | 2019-01-19 | [WzQdXAagcr0](https://www.youtube.com/watch?v=WzQdXAagcr0) |
| 59 | Angular .NET Apps - Amy Egan: OKC# | 2019-01-16 | [_9Qapgcdbyg](https://www.youtube.com/watch?v=_9Qapgcdbyg) |
| 60 | Introduction to Databases - Kimberly Collins: OKC Ruby | 2018-12-24 | [OQZNgwjVhC0](https://www.youtube.com/watch?v=OQZNgwjVhC0) |
| 61 | Web Scraping with Node and Puppeteer - Carmen Bourlon: OKC.js | 2018-10-20 | [H2CBOJUWIrg](https://www.youtube.com/watch?v=H2CBOJUWIrg) |
| 62 | Getting Your First Developer Job - Christine Phung: Free Code Camp OKC | 2018-10-08 | [_2RmjYX3gsE](https://www.youtube.com/watch?v=_2RmjYX3gsE) |
| 63 | Maegan's Journey with Techlahoma | 2018-09-28 | [PZj53WT4wcg](https://www.youtube.com/watch?v=PZj53WT4wcg) |
| 64 | Learning Pull Requests in GitHub - Cassie Koelsch: She Codes OKC | 2018-09-24 | [7kUe46mBD18](https://www.youtube.com/watch?v=7kUe46mBD18) |
| 65 | Python for Absolute Beginners - Hannah May Nicholas: She Codes OKC | 2018-09-24 | [hU7CWQhD4Ek](https://www.youtube.com/watch?v=hU7CWQhD4Ek) |
| 66 | Intro to SQL Joins - Kimberly Collins: She Codes OKC | 2018-09-24 | [2IGQFucnGR4](https://www.youtube.com/watch?v=2IGQFucnGR4) |
| 67 | What is RailsBridge? - Kimberly Collins: OKC Ruby | 2018-09-21 | [T0o_eZHwLeg](https://www.youtube.com/watch?v=T0o_eZHwLeg) |
| 68 | A Window Into Windowing Functions - Caitlin Stewart: OKC SQL | 2018-06-30 | [k1sGGaDm4KI](https://www.youtube.com/watch?v=k1sGGaDm4KI) |
| 69 | Tableau Introduction & Fundamentals - Amber Smart: She Codes OKC | 2018-06-28 | [0g6bxLFAx00](https://www.youtube.com/watch?v=0g6bxLFAx00) |
| 70 | Object-Relational Mapping - Kimberly Collins: She Codes OKC | 2018-06-16 | [UY7PKt-p6Uk](https://www.youtube.com/watch?v=UY7PKt-p6Uk) |
| 71 | Change the Game with IndexedDB - Carmen Bourlon: OKC.js | 2018-06-15 | [guM2h8t41wg](https://www.youtube.com/watch?v=guM2h8t41wg) |
| 72 | SSMS Magic - Caitlin Stewart: OKC SQL | 2018-05-15 | [GsinMRxCUJk](https://www.youtube.com/watch?v=GsinMRxCUJk) |
| 73 | SheCodesOKC: Erin Yener - Textual Data and Document Data Storage through MongoDB | 2018-03-14 | [cbI1rtwS9HE](https://www.youtube.com/watch?v=cbI1rtwS9HE) |
| 74 | Physical Computing with Scratch - Kimberly Collins: OKC Open Source Hardware | 2018-03-10 | [-QBXxq70aNQ](https://www.youtube.com/watch?v=-QBXxq70aNQ) |
| 75 | Free Code Camp OKC: Maegan Womble - Intro to Angular [2018] | 2018-03-09 | [SgNj6ENk8FA](https://www.youtube.com/watch?v=SgNj6ENk8FA) |
| 76 | SheCodesOKC: Carmen Bourlon - Intro to Service Workers | 2018-03-06 | [JTsVz_QN2rs](https://www.youtube.com/watch?v=JTsVz_QN2rs) |
| 77 | SheCodesOKC: Caitlin Stewart - All Your User Base Are Belong to Us | 2018-03-05 | [RGckA0kc4fU](https://www.youtube.com/watch?v=RGckA0kc4fU) |
| 78 | She Codes OKC: Autumn Harting - Time and Website Design | 2018-02-24 | [fsC9nFft6Aw](https://www.youtube.com/watch?v=fsC9nFft6Aw) |
| 79 | SheCodesOKC: Lightning Talks | 2018-02-24 | [nzK5Jct7mY8](https://www.youtube.com/watch?v=nzK5Jct7mY8) |
| 80 | SheCodesOKC: Maegan Womble - How to Create your React Setup | 2018-02-24 | [it70brF6POw](https://www.youtube.com/watch?v=it70brF6POw) |
| 81 | She Codes OKC: Kate Allen - The Gamified Web | 2018-02-24 | [iL4yQVJG2as](https://www.youtube.com/watch?v=iL4yQVJG2as) |
| 82 | SheCodesOKC: Erin Yener - Hypothesis Testing | 2018-02-24 | [LDglO8pYUgE](https://www.youtube.com/watch?v=LDglO8pYUgE) |
| 83 | Find a Job - Caitlin Stewart: She Codes OKC | 2018-02-24 | [FeyMJwrbPi4](https://www.youtube.com/watch?v=FeyMJwrbPi4) |
