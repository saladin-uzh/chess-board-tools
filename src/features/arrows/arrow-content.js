(() => {
  "use strict";
  if (globalThis.ChessMarkingActions) return;

  const { loadSyncedPreferences, ARROW_STORAGE_KEY, normalizeArrows,
    PERSISTENT_MARKINGS_KEY, normalizePersistentMarkings,
    MARKING_OPACITY_KEY, normalizeMarkingOpacity } = globalThis.ChessConfirmMoveSettings;
  const { BoardMarkingView, OWN_UI } = globalThis.ChessBoardMarkingView;
  const OWN_LAYERS = `.chess-arrow-numbers, .chess-fog-overlay, ${OWN_UI}`;
  const markings = new Map();
  let gestureBoard = null;
  let opacity = normalizeMarkingOpacity(null);
  let opacityRevision = 0;
  let persistMarkings = false;
  let persistenceRevision = 0;
  let enabled = false;
  let revision = 0;
  let frame = null;
  const observers = new Map();
  const sizes = new Map();
  function schedule() {
    if (frame === null) frame = requestAnimationFrame(update);
  }
  function detach(board) {
    markings.get(board)?.reset();
    markings.delete(board);
    if (gestureBoard === board) gestureBoard = null;
    observers.get(board)?.disconnect();
    observers.delete(board);
    sizes.get(board)?.disconnect();
    sizes.delete(board);
    board.querySelector(":scope > .chess-arrow-numbers")?.remove();
  }
  function update() {
    frame = null;
    const boards = [...document.querySelectorAll("wc-chess-board")];
    for (const board of observers.keys()) if (!boards.includes(board)) detach(board);
    for (const board of boards) {
      if (!observers.has(board)) {
        const view = new BoardMarkingView(board, schedule, persistMarkings);
        markings.set(board, view);
        const observer = new MutationObserver(records => {
          const labelsDetached = records.some(record => record.type === "childList" && record.target === board &&
            [...record.removedNodes].some(node => node.matches?.(".chess-arrow-numbers")));
          if (view.layersDetached() || labelsDetached || records.some(record => !record.target.closest?.(OWN_LAYERS) &&
              !(record.type === "childList" && [...record.addedNodes, ...record.removedNodes].every(node =>
                node.matches?.(OWN_LAYERS))))) schedule();
        });
        observer.observe(board, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "data-arrow", "points", "transform", "fill", "stroke"] });
        observers.set(board, observer);
        const size = new ResizeObserver(schedule);
        size.observe(board);
        sizes.set(board, size);
      }
      const view = markings.get(board);
      view.update(opacity);
      if (!enabled) {
        board.querySelector(":scope > .chess-arrow-numbers")?.remove();
        continue;
      }
      const rect = board.getBoundingClientRect();
      const arrows = [...globalThis.ChessArrowBoard.read(board), ...view.numberedArrows(rect)];
      let overlay = board.querySelector(":scope > .chess-arrow-numbers");
      if (!arrows.length || !rect.width || !rect.height) { overlay?.remove(); continue; }
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.className = "chess-arrow-numbers";
        overlay.setAttribute("aria-hidden", "true");
        board.append(overlay);
      }
      const labels = globalThis.ChessArrowBoard.number(arrows, rect.width, rect.height);
      overlay.replaceChildren(...labels.flatMap(label => {
        const badge = document.createElement("span");
        badge.textContent = String(label.ordinal);
        badge.style.left = `${label.x}px`;
        badge.style.top = `${label.y}px`;
        badge.style.backgroundColor = label.color;
        badge.style.color = label.textColor;
        const dx = label.x - label.anchorX, dy = label.y - label.anchorY;
        const distance = Math.hypot(dx, dy);
        if (distance <= label.radius * 2) return [badge];
        const line = document.createElement("i");
        line.style.left = `${label.anchorX}px`;
        line.style.top = `${label.anchorY}px`;
        line.style.width = `${distance}px`;
        line.style.backgroundColor = label.color;
        line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
        return [line, badge];
      }));
    }
  }
  function clearTab() {
    gestureBoard = null;
    let cleared = 0;
    for (const [board, view] of markings) {
      if (board.isConnected) cleared += view.clear(opacity);
    }
    return cleared;
  }
  globalThis.ChessMarkingActions = Object.freeze({ clearTab });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type === "chess-clear-markings" && sender.id === chrome.runtime.id) {
      respond({ cleared: clearTab() });
    }
  });

  const resize = new ResizeObserver(schedule);
  resize.observe(document.documentElement);
  const pageObserver = new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
      node.nodeType === 1 && (node.matches?.("wc-chess-board, .board-layout-controls") ||
        (node.matches?.(".chess-clear-markings") && !node.isConnected) || node.querySelector?.("wc-chess-board"))))) schedule();
  });
  pageObserver.observe(document.documentElement, { subtree: true, childList: true });
  function apply(value) { enabled = normalizeArrows(value).enabled; schedule(); }
  function applyMarkingPersistence(value) {
    persistMarkings = normalizePersistentMarkings(value);
    for (const view of markings.values()) view.setMarkingPersistence(persistMarkings);
    schedule();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes[ARROW_STORAGE_KEY]) { revision++; apply(changes[ARROW_STORAGE_KEY].newValue); }
    if (changes[PERSISTENT_MARKINGS_KEY]) {
      persistenceRevision++;
      applyMarkingPersistence(changes[PERSISTENT_MARKINGS_KEY].newValue);
    }
    if (changes[MARKING_OPACITY_KEY]) {
      opacityRevision++;
      opacity = normalizeMarkingOpacity(changes[MARKING_OPACITY_KEY].newValue);
      schedule();
    }
  });
  const loadingRevision = revision;
  loadSyncedPreferences(ARROW_STORAGE_KEY).then(data => {
    if (revision === loadingRevision) apply(data[ARROW_STORAGE_KEY]);
  }).catch(() => { if (revision === loadingRevision) apply(null); });
  const loadingPersistenceRevision = persistenceRevision;
  loadSyncedPreferences(PERSISTENT_MARKINGS_KEY).then(data => {
    if (persistenceRevision === loadingPersistenceRevision) applyMarkingPersistence(data[PERSISTENT_MARKINGS_KEY]);
  }).catch(() => { if (persistenceRevision === loadingPersistenceRevision) applyMarkingPersistence(null); });
  const loadingOpacityRevision = opacityRevision;
  loadSyncedPreferences(MARKING_OPACITY_KEY).then(data => {
    if (opacityRevision === loadingOpacityRevision) {
      opacity = normalizeMarkingOpacity(data[MARKING_OPACITY_KEY]);
      schedule();
    }
  }).catch(() => {});
  addEventListener("pointerdown", event => {
    if (!event.isTrusted || (event.button !== 0 && event.button !== 2)) return;
    const board = event.target.closest?.("wc-chess-board");
    const view = markings.get(board);
    if (!view) return;
    if (event.button === 0) {
      // Chess.com can clear the native annotation before the scheduled frame.
      view.capturePendingMark();
      return;
    }
    gestureBoard = board;
    view.begin(event);
  }, true);
  addEventListener("pointerup", event => {
    if (!event.isTrusted || event.button !== 2) return;
    markings.get(gestureBoard)?.end(event);
    gestureBoard = null;
  }, true);
  addEventListener("pointercancel", () => {
    const view = markings.get(gestureBoard);
    if (view) view.gesture = null;
    gestureBoard = null;
  }, true);
  addEventListener("popstate", schedule);
  addEventListener("hashchange", schedule);
  globalThis.navigation?.addEventListener("currententrychange", schedule);
  addEventListener("resize", schedule);
  schedule();
  addEventListener("pageshow", schedule);
  addEventListener("pagehide", () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    for (const board of observers.keys()) detach(board);
  });
})();
