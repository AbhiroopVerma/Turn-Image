/** Shows a picture at different grid sizes. */

import { paint, sample, setFill } from './pictures.js';

export async function grid(root) {
  const canvas = root.querySelector('canvas');
  const slider = root.querySelector('input');
  const output = root.querySelector('output');

  const draw = async () => {
    const side = 2 ** Number(slider.value);
    setFill(slider);
    output.textContent = `${side} × ${side} = ${(side * side).toLocaleString('en')} pixels`;
    slider.setAttribute('aria-valuetext', `${side} by ${side}`);
    const rgb = await sample('cat', side);
    if (side === 2 ** Number(slider.value)) paint(canvas, rgb, side);
  };
  slider.addEventListener('input', draw);
  await draw();
}
