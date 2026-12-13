## What changed

<!-- One or two sentences a family member could understand. -->

## Why

<!-- The problem this solves, or the user request it comes from. -->

## How to try it

1. `npm start`, open http://localhost:3000
2. <!-- the screen and the taps -->

## Checklist

- [ ] `npm test` passes
- [ ] New text is in all three languages: `web/js/i18n-en.js`, `i18n-es.js`, `i18n-ko.js` (the i18n test checks this)
- [ ] New repo methods exist in both `repo/remote.js` and `repo/local.js` (and in `sync.js` if they should work offline)
- [ ] Permissions are checked on the server, not only hidden in the app
- [ ] Looks right on a phone and in dark mode
- [ ] Nothing is added to a family's plan without a person confirming it
- [ ] New files are listed in `web/sw.js` (and the cache version is bumped)
- [ ] Docs and the vault changelog are updated
