# Connections plan: bringing in calendars and email

**Last updated:** 2026-11-28
**Goal:** a family should never have to type something into Daymate that already exists in a calendar or an email. Daymate notices it, asks once, and suggests it. Nothing goes into the family plan without a yes.

## 1. What a web app can and can't do

| Wish | Possible in a web app (today's Daymate)? | How |
|---|---|---|
| See which apps are installed on the phone | **No.** Browsers block it for privacy. | Daymate guesses the phone type from the browser (iPhone → Apple Calendar first) and says it is only a guess. |
| Read the phone's own calendar | **No.** | Needs the native app (phase 3). |
| Read Google Calendar | **Yes**, with the person's permission | Google sign-in (OAuth, read-only), or Google's "secret address in iCal format" link with no setup. |
| Read Apple iCloud Calendar | **Yes**, via a shared calendar link | iPhone Calendar → ⓘ → Public Calendar → Share Link. (Private CalDAV access needs an app-specific password; planned for phase 2.) |
| Read Outlook / Microsoft 365 | **Yes**, via a published calendar link | Outlook on the web → Shared calendars → Publish. (Microsoft sign-in is phase 2.) |
| Read school and team calendars | **Yes** | Any .ics or webcal link, or a downloaded .ics file. |
| Read Gmail | **Yes**, with permission | Google sign-in with read-only Gmail. Google requires a security review before this scope can be offered to the public; until then it works for up to 100 test users. |
| Read Apple Mail / other mail | **No** | Forwarding to a Daymate address (phase 2) or pasting into Add (built). |

## 2. Built now (phase 1)

**The Connect screen** (`#/connect`, also from Today, Settings and the end of family setup):
1. A phone guess: "This looks like an iPhone, so Apple Calendar is probably where your plans are. Daymate can't see the apps on your phone, so you choose."
2. Source cards in the likely order: Google Calendar, Apple Calendar, Outlook, Gmail, school or team calendar, a calendar file, and "The calendar on this phone (coming with the app)".
3. **A permission sheet before anything happens**, in plain words: Daymate will read the next 60 days, suggest things, check every 30 minutes. It will never change or delete anything, share it beyond what you add, send email, or use it for ads.
4. Then the provider's own way in: Google's permission screen (when sign-in is configured), or numbered steps to copy a private link, or a file picker.

**After connecting:** Daymate checks each source every 30 minutes. New events become **suggestions**: a "Found 3 new things" card on Today, a review sheet with Add / Change before adding / Not this / Add all, and a push notification. The sentence reader looks at each event title to guess the kind and the person ("Emma dentist" becomes an appointment for Emma). Things already in the plan, things already waiting, and things already added or dismissed are never suggested again.

**Privacy and safety:** each connection belongs to one person and only they see its suggestions. Links and Google tokens are encrypted at rest (AES-256-GCM, key in `data/secret.key`). Pasted links can't reach private network addresses (SSRF protection with DNS pinning). Daymate's own calendar feed is never imported back.

**Turning on one-tap Google (for whoever runs the server):**
1. In Google Cloud Console, create a project, enable the Google Calendar API (and the Gmail API for email).
2. OAuth consent screen: External, add the scopes `calendar.readonly` and `gmail.readonly`, add yourself and family members as test users.
3. Credentials → OAuth client ID → Web application. Authorized redirect URI: `https://YOUR-ADDRESS/api/connect/google/callback` (or `http://localhost:3000/api/connect/google/callback` for testing).
4. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` and restart. The startup message says "Google sign-in: on".
Google sign-in is free. No other paid service is used.

## 3. Phase 2 (server, next)

- Microsoft sign-in (Graph, `Calendars.Read`) for one-tap Outlook.
- iCloud private calendars over CalDAV with an app-specific password.
- A family email address (e.g. `parks@in.daymate.app`) that school emails can be forwarded to; needs inbound mail hosting and a privacy review.
- "This changed" suggestions when a connected event moves after it was added.

## 4. Phase 3 (the native app): the phone's own calendar

Wrap the same web app with Capacitor for iPhone and Android. This adds:
- **The phone's calendar** through EventKit (iOS) and CalendarContract (Android), with the system's own permission prompt ("Daymate would like to access your calendars"). This reads every account on the phone at once: iCloud, Google, Exchange, school subscriptions.
- **A real Share menu entry** on iPhone ("Share to Daymate" from Mail, Messages, Photos).
- **Widgets and Live Activities** (pickup countdown on the lock screen).
The suggestion engine stays the same; the native layer only adds sources.

## 5. How we will know it works

- Share of families who connect at least one source in their first week.
- Suggestions added vs dismissed (target: most suggestions are added; too many dismissals means the reader guesses badly).
- Items created by typing per family per week should fall once a calendar is connected.
