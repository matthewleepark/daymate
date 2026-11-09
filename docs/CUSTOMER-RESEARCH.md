# Customer research

**Last updated:** 2026-11-09
**Status of evidence:** No Daymate user interviews have happened yet. Everything below is either (a) published research and surveys, cited, or (b) a hypothesis we need to test in the first family pilot. Each statement is labelled. Nothing in this document is a Daymate user statistic.

## 1. Who we are building for

| Group | Daily problem | What they expect from a planner | Accessibility and context notes |
|---|---|---|---|
| **Parents** (usually one "default" parent) | Carries the family's mental load: knowing, remembering, planning and checking. Information arrives as paper flyers, school emails, group chats and spoken asides. | A single place that captures things with little typing, shows who is doing what, and reduces checking. | Time-poor; uses the phone one-handed while doing something else. |
| **The other parent / guardian** | Wants to help but doesn't know what is coming, so keeps asking. Often not the one who sets the system up. | Clear view of what is happening and what is theirs, without being made to "run" the system. | Will only use what is zero-effort and obviously useful. |
| **Grandparents** | Help with pickups, appointments and childcare. Are told plans by phone or text and may misremember. | Just the plans that involve them, in large type, with the time, place and the child's name. | Many are 65+, with lower vision and dexterity, and less familiarity with app conventions. Evidence below. |
| **Children** | Need to know their own activities and what to bring. Shouldn't see everything. | Their own day, simply. Possibly a small "done" tap. | Under-13s often have no usable account (see Google Calendar gap). Data about them is regulated (COPPA). |
| **Babysitters and other caregivers** | Need activity times and locations on the day they work, nothing more. | A limited view for a limited time, without creating an account they must learn. | Short-term relationship; permissions must be easy to grant and revoke. |

### Evidence for the problem (published)

- **The mental load is real and unevenly shared.** A GreenShield/Ipsos survey of mothers reported that 75% are still primarily responsible for scheduling, even in families that share calendars ([alphamothers summary](https://alphamothers.com/resources/greenshield-ipsos-survey-mothers-mental-load-back-to-school-2026)). A UK vendor survey (Maxie, 2026) reported 44% of parents say the mental load falls mostly on them ([maxie.family](https://maxie.family/blog/how-to-share-family-calendar-iphone-google.html)). Both are press-release or vendor summaries, so treat the exact numbers cautiously; the direction is consistent across sources.
- **A shared calendar moves the work rather than removing it.** Several analyses describe the common failure mode: one person enters events and nobody else checks them ([getsense](https://getsense.ai/blog/posts/the-mental-load-of-family-coordination), [apolosign](https://www.apolosign.com/blogs/discover/family-mental-load-shared-calendar)). This is why Daymate's check-in and per-person reminders matter more than the calendar itself.
- **Children often have no usable account.** Under-13s need a supervised account on Google that most young children never open, and Google Calendar has no way to assign or track completion ([NestBoard](https://mynestboard.com/blog/google-calendar-for-family); vendor source).

### Evidence for designing for older adults (published)

- A 2025 systematic review of age-friendly app design found the essential elements are simplified navigation, enlarged text and touch targets, voice interaction and error-tolerant interfaces ([PMC](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12350549/)).
- A 2024 study with 60 people aged 60+ found a minimum of 14 pt sans-serif text, high contrast and large buttons improve accessibility ([OzCHI 2024](https://outbox.eait.uq.edu.au/uqsville/OzCHI2024/Long%20Papers/Design%20for%20Older%20People%20-%20Improving%20the%20Usability%20of%20Mobile%20Apps%20through%20Targeted%20Design%20Recommendations.pdf)).
- Accessibility features are hard for older adults to find and configure; some adopted them once shown ([mdsoar interview study](https://mdsoar.org/items/f8126765-567c-4808-8359-6d79cd3951a8/full)). Implication: Daymate must be large and high-contrast by default, not behind a setting.

**What this means for Daymate (decisions already taken, kept):** 18 px base text, 3 rem (54 px) buttons, voice input, confirmation before saving, a "Text size" control, plain words instead of settings jargon.

## 2. What each group frustrates about existing apps (published complaints)

| Complaint | Where it shows up | Daymate response |
|---|---|---|
| Paywalls on basics (e.g. Cozi's 30-day calendar limit on the free tier, 2024) | [usecalendara](https://www.usecalendara.com/blog/cozi-review-2026) | One household price, no per-feature traps. |
| Per-person pricing (TimeTree Premium is per user) | [ourcal](https://ourcal.com/blog/timetree-app-review) | One subscription per family. |
| Notifications that don't fire, sync delays, crashes (FamilyWall) | [usecalendara](https://www.usecalendara.com/blog/familywall-review-2026) | Reliability over features; keep the data model small. |
| Steep learning curve for less tech-savvy family members (FamilyWall) | [usecalendara](https://www.usecalendara.com/blog/familywall-review-2026) | Three tabs, one Add button, same navigation everywhere. |
| No data export (Cozi) | [miiro](https://miiro.app/blog/cozi-alternatives-2026) | Export and delete are built in. |
| US-only date formats, sync problems (Cozi) | [kimola report](https://kimola.com/reports/master-family-scheduling-with-our-in-depth-cozi-calendar-report-app-store-us-141747) | Locale-aware dates/times and week start from day one. |
| Ads in the free tier (TimeTree, Cozi free) | [toolfinder](https://toolfinder.net/tool/timetree) | No ads, ever; children's data is never used for advertising. |
| Hardware calendars cost $300–$700 plus subscriptions (Skylight, Hearth) | [dinkydash](https://dinkydash.co/hearth-vs-skylight/) | Works on the phones people already own. A "kitchen display" mode on any old tablet is a cheap future win. |

## 3. Hypotheses to test in the pilot (not yet evidence)

H1. A grandparent given only an invite code can open Daymate and find today's pickup in under 60 seconds without help.
H2. Parents will prefer speaking over typing for at least half of entries once they trust the confirmation step.
H3. The daily check-in (read aloud) is the feature most likely to make the *second* parent open the app.
H4. Families will add a photo of a flyer within the first week if the result needs at most one correction.
H5. Per-person reminders ("Grandma, pickup in 30 minutes") reduce "did you remember?" messages between adults.
H6. Children aged 8–12 will use a "my day" view if it has at most three things on it.

Each hypothesis maps to a task in `USER-TESTING.md`. Success thresholds are set there.

## 4. What would make a family use Daymate every week (hypotheses)

1. It is the fastest way to get a thing off your mind: under 15 seconds from "I just heard about it" to "it is captured and someone owns it".
2. The right person is reminded at the right time, without everyone being spammed.
3. Nothing silently goes wrong: every date and time was confirmed by a person.
4. It already works with the calendar they have (one-way feed into Apple or Google Calendar), so they don't keep two systems.
5. It is cheap for the whole household and honest about privacy.

## 5. What would make them recommend it (hypotheses)

A parent recommends an app when it visibly took something off their plate, and when their *least* technical family member could use it. Both are measurable in the pilot: "did anyone else in your family use it this week?" and "did it save you a reminder text?"

## 6. Research still needed

- 10–20 moderated sessions following `USER-TESTING.md`, with at least 4 grandparents and 2 caregivers.
- A diary-style question for one week: "what fell through the cracks this week and where was that information?"
- Pull 2025–2026 App Store and Google Play reviews for Cozi, FamilyWall and TimeTree filtered for "notification", "recurring", "grandparent", "sync" to replace the secondary sources above with first-hand complaints.
