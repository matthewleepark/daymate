# Product roadmap

**Last updated:** 2026-11-09
**Status:** Proposal. Nothing beyond "Now" is committed. Dates are targets for a one-person team working part time; adjust after the pilot.

## Where we are

The MVP from the blueprint is built and tested: household creation, invites with plain-language access levels, add by typing, speaking or photo, confirmation before saving, family schedule, assigned reminders, per-person push notifications, the daily check-in, repeating items and a private calendar feed. Fifty automated tests pass. No real family has used it yet. That is the single most important gap, and the roadmap is organised around closing it.

## Guiding principles (unchanged)
1. The least technical family member sets the bar.
2. Nothing is saved without a person confirming it.
3. The right person gets the reminder; nobody else gets spammed.
4. Families keep their existing calendar; Daymate feeds it.
5. One household price, no ads, export and delete always available.

## Now (November 2026): get ready for real families
Goal: a private pilot can start.
- Fix the large-text header (FEATURE-PRIORITIES C4). The focus ring (C1) and the repeat flood in Reminders were fixed on 2026-11-09.
- One screen-reader session on a phone (C2).
- Stand up a private HTTPS staging URL (C3). **Needs owner approval**; a free tier on a small host is enough. No public listing.
- Recruit 10–20 families per `USER-TESTING.md`, including at least four grandparents and two caregivers.
- Instrument nothing. Take notes by hand; the pilot is moderated.

Exit: 8 of 10 families finish setup and add a first item with no help (success threshold already in USER-TESTING.md).

## Done on 2026-11-28 (pulled forward from Next)
Handoffs ("Can you take this?" and "I'll take it"), Needs attention and The week ahead with a Sunday preview, the grandparent pickup card with status updates, offline support, kitchen display mode, Android share target and shortcuts, swipe and pull gestures, quick add and paste, and dark mode. These target the "second adult opens it without being asked" goal directly, so the pilot can now measure them.

## Next (December 2026 – January 2027): make it stick
Goal: the second adult in the family opens Daymate without being asked.
- **Reminder timing choices** per item and per person (H2).
- **Note kind** for status sentences (H4).
- **Monthly and every-other-week repeats** (H6).
- Parser additions driven only by sentences pilot families actually said.
- Spanish copy reviewed by a native speaker.

Measures (from pilot notes, not analytics): items added per family per week; share of items with a responsible person; "did it save you a reminder text?" answers.

## Later (February – April 2027): trust and payment
Goal: a family would pay, and we can take the money responsibly.
- **Passkeys** for managers alongside codes (H3).
- **Written retention and children's-data policy**, plus the export formats (M5). Required anyway under the amended COPPA rule.
- **Pricing test**: Free (one household, no AI reading), Family at about $39/year, Family Plus at about $59/year with AI photo reading, calendar feeds and the display mode. Annual only at first, per the blueprint's own caution.
- **Right-to-left layout** and a third language chosen from pilot demand (M4).
- Move the scheduler to a single worker if a second server instance is ever needed (ARCHITECTURE-DECISIONS ADR-10).

## Not planned
Two-way calendar sync, meal planning, chore rewards, native apps, ads, social features. See FEATURE-PRIORITIES §5 for the reasons.

## Risks
| Risk | Mitigation |
|---|---|
| iPhone users never install to the Home Screen, so push never works for them | The nudge card already explains the step; measure in the pilot; consider an SMS fallback only if the data says so |
| Families enter nothing after week one | The check-in and per-person reminders are the hook; if they do not bring people back, the product is a calendar and should be judged as one |
| AI reading costs more than families pay | Caps per household are in place; AI stays in the paid tier |
| Solo-maintainer bus factor | Plain code, no framework, documented decisions, tests that describe behaviour in plain sentences |

## How this roadmap changes
After the pilot, rewrite "Next" from the notes. Anything in "Later" that no family asked for moves to "Not planned".
