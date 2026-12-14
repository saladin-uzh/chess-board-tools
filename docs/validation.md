# Validation and browser coverage

## 1.2.3 candidate — 8 November 2026

- All 145 Node tests, 13 Python submission tests, JavaScript syntax checks and diff checks passed.
- All 65 local browser fixture checks passed: settings (20), player privacy (14), fog layers (15) and confirmation buttons (16). Chrome APIs and orientation snapshots are mocked in the relevant fixtures.
- Packaging validated all 35 runtime files, ZIP integrity, references, hashes and provenance. The candidate manifest is version 1.2.3.
- All 57 local documentation references resolved. The home, support and privacy pages were checked in a browser; the updated support/privacy views had no horizontal overflow.
- The saved Chrome Web Store draft was verified as English only, with 1,119 characters. Listing publication is separate from saving the draft.
- Full installed-extension service-worker integration, live gameplay, Safari runtime and real two-device synchronization remain unverified for this candidate.

## Player privacy — 8 November 2026

- 145 Node tests passed after integrating the helper storage worker, including opt-in defaults, malformed settings, failed saves, stale reads, sync changes and page lifecycle cleanup.
- All 14 checks in `tests/player-privacy.html` passed in a browser with mocked Chrome APIs and orientation snapshots: identity masking, color changes, panel replacement, clock/capture preservation, restoration and settings synchronization.
- All 20 shared floating-settings browser fixture checks passed with the new control present.
- JavaScript syntax, diff checks, 13 Python submission tests and 35-file candidate packaging passed.
- Live Chess.com DOM inspection covered online lobby, analysis and bot-selection player panels. The new feature has not been tested as an installed extension during live play or between signed-in Chrome devices.

To reproduce the DOM checks, serve the repository locally and open
`tests/player-privacy.html` and `tests/settings-panel.html`.

## Fog highlight layering — 8 November 2026

Live Chess.com analysis inspection confirmed last-move highlights have computed
opacity 0.5, and selection uses a growing-circle pseudo-element with opacity 0.5.
The fix lifts these native translucent highlights above fog without changing opacity;
opaque highlights retain their existing layer. All 124 Node tests and all 15
local browser layer checks passed. Full live extension integration remains untested.

## Helper settings sync — 8 November 2026

- 140 Node tests passed, including legacy migration for every helper key, existing sync precedence, changes during migration, malformed data and storage failures.
- Worker tests use separate client VM contexts and the actual worker to verify queued migrations/saves, late reads, queue recovery and sender/key validation. Two race regressions failed before the fix.
- UI/content tests cover incoming sync changes and delayed reads/saves; local geometry remains separate.
- All 20 floating-settings browser fixture checks passed with mocked Chrome APIs; JavaScript syntax, diff and 32-file packaging checks passed.
- Real synchronization between two signed-in Chrome devices has not been tested.

## Persistent manual board markings

Open `tests/markings.html` and `tests/settings-panel.html` from a local server.
The fixtures cover confirmed native square and arrow markup, retention after
native reset, board flips, separate board sessions, clearing, and updates
between the two settings surfaces with mocked Chrome APIs. On the third board
in `tests/markings.html`, right-click to draw, choose **Simulate native reset**,
then focus **Clear markings** and press Space. The mark should persist through
the reset at 57% opacity, disappear on clear, and reappear on another right-click.
To check clearing by tab, open the fixture in two tabs. Right-click the two
test boards in one tab and one in the other. **Simulate popup clearing current
tab** should clear the two marks in the first tab and display `2`. The mark in
the other tab and the native last-move highlight should remain. A second
clear in the first tab should display `0`.

The marking fixture also checks opposite arrows through repeated flips, native
arrow replacement, removal of the extension SVG, and numbering above arrows
with Piece Vision enabled. It verifies that an overlapping last-move or
king-check marker clears the manual square.

Both local fixtures passed in Safari 27.2 (8 marking checks and 35 settings
checks). The flip check allows for floating-point differences in SVG transforms.

Live Chess.com inspection confirmed native square clearing after a move in
Analysis, native square toggling on the bot board, and native manual square
markup in Game Review, a completed Daily game, Daily Puzzle, and Rated Puzzles.
These inspections cover the site's native gestures.

A temporary installation in Safari 27.2 confirmed that a manual c3 highlight
survived e2–e4 and a board flip in Analysis. The Clear markings button fit the
32px controls column and cleared the manual highlight while leaving the native
last-move highlighting and engine arrow visible. Marking opacity changes
propagated in both directions between the toolbar and floating settings, and
an existing highlight updated in place. Live manual arrow dragging, bot
replies, and active human games were outside this installed Safari check.

## Reproducible local checks

Node.js 18 or newer and Python 3 are sufficient; no dependency installation is
required.

```sh
node --test tests/*.test.cjs
find src -name '*.js' -print0 | xargs -0 -n 1 node --check
git diff --check
python3 scripts/package-extension.py
```

The Node suite mocks DOM and Chrome APIs. It covers shortcuts and focus guards,
legacy/suffixed confirmation classes, preference normalization and save races,
coordinate geometry and board selection, promotion, premove dispatch, route and
snapshot validation, overlay visibility/lifecycle, and tick scheduling/audio.
Package validation checks the 35 runtime files, manifest/popup/CSS references,
ZIP integrity, hashes and provenance. Generated output stays in ignored `build/`.

For a browser DOM regression fixture, serve the repository locally and open
`tests/confirmation-buttons.html`. Its 16 checks use the real `src/shared/settings.js` and
`src/content/content.js`; they do not exercise a Chess.com account or installed extension.

`tests/fog-layers.html` checks the real fog stylesheet against native highlight
markup, including annotation ordering, translucent and opaque highlights, promotion, element
reuse, and overlay removal/reinsertion. On 31 October 2026, all 12 browser checks
and 99 Node tests passed; syntax, diff and package validation also passed.
Live Chess.com analysis DOM inspection confirmed inline `opacity: 0.8` for
right-click annotations, `opacity: 0.5` for last-move highlights, and
`.growing-circle` with `--opacity: 0.5` for selection. The highlight selectors depend on those native inline opacity conventions.
See the current layering checks above for the updated ordering.

For floating settings, open `tests/settings-panel.html` from the same server.
Its 20 checks exercise the real shared settings controllers and panel DOM with
mocked Chrome APIs, including cross-surface updates, delayed/failed saves, focus,
keyboard geometry, SPA navigation and host restoration.

## Unreleased floating settings checks — 28 October 2026

- 104 Node tests passed, including geometry bounds, shadow focus guards, toolbar
  open acknowledgements and stale board-status responses.
- All top-level JavaScript syntax checks and `git diff --check` passed. Candidate
  packaging validated 26 runtime files, including the web-accessible icon.
- The floating-settings fixture passed all 18 checks in Chromium 154. Real pointer
  dragging/resizing, dark/light page tokens, a 280×240 viewport, scrolling and
  geometry restoration after viewport growth were checked separately.
- The existing confirmation-button fixture passed all 16 checks. The toolbar
  popup measured 360×599.7 CSS pixels with its new entry command and unavailable
  board status in the isolated profile.
- An unpacked extension was loaded in a disposable Chromium profile. A locally
  fulfilled `https://www.chess.com/analysis` document verified manifest injection,
  actual Chrome sync/local storage, toolbar-to-page messaging, icon loading,
  preference preservation after reload and independent open state in a second tab.
  This was an isolated integration check, not a live Chess.com account/game test.
- Safari runtime and visual integration for that candidate remain unverified.

## 1.2.0 release checks — 26 October 2026

- 99 Node tests passed.
- Every top-level JavaScript file passed `node --check`; `git diff --check` passed.
- Candidate packaging validated 22 runtime files and ZIP/reference integrity.
- All 16 confirmation-button checks passed in the in-app browser.
- Local Markdown/HTML file references were checked; support pages were inspected
  in the browser.

## Recorded runtime evidence

These are historical checks of the changes included in 1.2.0, not a claim that
every scenario was repeated against the final release package.

- Safari 27.0.1: keyboard entry in analysis and completed reviews; native
  promotion choices and cancellation with both colors and orientations.
- Safari, 13 October 2026: complete keyboard moves in Learning with White and
  flipped Black; next-puzzle overlay lifecycle; Rated/Daily selection; Rush
  keyboard move with no overlay. The owner also confirmed Battle keyboard
  controls and overlay exclusion.
- Safari, 13 October: Esc cleared two premoves during the opponent's turn;
  Space cleared a premove with keyboard board control disabled. Dispatched
  standalone left/right Ctrl events passed; physical modifier-only input was
  unsupported by the automation tool.
- Safari, 13 October: fixed two-second ticks, Auto three-second and Increment
  five-second ticks in a 5+5 bot game, volume gain, mute, hidden-tab silence and
  unknown-time Auto silence. The owner confirmed audible sound. The compact
  dark popup showed all controls and the privacy footer without scrolling.
- Live Chess DOM, 20 October 2026: the updated selector found exactly one
  visible enabled Submit Move button with a suffixed primary class; the cancel
  selector excluded it. This was read-only inspection, not a submitted move.
  The 16-check browser fixture also passed.

## Remaining coverage limits

Real two-device Chrome Sync, physical standalone Ctrl, a complete puzzle
promotion/orientation/review matrix, every fixed tick preset and human-game clock
metadata were not all runtime-tested. The final confirmation selector did not receive a full Safari integration check. No signed macOS App Store or
TestFlight build was validated. Temporary Safari checks do not establish App
Store distribution readiness.

Historical step-by-step plans and session reports remain available in Git
history through commit `6db74ad`; this document replaces them as the current
coverage summary. See [architecture](architecture.md) and [changelog](../CHANGELOG.md).
