// Sizes of photos and videos on screen (no DOM here, so it can be tested on its own).

/** The largest size within `box` with the proportions of `natural` (made smaller or larger). */
export function fitSize(natural: { w: number; h: number }, box: { w: number; h: number }): { w: number; h: number } {
  if (natural.w <= 0 || natural.h <= 0 || box.w <= 0 || box.h <= 0) return { w: 0, h: 0 };
  const scale = Math.min(box.w / natural.w, box.h / natural.h);
  return { w: Math.max(1, Math.round(natural.w * scale)), h: Math.max(1, Math.round(natural.h * scale)) };
}

/**
 * How a message's photos and videos are laid out, all of them: the width of each one in sixths of
 * the mosaic. Rows of three, with the one or two left over in a first, wider row (three: one wide
 * and two; four: two by two).
 */
export function mosaic(n: number): Array<number> {
  if (n <= 0) return [];
  if (n === 1) return [6];
  if (n === 2) return [3, 3];
  if (n === 3) return [6, 3, 3];
  if (n === 4) return [3, 3, 3, 3];
  const spans: Array<number> = n % 3 === 1 ? [6] : n % 3 === 2 ? [3, 3] : [];
  while (spans.length < n) spans.push(2);
  return spans;
}

/**
 * Zooming in on a point of a picture shown at `shown` size (`at`: the point, from its top left):
 * the scale (at least 2, or the picture's own size when that is bigger, at most 8), and the move
 * that keeps the point where it is.
 */
export function zoomAt(natural: { w: number; h: number }, shown: { w: number; h: number }, at: { x: number; y: number }) {
  const scale = Math.min(8, Math.max(2, shown.w ? natural.w / shown.w : 2));
  return { scale, x: -(at.x - shown.w / 2) * (scale - 1), y: -(at.y - shown.h / 2) * (scale - 1) };
}

/** A move of a zoomed picture, kept so that the picture still covers what it can of `box`. */
export function clampPan(pan: { x: number; y: number }, shown: { w: number; h: number }, scale: number, box: { w: number; h: number }) {
  const mx = Math.max(0, (shown.w * scale - box.w) / 2);
  const my = Math.max(0, (shown.h * scale - box.h) / 2);
  return { x: Math.max(-mx, Math.min(mx, pan.x)), y: Math.max(-my, Math.min(my, pan.y)) };
}
