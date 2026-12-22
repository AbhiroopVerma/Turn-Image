/** Sorts both pictures by brightness to show they are the same pixels. */

import { loadDemo } from '../demo.js';
import { paint } from './pictures.js';

export async function samePixels(root) {
  const { source, assignment, side } = await loadDemo();
  const [before, after] = root.querySelectorAll('canvas');
  const button = root.querySelector('button');
  const note = root.querySelector('[role="status"]');

  const light = (i) => source[i * 3] * 0.3 + source[i * 3 + 1] * 0.59 + source[i * 3 + 2] * 0.11;
  const sort = (order) => order.slice().sort((a, b) => light(a) - light(b) || a - b);
  const original = Uint32Array.from({ length: side * side }, (_, i) => i);

  let sorted = false;
  const draw = () => {
    paint(before, source, side, sorted ? sort(original) : original);
    paint(after, source, side, sorted ? sort(assignment) : assignment);
    button.textContent = sorted ? 'Put them back' : 'Sort both from dark to light';
    note.textContent = sorted
      ? 'Sorted, the two pictures are identical. They hold exactly the same 16,384 pixels.'
      : 'Two different pictures. Or are they?';
  };
  button.addEventListener('click', () => {
    sorted = !sorted;
    draw();
  });
  draw();
}
