(() => {
  "use strict";

  function squareAt(rect, flipped, x, y) {
    const column = Math.floor(8 * (x - rect.left) / rect.width);
    const row = Math.floor(8 * (y - rect.top) / rect.height);
    if (!(column >= 0 && column < 8 && row >= 0 && row < 8)) return null;
    return String.fromCharCode(97 + (flipped ? 7 - column : column)) + (flipped ? row + 1 : 8 - row);
  }

  const SVG_BOARD = { left: 0, top: 0, width: 100, height: 100 };

  function squareNotation(node) {
    const square = node.getAttribute("class")?.match(/\bsquare-([1-8])([1-8])\b/);
    return square ? String.fromCharCode(96 + Number(square[1])) + square[2] : null;
  }

  function captureArrow(node, notation) {
    const points = node.getAttribute("points");
    const transform = node.getAttribute("transform");
    const rotation = transform?.match(/^rotate\(\s*[-+\d.eE]+[\s,]+([-+\d.eE]+)[\s,]+([-+\d.eE]+)\s*\)/);
    const transforms = node.transform.baseVal;
    if (!points || !rotation || !transforms.numberOfItems) return null;

    // Compose the SVG transforms in order without changing the native polygon.
    let matrix = transforms.getItem(0).matrix;
    for (let i = 1; i < transforms.numberOfItems; i++) {
      matrix = matrix.multiply(transforms.getItem(i).matrix);
    }
    const { a, b, c, d, e, f } = matrix;
    const [pivotX, pivotY] = rotation.slice(1).map(Number);
    const x = a * pivotX + c * pivotY + e;
    const y = b * pivotX + d * pivotY + f;
    const coordinates = points.trim().split(/[\s,]+/).map(Number);
    const [x1, y1, x2, y2] = coordinates;
    const [endX, endY] = coordinates.slice(-2);
    const dx = a * (x2 - x1) + c * (y2 - y1);
    const dy = b * (x2 - x1) + d * (y2 - y1);
    const length = Math.hypot(dx, dy);
    const shaftX = (x1 + endX) / 2, shaftY = (y1 + endY) / 2;
    const tailX = a * shaftX + c * shaftY + e;
    const tailY = b * shaftX + d * shaftY + f;
    if (![x, y, tailX, tailY, length].every(Number.isFinite) || !length) return null;

    // The native pivot identifies the displayed source even while a flip is settling.
    const from = notation.slice(0, 2);
    const flipped = squareAt(SVG_BOARD, true, x, y) === from;
    if (!flipped && squareAt(SVG_BOARD, false, x, y) !== from) return null;
    return { points, transform, x, y, flipped, tailX, tailY, dx: dx / length, dy: dy / length };
  }

  function orientArrow(arrow, flipped) {
    if (arrow.flipped === flipped) return arrow;
    return { ...arrow, x: 100 - arrow.x, y: 100 - arrow.y, dx: -arrow.dx, dy: -arrow.dy,
      tailX: 100 - arrow.tailX, tailY: 100 - arrow.tailY,
      transform: `rotate(180 50 50) ${arrow.transform}` };
  }

  function serviceSquares(board) {
    return [...board.querySelectorAll(":scope > .highlight, :scope > .vfx")].flatMap(node => {
      if (node.classList.contains("highlight") && !node.classList.contains("growing-circle") &&
          node.style.opacity === "0.8") return [];
      const square = squareNotation(node);
      return square ? [square] : [];
    });
  }

  function nativeMarks(board) {
    const squares = [...board.querySelectorAll(":scope > .highlight:not(.growing-circle)")].flatMap(node => {
      const notation = squareNotation(node);
      const color = node.style.backgroundColor;
      if (!notation || node.style.opacity !== "0.8" || !CSS.supports("color", color)) return [];
      return [{ notation, color, node }];
    });
    const arrows = [...board.querySelectorAll(":scope > svg.arrows > polygon[data-arrow]")].flatMap(node => {
      const notation = node.getAttribute("data-arrow");
      const color = getComputedStyle(node).fill;
      if (!/^[a-h][1-8][a-h][1-8]$/.test(notation) || !CSS.supports("color", color)) return [];
      const arrow = captureArrow(node, notation);
      return arrow ? [{ notation, color, arrow, node }] : [];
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
    finish(before, after) {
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
        const { notation, color, arrow } = mark;
        this.drawn.set(notation, { notation, color, arrow });
      }
      return true;
    }

    prune(current) {
      const owned = current.filter(mark => this.owns(mark));
      const currentNodes = new Set(current.map(mark => mark.node));
      for (const previous of this.native.values()) {
        if (currentNodes.has(previous.node)) continue;
        const id = previous.node.id;
        // Arrows have a native ID. Squares can be matched by their existing
        // manual-candidate signature once the confirmed node is detached.
        if (previous.arrow ? id !== `arrow-${previous.notation}` : previous.node.isConnected) continue;
        const replacements = current.filter(mark => sameMark(mark, previous) &&
          (previous.arrow ? mark.node.id === id : !mark.arrow));
        if (replacements.length === 1 && !owned.includes(replacements[0])) owned.push(replacements[0]);
      }
      this.native = new Map(owned.map(mark => [mark.node, mark]));
    }

    discardSquares(squares) {
      let changed = false;
      for (const square of squares) {
        if (this.drawn.delete(square)) changed = true;
      }
      return changed;
    }

    clear() {
      this.drawn.clear();
    }
  }

  globalThis.ChessBoardMarkings = Object.freeze({ Markings, nativeMarks, orientArrow, serviceSquares, squareAt });
})();
