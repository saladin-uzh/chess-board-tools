(() => {
  "use strict";
  const { Markings, nativeMarks, orientArrow, serviceSquares, squareAt } = globalThis.ChessBoardMarkings;
  const { opaqueColor } = globalThis.ChessArrowBoard;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MANUAL = "data-chess-manual-mark";
  const OWN_UI = ".chess-marking-layer, .chess-clear-markings";

  function svg(tag, attributes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function renderMark(mark, flipped) {
    const fill = opaqueColor(mark.color);
    if (mark.arrow) {
      const { points, transform } = orientArrow(mark.arrow, flipped);
      return svg("polygon", { "data-arrow": mark.notation, points, transform, fill });
    }
    const file = mark.notation.charCodeAt(0) - 97, rank = Number(mark.notation[1]) - 1;
    return svg("rect", {
      x: (flipped ? 7 - file : file) * 12.5, y: (flipped ? rank : 7 - rank) * 12.5,
      width: 12.5, height: 12.5, fill,
    });
  }

  class BoardMarkingView {
    constructor(board, schedule, persistMarkings = true) {
      this.board = board;
      this.schedule = schedule;
      this.persistMarkings = persistMarkings;
      this.session = null;
      this.marks = new Markings();
      this.hidden = new Set();
      this.dirty = true;
    }

    readSession() {
      const snapshot = globalThis.ChessBoardAssist?.readCoordinates(this.board);
      const route = new URL(location.href);
      // Board orientation and move navigation do not identify a different session.
      route.searchParams.delete("flip");
      route.searchParams.delete("move");
      const session = { url: route.pathname + route.search, game: snapshot?.session ?? null };
      if (this.session && (this.session.url !== session.url ||
          this.session.game !== null && session.game !== null && this.session.game !== session.game)) this.reset();
      session.game ??= this.session?.game ?? null;
      this.session = session;
      return this.board.classList.contains("board")
        ? this.board.classList.contains("flipped")
        : snapshot?.flipped ?? this.board.classList.contains("flipped");
    }

    begin(event) {
      if (!this.persistMarkings) return;
      this.finish(undefined, true);
      const flipped = this.readSession();
      const from = squareAt(this.board.getBoundingClientRect(), flipped, event.clientX, event.clientY);
      this.gesture = from && { from, flipped, pointer: event.pointerId, before: nativeMarks(this.board) };
    }

    end(event) {
      if (this.gesture?.pointer !== event.pointerId) return;
      const flipped = this.readSession();
      const gesture = this.gesture;
      this.gesture = null;
      if (!gesture || flipped !== gesture.flipped) return;
      const to = squareAt(this.board.getBoundingClientRect(), flipped, event.clientX, event.clientY);
      if (!to) return;
      this.pending = { ...gesture, notation: gesture.from === to ? to : gesture.from + to, retried: false };
      this.schedule();
    }

    setMarkingPersistence(enabled) {
      if (this.persistMarkings === enabled) return;
      this.persistMarkings = enabled;
      if (!enabled) this.reset();
    }

    capturePendingMark(current) {
      if (!this.pending) return;
      this.readSession();
      if (!this.pending) return;
      const { notation, before } = this.pending;
      const matches = marks => marks.filter(mark => mark.notation === notation);
      if (this.marks.finish(matches(before), matches(current ?? nativeMarks(this.board)))) {
        this.dirty = true;
        this.confirmed = true;
        this.pending = null;
      }
    }

    finish(current, final = false) {
      this.capturePendingMark(current);
      if (!this.pending) return;
      if (!final && !this.pending.retried) {
        // The site can commit its right-button redraw in the next frame.
        this.pending.retried = true;
        this.schedule();
        return;
      }
      this.pending = null;
    }

    update(opacity) {
      if (!this.confirmed && !this.pending) return;
      const flipped = this.readSession();
      const current = nativeMarks(this.board);
      this.finish(current);
      if (!this.confirmed) return;

      if (this.marks.discardSquares(serviceSquares(this.board))) this.dirty = true;
      this.marks.prune(current);
      const hidden = new Set(this.marks.native.keys());
      for (const node of this.hidden) {
        if (!hidden.has(node)) node.removeAttribute(MANUAL);
      }
      for (const node of hidden) {
        if (!node.hasAttribute(MANUAL)) node.setAttribute(MANUAL, "");
      }
      this.hidden = hidden;

      const { board } = this;
      if (!this.clearButton) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chess-clear-markings";
        button.textContent = "⌫";
        button.setAttribute("aria-label", "Clear markings");
        button.title = "Clear markings";
        button.addEventListener("click", () => this.clear());
        this.clearButton = button;
      }
      const controls = board.parentElement?.querySelector(":scope > .board-layout-controls");
      if (controls) {
        if (this.clearButton.parentElement !== controls) controls.append(this.clearButton);
      } else if (board.nextElementSibling !== this.clearButton) {
        board.after(this.clearButton);
      }
      this.clearButton.disabled = this.marks.drawn.size === 0;

      if (!this.dirty && this.flipped === flipped && this.opacity === opacity && !this.layersDetached()) return;
      const shapes = { squares: [], arrows: [] };
      for (const mark of this.marks.drawn.values()) {
        const shape = renderMark(mark, flipped);
        shape.setAttribute("opacity", opacity);
        shapes[mark.arrow ? "arrows" : "squares"].push(shape);
      }
      for (const kind of ["squares", "arrows"]) {
        if (!shapes[kind].length) {
          this[kind]?.remove();
          this[kind] = null;
          continue;
        }
        const layer = this[kind] ??= svg("svg", {
          viewBox: "0 0 100 100", "aria-hidden": "true",
          class: `chess-marking-layer chess-marking-${kind}`,
        });
        layer.replaceChildren(...shapes[kind]);
        if (layer.parentElement === board) continue;
        if (kind === "squares") board.prepend(layer);
        else board.append(layer);
      }
      this.dirty = false;
      this.flipped = flipped;
      this.opacity = opacity;
    }

    clear(opacity = this.opacity) {
      this.readSession();
      this.finish(undefined, true);
      this.gesture = null;
      const count = this.marks.drawn.size;
      if (!count) return 0;

      this.marks.clear();
      this.dirty = true;
      this.update(opacity);
      this.schedule();
      return count;
    }

    layersDetached() {
      return [this.squares, this.arrows].some(layer => layer && layer.parentElement !== this.board);
    }

    numberedArrows(rect) {
      return [...this.marks.drawn.values()].flatMap(mark => {
        if (!mark.arrow) return [];
        const { x, y, tailX, tailY, dx, dy } = orientArrow(mark.arrow, this.flipped);
        return [{ x: x * rect.width / 100, y: y * rect.height / 100,
          tailX: tailX * rect.width / 100, tailY: tailY * rect.height / 100, dx, dy, color: mark.color }];
      });
    }

    reset() {
      this.gesture = null;
      this.pending = null;
      this.confirmed = false;
      this.marks = new Markings();
      for (const node of this.hidden) node.removeAttribute(MANUAL);
      this.hidden.clear();
      this.clearButton?.remove();
      this.squares?.remove();
      this.arrows?.remove();
      this.clearButton = this.squares = this.arrows = null;
      this.dirty = true;
    }
  }

  globalThis.ChessBoardMarkingView = Object.freeze({ BoardMarkingView, OWN_UI });
})();
