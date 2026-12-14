(() => {
  "use strict";
  function opaqueColor(color) {
    // The CSSOM serializes translucent sRGB colors using rgba().
    return color.replace(/^rgba\(([^,]+),\s*([^,]+),\s*([^,]+),[^)]+\)$/, "rgb($1, $2, $3)");
  }

  function contrastingText(color) {
    const rgb = color.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
    if (!rgb) return "#fff";
    const [red, green, blue] = rgb.slice(1).map(value => {
      const channel = Number(value) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    return luminance > Math.sqrt(1.05 * 0.05) - 0.05 ? "#000" : "#fff";
  }

  function read(board) {
    const svg = board.querySelector(":scope > svg.arrows");
    if (!svg) return [];
    const visible = shape => !shape.hasAttribute?.("data-chess-manual-mark");
    const polygons = [...svg.querySelectorAll("polygon")].filter(visible);
    const shapes = polygons.length ? polygons : [...svg.querySelectorAll("line")].filter(visible);
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return [];
    return shapes.flatMap(shape => {
      const polygon = shape.localName === "polygon";
      if (!polygon) {
        const matrix = shape.getScreenCTM?.(), color = getComputedStyle(shape).stroke;
        const raw = ["x1", "y1", "x2", "y2"].map(name => shape.getAttribute(name));
        if (!matrix || !color || color === "none" || raw.some(value => value === null || !Number.isFinite(Number(value)))) return [];
        const [x1, y1, x2, y2] = raw.map(Number);
        const x = matrix.a * x1 + matrix.c * y1 + matrix.e - rect.left;
        const y = matrix.b * x1 + matrix.d * y1 + matrix.f - rect.top;
        const vx = matrix.a * (x2 - x1) + matrix.c * (y2 - y1);
        const vy = matrix.b * (x2 - x1) + matrix.d * (y2 - y1);
        const length = Math.hypot(vx, vy);
        if (!length || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > rect.width || y > rect.height) return [];
        return [{ x, y, dx: vx / length, dy: vy / length, color }];
      }
      const point = polygon && shape.points?.numberOfItems >= 2 ? shape.points.getItem(0) : null;
      const matrix = shape.getScreenCTM?.();
      const fill = getComputedStyle(shape).fill;
      const color = polygon ? fill : getComputedStyle(shape).stroke;
      const notation = shape.getAttribute("data-arrow")?.match(/^[a-h][1-8][a-h][1-8]$/);
      const rotation = shape.transform?.baseVal;
      const rotate = rotation && Array.from({ length: rotation.numberOfItems }, (_, i) => rotation.getItem(i))
        .find(item => item.type === 4);
      if (!point || !matrix || !notation || !rotate || !color || color === "none" || color === "transparent") return [];
      const transform = shape.getAttribute("transform")?.match(/rotate\(\s*[-+\d.eE]+[\s,]+([-+\d.eE]+)[\s,]+([-+\d.eE]+)\s*\)/);
      if (!transform) return [];
      const cx = Number(transform[1]), cy = Number(transform[2]);
      const x = matrix.a * cx + matrix.c * cy + matrix.e - rect.left;
      const y = matrix.b * cx + matrix.d * cy + matrix.f - rect.top;
      if (![x, y].every(Number.isFinite) || x < 0 || y < 0 || x > rect.width || y > rect.height) return [];
      const next = shape.points.getItem(1);
      const end = shape.points.getItem(shape.points.numberOfItems - 1);
      const shaftX = (point.x + end.x) / 2, shaftY = (point.y + end.y) / 2;
      const tailX = matrix.a * shaftX + matrix.c * shaftY + matrix.e - rect.left;
      const tailY = matrix.b * shaftX + matrix.d * shaftY + matrix.f - rect.top;
      const vx = matrix.a * (next.x - point.x) + matrix.c * (next.y - point.y);
      const vy = matrix.b * (next.x - point.x) + matrix.d * (next.y - point.y);
      const length = Math.hypot(vx, vy);
      if (!Number.isFinite(length) || !length) return [];
      return [{ x, y, tailX, tailY, dx: vx / length, dy: vy / length, color }];
    });
  }
  function number(arrows, width, height) {
    const counts = new Map();
    const occupied = [];
    const radius = 16;
    return arrows.map(arrow => {
      const color = opaqueColor(arrow.color);
      const ordinal = (counts.get(color) || 0) + 1;
      counts.set(color, ordinal);
      const anchorX = arrow.tailX ?? arrow.x, anchorY = arrow.tailY ?? arrow.y;
      const dx = arrow.dx ?? 0, dy = arrow.dy ?? -1;
      const offsets = [[dx, dy], [-dy, dx], [dy, -dx], [-dx, -dy], [dx - dy, dy + dx], [dx + dy, dy - dx], [-dx - dy, -dy + dx], [-dx + dy, -dy - dx]];
      let place = null, best = null, bestDistance = -1;
      const step = radius * 1.6;
      const maxRing = 3;
      for (let ring = 0; ring <= maxRing && !place; ring++) {
        for (const [dx, dy] of ring ? offsets : [[0, 0]]) {
          const candidate = {
            x: Math.max(radius, Math.min(width - radius, anchorX + dx * step * ring)),
            y: Math.max(radius, Math.min(height - radius, anchorY + dy * step * ring)),
          };
          const distance = occupied.reduce((min, other) => Math.min(min, Math.hypot(candidate.x - other.x, candidate.y - other.y)), Infinity);
          if (distance > bestDistance) { best = candidate; bestDistance = distance; }
          if (distance >= radius * 2.2) { place = candidate; break; }
        }
      }
      place ||= best;
      occupied.push(place);
      return { ...place, anchorX, anchorY, color, textColor: contrastingText(color), ordinal, radius };
    });
  }
  globalThis.ChessArrowBoard = Object.freeze({ read, number, opaqueColor });
})();
