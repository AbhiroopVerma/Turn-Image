/** The cost from obamify's `heuristic`, written out plainly to check the engine. */

export const COLOR_WEIGHT = 255;

export function totalCost({ source, target, side, proximity }, assignment) {
  let sum = 0;
  for (let to = 0; to < assignment.length; to++) {
    const from = assignment[to];
    let color = 0;
    for (let c = 0; c < 3; c++) color += (source[from * 3 + c] - target[to * 3 + c]) ** 2;
    const dx = (from % side) - (to % side);
    const dy = Math.floor(from / side) - Math.floor(to / side);
    sum += color * COLOR_WEIGHT + ((dx * dx + dy * dy) * proximity) ** 2;
  }
  return sum;
}
