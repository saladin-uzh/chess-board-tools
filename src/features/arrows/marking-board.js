(() => {
  "use strict";

  function squareAt(rect, flipped, x, y) {
    const column = Math.floor(8 * (x - rect.left) / rect.width);
    const row = Math.floor(8 * (y - rect.top) / rect.height);
    if (!(column >= 0 && column < 8 && row >= 0 && row < 8)) return null;
    return String.fromCharCode(97 + (flipped ? 7 - column : column)) + (flipped ? row + 1 : 8 - row);
  }

  function nativeMarks(board) {
    const squares = [...board.querySelectorAll(":scope > .highlight:not(.growing-circle)")].flatMap(node => {
      const square = node.getAttribute("class")?.match(/\bsquare-([1-8])([1-8])\b/);
      const color = node.style.backgroundColor;
      if (!square || node.style.opacity !== "0.8" || !CSS.supports("color", color)) return [];
      const notation = String.fromCharCode(96 + Number(square[1])) + square[2];
      return [{ notation, color, node }];
    });
    const arrows = [...board.querySelectorAll(":scope > svg.arrows > polygon[data-arrow]")].flatMap(node => {
      const notation = node.getAttribute("data-arrow");
      const color = getComputedStyle(node).fill;
      const points = node.getAttribute("points");
      const transform = node.getAttribute("transform");
      if (!/^[a-h][1-8][a-h][1-8]$/.test(notation) || !points ||
          !transform?.startsWith("rotate(") || !CSS.supports("color", color)) return [];
      return [{ notation, color, points, transform, node }];
    });
    return [...squares, ...arrows];
  }

  const sameMark = (a, b) => a.notation === b.notation && a.color === b.color;

  class Markings {
    drawn = new Map();
    native = new Map();

    owns(mark) {
      const owned = this.native.get(mark.node);
      return Boolean(owned && sameMark(owned, mark));
    }

    // Only a delta at the endpoints of a real gesture establishes ownership.
    finish(before, after, flipped) {
      const added = after.filter(mark => !before.some(other => sameMark(mark, other)));
      const removed = before.filter(mark => !after.some(other => sameMark(mark, other)));
      const toggled = removed.length === 1 && this.owns(removed[0]) ? removed[0] : null;
      const mark = added.length === 1 ? added[0] : !added.length ? toggled : null;
      if (!mark) return false;
      for (const previous of before) {
        if (!after.some(current => current.node === previous.node && sameMark(current, previous))) {
          this.native.delete(previous.node);
        }
      }
      if (added.length) this.native.set(mark.node, mark);
      const retained = this.drawn.get(mark.notation);
      if (retained?.color === mark.color) {
        this.drawn.delete(mark.notation);
      } else {
        const { notation, color, points, transform } = mark;
        this.drawn.set(notation, { notation, color, points, transform, flipped });
      }
      return true;
    }

    prune(current) {
      const owned = current.filter(mark => this.owns(mark));
      this.native = new Map(owned.map(mark => [mark.node, mark]));
    }

    clear() {
      this.drawn.clear();
    }
  }

  globalThis.ChessBoardMarkings = Object.freeze({ Markings, nativeMarks, squareAt });
})();
