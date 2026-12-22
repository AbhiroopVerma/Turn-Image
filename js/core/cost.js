/**
 * obamify's score for putting one source pixel at one target place, written
 * out plainly. The engine has its own fast version; this one is for the
 * explainer page and for checking the engine in tests.
 */

export const COLOR_WEIGHT = 255;

/**
 * @typedef {{
 *   source: ArrayLike<number>, target: ArrayLike<number>,
 *   side: number, proximity: number,
 * }} Puzzle two RGB images of `side` x `side`, and how strict distance is
 */

/** @param {Puzzle} puzzle */
export function moveCost({ source, target, side, proximity }, from, to) {
  let difference = 0;
  for (let c = 0; c < 3; c++) difference += (source[from * 3 + c] - target[to * 3 + c]) ** 2;
  const dx = (from % side) - (to % side);
  const dy = Math.floor(from / side) - Math.floor(to / side);
  const color = difference * COLOR_WEIGHT;
  const distance = ((dx * dx + dy * dy) * proximity) ** 2;
  return { color, distance, total: color + distance };
}

/** @param {Puzzle} puzzle */
export function totalCost(puzzle, assignment) {
  let sum = 0;
  for (let to = 0; to < assignment.length; to++) {
    sum += moveCost(puzzle, assignment[to], to).total;
  }
  return sum;
}
