# Competitive analysis

**Last updated:** 2026-11-09
**Method:** Web research (November 2026). Most sources are comparison blogs, some run by competitors, plus app-store listings and library registries. Prices are as reported and should be confirmed on each vendor's site before being quoted to customers. No vendor was contacted.

## 1. The market at a glance

| Product | Form | Price (reported, 2026) | Pricing unit | Strengths | Verified weaknesses |
|---|---|---|---|---|---|
| **Cozi** | App (iOS/Android/web) | Free with ads; Gold ~$39/yr; a Max tier ~$79.99/yr with AI email import | Per household | Market leader, simple, shared lists and recipes | Free tier limited to ~30 days of calendar since 2024 ("bait and switch" complaints); no two-way sync; no data export; US-only date formats; trial only via website ([usecalendara](https://www.usecalendara.com/blog/cozi-review-2026), [getsense](https://getsense.ai/blog/posts/cozi-gold-worth-it-2026), [miiro](https://miiro.app/blog/cozi-alternatives-2026)) |
| **FamilyWall** | App | Free; Premium $7.99/mo or $44.99/yr (cheaper monthly on web) | Per family | Broad: calendar, lists, meals, budget, location | Reports of push notifications not firing, sync delays, crashes, data loss, and a steep learning curve for less tech-savvy members; no end-to-end encryption ([usecalendara](https://www.usecalendara.com/blog/familywall-review-2026), [ourcal](https://ourcal.com/blog/familywall-review)) |
| **TimeTree** | App | Free with ads; Premium ~$4.49/mo or $44.99/yr | **Per user** | Good shared calendar for couples/groups; popular in Japan | Ads; per-user Premium adds up for families; no group plan; sync/stability issues after updates ([ourcal](https://ourcal.com/blog/timetree-app-review), [klubraum](https://klubraum.com/blog/timetree-alternative-for-clubs/)) |
| **OurHome** | App | Free | — | Chores, points and rewards for kids; grocery list; calendar | Chore-first, not schedule-first; fewer independent reviews; one source compares it to a simpler ClassDojo ([littledayout](https://www.littledayout.com/parent-review-ourhome-app-for-home-organisation-and-behaviour-management/)) |
| **Google Calendar** | App/web | Free | — | Everyone has it; reliable; shareable | Not a family tool: under-13s rarely have usable accounts; no assignment or completion tracking; shared calendars move the work rather than remove it ([NestBoard](https://mynestboard.com/blog/google-calendar-for-family), [screenwise](https://screenwiseapp.com/guides/google-calendar-family-sharing)) |
| **Skylight Calendar 2 / Max** | Wall display + app | $299–$320 (15") / ~$570–$630 (27"); Plus ~$79/yr for Magic Import etc. | Per household | Always visible in the kitchen; grandparents don't need to learn an app; AI import of photos/emails | Hardware cost; subscription for the best features; 3-year cost ~$537+ ([cast-hub](https://cast-hub.com/family-calendar-display/), [dinkydash](https://dinkydash.co/hearth-vs-skylight/), [TechCrunch](https://techcrunch.com/2026/01/07/skylight-debuts-calendar-2-to-keep-your-family-organized)) |
| **Hearth** | Wall display + app | ~$699 + required membership ~$9/mo | Per household | Routines, chores and rewards for kids | Highest cost; membership required to set up ([dinkydash](https://dinkydash.co/hearth-vs-skylight/)) |

## 2. Patterns across the market

1. **Pricing is converging on ~$40–45 per year per household** for app-only products. Daymate's blueprint prices ($9.99/mo ≈ $120/yr) are 2.5–3× the market. **Recommendation:** test $3.99/mo or $39/yr for Family, with Family Plus (AI photo and voice reading, calendar feeds) at ~$59/yr. Keep the free tier honest: no 30-day cliff, no ads.
2. **The AI-import race has started.** Cozi Max (email import) and Skylight Plus (Magic Import) both charge for reading flyers and emails. Daymate's photo and voice reading with a *confirmation step* is on-trend and more trustworthy if it never saves unconfirmed dates.
3. **Reliability is the top complaint**, especially notifications and sync. A product that sends the right reminder to the right person every time beats a feature list.
4. **Nobody serves the grandparent well.** Hardware displays are the closest (always visible, no app to learn), but cost hundreds of dollars. An app that works at large text on an old phone, with a code instead of an account, is an open position.
5. **Export, privacy and children's data are weak spots** across the category (no export at Cozi, no E2E at FamilyWall, ads in free tiers). The amended COPPA rule (effective June 2025, compliance by April 2026) requires a written retention policy, a formal security program, and separate parental consent for sharing children's data ([Kirkland](https://www.kirkland.com/publications/kirkland-alert/2025/04/ftc-publishes-coppa-rule), [NatLawReview](https://natlawreview.com/article/amendments-ftc-coppa-rule-now-effect)). A planner that is visibly careful here has a marketing story as well as a legal obligation.

## 3. Where Daymate can win (opportunities)

| Opportunity | Why competitors leave it open | Daymate's position |
|---|---|---|
| **Capture by speaking or photographing, confirmed by a person** | Cozi/Skylight charge for AI import and don't emphasise verification | Built. Make it free to try, paid at volume. |
| **Per-person, per-responsibility reminders** | Most apps notify everyone or no one | Data model already stores who is responsible. Build push now. |
| **Grandparent mode** | Only $300+ hardware serves this | Large text, helper access, code sign-in exist. Add "kitchen display" (full-screen Today on any tablet) later. |
| **One-way calendar feed into Apple/Google** | Cozi has no two-way sync; FamilyWall's sync is Premium and reported flaky | A read-only ICS feed per person is cheap, reliable and lets families keep their calendar. |
| **Honest pricing** | 30-day cliffs, per-user Premium, ads | One household price, no ads, free export. |
| **Children's privacy as a feature** | Weak across the market | Minimal child data, no ads, export/delete, written retention policy. |

## 4. What not to copy

- Meal planners, budgets, photo albums, location sharing (FamilyWall, Skylight): feature bloat that the blueprint explicitly postpones.
- Rewards and points economies (OurHome, Hearth): a different product; adds "another thing to manage".
- Hardware: not for v1. A browser full-screen mode gets most of the value for free.
- Ads: never.

## 5. Reusable technology evaluated

| Need | Candidate | License | Maintenance (npm, Nov 2026) | Verdict |
|---|---|---|---|---|
| Web push (server) | `web-push` 4.0.0 | MPL-2.0 | Published 2026-11-06; 4 deps | **Use.** De-facto standard, VAPID built in. MPL-2.0 is file-level copyleft; fine for a dependency we don't modify. |
| Web push (alt.) | `@pushforge/builder` | MIT | Zero deps, Web Crypto | Good fallback if we move off Node. Not needed now. |
| Recurrence rules | `rrule` 2.8.1 | BSD-3 | Last publish 2023-11 | **Don't add yet.** Weekly repeats are 30 lines of our own code; adopt rrule only if families need complex rules. |
| ICS generation | `ical-generator` 11.1.3 | MIT | Published 2026-11-03 | **Not needed.** The subset we emit (VEVENT, RRULE weekly, DTSTART with TZID) is small and fully specified in RFC 5545; writing it ourselves avoids a dependency and keeps the server zero-framework. |
| AI reading | `@anthropic-ai/sdk` | MIT | Already in use | Keep. |

Platform constraints verified: on iPhone, web push works only after the app is added to the Home Screen (iOS 16.4+), permission must be requested from a user tap, and every push must show a notification or Safari revokes permission ([progressivewebapps.com](https://progressivewebapps.com/background/ios-web-push/), [mobiloud](https://www.mobiloud.com/blog/pwa-push-notifications/)). Daymate's push code must follow all three.
