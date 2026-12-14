# Changelog

## Unreleased

## 1.2.5

- Keep manually drawn arrows and highlighted squares visible through moves and board flips on boards that support right-click annotations.
- Adjust marking opacity in either settings panel. Clear markings on one board or across the current tab.
- Prevent duplicate fog layers, manual arrows, square markings, **Clear markings** buttons, turn cues and clock highlights when board helpers initialize more than once.
- Preserve mirrored arrows such as b4–d3 and keep manual arrows when a quick left-click clears the native layer or occurs before Chess.com finishes drawing the arrow.

## 1.2.4

- Match the floating settings panel more closely to Chess.com, with clearer keyboard focus and aligned section dividers.
- Keep the settings button clear of the Chess.com sidebar and open the panel above it by default. Show color-coded feedback beside the affected setting, and dismiss save confirmations with a smooth transition.
- Add a two-tone turn cue and a brief highlight on your clock. The visual cue works with audio muted and uses a static highlight when reduced motion is enabled.
- Extend player privacy to the current Tournament Games pairing and the Moves tab’s match summary, including projected rating changes. Clocks, scores and time control stay visible.

## 1.2.3

- Add optional per-color numbering of native arrows, with labels near arrow starts and placement adjusted to reduce overlap.
- Restore settings launcher/panel icons when image loading fails.
- Add an optional Hide player information setting: replace names, avatars and ratings beside the board with White and Black while retaining clocks and captured pieces. The preference uses Chrome Sync.
- Render native translucent last-move and selection highlights above Piece Vision Overlay without changing their opacity or the layer of opaque highlights.
- Synchronize fog, arrow numbering, keyboard controls and turn-tick preferences through Chrome Sync, with normalized migration of existing local settings. Floating-panel geometry remains local. Serialize migration and explicit saves through an extension service worker so concurrent settings surfaces cannot overwrite newer choices.

## 1.2.2

- Cancel the selected piece as well as queued premoves with the cancel shortcut.
- Use physical key positions for board coordinates and promotion, independent of keyboard layout.
- Fit the default floating settings panel to its content and compact both settings surfaces.
- Prevent stale shortcut preferences and keyboard focus or Ctrl combinations from triggering unintended moves.
- Share settings layout rules and remove unreachable fog notice code.

## 1.2.1

- Add a floating Chess Board Tools settings panel, opened from the page or toolbar
  popup, with shared settings, keyboard-accessible movement/resizing and locally
  saved geometry. Existing preferences and the toolbar popup remain available.
- Keep colored square annotations visible above Piece Vision Overlay while
  keeping last-move and selection highlights below it.
- Add contribution guidelines and an MIT license, and automate production
  extension builds and configured Chrome Web Store submissions.

## 1.2.0 — 2026-10-26

Changes since 1.1.3:

- Enable coordinate input across Chess.com board routes, including puzzles,
  variants and observed games; select the visible active board independently
  from the primary timer board.
- Cancel the file preview by pressing its letter again without deselecting the
  host piece. Cancel all queued premoves without a Cancel button, including
  during the opponent's turn and with keyboard board control disabled.
- Recognize legacy and suffixed Chess.com primary button classes for move
  confirmation, cancellation and pending-confirmation timing.
- Rename the visual helper to Piece Vision Overlay. Support ongoing Daily
  analysis, named bot routes, Game Review routes and Rated/Daily/Learning
  puzzles, including navigation and review states. Keep Rush/Battle excluded.
- Render pieces above the mask and distinguish squares unseen by both sides
  with darker fog and sparse diagonal stripes.
- Add Auto, Increment and fixed 2/5/10/15/20/30-second tick intervals plus
  0–100% volume. Auto is silent without a known initial time. Frequency changes
  restart timing; volume changes preserve it.
- Fit popup settings and the privacy footer within browser popup height.
- Refresh English/Ukrainian instructions, support and privacy pages; consolidate
  architecture and validation documentation. Remove superseded release plans,
  session reports and internal store-preparation material from the current tree.

The only extension permission remains `storage`; helper injection now matches
all `https://www.chess.com/*` routes. Runtime overlay restrictions still apply.
No dependencies, telemetry or game-history storage were added. Existing
preferences are retained; missing tick options default to Auto and 50% volume.

## 1.1.3

- Restore coordinate entry after completed direct-game pages switch to analysis.
- Support completed observing reviews on direct, live and Daily game URLs.
- Preserve Daily analysis and keep turn ticks disabled in analysis/review.

## 1.1.2

- Make pawns reveal capture diagonals rather than forward movement squares.
- Restore coordinate input on direct human-game URLs and native Daily analysis.
- Add light/dark popup appearance and consistent Chess Board Tools naming.
- Add static support/privacy pages and deterministic runtime packaging.

## 1.1.1

- Reconcile incoming Chrome Sync shortcut changes with delayed popup reads/saves.
- Keep the complete promotion picker above fog.
- Support completed standard-game reviews and coordinate selection highlights.

## 1.1.0

- Add optional keyboard board controls and own-turn sound cues.

Earlier releases and original notes are available in
[GitHub releases](https://github.com/saladin-uzh/chess-board-tools/releases).
