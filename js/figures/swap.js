/** The fast method, one swap at a time or thousands. */

import { scaleProximity } from '../core/assign.js';
import { moveCost, totalCost } from '../core/cost.js';
import { brief, colorOf, paint, ring, sample } from './pictures.js';

const SIDE = 32;
const COUNT = SIDE * SIDE;
const TRIES_PER_ROUND = 8 * COUNT; // the real thing uses 128, too quick to watch
const TRIES_PER_FRAME = 4000;

export async function swap(root) {
  const [source, target] = await Promise.all([sample('starry-night', SIDE), sample('cat', SIDE)]);
  const puzzle = { source, target, side: SIDE, proximity: scaleProximity(13, SIDE) };
  const canvas = root.querySelector('canvas');
  const rings = root.querySelectorAll('.ring');
  const line = root.querySelector('polyline');
  const $ = (name) => root.querySelector(`[data-value="${name}"]`);
  const button = (name) => root.querySelector(`[data-do="${name}"]`);

  let order;
  let tries;
  let kept;
  let total;
  let startTotal;
  let radius;
  let history;
  let running = false;

  const random = (limit) => Math.floor(Math.random() * limit);
  const near = (at) => Math.min(SIDE - 1, Math.max(0, at - radius + random(radius * 2 + 1)));

  function trySwap() {
    const a = random(COUNT);
    let b = a;
    while (b === a) b = near(Math.floor(a / SIDE)) * SIDE + near(a % SIDE);
    const before = moveCost(puzzle, order[a], a).total + moveCost(puzzle, order[b], b).total;
    const after = moveCost(puzzle, order[b], a).total + moveCost(puzzle, order[a], b).total;
    const pixels = [order[a], order[b]];
    const better = after < before;
    if (better) {
      [order[a], order[b]] = [order[b], order[a]];
      total += after - before;
      kept++;
    }
    tries++;
    // The radius shrinks round by round until only neighbours swap.
    if (tries % TRIES_PER_ROUND === 0) radius = Math.max(2, Math.trunc(radius * 0.93));
    return { a, b, before, after, better, pixels };
  }

  function draw() {
    paint(canvas, source, SIDE, order);
    $('tries').textContent = tries.toLocaleString('en');
    $('kept').textContent = kept.toLocaleString('en');
    $('radius').textContent = radius >= SIDE - 1 ? 'anywhere' : `${radius} squares`;
    $('total').textContent = brief(total);
    if (history.at(-1)[0] !== tries) history.push([tries, total]);
    const end = Math.max(tries, 1);
    line.setAttribute('points', history
      .map(([x, y]) => `${((x / end) * 300).toFixed(1)},${(78 - (y / startTotal) * 74).toFixed(1)}`)
      .join(' '));
  }

  function hideRings() {
    rings.forEach((element) => (element.hidden = true));
  }

  function restart() {
    running = false;
    order = Uint32Array.from({ length: COUNT }, (_, i) => i);
    tries = 0;
    kept = 0;
    radius = SIDE;
    total = startTotal = totalCost(puzzle, order);
    history = [[0, total]];
    hideRings();
    $('verdict').textContent = 'Two pixels will be picked at random.';
    button('run').textContent = 'Run to the end';
    draw();
  }

  button('one').addEventListener('click', () => {
    const { a, b, before, after, better, pixels } = trySwap();
    ring(rings[0], a, SIDE);
    ring(rings[1], b, SIDE);
    const chips = pixels.map((pixel) => {
      const chip = document.createElement('i');
      chip.className = 'chip';
      chip.style.background = colorOf(source, pixel);
      return chip;
    });
    $('verdict').replaceChildren(
      ...chips,
      ` Score before: ${brief(before)}. After: ${brief(after)}. `,
      better ? 'Lower, so keep the swap.' : 'Not lower, so put them back.',
    );
    draw();
  });

  button('many').addEventListener('click', () => {
    const keptBefore = kept;
    for (let i = 0; i < 1000; i++) trySwap();
    hideRings();
    $('verdict').textContent = `1,000 tries, ${kept - keptBefore} of them kept.`;
    draw();
  });

  button('run').addEventListener('click', () => {
    running = !running;
    button('run').textContent = running ? 'Pause' : 'Run to the end';
    hideRings();
    let quiet = 0;
    const step = () => {
      if (!running) return;
      const keptBefore = kept;
      for (let i = 0; i < TRIES_PER_FRAME; i++) trySwap();
      quiet = kept - keptBefore < 2 && radius <= 2 ? quiet + 1 : 0;
      $('verdict').textContent = 'Swapping…';
      if (quiet === 5) {
        running = false;
        button('run').textContent = 'Run to the end';
        $('verdict').textContent = 'Done. Hardly any swap helps any more.';
      }
      draw();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  button('reset').addEventListener('click', restart);
  restart();
}
