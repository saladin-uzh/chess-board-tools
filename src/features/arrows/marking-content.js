(() => {
  "use strict";
  const { Markings, nativeMarks, squareAt } = globalThis.ChessBoardMarkings;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MANUAL = "data-chess-manual-mark";
  const OWN_UI = ".chess-marking-layer, .chess-clear-markings";

  function svg(tag, attributes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function renderMark(mark, flipped) {
    if (mark.points) {
      const arrow = svg("polygon", {
        "data-arrow": mark.notation, points: mark.points, transform: mark.transform, fill: mark.color,
      });
      if (flipped === mark.flipped) return arrow;
      const rotated = svg("g", { transform: "rotate(180 50 50)" });
      rotated.append(arrow);
      return rotated;
    }
    const file = mark.notation.charCodeAt(0) - 97, rank = Number(mark.notation[1]) - 1;
    return svg("rect", {
      x: (flipped ? 7 - file : file) * 12.5, y: (flipped ? rank : 7 - rank) * 12.5,
      width: 12.5, height: 12.5, fill: mark.color,
    });
  }

  class BoardMarkingView {
    constructor(board, schedule) {
      this.board = board;
      this.schedule = schedule;
      this.session = null;
      this.marks = new Markings();
      this.hidden = new Set();
      this.dirty = true;
    }

    readSession() {
      const snapshot = globalThis.ChessBoardAssist?.readCoordinates(this.board);
      const session = { url: location.href, game: snapshot?.session ?? null };
      if (this.session && (this.session.url !== session.url ||
          this.session.game !== null && session.game !== null && this.session.game !== session.game)) this.reset();
      session.game ??= this.session?.game ?? null;
      this.session = session;
      return snapshot?.flipped ?? this.board.classList.contains("flipped");
    }

    begin(event) {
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

    finish(current, final = false) {
      if (!this.pending) return;
      this.readSession();
      if (!this.pending) return;
      const { notation, before, flipped } = this.pending;
      const matches = marks => marks.filter(mark => mark.notation === notation);
      if (this.marks.finish(matches(before), matches(current ?? nativeMarks(this.board)), flipped)) {
        this.dirty = true;
        this.confirmed = true;
      } else if (!final && !this.pending.retried) {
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
        button.addEventListener("click", () => {
          this.gesture = null;
          this.pending = null;
          this.marks.clear();
          this.dirty = true;
          this.update(this.opacity);
          this.schedule();
        });
        this.clearButton = button;
      }
      const controls = board.parentElement?.querySelector(":scope > .board-layout-controls");
      if (controls) {
        if (this.clearButton.parentElement !== controls) controls.append(this.clearButton);
      } else if (board.nextElementSibling !== this.clearButton) {
        board.after(this.clearButton);
      }
      this.clearButton.disabled = this.marks.drawn.size === 0;

      if (!this.dirty && this.flipped === flipped && this.opacity === opacity &&
          (!this.squares || this.squares.parentElement === board) &&
          (!this.arrows || this.arrows.parentElement === board)) return;
      this.squares?.remove();
      this.arrows?.remove();
      this.squares = this.arrows = null;
      for (const mark of this.marks.drawn.values()) {
        const kind = mark.points ? "arrows" : "squares";
        this[kind] ??= svg("svg", {
          viewBox: "0 0 100 100", "aria-hidden": "true",
          class: `chess-marking-layer chess-marking-${kind}`,
        });
        const shape = renderMark(mark, flipped);
        shape.setAttribute("opacity", opacity);
        this[kind].append(shape);
      }
      if (this.squares) board.prepend(this.squares);
      if (this.arrows) board.append(this.arrows);
      this.dirty = false;
      this.flipped = flipped;
      this.opacity = opacity;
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
