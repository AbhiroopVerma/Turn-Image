/** Helpers shared by the illustrations on the explainer page. */

import { cropAndResize } from '../core/crop.js';
import { loadAddress } from '../images.js';

const CENTRED = { x: 0, y: 0, scale: 1 };
const loaded = new Map();

/** One of the sample images as RGB triples, `side` x `side`. */
export async function sample(name, side) {
  if (!loaded.has(name)) {
    const address = new URL(`../../assets/samples/${name}.jpg`, import.meta.url).href;
    loaded.set(name, loadAddress(address, name).then(({ canvas }) =>
      canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)));
  }
  return cropAndResize(await loaded.get(name), CENTRED, side);
}

/** Paints one canvas pixel per picture pixel; the stylesheet scales it up. */
export function paint(canvas, rgb, side, order) {
  if (canvas.width !== side) canvas.width = canvas.height = side;
  const context = canvas.getContext('2d');
  const image = context.createImageData(side, side);
  for (let place = 0; place < side * side; place++) {
    const from = (order ? order[place] : place) * 3;
    image.data[place * 4] = rgb[from];
    image.data[place * 4 + 1] = rgb[from + 1];
    image.data[place * 4 + 2] = rgb[from + 2];
    image.data[place * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

export const colorOf = (rgb, i) => `rgb(${rgb[i * 3]} ${rgb[i * 3 + 1]} ${rgb[i * 3 + 2]})`;

/** 1234567 becomes "1.2 million", so scores can be compared at a glance. */
export function brief(number) {
  const sign = number < 0 ? '−' : '';
  const size = Math.abs(number);
  if (size >= 1e9) return `${sign}${(size / 1e9).toFixed(1)} billion`;
  if (size >= 1e6) return `${sign}${(size / 1e6).toFixed(1)} million`;
  return sign + Math.round(size).toLocaleString('en');
}

export function setFill(input) {
  input.style.setProperty('--fill', (input.value - input.min) / (input.max - input.min));
}

/** Moves a ring over cell `index` of a picture that is `side` cells wide. */
export function ring(element, index, side) {
  element.hidden = false;
  element.style.setProperty('--col', index % side);
  element.style.setProperty('--row', Math.floor(index / side));
  element.style.setProperty('--cells', side);
}
