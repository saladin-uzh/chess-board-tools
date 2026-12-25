# Architecture

Chess Board Tools is a Manifest V3 extension with no build step, production dependencies, or remote code. A small extension
service worker coordinates helper preference storage. `manifest.json` is the source
of truth for injected files and URL matches.

## Modules

Runtime code lives in `src/`. Shared storage code lives in `src/shared/` and
`src/background/`, page entry points and settings surfaces in `src/content/` and
`src/settings/`, and board features in `src/features/`. Keep `manifest.json` at
the extension root and use it to check script paths and load order.

| Files | Responsibility |
| --- | --- |
| `src/shared/settings.js` | Shared selectors, shortcut choices, normalization and worker storage requests |
| `src/background/preferences-worker.js` | Per-key queues for helper preference loads, migration and saves across extension contexts |
| `src/content/content.js` | Confirm/cancel shortcuts; legacy and suffixed Chess.com button classes; premove cancellation fallback |
| `src/settings/toolbar/popup.html`, `src/settings/toolbar/popup.css`, `src/settings/popup.js` | Popup layout, appearance and shortcut settings |
| `src/features/board-assist/assist-popup.js`, `src/features/piece-vision/fog-popup.js` | Synced helper preferences and overlay status |
| `src/settings/settings-view.js`, `src/settings/toolbar/popup-entry.js` | Shared settings markup and toolbar entry point; the popup controllers initialize against either UI root |
| `src/settings/floating-settings.js`, `src/settings/floating-settings-geometry.js` | Isolated-world page panel, local geometry, focus and SPA lifecycle |
| `src/features/board-assist/assist-bridge.js` | Read-only MAIN-world board snapshots for coordinates, clock metadata and premove counts |
| `src/features/board-assist/assist-board.js` | Snapshot validation, square geometry and native pointer-event dispatch |
| `src/features/board-assist/assist-content.js`, `src/features/board-assist/assist.css` | Active visible board selection, coordinate/promotion input and helper lifecycle |
| `src/features/board-assist/assist-timer.js` | Own-turn scheduling and Web Audio ticks |
| `src/features/piece-vision/fog-bridge.js`, `src/features/piece-vision/fog-board.js` | Read-only MAIN-world adapter and restricted standard-board snapshot validation |
| `src/features/piece-vision/fog-visibility.js` | FEN parsing and piece-visibility calculation |
| `src/features/piece-vision/fog-content.js`, `src/features/piece-vision/fog.css` | Overlay lifecycle, selection outlines and rendering layers |
| `src/features/arrows/arrow-board.js`, `src/features/arrows/arrow-content.js`, `src/features/arrows/arrow.css`, `src/features/arrows/arrow-popup.js` | Native SVG arrow reading, per-color numbering, passive labels and synced toggle |
| `src/features/player-privacy/player-content.js`, `src/features/player-privacy/player.css`, `src/features/player-privacy/player-popup.js` | Optional board player identity masking, color labels and synced preference |
| `site/` | Static support/privacy pages deployed by `.github/workflows/pages.yml` |
| `scripts/package-extension.py` | Deterministic runtime ZIP, reference/integrity validation, hashes and provenance |

## Boundaries and behavior

MAIN-world adapters read Chess.com's exposed board API and return JSON via DOM
events. Isolated-world code validates snapshots before using them. Missing or
unstable host state makes the affected helper unavailable. Bridges have no
extension storage access and do not call move-mutation APIs.

Coordinate snapshots are independent of the restricted timer/premove context.
Coordinate input uses the visible active board; timing and premove cancellation
use the primary game board. Input dispatch follows the host's ordinary pointer
path, including its synthetic-event reporting.

The overlay loads across Chess.com for SPA navigation but remains restricted at
runtime: standard bots, analysis, completed reviews, Daily analysis and
Rated/Daily/Learning puzzles. It excludes active human play, Puzzle Rush,
Puzzle Battle, classrooms and variants. Coordinates are not restricted by these
overlay rules. Pieces render above the fog; arrows render above the fog and
native translucent move/selection highlights and manual annotations render above
fog and below pieces. Opaque native highlights retain their original layer.
The native inline opacity convention identifies which highlights to lift;
no host opacity or visibility is changed.

Shortcut, player privacy, overlay, arrow numbering, marking persistence, marking opacity and board-helper preferences use separate
`chrome.storage.sync` keys. The overlay, arrow and board-helper modules send storage
requests to `src/background/preferences-worker.js`. Its per-key queues serialize migration and
explicit saves across tabs and settings surfaces, so a delayed migration cannot
overwrite a later local save. Failed operations do not block subsequent requests;
independent keys can proceed concurrently. The worker accepts only messages from
this extension for the registered helper keys and normalizes all stored values.

The worker migrates normalized legacy local values only when the sync key is
absent. Incoming Sync events invalidate pending read snapshots. Existing sync
values win; local backups are removed after a successful migration or when sync
already has a value. Failed migration writes retain local preferences for retry.
Popup revision tracking prevents stale initial reads or delayed save responses
from overwriting incoming changes. Shortcut and player privacy storage remain independent of this migration queue.
Existing settings are normalized; new tick options default to Auto and 50%.
No stored positions or history are required.

Player privacy hides native avatar and user blocks with CSS and inserts passive
White/Black labels. Native identity data stays intact for restoration. Colors come
from the panel clock or captured-pieces metadata, with validated coordinate-bridge
orientation as a fallback for clockless boards. On live game boards, the active
Tournament Games item and the move tab’s rating summary are matched against both
board-side usernames. The extension masks the matching identities and removes
rating projections from the visible summary. It keeps the native text for
restoration and leaves clocks and scores in place. A mutation observer handles
replacements and reused nodes, and a 500ms refresh runs only while enabled.

Page settings live in a shadow root and reuse the popup controllers and storage
keys. The page panel reads/subscribes to overlay status directly in the isolated
world; toolbar status still uses extension messaging. MAIN-world bridges have no
settings interface. Only the bundled 32px extension icon is web-accessible on
Chess.com. The `chess-open-settings` extension message opens/focuses the panel and
acknowledges `{ opened: true }`; it accepts no settings values.

`floatingSettingsPreferences` stores only local left/top/width/height. Geometry
is bounded to the current viewport, and writes are serialized. Open state stays
in tab memory across SPA navigation and BFCache, and resets on full reload.
The host is restored if page rendering removes it. Settings UI focus suppresses
extension board shortcuts, including events retargeted through the shadow root.

See [English instructions](../README.md), [Ukrainian instructions](../README.uk.md)
and [validation coverage](validation.md) for supported behavior and limits.
