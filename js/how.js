/** Starts the illustrations on the explainer page. */

import { crowd } from './figures/crowd.js';
import { exact } from './figures/exact.js';
import { fill } from './figures/fill.js';
import { grid } from './figures/grid.js';
import { samePixels } from './figures/same-pixels.js';
import { score } from './figures/score.js';
import { swap } from './figures/swap.js';
import { startHeader } from './header.js';

const figures = {
  'fig-same': samePixels,
  'fig-grid': grid,
  'fig-score': score,
  'fig-swap': swap,
  'fig-exact': exact,
  'fig-crowd': crowd,
  'fig-fill': fill,
};

startHeader();

for (const [id, start] of Object.entries(figures)) {
  const figure = document.getElementById(id);
  Promise.resolve(figure)
    .then(start)
    .catch((error) => {
      console.error(error);
      figure.classList.add('is-broken'); // the text still stands without it
    });
}
