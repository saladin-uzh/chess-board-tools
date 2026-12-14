(() => {
  "use strict";
  if (globalThis.ChessAssistInput) return;

  const { loadSyncedPreferences, ASSIST_STORAGE_KEY, normalizeAssist, hasInputFocus, CONFIRM_BUTTON_SELECTOR } = globalThis.ChessConfirmMoveSettings;
  const { read, readCoordinates, clickSquare, clickPromotion, cancelPremoves, cancelSelection } = globalThis.ChessBoardAssist;
  const { createTurnTimer, createAudio } = globalThis.ChessAssistTimer;
  const turnTimer = createTurnTimer(), audio = createAudio();
  const BOARD_LAYOUT_SELECTOR = "#board-layout-main";
  const CLOCK_SELECTOR = ":is(#board-layout-player-top, #board-layout-player-bottom, #player-top, #player-bottom) .clock-component";
  const CLOCK_HIGHLIGHT = "chess-assist-clock-highlight", CLOCK_PULSE_MS = 500;
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  let preferences = normalizeAssist(null), revision = 0;
  let lastVisibility = document.visibilityState, lastRoute = location.pathname;
  let feedbackTurn = null, pulsingClock = null, clockAnimation = null, clockPulseTimer = null;
  let confirmationButton = null, confirmationOwner = null;
  let preferredBoard = null, timerBoard = null;
  let board = null, identity = null, file = null, bufferTimer = null, pollTimer = null, indicator = null;
  let filePreview = null, squareIndicator = null;
  function clearBuffer() {
    file = null;
    clearTimeout(bufferTimer); bufferTimer = null;
    indicator?.remove(); indicator = null;
    filePreview?.remove(); filePreview = null;
  }
  function clear() {
    clearBuffer();
    squareIndicator?.remove(); squareIndicator = null;
  }
  function ownClock(side) {
    if (side !== "white" && side !== "black") return null;
    const layout = timerBoard?.closest(BOARD_LAYOUT_SELECTOR);
    if (!layout) return null;
    const opposite = side === "white" ? "black" : "white";
    const clocks = [...layout.querySelectorAll(CLOCK_SELECTOR)].filter(clock => {
      if (!clock.isConnected || clock.closest(BOARD_LAYOUT_SELECTOR) !== layout ||
          !clock.classList.contains(`clock-${side}`) || clock.classList.contains(`clock-${opposite}`)) return false;
      const rect = clock.getBoundingClientRect(), style = getComputedStyle(clock);
      if (rect.width <= 0 || rect.height <= 0 || style.display === "none" || style.visibility !== "visible" || style.opacity === "0") return false;
      for (let ancestor = clock.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (getComputedStyle(ancestor).opacity === "0") return false;
      }
      return true;
    });
    return clocks.length === 1 ? clocks[0] : null;
  }
  function clearClockPulse() {
    clearTimeout(clockPulseTimer);
    clockAnimation?.cancel();
    pulsingClock?.classList.remove(CLOCK_HIGHLIGHT);
    pulsingClock = clockAnimation = clockPulseTimer = null;
  }
  function showClockPulse(clock) {
    clearClockPulse();
    if (!clock) return;
    pulsingClock = clock;
    if (!reducedMotion?.matches) {
      try {
        // An additive CSS scale leaves native transforms and animations in place.
        clockAnimation = clock.animate?.([
          { scale: "1", easing: "ease-out" }, { scale: "1.25", easing: "ease-in-out" }, { scale: "1" },
        ], { duration: CLOCK_PULSE_MS, composite: "add" });
      } catch { /* Older animation implementations can still show the static highlight. */ }
    }
    if (!clockAnimation) clock.classList.add(CLOCK_HIGHLIGHT);
    clockPulseTimer = setTimeout(clearClockPulse, CLOCK_PULSE_MS);
  }
  function stopFeedback() {
    clearClockPulse();
    audio.stop();
  }
  function showRegion(className, column, row = null) {
    const region = document.createElement("div");
    region.className = className;
    region.setAttribute("aria-hidden", "true");
    region.style.left = `${column * 12.5}%`;
    region.style.top = row === null ? "0" : `${row * 12.5}%`;
    board.append(region);
    return region;
  }
  globalThis.ChessAssistInput = Object.freeze({ clear, cancelPremoves() {
    update();
    if (!timerBoard) return false;
    const snapshot = read(timerBoard);
    const selected = cancelSelection(timerBoard, snapshot);
    return cancelPremoves(timerBoard, snapshot) || selected;
  } });
  function clickable(element) {
    const rect = element?.getBoundingClientRect();
    const style = element && getComputedStyle(element);
    return Boolean(rect?.width && rect?.height && style.display !== "none" && style.visibility !== "hidden" &&
      style.pointerEvents !== "none" && !element.disabled && element.getAttribute("aria-disabled") !== "true");
  }
  function promotion() {
    const picker = board?.querySelector(".promotion-window--visible");
    return clickable(picker) ? picker : null;
  }
  function update() {
    const candidates = [...document.querySelectorAll("wc-chess-board")].filter(element => {
      const rect = element.getBoundingClientRect();
      return clickable(element) && Math.abs(rect.width - rect.height) <= 1;
    });
    const focusedBoard = document.activeElement?.closest?.("wc-chess-board");
    const next = candidates.find(element => element === focusedBoard) ||
      candidates.find(element => element === preferredBoard) ||
      candidates.find(element => ["board-single", "board-play-computer", "board-analysis-board"].includes(element.id)) ||
      candidates[0] || null;
    if (next !== board) { clear(); identity = null; board = next; }
    const rect = board?.getBoundingClientRect();
    const geometryValid = rect?.width > 0 && rect?.height > 0 && Math.abs(rect.width - rect.height) <= 1;
    const nextTimerBoard = candidates.find(element =>
      ["board-single", "board-play-computer", "board-analysis-board"].includes(element.id));
    if (nextTimerBoard !== timerBoard) clearClockPulse();
    timerBoard = nextTimerBoard;
    const snapshot = timerBoard ? read(timerBoard) : null;
    const coordinates = board && geometryValid ? readCoordinates(board) : null;
    const nextIdentity = coordinates ? `${location.pathname}:${coordinates.session}:${snapshot?.context}:${snapshot?.active}:${coordinates.fen}:${coordinates.flipped}` : null;
    if (!coordinates?.stable) clear();
    if (nextIdentity !== identity) { clear(); identity = nextIdentity; }
    const button = document.querySelector(CONFIRM_BUTTON_SELECTOR);
    const routeChanged = location.pathname !== lastRoute;
    lastRoute = location.pathname;
    const owner = snapshot?.side ? `${snapshot.session}:${snapshot.side}` : null;
    if (!clickable(button)) { confirmationButton = null; confirmationOwner = null; }
    else if (button !== confirmationButton) { confirmationButton = button; confirmationOwner = owner; }
    else if (confirmationOwner === null) confirmationOwner = owner;
    const pending = confirmationButton !== null && owner !== null && confirmationOwner === owner;
    const visible = document.visibilityState === "visible";
    const resumed = lastVisibility !== "visible" && visible;
    lastVisibility = document.visibilityState;
    if (preferences.ticking) {
      const due = turnTimer.update(snapshot, performance.now(), visible && !resumed && !routeChanged, pending, preferences);
      if (!visible || routeChanged || turnTimer.turn !== feedbackTurn) stopFeedback();
      feedbackTurn = turnTimer.turn;
      if (pulsingClock && (!snapshot?.stable || ownClock(snapshot.side) !== pulsingClock)) clearClockPulse();
      if (due) {
        showClockPulse(ownClock(snapshot.side));
        audio.tick(preferences.tickVolume);
      }
    }
    return coordinates;
  }
  function consume(event) { event.preventDefault(); event.stopImmediatePropagation(); }
  function handleKeydown(event) {
    if (!preferences.keyboard) return;
    if (hasInputFocus(event)) { clear(); return; }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.code === "Escape") { clear(); return; }
    const snapshot = update();
    if (!snapshot?.stable) { clear(); return; }
    const picker = promotion();
    const letter = /^Key([A-Z])$/.exec(event.code)?.[1].toLowerCase();
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(event.code)?.[1];
    if (picker) {
      clear();
      if (!/^[qrbn]$/.test(letter || "")) return;
      const candidates = [...picker.querySelectorAll(`.promotion-piece.w${letter}, .promotion-piece.b${letter}`)].filter(clickable);
      if (candidates.length === 1) { if (clickPromotion(candidates[0])) consume(event); }
      return;
    }
    if (/^[a-h]$/.test(letter || "")) {
      if (file === letter) { clearBuffer(); consume(event); return; }
      clearBuffer(); file = letter;
      const column = letter.charCodeAt(0) - 97;
      filePreview = showRegion("chess-assist-file", snapshot.flipped ? 7 - column : column);
      const rect = board.getBoundingClientRect();
      indicator = document.createElement("div");
      indicator.className = "chess-assist-coordinate";
      indicator.setAttribute("role", "status");
      indicator.textContent = `${file}…`;
      indicator.style.left = `${rect.left + 4}px`; indicator.style.top = `${rect.top + 4}px`;
      document.body.append(indicator);
      bufferTimer = setTimeout(clear, 5000);
      consume(event);
    } else if (digit && file) {
      const square = `${file}${digit}`;
      clearBuffer();
      if (clickSquare(board, square, snapshot)) {
        squareIndicator?.remove();
        const column = square.charCodeAt(0) - 97, row = Number(digit) - 1;
        squareIndicator = showRegion("chess-assist-square", snapshot.flipped ? 7 - column : column, snapshot.flipped ? row : 7 - row);
        consume(event);
      }
    }
  }
  function apply(value) {
    const next = normalizeAssist(value);
    if (next.ticking !== preferences.ticking || next.tickMode !== preferences.tickMode ||
        next.tickFrequency !== preferences.tickFrequency) {
      turnTimer.reset(); stopFeedback();
    } else if (!next.tickVolume && preferences.tickVolume) audio.stop();
    preferences = next;
    clear();
    clearInterval(pollTimer); pollTimer = null;
    if (!preferences.ticking) audio.close();
    if (preferences.keyboard || preferences.ticking) {
      update(); pollTimer = setInterval(update, 100);
    }
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !changes[ASSIST_STORAGE_KEY]) return;
    revision++; apply(changes[ASSIST_STORAGE_KEY].newValue);
  });
  const loadRevision = revision;
  loadSyncedPreferences(ASSIST_STORAGE_KEY).then(data => {
    if (revision === loadRevision) apply(data[ASSIST_STORAGE_KEY]);
  }).catch(() => { if (revision === loadRevision) apply(null); });
  const unlock = event => {
    if (!preferences.ticking || !event.isTrusted || document.visibilityState !== "visible" ||
        globalThis.navigator?.userActivation?.isActive !== true) return;
    const pointer = event.type === "pointerdown" && event.pointerType === "mouse" ||
      event.type === "pointerup" && ["touch", "pen"].includes(event.pointerType);
    const key = event.type === "keydown" && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey &&
      typeof event.key === "string" && event.key.length > 0 && event.code !== "Escape" &&
      !["Escape", "Control", "Alt", "AltGraph", "Meta", "Shift", "OS", "Super", "Hyper", "Fn", "FnLock"].includes(event.key);
    if (pointer || key) audio.unlock();
  };
  addEventListener("pointerdown", event => {
    const selected = event.composedPath?.().find(element => element?.tagName === "WC-CHESS-BOARD");
    if (selected) { preferredBoard = selected; clear(); }
  }, true);
  addEventListener("pointerdown", unlock, true);
  addEventListener("pointerup", unlock, true);
  addEventListener("keydown", unlock, true);
  addEventListener("keydown", handleKeydown, true);
  addEventListener("focusin", clear, true);
  addEventListener("blur", clear);
  addEventListener("scroll", clear, true);
  addEventListener("resize", clear);
  document.addEventListener("visibilitychange", () => {
    clear(); if (preferences.keyboard || preferences.ticking) update();
  });
  addEventListener("pagehide", () => {
    clear(); clearClockPulse(); clearInterval(pollTimer); pollTimer = null; turnTimer.reset(); audio.close();
  });
  addEventListener("pageshow", () => apply(preferences));
})();
