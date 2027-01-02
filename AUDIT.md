# Nova UI audit — recent additions

Working notes for an audit of the Nova UI additions in
`git diff f77476f3..0960f141` (`NBOSP/js/libraries/os.nova-ui/`, the global
scrollbars, the emoji data generator, their gallery section, tests and docs).
Each item is read, screenshotted, checked for accessibility and checked
against the docs. A bug is reproduced before it is fixed; one fix, its test
and its docs go in one commit on `main`.

An earlier audit file (`AUDIT.md`, the end-to-end kit audit) was removed from
`main` in `e29583f6`; this file is new and only covers the additions above.

Screenshots are kept out of the repository. They come from
`NBOSP/tools/novaui-screenshots.mjs` and from a Playwright harness outside
the repo (plain Chromium with stubs, tight crops at deviceScaleFactor 3 or
more).

## Baseline

Targeted tests before any change, on `e29583f6` (Node 24.24, `npm ci`,
`node build-apps.mjs`):

```
npx vitest run tests/platform/core/nova-ui tests/tools/novaui tests/docs.test.js
```

Result: **10 files passed, 966 tests passed, 0 failed** with
`NOVA_CHROMIUM` pointing at a Chromium (the Playwright cache build 143).
Without it the eight find-bar tests in `nova-ui-find.chromium.test.js` are
skipped: 9 files passed, 1 skipped, 958 passed, 8 skipped.

`npm ci` and `node build-apps.mjs` rewrite tracked build output locally:
`js/apps/novaapp-manifest.json` (cache keys) and the vendored
`os.nova-charts/nova-charts.js`. They are restored and never committed. A
third local change after `npm ci` is a finding (N1 below): the install
regenerates `js/libraries/THIRD-PARTY-NOTICES.md` and drops the
`unicode-emoji-json` notice the scope added by hand.

Every test run was preceded and followed by `git stash list` and
`git status`: no stash was ever created.

## Checklist

Columns are ticked separately: **code** read, **shots** screenshotted and
looked at, **a11y** keyboard, focus, ARIA and contrast checked, **docs**
checked against the source.

| Item | Code | Shots | A11y | Docs | Notes |
|---|---|---|---|---|---|
| 1. Split handle (centring, 1px seam, hover/active) | | | | | |
| 2. Global scrollbars and `data-nova-native-scrollbar` opt-out (style.css, nova-ui.css, store app) | | | | | |
| 3. `nova-sheet` detents and grabber, sheet z-index | | | | | |
| 4. `nova-carousel` including mouse drag | | | | | |
| 5. `nova-hotkey-recorder` | | | | | |
| 6. `nova-emoji-picker` and `tools/generate-emoji-data.mjs` | | | | | |
| 7. `nova-index-scrubber` | | | | | |
| 8. `nova-fab` | | | | | |
| 9. Gallery section, tests, docs, third-party notice, forced-state change in `nova-ui.test.js` | | | | | |
| Known issue: "Searching…" vs "1/1" assertion fails under load | | | | | |
| Known issue: uncommitted work ended up in a git stash | | | | | |

## Findings

Status is one of: open, fixed (commit), unconfirmed, left alone (why).
Unfixed security issues carry only an id, the component and
"security, open".

| Id | Severity | Component | File:line | How reproduced | Status |
|---|---|---|---|---|---|
| — | | | | | none yet |

## Decisions and notes

- (none yet)

## Not verified

- (filled in at the end)

## Next step

Install dependencies, build the apps, run the targeted tests for the
baseline, then start with item 1 (split handle).
