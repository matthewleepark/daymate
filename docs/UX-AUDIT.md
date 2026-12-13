# UX audit

**Last updated:** 2026-11-09
**Method:** Walked every screen in headless Microsoft Edge at 390×844 (phone, 2× scale), 1440×900 (desktop) and at the largest text setting, in English and Spanish, in both server mode and on-device mode. 49 screenshots were taken across five scripted flows (set-up, add by typing, add with questions, repeats, settings). Colour contrast was computed with a WCAG 2.x relative-luminance script over every foreground/background pair in `web/css/styles.css`. No real users were involved; see `USER-TESTING.md` for the pilot that must follow.

**Reviewer stance:** evaluated as if the blueprint did not exist. "Would a parent, a grandparent and a sitter each get what they need in under a minute?"

## 1. Summary

| Area | Verdict |
|---|---|
| Navigation | Good. Four fixed tabs on phones, a sidebar on desktop, same labels everywhere. Add is the only accent button. |
| Readability | Good. 18 px body text, Atkinson Hyperlegible, large headings. All text pairs ≥ 4.5:1. |
| Capture flow | Good. Three input choices with example sentences; one question at a time; nothing saved without "Yes, add it". |
| Repeating items | Fixed this round. Weekly chores flooded the Reminders list (see 3.1). |
| Focus visibility | Fixed this round. The ring was nearly invisible on dark primary buttons (see 3.2). |
| Largest text size | Usable, but the Today header takes a whole phone screen (see 3.3). |
| Error noise | One avoidable console error on every cold start (see 3.5). |

## 2. Per-screen walkthrough

### Welcome
Three choices, in order of commitment: **Get started**, **I already have an account**, **Explore a sample family**. Language picker is top right and labelled with the language name, not a flag. Illustration is decorative and `aria-hidden`. Nothing to change.

### Family setup (2 steps)
Step indicator reads "Step 2 of 2" with two filled bars. Adding a person is a sheet with a name and a role; roles are plain words (Parent, Child, Grandparent, Caregiver). The invite step explains in one sentence that invited people "get their own login and only see what you choose" and offers to skip. Good. **Minor:** the "Invite" button sits inside the person card at the far right, 47 px tall; still above the 44 px floor.

### Today
Greeting, check-in card with **Listen** first, timeline with Now/Next tags, "Don't forget" list. The new reminders nudge card ("Want a nudge?") has a primary "Turn on reminders" and a quiet "Not now" and disappears once answered. On desktop the check-in moves to a right column so the timeline stays on top. Good.

### Add something
Example sentences under each option teach the format without a tutorial. The confirm card shows kind, title, when (now including "Every Thursday"), where, who it's for, who's taking care of it, then "What I heard" so people can compare. Guesses are tagged "Please check". **Minor:** the toast from a previous action ("Nice. Marked as done.") stays visible after navigating to Add; it times out, but a toast should not outlive the screen it was about.

### Family
Week strip with dots on days that have plans; one card per person with their plans; "With Sarah" / "Picking up Emma, Leo" explains the relationship from that person's point of view. **Observation:** parents' cards can get long (Sarah shows reminders plus events); children's cards are the shortest, which is right for them.

### Reminders
Grouped Still to do / Today / Tomorrow / Coming up / Anytime / Done. Tap the circle to mark done, with Undo. **Defect found and fixed:** see 3.1.

### Settings sheet (the "you" button)
Text size, language, reminders on/off, calendar link, use on another device, privacy (export, delete, sign out everywhere). Long, but each section has a heading and one button. Fine for a sheet that is visited rarely.

### Helper and child views
Checked through the API and permission tests rather than screenshots: a grandparent sees only pickups they do and items they are part of; a child sees only their own. The screens render the same layout with fewer cards, so there is nothing new to learn.

## 3. Findings

### 3.1 Repeating chores flooded "Coming up" (fixed)
"Take out the bins every Monday" produced eight rows under Coming up (Nov 16 through Jan 4), burying the one-off "Buy a present for Mia's party". Fix: Coming up now shows only the next occurrence of each series; the repeat icon on the row signals there are more. After the fix the group reads "Coming up 2". Today and Tomorrow still show every occurrence that falls on those days, which is what people expect.

### 3.2 Focus ring invisible on dark buttons (fixed)
Measured contrast of the focus colour `#2f6b5a` against the primary button `#2e3430` is **2.04:1**, and against the listening microphone `#4e6e55` it is **1.09:1**. WCAG 2.2 criterion 2.4.11 wants a 3:1 change. Keyboard and switch users cannot see where they are when focus lands on "Yes, add it". Fix applied: the global `:focus-visible` rule now draws a light 3 px ring (paper) inside the green outline, so the focus indicator has a light gap against dark surfaces and passes 3:1 on every background.

### 3.3 Largest text setting (fixed 2026-12-12)
Fix applied: at the two larger sizes page titles are capped at about two lines, and at the largest size the hint under the title is hidden, so the first plan is on the first screen.

At the largest setting the Today header ("Monday, November 9 / Good afternoon, Sarah! / Here's your family's day.") fills the screen above the fold; the first plan is below it. Recommended: at the two largest sizes, drop the subtitle and cap the greeting at two lines. Also worth asking real low-vision users whether they want the greeting at all.

### 3.4 Contrast measurements
All text pairs pass 4.5:1. Lowest text pairs: check-in title on its green background 4.58:1, sand labels on sand background 4.93:1, dark-green eyebrows 5.14:1. Input, secondary-button and check-ring borders are 3.08–3.36:1 after this round's `--border` change, passing the 3:1 non-text rule. Remaining sub-3:1 pairs are decorative only: hairlines between rows, the step bar track, the sheet handle, card accent stripes and the assistant icon tile. None of these carries meaning on its own.

### 3.5 Harmless but noisy 401 on cold start (fixed 2026-12-12)
Fix applied: `GET /api/me` now answers `{ snapshot: null }` when nobody is signed in. A fresh device loads with no console errors.

A fresh browser asks `GET /api/me` before knowing whether this device is signed in, and the browser logs the 401 as an error. Not visible to users. Fix: skip the call when the device has never been in server mode.

### 3.6 Toast outlives its screen (fixed 2026-12-12)
Fix applied: changing screens clears the toast, except one that still offers Undo.

See Add something above. Fix: clear the toast on route change unless its Undo is still valid.

### 3.7 Considered and left alone
- **Four tabs plus a floating Add** is one more control than the blueprint's "three tabs". Add is the most used action and benefits from being under the thumb; keep it.
- **Serif headings (Fraunces)** are decorative, but body and UI text is sans. Headings at 34–44 px remain legible.
- **Spanish** fits every button at phone width without truncation; "Usar Daymate en otro dispositivo" wraps to two lines by design.

## 4. Accessibility checklist (WCAG 2.2 AA, self-assessed)

| Criterion | Status | Note |
|---|---|---|
| 1.4.3 Text contrast | Pass | Measured, see 3.4 |
| 1.4.11 Non-text contrast | Pass | Borders fixed this round |
| 1.4.4 Resize text | Pass | Text size control plus browser zoom; no horizontal scroll at 390 px |
| 2.1.1 Keyboard | Pass | All actions are buttons or links; sheets are `<dialog>`; skip link to content |
| 2.4.7 / 2.4.11 Focus visible | Pass | Fixed this round, see 3.2 |
| 2.5.8 Target size | Pass | Smallest target measured 44 px (week-strip days) |
| 3.3.1 Error identification | Pass | Setup shows inline error text; join explains refusals in plain words |
| 4.1.3 Status messages | Pass | Toast uses `role="status"`; screen changes move focus to the heading |
| 1.3.1 Info and relationships | Partial | Groups use `aria-labelledby`; the confirm card's label/value pairs are visual only. Consider a `<dl>`. |
| Screen reader pass | **Not done** | Needs a VoiceOver and TalkBack session on a real device |

## 5. What to test with people (feeds USER-TESTING.md)
1. Does a grandparent understand "Turn on reminders" is about their phone, not the family?
2. Does anyone look for a "calendar view" and miss the week strip on Family?
3. Is "Who's taking care of it: Nobody yet" read as a problem or as fine?
4. Do people notice the repeat icon, or assume "Take out the bins" is one-off?
