/**
 * Square crop and Lanczos3 resize.
 * Ported from `CropScale::apply` in obamify by Spu7Nix (MIT).
 */

/**
 * @typedef {{ x: number, y: number, scale: number }} Crop
 * x and y run from -1 (left/top) through 0 (centre) to 1 (right/bottom).
 * scale 1 is the largest square that fits; larger values zoom in.
 */

/** The square of the image that a crop selects, in image pixels. */
export function cropRect(width, height, crop) {
  const scale = Math.max(1, crop.scale);
  const side = Math.max(1, Math.floor(Math.min(width, height) / scale));
  const place = (offset, room) =>
    Math.floor(((clamp(offset, -1, 1) + 1) / 2) * room);
  return {
    x: place(crop.x, width - side),
    y: place(crop.y, height - side),
    side,
  };
}

/**
 * Crops an RGBA image to a square and scales it to `size` x `size`.
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} image
 * @returns {Uint8ClampedArray} RGB triples, row by row
 */
export function cropAndResize(image, crop, size) {
  const { x, y, side } = cropRect(image.width, image.height, crop);
  const out = new Uint8ClampedArray(size * size * 3);

  if (side === size) {
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const from = ((y + row) * image.width + x + col) * 4;
        const to = (row * size + col) * 3;
        out[to] = image.data[from];
        out[to + 1] = image.data[from + 1];
        out[to + 2] = image.data[from + 2];
      }
    }
    return out;
  }

  const kernel = lanczosKernel(side, size);

  // Vertical pass first, then horizontal, keeping floats in between.
  const middle = new Float32Array(side * size * 3);
  for (let row = 0; row < size; row++) {
    const { start, weights } = kernel[row];
    for (let k = 0; k < weights.length; k++) {
      const weight = weights[k];
      let from = ((y + start + k) * image.width + x) * 4;
      let to = row * side * 3;
      for (let col = 0; col < side; col++, from += 4, to += 3) {
        middle[to] += image.data[from] * weight;
        middle[to + 1] += image.data[from + 1] * weight;
        middle[to + 2] += image.data[from + 2] * weight;
      }
    }
  }

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const { start, weights } = kernel[col];
      let r = 0;
      let g = 0;
      let b = 0;
      let from = (row * side + start) * 3;
      for (let k = 0; k < weights.length; k++, from += 3) {
        r += middle[from] * weights[k];
        g += middle[from + 1] * weights[k];
        b += middle[from + 2] * weights[k];
      }
      const to = (row * size + col) * 3;
      out[to] = r; // Uint8ClampedArray rounds and clamps
      out[to + 1] = g;
      out[to + 2] = b;
    }
  }
  return out;
}

/** For each output pixel: the first input pixel it reads, and its weights. */
function lanczosKernel(from, to) {
  const ratio = from / to;
  const stretch = Math.max(ratio, 1);
  const support = 3 * stretch;
  return Array.from({ length: to }, (_, i) => {
    const centre = (i + 0.5) * ratio;
    const start = clamp(Math.floor(centre - support), 0, from - 1);
    const end = clamp(Math.ceil(centre + support), start + 1, from);
    const weights = new Float32Array(end - start);
    let sum = 0;
    for (let k = 0; k < weights.length; k++) {
      weights[k] = lanczos3((start + k + 0.5 - centre) / stretch);
      sum += weights[k];
    }
    for (let k = 0; k < weights.length; k++) weights[k] /= sum;
    return { start, weights };
  });
}

function lanczos3(x) {
  if (x === 0) return 1;
  if (Math.abs(x) >= 3) return 0;
  const a = Math.PI * x;
  return (3 * Math.sin(a) * Math.sin(a / 3)) / (a * a);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
