# Test report

**Last updated:** 2026-11-28
**Build:** working tree on top of commit `30cd566` (push reminders, repeats, calendar feeds, audit fixes) plus today's Reminders repeat-collapse fix.
**Environment:** Windows 11, Node 22, Microsoft Edge (headless, Chromium). No cloud services, no API key, no real push endpoints.

## 1. Automated tests

Command: `npm test` (Node's built-in test runner).

| Suite | Tests | Result |
|---|---|---|
| `test/api.test.js` end to end over HTTP against a temporary SQLite file | 24 | pass |
| `test/permissions.test.js` | 6 | pass |
| `test/notify.test.js` (scheduler, time zones, ICS) | 6 | pass |
| `test/understand.test.js` (sentence reader) | 14 | pass |
| **Total** | **50** | **50 pass, 0 fail, about 1.3 s** |

What the API suite covers, one line each: health; static files but nothing outside `web/`; unauthenticated reads refused; creating a family stores its time zone; item add, edit, done, delete; ticking or removing one day of a repeating item leaves the series alone; invalid items rejected; an invited grandparent joins once and sees only their items; expired codes refused and cleared; wrong codes refused; a code locks after ten failures from different addresses; demoting a parent removes manager power and the last manager cannot be demoted; children can only plan for themselves; removing a person scrubs them from every item; households are isolated from each other; requests without the app header or from another origin are blocked; strangers are rejected before the body is read; sentence understanding works without AI; photo reading reports clearly when AI is off; push subscribe, test message, unsubscribe; the calendar feed shows only what that person may see; export excludes codes and delete removes everything; sign out everywhere.

Not covered by automated tests: the browser UI, the service worker, real push delivery, and the Claude path (no key in this environment).

## 2. Browser flows (headless Edge, Chrome DevTools Protocol)

Five scripted flows, each capturing screenshots and every console error, exception and failed request.

| Flow | Viewport | Steps | JS errors | Failed requests |
|---|---|---|---|---|
| qa1 set-up: new family, two people, invite code, Today | 390×844 | 15 | 0 | 1 expected 401 (see below) |
| qa2 sample family: Today, item sheet, Family, person page, Reminders, Add (speak, type, question, confirm, edit, done), photo sample, settings | 390×844 | 27 | 0 | same 401 |
| qa4 check-in text and Now/Next tags | 390×844 | 4 | 0 | same 401 |
| qa5 repeats: add "every Thursday", Family on a Thursday, delete just one day, weekly chore in Reminders, settings push and calendar sections, desktop Today with nudge | 390×844 and 1440×900 | 14 | 0 | same 401 |
| qa3 on-device mode (static files only), Spanish, largest text, reload keeps 20 items | 390×844 | 9 | 0 | 1 expected 404 for `/api/health` (no server) |

The single 401 is the app asking "am I signed in?" on a fresh browser. Correct behaviour, but the browser logs it as an error; see UX-AUDIT 3.5.

Verified by reading the screenshots: the repeat confirm card shows "Thursday, November 12 · 5:00 PM · Every Thursday"; deleting "just this day" removed the Nov 19 piano lesson and kept the series; after today's fix "Coming up" shows one row per weekly chore (was eight).

## 3. Sentence reader spot check

The twelve sentences the independent reviewer flagged were run through the rules engine. All twelve now produce a usable proposal. Notable results:

| Sentence | Result |
|---|---|
| "James, can you pick up Emma from soccer at 6?" | pickup, by James, for Emma, 6:00 PM flagged "Please check", asks for the date |
| "Emma and Leo have early dismissal at 1 on Friday" | event for both children, 1:00 PM flagged |
| "Swim meet from 8am to noon Saturday" | 08:00 to 12:00, asks who it is for |
| "Emma has a sleepover at Mia's house on Friday night" | location "Mia's house", asks for a time |
| "Book a haircut for Emma before the 20th" | task (not an appointment), due the 20th |
| "Grandma Rose is coming over for dinner on Sunday" | today is a Sunday, so the date is flagged as a guess rather than silently chosen |

Remaining weakness: "Emma is sick, no school tomorrow" becomes an event titled "Sick, no school". Acceptable, but a "note" kind without a time would read better. Logged in FEATURE-PRIORITIES (H4).

## 4. Accessibility measurements

Contrast was computed for 60 colour pairs. Every text pair is at least 4.58:1. Control borders are 3.08 to 3.36:1. The focus ring measured 2.04:1 and 1.09:1 over dark buttons before today's fix; it now carries a light inner ring. Details in UX-AUDIT 3.2 and 3.4.

## 5. Security checks

- `npm audit --omit=dev`: 0 vulnerabilities across 2 direct dependencies (`@anthropic-ai/sdk` 1.6.0, `web-push` 4.0.0).
- Automated: CSRF header and Origin enforcement, rate limiting with per-code lockout, body after auth, household isolation, permission matrix, code expiry, export without secrets. All pass.
- Session cookie flags, HSTS and the Content-Security-Policy were reviewed manually in the earlier audit; no change since.
- Not tested: behaviour behind a real reverse proxy with `TRUST_PROXY=1`, and real HTTPS cookie behaviour. Both need a staging deployment, which is out of scope until approved.

## 6. Not tested, and why

| Area | Why not | What it needs |
|---|---|---|
| Real push delivery to iPhone and Android | No HTTPS origin here; iOS also requires Home Screen install | A staging URL over HTTPS and two physical devices |
| Claude photo and sentence reading | No API key | A key with a small budget; the fixtures in `test/api.test.js` are ready to extend |
| Screen readers (VoiceOver, TalkBack, NVDA) | Needs a human listening | One session each, following the user-test tasks |
| Performance under load | Single-family prototype | Not needed before the pilot; SQLite handles the expected volume |
| Daylight-saving boundary for reminders | Covered only by the `localNow` unit test | Add a test around 2027-03-14 in America/Los_Angeles |

## 7. Verdict

Ready for a moderated pilot with real families on a private HTTPS staging URL. Before that: run one screen-reader pass.

## 8. Round 2 (2026-11-28): handoffs, pickups, offline, gestures, display, dark mode

**Automated:** 66 tests, 66 pass. New: `test/attention.test.js` (7: unowned, finished-today, clashes and the passenger rule, touching times, waiting asks on one day of a repeat, week summary, phone numbers), 8 API tests (ask and accept with push both ways; decline hides the item again; who may ask and be asked, cancel; one day of a repeating pickup becomes its own item; claims and their limits; pickup steps notify parents once and "Got them" ticks it off; phone numbers; share fallback), and 1 scheduler test (Sunday preview, English and Spanish).

**Browser (headless Edge, phone 390x844 and tablet 1280x800):**

| Flow | Result |
|---|---|
| Sample family Today: ask card, Needs attention (clash, waiting, unowned) | Shown as designed |
| Ask someone from the item sheet; children blocked for a pickup; note; banner "Waiting for James" | Pass |
| Answer "Yes, I'll take it" on Today | Card gone, toast shown |
| Swipe right on a reminder | Marked done with Undo; item sheet did not open |
| Swipe left | Moved to tomorrow with Undo |
| Press and hold (right-click) Add | Quick menu with Speak, Picture, Type, Paste |
| Theme switch to Dark | `data-theme` and the browser bar color update |
| Offline: tick, add "Buy milk tomorrow", reload with no network | Saved plan shown, banner says 2 changes waiting, both tagged "Not synced yet" |
| Back online, "Try now" | Banner gone, 0 waiting, the new item is on the server |
| Grandma Rose joins, pickup in 40 minutes | "Your pickup" card with countdown, Leo, Directions, Call Sarah; On my way and I'm here advance the steps |
| Kitchen display, light and dark | Clock fits on one line after a fix; next item and arrival tag shown |
| On-device preview mode (no server) | Ask, claim, week and display all work |

**Bugs found and fixed during this round:** the display's wrapper class collided with the headline style (whole display in the heading font); a focus ring around programmatically focused headings was visible in dark mode; the claim button sat below the call buttons; the display clock wrapped; a notification text key collided with the check-in's.

**Contrast:** 35 new or changed pairs measured, all pass (dark body text 14.5:1, lowest text pair 4.75:1 on the pickup card, control borders 3.5:1).

**Not tested:** real push delivery of the new notifications, the Android share target and app shortcuts (need an installed app on a phone over HTTPS), the screen wake lock on a real tablet, and VoiceOver/TalkBack on the new cards.

## 9. Round 3 (2026-11-28): Korean, connected calendars and email

**Automated:** 81 tests, 81 pass. New: `test/understand-ko.test.js` (5: appointment with a name and particle, grandparent pickup after school, guessed times and 반, repeats/ranges/places, dates/tasks/reminders and 제가) and `test/connections.test.js` (10: time zones and all-day events, repeats/EXDATE/cancelled/own-feed, folded lines and DST, private-address blocking, encryption and tampering, link connect → suggest → add → dismiss → no repeats, already-planned skipping and edits before adding, file import and privacy between members, Google sign-in flow with a fake Google, duplicate files and the same event from two calendars).

**Browser (headless Edge, phone size):** Connect screen with phone guess; Apple permission sheet; numbered link steps; a private address refused; a real public Google calendar link (US holidays) connected and found 5 upcoming events; a school .ics file found 4; review sheet, detail, add; "Found N new things" card on Today and adding from it; the whole app in Korean (Today, Add with a Korean sentence, Reminders, Connect, Week, Settings). Bugs found and fixed: source-card titles squeezed by the tag; the same file imported twice made duplicates; an imported file was named after its file name instead of the calendar.

**Not tested:** real Google sign-in and Gmail (needs a Google client ID, which is the server owner's to create), Apple and Outlook links with real accounts, Korean voice recognition on a phone.

## 10. Round 4 (2026-12-12): cleanup pass

**Automated:** 83 tests, 83 pass. New: `test/i18n.test.js` (every Spanish and Korean key exists, with the same `{placeholders}` as English). Changed: signed-out checks now expect `{ snapshot: null }` from `GET /api/me` and a 401 from routes that need a session.

**Refactor checked by the full suite:** `server/app.js` split into `http.js`, `routes/handoffs.js` and `routes/connections.js` (992 to 707 lines); dictionaries split into `i18n-en.js` and `i18n-es.js`; one shared confirm-sheet template and one `shortWhen` replace four and three copies.

**Browser (headless Edge, phone):** a fresh device loads the welcome screen with no console errors; an Undo toast survives a screen change; the delete confirmation renders from the shared template; at the largest text size the title is shorter and the hint is hidden; Spanish and Korean load after the split; a private calendar address is still refused.
