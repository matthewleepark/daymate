# Architecture decisions

**Last updated:** 2026-11-09
Short records of the decisions that shape Daymate, with the reasoning and what would make us revisit each one.

## ADR-1 Plain HTML, CSS and JavaScript with no build step
**Decision.** The app in `web/` is ES modules loaded directly by the browser. No bundler, no framework, no transpiler.
**Why.** The product is six screens. A build pipeline would add more code than the app. Every file can be opened and understood by a newcomer. GitHub Pages can serve the folder as-is for user tests.
**Consequences.** Templates are string literals with an `esc()` helper, so escaping discipline matters. Screens are modules exporting `render()` and optional `mount()`; events use `data-action` delegation in one place. Revisit if the screen count passes about fifteen or two people need to work on one screen at once.

## ADR-2 Node with no web framework, SQLite through `node:sqlite`
**Decision.** `server/app.js` routes requests by hand; `server/db.js` uses Node's built-in SQLite binding.
**Why.** Zero install beyond Node, one database file, no native build step on Windows. The whole backend is about 1,700 lines and readable top to bottom. SQLite is enough for thousands of families on one small server.
**Consequences.** All SQL lives in one file so a move to Postgres touches one module. `node:sqlite` is still flagged experimental, which is why `npm start` disables the warning; pin Node 22.13 or newer. Revisit when a second server instance is needed (then Postgres, or Litestream replication of the SQLite file).

## ADR-3 Shared "core" logic imported by both browser and server
**Decision.** `web/js/core/` (dates, family rules, the sentence reader, the check-in, the sample family) has no browser or Node APIs and is imported by both sides.
**Why.** A sentence must mean the same thing whether read on the device or on the server, and on-device mode must behave like server mode. One implementation, two importers, one test suite.
**Consequences.** Nothing in `core/` may touch `window`, `document`, `fs` or `process`. Repeat expansion, permission filtering and item sanitising all live here.

## ADR-4 Two storage modes behind one repository interface
**Decision.** `store.js` picks `repo/remote.js` (talks to the API) or `repo/local.js` (on-device, `localStorage`). Screens never know which.
**Why.** Static hosting for demos and user tests without a server, and a graceful offline experience. Once a device has used the server it never silently downgrades to local mode, because that would look like data loss.
**Consequences.** Every feature is implemented twice at the repository layer (small, mechanical) but once at the screen layer. Push and calendar feeds are server-only and the UI says so in local mode.

## ADR-5 Sessions are random tokens in HttpOnly cookies, hashed in the database
**Decision.** No passwords. A parent creates the family; everyone else joins with a single-use invite code that expires in 7 days; a 10-minute "use on another device" code links a second device.
**Why.** The audience includes grandparents who will not manage passwords. Codes are readable over the phone (no 0/O, 1/I). Hashing tokens means a leaked database cannot be used to sign in.
**Consequences.** Losing every device means asking a parent for a new code; acceptable and simpler than password reset by email. Passkeys are the planned upgrade, added alongside codes rather than replacing them.

## ADR-6 CSRF by custom header plus Origin check, not tokens
**Decision.** Every state-changing request must carry `X-Daymate: 1` and an Origin that matches the server (or `PUBLIC_ORIGIN`). Cookies are `SameSite=Lax`, and `Secure` over HTTPS.
**Why.** A custom header cannot be sent cross-origin without a CORS preflight, which the server never allows. Simpler than per-form tokens and stateless.
**Consequences.** Any non-browser client (tests, a future CLI) must send the header; the tests do.

## ADR-7 Authorise before parsing the body; rate-limit failures only
**Decision.** The session is resolved before the request body is read, so strangers cannot make the server buffer JSON. Join attempts are limited per address, per code (ten failures lock the code) and globally; successes do not count.
**Why.** Both came out of the independent security review. Limiting failures rather than attempts means a large family on one Wi-Fi is never locked out by its own success.

## ADR-8 Three access levels derived from role, never stored as a flag
**Decision.** `everything` (managers), `helper`, `own`. Manager status is computed by `isManagerFor(role, access)` on every request.
**Why.** An earlier version stored "is manager" at join time and a demoted parent kept their power. Deriving it removes that class of bug. The last manager cannot be demoted or removed, so a family can never lock itself out.
**Consequences.** Children (`own`) can only create items about themselves and never pickups. Helpers see pickups they do plus anything they are part of.

## ADR-9 Rules engine first, Claude second
**Decision.** English sentences are read by a hand-written parser that runs on the device and on the server. Claude (`claude-opus-5-5`, low effort, strict JSON schema, server-side fallbacks on) is used for photos and messy sentences only when a key is configured, with per-minute and per-household daily caps.
**Why.** Free, instant, offline and private for the most common input. AI where it earns its cost: reading a flyer, other languages, messy sentences. Both paths feed the same `buildProposal()`, so unknown people are dropped, bad dates blanked, and inferred values flagged "Please check".
**Consequences.** The parser is the largest file in `core/` (570 lines) and its tests must grow with every new phrasing. Prompt-injection hardening treats photo text as data, never as instructions.

## ADR-10 Web Push with VAPID via `web-push`, scheduler inside the server process
**Decision.** `server/notify.js` runs every minute, computes what is due in each household's own time zone with `Intl`, and records each send in `sent_notifications` so nothing fires twice. `web-push` (MPL-2.0) does the encryption and VAPID signing.
**Why.** No third-party notification service, no account, no cost; works on iPhone (after Home Screen install), Android and desktop. One process keeps deployment to `npm start`.
**Consequences.** Two server instances would try to double-send; the dedupe table makes this safe but wasteful. Move the scheduler to a single worker if we scale out. VAPID keys live in `data/vapid.json` with mode 600 and are generated on first run.

## ADR-11 Repeats are weekly, daily or weekdays, expanded at read time
**Decision.** An item stores `repeat`, `repeatUntil`, `skipDates` and `doneDates`. Occurrences are generated when rendering, never stored as copies.
**Why.** "Every Tuesday" covers almost all family repeats. One row per series keeps edits trivial and makes "just this day" versus "every time" a one-field change. The `rrule` library was evaluated and rejected: unmaintained since 2023 and far larger than the need.
**Consequences.** Monthly or "second Tuesday" rules are not supported yet; add them as new `repeat` values when a family asks.

## ADR-12 Hand-written iCalendar feed, one private token per person
**Decision.** `server/ics.js` emits RFC 5545 with RRULE, EXDATE, TZID and line folding. `GET /api/feed/:token.ics` is read-only and shows only what that person may see.
**Why.** Families already have Apple or Google Calendar; a subscribed feed lets them keep it with zero sync conflicts. The subset of the standard we need is small and fully specified; `ical-generator` would add a dependency for no gain.
**Consequences.** The token is a capability: anyone with the URL sees that person's view. It can be regenerated from settings. Two-way sync is deliberately not planned.

## ADR-13 Accessibility defaults, not settings
**Decision.** 18 px base text, 54 px buttons, Atkinson Hyperlegible, measured contrast of at least 4.5:1 for text and 3:1 for control borders, the same navigation on every screen. A text-size control exists on top.
**Why.** Published research on older adults shows accessibility settings go unused because they are hard to find. Defaults reach everyone.

## ADR-14 Offline: a saved snapshot and an outbox, not a sync engine
**Decision.** In server mode `web/js/sync.js` saves every snapshot the server sends to `localStorage`. When the server can't be reached the app shows that snapshot with an "Offline" banner. Only three kinds of change are queued while offline: ticking something off, adding something, and pickup updates. They go into an outbox and are sent in order when the connection returns; new items get temporary ids that are mapped to real ones as the outbox drains. Everything else says it needs a connection.
**Why.** These are the things people do in a hurry in places with bad signal. A full sync engine (CRDTs, conflict resolution) would be most of the codebase. The server stays the single source of truth and re-checks every queued change, so a change the server refuses is simply dropped.
**Consequences.** The family's plan is stored on the device; it is cleared on sign out, on "sign out everywhere", on delete, and when a session turns out to have expired. The plan also refreshes itself every minute while visible, which is what makes handoff answers appear without a manual refresh.

## ADR-15 Handoffs are fields on the item; one day of a repeat becomes its own item
**Decision.** A "can you take this?" request is five columns on the item (`ask_to`, `ask_by`, `ask_at`, `ask_note`, `ask_date`), so there is at most one open question per item. Accepting for one day of a repeating item creates a one-off copy for that day owned by the new person and adds the day to the series' `skipDates`. Claiming one day works the same way.
**Why.** Families ask about one thing at a time. A separate requests table would add joins and states (expired, superseded) nobody needs yet. Copy-and-skip reuses the repeat model that already exists, so the calendar feed, reminders and check-in all understand the result with no new code.
**Consequences.** The person asked can see the item while the question is open (`isInvolved` includes `askTo`). Changing the owner by editing clears an open question. Answers are pushed immediately rather than through the scheduler.

## ADR-16 Phone numbers are shared with the family on purpose
**Decision.** Each member may add a phone number, and every family member can see it. The older `contact` field stays visible to parents only.
**Why.** The "Call Sarah" button on a pickup is the point: a grandparent at the school gate needs to reach the parent. A number is only stored if the person (or a parent) types one in.

## ADR-17 Dark mode by tokens
**Decision.** Every color is a CSS custom property. Dark mode redefines the tokens under `prefers-color-scheme: dark` (unless the person chose Light) and under `data-theme="dark"`. Hard-coded colors were replaced with tokens such as `--on-accent`, `--clay-ink` and `--tabbar-bg`. The kitchen display forces dark between 9 PM and 6 AM.
**Why.** One switch, no duplicated component styles, and contrast can be checked token by token (all 35 checked pairs pass AA in both themes).

## ADR-18 Connections produce suggestions, never items
**Decision.** Calendars and inboxes a person connects are read on the server (calendar links every 30 minutes, Google through its API) and turned into rows in `suggestions`, visible only to that person. Adding one creates a normal item. Each suggestion has a stable source key, so nothing is suggested twice, and events already in the plan or already waiting are skipped.
**Why.** Keeps the product's one rule: nothing goes in without a person confirming it. Also keeps a work calendar from flooding the family plan.
**Consequences.** One calendar reader (`web/js/core/ics-import.js`) serves calendar links, Google events (converted to the same shape) and file imports, on the server and in preview mode. Links and refresh tokens are encrypted with a key outside the database (`server/secrets.js`). Pasted links go through `server/safe-fetch.js`, which refuses private addresses and pins the checked address to stop DNS rebinding.

## ADR-19 A rules reader per language
**Decision.** Korean sentences go to `web/js/core/understand-ko.js` (detected by Hangul), which handles particles on names, 오전/오후, 요일 and Korean time words. Both readers return the same proposal through `buildProposal`.
**Why.** Korean word order and particles don't fit the English patterns, and typing should work offline and without an AI key in every language the app offers. Spanish still relies on the AI reader for free text.

## Decisions deliberately not taken
- **No TypeScript, no framework, no bundler** until the codebase stops being readable without them.
- **No ORM.** SQL in one file is clearer.
- **No third-party auth, analytics or crash reporting.** Family data stays on the family's server.
- **No two-way calendar sync.** Conflict handling is where family calendar apps earn their worst reviews.
