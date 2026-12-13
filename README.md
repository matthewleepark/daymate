# Stop organizing your family's life. Start living it.

Daymate takes the information parents already receive and turns it into an organized, shared family plan.
- Capture information without manually entering everything.
- Automatically identify the tasks, deadlines, and events.
- Help the family share responsibility instead of leaving one person to remember everything.

**One family. One shared plan. One less thing to remember.**

---

## What's in this repo

A working, clickable prototype of the six core screens from the [product blueprint](docs/BLUEPRINT.md), plus a real backend.

| Screen | What it does |
|---|---|
| **Welcome** | Big, calm start. Get started, sign in with a family code, or explore a sample family. Language picker. |
| **Family setup** | Name the family, add people, then invite another parent, a grandparent or a caregiver with plain-language permissions. |
| **Today (home)** | A short Family Check-In you can *listen* to, today's timeline (Now / Next), "Don't forget", and Add Something. |
| **Add Something** | Speak it, take a picture, or type it. Daymate proposes an item, asks one simple question for anything missing, flags guesses with "Please check", and saves nothing until you tap **Yes, add it**. |
| **Family** | A week strip and one card per person showing their plans for the day. Tap a name for their own page. |
| **Reminders** | Things to do and things to remember, grouped by when, with big tap-to-finish circles and Undo. |

It works on phones (iPhone and Android), tablets and computers. On an iPhone, open it in Safari and choose **Share → Add to Home Screen** to use it like an app.

Design rules followed everywhere: large readable text (Atkinson Hyperlegible, a typeface made for low-vision readers), large buttons with words, friendly icons, no crowded screens, no extra menus, and the same navigation on every screen. A **Text size** setting makes everything bigger. English and Spanish are built in, with local date and time formats.

---

## Try it

### 1. Run it on your computer (full version, with the backend)

You need [Node.js](https://nodejs.org) 22.13 or newer.

```powershell
npm install
npm start
```

Open http://localhost:3000. The terminal also prints a Wi-Fi address (like `http://192.168.0.3:3000`) you can open on your phone if it is on the same Wi-Fi.

> The microphone only works on `localhost` or an `https://` address, which is a browser rule. To test "Speak it" on a phone, use the GitHub Pages preview below.

### 2. Turn on the AI reader (optional)

Without a key, Daymate reads sentences with its built-in rules (English), and "Take a picture" shows a clearly labelled sample flyer. To read real photos and sentences in any language:

1. Copy `.env.example` to `.env`.
2. Put your Anthropic API key after `ANTHROPIC_API_KEY=`.
3. Run `npm start` again. The terminal says `AI reader: on`.

### 3. Share a clickable preview (GitHub Pages)

The `web/` folder also runs with no server. Everything is then saved only on that device, which is right for user tests.

1. On GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Open **Actions → Deploy preview to GitHub Pages → Run workflow**.
3. Optional: to redeploy on every push, add a repository variable `DEPLOY_PAGES` = `true` under **Settings → Secrets and variables → Actions → Variables**.

> GitHub Pages on a **private** repo needs GitHub Pro, which is free with the GitHub Student Developer Pack.

### Run the tests

```powershell
npm test
```

There are 83 tests: the sentence reader, the permission rules, the reminder scheduler and calendar feed, "needs attention", handoffs and pickup updates, and the whole API end to end. A headless-browser walkthrough and the measurements behind it are written up in [docs/TEST-REPORT.md](docs/TEST-REPORT.md).

---

## How it's built

```
daymate/
├─ web/                      The app (plain HTML, CSS and JavaScript, no build step)
│  ├─ index.html
│  ├─ css/styles.css         The design system: color tokens (light and dark), type, every component
│  ├─ js/
│  │  ├─ main.js, app.js     Start-up, router, shared navigation, event wiring
│  │  ├─ store.js            Picks where data lives: the server, or this device
│  │  ├─ sync.js             Offline: the saved plan, the outbox, and quiet refreshes
│  │  ├─ i18n.js             Dates, times and plurals per region
│  │  ├─ i18n-en.js, -es, -ko  The words, one file per language (a test checks they match)
│  │  ├─ screens/            One file per screen (Today, Add, Family, Week, Connect, Display...)
│  │  ├─ ui/                 Shared pieces: item rows and sheets, templates (html.js), swipe, pull, quick add
│  │  ├─ repo/               local.js (on-device) and remote.js (talks to the API)
│  │  └─ core/               Logic shared with the server (see below)
│  ├─ manifest.webmanifest   Makes it installable (shortcuts, Android share target)
│  └─ sw.js                  Opens offline, shows notifications, receives shared photos
├─ server/                   The backend (Node.js, no framework)
│  ├─ index.js               Starts the server and the background jobs
│  ├─ app.js                 Core routes, security checks, static files
│  ├─ http.js                Small helpers shared by the routes
│  ├─ routes/                handoffs.js ("can you take this?", pickups), connections.js (calendars)
│  ├─ db.js                  SQLite database and every query
│  ├─ auth.js                Sessions, invite codes, rate limiting
│  ├─ permissions.js         Who can see and change what
│  ├─ assistant.js           The Family Memory Assistant (rules + Claude)
│  ├─ push.js, notify.js     Web push (VAPID) and the per-minute reminder scheduler
│  ├─ connections.js         Reads connected calendars and Gmail, makes suggestions
│  ├─ safe-fetch.js          Fetches pasted calendar links safely (no private addresses)
│  ├─ secrets.js             Encrypts calendar links and sign-in tokens
│  └─ ics.js                 The private calendar feed (iCalendar)
├─ test/                     Automated tests (node --test)
├─ docs/                     Blueprint, research, roadmap, audits, connections plan
└─ .github/                  Tests on every push, Pages preview, PR and issue templates
```

`web/js/core/` holds plain JavaScript with no browser or server code: dates, family rules, the sentence readers (English and Korean), the calendar-file reader, "needs attention" and the check-in. Both the app and the server import the same files, so a sentence is understood the same way in both places.

---

## The backend, in plain English

**The server** (`server/app.js`) is a small Node.js program. Every request goes through the same steps:

1. **Security headers.** These tell the browser to only run Daymate's own scripts and to refuse to be framed by other sites.
2. **Origin and app-header check.** Every change must carry the app's own header and come from Daymate's address, so it refuses changes coming from another website. This blocks "cross-site request forgery", where a bad site tries to act on your behalf.
3. **Find the route.** For example, `POST /api/items` means "add an item".
4. **Read the JSON body**, with a size limit.
5. **Who is asking?** It checks the session cookie (below).
6. **Are they allowed?** It checks the permission rules (below).
7. **Do the work** and send back everything this person is allowed to see.

**The database** (`server/db.js`) is SQLite, built into Node, so there is nothing to install. The whole database is one file, `data/daymate.db`. It has four tables: `households`, `members`, `items` and `sessions`. Deleting a household automatically deletes everything that belongs to it ("ON DELETE CASCADE"). All SQL lives in this one file, so moving to Postgres later only touches it.

**Signing in** (`server/auth.js`):

- Creating a family, or joining with an invite code, gives the browser a long random **session token** in an `HttpOnly` cookie. JavaScript on the page can't read that cookie, so a malicious script can't steal it.
- The database stores only a **SHA-256 hash** of the token. If the database ever leaked, the hashes couldn't be used to sign in.
- **Invite codes** look like `K7QP-2M4X`. They skip easily confused characters (0/O, 1/I) so a grandparent can read one over the phone.
- Invite codes are **single-use and expire after 7 days**. Joining is **rate limited** on failures only: per address, per code (ten wrong tries lock the code) and overall, so nobody can guess codes and a family on one Wi-Fi is never locked out by its own success.

**Permissions** (`server/permissions.js`) are checked on the server, so nobody can get around them by editing the app in their browser:

| Access | Sees | Good for |
|---|---|---|
| Everything | The whole family plan; can manage people, export and delete | Parents |
| Pickups and their own tasks | All pickups plus anything they are part of | Grandparents, sitters |
| Just their own plans | Only things they are part of | Kids |

Invite codes and contact details are only shown to parents. Families can never see each other's data; the tests check this.

**The Family Memory Assistant** (`server/assistant.js`):

- **The rules engine** (`web/js/core/understand.js`) is free, instant and works offline. It finds the day ("next Friday", "11/20", "the 14th"), the time ("4:30", "3-5pm", "noon") and vague times it keeps as words ("after school"). It also finds the place, who it is for and who is taking care of it, and decides whether it is an appointment, event, task, reminder or pickup.
- **Claude** (`claude-opus-5-5` at low effort, through the official `@anthropic-ai/sdk`) handles photos and messy sentences in any language when an API key is set. Its answer is held to a strict JSON schema. Server-side refusal fallbacks are on, so a declined request is retried on a suitable model automatically.
- **Both engines** feed the same `buildProposal()` check. Unknown people are dropped, bad dates become blanks, and anything missing becomes a question. Anything inferred (such as AM vs PM) is flagged "Please check". If the AI fails, text falls back to the rules.

**Privacy built in:** separate accounts, server-side permissions, hashed sessions, export (`GET /api/export`) and delete (`DELETE /api/household`), and no data sent anywhere for ads.

### API

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/api/health` | anyone | Is the server up? Is the AI reader on? |
| POST | `/api/households` | anyone | Create a family and sign in as its parent |
| POST | `/api/households/sample` | anyone | Create the sample family (for demos and tests) |
| POST | `/api/join` | anyone | Sign in with an invite code |
| POST | `/api/logout` | anyone | Sign out |
| GET | `/api/me` | member | Everything you're allowed to see |
| PATCH / DELETE | `/api/household` | parent | Rename, change check-in time / delete everything |
| GET | `/api/export` | parent | Download all family data as JSON |
| POST | `/api/members` | parent | Add a person (optionally with an invite) |
| PATCH / DELETE | `/api/members/:id` | parent | Change access / remove a person |
| POST | `/api/members/:id/invite` | parent | Create or show an invite code |
| POST | `/api/items` | member | Add an appointment, event, task, reminder or pickup |
| PATCH / DELETE | `/api/items/:id` | member* | Change, finish or delete (*if allowed) |
| POST | `/api/understand` | member | Sentence → proposals |
| POST | `/api/understand/photo` | member | Photo → proposals (needs the AI reader) |
| GET | `/api/push/key` | anyone | The server's public push key |
| POST | `/api/push/subscribe`, `/api/push/unsubscribe` | member | Turn reminders on or off for this device |
| POST | `/api/push/test` | member | Send yourself a test notification |
| POST | `/api/me/feed` | member | Create or renew your private calendar link |
| GET | `/api/feed/:token.ics` | link holder | Read-only iCalendar feed of what that person may see |
| POST | `/api/logout/all` | member | Sign out on every device |
| PATCH | `/api/me` | member | Your own phone number (shared with your family for pickups) |
| POST / DELETE | `/api/items/:id/ask` | editor | "Can you take this?" to someone / take the question back |
| POST | `/api/items/:id/answer` | the asked person | Yes or no |
| POST | `/api/items/:id/claim` | member | "I'll take it" for something nobody is taking care of |
| POST | `/api/items/:id/pickup` | the driver | On my way, I'm here, Got them |
| POST | `/api/connections/ics` | member | Connect a calendar link (checked before saving) |
| POST | `/api/connections/file` | member | Import a calendar file |
| POST / DELETE | `/api/connections/:id/sync`, `/api/connections/:id` | owner | Check now / disconnect |
| GET | `/api/connect/google/start`, `/callback` | member | Google sign-in (Calendar or Gmail, read-only) |
| POST | `/api/suggestions/:id/accept`, `/dismiss`, `/api/suggestions/accept-all` | owner | Add or skip what Daymate found |

---

## MVP checklist (from the blueprint)

- [x] Create a household
- [x] Invite family members (codes, text message, email; access chosen in plain words)
- [x] Add by typing
- [x] Add by voice (browser speech recognition, with a typing fallback)
- [x] Photograph a flyer or appointment card (AI reader; a labelled sample flyer without a key)
- [x] Review and confirm extracted details (nothing is saved without "Yes, add it")
- [x] See the family schedule
- [x] Add and assign reminders
- [x] Receive notifications: web push to each person's own devices (check-in, 30 minutes before, morning of, day before), in the family's time zone
- [x] View the daily Family Check-In (and hear it read aloud)

**Also built since the MVP:** repeating items ("every Tuesday", "weekdays", "every day"; tick or delete one day without touching the series) and a private calendar link per person for Apple, Google or Outlook. On iPhone, reminders need the app added to the Home Screen first; the app explains this.

### What makes Daymate different

- **"Can you take this?"** Ask another adult (or a child, for their own chores) to take something. They answer with one tap, and you get a notification either way. For one day of a repeating pickup, only that day changes hands. Anything with nobody on it has an **"I'll take it"** button.
- **Needs attention.** Today shows what in the next 7 days has nobody taking care of it, who is down for two things at once, and which questions are still waiting for an answer.
- **The week ahead** (`#/week`): a bar chart of how busy each day is, the open issues, and the plan day by day. On Sunday at 7 PM the parents get it as a notification.
- **Grandparent-first pickups.** The person doing a pickup gets a "Your pickup" card on Today up to 3 hours before: who, where, a countdown, **Directions**, **Call** the parent, and three big steps (**On my way**, **I'm here**, **Got them**) that notify the parents. Everyone sees the progress on the timeline.
- **Works without signal.** In server mode the last plan is saved on the phone. Offline, a calm banner says how old it is, and ticking things off, adding something (read by the on-device rules) and pickup updates are saved and sent when the connection returns. The plan also refreshes itself every minute and when the app comes back to the front.
- **Made for phones.** Swipe a reminder right to finish it or left to move it to tomorrow. Pull down to refresh. Press and hold Add for quick actions (speak, photo, type, paste). Paste what you copied from a school email or group chat. On Android, share a photo or text straight to Daymate, and long-press the app icon for shortcuts.
- **Kitchen display** (`#/display`): any old tablet becomes the family calendar on the wall. Big clock, today, don't forget, tomorrow. It keeps the screen awake, refreshes itself and goes dark at night.
- **Dark mode**, automatic or chosen in Settings, with every color pair measured against WCAG AA.
- **Bring in what you already use** (`#/connect`): Google Calendar, Apple iCloud, Outlook, school and team calendars by private link, a calendar file, and (with Google sign-in turned on) Google Calendar and Gmail in one tap. Each asks permission in plain words first. Daymate checks every 30 minutes and shows "Found 3 new things" on Today; you add them with a tap. Links and tokens are stored encrypted. See [docs/CONNECTIONS-PLAN.md](docs/CONNECTIONS-PLAN.md).
- **English, Spanish and Korean** (한국어), including notifications, voice input, dates, and a Korean sentence reader that works without the AI key.

**Known limits, on purpose:** monthly repeats, two-way calendar sync, and passkeys. The rules engine understands English; other languages use the AI reader. iPhone web apps can't use the Share menu, home-screen widgets or icon shortcuts; those work on Android.

## Where this is going

- [docs/CUSTOMER-RESEARCH.md](docs/CUSTOMER-RESEARCH.md) and [docs/COMPETITIVE-ANALYSIS.md](docs/COMPETITIVE-ANALYSIS.md): who this is for, what the market charges and gets wrong, with sources.
- [docs/UX-AUDIT.md](docs/UX-AUDIT.md) and [docs/TEST-REPORT.md](docs/TEST-REPORT.md): what was checked, what was measured, what is still open.
- [docs/FEATURE-PRIORITIES.md](docs/FEATURE-PRIORITIES.md) and [docs/PRODUCT-ROADMAP.md](docs/PRODUCT-ROADMAP.md): what to build next and what not to build.
- [docs/ARCHITECTURE-DECISIONS.md](docs/ARCHITECTURE-DECISIONS.md): why it is built the way it is.

The next step is the [first customer test](docs/USER-TESTING.md) with 10–20 families on a private HTTPS address.

---
Matthew
leepark@uw.edu
