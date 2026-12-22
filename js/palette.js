/**
 * Finds the colours that light the page. They come from the first image,
 * because its pixels are the only ones there are to work with.
 */

const CLUSTERS = 6;
const ROUNDS = 8;

/** @returns {string[]} three CSS colours, most prominent first */
export function mainColors(rgb) {
  const samples = [];
  const stride = Math.max(1, Math.floor(rgb.length / 3 / 2000)) * 3;
  for (let i = 0; i < rgb.length; i += stride) {
    samples.push([rgb[i], rgb[i + 1], rgb[i + 2]]);
  }
  const light = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11;
  samples.sort((a, b) => light(a) - light(b));

  let centres = Array.from(
    { length: CLUSTERS },
    (_, i) => samples[Math.floor(((i + 0.5) / CLUSTERS) * samples.length)],
  );
  let sizes = [];
  for (let round = 0; round < ROUNDS; round++) {
    const sums = centres.map(() => [0, 0, 0]);
    sizes = centres.map(() => 0);
    for (const sample of samples) {
      let best = 0;
      let least = Infinity;
      centres.forEach((centre, i) => {
        const away = squaredDistance(centre, sample);
        if (away < least) [least, best] = [away, i];
      });
      sizes[best]++;
      for (let c = 0; c < 3; c++) sums[best][c] += sample[c];
    }
    centres = centres.map((centre, i) =>
      sizes[i] ? sums[i].map((sum) => sum / sizes[i]) : centre,
    );
  }

  // Vivid colours make better light than large grey areas do.
  const score = (centre, i) =>
    (Math.max(...centre) - Math.min(...centre) + 12) * Math.sqrt(sizes[i]);
  return centres
    .map((centre, i) => ({ centre, score: score(centre, i) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ centre }) => `rgb(${centre.map(Math.round).join(' ')})`);
}

function squaredDistance(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}
