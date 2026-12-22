/** Pick a pixel, see how every possible place for it scores. */

import { scaleProximity } from '../core/assign.js';
import { moveCost } from '../core/cost.js';
import { brief, colorOf, ring, sample, setFill, paint } from './pictures.js';

const SIDE = 32;
const START = 22 * SIDE + 8; // in the big bright star
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export async function score(root) {
  const [source, target] = await Promise.all([sample('starry-night', SIDE), sample('cat', SIDE)]);
  const picture = root.querySelector('.pick canvas');
  const map = root.querySelector('.map canvas');
  const picked = root.querySelector('.pick .ring');
  const home = root.querySelector('.map .home');
  const best = root.querySelector('.map .best');
  const slider = root.querySelector('input');
  const output = root.querySelector('output');
  const $ = (name) => root.querySelector(`[data-value="${name}"]`);
  paint(picture, source, SIDE);
  map.width = map.height = SIDE;

  let from = START;
  const draw = () => {
    const strictness = Number(slider.value);
    setFill(slider);
    output.textContent = strictness;
    const puzzle = { source, target, side: SIDE, proximity: scaleProximity(strictness, SIDE) };
    const costs = Array.from({ length: SIDE * SIDE }, (_, to) => moveCost(puzzle, from, to));

    let winner = 0;
    costs.forEach(({ total }, to) => {
      if (total < costs[winner].total) winner = to;
    });

    // Square roots spread the good places out; the worst are all alike.
    const least = Math.sqrt(costs[winner].total);
    const range = 5200;
    const context = map.getContext('2d');
    const image = context.createImageData(SIDE, SIDE);
    costs.forEach(({ total }, to) => {
      const good = Math.max(0, 1 - (Math.sqrt(total) - least) / range);
      // From deep green (poor) to pale gold (good), readable in both themes.
      image.data.set([18 + 235 * good, 52 + 176 * good, 50 + 90 * good ** 2, 255], to * 4);
    });
    context.putImageData(image, 0, 0);

    ring(picked, from, SIDE);
    ring(home, from, SIDE);
    ring(best, winner, SIDE);
    $('from').style.background = colorOf(source, from);
    $('to').style.background = colorOf(target, winner);
    $('color').textContent = brief(costs[winner].color);
    $('distance').textContent = brief(costs[winner].distance);
    $('total').textContent = brief(costs[winner].total);
  };

  const pick = (event) => {
    const box = picture.getBoundingClientRect();
    const cell = (at, start, size) =>
      Math.min(SIDE - 1, Math.max(0, Math.floor(((at - start) / size) * SIDE)));
    from = cell(event.clientY, box.top, box.height) * SIDE + cell(event.clientX, box.left, box.width);
    draw();
  };
  picture.addEventListener('pointerdown', pick);
  picture.addEventListener('pointermove', (event) => event.buttons && pick(event));
  picture.addEventListener('keydown', (event) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const col = Math.min(SIDE - 1, Math.max(0, (from % SIDE) + step[0]));
    const row = Math.min(SIDE - 1, Math.max(0, Math.floor(from / SIDE) + step[1]));
    from = row * SIDE + col;
    draw();
  });
  slider.addEventListener('input', draw);
  draw();
}
