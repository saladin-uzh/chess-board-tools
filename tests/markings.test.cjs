const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const context = vm.createContext({
  getComputedStyle: node => ({ fill: node.fill }),
  CSS: { supports: (_, color) => ["red", "orange", "blue"].includes(color) },
});
for (const file of ["src/shared/settings.js", "src/features/arrows/marking-board.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);
}
const { Markings, squareAt, nativeMarks } = context.ChessBoardMarkings;
const mark = (notation, color, node = {}) => ({ notation, color, node });
const rect = { left: 10, top: 20, width: 400, height: 400 };

test("board coordinates follow orientation and reject points outside the board", () => {
  assert.equal(squareAt(rect, false, 35, 45), "a8");
  assert.equal(squareAt(rect, true, 35, 45), "h1");
  assert.equal(squareAt(rect, false, 409, 419), "h1");
  assert.equal(squareAt(rect, false, 410, 419), null);
});

test("retains only a native change caused by the matching gesture", () => {
  const marks = new Markings();
  const native = mark("e2e4", "orange");
  assert.equal(marks.finish([], []), false);
  assert.equal(marks.finish([native], [native]), false);
  assert.equal(marks.finish([], [native]), true);
  assert.deepEqual([...marks.drawn.keys()], ["e2e4"]);
  marks.prune([]);
  assert.deepEqual([...marks.drawn.keys()], ["e2e4"]);
});

test("repeating a retained mark toggles it regardless of native reset", () => {
  const marks = new Markings();
  const native = mark("e2e4", "orange");
  marks.finish([], [native]);
  marks.prune([]);
  const redrawn = mark("e2e4", "orange");
  marks.finish([], [redrawn]);
  assert.equal(marks.drawn.size, 0);
  assert.equal(marks.owns(redrawn), true);
  marks.finish([redrawn], []);
  assert.equal(marks.drawn.get("e2e4").color, "orange");
});

test("clear empties the retained set and preserves ownership until native removal", () => {
  const first = new Markings();
  const second = new Markings();
  const native = mark("e4", "red");
  first.finish([], [native]);
  second.finish([], [mark("f3", "blue")]);
  first.clear();
  assert.equal(first.drawn.size, 0);
  assert.equal(first.owns(native), true);
  assert.equal(second.drawn.size, 1);
  first.finish([native], []);
  assert.equal(first.drawn.get("e4").color, "red");
  assert.equal(first.owns(native), false);
});

test("a reused native node with different meaning loses ownership", () => {
  const marks = new Markings();
  const native = mark("e4", "red");
  marks.finish([], [native]);
  const reused = mark("d5", "blue", native.node);
  marks.prune([reused]);
  assert.equal(marks.owns(reused), false);
});

test("a different native color replaces a retained mark", () => {
  const marks = new Markings();
  const before = mark("e2e4", "orange");
  const after = mark("e2e4", "blue");
  marks.finish([], [before]);
  marks.finish([before], [after]);
  assert.equal(marks.drawn.get("e2e4").color, "blue");
});

test("native candidates reject last-move, selection and non-annotation arrows", () => {
  const highlight = { getAttribute: () => "highlight square-54", style: { opacity: "0.8", backgroundColor: "red" } };
  const lastMove = { ...highlight, style: { ...highlight.style, opacity: "0.5" } };
  const arrow = {
    fill: "orange",
    getAttribute: name => ({ "data-arrow": "e2e4", points: "1,1 2,3 4,2", transform: "rotate(180 56.25 81.25)" })[name],
    transform: { baseVal: { numberOfItems: 1,
      getItem: () => ({ matrix: { a: -1, b: 0, c: 0, d: -1, e: 112.5, f: 162.5 } }),
    } },
  };
  const board = { querySelectorAll: selector => {
    if (selector.includes(".highlight")) {
      assert.ok(selector.includes(":not(.growing-circle)"));
      return [lastMove, highlight];
    }
    return [arrow, { ...arrow, fill: "none" }];
  } };
  assert.deepEqual(Array.from(nativeMarks(board), m => m.notation), ["e4", "e2e4"]);
});

test("mark opacity defaults to 60% and clamps legacy slider values", () => {
  const { normalizeMarkingOpacity } = context.ChessConfirmMoveSettings;
  for (const input of [undefined, null, "0.6", NaN, Infinity, -1, 1.1]) {
    assert.equal(normalizeMarkingOpacity(input), 0.6);
  }
  assert.equal(normalizeMarkingOpacity(0.35), 0.5);
  assert.equal(normalizeMarkingOpacity(0.5), 0.5);
  assert.equal(normalizeMarkingOpacity(0.72), 0.72);
  assert.equal(normalizeMarkingOpacity(0.9), 0.9);
  assert.equal(normalizeMarkingOpacity(1), 0.9);
});

test("ownership follows a unique replacement of a confirmed manual square through clear", () => {
  const marks = new Markings();
  const original = mark("e4", "red");
  marks.finish([], [original]);
  const replacement = mark("e4", "red");

  marks.clear();
  marks.prune([replacement]);
  assert.equal(marks.owns(replacement), true);
  assert.equal(marks.owns(original), false);
  assert.equal(marks.drawn.size, 0);
});

test("ambiguous square replacements do not gain ownership", () => {
  const marks = new Markings();
  marks.finish([], [mark("e4", "red")]);
  const candidates = [mark("e4", "red"), mark("e4", "red")];
  marks.prune(candidates);
  assert.equal(candidates.some(candidate => marks.owns(candidate)), false);
});
