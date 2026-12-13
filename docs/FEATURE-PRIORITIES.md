# Feature priorities

**Last updated:** 2026-11-09
**Scoring.** Each candidate is scored 1 to 5 on customer impact, how often the problem occurs, ease of use for the least technical family member, accessibility benefit, competitive differentiation, technical feasibility, low development cost, and privacy and security safety. The total (max 40) is a guide, not a verdict. The evidence column says whether the need comes from published research (R), from this project's own testing (T) or is a hypothesis (H). No Daymate user data exists yet.

## 0. Built on 2026-11-28

| Was | Feature | Notes |
|---|---|---|
| new | "Can you take this?" handoffs and "I'll take it" | Push to the person asked and back to the asker; one day of a repeat changes hands on its own |
| new | Needs attention (unowned, clashes, waiting) and The week ahead | Shared logic in `web/js/core/attention.js`; Sunday 7 PM preview for parents |
| new | Pickup card with Directions, Call and On my way / I'm here / Got them | Parents notified at each step; family-visible phone numbers |
| new | Offline: saved plan, outbox, quiet refresh | See ADR-14 |
| H1 | Kitchen display mode | Wake lock, auto-refresh, dark at night |
| H5 | Share to Daymate (Android) and app shortcuts | iPhone web apps can't receive shares; "Paste what you copied" covers it there |
| new | Swipe to finish or move to tomorrow, pull to refresh, press-and-hold Add, paste to add | Every gesture has a button that does the same |
| new | Dark mode | Auto, Light or Dark in Settings |

## 1. Critical (before the pilot)

| # | Improvement | Problem it solves | Who | Score | Evidence | Size |
|---|---|---|---|---:|---|---|
| C1 | **Visible focus ring on dark buttons** (done 2026-11-09) | Keyboard and switch users could not see focus on "Yes, add it" (2.04:1) | Anyone not using touch | 33 | T (measured) | done |
| C2 | **Screen-reader pass** (VoiceOver, TalkBack) | The confirm card's label and value pairs are visual only; nothing has been listened to | Low-vision parents and grandparents | 32 | R | half a day |
| C3 | **Private HTTPS staging URL** | Push, Home Screen install and secure cookies cannot be tested on localhost | Every pilot family | 34 | T | needs owner approval; free tier likely |
| C4 | **Shorter Today header at large text** (done 2026-12-12) | At the largest size the greeting fills the screen above the first plan | Low-vision users | 28 | T (screenshot) | 1 hour |

## 2. High value (next)

| # | Feature | Problem | Who | Score | Evidence | Size |
|---|---|---|---|---:|---|---|
| H1 | **Kitchen display mode**: full-screen Today that refreshes, large type, no chrome, on any old tablet | Hardware calendars cost $300 to $700 to put the plan where the family walks past it | Whole household, especially grandparents | 33 | R (Skylight and Hearth pricing and complaints) | 1 day |
| H2 | **Reminder timing choices** per item and per person (30 min before, morning of, day before, off) | Blueprint and competitor complaints both say notifications must be controllable, not spam | Responsible adults | 31 | R, blueprint §8 | 1 day; the data model already has the moments |
| H3 | **Passkeys alongside codes** | Long-lived device sessions are the weakest link; codes are fine for joining, not for re-authentication | Parents (managers) | 29 | R (security audit) | 2 to 3 days with WebAuthn; no new service |
| H4 | **"Note" kind** (no time, no action: "Emma is sick, no school tomorrow") | The reader turns status sentences into events with awkward titles | Parents | 26 | T (parser check) | half a day |
| H5 | **Share a flyer from the phone's share sheet** (Web Share Target) | Photos and school emails arrive in other apps; opening Daymate and re-picking is three extra steps | Parents | 30 | R (AI-import trend) | 1 day; manifest `share_target` plus a route |
| H6 | **Monthly repeats and every other week** | Piano every other week, rent on the 1st | Parents | 24 | H | 1 day in `dates.js` plus ICS RRULE |

## 3. Medium

| # | Feature | Notes | Score |
|---|---|---|---:|
| M1 | Clear the toast on navigation (done 2026-12-12) | Polish; UX-AUDIT 3.6 | 22 |
| M2 | Silent sign-in probe (no 401 in the console) (done 2026-12-12) | Developer hygiene; UX-AUDIT 3.5 | 18 |
| M3 | Email or SMS invite delivery | Today the parent copies the code and sends it. Fine for the pilot; a provider adds cost and a privacy review | 23 |
| M4 | Right-to-left layout | Blueprint §9. CSS logical properties are already used; needs a test language and mirrored icons | 22 |
| M5 | Export as ICS and CSV as well as JSON | Portability promise; cheap once ICS exists | 20 |
| M6 | Child "my day" view with at most three items | Hypothesis H6 in CUSTOMER-RESEARCH; test before building | 21 |

## 4. Experimental (test the idea cheaply first)

| # | Idea | Why it might matter | Why wait |
|---|---|---|---|
| E1 | Read school emails forwarded to a family address | Cozi Max and Skylight charge for this; email is the largest source of information | Needs mail infrastructure, strong injection defences, and consent language for children's data |
| E2 | Weekly "what fell through the cracks?" prompt | Turns the diary question from CUSTOMER-RESEARCH into product feedback | Could feel like nagging; ask it in the pilot first |
| E3 | Voice check-in on smart speakers | Grandparents already talk to speakers | Platform accounts and review processes; large |
| E4 | Location-aware pickup nudges | "You are 20 minutes from school and pickup is in 25" | Location data about children is high-risk under COPPA; only with explicit opt-in and never stored |

## 5. Do not build

| Idea | Reason |
|---|---|
| Meal planning, budgets, recipes, photo albums | The feature bloat FamilyWall and Cozi are criticised for; a different product |
| Points, rewards and chore economies | OurHome and Hearth do this; it adds "another thing to manage" |
| Two-way calendar sync | Conflict handling is where competitors earn their worst reviews; the one-way feed covers the real need |
| Ads, or a free tier that stops working after 30 days | The clearest complaints in the market are about exactly this |
| Social features, forums, AI parenting advice | Out of scope by blueprint and by judgement; liability and moderation cost |
| Native iOS and Android apps for v1 | The PWA already installs, pushes and works offline; native doubles the surface for no new capability yet |
| Storing children's birth dates, photos or school names beyond what a plan needs | Data minimisation; COPPA retention rules |

## 6. Blueprint ideas changed or rejected, and why
- **$9.99 and $14.99 per month** becomes a test of about $39 per year for Family and about $59 per year for Family Plus. The market is $40 to $45 per household per year (COMPETITIVE-ANALYSIS §2).
- **"Three tabs"** becomes four tabs plus the Add button. Add deserves to be the thumb's default target.
- **Email and SMS invites in v1** become codes first. Delivery providers cost money and need a privacy review; the pilot can copy and paste.
- **Encrypted at rest** is met for now by the server's disk encryption and file permissions. Field-level encryption would break search and the ICS feed; revisit if we host for many families.
